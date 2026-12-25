package modeladmin_test

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	domainmodeladmin "github.com/fatballfish/pic-gallery/internal/domain/modeladmin"
	"github.com/fatballfish/pic-gallery/internal/service/modeladmin"
)

func TestServiceValidatesProviderAndRouteCRUD(t *testing.T) {
	ctx := context.Background()
	svc := modeladmin.NewServiceWithStore(nil)

	if _, err := svc.CreateProvider(ctx, domainmodeladmin.ProviderWriteRequest{ProviderCode: "OpenAI", ProviderType: "openai", Enabled: true}); err != nil {
		t.Fatalf("CreateProvider: %v", err)
	}
	if _, err := svc.CreateProvider(ctx, domainmodeladmin.ProviderWriteRequest{ProviderCode: "openrouter", ProviderType: "openrouter", Enabled: true}); err != nil {
		t.Fatalf("CreateProvider openrouter: %v", err)
	}
	if _, err := svc.CreateProvider(ctx, domainmodeladmin.ProviderWriteRequest{ProviderCode: "", ProviderType: "openai"}); err == nil {
		t.Fatal("expected empty provider code to fail")
	}

	updated, err := svc.UpdateProvider(ctx, "OpenAI", domainmodeladmin.ProviderWriteRequest{ProviderType: "openai", HealthStatus: "healthy", Enabled: false})
	if err != nil {
		t.Fatalf("UpdateProvider: %v", err)
	}
	if updated.ProviderCode != "openai" || updated.Enabled {
		t.Fatalf("unexpected updated provider %#v", updated)
	}

	route, err := svc.CreateRoute(ctx, domainmodeladmin.RouteWriteRequest{
		GroupCode:     "plus",
		TaskType:      "text_to_image",
		ProviderCode:  "openrouter",
		Priority:      1,
		FallbackOrder: 0,
		WeightPercent: 100,
		Enabled:       true,
	})
	if err != nil {
		t.Fatalf("CreateRoute: %v", err)
	}
	if route.ID == 0 || route.ProviderCode != "openrouter" {
		t.Fatalf("unexpected route %#v", route)
	}
	if _, err := svc.CreateRoute(ctx, domainmodeladmin.RouteWriteRequest{GroupCode: "plus", TaskType: "text_to_image", ProviderCode: "missing", Enabled: true}); err == nil {
		t.Fatal("expected missing provider route to fail")
	}
	if err := svc.DeleteProvider(ctx, "openrouter"); err == nil {
		t.Fatal("expected provider with routes to fail deletion")
	}

	page, err := svc.ListRoutes(ctx, domainmodeladmin.RouteListRequest{Page: 1, PageSize: 10, GroupCode: "plus"})
	if err != nil {
		t.Fatalf("ListRoutes: %v", err)
	}
	if page.Total != 1 || len(page.Items) != 1 {
		t.Fatalf("unexpected route page %#v", page)
	}
}

func TestModelWriteBoundariesRejectInvalidUpstreamMaxImageCount(t *testing.T) {
	ctx := context.Background()
	svc := modeladmin.NewServiceWithStore(nil)
	account, err := svc.CreateModelAccount(ctx, domainmodeladmin.ModelAccountWriteRequest{
		Name: "max-n-account", AdapterType: "openrouter", AuthType: "api_key", BaseURL: "https://example.com", Status: "disabled",
	})
	if err != nil {
		t.Fatalf("CreateModelAccount: %v", err)
	}
	for _, count := range []int{0, 11} {
		if _, err := svc.CreateModelAccountModel(ctx, domainmodeladmin.ModelAccountModelWriteRequest{
			AccountID: account.ID, ModelCode: "model", TaskTypes: []string{"text_to_image"}, MaxImageCount: count,
		}); err == nil || !strings.Contains(err.Error(), "max_image_count") {
			t.Fatalf("CreateModelAccountModel max_image_count=%d error = %v, want max_image_count validation", count, err)
		}
		if _, err := svc.CreateProviderModel(ctx, domainmodeladmin.ProviderModelWriteRequest{
			ProviderCode: "openrouter", ModelCode: "provider-model", MaxImageCount: count,
		}); err == nil || !strings.Contains(err.Error(), "max_image_count") {
			t.Fatalf("CreateProviderModel max_image_count=%d error = %v, want max_image_count validation", count, err)
		}
	}
}

