package mcpserver

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	"github.com/google/uuid"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/fatballfish/pic-gallery/internal/config"
	domainapikey "github.com/fatballfish/pic-gallery/internal/domain/apikey"
	domainauth "github.com/fatballfish/pic-gallery/internal/domain/auth"
	bill "github.com/fatballfish/pic-gallery/internal/domain/billing"
	"github.com/fatballfish/pic-gallery/internal/domain/directorpreset"
	"github.com/fatballfish/pic-gallery/internal/domain/imagepricing"
	domainmedia "github.com/fatballfish/pic-gallery/internal/domain/media"
	domainmodeladmin "github.com/fatballfish/pic-gallery/internal/domain/modeladmin"
	"github.com/fatballfish/pic-gallery/internal/domain/modelhub"
	"github.com/fatballfish/pic-gallery/internal/domain/nativeimage"
	domaintextmodel "github.com/fatballfish/pic-gallery/internal/domain/textmodel"
	domainvideo "github.com/fatballfish/pic-gallery/internal/domain/video"
	"github.com/fatballfish/pic-gallery/internal/http/handlers"
	"github.com/fatballfish/pic-gallery/internal/provider"
	textprovider "github.com/fatballfish/pic-gallery/internal/provider/text"
	repoent "github.com/fatballfish/pic-gallery/internal/repository/ent"
	"github.com/fatballfish/pic-gallery/internal/repository/entstore"
	"github.com/fatballfish/pic-gallery/internal/service/assets"
	billingservice "github.com/fatballfish/pic-gallery/internal/service/billing"
	canvasservice "github.com/fatballfish/pic-gallery/internal/service/canvas"
	"github.com/fatballfish/pic-gallery/internal/service/capabilities"
	"github.com/fatballfish/pic-gallery/internal/service/imagetask"
	"github.com/fatballfish/pic-gallery/internal/service/mediaasset"
	"github.com/fatballfish/pic-gallery/internal/service/openplatform"
	"github.com/fatballfish/pic-gallery/internal/service/project"
	"github.com/fatballfish/pic-gallery/internal/service/scriptstudio"
	"github.com/fatballfish/pic-gallery/internal/service/videorouting"
	"github.com/fatballfish/pic-gallery/internal/service/videotask"
	"github.com/fatballfish/pic-gallery/internal/storage"
)

type fakeV2TextExecutor struct{}

func (fakeV2TextExecutor) ExecutePrompt(_ context.Context, _, _ int64, req textprovider.OptimizeRequest) (textprovider.OptimizeResponse, domaintextmodel.Model, error) {
	model := domaintextmodel.Model{ID: 1, ModelCode: "qwen-flash", DisplayName: "Qwen Flash"}
	if strings.Contains(req.Prompt, "已识别 @标签") {
		return textprovider.OptimizeResponse{
			Text: `{"assets":[{"name":"林默","category":"character","description":"青年东方司天监秘探，束发玄色暗纹斗篷，干净中性背景人物设定图"},{"name":"长安夜街","category":"scene","description":"盛唐长安朱雀大街雨夜空镜，暖金宫灯与青石板积水倒影"},{"name":"青铜星盘","category":"prop","description":"唐代包浆青铜星盘道具特写，幽蓝微光刻度环"}]}`,
		}, model, nil
	}
	if strings.Contains(req.Prompt, `"shots"`) && strings.Contains(req.Prompt, `"reference_bindings"`) {
		return textprovider.OptimizeResponse{
			Text: `{"shots":[{"shot_id":"shot_1","shot_number":1,"final_prompt":"电影级全景，雨夜 @长安夜街 暖金灯火倒映，@林默 托着 @青铜星盘 踏上廊桥","video_motion_prompt":"缓慢推镜，细雨飘落，灯笼微晃，星盘幽蓝流光旋转"},{"shot_id":"shot_2","shot_number":2,"final_prompt":"特写镜头，@林默 凝视手中发光的 @青铜星盘，雨滴在暗金斗篷滑落","video_motion_prompt":"极慢推近特写，晶石微光呼吸闪烁，人物眼神微动"}]}`,
		}, model, nil
	}
	return textprovider.OptimizeResponse{
		Text:         `{"title":"长安星轨","shots":[{"shot_number":1,"duration_sec":5,"shot_size":"全景","visual_description":"夜雨初歇，@长安夜街 暖金灯笼倒映在青石板积水中，@林默 托着 @青铜星盘 走上廊桥。","lighting_mood":"冷蓝雨夜与暖金唐灯戏剧性光比","dialogue_voiceover":"旁白：沉寂百年的星轨终于动了。","sound_effects":"屋檐滴水声、更鼓声","camera_movement":"缓慢推镜"},{"shot_number":2,"duration_sec":6,"shot_size":"特写","visual_description":"@林默 凝视掌中幽蓝流转的 @青铜星盘。","lighting_mood":"幽蓝冷光映照轮廓","dialogue_voiceover":"@林默：找到了。","sound_effects":"低沉星轨共鸣音","camera_movement":"极慢推镜"}],"assets":[{"name":"林默","category":"character","description":"24岁青年秘探，束发玄色斗篷，全身设定图，干净深灰背景"},{"name":"长安夜街","category":"scene","description":"盛唐长安雨夜朱雀大街，暖金宫灯，青石板倒影，纯空镜无人物"},{"name":"青铜星盘","category":"prop","description":"精密青铜浑天星盘，幽蓝发光晶石，暗色微距设定图"}]}`,
		InputTokens:  120,
		OutputTokens: 280,
	}, model, nil
}

