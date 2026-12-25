package modelhub_test

import (
	"context"
	"testing"

	"github.com/fatballfish/pic-gallery/internal/config"
	"github.com/fatballfish/pic-gallery/internal/domain/modelhub"
	"github.com/fatballfish/pic-gallery/internal/domain/nativeimage"
)

func TestResolveRouteNonNativeNormalizesGenericCanvasOperationDefaults(t *testing.T) {
	cfg := config.Config{
		GenerationLimits: config.GenerationLimitsConfig{
			MaxImageCount:          4,
			ReferenceImageMaxCount: 5,
		},
	}
	resolver := modelhub.NewResolver(cfg)
	resolver.SetModelRoutingSource(testRoutingSource{snapshot: modelhub.ModelRoutingSnapshot{
		Version: "1",
		RouteModels: []modelhub.RouteModelConfig{
			{
				ID:         3,
				Code:       "gpt-image-2",
				Name:       "GPT Image 2",
				Enabled:    true,
				Visibility: "public",
			},
		},
		ProviderModels: []modelhub.ProviderCandidate{
			{
				AccountModelID:          5,
				ModelAccountID:          2,
				Provider:                "openai_compatible",
				AdapterType:             "openai_compatible",
				AuthType:                "api_key",
				BaseURL:                 "http://127.0.0.1:1",
				Credentials:             map[string]string{"api_key": "test-key"},
				ModelCode:               "gpt-image-2",
				HealthStatus:            "healthy",
				SupportsImageInput:      true,
				SupportedTaskTypes:      []string{"text_to_image", "image_edit"},
				SupportedBaseResolution: []string{"1k", "2k"},
				SizeModes:               []string{"auto", "ratio", "pixel"},
				SupportedAspectRatios:   []string{"1:1", "16:9", "9:16"},
				SupportedPixelSizes:     []string{"1024x1024", "1536x1024", "1024x1536"},
				Quality:                 []string{"auto", "low", "medium", "high"},
				OutputFormat:            []string{"png", "jpeg", "webp"},
				Moderation:              []string{"auto", "low"},
				MaxImageCount:           4,
				MaxReferenceImageCount:  5,
			},
		},
		Candidates: []modelhub.RouteCandidateConfig{
			{
				ID:             1,
				RouteModelID:   3,
				AccountModelID: 5,
				Priority:       1,
				Weight:         100,
				FallbackOrder:  1,
				Enabled:        true,
			},
		},
		Prices: []modelhub.RoutePriceConfig{
			{
				ID:             1,
				RouteModelID:   3,
				TaskType:       "image_edit",
				BaseResolution: "1k",
				BasePoints:     "2.00000",
				Enabled:        true,
			},
		},
	}})

	// Canvas imageRequest stamps Operation=OperationEdit and leaves Moderation="" when not explicitly set.
	resolved, err := resolver.ResolveContext(context.Background(), modelhub.ResolveRequest{
		RouteModelCode:            "gpt-image-2",
		TaskType:                  "image_edit",
		Operation:                 nativeimage.OperationEdit,
		SizeMode:                  "ratio",
		AspectRatio:               "16:9",
		BaseResolution:            "1k",
		Quality:                   "auto",
		OutputFormat:              "png",
		Moderation:                "",
		RequestedOutputImageCount: 1,
		ReferenceImageCount:       1,
	})
	if err != nil {
		t.Fatalf("ResolveContext() returned unexpected error: %v", err)
	}
	if resolved.RouteModelCode != "gpt-image-2" || resolved.BaseResolution != "1k" {
		t.Fatalf("unexpected resolved result: %+v", resolved)
	}
}