func TestServiceAcceptsVideoProviderAccountsAndVideoOnlyModels(t *testing.T) {
	ctx := context.Background()
	svc := modeladmin.NewServiceWithStore(nil)
	for _, adapterType := range []string{"seedance", "minimax"} {
		account, err := svc.CreateModelAccount(ctx, domainmodeladmin.ModelAccountWriteRequest{
			Name: adapterType + " account", AdapterType: adapterType, AuthType: "api_key",
			BaseURL: "https://video.example.com", Credentials: map[string]string{"api_key": "test-key"},
			Status: "enabled",
		})
		if err != nil {
			t.Fatalf("CreateModelAccount(%s): %v", adapterType, err)
		}
		model, err := svc.CreateModelAccountModel(ctx, domainmodeladmin.ModelAccountModelWriteRequest{
			AccountID: account.ID, ModelCode: adapterType + "-video", DisplayName: adapterType + " video",
			TaskTypes:     []string{"text_to_video", "image_to_video", "first_last_frame_to_video"},
			MaxImageCount: 1, Enabled: true,
		})
		if err != nil {
			t.Fatalf("CreateModelAccountModel(%s): %v", adapterType, err)
		}
		if len(model.TaskTypes) != 3 || len(model.BaseResolution) != 0 || len(model.SizeModes) != 0 || len(model.SupportedRatios) != 0 {
			t.Fatalf("video-only model inherited image capability defaults: %#v", model)
		}
	}
}

func TestRouteModelMediaTypeDefaultsToImageAndAcceptsVideo(t *testing.T) {
	ctx := context.Background()
	svc := modeladmin.NewServiceWithStore(nil)
	imageRoute, err := svc.CreateRouteModel(ctx, domainmodeladmin.RouteModelWriteRequest{Code: "image-route", Name: "Image Route", Visibility: "public", Enabled: true})
	if err != nil {
		t.Fatal(err)
	}
	if imageRoute.MediaType != "image" {
		t.Fatalf("default route media type = %q", imageRoute.MediaType)
	}
	videoRoute, err := svc.CreateRouteModel(ctx, domainmodeladmin.RouteModelWriteRequest{Code: "video-route", Name: "Video Route", MediaType: "video", Visibility: "public", Enabled: true})
	if err != nil {
		t.Fatal(err)
	}
	if videoRoute.MediaType != "video" {
		t.Fatalf("video route media type = %q", videoRoute.MediaType)
	}
	if _, err := svc.CreateRouteModel(ctx, domainmodeladmin.RouteModelWriteRequest{Code: "audio-route", Name: "Audio Route", MediaType: "audio"}); err == nil {
		t.Fatal("unsupported route media type must fail")
	}
}

func TestServiceRejectsRemovedReferenceGenerationConfiguration(t *testing.T) {
	ctx := context.Background()
	svc := modeladmin.NewServiceWithStore(nil)
	account, err := svc.CreateModelAccount(ctx, domainmodeladmin.ModelAccountWriteRequest{
		Name: "image account", AdapterType: "openai_compatible", AuthType: "api_key",
		BaseURL: "https://images.example.com", Credentials: map[string]string{"api_key": "test-key"},
		Status: "enabled", ConcurrencyLimit: 1, TimeoutMS: 30000,
	})
	if err != nil {
		t.Fatalf("CreateModelAccount: %v", err)
	}
	if _, err := svc.CreateModelAccountModel(ctx, domainmodeladmin.ModelAccountModelWriteRequest{
		AccountID: account.ID, ModelCode: "legacy", TaskTypes: []string{"reference_generate"}, Enabled: true,
	}); err == nil {
		t.Fatal("expected removed model task type to be rejected")
	}
	if _, err := svc.CreateRoute(ctx, domainmodeladmin.RouteWriteRequest{
		GroupCode: "plus", TaskType: "reference_to_image", ProviderModelID: 1, Enabled: true,
	}); err == nil {
		t.Fatal("expected removed route task type to be rejected")
	}
	if _, err := svc.CreateRouteModelPrice(ctx, domainmodeladmin.RouteModelPriceWriteRequest{
		RouteModelID: 1, TaskType: "reference_generate", BaseResolution: "1k", BasePoints: "1.00000", Enabled: true,
	}); err == nil {
		t.Fatal("expected removed route price task type to be rejected")
	}
}

