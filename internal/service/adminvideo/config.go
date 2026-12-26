package adminvideo

import (
	"context"
	"encoding/json"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	domainvideo "github.com/fatballfish/pic-gallery/internal/domain/video"
	"github.com/fatballfish/pic-gallery/pkg/errs"
)

const (
	RoutePricingModeCostMarkup     = "cost_markup"
	RoutePricingModeCustomRateCard = "custom_rate_card"
)

type RoutePricingConfig struct {
	Mode             string         `json:"mode"`
	MarkupMultiplier string         `json:"markup_multiplier,omitempty"`
	PricingSchema    string         `json:"pricing_schema,omitempty"`
	CustomRateConfig map[string]any `json:"custom_rate_config,omitempty"`
}

func DefaultRoutePricingConfig() RoutePricingConfig {
	return RoutePricingConfig{
		Mode:             RoutePricingModeCostMarkup,
		MarkupMultiplier: "1.00000",
	}
}

func NormalizeRoutePricingConfig(cfg *RoutePricingConfig) (RoutePricingConfig, error) {
	if cfg == nil {
		return DefaultRoutePricingConfig(), nil
	}
	mode := strings.ToLower(strings.TrimSpace(cfg.Mode))
	if mode == "" {
		if strings.TrimSpace(cfg.PricingSchema) != "" && len(cfg.CustomRateConfig) > 0 {
			mode = RoutePricingModeCustomRateCard
		} else {
			mode = RoutePricingModeCostMarkup
		}
	}
	switch mode {
	case RoutePricingModeCostMarkup:
		raw := strings.TrimSpace(cfg.MarkupMultiplier)
		if raw == "" {
			raw = "1.00000"
		}
		parsed, err := decimal.NewFromString(raw)
		if err != nil || !parsed.GreaterThan(decimal.Zero) || parsed.GreaterThan(decimal.NewFromInt(100)) {
			return RoutePricingConfig{}, errs.BadRequest("pricing_config.markup_multiplier must be between 0 and 100")
		}
		return RoutePricingConfig{
			Mode:             RoutePricingModeCostMarkup,
			MarkupMultiplier: parsed.StringFixed(5),
		}, nil
	case RoutePricingModeCustomRateCard:
		schema := strings.ToLower(strings.TrimSpace(cfg.PricingSchema))
		providerCode := providerCodeForPricingSchema(schema)
		if providerCode == "" {
			return RoutePricingConfig{}, errs.BadRequest("pricing_config.pricing_schema is unsupported")
		}
		if len(cfg.CustomRateConfig) == 0 {
			return RoutePricingConfig{}, errs.BadRequest("pricing_config.custom_rate_config is required")
		}
		card, err := decodeNativeRateCard(providerCode, "", schema, cfg.CustomRateConfig)
		if err != nil {
			return RoutePricingConfig{}, err
		}
		if err := validateRouteCustomSaleRateCard(card); err != nil {
			return RoutePricingConfig{}, errs.WithDetails(
				errs.New(422, errs.CodeValidationFailed, "video route custom sale rate config is invalid"),
				map[string]any{"reason": err.Error()},
			)
		}
		cloned := map[string]any{}
		if raw, err := json.Marshal(cfg.CustomRateConfig); err == nil {
			_ = json.Unmarshal(raw, &cloned)
		}
		return RoutePricingConfig{
			Mode:             RoutePricingModeCustomRateCard,
			PricingSchema:    schema,
			CustomRateConfig: cloned,
		}, nil
	default:
		return RoutePricingConfig{}, errs.BadRequest("pricing_config.mode must be cost_markup or custom_rate_card")
	}
}

