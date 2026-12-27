package openplatform

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	domainauth "github.com/fatballfish/pic-gallery/internal/domain/auth"
	domaincanvas "github.com/fatballfish/pic-gallery/internal/domain/canvas"
	"github.com/fatballfish/pic-gallery/internal/domain/directorpreset"
	domainmodelhub "github.com/fatballfish/pic-gallery/internal/domain/modelhub"
	"github.com/fatballfish/pic-gallery/internal/domain/textagent"
	domainvideo "github.com/fatballfish/pic-gallery/internal/domain/video"
	canvasservice "github.com/fatballfish/pic-gallery/internal/service/canvas"
	"github.com/fatballfish/pic-gallery/internal/service/scriptstudio"
	"github.com/fatballfish/pic-gallery/internal/service/videorouting"
	"github.com/fatballfish/pic-gallery/pkg/errs"
	"github.com/google/uuid"
)

type directorPresetsOutput struct {
	Version int64                   `json:"version"`
	Items   []directorpreset.Preset `json:"items"`
}

type canvasSummary struct {
	ID               uuid.UUID                  `json:"id"`
	ProjectID        uuid.UUID                  `json:"project_id"`
	Name             string                     `json:"name"`
	SchemaVersion    int                        `json:"schema_version"`
	Revision         int64                      `json:"revision"`
	MetadataVersion  int64                      `json:"metadata_version"`
	DocumentBytes    int                        `json:"document_bytes"`
	NodeCount        int                        `json:"node_count"`
	EdgeCount        int                        `json:"edge_count"`
	RunningTaskCount int                        `json:"running_task_count"`
	FailedTaskCount  int                        `json:"failed_task_count"`
	Status           canvasservice.CanvasStatus `json:"status"`
	LastSavedAt      time.Time                  `json:"last_saved_at"`
	CreatedAt        time.Time                  `json:"created_at"`
	UpdatedAt        time.Time                  `json:"updated_at"`
}

type canvasDeleteOutput struct {
	ID     uuid.UUID `json:"id"`
	Status string    `json:"status"`
}

type canvasRunSummary struct {
	ID                uuid.UUID               `json:"id"`
	CanvasID          uuid.UUID               `json:"canvas_id"`
	NodeID            string                  `json:"node_id"`
	SubmittedRevision int64                   `json:"submitted_revision"`
	TaskKind          canvasservice.TaskKind  `json:"task_kind"`
	TaskID            uuid.UUID               `json:"task_id"`
	Status            canvasservice.RunStatus `json:"status"`
	ProgressStage     string                  `json:"progress_stage,omitempty"`
	ProgressMessage   string                  `json:"progress_message,omitempty"`
	ResultAssetIDs    []uuid.UUID             `json:"result_asset_ids"`
	AttachedRevision  *int64                  `json:"attached_revision,omitempty"`
	ErrorCode         string                  `json:"error_code,omitempty"`
	ErrorMessage      string                  `json:"error_message,omitempty"`
	StartedAt         *time.Time              `json:"started_at,omitempty"`
	CreatedAt         time.Time               `json:"created_at"`
	UpdatedAt         time.Time               `json:"updated_at"`
}

func toCanvasRunSummary(r canvasservice.Run) canvasRunSummary {
	resIDs := r.ResultAssetIDs
	if resIDs == nil {
		resIDs = make([]uuid.UUID, 0)
	}
	return canvasRunSummary{
		ID:                r.ID,
		CanvasID:          r.CanvasID,
		NodeID:            r.NodeID,
		SubmittedRevision: r.SubmittedRevision,
		TaskKind:          r.TaskKind,
		TaskID:            r.TaskID,
		Status:            r.Status,
		ProgressStage:     r.ProgressStage,
		ProgressMessage:   r.ProgressMessage,
		ResultAssetIDs:    resIDs,
		AttachedRevision:  r.AttachedRevision,
		ErrorCode:         r.ErrorCode,
		ErrorMessage:      r.ErrorMessage,
		StartedAt:         r.StartedAt,
		CreatedAt:         r.CreatedAt,
		UpdatedAt:         r.UpdatedAt,
	}
}

type storyboardScriptOutput struct {
	Title          string                      `json:"title"`
	Shots          []textagent.StoryboardShot  `json:"shots"`
	Assets         []textagent.StoryboardAsset `json:"assets"`
	ModelCode      string                      `json:"model_code"`
	LatencyMS      int64                       `json:"latency_ms"`
	InputTokens    int                         `json:"input_tokens"`
	OutputTokens   int                         `json:"output_tokens"`
	CanvasID       string                      `json:"canvas_id,omitempty"`
	ScriptNodeID   string                      `json:"script_node_id,omitempty"`
	CanvasRevision int64                       `json:"canvas_revision,omitempty"`
}

type storyboardAssetsOutput struct {
	Assets         []textagent.StoryboardAsset `json:"assets"`
	CanvasID       string                      `json:"canvas_id,omitempty"`
	ScriptNodeID   string                      `json:"script_node_id,omitempty"`
	CanvasRevision int64                       `json:"canvas_revision,omitempty"`
}

type storyboardPromptsOutput struct {
	Mode           string                            `json:"mode"`
	ModelCode      string                            `json:"model_code,omitempty"`
	Shots          []textagent.SynthesizedShotResult `json:"shots"`
	CanvasID       string                            `json:"canvas_id,omitempty"`
	ScriptNodeID   string                            `json:"script_node_id,omitempty"`
	CanvasRevision int64                             `json:"canvas_revision,omitempty"`
}

type storyboardMaterializeOutput struct {
	CanvasID            uuid.UUID           `json:"canvas_id"`
	ScriptNodeID        string              `json:"script_node_id"`
	Stage               string              `json:"stage"`
	CanvasRevision      int64               `json:"canvas_revision"`
	GroupID             string              `json:"group_id,omitempty"`
	CreatedNodeIDs      []string            `json:"created_node_ids"`
	TargetNodeIDs       []string            `json:"target_node_ids"`
	SkippedCount        int                `json:"skipped_count"`
	WiredReferenceCount int                `json:"wired_reference_count"`
	Runs                []canvasRunSummary `json:"runs,omitempty"`
	Warnings            []string           `json:"warnings,omitempty"`
}

// scriptNodeShot mirrors CanvasStoryboardModal.tsx's StoryboardShot payload fields,
// preserving canvas node links so Web Infinite Canvas and MCP share one live graph.
type scriptNodeShot struct {
	ID                string   `json:"id"`
	ShotNumber        int      `json:"shot_number"`
	DurationSec       int      `json:"duration_sec"`
	VisualDescription string   `json:"visual_description"`
	ShotSize          string   `json:"shot_size"`
	LightingMood      string   `json:"lighting_mood"`
	DialogueVoiceover string   `json:"dialogue_voiceover"`
	SoundEffects      string   `json:"sound_effects"`
	CameraMovement    string   `json:"camera_movement"`
	FinalPrompt       string   `json:"final_prompt"`
	VideoMotionPrompt string   `json:"video_motion_prompt"`
	MentionedAssets   []string `json:"mentioned_assets,omitempty"`
	KeyframeNodeID    string   `json:"keyframe_node_id,omitempty"`
	VideoNodeID       string   `json:"video_node_id,omitempty"`
}