func TestMemoryStorePreservesModelAccountGenerationCapabilities(t *testing.T) {
	ctx := context.Background()
	svc := modeladmin.NewServiceWithStore(nil)
	account, err := svc.CreateModelAccount(ctx, domainmodeladmin.ModelAccountWriteRequest{
		Name: "memory image account", AdapterType: "openai_compatible", AuthType: "api_key",
		BaseURL: "https://images.example.com", Credentials: map[string]string{"api_key": "test-key"},
		Status: "enabled", Priority: 1, Weight: 100, ConcurrencyLimit: 1, TimeoutMS: 30000,
	})
	if err != nil {
		t.Fatalf("CreateModelAccount: %v", err)
	}
	model, err := svc.CreateModelAccountModel(ctx, domainmodeladmin.ModelAccountModelWriteRequest{
		AccountID: account.ID, ModelCode: "memory-image", DisplayName: "Memory Image",
		TaskTypes: []string{"image_edit"}, Quality: []string{"high"},
		SizeModes: []string{"ratio", "pixel"}, SupportedPixelSizes: []string{"1024x1024"}, SupportsCustomSize: true,
		MinWidth: 512, MaxWidth: 3840, MinHeight: 512, MaxHeight: 3840,
		SupportedRatios: []string{"16:9"}, MaxImageCount: 2, MaxReferenceImageCount: 3,
		CostPerImage: "0.10000", Currency: "USD", Enabled: true,
	})
	if err != nil {
		t.Fatalf("CreateModelAccountModel: %v", err)
	}
	if len(model.SupportedRatios) != 1 || model.SupportedRatios[0] != "16:9" || model.MaxImageCount != 2 || model.MaxReferenceImageCount != 3 || !model.SupportsCustomSize {
		t.Fatalf("memory create lost generation capabilities: %#v", model)
	}
	snapshot, err := svc.ModelRoutingConfig(ctx)
	if err != nil {
		t.Fatalf("ModelRoutingConfig after create: %v", err)
	}
	if len(snapshot.ProviderModels) != 1 || len(snapshot.ProviderModels[0].SupportedAspectRatios) != 1 || snapshot.ProviderModels[0].SupportedAspectRatios[0] != "16:9" || snapshot.ProviderModels[0].MaxImageCount != 2 || snapshot.ProviderModels[0].MaxReferenceImageCount != 3 || !snapshot.ProviderModels[0].SupportsImageInput || !snapshot.ProviderModels[0].SupportsCustomSize {
		t.Fatalf("memory snapshot lost generation capabilities: %#v", snapshot.ProviderModels)
	}

	updated, err := svc.UpdateModelAccountModel(ctx, model.ID, domainmodeladmin.ModelAccountModelWriteRequest{
		AccountID: account.ID, ModelCode: "memory-image", DisplayName: "Memory Image",
		TaskTypes: []string{"text_to_image"}, Quality: []string{"auto"},
		SupportedRatios: []string{"1:1"}, MaxImageCount: 1, MaxReferenceImageCount: 0,
		CostPerImage: "0.10000", Currency: "USD", Enabled: true,
	})
	if err != nil {
		t.Fatalf("UpdateModelAccountModel: %v", err)
	}
	if len(updated.SupportedRatios) != 1 || updated.SupportedRatios[0] != "1:1" || updated.MaxImageCount != 1 || updated.MaxReferenceImageCount != 0 || updated.SupportsCustomSize {
		t.Fatalf("memory update lost generation capabilities: %#v", updated)
	}
	snapshot, err = svc.ModelRoutingConfig(ctx)
	if err != nil {
		t.Fatalf("ModelRoutingConfig after update: %v", err)
	}
	if len(snapshot.ProviderModels) != 1 || snapshot.ProviderModels[0].MaxReferenceImageCount != 0 || snapshot.ProviderModels[0].SupportsImageInput || snapshot.ProviderModels[0].SupportsCustomSize {
		t.Fatalf("memory snapshot must preserve explicit no-reference support: %#v", snapshot.ProviderModels)
	}
}