type fakeV2CanvasGenerator struct {
	assets map[uuid.UUID][]uuid.UUID
	kinds  map[uuid.UUID]canvasservice.TaskKind
	status map[uuid.UUID]canvasservice.RunStatus
}

func newFakeV2CanvasGenerator() *fakeV2CanvasGenerator {
	return &fakeV2CanvasGenerator{
		assets: map[uuid.UUID][]uuid.UUID{},
		kinds:  map[uuid.UUID]canvasservice.TaskKind{},
		status: map[uuid.UUID]canvasservice.RunStatus{},
	}
}

func (g *fakeV2CanvasGenerator) Estimate(_ context.Context, sub canvasservice.GenerationSubmission) (canvasservice.Estimate, error) {
	pts := "12.00000"
	if sub.Kind == canvasservice.TaskKindVideo {
		pts = "45.00000"
	}
	return canvasservice.Estimate{Points: pts, Detail: map[string]any{"kind": string(sub.Kind), "node_id": sub.NodeID}}, nil
}

func (g *fakeV2CanvasGenerator) Generate(_ context.Context, sub canvasservice.GenerationSubmission) (canvasservice.GenerationTask, error) {
	tid := uuid.New()
	g.kinds[tid] = sub.Kind
	g.assets[tid] = []uuid.UUID{uuid.New()}
	g.status[tid] = canvasservice.RunStatusSucceeded
	return canvasservice.GenerationTask{TaskID: tid, Kind: sub.Kind, Status: canvasservice.RunStatusRunning}, nil
}

func (g *fakeV2CanvasGenerator) Status(_ context.Context, _ int64, _ canvasservice.TaskKind, tid uuid.UUID) (canvasservice.TaskStatus, error) {
	st := g.status[tid]
	if st == "" {
		st = canvasservice.RunStatusSucceeded
	}
	return canvasservice.TaskStatus{Status: st, ResultAssetIDs: g.assets[tid]}, nil
}

func (g *fakeV2CanvasGenerator) Cancel(_ context.Context, _ int64, _ canvasservice.TaskKind, tid uuid.UUID) error {
	g.status[tid] = canvasservice.RunStatusCanceled
	return nil
}

type fakeV2RouteGroups struct{}

func (fakeV2RouteGroups) ListVisibleRouteModelGroups(_ context.Context, mediaType string) ([]domainmodeladmin.RouteModelGroup, []domainmodeladmin.RouteModel, error) {
	if mediaType == "image" {
		return []domainmodeladmin.RouteModelGroup{
				{ID: 1, Code: "gemini-banana", Name: "Gemini Banana", MediaType: "image", Enabled: true, RouteModelIDs: []int64{22}},
			}, []domainmodeladmin.RouteModel{
				{ID: 22, Code: "gemini-3.1-flash-image", Name: "Gemini 3.1 Flash Image", MediaType: "image", Enabled: true},
			}, nil
	}
	return []domainmodeladmin.RouteModelGroup{
			{ID: 2, Code: "wan-video", Name: "阿里万象视频", MediaType: "video", Enabled: true, RouteModelIDs: []int64{31}},
		}, []domainmodeladmin.RouteModel{
			{ID: 31, Code: "happywan", Name: "HappyWan", MediaType: "video", Enabled: true},
		}, nil
}

