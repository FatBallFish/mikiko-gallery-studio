package openplatform_test

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/fatballfish/pic-gallery/internal/config"
	domainassets "github.com/fatballfish/pic-gallery/internal/domain/assets"
	domainbilling "github.com/fatballfish/pic-gallery/internal/domain/billing"
	"github.com/fatballfish/pic-gallery/internal/domain/imagepricing"
	domainimagetask "github.com/fatballfish/pic-gallery/internal/domain/imagetask"
	"github.com/fatballfish/pic-gallery/internal/domain/modelhub"
	"github.com/fatballfish/pic-gallery/internal/domain/nativeimage"
	"github.com/fatballfish/pic-gallery/internal/repository/repoerr"
	"github.com/fatballfish/pic-gallery/internal/service/assets"
	"github.com/fatballfish/pic-gallery/internal/service/billing"
	"github.com/fatballfish/pic-gallery/internal/service/capabilities"
	"github.com/fatballfish/pic-gallery/internal/service/imagetask"
	"github.com/fatballfish/pic-gallery/internal/service/openplatform"
	"github.com/fatballfish/pic-gallery/pkg/errs"
	"github.com/google/uuid"
)

type staticPreflightRouting struct{ snapshot modelhub.ModelRoutingSnapshot }

func (r staticPreflightRouting) ModelRoutingConfig(context.Context) (modelhub.ModelRoutingSnapshot, error) {
	return r.snapshot, nil
}

