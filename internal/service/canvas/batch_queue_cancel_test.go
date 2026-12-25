package canvas

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	domaincanvas "github.com/fatballfish/pic-gallery/internal/domain/canvas"
	domainimagetask "github.com/fatballfish/pic-gallery/internal/domain/imagetask"
	domainvideo "github.com/fatballfish/pic-gallery/internal/domain/video"
	videoroutingservice "github.com/fatballfish/pic-gallery/internal/service/videorouting"
	videotaskservice "github.com/fatballfish/pic-gallery/internal/service/videotask"
	"github.com/google/uuid"
)

func TestCanAttachToSourceToleratesScriptContextAndReferenceMetadataHydration(t *testing.T) {
	store := NewMemoryStore()
	resultAssetID := uuid.New()
	refAssetID := uuid.New()
	started := time.Now().UTC()
	gen := &fakeGenerator{status: TaskStatus{Status: RunStatusSucceeded, ResultAssetIDs: []uuid.UUID{resultAssetID}, StartedAt: &started}}
	service := NewService(store, gen, nil)

	doc := domaincanvas.DocumentV1{
		SchemaVersion: 1,
		Nodes: []domaincanvas.Node{
			{
				ID:       "script_1",
				Type:     domaincanvas.NodeType("script_v2"),
				Position: domaincanvas.Point{X: 0, Y: 0},
				Size:     domaincanvas.Size{Width: 420, Height: 300},
				Payload:  json.RawMessage(`{"title":"剧本","shots":[{"id":"s1","shot_number":1}]}`),
			},
			{
				ID:       "ref_1",
				Type:     domaincanvas.NodeTypeImageV2,
				AssetID:  refAssetID.String(),
				Position: domaincanvas.Point{X: -360, Y: 0},
				Size:     domaincanvas.Size{Width: 280, Height: 200},
				Payload:  json.RawMessage(`{"title":"@献浆员","name":"献浆员"}`),
			},
			{
				ID:       "shot_6",
				Type:     domaincanvas.NodeTypeImageV2,
				Position: domaincanvas.Point{X: 520, Y: 0},
				Size:     domaincanvas.Size{Width: 320, Height: 180},
				Payload:  json.RawMessage(`{"title":"第 6 镜","draft":{"prompt_template":"大厅排队场景","route_model_code":"banana","quote_token":"qt-old"}}`),
			},
		},
		Edges: []domaincanvas.Edge{
			{ID: "e_script", Source: "script_1", Target: "shot_6", InputRole: domaincanvas.InputRole("script_context"), Ordinal: 0},
			{ID: "e_ref", Source: "ref_1", Target: "shot_6", InputRole: domaincanvas.InputRoleReference, Ordinal: 1},
		},
	}

	created, err := service.Create(t.Context(), CreateRequest{UserID: 15, ProjectID: uuid.New(), Name: "20镜批量", Document: &doc})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	run, err := service.Generate(t.Context(), GenerateRequest{UserID: 15, CanvasID: created.ID, NodeID: "shot_6", IdempotencyKey: "shot-6-run"})
	if err != nil {
		t.Fatalf("Generate: %v", err)
	}

	// Simulate mutations happening during a 20-shot batch run:
	// 1. script_v2 payload updated (assets synced / shot edited)
	// 2. ref_1 image natural width/height hydrated
	// 3. shot_6 moved and quote_token/width metadata updated
	current, _ := service.Get(t.Context(), 15, created.ID)
	current.Document.Nodes[0].Payload = json.RawMessage(`{"title":"剧本","shots":[{"id":"s1","shot_number":1},{"id":"s2","shot_number":2}],"assets":[{"id":"a1"}]}`)
	current.Document.Nodes[1].Payload = json.RawMessage(`{"title":"@献浆员","name":"献浆员","width":1024,"height":1024}`)
	current.Document.Nodes[2].Position = domaincanvas.Point{X: 600, Y: 120}
	current.Document.Nodes[2].Payload = json.RawMessage(`{"title":"第 6 镜 (全景)","width":1280,"height":720,"draft":{"prompt_template":"大厅排队场景","route_model_code":"banana","quote_token":"qt-new"}}`)
	if _, err := service.SaveDocument(t.Context(), SaveDocumentRequest{UserID: 15, CanvasID: created.ID, ExpectedRevision: current.Revision, Document: current.Document}); err != nil {
		t.Fatalf("SaveDocument: %v", err)
	}

	refreshed, err := service.RefreshRun(t.Context(), 15, created.ID, run.ID)
	if err != nil {
		t.Fatalf("RefreshRun: %v", err)
	}
	if refreshed.Status != RunStatusAttached {
		t.Fatalf("expected shot_6 run to attach cleanly in place despite script_v2 & metadata updates, got status=%s", refreshed.Status)
	}
	after, _ := service.Get(t.Context(), 15, created.ID)
	shotNode, ok := findNode(after.Document, "shot_6")
	if !ok || shotNode.AssetID != resultAssetID.String() || len(after.Document.Nodes) != 3 {
		t.Fatalf("expected shot_6 filled in place with no extra orphan nodes, got nodes=%#v", after.Document.Nodes)
	}
}