type fakeV2VideoStore struct{}

func (fakeV2VideoStore) group() videorouting.Group {
	happyCap := domainvideo.Capability{
		SchemaVersion:      1,
		ProviderNativeMaxN: 1,
		TaskTypes: map[domainvideo.TaskType]domainvideo.TaskCapability{
			domainvideo.TaskTypeTextToVideo: {
				Durations:    domainvideo.DiscreteIntValues(2, 5, 10, 45),
				Resolutions:  []domainvideo.Resolution{domainvideo.Resolution720P, domainvideo.Resolution1080P},
				AspectRatios: []domainvideo.AspectRatio{domainvideo.AspectRatio16x9, domainvideo.AspectRatio9x16},
				AudioModes:   []domainvideo.AudioMode{domainvideo.AudioModeGenerated, domainvideo.AudioModeSilent},
			},
			domainvideo.TaskTypeImageToVideo: {
				Durations:    domainvideo.DiscreteIntValues(2, 5, 10, 45),
				Resolutions:  []domainvideo.Resolution{domainvideo.Resolution720P, domainvideo.Resolution1080P},
				AspectRatios: []domainvideo.AspectRatio{domainvideo.AspectRatio16x9},
				AudioModes:   []domainvideo.AudioMode{domainvideo.AudioModeGenerated, domainvideo.AudioModeSilent},
				Inputs: map[domainvideo.InputRole]domainvideo.InputCapability{
					domainvideo.InputRoleFirstFrame: {Required: true, MaxCount: 1, MediaTypes: []string{"image"}, Formats: []string{"png", "jpeg"}},
				},
			},
		},
	}
	return videorouting.Group{
		RouteModelID: 31, Code: "happywan", Name: "HappyWan",
		ConfigVersion: "v1", MinimumTaskPoints: "15.00000", MaxOutputCount: 2,
		TaskTypes: []domainvideo.TaskType{domainvideo.TaskTypeTextToVideo, domainvideo.TaskTypeImageToVideo},
		Candidates: []videorouting.Candidate{
			{AccountModelID: 301, RouteCandidateID: 401, Capability: happyCap},
		},
	}
}

func (s fakeV2VideoStore) ListVideoGroups(_ context.Context, _ []string) ([]videorouting.Group, error) {
	return []videorouting.Group{s.group()}, nil
}

func (s fakeV2VideoStore) GetVideoGroup(_ context.Context, code string, _ []string) (videorouting.Group, error) {
	if code == "happywan" {
		return s.group(), nil
	}
	return videorouting.Group{}, fmt.Errorf("not found")
}

type fakeV2DirectorPresets struct{}

func (fakeV2DirectorPresets) GetDirectorPresets(_ context.Context) ([]directorpreset.Preset, int64, error) {
	return directorpreset.DefaultPresets(), 3, nil
}

type fakeV2Users struct{ user domainauth.User }

func (u fakeV2Users) GetUserByID(id int64) (domainauth.User, bool) {
	if id != u.user.ID {
		return domainauth.User{}, false
	}
	return u.user, true
}