// scriptNodePayload matches ScriptNodePayloadData in web/user/src/studio/canvas/CanvasStoryboardModal.tsx.
type scriptNodePayload struct {
	Title               string                                  `json:"title"`
	StoryText           string                                  `json:"story_text"`
	TemplateID          string                                  `json:"template_id"`
	TargetShotCount     int                                     `json:"target_shot_count"`
	Step                int                                     `json:"step"`
	Shots               []scriptNodeShot                        `json:"shots"`
	Assets              []textagent.StoryboardAsset             `json:"assets"`
	SynthesizedBindings map[string][]textagent.ShotAssetBinding `json:"synthesized_bindings"`
	AssetModelCode      string                                  `json:"asset_model_code,omitempty"`
	AssetAspectRatio    string                                  `json:"asset_aspect_ratio,omitempty"`
	ShotImageModelCode  string                                  `json:"shot_image_model_code,omitempty"`
	ShotVideoModelCode  string                                  `json:"shot_video_model_code,omitempty"`
	ShotVideoResolution string                                  `json:"shot_video_resolution,omitempty"`
	ShotVideoAudioMode  string                                  `json:"shot_video_audio_mode,omitempty"`
	VideoChainMode      string                                  `json:"video_chain_mode,omitempty"`
}

func (s *Service) listDirectorPresets(ctx context.Context) (directorPresetsOutput, error) {
	var items []directorpreset.Preset
	var version int64 = 1
	if s.deps.DirectorPresets != nil {
		loaded, v, err := s.deps.DirectorPresets.GetDirectorPresets(ctx)
		if err == nil && len(loaded) > 0 {
			items = loaded
			version = v
		}
	}
	if len(items) == 0 {
		items = directorpreset.DefaultPresets()
	}
	enabled := directorpreset.FilterEnabled(items)
	if enabled == nil {
		enabled = make([]directorpreset.Preset, 0)
	}
	return directorPresetsOutput{Version: version, Items: enabled}, nil
}

func (s *Service) listTextAgents(ctx context.Context) (scriptstudio.PublicTextAgentsResult, error) {
	if s.deps.ScriptStudio != nil {
		return s.deps.ScriptStudio.ListPublicAgents(ctx), nil
	}
	return scriptstudio.NewService(nil, nil).ListPublicAgents(ctx), nil
}

func canvasOperationError(err error) error {
	var conflict *canvasservice.RevisionConflictError
	var validation *domaincanvas.ValidationError
	var appErr *errs.Error
	switch {
	case err == nil:
		return nil
	case errors.As(err, &appErr):
		return appErr
	case errors.As(err, &conflict):
		return errs.WithDetails(errs.New(409, "CANVAS_REVISION_CHANGED", "canvas changed; refresh and retry with latest revision"), map[string]any{"remote_revision": conflict.RemoteRevision, "remote_updated_at": conflict.RemoteUpdatedAt, "summary": conflict.Summary})
	case errors.As(err, &validation):
		return errs.WithDetails(errs.New(422, errs.CodeValidationFailed, validation.Error()), map[string]any{"validation_code": validation.Code, "node_id": validation.NodeID, "edge_id": validation.EdgeID})
	case errors.Is(err, canvasservice.ErrCanvasBusy):
		return errs.New(409, "CANVAS_BUSY", "canvas has active generation runs")
	case errors.Is(err, canvasservice.ErrMetadataChanged):
		return errs.New(409, "CANVAS_METADATA_CHANGED", "canvas metadata changed; refresh and retry")
	case errors.Is(err, canvasservice.ErrNotFound):
		return errs.New(404, errs.CodeNotFound, "canvas not found")
	default:
		return errs.BadRequest(err.Error())
	}
}