func TestTransientUnplacedRecoveryAttachesInPlaceWhenSourceStillUnfilled(t *testing.T) {
	base := NewMemoryStore()
	store := &revisionBumpingCanvasStore{MemoryStore: base}
	assetID := uuid.New()
	service := NewService(store, &fakeGenerator{status: TaskStatus{Status: RunStatusSucceeded, ResultAssetIDs: []uuid.UUID{assetID}}}, nil)
	created, err := service.Create(t.Context(), CreateRequest{UserID: 9, ProjectID: uuid.New(), Name: "TransientRace", Template: TemplateImageExploration})
	if err != nil {
		t.Fatal(err)
	}
	run, err := service.Generate(t.Context(), GenerateRequest{UserID: 9, CanvasID: created.ID, NodeID: "image-generation", IdempotencyKey: "race-in-place"})
	if err != nil {
		t.Fatal(err)
	}
	// First attach hits revision bump -> unplaced.
	unplaced, err := service.AttachResults(t.Context(), AttachResultsRequest{UserID: 9, CanvasID: created.ID, RunID: run.ID})
	if err != nil || unplaced.Status != RunStatusUnplaced {
		t.Fatalf("expected transient unplaced, got (%#v, %v)", unplaced, err)
	}
	// Recovery with RecoveryPosition sees "image-generation" is still present & unfilled -> attaches directly in place!
	recovered, err := service.AttachResults(t.Context(), AttachResultsRequest{UserID: 9, CanvasID: created.ID, RunID: run.ID, RecoveryPosition: &domaincanvas.Point{X: 500, Y: 500}})
	if err != nil || recovered.Status != RunStatusAttached {
		t.Fatalf("recover = (%#v, %v)", recovered, err)
	}
	after, _ := service.Get(t.Context(), 9, created.ID)
	if len(after.Document.Nodes) != len(created.Document.Nodes) || findAssetID(after.Document, "image-generation") != assetID.String() {
		t.Fatalf("expected in-place recovery without orphan node, got nodes=%#v", after.Document.Nodes)
	}
}

type cancelableImagePortStub struct {
	cancelledID string
	startedAt   *time.Time
}

func (s *cancelableImagePortStub) CreateTask(_ context.Context, _ domainimagetask.CreateRequest) (domainimagetask.Task, error) {
	return domainimagetask.Task{ID: uuid.NewString(), Status: domainimagetask.StatusQueued}, nil
}
func (s *cancelableImagePortStub) GetByID(_ context.Context, _ int64, id string) (domainimagetask.Task, error) {
	return domainimagetask.Task{ID: id, Status: domainimagetask.StatusQueued, ProgressStage: "queued", StartedAt: s.startedAt}, nil
}
func (s *cancelableImagePortStub) CancelTask(_ context.Context, _ int64, id string) (domainimagetask.Task, error) {
	s.cancelledID = id
	return domainimagetask.Task{ID: id, Status: domainimagetask.StatusCancelled}, nil
}