func providerCodeForPricingSchema(schema string) string {
	switch domainvideo.PricingSchema(strings.ToLower(strings.TrimSpace(schema))) {
	case domainvideo.PricingSchemaBailianPerSecond:
		return "bailian"
	case domainvideo.PricingSchemaSeedanceTokenV1:
		return "seedance"
	case domainvideo.PricingSchemaMiniMaxH3SecondV1:
		return "minimax"
	case domainvideo.PricingSchemaGasicPerTaskV1:
		return "gasic"
	default:
		return ""
	}
}

func validateRouteCustomSaleRateCard(card domainvideo.RateCard) error {
	switch card.PricingSchema {
	case domainvideo.PricingSchemaBailianPerSecond:
		return domainvideo.ValidateRateCard(card, domainvideo.Capability{})
	case domainvideo.PricingSchemaGasicPerTaskV1:
		return domainvideo.ValidateRateCard(card, domainvideo.Capability{})
	case domainvideo.PricingSchemaSeedanceTokenV1:
		if card.Seedance == nil || len(card.Seedance.Resolutions) == 0 {
			return errs.BadRequest("seedance custom sale resolutions are required")
		}
		for res, rate := range card.Seedance.Resolutions {
			if strings.TrimSpace(string(res)) == "" {
				return errs.BadRequest("seedance custom sale resolution key is required")
			}
			if _, err := parsePositivePointDecimal(rate.WithoutInputVideoMillionTokensCNY, "without_input_video_million_tokens_cny"); err != nil {
				return err
			}
			if strings.TrimSpace(rate.WithInputVideoMillionTokensCNY) != "" {
				if _, err := parsePositivePointDecimal(rate.WithInputVideoMillionTokensCNY, "with_input_video_million_tokens_cny"); err != nil {
					return err
				}
			}
		}
		return nil
	case domainvideo.PricingSchemaMiniMaxH3SecondV1:
		if card.MiniMaxH3 == nil || len(card.MiniMaxH3.Resolutions) == 0 {
			return errs.BadRequest("minimax custom sale resolutions are required")
		}
		if card.MiniMaxH3.FreeImageCount < 0 {
			return errs.BadRequest("free_image_count must be non-negative")
		}
		if strings.TrimSpace(card.MiniMaxH3.ExtraImageCNY) != "" {
			if _, err := parseNonNegativePointDecimal(card.MiniMaxH3.ExtraImageCNY, "extra_image_cny"); err != nil {
				return err
			}
		}
		for res, rate := range card.MiniMaxH3.Resolutions {
			if strings.TrimSpace(string(res)) == "" {
				return errs.BadRequest("minimax custom sale resolution key is required")
			}
			if _, err := parsePositivePointDecimal(rate.OutputSecondCNY, "output_second_cny"); err != nil {
				return err
			}
			if strings.TrimSpace(rate.InputVideoSecondCNY) != "" {
				if _, err := parsePositivePointDecimal(rate.InputVideoSecondCNY, "input_video_second_cny"); err != nil {
					return err
				}
			}
		}
		return nil
	default:
		return errs.BadRequest("unsupported pricing schema")
	}
}

type ConfigKind string

const (
	ConfigCapability ConfigKind = "capability"
	ConfigRoute      ConfigKind = "route"
)

func (s *Service) DeleteConfig(ctx context.Context, kind ConfigKind, id, expected int64) error {
	if id <= 0 || expected < 0 {
		return errs.BadRequest("invalid video config delete request")
	}
	return s.store.DeleteVideoConfig(ctx, kind, id, expected)
}

type CapabilityWrite struct {
	AccountModelID    int64          `json:"account_model_id"`
	ExpectedVersion   string         `json:"expected_version"`
	CapabilityVersion string         `json:"capability_version"`
	Capability        map[string]any `json:"capability"`
	ValidationStatus  string         `json:"validation_status"`
	Enabled           bool           `json:"enabled"`
}