func (s *Service) canvasOperation(ctx context.Context, user domainauth.User, op string, raw json.RawMessage) (any, error) {
	if s.deps.Canvases == nil {
		return nil, unavailable()
	}
	switch op {
	case "list_canvases":
		var in struct {
			ProjectID *uuid.UUID `json:"project_id"`
			Search    string     `json:"search"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		if in.ProjectID != nil && s.deps.Projects != nil {
			if _, err := s.deps.Projects.ResolveOwned(ctx, user.ID, in.ProjectID.String()); err != nil {
				return nil, err
			}
		}
		items, err := s.deps.Canvases.List(ctx, canvasservice.ListRequest{UserID: user.ID, ProjectID: in.ProjectID, Search: in.Search})
		if err != nil {
			return nil, canvasOperationError(err)
		}
		summaries := make([]canvasSummary, 0, len(items))
		for _, item := range items {
			summaries = append(summaries, canvasSummary{
				ID: item.ID, ProjectID: item.ProjectID, Name: item.Name,
				SchemaVersion: item.SchemaVersion, Revision: item.Revision, MetadataVersion: item.MetadataVersion,
				DocumentBytes: item.DocumentBytes, NodeCount: item.NodeCount, EdgeCount: item.EdgeCount,
				RunningTaskCount: item.RunningTaskCount, FailedTaskCount: item.FailedTaskCount,
				Status: item.Status, LastSavedAt: item.LastSavedAt, CreatedAt: item.CreatedAt, UpdatedAt: item.UpdatedAt,
			})
		}
		return itemsOutput[canvasSummary]{Items: summaries}, nil

	case "get_canvas":
		var in struct {
			CanvasID string `json:"canvas_id"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
		if err != nil {
			return nil, errs.BadRequest("invalid canvas_id")
		}
		item, err := s.deps.Canvases.Get(ctx, user.ID, canvasID)
		return item, canvasOperationError(err)

	case "create_canvas":
		var in struct {
			ProjectID string                   `json:"project_id"`
			Name      string                   `json:"name"`
			Template  canvasservice.Template   `json:"template"`
			Document  *domaincanvas.DocumentV1 `json:"document"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		projectID, err := uuid.Parse(strings.TrimSpace(in.ProjectID))
		if err != nil {
			return nil, errs.BadRequest("invalid project_id")
		}
		if s.deps.Projects != nil {
			if _, err := s.deps.Projects.ResolveOwned(ctx, user.ID, projectID.String()); err != nil {
				return nil, err
			}
		}
		item, err := s.deps.Canvases.Create(ctx, canvasservice.CreateRequest{
			UserID: user.ID, ProjectID: projectID, Name: in.Name, Template: in.Template, Document: in.Document,
		})
		return item, canvasOperationError(err)

	case "update_canvas":
		var in struct {
			CanvasID                string `json:"canvas_id"`
			Name                    string `json:"name"`
			ExpectedMetadataVersion int64  `json:"expected_metadata_version"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
		if err != nil {
			return nil, errs.BadRequest("invalid canvas_id")
		}
		item, err := s.deps.Canvases.Rename(ctx, canvasservice.RenameRequest{
			UserID: user.ID, CanvasID: canvasID, Name: in.Name, ExpectedMetadataVersion: in.ExpectedMetadataVersion,
		})
		return item, canvasOperationError(err)

	case "duplicate_canvas":
		var in struct {
			CanvasID  string     `json:"canvas_id"`
			Name      string     `json:"name"`
			ProjectID *uuid.UUID `json:"project_id"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
		if err != nil {
			return nil, errs.BadRequest("invalid canvas_id")
		}
		if in.ProjectID != nil && s.deps.Projects != nil {
			if _, err := s.deps.Projects.ResolveOwned(ctx, user.ID, in.ProjectID.String()); err != nil {
				return nil, err
			}
		}
		item, err := s.deps.Canvases.Duplicate(ctx, canvasservice.DuplicateRequest{
			UserID: user.ID, CanvasID: canvasID, Name: in.Name, ProjectID: in.ProjectID,
		})
		return item, canvasOperationError(err)

	case "delete_canvas":
		var in struct {
			CanvasID                string `json:"canvas_id"`
			ExpectedMetadataVersion int64  `json:"expected_metadata_version"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
		if err != nil {
			return nil, errs.BadRequest("invalid canvas_id")
		}
		err = s.deps.Canvases.Delete(ctx, canvasservice.DeleteRequest{
			UserID: user.ID, CanvasID: canvasID, ExpectedMetadataVersion: in.ExpectedMetadataVersion,
		})
		if err != nil {
			return nil, canvasOperationError(err)
		}
		return canvasDeleteOutput{ID: canvasID, Status: "deleted"}, nil

	case "save_canvas_document":
		var in struct {
			CanvasID         string                  `json:"canvas_id"`
			ExpectedRevision int64                   `json:"expected_revision"`
			Document         domaincanvas.DocumentV1 `json:"document"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
		if err != nil {
			return nil, errs.BadRequest("invalid canvas_id")
		}
		item, err := s.deps.Canvases.SaveDocument(ctx, canvasservice.SaveDocumentRequest{
			UserID: user.ID, CanvasID: canvasID, ExpectedRevision: in.ExpectedRevision, Document: in.Document,
		})
		return item, canvasOperationError(err)

	case "estimate_canvas_node":
		var in struct {
			CanvasID string `json:"canvas_id"`
			NodeID   string `json:"node_id"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
		if err != nil {
			return nil, errs.BadRequest("invalid canvas_id")
		}
		if strings.TrimSpace(in.NodeID) == "" {
			return nil, errs.BadRequest("node_id is required")
		}
		est, err := s.deps.Canvases.Estimate(ctx, canvasservice.GenerateRequest{
			UserID: user.ID, UserGroupCode: user.GroupCode, UserGroupCodes: append([]string(nil), user.GroupCodes...), UserGroupMultiplier: user.GroupMultiplier,
			CanvasID: canvasID, NodeID: strings.TrimSpace(in.NodeID),
		})
		return est, canvasOperationError(err)

	case "generate_canvas_node":
		var in struct {
			CanvasID       string `json:"canvas_id"`
			NodeID         string `json:"node_id"`
			IdempotencyKey string `json:"idempotency_key"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
		if err != nil {
			return nil, errs.BadRequest("invalid canvas_id")
		}
		if strings.TrimSpace(in.NodeID) == "" {
			return nil, errs.BadRequest("node_id is required")
		}
		if strings.TrimSpace(in.IdempotencyKey) == "" || len(in.IdempotencyKey) > 128 {
			return nil, errs.BadRequest("idempotency_key of 1..128 characters required")
		}
		run, err := s.deps.Canvases.Generate(ctx, canvasservice.GenerateRequest{
			UserID: user.ID, UserGroupCode: user.GroupCode, UserGroupCodes: append([]string(nil), user.GroupCodes...), UserGroupMultiplier: user.GroupMultiplier,
			CanvasID: canvasID, NodeID: strings.TrimSpace(in.NodeID), IdempotencyKey: strings.TrimSpace(in.IdempotencyKey),
		})
		if err != nil {
			return nil, canvasOperationError(err)
		}
		return toCanvasRunSummary(run), nil

	case "list_canvas_runs":
		var in struct {
			CanvasID string `json:"canvas_id"`
			Refresh  bool   `json:"refresh"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
		if err != nil {
			return nil, errs.BadRequest("invalid canvas_id")
		}
		runs, err := s.deps.Canvases.ListRuns(ctx, user.ID, canvasID, in.Refresh)
		if err != nil {
			return nil, canvasOperationError(err)
		}
		items := make([]canvasRunSummary, 0, len(runs))
		for _, r := range runs {
			items = append(items, toCanvasRunSummary(r))
		}
		return itemsOutput[canvasRunSummary]{Items: items}, nil

	case "refresh_canvas_run", "cancel_canvas_run":
		var in struct {
			CanvasID string `json:"canvas_id"`
			RunID    string `json:"run_id"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
		if err != nil {
			return nil, errs.BadRequest("invalid canvas_id")
		}
		runID, err := uuid.Parse(strings.TrimSpace(in.RunID))
		if err != nil {
			return nil, errs.BadRequest("invalid run_id")
		}
		if op == "cancel_canvas_run" {
			run, err := s.deps.Canvases.CancelRun(ctx, user.ID, canvasID, runID)
			if err != nil {
				return nil, canvasOperationError(err)
			}
			return toCanvasRunSummary(run), nil
		}
		run, err := s.deps.Canvases.RefreshRun(ctx, user.ID, canvasID, runID)
		if err != nil {
			return nil, canvasOperationError(err)
		}
		return toCanvasRunSummary(run), nil

	case "attach_canvas_run_results":
		var in struct {
			CanvasID         string              `json:"canvas_id"`
			RunID            string              `json:"run_id"`
			RecoveryPosition *domaincanvas.Point `json:"recovery_position"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
		if err != nil {
			return nil, errs.BadRequest("invalid canvas_id")
		}
		runID, err := uuid.Parse(strings.TrimSpace(in.RunID))
		if err != nil {
			return nil, errs.BadRequest("invalid run_id")
		}
		run, err := s.deps.Canvases.AttachResults(ctx, canvasservice.AttachResultsRequest{
			UserID: user.ID, CanvasID: canvasID, RunID: runID, RecoveryPosition: in.RecoveryPosition,
		})
		if err != nil {
			return nil, canvasOperationError(err)
		}
		return toCanvasRunSummary(run), nil
	}
	return nil, errs.BadRequest("unknown canvas operation")
}

func (s *Service) storyboardOperation(ctx context.Context, user domainauth.User, op string, raw json.RawMessage) (any, error) {
	switch op {
	case "generate_storyboard_script":
		if s.deps.ScriptStudio == nil {
			return nil, unavailable()
		}
		var in struct {
			StoryText        string `json:"story_text"`
			ConnectedContext string `json:"connected_context"`
			TemplateID       string `json:"template_id"`
			TargetShotCount  int    `json:"target_shot_count"`
			AgentCode        string `json:"agent_code"`
			CanvasID         string `json:"canvas_id"`
			ScriptNodeID     string `json:"script_node_id"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		var targetCanvas canvasservice.Canvas
		hasCanvas := strings.TrimSpace(in.CanvasID) != ""
		if hasCanvas {
			if s.deps.Canvases == nil {
				return nil, unavailable()
			}
			cid, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
			if err != nil {
				return nil, errs.BadRequest("invalid canvas_id")
			}
			targetCanvas, err = s.deps.Canvases.Get(ctx, user.ID, cid)
			if err != nil {
				return nil, canvasOperationError(err)
			}
		}
		res, err := s.deps.ScriptStudio.GenerateScript(ctx, scriptstudio.GenerateScriptRequest{
			StoryText:        in.StoryText,
			ConnectedContext: in.ConnectedContext,
			TemplateID:       in.TemplateID,
			TargetShotCount:  in.TargetShotCount,
			AgentCode:        in.AgentCode,
		})
		if err != nil {
			return nil, err
		}
		out := storyboardScriptOutput{
			Title:        res.Title,
			Shots:        res.Shots,
			Assets:       res.Assets,
			ModelCode:    res.ModelCode,
			LatencyMS:    res.LatencyMS,
			InputTokens:  res.InputTokens,
			OutputTokens: res.OutputTokens,
		}
		if hasCanvas {
			scriptNodeID, saved, err := s.upsertCanvasScriptNode(ctx, user.ID, targetCanvas, strings.TrimSpace(in.ScriptNodeID), func(prev scriptNodePayload) scriptNodePayload {
				prev.Title = res.Title
				if strings.TrimSpace(in.StoryText) != "" {
					prev.StoryText = in.StoryText
				}
				if strings.TrimSpace(in.TemplateID) != "" {
					prev.TemplateID = in.TemplateID
				}
				if prev.TemplateID == "" {
					prev.TemplateID = "cinema-narrative"
				}
				prev.TargetShotCount = len(res.Shots)
				if prev.Step < 1 {
					prev.Step = 1
				}
				prev.Shots = toScriptNodeShots(res.Shots, prev.Shots)
				prev.Assets = res.Assets
				synth := textagent.BuildDeterministicCompositePrompts(res.Shots, res.Assets, "")
				if prev.SynthesizedBindings == nil {
					prev.SynthesizedBindings = make(map[string][]textagent.ShotAssetBinding, len(synth))
				}
				for _, item := range synth {
					prev.SynthesizedBindings[item.ShotID] = item.ReferenceBindings
				}
				return prev
			})
			if err != nil {
				return nil, canvasOperationError(err)
			}
			out.CanvasID = saved.ID.String()
			out.ScriptNodeID = scriptNodeID
			out.CanvasRevision = saved.Revision
		}
		return out, nil

	case "extract_storyboard_assets":
		var in struct {
			Shots          []textagent.StoryboardShot  `json:"shots"`
			ExistingAssets []textagent.StoryboardAsset `json:"existing_assets"`
			CanvasID       string                      `json:"canvas_id"`
			ScriptNodeID   string                      `json:"script_node_id"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		var targetCanvas canvasservice.Canvas
		hasCanvas := strings.TrimSpace(in.CanvasID) != ""
		scriptNodeID := strings.TrimSpace(in.ScriptNodeID)
		if hasCanvas {
			if s.deps.Canvases == nil {
				return nil, unavailable()
			}
			cid, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
			if err != nil {
				return nil, errs.BadRequest("invalid canvas_id")
			}
			targetCanvas, err = s.deps.Canvases.Get(ctx, user.ID, cid)
			if err != nil {
				return nil, canvasOperationError(err)
			}
			if len(in.Shots) == 0 {
				node, sp, err := findScriptNode(targetCanvas.Document, scriptNodeID)
				if err != nil {
					return nil, err
				}
				scriptNodeID = node.ID
				in.Shots = fromScriptNodeShots(sp.Shots)
				if len(in.ExistingAssets) == 0 {
					in.ExistingAssets = sp.Assets
				}
			}
		}
		svc := s.deps.ScriptStudio
		if svc == nil {
			svc = scriptstudio.NewService(nil, nil)
		}
		res, err := svc.ExtractAssets(ctx, scriptstudio.ExtractAssetsRequest{
			Shots:          in.Shots,
			ExistingAssets: in.ExistingAssets,
		})
		if err != nil {
			return nil, err
		}
		out := storyboardAssetsOutput{Assets: res.Assets}
		if hasCanvas {
			nodeID, saved, err := s.upsertCanvasScriptNode(ctx, user.ID, targetCanvas, scriptNodeID, func(prev scriptNodePayload) scriptNodePayload {
				prev.Assets = res.Assets
				if len(prev.Shots) == 0 && len(in.Shots) > 0 {
					prev.Shots = toScriptNodeShots(in.Shots, nil)
				}
				return prev
			})
			if err != nil {
				return nil, canvasOperationError(err)
			}
			out.CanvasID = saved.ID.String()
			out.ScriptNodeID = nodeID
			out.CanvasRevision = saved.Revision
		}
		return out, nil

	case "synthesize_storyboard_prompts":
		var in struct {
			Mode         string                      `json:"mode"`
			Shots        []textagent.StoryboardShot  `json:"shots"`
			Assets       []textagent.StoryboardAsset `json:"assets"`
			StyleHint    string                      `json:"style_hint"`
			CanvasID     string                      `json:"canvas_id"`
			ScriptNodeID string                      `json:"script_node_id"`
		}
		if err := decode(raw, &in); err != nil {
			return nil, err
		}
		var targetCanvas canvasservice.Canvas
		hasCanvas := strings.TrimSpace(in.CanvasID) != ""
		scriptNodeID := strings.TrimSpace(in.ScriptNodeID)
		if hasCanvas {
			if s.deps.Canvases == nil {
				return nil, unavailable()
			}
			cid, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
			if err != nil {
				return nil, errs.BadRequest("invalid canvas_id")
			}
			targetCanvas, err = s.deps.Canvases.Get(ctx, user.ID, cid)
			if err != nil {
				return nil, canvasOperationError(err)
			}
			if len(in.Shots) == 0 {
				node, sp, err := findScriptNode(targetCanvas.Document, scriptNodeID)
				if err != nil {
					return nil, err
				}
				scriptNodeID = node.ID
				in.Shots = fromScriptNodeShots(sp.Shots)
				if len(in.Assets) == 0 {
					in.Assets = sp.Assets
				}
			}
		}
		svc := s.deps.ScriptStudio
		if svc == nil {
			svc = scriptstudio.NewService(nil, nil)
		}
		res, err := svc.SynthesizePrompts(ctx, scriptstudio.SynthesizePromptsRequest{
			Mode:      in.Mode,
			Shots:     in.Shots,
			Assets:    in.Assets,
			StyleHint: in.StyleHint,
		})
		if err != nil {
			return nil, err
		}
		out := storyboardPromptsOutput{
			Mode:      res.Mode,
			ModelCode: res.ModelCode,
			Shots:     res.Shots,
		}
		if hasCanvas {
			nodeID, saved, err := s.upsertCanvasScriptNode(ctx, user.ID, targetCanvas, scriptNodeID, func(prev scriptNodePayload) scriptNodePayload {
				if len(prev.Shots) == 0 && len(in.Shots) > 0 {
					prev.Shots = toScriptNodeShots(in.Shots, nil)
				}
				if prev.SynthesizedBindings == nil {
					prev.SynthesizedBindings = make(map[string][]textagent.ShotAssetBinding, len(res.Shots))
				}
				byID := make(map[string]textagent.SynthesizedShotResult, len(res.Shots))
				for _, r := range res.Shots {
					byID[r.ShotID] = r
					prev.SynthesizedBindings[r.ShotID] = r.ReferenceBindings
				}
				for i := range prev.Shots {
					if r, ok := byID[prev.Shots[i].ID]; ok {
						prev.Shots[i].FinalPrompt = r.FinalPrompt
						prev.Shots[i].VideoMotionPrompt = r.VideoMotionPrompt
					}
				}
				return prev
			})
			if err != nil {
				return nil, canvasOperationError(err)
			}
			out.CanvasID = saved.ID.String()
			out.ScriptNodeID = nodeID
			out.CanvasRevision = saved.Revision
		}
		return out, nil

	case "build_storyboard_canvas_nodes":
		return s.buildStoryboardCanvasNodes(ctx, user, raw)
	}
	return nil, errs.BadRequest("unknown storyboard operation")
}

func (s *Service) buildStoryboardCanvasNodes(ctx context.Context, user domainauth.User, raw json.RawMessage) (storyboardMaterializeOutput, error) {
	if s.deps.Canvases == nil {
		return storyboardMaterializeOutput{}, unavailable()
	}
	var in struct {
		CanvasID          string   `json:"canvas_id"`
		ScriptNodeID      string   `json:"script_node_id"`
		Stage             string   `json:"stage"` // "assets" | "keyframes" | "videos"
		RouteModelCode    string   `json:"route_model_code"`
		AspectRatio       string   `json:"aspect_ratio"`
		BaseResolution    string   `json:"base_resolution"`
		SizeMode          string   `json:"size_mode"`
		Resolution        string   `json:"resolution"`
		AudioMode         string   `json:"audio_mode"`
		VideoChainMode    string   `json:"video_chain_mode"` // "from_keyframe" | "direct_text"
		DirectorStyleID   string   `json:"director_style_id"`
		DirectorPaletteID string   `json:"director_palette_id"`
		DirectorCompID    string   `json:"director_comp_id"`
		ShotIDs           []string `json:"shot_ids"`
		AssetIDs          []string `json:"asset_ids"`
		AutoGenerate      bool     `json:"auto_generate"`
		IdempotencyKey    string   `json:"idempotency_key"`
	}
	if err := decode(raw, &in); err != nil {
		return storyboardMaterializeOutput{}, err
	}
	canvasID, err := uuid.Parse(strings.TrimSpace(in.CanvasID))
	if err != nil {
		return storyboardMaterializeOutput{}, errs.BadRequest("invalid canvas_id")
	}
	stage := strings.ToLower(strings.TrimSpace(in.Stage))
	if stage != "assets" && stage != "keyframes" && stage != "videos" {
		return storyboardMaterializeOutput{}, errs.BadRequest("stage must be one of: assets, keyframes, videos")
	}
	if in.AutoGenerate && (strings.TrimSpace(in.IdempotencyKey) == "" || len(in.IdempotencyKey) > 120) {
		return storyboardMaterializeOutput{}, errs.BadRequest("idempotency_key of 1..120 characters is required when auto_generate is true")
	}
	canvasObj, err := s.deps.Canvases.Get(ctx, user.ID, canvasID)
	if err != nil {
		return storyboardMaterializeOutput{}, canvasOperationError(err)
	}
	doc := domaincanvas.NormalizeCollections(canvasObj.Document)
	scriptNode, sp, err := findScriptNode(doc, strings.TrimSpace(in.ScriptNodeID))
	if err != nil {
		return storyboardMaterializeOutput{}, err
	}
	// Sync any already-generated canvas asset_ids back into script assets so live references resolve automatically.
	nodeByID := make(map[string]domaincanvas.Node, len(doc.Nodes))
	for _, n := range doc.Nodes {
		nodeByID[n.ID] = n
	}
	for i := range sp.Assets {
		if sp.Assets[i].CanvasNodeID != "" {
			if n, ok := nodeByID[sp.Assets[i].CanvasNodeID]; ok && strings.TrimSpace(n.AssetID) != "" {
				sp.Assets[i].AssetID = n.AssetID
			}
		}
	}

	selectedModel := strings.TrimSpace(in.RouteModelCode)
	aspectRatio := strings.TrimSpace(in.AspectRatio)
	if aspectRatio == "" {
		aspectRatio = "16:9"
	}
	baseRes := strings.ToLower(strings.TrimSpace(in.BaseResolution))
	if baseRes == "" {
		baseRes = "1k"
	}
	sizeMode := strings.ToLower(strings.TrimSpace(in.SizeMode))
	warnings := make([]string, 0)
	createdNodeIDs := make([]string, 0)
	targetNodeIDs := make([]string, 0)
	skippedCount := 0
	wiredRefs := 0
	groupID := ""

	var imgModel *domainmodelhub.VisibleRouteModel
	var vidModel *videorouting.CapabilityResponse
	if stage == "assets" || stage == "keyframes" {
		imgModel = s.resolvePreferredImageModel(ctx, user.GroupCodes, selectedModel)
		if selectedModel == "" && imgModel != nil {
			selectedModel = imgModel.Code
		}
		if selectedModel == "" {
			return storyboardMaterializeOutput{}, errs.BadRequest("route_model_code is required (no enabled image model found)")
		}
		if sizeMode == "" {
			if imgModel != nil && len(imgModel.SizeModes) > 0 {
				if containsString(imgModel.SizeModes, "ratio") {
					sizeMode = "ratio"
				} else {
					sizeMode = imgModel.SizeModes[0]
				}
			} else {
				sizeMode = "ratio"
			}
		}
		if imgModel != nil && len(imgModel.BaseResolution) > 0 && !containsString(imgModel.BaseResolution, baseRes) {
			baseRes = imgModel.BaseResolution[0]
		}
	} else {
		vidModel = s.resolvePreferredVideoModel(ctx, user.GroupCodes, selectedModel)
		if selectedModel == "" && vidModel != nil {
			selectedModel = vidModel.RouteModelCode
		}
		if selectedModel == "" {
			return storyboardMaterializeOutput{}, errs.BadRequest("route_model_code is required (no enabled video model found)")
		}
	}

	edgeExists := func(src, dst string, role domaincanvas.InputRole) bool {
		for _, e := range doc.Edges {
			if e.Source == src && e.Target == dst && e.InputRole == role {
				return true
			}
		}
		return false
	}

	// Compute clean non-overlapping lane positions right of the script node.
	baseX := math.Round(scriptNode.Position.X + scriptNode.Size.Width + 140)
	baseY := math.Round(scriptNode.Position.Y)
	for _, n := range doc.Nodes {
		if n.ID != scriptNode.ID && n.Position.X >= baseX-60 {
			if bottom := n.Position.Y + n.Size.Height + 120; bottom > baseY {
				baseY = math.Round(bottom)
			}
		}
	}
	titlePrefix := strings.TrimSpace(sp.Title)
	if titlePrefix == "" {
		titlePrefix = "短剧分镜"
	}

	switch stage {
	case "assets":
		if len(sp.Assets) == 0 {
			return storyboardMaterializeOutput{}, errs.BadRequest("script node contains no assets; run generate_storyboard_script or extract_storyboard_assets first")
		}
		allowFilter := toStringSet(in.AssetIDs)
		nodeW, nodeH := canvasSizeForRatio(aspectRatio, 300)
		groupMembers := make([]string, 0, len(sp.Assets))
		col := 0
		for i := range sp.Assets {
			asset := &sp.Assets[i]
			if len(allowFilter) > 0 && !allowFilter[asset.ID] && !allowFilter[asset.Name] {
				continue
			}
			if existing, ok := nodeByID[asset.CanvasNodeID]; ok && existing.ID != "" {
				groupMembers = append(groupMembers, existing.ID)
				if strings.TrimSpace(existing.AssetID) == "" {
					targetNodeIDs = append(targetNodeIDs, existing.ID)
				} else {
					skippedCount++
				}
				continue
			}
			nodeID := "sb-asset-" + uuid.NewString()[:8]
			x := baseX + float64(col%4)*(nodeW+44)
			y := baseY + float64(col/4)*(nodeH+72)
			col++
			categoryLabel := map[string]string{"character": "角色", "scene": "场景", "prop": "道具"}[asset.Category]
			if categoryLabel == "" {
				categoryLabel = "资产"
			}
			draft := map[string]any{
				"route_model_code":   selectedModel,
				"task_type":          "text_to_image",
				"prompt":             asset.Description,
				"prompt_template":    asset.Description,
				"size_mode":          sizeMode,
				"aspect_ratio":       aspectRatio,
				"base_resolution":    baseRes,
				"quality":            "auto",
				"output_image_count": 1,
			}
			applyDirectorDraft(draft, in.DirectorStyleID, in.DirectorPaletteID, in.DirectorCompID)
			payloadRaw, _ := json.Marshal(map[string]any{
				"title":           fmt.Sprintf("[%s] @%s", categoryLabel, asset.Name),
				"name":            asset.Name,
				"script_node_id":  scriptNode.ID,
				"script_asset_id": asset.ID,
				"draft":           draft,
			})
			node := domaincanvas.Node{
				ID:       nodeID,
				Type:     domaincanvas.NodeTypeImageV2,
				Position: domaincanvas.Point{X: x, Y: y},
				Size:     domaincanvas.Size{Width: nodeW, Height: nodeH},
				Payload:  payloadRaw,
			}
			doc.Nodes = append(doc.Nodes, node)
			nodeByID[node.ID] = node
			if !edgeExists(scriptNode.ID, node.ID, domaincanvas.InputRoleScriptContext) {
				doc.Edges = append(doc.Edges, domaincanvas.Edge{
					ID:        "edge-" + uuid.NewString()[:8],
					Source:    scriptNode.ID,
					Target:    node.ID,
					InputRole: domaincanvas.InputRoleScriptContext,
				})
			}
			asset.CanvasNodeID = node.ID
			createdNodeIDs = append(createdNodeIDs, node.ID)
			targetNodeIDs = append(targetNodeIDs, node.ID)
			groupMembers = append(groupMembers, node.ID)
		}
		sp.AssetModelCode = selectedModel
		sp.AssetAspectRatio = aspectRatio
		if len(groupMembers) > 0 {
			groupID = "grp-sb-assets-" + uuid.NewString()[:8]
			doc.Groups = append(doc.Groups, domaincanvas.Group{
				ID:         groupID,
				Label:      truncateRunes("资产设定 · "+titlePrefix, 64),
				Background: "#1e293b",
				NodeIDs:    capGroupMembers(groupMembers),
			})
		}

	case "keyframes":
		if len(sp.Shots) == 0 {
			return storyboardMaterializeOutput{}, errs.BadRequest("script node contains no shots; run generate_storyboard_script first")
		}
		allowFilter := toStringSet(in.ShotIDs)
		maxRefCount := 0
		if imgModel != nil {
			maxRefCount = effectiveImageMaxRef(*imgModel)
		}
		if maxRefCount == 0 && imgModel != nil {
			warnings = append(warnings, fmt.Sprintf("model %s does not accept reference images; keyframes will run as text_to_image", selectedModel))
		}
		nodeW, nodeH := canvasSizeForRatio(aspectRatio, 320)
		groupMembers := make([]string, 0, len(sp.Shots))
		col := 0
		synth := textagent.BuildDeterministicCompositePrompts(fromScriptNodeShots(sp.Shots), sp.Assets, "")
		synthByID := make(map[string]textagent.SynthesizedShotResult, len(synth))
		for _, item := range synth {
			synthByID[item.ShotID] = item
		}
		assetByName := make(map[string]textagent.StoryboardAsset, len(sp.Assets))
		for _, a := range sp.Assets {
			assetByName[strings.TrimPrefix(strings.TrimSpace(a.Name), "@")] = a
		}
		for i := range sp.Shots {
			sh := &sp.Shots[i]
			if len(allowFilter) > 0 && !allowFilter[sh.ID] && !allowFilter[fmt.Sprintf("S%02d", sh.ShotNumber)] {
				continue
			}
			if existing, ok := nodeByID[sh.KeyframeNodeID]; ok && existing.ID != "" {
				groupMembers = append(groupMembers, existing.ID)
				if strings.TrimSpace(existing.AssetID) == "" {
					targetNodeIDs = append(targetNodeIDs, existing.ID)
				} else {
					skippedCount++
				}
				continue
			}
			promptText := strings.TrimSpace(sh.FinalPrompt)
			if promptText == "" {
				if sy, ok := synthByID[sh.ID]; ok {
					promptText = sy.FinalPrompt
				} else {
					promptText = sh.VisualDescription
				}
			}
			// Collect ready reference asset canvas nodes mentioned in this shot.
			readyRefNodes := make([]domaincanvas.Node, 0, maxRefCount)
			seenAssets := map[string]bool{}
			if sy, ok := synthByID[sh.ID]; ok {
				for _, b := range sy.ReferenceBindings {
					if maxRefCount <= 0 || len(readyRefNodes) >= maxRefCount {
						break
					}
					a, ok := assetByName[strings.TrimPrefix(strings.TrimSpace(b.TagName), "@")]
					if !ok || a.CanvasNodeID == "" {
						continue
					}
					srcNode, ok := nodeByID[a.CanvasNodeID]
					if !ok || strings.TrimSpace(srcNode.AssetID) == "" || seenAssets[srcNode.AssetID] {
						continue
					}
					seenAssets[srcNode.AssetID] = true
					readyRefNodes = append(readyRefNodes, srcNode)
				}
			}
			taskType := "text_to_image"
			if len(readyRefNodes) > 0 {
				taskType = "image_edit"
			}
			nodeID := fmt.Sprintf("sb-kf-%02d-%s", sh.ShotNumber, uuid.NewString()[:6])
			x := baseX + float64(col%4)*(nodeW+44)
			y := baseY + float64(col/4)*(nodeH+72)
			col++
			draft := map[string]any{
				"route_model_code":   selectedModel,
				"task_type":          taskType,
				"prompt":             promptText,
				"prompt_template":    promptText,
				"size_mode":          sizeMode,
				"aspect_ratio":       aspectRatio,
				"base_resolution":    baseRes,
				"quality":            "auto",
				"output_image_count": 1,
			}
			applyDirectorDraft(draft, in.DirectorStyleID, in.DirectorPaletteID, in.DirectorCompID)
			payloadRaw, _ := json.Marshal(map[string]any{
				"title":          fmt.Sprintf("分镜 S%02d · %s", sh.ShotNumber, sh.ShotSize),
				"name":           fmt.Sprintf("S%02d", sh.ShotNumber),
				"script_node_id": scriptNode.ID,
				"shot_id":        sh.ID,
				"shot_number":    sh.ShotNumber,
				"draft":          draft,
			})
			node := domaincanvas.Node{
				ID:       nodeID,
				Type:     domaincanvas.NodeTypeImageV2,
				Position: domaincanvas.Point{X: x, Y: y},
				Size:     domaincanvas.Size{Width: nodeW, Height: nodeH},
				Payload:  payloadRaw,
			}
			doc.Nodes = append(doc.Nodes, node)
			nodeByID[node.ID] = node
			doc.Edges = append(doc.Edges, domaincanvas.Edge{
				ID:        "edge-" + uuid.NewString()[:8],
				Source:    scriptNode.ID,
				Target:    node.ID,
				InputRole: domaincanvas.InputRoleScriptContext,
			})
			for ord, refNode := range readyRefNodes {
				doc.Edges = append(doc.Edges, domaincanvas.Edge{
					ID:        "edge-" + uuid.NewString()[:8],
					Source:    refNode.ID,
					Target:    node.ID,
					InputRole: domaincanvas.InputRoleReference,
					Ordinal:   ord,
				})
				wiredRefs++
			}
			sh.KeyframeNodeID = node.ID
			createdNodeIDs = append(createdNodeIDs, node.ID)
			targetNodeIDs = append(targetNodeIDs, node.ID)
			groupMembers = append(groupMembers, node.ID)
		}
		sp.ShotImageModelCode = selectedModel
		if len(groupMembers) > 0 {
			groupID = "grp-sb-kf-" + uuid.NewString()[:8]
			doc.Groups = append(doc.Groups, domaincanvas.Group{
				ID:         groupID,
				Label:      truncateRunes("分镜画面 · "+titlePrefix, 64),
				Background: "#172554",
				NodeIDs:    capGroupMembers(groupMembers),
			})
		}

	case "videos":
		if len(sp.Shots) == 0 {
			return storyboardMaterializeOutput{}, errs.BadRequest("script node contains no shots; run generate_storyboard_script first")
		}
		allowFilter := toStringSet(in.ShotIDs)
		chainMode := strings.ToLower(strings.TrimSpace(in.VideoChainMode))
		if chainMode == "" {
			chainMode = "from_keyframe"
		}
		resolution := strings.ToLower(strings.TrimSpace(in.Resolution))
		if resolution == "" {
			resolution = "720p"
		}
		audioMode := strings.ToLower(strings.TrimSpace(in.AudioMode))
		if audioMode != string(domainvideo.AudioModeSilent) && audioMode != string(domainvideo.AudioModeGenerated) {
			audioMode = string(domainvideo.AudioModeGenerated)
		}
		nodeW, nodeH := canvasSizeForRatio(aspectRatio, 340)
		groupMembers := make([]string, 0, len(sp.Shots))
		col := 0
		synth := textagent.BuildDeterministicCompositePrompts(fromScriptNodeShots(sp.Shots), sp.Assets, "")
		synthByID := make(map[string]textagent.SynthesizedShotResult, len(synth))
		for _, item := range synth {
			synthByID[item.ShotID] = item
		}
		for i := range sp.Shots {
			sh := &sp.Shots[i]
			if len(allowFilter) > 0 && !allowFilter[sh.ID] && !allowFilter[fmt.Sprintf("S%02d", sh.ShotNumber)] {
				continue
			}
			if existing, ok := nodeByID[sh.VideoNodeID]; ok && existing.ID != "" {
				groupMembers = append(groupMembers, existing.ID)
				if strings.TrimSpace(existing.AssetID) == "" {
					targetNodeIDs = append(targetNodeIDs, existing.ID)
				} else {
					skippedCount++
				}
				continue
			}
			motionPrompt := strings.TrimSpace(sh.VideoMotionPrompt)
			if motionPrompt == "" {
				if sy, ok := synthByID[sh.ID]; ok {
					motionPrompt = sy.VideoMotionPrompt
				} else {
					motionPrompt = sh.VisualDescription
				}
			}
			dur := sh.DurationSec
			if dur <= 0 {
				dur = 5
			}
			var keyframeNode *domaincanvas.Node
			if chainMode == "from_keyframe" && sh.KeyframeNodeID != "" {
				if kf, ok := nodeByID[sh.KeyframeNodeID]; ok && strings.TrimSpace(kf.AssetID) != "" {
					kfCopy := kf
					keyframeNode = &kfCopy
				} else if ok {
					warnings = append(warnings, fmt.Sprintf("shot S%02d keyframe node %s has no attached asset_id yet; falling back to text_to_video", sh.ShotNumber, sh.KeyframeNodeID))
				}
			}
			taskType := string(domainvideo.TaskTypeTextToVideo)
			if keyframeNode != nil {
				taskType = string(domainvideo.TaskTypeImageToVideo)
			}
			nodeID := fmt.Sprintf("sb-vid-%02d-%s", sh.ShotNumber, uuid.NewString()[:6])
			x := baseX + float64(col%4)*(nodeW+44)
			y := baseY + float64(col/4)*(nodeH+72)
			col++
			draft := map[string]any{
				"route_model_code": selectedModel,
				"task_type":        taskType,
				"prompt_template":  motionPrompt,
				"duration_seconds": dur,
				"resolution":       resolution,
				"aspect_ratio":     aspectRatio,
				"audio_mode":       audioMode,
				"output_count":     1,
			}
			applyDirectorDraft(draft, in.DirectorStyleID, in.DirectorPaletteID, in.DirectorCompID)
			payloadRaw, _ := json.Marshal(map[string]any{
				"title":          fmt.Sprintf("视频 S%02d · %ds", sh.ShotNumber, dur),
				"name":           fmt.Sprintf("V%02d", sh.ShotNumber),
				"script_node_id": scriptNode.ID,
				"shot_id":        sh.ID,
				"shot_number":    sh.ShotNumber,
				"draft":          draft,
			})
			node := domaincanvas.Node{
				ID:       nodeID,
				Type:     domaincanvas.NodeTypeVideoV2,
				Position: domaincanvas.Point{X: x, Y: y},
				Size:     domaincanvas.Size{Width: nodeW, Height: nodeH},
				Payload:  payloadRaw,
			}
			doc.Nodes = append(doc.Nodes, node)
			nodeByID[node.ID] = node
			doc.Edges = append(doc.Edges, domaincanvas.Edge{
				ID:        "edge-" + uuid.NewString()[:8],
				Source:    scriptNode.ID,
				Target:    node.ID,
				InputRole: domaincanvas.InputRoleScriptContext,
			})
			if keyframeNode != nil {
				doc.Edges = append(doc.Edges, domaincanvas.Edge{
					ID:        "edge-" + uuid.NewString()[:8],
					Source:    keyframeNode.ID,
					Target:    node.ID,
					InputRole: domaincanvas.InputRoleFirstFrame,
					Ordinal:   0,
				})
				wiredRefs++
			}
			sh.VideoNodeID = node.ID
			createdNodeIDs = append(createdNodeIDs, node.ID)
			targetNodeIDs = append(targetNodeIDs, node.ID)
			groupMembers = append(groupMembers, node.ID)
		}
		sp.ShotVideoModelCode = selectedModel
		sp.ShotVideoResolution = resolution
		sp.ShotVideoAudioMode = audioMode
		sp.VideoChainMode = chainMode
		if len(groupMembers) > 0 {
			groupID = "grp-sb-vid-" + uuid.NewString()[:8]
			doc.Groups = append(doc.Groups, domaincanvas.Group{
				ID:         groupID,
				Label:      truncateRunes("分镜视频 · "+titlePrefix, 64),
				Background: "#3b0764",
				NodeIDs:    capGroupMembers(groupMembers),
			})
		}
	}

	// Write updated script payload back onto the script_v2 node.
	updatedScriptRaw, _ := json.Marshal(sp)
	for i := range doc.Nodes {
		if doc.Nodes[i].ID == scriptNode.ID {
			doc.Nodes[i].Payload = updatedScriptRaw
			break
		}
	}

	saved, err := s.deps.Canvases.SaveDocument(ctx, canvasservice.SaveDocumentRequest{
		UserID:           user.ID,
		CanvasID:         canvasObj.ID,
		ExpectedRevision: canvasObj.Revision,
		Document:         doc,
	})
	if err != nil {
		return storyboardMaterializeOutput{}, canvasOperationError(err)
	}

	var runs []canvasRunSummary
	if in.AutoGenerate && len(targetNodeIDs) > 0 {
		runs = make([]canvasRunSummary, 0, len(targetNodeIDs))
		for idx, targetID := range targetNodeIDs {
			run, genErr := s.deps.Canvases.Generate(ctx, canvasservice.GenerateRequest{
				UserID:              user.ID,
				UserGroupCode:       user.GroupCode,
				UserGroupCodes:      append([]string(nil), user.GroupCodes...),
				UserGroupMultiplier: user.GroupMultiplier,
				CanvasID:            saved.ID,
				NodeID:              targetID,
				IdempotencyKey:      fmt.Sprintf("%s-%s-%d", strings.TrimSpace(in.IdempotencyKey), stage, idx),
			})
			if genErr != nil {
				warnings = append(warnings, fmt.Sprintf("auto_generate node %s failed: %v", targetID, genErr))
				continue
			}
			runs = append(runs, toCanvasRunSummary(run))
		}
	}

	return storyboardMaterializeOutput{
		CanvasID:            saved.ID,
		ScriptNodeID:        scriptNode.ID,
		Stage:               stage,
		CanvasRevision:      saved.Revision,
		GroupID:             groupID,
		CreatedNodeIDs:      createdNodeIDs,
		TargetNodeIDs:       targetNodeIDs,
		SkippedCount:        skippedCount,
		WiredReferenceCount: wiredRefs,
		Runs:                runs,
		Warnings:            warnings,
	}, nil
}

func (s *Service) upsertCanvasScriptNode(ctx context.Context, userID int64, canvasObj canvasservice.Canvas, scriptNodeID string, mutate func(scriptNodePayload) scriptNodePayload) (string, canvasservice.Canvas, error) {
	doc := domaincanvas.NormalizeCollections(canvasObj.Document)
	idx := -1
	if scriptNodeID != "" {
		for i, n := range doc.Nodes {
			if n.ID == scriptNodeID {
				if n.Type != domaincanvas.NodeTypeScriptV2 {
					return "", canvasservice.Canvas{}, errs.BadRequest("referenced node is not a script_v2 node")
				}
				idx = i
				break
			}
		}
	}
	var payload scriptNodePayload
	if idx >= 0 {
		_ = json.Unmarshal(doc.Nodes[idx].Payload, &payload)
		payload = mutate(payload)
		raw, _ := json.Marshal(payload)
		doc.Nodes[idx].Payload = raw
		scriptNodeID = doc.Nodes[idx].ID
	} else {
		if scriptNodeID == "" {
			scriptNodeID = "script-" + uuid.NewString()[:8]
		}
		payload = mutate(scriptNodePayload{Step: 1, TemplateID: "cinema-narrative", SynthesizedBindings: map[string][]textagent.ShotAssetBinding{}})
		raw, _ := json.Marshal(payload)
		doc.Nodes = append(doc.Nodes, domaincanvas.Node{
			ID:       scriptNodeID,
			Type:     domaincanvas.NodeTypeScriptV2,
			Position: domaincanvas.Point{X: 80, Y: 100},
			Size:     domaincanvas.Size{Width: 440, Height: 308},
			Payload:  raw,
		})
	}
	saved, err := s.deps.Canvases.SaveDocument(ctx, canvasservice.SaveDocumentRequest{
		UserID:           userID,
		CanvasID:         canvasObj.ID,
		ExpectedRevision: canvasObj.Revision,
		Document:         doc,
	})
	return scriptNodeID, saved, err
}

func findScriptNode(doc domaincanvas.DocumentV1, scriptNodeID string) (domaincanvas.Node, scriptNodePayload, error) {
	var found *domaincanvas.Node
	for i := range doc.Nodes {
		n := &doc.Nodes[i]
		if scriptNodeID != "" {
			if n.ID == scriptNodeID {
				if n.Type != domaincanvas.NodeTypeScriptV2 {
					return domaincanvas.Node{}, scriptNodePayload{}, errs.BadRequest("node is not a script_v2 node")
				}
				found = n
				break
			}
		} else if n.Type == domaincanvas.NodeTypeScriptV2 {
			found = n
			break
		}
	}
	if found == nil {
		return domaincanvas.Node{}, scriptNodePayload{}, errs.New(404, errs.CodeNotFound, "script_v2 node not found on canvas")
	}
	var sp scriptNodePayload
	_ = json.Unmarshal(found.Payload, &sp)
	if sp.SynthesizedBindings == nil {
		sp.SynthesizedBindings = map[string][]textagent.ShotAssetBinding{}
	}
	return *found, sp, nil
}

func toScriptNodeShots(shots []textagent.StoryboardShot, existing []scriptNodeShot) []scriptNodeShot {
	prevByID := make(map[string]scriptNodeShot, len(existing))
	for _, e := range existing {
		prevByID[e.ID] = e
	}
	out := make([]scriptNodeShot, 0, len(shots))
	for _, s := range shots {
		prev := prevByID[s.ID]
		out = append(out, scriptNodeShot{
			ID:                s.ID,
			ShotNumber:        s.ShotNumber,
			DurationSec:       s.DurationSec,
			VisualDescription: s.VisualDescription,
			ShotSize:          s.ShotSize,
			LightingMood:      s.LightingMood,
			DialogueVoiceover: s.DialogueVoiceover,
			SoundEffects:      s.SoundEffects,
			CameraMovement:    s.CameraMovement,
			FinalPrompt:       s.FinalPrompt,
			VideoMotionPrompt: s.VideoMotionPrompt,
			MentionedAssets:   s.MentionedAssets,
			KeyframeNodeID:    prev.KeyframeNodeID,
			VideoNodeID:       prev.VideoNodeID,
		})
	}
	return out
}

func fromScriptNodeShots(shots []scriptNodeShot) []textagent.StoryboardShot {
	out := make([]textagent.StoryboardShot, 0, len(shots))
	for _, s := range shots {
		out = append(out, textagent.StoryboardShot{
			ID:                s.ID,
			ShotNumber:        s.ShotNumber,
			DurationSec:       s.DurationSec,
			VisualDescription: s.VisualDescription,
			ShotSize:          s.ShotSize,
			LightingMood:      s.LightingMood,
			DialogueVoiceover: s.DialogueVoiceover,
			SoundEffects:      s.SoundEffects,
			CameraMovement:    s.CameraMovement,
			FinalPrompt:       s.FinalPrompt,
			VideoMotionPrompt: s.VideoMotionPrompt,
			MentionedAssets:   s.MentionedAssets,
		})
	}
	return out
}

func (s *Service) resolvePreferredImageModel(ctx context.Context, groupCodes []string, requested string) *domainmodelhub.VisibleRouteModel {
	if s.deps.ImageModels == nil {
		return nil
	}
	resp, err := s.deps.ImageModels.ListForGroups(ctx, groupCodes)
	if err != nil || len(resp.ModelGroups) == 0 {
		return nil
	}
	if requested != "" {
		for i := range resp.ModelGroups {
			if strings.EqualFold(resp.ModelGroups[i].Code, requested) {
				m := resp.ModelGroups[i]
				return &m
			}
		}
		return nil
	}
	for i := range resp.ModelGroups {
		if effectiveImageMaxRef(resp.ModelGroups[i]) > 0 {
			m := resp.ModelGroups[i]
			return &m
		}
	}
	m := resp.ModelGroups[0]
	return &m
}

func (s *Service) resolvePreferredVideoModel(ctx context.Context, groupCodes []string, requested string) *videorouting.CapabilityResponse {
	if s.deps.VideoModels == nil {
		return nil
	}
	resp, err := s.deps.VideoModels.ListCapabilities(ctx, groupCodes)
	if err != nil || len(resp.Groups) == 0 {
		return nil
	}
	if requested != "" {
		for i := range resp.Groups {
			if strings.EqualFold(resp.Groups[i].RouteModelCode, requested) {
				m := resp.Groups[i]
				return &m
			}
		}
		return nil
	}
	m := resp.Groups[0]
	return &m
}

func effectiveImageMaxRef(m domainmodelhub.VisibleRouteModel) int {
	if editCap, ok := m.CapabilitiesByTaskType["image_edit"]; ok {
		if editCap.MaxReferenceImageCount > 0 {
			return editCap.MaxReferenceImageCount
		}
		return 0
	}
	return m.MaxReferenceImageCount
}

func applyDirectorDraft(draft map[string]any, styleID, paletteID, compID string) {
	if s := strings.TrimSpace(styleID); s != "" {
		draft["director_style_id"] = s
	}
	if p := strings.TrimSpace(paletteID); p != "" {
		draft["director_palette_id"] = p
	}
	if c := strings.TrimSpace(compID); c != "" {
		draft["director_comp_id"] = c
	}
}

func canvasSizeForRatio(ratio string, baseWidth float64) (float64, float64) {
	switch strings.TrimSpace(ratio) {
	case "9:16":
		return 240, 426
	case "3:4":
		return 270, 360
	case "1:1":
		return 300, 300
	case "4:3":
		return 320, 240
	case "21:9":
		return 380, 164
	default:
		return baseWidth, math.Round(baseWidth * 9 / 16)
	}
}

func toStringSet(items []string) map[string]bool {
	if len(items) == 0 {
		return nil
	}
	set := make(map[string]bool, len(items))
	for _, v := range items {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			set[trimmed] = true
		}
	}
	return set
}

func containsString(list []string, target string) bool {
	for _, item := range list {
		if strings.EqualFold(strings.TrimSpace(item), strings.TrimSpace(target)) {
			return true
		}
	}
	return false
}

func capGroupMembers(ids []string) []string {
	if len(ids) > 64 {
		return ids[:64]
	}
	return ids
}

func truncateRunes(s string, maxRunes int) string {
	r := []rune(s)
	if len(r) <= maxRunes {
		return s
	}
	return string(r[:maxRunes])
}