type autoQuoteVideoPortStub struct {
	estimatedCalls int
	createdToken   string
	lastCreatedReq videotaskservice.CreateRequest
	startedAt      *time.Time
}

func (s *autoQuoteVideoPortStub) Estimate(_ context.Context, _ videotaskservice.CreateRequest) (videotaskservice.Estimate, error) {
	s.estimatedCalls++
	return videotaskservice.Estimate{EstimatedPoints: "15.00000", QuoteToken: "auto-qt-token"}, nil
}
func (s *autoQuoteVideoPortStub) Create(_ context.Context, req videotaskservice.CreateRequest) (videotaskservice.Task, bool, error) {
	s.createdToken = req.QuoteToken
	s.lastCreatedReq = req
	return videotaskservice.Task{ID: uuid.New(), Status: domainvideo.TaskStatusQueued}, false, nil
}
func (s *autoQuoteVideoPortStub) Get(_ context.Context, _ int64, id uuid.UUID) (videotaskservice.Task, error) {
	return videotaskservice.Task{
		ID:        id,
		Status:    domainvideo.TaskStatusFailed,
		StartedAt: s.startedAt,
		Items: []videotaskservice.Item{{
			ID:           uuid.New(),
			Status:       domainvideo.ItemStateFailed,
			ErrorCode:    "VIDEO_PROVIDER_RATE_LIMIT",
			ErrorMessage: "上游并发受限",
		}},
	}, nil
}
func (s *autoQuoteVideoPortStub) Cancel(_ context.Context, _ int64, id uuid.UUID, _ string) (videotaskservice.Task, error) {
	return videotaskservice.Task{ID: id, Status: domainvideo.TaskStatusCancelled}, nil
}