type RateCardWrite struct {
	AccountModelID      int64          `json:"account_model_id"`
	ProviderCode        string         `json:"-"`
	PricingSchema       string         `json:"pricing_schema"`
	ExpectedRateVersion int            `json:"expected_rate_version"`
	Currency            string         `json:"-"`
	RateConfig          map[string]any `json:"rate_config"`
	SourceReference     string         `json:"-"`
	EffectiveAt         time.Time      `json:"-"`
	Enabled             bool           `json:"enabled"`
}

type RouteConfigWrite struct {
	RouteModelID               int64               `json:"route_model_id"`
	ExpectedVersion            string              `json:"expected_version"`
	ConfigVersion              string              `json:"config_version"`
	CandidateParameterMappings map[string]any      `json:"candidate_parameter_mappings"`
	PricingConfig              *RoutePricingConfig `json:"pricing_config,omitempty"`
	MinimumTaskPoints          string              `json:"minimum_task_points"`
	RoundingStepPoints         int                 `json:"rounding_step_points"`
	TaskTypes                  []string            `json:"task_types"`
	VisibleOptions             map[string]any      `json:"visible_options"`
	Defaults                   map[string]any      `json:"defaults"`
	MaxOutputCount             int                 `json:"max_output_count"`
	Enabled                    bool                `json:"enabled"`
}

func (s *Service) SaveCapability(ctx context.Context, input CapabilityWrite) (CapabilitySummary, error) {
	if input.Enabled && input.ValidationStatus != "verified" {
		return CapabilitySummary{}, errs.New(409, errs.CodeConflict, "only verified video capabilities can be enabled")
	}
	snapshot, err := s.Snapshot(ctx)
	if err != nil {
		return CapabilitySummary{}, err
	}
	current := ""
	for _, item := range snapshot.Capabilities {
		if item.AccountModelID == input.AccountModelID {
			current = item.Version
		}
	}
	if current != input.ExpectedVersion {
		return CapabilitySummary{}, errs.New(409, errs.CodeConflict, "video capability version conflict")
	}
	payload, err := json.Marshal(input.Capability)
	if err != nil {
		return CapabilitySummary{}, errs.BadRequest("invalid video capability")
	}
	var capability domainvideo.Capability
	if err := json.Unmarshal(payload, &capability); err != nil {
		return CapabilitySummary{}, errs.BadRequest("invalid video capability")
	}
	if capability.SchemaVersion != 1 || capability.ProviderNativeMaxN < 1 || capability.ProviderNativeMaxN > 10 || len(capability.TaskTypes) == 0 {
		return CapabilitySummary{}, errs.BadRequest("video capability is invalid")
	}
	for taskType, task := range capability.TaskTypes {
		durations := task.Durations.Values
		if len(durations) == 0 && task.Durations.Min > 0 && task.Durations.Max >= task.Durations.Min {
			step := task.Durations.Step
			if step <= 0 {
				step = 1
			}
			for value := task.Durations.Min; value <= task.Durations.Max; value += step {
				durations = append(durations, value)
			}
		}
		if len(durations) == 0 || len(task.Resolutions) == 0 || len(task.AspectRatios) == 0 || len(task.AudioModes) == 0 {
			return CapabilitySummary{}, errs.BadRequest("video capability task parameter sets must not be empty")
		}
		validCombinations := 0
		for _, duration := range durations {
			if duration <= 0 {
				return CapabilitySummary{}, errs.BadRequest("video capability duration must be positive")
			}
			for _, resolution := range task.Resolutions {
				if len(task.ResolutionDurations) > 0 {
					if allowed, ok := task.ResolutionDurations[resolution]; ok && !allowed.Contains(duration) {
						continue
					}
				}
				for _, ratio := range task.AspectRatios {
					for _, audio := range task.AudioModes {
						request := domainvideo.Request{TaskType: taskType, OutputCount: 1, DurationSeconds: duration, Resolution: resolution, AspectRatio: ratio, AudioMode: audio, Inputs: capabilityValidationInputs(task)}
						if !capability.Match(request).Matches {
							return CapabilitySummary{}, errs.BadRequest("video capability contains an invalid parameter combination")
						}
						validCombinations++
					}
				}
			}
		}
		if validCombinations == 0 {
			return CapabilitySummary{}, errs.BadRequest("video capability task parameter sets must yield at least one valid combination")
		}
	}
	return s.store.SaveCapability(ctx, input)
}