func TestServiceSavesGemini31FlashImageExtendedAspectRatiosAndRejectsUnsupportedRatios(t *testing.T) {
	ctx := context.Background()
	svc := modeladmin.NewServiceWithStore(nil)
	bananaAccount, err := svc.CreateModelAccount(ctx, domainmodeladmin.ModelAccountWriteRequest{
		Name:             "Gemini Banana Prod",
		AdapterType:      domainmodeladmin.AdapterTypeGeminiBanana,
		AuthType:         domainmodeladmin.AuthTypeAPIKey,
		BaseURL:          "https://api.mikiko.cc/antigravity",
		Credentials:      map[string]string{"api_key": "test-banana-key"},
		Status:           domainmodeladmin.ModelAccountStatusEnabled,
		ConcurrencyLimit: 4,
		TimeoutMS:        120000,
	})
	if err != nil {
		t.Fatalf("CreateModelAccount(gemini_banana): %v", err)
	}

	const rawProdPayload = `{"extra":{"native_image":{"model":"gemini-3.1-flash-image","profile":{"version":"2026-10-25","model":"gemini-3.1-flash-image","adapter":"gemini_banana","operations":["generate","edit"],"min_pixels":262144,"max_pixels":17203200,"max_aspect_ratio":8,"max_reference_images":14,"max_output_images":4,"input_formats":["jpeg","png","webp"],"output_formats":["jpeg","png"],"size_modes":["1K","2K","4K"],"aspect_ratios":["1:1","16:9","9:16","4:3","3:4","3:2","2:3","4:5","5:4","21:9","1:4","4:1","1:8","8:1"],"negative_prompt":false,"seed":false,"layer_decomposition":false},"pricing":{"currency":"CNY","model":"gemini-3.1-flash-image","version":"2026-10-25","input_cny":0,"free_input_images":14,"layer_pricing_confirmed":false,"output_tiers":[{"name":"1K","max_pixels":1572864,"cny":0.064},{"name":"2K","max_pixels":4500000,"cny":0.095},{"name":"4K","max_pixels":17203200,"cny":0.143}]}},"media_type":"image"},"model_code":"gemini-3.1-flash-image","display_name":"gemini-3.1-flash-image","task_types":["text_to_image","image_edit"],"base_resolution":["1K","2K","4K"],"quality":["auto"],"max_reference_image_count":14,"max_image_count":4,"size_modes":["ratio"],"supported_ratios":["1:1","16:9","9:16","4:3","3:4","3:2","2:3","4:5","5:4","21:9","1:4","4:1","1:8","8:1"],"supported_pixel_sizes":["1024x1024","1536x1536","2048x2048"],"supports_custom_ratio":false,"supported_backgrounds":[],"supports_custom_size":false,"min_width":16,"max_width":3840,"min_height":16,"max_height":3840,"output_format":["jpeg","png"],"supports_output_compression":false,"moderation":[],"cost_per_image":"0.00000","currency":"CNY","enabled":true}`

	var wire struct {
		ModelCode                 string         `json:"model_code"`
		DisplayName               string         `json:"display_name"`
		TaskTypes                 []string       `json:"task_types"`
		BaseResolution            []string       `json:"base_resolution"`
		Quality                   []string       `json:"quality"`
		MaxReferenceImageCount    int            `json:"max_reference_image_count"`
		MaxImageCount             int            `json:"max_image_count"`
		SizeModes                 []string       `json:"size_modes"`
		SupportedRatios           []string       `json:"supported_ratios"`
		SupportedPixelSizes       []string       `json:"supported_pixel_sizes"`
		SupportsCustomRatio       bool           `json:"supports_custom_ratio"`
		SupportedBackgrounds      []string       `json:"supported_backgrounds"`
		MinWidth                  int            `json:"min_width"`
		MaxWidth                  int            `json:"max_width"`
		MinHeight                 int            `json:"min_height"`
		MaxHeight                 int            `json:"max_height"`
		OutputFormat              []string       `json:"output_format"`
		SupportsOutputCompression bool           `json:"supports_output_compression"`
		SupportsCustomSize        bool           `json:"supports_custom_size"`
		Moderation                []string       `json:"moderation"`
		CostPerImage              string         `json:"cost_per_image"`
		Currency                  string         `json:"currency"`
		Enabled                   bool           `json:"enabled"`
		Extra                     map[string]any `json:"extra"`
	}
	if err := json.Unmarshal([]byte(rawProdPayload), &wire); err != nil {
		t.Fatalf("unmarshal payload: %v", err)
	}
	writeReq := domainmodeladmin.ModelAccountModelWriteRequest{
		AccountID:                 bananaAccount.ID,
		ModelCode:                 wire.ModelCode,
		DisplayName:               wire.DisplayName,
		TaskTypes:                 wire.TaskTypes,
		BaseResolution:            wire.BaseResolution,
		Quality:                   wire.Quality,
		MaxReferenceImageCount:    wire.MaxReferenceImageCount,
		MaxImageCount:             wire.MaxImageCount,
		SizeModes:                 wire.SizeModes,
		SupportedRatios:           wire.SupportedRatios,
		SupportedPixelSizes:       wire.SupportedPixelSizes,
		SupportsCustomRatio:       wire.SupportsCustomRatio,
		SupportedBackgrounds:      wire.SupportedBackgrounds,
		MinWidth:                  wire.MinWidth,
		MaxWidth:                  wire.MaxWidth,
		MinHeight:                 wire.MinHeight,
		MaxHeight:                 wire.MaxHeight,
		OutputFormat:              wire.OutputFormat,
		OutputCompression:         100,
		SupportsOutputCompression: wire.SupportsOutputCompression,
		SupportsCustomSize:        wire.SupportsCustomSize,
		Moderation:                wire.Moderation,
		CostPerImage:              wire.CostPerImage,
		Currency:                  wire.Currency,
		Enabled:                   wire.Enabled,
		Extra:                     wire.Extra,
	}

	created, err := svc.CreateModelAccountModel(ctx, writeReq)
	if err != nil {
		t.Fatalf("CreateModelAccountModel(gemini-3.1-flash-image) failed: %v", err)
	}
	if len(created.SupportedRatios) != 14 {
		t.Fatalf("SupportedRatios len = %d (%v), want 14", len(created.SupportedRatios), created.SupportedRatios)
	}
	for _, wantRatio := range []string{"21:9", "1:4", "4:1", "1:8", "8:1"} {
		found := false
		for _, got := range created.SupportedRatios {
			if got == wantRatio {
				found = true
				break
			}
		}
		if !found {
			t.Fatalf("missing extended ratio %q in %v", wantRatio, created.SupportedRatios)
		}
	}

	updated, err := svc.UpdateModelAccountModel(ctx, created.ID, writeReq)
	if err != nil {
		t.Fatalf("UpdateModelAccountModel(gemini-3.1-flash-image) failed: %v", err)
	}
	if len(updated.SupportedRatios) != 14 {
		t.Fatalf("updated SupportedRatios len = %d, want 14", len(updated.SupportedRatios))
	}

	// Unsupported 1:8 on gemini-3-pro-image (max_aspect_ratio 2.5) must still fail.
	invalidBananaPro := writeReq
	invalidBananaPro.ModelCode = "gemini-3-pro-image"
	invalidBananaPro.DisplayName = "gemini-3-pro-image"
	invalidBananaPro.Extra = map[string]any{"media_type": "image", "native_image": map[string]any{"model": "gemini-3-pro-image"}}
	if _, err := svc.CreateModelAccountModel(ctx, invalidBananaPro); err == nil || !strings.Contains(err.Error(), "supported_ratios") {
		t.Fatalf("expected gemini-3-pro-image with 1:8 ratio to fail, got %v", err)
	}

	// Non-native openai_compatible account must keep rejecting 1:8 (> 3:1).
	openAIAccount, err := svc.CreateModelAccount(ctx, domainmodeladmin.ModelAccountWriteRequest{
		Name: "OpenAI Relay", AdapterType: domainmodeladmin.AdapterTypeOpenAICompatible, AuthType: domainmodeladmin.AuthTypeAPIKey,
		BaseURL: "https://api.openai.com/v1", Credentials: map[string]string{"api_key": "k"}, Status: domainmodeladmin.ModelAccountStatusEnabled,
	})
	if err != nil {
		t.Fatalf("CreateModelAccount(openai_compatible): %v", err)
	}
	nonNativeReq := writeReq
	nonNativeReq.AccountID = openAIAccount.ID
	nonNativeReq.ModelCode = "flux-1.1-pro"
	nonNativeReq.Extra = map[string]any{"media_type": "image"}
	if _, err := svc.CreateModelAccountModel(ctx, nonNativeReq); err == nil || !strings.Contains(err.Error(), "supported_ratios") {
		t.Fatalf("expected non-native model with 1:8 ratio to fail, got %v", err)
	}

	// Non-native Codex GPT Image 2.5 / 2.6 must preserve 21:9 verbatim without mutating to 7:3.
	codexModel, err := svc.CreateModelAccountModel(ctx, domainmodeladmin.ModelAccountModelWriteRequest{
		AccountID:              openAIAccount.ID,
		ModelCode:              "gpt-image-2.6-flare",
		DisplayName:            "GPT Image 2.6 Flare",
		TaskTypes:              []string{"text_to_image", "image_edit"},
		BaseResolution:         []string{"1K", "2K", "4K"},
		Quality:                []string{"auto", "high"},
		MaxReferenceImageCount: 10,
		MaxImageCount:          4,
		SizeModes:              []string{"auto", "ratio", "pixel"},
		SupportedRatios:        []string{"1:1", "16:9", "9:16", "4:3", "3:4", "21:9"},
		SupportedPixelSizes:    []string{"1024x1024", "1536x1024", "1024x1536"},
		SupportsCustomRatio:    true,
		SupportsCustomSize:     true,
		MinWidth:               256,
		MaxWidth:               3840,
		MinHeight:              256,
		MaxHeight:              3840,
		OutputFormat:           []string{"png", "jpeg", "webp"},
		CostPerImage:           "0.08000",
		Currency:               "CNY",
		Enabled:                true,
	})
	if err != nil {
		t.Fatalf("CreateModelAccountModel(gpt-image-2.6-flare): %v", err)
	}
	has21x9 := false
	for _, r := range codexModel.SupportedRatios {
		if r == "7:3" {
			t.Fatalf("21:9 was unexpectedly mutated to 7:3: %v", codexModel.SupportedRatios)
		}
		if r == "21:9" {
			has21x9 = true
		}
	}
	if !has21x9 {
		t.Fatalf("expected 21:9 in codexModel.SupportedRatios: %v", codexModel.SupportedRatios)
	}

	// Bailian Wanxiang 2.7 Image Pro must save cleanly under qwen_image account.
	qwenAccount, err := svc.CreateModelAccount(ctx, domainmodeladmin.ModelAccountWriteRequest{
		Name: "Bailian Native", AdapterType: domainmodeladmin.AdapterTypeQwenImage, AuthType: domainmodeladmin.AuthTypeAPIKey,
		BaseURL: "https://ws-demo.cn-beijing.maas.aliyuncs.com", Credentials: map[string]string{"api_key": "k"}, Status: domainmodeladmin.ModelAccountStatusEnabled,
	})
	if err != nil {
		t.Fatalf("CreateModelAccount(qwen_image): %v", err)
	}
	if _, err := svc.CreateModelAccountModel(ctx, domainmodeladmin.ModelAccountModelWriteRequest{
		AccountID:              qwenAccount.ID,
		ModelCode:              "wan2.7-image-pro",
		DisplayName:            "通义万相 2.7 Image Pro",
		TaskTypes:              []string{"text_to_image", "image_edit"},
		BaseResolution:         []string{"1K", "2K", "4K"},
		Quality:                []string{"auto"},
		MaxReferenceImageCount: 6,
		MaxImageCount:          4,
		SizeModes:              []string{"auto", "pixel"},
		SupportedPixelSizes:    []string{"1024x1024", "1536x1024", "2048x2048", "4096x4096"},
		SupportsCustomSize:     true,
		MinWidth:               16,
		MaxWidth:               4096,
		MinHeight:              16,
		MaxHeight:              4096,
		OutputFormat:           []string{"png"},
		Currency:               "CNY",
		Enabled:                true,
		Extra: map[string]any{
			"media_type": "image",
			"native_image": map[string]any{
				"model": "wan2.7-image-pro",
			},
		},
	}); err != nil {
		t.Fatalf("CreateModelAccountModel(wan2.7-image-pro): %v", err)
	}
}