func TestCanvasImageCancelAutoVideoQuoteAndVideoErrorPropagation(t *testing.T) {
	ctx := context.Background()
	now := time.Now().UTC()
	imgStub := &cancelableImagePortStub{startedAt: &now}
	vidStub := &autoQuoteVideoPortStub{startedAt: &now}
	g := NewTaskGenerator(imgStub, nil, vidStub)
	g.SetVideoCapabilitySource(stubVideoCaps{
		resp: videoroutingservice.CapabilityResponse{
			RouteModelCode: "happywan",
			MaxOutputCount: 1,
			TaskTypes:      []domainvideo.TaskType{domainvideo.TaskTypeTextToVideo, domainvideo.TaskTypeImageToVideo},
			Combinations: []domainvideo.Combination{
				{TaskType: domainvideo.TaskTypeImageToVideo, DurationSeconds: 5, Resolution: domainvideo.Resolution720P, AspectRatio: domainvideo.AspectRatio16x9, AudioMode: domainvideo.AudioModeSilent},
			},
		},
	})

	// 1. Image task cancellation via TaskGenerator.Cancel must succeed.
	imgTaskID := uuid.New()
	if err := g.Cancel(ctx, 42, TaskKindImage, imgTaskID); err != nil {
		t.Fatalf("Cancel image run failed: %v", err)
	}
	if imgStub.cancelledID != imgTaskID.String() {
		t.Fatalf("expected cancelledID=%s, got %s", imgTaskID, imgStub.cancelledID)
	}

	// 2. Batch video generation without pre-saved quote_token auto-estimates and preserves local keyframe input.
	keyframeAsset := uuid.New()
	genTask, err := g.Generate(ctx, GenerationSubmission{
		UserID:    42,
		ProjectID: uuid.New(),
		CanvasID:  uuid.New(),
		NodeID:    "vid_shot_1",
		Kind:      TaskKindVideo,
		Node: domaincanvas.Node{
			ID:      "vid_shot_1",
			Type:    domaincanvas.NodeTypeVideoV2,
			Payload: json.RawMessage(`{"draft":{"route_model_code":"happywan","task_type":"image_to_video","prompt_template":"镜头缓慢推进","duration_seconds":5,"resolution":"720p","aspect_ratio":"16:9","audio_mode":"silent"}}`),
		},
		Inputs: []GenerationInput{{
			Role:    domaincanvas.InputRoleFirstFrame,
			Ordinal: 1,
			Node:    domaincanvas.Node{ID: "kf_1", Type: domaincanvas.NodeTypeImageV2, AssetID: keyframeAsset.String()},
		}},
	})
	if err != nil {
		t.Fatalf("Generate video without quote_token failed: %v", err)
	}
	if vidStub.estimatedCalls != 1 || vidStub.createdToken != "auto-qt-token" || genTask.Status != RunStatusQueued {
		t.Fatalf("expected auto quote estimation, got calls=%d token=%q task=%#v", vidStub.estimatedCalls, vidStub.createdToken, genTask)
	}

	// 3. Video task status propagates StartedAt and item ErrorCode/ErrorMessage.
	st, err := g.Status(ctx, 42, TaskKindVideo, genTask.TaskID)
	if err != nil {
		t.Fatalf("Status video: %v", err)
	}
	if st.StartedAt == nil || st.ErrorCode != "VIDEO_PROVIDER_RATE_LIMIT" || st.ErrorMessage != "上游并发受限" {
		t.Fatalf("expected StartedAt and video error propagated, got %#v", st)
	}

	// 4. Multi-asset reference_image inputs on a video node auto-promote to reference_to_video (never stripped!).
	g.SetVideoCapabilitySource(stubVideoCaps{
		resp: videoroutingservice.CapabilityResponse{
			RouteModelCode: "happywan-prime",
			MaxOutputCount: 1,
			TaskTypes:      []domainvideo.TaskType{domainvideo.TaskTypeTextToVideo, domainvideo.TaskTypeImageToVideo, domainvideo.TaskTypeReferenceToVideo},
			Combinations: []domainvideo.Combination{
				{TaskType: domainvideo.TaskTypeTextToVideo, DurationSeconds: 5, Resolution: domainvideo.Resolution720P, AspectRatio: domainvideo.AspectRatio16x9, AudioMode: domainvideo.AudioModeSilent},
				{TaskType: domainvideo.TaskTypeReferenceToVideo, DurationSeconds: 5, Resolution: domainvideo.Resolution720P, AspectRatio: domainvideo.AspectRatio16x9, AudioMode: domainvideo.AudioModeSilent},
			},
		},
	})
	refAsset1, refAsset2 := uuid.New(), uuid.New()
	_, err = g.Generate(ctx, GenerationSubmission{
		UserID:    42,
		ProjectID: uuid.New(),
		CanvasID:  uuid.New(),
		NodeID:    "vid_ref_1",
		Kind:      TaskKindVideo,
		Node: domaincanvas.Node{
			ID:      "vid_ref_1",
			Type:    domaincanvas.NodeTypeVideoV2,
			Payload: json.RawMessage(`{"draft":{"route_model_code":"happywan-prime","task_type":"text_to_video","prompt_template":"角色走向大厅","duration_seconds":5,"resolution":"720p","aspect_ratio":"16:9","audio_mode":"silent"}}`),
		},
		Inputs: []GenerationInput{
			{Role: domaincanvas.InputRoleReferenceImage, Ordinal: 1, Node: domaincanvas.Node{ID: "asset_1", Type: domaincanvas.NodeTypeImageV2, AssetID: refAsset1.String()}},
			{Role: domaincanvas.InputRoleReferenceImage, Ordinal: 2, Node: domaincanvas.Node{ID: "asset_2", Type: domaincanvas.NodeTypeImageV2, AssetID: refAsset2.String()}},
		},
	})
	if err != nil {
		t.Fatalf("Generate reference_to_video failed: %v", err)
	}
	if vidStub.lastCreatedReq.TaskType != domainvideo.TaskTypeReferenceToVideo || len(vidStub.lastCreatedReq.Inputs) != 2 {
		t.Fatalf("expected reference_to_video with 2 preserved reference_image inputs, got task_type=%q inputs=%#v", vidStub.lastCreatedReq.TaskType, vidStub.lastCreatedReq.Inputs)
	}
}