// Reproduces the customer deadlock: an MCP preflight echoing the only version
// the catalogue used to expose (native_image_profile.version, a schema date)
// fails with capability_changed forever, and a sparse native request without
// size_mode failed candidate resolution because generic ratio defaults
// injected aspect_ratio=1:1 which native candidates reject.
func TestNativePreflightAcceptsCatalogueVersionAndSparseSizeMode(t *testing.T) {
	const model = "doubao-seedream-5-0-flash-260915"
	price, ok := nativeimage.PricingForModel(model)
	if !ok {
		t.Fatal("missing seedream pricing")
	}
	inputPrice := "0.0"
	outputTiers := make([]imagepricing.Tier, 0, len(price.OutputTiers))
	for _, tier := range price.OutputTiers {
		outputTiers = append(outputTiers, imagepricing.Tier{Name: tier.Name, MaxPixels: int64(tier.MaxPixels), Price: "0.2"})
	}
	routePrice := &imagepricing.Config{SchemaVersion: 1, Rules: []imagepricing.Rule{
		{Operation: "generate", Mode: "per_image", Currency: "CNY", Version: "fixture-v1", Input: imagepricing.Input{FreeImages: price.FreeInputImages, PerImage: &inputPrice}, OutputTiers: outputTiers},
		{Operation: "edit", Mode: "per_image", Currency: "CNY", Version: "fixture-v1", Input: imagepricing.Input{FreeImages: price.FreeInputImages, PerImage: &inputPrice}, OutputTiers: outputTiers},
	}}
	if err := imagepricing.Validate(routePrice); err != nil {
		t.Fatal(err)
	}
	routing := staticPreflightRouting{modelhub.ModelRoutingSnapshot{Version: "fixture-native-v1",
		RouteModels:    []modelhub.RouteModelConfig{{ID: 1, Code: "native", Name: "Fake native", Visibility: "public", Enabled: true, ImagePricing: routePrice}},
		ProviderModels: []modelhub.ProviderCandidate{{AccountModelID: 11, Provider: nativeimage.AdapterSeedream, AdapterType: nativeimage.AdapterSeedream, AuthType: "api_key", ModelCode: model, HealthStatus: "enabled", MaxImageCount: 6, ModelExtra: map[string]any{"native_image": modelhub.NativeImageConfig{Model: model, Pricing: &price}}}},
		Candidates:     []modelhub.RouteCandidateConfig{{RouteModelID: 1, AccountModelID: 11, Priority: 1, Weight: 100, Enabled: true}}}}

	cfg := config.Config{}
	cfg.Billing = config.BillingConfig{CNYPerPoint: "0.01", PointsScale: 5, TaskMultipliers: map[string]string{"text_to_image": "1.00000", "image_edit": "1.00000"}}
	cfg.GenerationLimits = config.GenerationLimitsConfig{MaxImageCount: 6, ReferenceImageMaxCount: 4}

	bills := billing.NewService(cfg.Billing)
	bills.SetModelRoutingSource(routing)
	if _, err := bills.AdminAdjust(t.Context(), domainbilling.AdjustRequest{UserID: 7, ChangePoints: "1000.00000", Reason: "fixture", IdempotencyKey: "credit"}); err != nil {
		t.Fatal(err)
	}

	referenceID := uuid.NewString()
	probe := &unifiedReferenceProbe{owner: 7, asset: domainassets.ReferenceAsset{ID: referenceID, Name: "subject", Status: "ready", MimeType: "image/png", ObjectKey: "fixture.png"}}
	refs := assets.NewServiceWithStoreAndBackend(config.StorageConfig{}, cfg.GenerationLimits, probe, nil)
	images := imagetask.NewServiceWithProvidersStoreAssetsAndBilling(cfg, nil, imagetask.NewMemoryStore(), refs, bills)
	images.SetModelRoutingSource(routing)
	imageModels := capabilities.NewService(cfg)
	imageModels.SetModelRoutingSource(routing)
	svc := openplatform.New(openplatform.Dependencies{Auth: preflightUsers{}, Images: images, ImageModels: imageModels, References: refs, Billing: bills, QuoteKey: []byte("01234567890123456789012345678901")})

	catalogue, err := imageModels.ListForGroups(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	var catalogueVersion string
	for _, group := range catalogue.ModelGroups {
		if group.Code == "native" {
			if group.CapabilitiesByTaskType["image_edit"].CapabilityVersion == "" {
				t.Fatal("catalogue must expose image_edit capability_version")
			}
			catalogueVersion = group.CapabilitiesByTaskType["image_edit"].CapabilityVersion
		}
	}
	if catalogueVersion == "" {
		t.Fatal("native route missing from catalogue")
	}

	preflight := func(capabilityVersion string) error {
		input := map[string]any{"project_id": "fixture", "route_model_code": "native", "task_type": "image_edit", "operation": "edit", "prompt": "edit this", "reference_asset_ids": []string{referenceID}}
		if capabilityVersion != "" {
			input["capability_version"] = capabilityVersion
		}
		raw, _ := json.Marshal(input)
		_, err := svc.Execute(t.Context(), openplatform.Principal{UserID: 7, Scopes: []string{"images:write"}}, "preflight_image_task", raw)
		return err
	}

	if err := preflight(""); err != nil {
		t.Fatalf("sparse native preflight without size_mode must succeed: %v", err)
	}
	if err := preflight(catalogueVersion); err != nil {
		t.Fatalf("catalogue capability_version must satisfy preflight: %v", err)
	}
	err = preflight("2026-10-25")
	var app *errs.Error
	if !errors.As(err, &app) || app.Code != "capability_changed" {
		t.Fatalf("profile schema date must fail with capability_changed, got %v", err)
	}
	_ = repoerr.ErrNotFound
}

func TestGemini31FlashImageExtendedAspectRatiosCreateAndExecuteWithoutExplicitOperation(t *testing.T) {
	const model = "gemini-3.1-flash-image"
	profile, ok := nativeimage.ProfileForModel(model)
	if !ok {
		t.Fatal("missing gemini-3.1-flash-image profile")
	}

	var capturedAspectRatio, capturedImageSize string
	var pngBuf bytes.Buffer
	img := image.NewNRGBA(image.Rect(0, 0, 128, 1024))
	img.Set(0, 0, color.NRGBA{R: 20, G: 180, B: 220, A: 255})
	if err := png.Encode(&pngBuf, img); err != nil {
		t.Fatal(err)
	}
	b64PNG := base64.StdEncoding.EncodeToString(pngBuf.Bytes())

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload struct {
			GenerationConfig struct {
				ImageConfig struct {
					AspectRatio string `json:"aspectRatio"`
					ImageSize   string `json:"imageSize"`
				} `json:"imageConfig"`
			} `json:"generationConfig"`
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Errorf("decode banana request: %v", err)
		}
		capturedAspectRatio = payload.GenerationConfig.ImageConfig.AspectRatio
		capturedImageSize = payload.GenerationConfig.ImageConfig.ImageSize
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"candidates":[{"content":{"parts":[{"inlineData":{"mimeType":"image/png","data":"` + b64PNG + `"}}]},"finishReason":"STOP"}]}`))
	}))
	defer upstream.Close()

	cost := nativeimage.Pricing{
		Currency:        "CNY",
		Model:           model,
		Version:         "2026-10-25",
		InputCNY:        0,
		FreeInputImages: 14,
		OutputTiers: []nativeimage.PriceTier{
			{Name: "1K", MaxPixels: 1572864, CNY: 0.064},
			{Name: "2K", MaxPixels: 4500000, CNY: 0.095},
			{Name: "4K", MaxPixels: 17203200, CNY: 0.143},
		},
	}
	zero := "0.0"
	routePrice := &imagepricing.Config{
		SchemaVersion: 1,
		Rules: []imagepricing.Rule{
			{
				Operation: "generate",
				Mode:      "per_image",
				Currency:  "CNY",
				Version:   "fixture-v1",
				Input:     imagepricing.Input{FreeImages: 14, PerImage: &zero},
				OutputTiers: []imagepricing.Tier{
					{Name: "1K", MaxPixels: 1572864, Price: "0.20"},
					{Name: "2K", MaxPixels: 4500000, Price: "0.30"},
					{Name: "4K", MaxPixels: 17203200, Price: "0.50"},
				},
			},
		},
	}

	routing := staticPreflightRouting{modelhub.ModelRoutingSnapshot{
		Version:     "fixture-banana-v1",
		RouteModels: []modelhub.RouteModelConfig{{ID: 1, Code: "banana-31", Name: "Gemini 3.1 Flash Image", Visibility: "public", Enabled: true, ImagePricing: routePrice}},
		ProviderModels: []modelhub.ProviderCandidate{{
			AccountModelID:          21,
			Provider:                nativeimage.AdapterBanana,
			AdapterType:             nativeimage.AdapterBanana,
			AuthType:                "api_key",
			BaseURL:                 upstream.URL,
			Credentials:             map[string]string{"api_key": "fake-banana-key"},
			ModelCode:               model,
			HealthStatus:            "enabled",
			SupportedTaskTypes:      []string{"text_to_image", "image_edit"},
			SupportedBaseResolution: []string{"1k", "2k", "4k"},
			SizeModes:               []string{"ratio"},
			SupportedAspectRatios:   append([]string(nil), profile.AspectRatios...),
			OutputFormat:            []string{"jpeg", "png"},
			MaxImageCount:           4,
			MaxReferenceImageCount:  14,
			ModelExtra:              map[string]any{"native_image": modelhub.NativeImageConfig{Model: model, Profile: &profile, Pricing: &cost}},
		}},
		Candidates: []modelhub.RouteCandidateConfig{{RouteModelID: 1, AccountModelID: 21, Priority: 1, Weight: 100, Enabled: true}},
	}}

	cfg := config.Config{}
	cfg.Storage.LocalRoot = t.TempDir()
	cfg.Billing = config.BillingConfig{CNYPerPoint: "0.01", PointsScale: 5, TaskMultipliers: map[string]string{"text_to_image": "1.00000", "image_edit": "1.00000"}}
	cfg.GenerationLimits = config.GenerationLimitsConfig{MaxImageCount: 6, ReferenceImageMaxCount: 14}

	bills := billing.NewService(cfg.Billing)
	bills.SetModelRoutingSource(routing)
	if _, err := bills.AdminAdjust(t.Context(), domainbilling.AdjustRequest{UserID: 9, ChangePoints: "1000.00000", Reason: "fixture", IdempotencyKey: "credit-banana"}); err != nil {
		t.Fatal(err)
	}
	images := imagetask.NewServiceWithProvidersStoreAssetsAndBilling(cfg, nil, imagetask.NewMemoryStore(), nil, bills)
	images.SetModelRoutingSource(routing)

	for _, ratio := range []string{"21:9", "1:4", "4:1", "1:8", "8:1"} {
		createReq := domainimagetask.CreateRequest{
			UserID:           9,
			RouteModelCode:   "banana-31",
			TaskType:         "text_to_image",
			Prompt:           "A vertical scroll mountain landscape",
			SizeMode:         "ratio",
			BaseResolution:   "1K",
			AspectRatio:      ratio,
			Quality:          "auto",
			OutputFormat:     "png",
			OutputImageCount: 1,
		}
		if _, err := images.Preflight(t.Context(), createReq); err != nil {
			t.Fatalf("Preflight(%s) without explicit operation failed: %v", ratio, err)
		}
		created, err := images.CreateTask(t.Context(), createReq)
		if err != nil {
			t.Fatalf("CreateTask(%s) without explicit operation failed: %v", ratio, err)
		}
		if created.AspectRatio != ratio || created.RequestedSize != "1K" || created.Operation != nativeimage.OperationGenerate {
			t.Fatalf("unexpected task snapshot for %s: aspect=%q size=%q op=%q", ratio, created.AspectRatio, created.RequestedSize, created.Operation)
		}
		claimed, ok, err := images.AcquireNextTask(t.Context(), "worker-1", 2*time.Minute)
		if err != nil || !ok {
			t.Fatalf("AcquireNextTask(%s) ok=%v err=%v", ratio, ok, err)
		}
		executed, err := images.ExecuteLeasedTask(t.Context(), claimed, "worker-1", nil)
		if err != nil || executed.Task.Status != domainimagetask.StatusSucceeded {
			t.Fatalf("ExecuteLeasedTask(%s) status=%q err=%v", ratio, executed.Task.Status, err)
		}
		if capturedAspectRatio != ratio || capturedImageSize != "1K" {
			t.Fatalf("upstream banana imageConfig = (%q, %q), want (%q, 1K)", capturedAspectRatio, capturedImageSize, ratio)
		}
	}
}