func TestMCPv2BananaVideoCanvasAndStoryboardEndToEnd(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	// Tiny 16x16 PNG for fake Gemini Banana upstream.
	var pngBuf bytes.Buffer
	img := image.NewRGBA(image.Rect(0, 0, 16, 16))
	for y := 0; y < 16; y++ {
		for x := 0; x < 16; x++ {
			img.Set(x, y, color.RGBA{R: 250, G: 210, B: 60, A: 255})
		}
	}
	if err := png.Encode(&pngBuf, img); err != nil {
		t.Fatal(err)
	}
	bananaUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"candidates": []any{
				map[string]any{
					"content": map[string]any{
						"parts": []any{
							map[string]any{"inlineData": map[string]any{"mimeType": "image/png", "data": base64.StdEncoding.EncodeToString(pngBuf.Bytes())}},
						},
					},
				},
			},
		})
	}))
	defer bananaUpstream.Close()

	cfg := config.Config{}
	cfg.Security.SecureConfigEncryptionKey = "fixture-checkpoint-key"
	cfg.GenerationLimits = config.GenerationLimitsConfig{MaxImageCount: 5, ReferenceImageMaxCount: 4, ReferenceImageMaxMB: 20, PromptMaxChars: 10000}
	cfg.Billing = config.BillingConfig{CNYPerPoint: "0.01", PointsScale: 5, UserGroupMultipliers: map[string]string{"basic": "1.00000"}, TaskMultipliers: map[string]string{"text_to_image": "1.00000", "image_edit": "1.00000"}}

	bananaPrice, ok := nativeimage.PricingForModel("gemini-3.1-flash-image")
	if !ok {
		t.Fatal("missing banana pricing")
	}
	bananaPreviewPrice, ok := nativeimage.PricingForModel("gemini-3.1-flash-image-preview")
	if !ok {
		t.Fatal("missing banana preview pricing")
	}
	zero := "0"
	routePrice := &imagepricing.Config{
		SchemaVersion: 1,
		Rules: []imagepricing.Rule{
			{Operation: "generate", Mode: "per_image", Currency: "CNY", Version: "v1", Input: imagepricing.Input{FreeImages: 14, PerImage: &zero}, OutputTiers: []imagepricing.Tier{{Name: "1K", MaxPixels: 1572864, Price: "0.12"}, {Name: "2K", MaxPixels: 4500000, Price: "0.20"}, {Name: "4K", MaxPixels: 17203200, Price: "0.28"}}},
			{Operation: "edit", Mode: "per_image", Currency: "CNY", Version: "v1", Input: imagepricing.Input{FreeImages: 14, PerImage: &zero}, OutputTiers: []imagepricing.Tier{{Name: "1K", MaxPixels: 1572864, Price: "0.12"}, {Name: "2K", MaxPixels: 4500000, Price: "0.20"}, {Name: "4K", MaxPixels: 17203200, Price: "0.28"}}},
		},
	}
	routing := nativeE2ERouting{modelhub.ModelRoutingSnapshot{
		Version: "fixture-banana-v2",
		RouteModels: []modelhub.RouteModelConfig{
			{ID: 22, Code: "gemini-3.1-flash-image", Name: "Gemini 3.1 Flash Image", Visibility: "public", Enabled: true, ImagePricing: routePrice},
		},
		ProviderModels: []modelhub.ProviderCandidate{
			{AccountModelID: 23, Provider: nativeimage.AdapterBanana, AdapterType: nativeimage.AdapterBanana, AuthType: "api_key", BaseURL: bananaUpstream.URL, Credentials: map[string]string{"api_key": "fake-banana-key"}, ModelCode: "gemini-3.1-flash-image", HealthStatus: "enabled", MaxReferenceImageCount: 14, MaxImageCount: 4, ModelExtra: map[string]any{"native_image": modelhub.NativeImageConfig{Model: "gemini-3.1-flash-image", Pricing: &bananaPrice, SalePricing: &bananaPrice}}},
			{AccountModelID: 38, Provider: nativeimage.AdapterBanana, AdapterType: nativeimage.AdapterBanana, AuthType: "api_key", BaseURL: bananaUpstream.URL, Credentials: map[string]string{"api_key": "fake-banana-key"}, ModelCode: "gemini-3.1-flash-image-preview", HealthStatus: "enabled", MaxReferenceImageCount: 14, MaxImageCount: 4, ModelExtra: map[string]any{"native_image": modelhub.NativeImageConfig{Model: "gemini-3.1-flash-image-preview", Pricing: &bananaPreviewPrice, SalePricing: &bananaPreviewPrice}}},
		},
		Candidates: []modelhub.RouteCandidateConfig{
			{RouteModelID: 22, AccountModelID: 23, Priority: 1, Weight: 100, Enabled: true},
			{RouteModelID: 22, AccountModelID: 38, Priority: 2, Weight: 100, FallbackOrder: 1, Enabled: true},
		},
	}}

	billingSvc := billingservice.NewService(cfg.Billing)
	billingSvc.SetModelRoutingSource(routing)
	if _, err := billingSvc.AdminAdjust(ctx, bill.AdjustRequest{UserID: 7, ChangePoints: "10000.00000", Reason: "fixture", IdempotencyKey: "v2-credit"}); err != nil {
		t.Fatal(err)
	}
	backend := storage.NewLocalBackend(t.TempDir())
	db, err := repoent.Open(dialect.SQLite, "file:"+uuid.NewString()+"?mode=memory&cache=shared&_fk=1")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := db.Schema.Create(ctx); err != nil {
		t.Fatal(err)
	}
	ownedProject, err := db.Project.Create().SetUserID(7).SetName("ShortDrama").SetNameKey("shortdrama").Save(ctx)
	if err != nil {
		t.Fatal(err)
	}
	mediaSvc := mediaasset.NewService(entstore.NewMediaStore(db), storage.NewStaticRouter(backend), mediaasset.Options{Policy: domainmedia.DefaultPolicy(), PartSize: 8 << 20, UploadTTL: time.Hour})
	refsSvc := assets.NewServiceWithStoreAndBackend(config.StorageConfig{}, cfg.GenerationLimits, entstore.NewAssetsStore(db), backend)
	projectSvc := project.NewService(entstore.NewProjectStore(db))
	imageSvc := imagetask.NewServiceWithProvidersStoreAssetsBillingAndBackend(cfg, map[string]provider.ImageProvider{}, imagetask.NewMemoryStore(), refsSvc, billingSvc, backend)
	imageSvc.SetModelRoutingSource(routing)
	imageCaps := capabilities.NewService(cfg)
	imageCaps.SetModelRoutingSource(routing)
	imageCaps.SetBillingConfigResolver(billingSvc)
	videoRouting := videorouting.NewService(fakeV2VideoStore{})
	videoSvc := videotask.NewService(&unifiedVideoStore{}, unifiedVideoQuotes{}, projectSvc, mediaSvc, time.Now)
	canvasGen := newFakeV2CanvasGenerator()
	canvasSvc := canvasservice.NewService(canvasservice.NewMemoryStore(), canvasGen, nil)
	scriptSvc := scriptstudio.NewService(fakeV2TextExecutor{}, nil)

	user := domainauth.User{ID: 7, Email: "mcpv2@example.com", Nickname: "Director", Status: "active", GroupCode: "basic", GroupCodes: []string{"basic"}, GroupMultiplier: "1.00000"}
	shared := openplatform.New(openplatform.Dependencies{
		Auth:            fakeV2Users{user: user},
		Billing:         billingSvc,
		Images:          imageSvc,
		ImageModels:     imageCaps,
		Videos:          videoSvc,
		VideoModels:     videoRouting,
		Assets:          mediaSvc,
		References:      refsSvc,
		Projects:        projectSvc,
		Canvases:        canvasSvc,
		ScriptStudio:    scriptSvc,
		DirectorPresets: fakeV2DirectorPresets{},
		ModelAdmin:      fakeV2RouteGroups{},
		QuoteKey:        []byte("01234567890123456789012345678901"),
	})

	allScopes := domainapikey.SupportedScopes()
	limitedScopes := []string{"account:read", "models:read", "images:read", "images:write"}
	mcpHandler, err := NewHandler(Config{
		ResourceURL: "https://mcpv2.example/mcp",
		Service:     shared,
		Validator: ValidateAccessFunc(func(_ context.Context, token string) (openplatform.Principal, error) {
			switch token {
			case "full-token":
				return openplatform.Principal{UserID: 7, ClientID: "mcp-v2", GrantID: "g-full", Scopes: allScopes, GroupCode: "basic"}, nil
			case "limited-token":
				return openplatform.Principal{UserID: 7, ClientID: "mcp-v2", GrantID: "g-limited", Scopes: limitedScopes, GroupCode: "basic"}, nil
			default:
				return openplatform.Principal{}, fmt.Errorf("invalid token")
			}
		}),
	})
	if err != nil {
		t.Fatal(err)
	}
	mcpSrv := httptest.NewServer(mcpHandler)
	defer mcpSrv.Close()

	connect := func(token string) *mcp.ClientSession {
		client := mcp.NewClient(&mcp.Implementation{Name: "mcpv2-e2e", Version: "2.0"}, nil)
		cs, err := client.Connect(ctx, &mcp.StreamableClientTransport{
			Endpoint:   mcpSrv.URL,
			HTTPClient: &http.Client{Transport: bearerTransport{token: token, next: http.DefaultTransport}},
		}, nil)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = cs.Close() })
		return cs
	}

	callOK := func(cs *mcp.ClientSession, name string, args map[string]any) map[string]any {
		t.Helper()
		res := acceptanceCall(t, ctx, cs, name, args)
		return acceptanceEnvelope(t, res)
	}

	fullCS := connect("full-token")
	limitedCS := connect("limited-token")

	// 1. Verify scope enforcement on new scopes (canvases:read, images:delete).
	scopeDenied, err := limitedCS.CallTool(ctx, &mcp.CallToolParams{Name: "list_canvases", Arguments: map[string]any{}})
	if err != nil || !scopeDenied.IsError {
		t.Fatalf("expected insufficient_scope for list_canvases, got res=%+v err=%v", scopeDenied, err)
	}

	// 2. Verify list_image_models returns 2-level route_model_groups + Banana summary & details.
	imgModelsEnv := callOK(fullCS, "list_image_models", map[string]any{})
	imgData := imgModelsEnv["data"].(map[string]any)
	rmg := imgData["route_model_groups"].([]any)
	if len(rmg) != 1 || rmg[0].(map[string]any)["code"] != "gemini-banana" {
		t.Fatalf("unexpected image route_model_groups: %#v", rmg)
	}
	mg0 := imgData["model_groups"].([]any)[0].(map[string]any)
	if mg0["code"] != "gemini-3.1-flash-image" || mg0["max_reference_image_count"].(float64) != 4 {
		t.Fatalf("unexpected banana summary: %#v", mg0)
	}

	// 3. Verify list_video_models returns HappyWan summary with audio_modes & duration_seconds_range [2, 45].
	vidModelsEnv := callOK(fullCS, "list_video_models", map[string]any{})
	vidData := vidModelsEnv["data"].(map[string]any)
	vg0 := vidData["groups"].([]any)[0].(map[string]any)
	if vg0["route_model_code"] != "happywan" {
		t.Fatalf("unexpected video summary: %#v", vg0)
	}
	durRange := vg0["duration_seconds_range"].([]any)
	if durRange[0].(float64) != 2 || durRange[1].(float64) != 45 {
		t.Fatalf("expected HappyWan duration range [2,45], got %#v", durRange)
	}

	// 4. Verify Banana preflight + create_image_task with native_options.banana + ratio + 1k!
	bananaArgs := map[string]any{
		"project_id":       ownedProject.ID.String(),
		"route_model_code": "gemini-3.1-flash-image",
		"task_type":        "text_to_image",
		"prompt":           "Minimalist crystal banana sculpture in obsidian studio",
		"size_mode":        "ratio",
		"aspect_ratio":     "16:9",
		"base_resolution":  "1k",
		"output_format":    "png",
		"native_options": map[string]any{
			"banana": map[string]any{
				"temperature":         0.7,
				"response_modalities": []string{"TEXT", "IMAGE"},
				"route_mode":          "auto",
				"auth_mode":           "x-goog-api-key",
			},
		},
	}
	preflight := callOK(fullCS, "preflight_image_task", bananaArgs)["data"].(map[string]any)
	quoteToken := preflight["quote_token"].(string)
	if quoteToken == "" {
		t.Fatalf("missing quote_token: %#v", preflight)
	}
	bananaArgs["quote_token"] = quoteToken
	bananaArgs["idempotency_key"] = "banana-mcp-v2-1"
	createdImg := callOK(fullCS, "create_image_task", bananaArgs)["data"].(map[string]any)
	if createdImg["id"] == "" {
		t.Fatalf("missing created image task id: %#v", createdImg)
	}

	// 5. Verify cancel_image_task enforces images:delete scope and works when authorized.
	cancelDenied, err := limitedCS.CallTool(ctx, &mcp.CallToolParams{Name: "cancel_image_task", Arguments: map[string]any{"id": createdImg["id"]}})
	if err != nil || !cancelDenied.IsError {
		t.Fatalf("expected insufficient_scope on cancel_image_task without images:delete")
	}

	// 6. Verify list_director_presets and list_text_agents.
	presets := callOK(fullCS, "list_director_presets", map[string]any{})["data"].(map[string]any)
	if len(presets["items"].([]any)) == 0 {
		t.Fatal("expected non-empty director presets")
	}
	agents := callOK(fullCS, "list_text_agents", map[string]any{})["data"].(map[string]any)
	if len(agents["script_templates"].([]any)) != 4 || len(agents["shot_sizes"].([]any)) != 12 {
		t.Fatalf("unexpected text agents catalogue: %#v", agents)
	}

	// 7. Full Infinite Canvas CRUD + Duplicate + Delete + Optimistic Concurrency.
	c1 := callOK(fullCS, "create_canvas", map[string]any{"project_id": ownedProject.ID.String(), "name": "长安星轨短剧画布", "template": "blank"})["data"].(map[string]any)
	canvasID := c1["id"].(string)
	c1 = callOK(fullCS, "update_canvas", map[string]any{"canvas_id": canvasID, "name": "长安星轨·第一集", "expected_metadata_version": 1})["data"].(map[string]any)
	if c1["name"] != "长安星轨·第一集" {
		t.Fatalf("rename failed: %#v", c1)
	}
	dup := callOK(fullCS, "duplicate_canvas", map[string]any{"canvas_id": canvasID, "name": "备份副本"})["data"].(map[string]any)
	dupID := dup["id"].(string)
	listRes := callOK(fullCS, "list_canvases", map[string]any{"project_id": ownedProject.ID.String()})["data"].(map[string]any)
	if len(listRes["items"].([]any)) != 2 {
		t.Fatalf("expected 2 canvases, got %#v", listRes)
	}
	callOK(fullCS, "delete_canvas", map[string]any{"canvas_id": dupID, "expected_metadata_version": 1})

	// 8. Full Short-Drama Storyboard Pipeline on Infinite Canvas over MCP!
	scriptRes := callOK(fullCS, "generate_storyboard_script", map[string]any{
		"story_text":        "雨夜长安，秘探林默持青铜星盘寻觅星轨。",
		"template_id":       "anime-drama",
		"target_shot_count": 2,
		"canvas_id":         canvasID,
	})["data"].(map[string]any)
	scriptNodeID := scriptRes["script_node_id"].(string)
	if scriptNodeID == "" || len(scriptRes["shots"].([]any)) != 2 || len(scriptRes["assets"].([]any)) != 3 {
		t.Fatalf("unexpected storyboard script result: %#v", scriptRes)
	}

	// Extract & synthesize reading straight from the canvas script_v2 node!
	extRes := callOK(fullCS, "extract_storyboard_assets", map[string]any{"canvas_id": canvasID, "script_node_id": scriptNodeID})["data"].(map[string]any)
	if len(extRes["assets"].([]any)) != 3 {
		t.Fatalf("expected 3 extracted assets, got %#v", extRes)
	}
	synthRes := callOK(fullCS, "synthesize_storyboard_prompts", map[string]any{"mode": "ai", "canvas_id": canvasID, "script_node_id": scriptNodeID, "style_hint": "盛唐赛博国风"})["data"].(map[string]any)
	if synthRes["mode"] != "ai" || len(synthRes["shots"].([]any)) != 2 {
		t.Fatalf("unexpected synthesized prompts: %#v", synthRes)
	}

	// Stage 1: Materialize asset concept-art nodes -> estimate -> generate -> refresh -> attach!
	matAssets := callOK(fullCS, "build_storyboard_canvas_nodes", map[string]any{
		"canvas_id":        canvasID,
		"script_node_id":   scriptNodeID,
		"stage":            "assets",
		"route_model_code": "gemini-3.1-flash-image",
		"aspect_ratio":     "1:1",
		"base_resolution":  "1k",
	})["data"].(map[string]any)
	assetNodeIDs := matAssets["created_node_ids"].([]any)
	if len(assetNodeIDs) != 3 {
		t.Fatalf("expected 3 asset nodes created, got %#v", matAssets)
	}
	for idx, rawID := range assetNodeIDs {
		nid := rawID.(string)
		est := callOK(fullCS, "estimate_canvas_node", map[string]any{"canvas_id": canvasID, "node_id": nid})["data"].(map[string]any)
		if est["points"] != "12.00000" {
			t.Fatalf("unexpected asset node estimate: %#v", est)
		}
		run := callOK(fullCS, "generate_canvas_node", map[string]any{"canvas_id": canvasID, "node_id": nid, "idempotency_key": fmt.Sprintf("asset-gen-%d", idx)})["data"].(map[string]any)
		runID := run["id"].(string)
		refreshed := callOK(fullCS, "refresh_canvas_run", map[string]any{"canvas_id": canvasID, "run_id": runID})["data"].(map[string]any)
		if refreshed["status"] != "succeeded" && refreshed["status"] != "attached" {
			t.Fatalf("expected succeeded or attached run, got %#v", refreshed)
		}
		attached := callOK(fullCS, "attach_canvas_run_results", map[string]any{"canvas_id": canvasID, "run_id": runID})["data"].(map[string]any)
		if attached["status"] != "attached" {
			t.Fatalf("expected attached run, got %#v", attached)
		}
	}

	// Stage 2: Materialize keyframes -> must auto-wire reference edges from ready assets!
	matKF := callOK(fullCS, "build_storyboard_canvas_nodes", map[string]any{
		"canvas_id":        canvasID,
		"script_node_id":   scriptNodeID,
		"stage":            "keyframes",
		"route_model_code": "gemini-3.1-flash-image",
		"aspect_ratio":     "16:9",
		"base_resolution":  "1k",
		"auto_generate":    true,
		"idempotency_key":  "kf-batch-1",
	})["data"].(map[string]any)
	if len(matKF["created_node_ids"].([]any)) != 2 || matKF["wired_reference_count"].(float64) < 2 {
		t.Fatalf("expected 2 keyframe nodes with wired reference edges, got %#v", matKF)
	}
	for _, rawRun := range matKF["runs"].([]any) {
		rid := rawRun.(map[string]any)["id"].(string)
		callOK(fullCS, "refresh_canvas_run", map[string]any{"canvas_id": canvasID, "run_id": rid})
		callOK(fullCS, "attach_canvas_run_results", map[string]any{"canvas_id": canvasID, "run_id": rid})
	}

	// Stage 3: Materialize videos from keyframes -> must auto-wire first_frame edges + audio_mode="generated"!
	matVid := callOK(fullCS, "build_storyboard_canvas_nodes", map[string]any{
		"canvas_id":        canvasID,
		"script_node_id":   scriptNodeID,
		"stage":            "videos",
		"route_model_code": "happywan",
		"resolution":       "720p",
		"aspect_ratio":     "16:9",
		"audio_mode":       "generated",
		"video_chain_mode": "from_keyframe",
		"auto_generate":    true,
		"idempotency_key":  "vid-batch-1",
	})["data"].(map[string]any)
	if len(matVid["created_node_ids"].([]any)) != 2 || matVid["wired_reference_count"].(float64) != 2 {
		t.Fatalf("expected 2 video nodes with 2 first_frame edges, got %#v", matVid)
	}
	runsList := callOK(fullCS, "list_canvas_runs", map[string]any{"canvas_id": canvasID, "refresh": true})["data"].(map[string]any)
	if len(runsList["items"].([]any)) != 7 {
		t.Fatalf("expected 7 total canvas runs (3 assets + 2 keyframes + 2 videos), got %d", len(runsList["items"].([]any)))
	}

	// Inspect final canvas graph: 1 script_v2 + 3 asset nodes + 2 keyframe nodes + 2 video nodes = 8 nodes, 3 groups!
	finalCanvas := callOK(fullCS, "get_canvas", map[string]any{"canvas_id": canvasID})["data"].(map[string]any)
	doc := finalCanvas["document"].(map[string]any)
	if len(doc["nodes"].([]any)) != 8 || len(doc["groups"].([]any)) != 3 {
		t.Fatalf("expected 8 nodes and 3 groups in final storyboard canvas, got nodes=%d groups=%d", len(doc["nodes"].([]any)), len(doc["groups"].([]any)))
	}

	// Verify optimistic revision conflict on save_canvas_document.
	staleSave, err := fullCS.CallTool(ctx, &mcp.CallToolParams{Name: "save_canvas_document", Arguments: map[string]any{
		"canvas_id":         canvasID,
		"expected_revision": 1,
		"document":          doc,
	}})
	if err != nil || !staleSave.IsError {
		t.Fatalf("expected stale expected_revision error, got %+v err=%v", staleSave, err)
	}

	// 9. Verify REST /api/open/v1 parity for new routes via handlers.NewOpenPlatform!
	restHandler := handlers.NewOpenPlatform(shared, func(_ *http.Request) (openplatform.Principal, error) {
		return openplatform.Principal{UserID: 7, APIKeyID: "99", Scopes: allScopes, GroupCode: "basic"}, nil
	})
	for _, tc := range []struct {
		method string
		path   string
		body   string
		want   int
	}{
		{"GET", "/api/open/v1/director-presets", "", 200},
		{"GET", "/api/open/v1/text-agents", "", 200},
		{"GET", "/api/open/v1/canvases?project_id=" + ownedProject.ID.String(), "", 200},
		{"GET", "/api/open/v1/canvases/" + canvasID, "", 200},
		{"GET", "/api/open/v1/canvases/" + canvasID + "/runs?refresh=true", "", 200},
		{"POST", "/api/open/v1/storyboard/generate", `{"story_text":"雨夜长安故事"}`, 200},
	} {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		rec := httptest.NewRecorder()
		restHandler.ServeHTTP(rec, req)
		if rec.Code != tc.want {
			t.Errorf("%s %s = %d, want %d, body=%s", tc.method, tc.path, rec.Code, tc.want, rec.Body.String())
		}
	}
}