func capabilityValidationInputs(task domainvideo.TaskCapability) []domainvideo.Input {
	inputs := make([]domainvideo.Input, 0, len(task.Inputs))
	for role, config := range task.Inputs {
		if !config.Required {
			continue
		}
		input := domainvideo.Input{Role: role, SizeBytes: 1}
		if len(config.MediaTypes) > 0 {
			input.MediaType = config.MediaTypes[0]
		}
		if len(config.Formats) > 0 {
			input.Format = config.Formats[0]
		}
		inputs = append(inputs, input)
	}
	// Modes with individually optional roles but a minimum total (e.g.
	// reference-to-video) still need synthetic inputs for the combination
	// sweep to be satisfiable.
	if len(inputs) < task.MinInputs {
		roles := make([]string, 0, len(task.Inputs))
		for role := range task.Inputs {
			roles = append(roles, string(role))
		}
		sort.Strings(roles)
		for _, role := range roles {
			if len(inputs) >= task.MinInputs {
				break
			}
			config := task.Inputs[domainvideo.InputRole(role)]
			input := domainvideo.Input{Role: domainvideo.InputRole(role), SizeBytes: 1}
			if len(config.MediaTypes) > 0 {
				input.MediaType = config.MediaTypes[0]
			}
			if len(config.Formats) > 0 {
				input.Format = config.Formats[0]
			}
			inputs = append(inputs, input)
		}
	}
	return inputs
}

func (s *Service) SaveRouteConfig(ctx context.Context, input RouteConfigWrite) (RouteConfigSummary, error) {
	if input.MaxOutputCount < 1 || input.MaxOutputCount > 4 {
		return RouteConfigSummary{}, errs.BadRequest("max_output_count must be between 1 and 4")
	}
	if _, err := parseNonNegativePointDecimal(normalizePointString(input.MinimumTaskPoints), "minimum_task_points"); err != nil {
		return RouteConfigSummary{}, err
	}
	if input.RoundingStepPoints == 0 {
		input.RoundingStepPoints = 1
	}
	if input.RoundingStepPoints != 1 && input.RoundingStepPoints != 5 && input.RoundingStepPoints != 10 {
		return RouteConfigSummary{}, errs.BadRequest("rounding_step_points must be 1, 5, or 10")
	}
	normalizedPricing, err := NormalizeRoutePricingConfig(input.PricingConfig)
	if err != nil {
		return RouteConfigSummary{}, err
	}
	input.PricingConfig = &normalizedPricing
	if input.Enabled {
		snapshot, err := s.Snapshot(ctx)
		if err != nil {
			return RouteConfigSummary{}, err
		}
		var route RouteConfigSummary
		for _, item := range snapshot.Routes {
			if item.RouteModelID == input.RouteModelID {
				route = item
			}
		}
		if route.CandidateCount == 0 {
			return RouteConfigSummary{}, errs.New(409, errs.CodeConflict, "video route has no enabled candidate")
		}
	}
	return s.store.SaveRouteConfig(ctx, input)
}

func mappedCandidateResolution(mappings map[string]any, accountModelID int64, fallback string) string {
	value, ok := mappings[strconv.FormatInt(accountModelID, 10)]
	if !ok {
		return fallback
	}
	payload, err := json.Marshal(value)
	if err != nil {
		return fallback
	}
	var mapping struct {
		Resolutions map[string]string `json:"resolutions"`
	}
	if json.Unmarshal(payload, &mapping) != nil || mapping.Resolutions[fallback] == "" {
		return fallback
	}
	return mapping.Resolutions[fallback]
}
