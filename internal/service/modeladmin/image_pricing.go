package modeladmin

import (
	"context"
	"fmt"
	"strings"

	"github.com/fatballfish/pic-gallery/internal/domain/imagepricing"
	"github.com/fatballfish/pic-gallery/internal/domain/modelhub"
	"github.com/fatballfish/pic-gallery/pkg/errs"
)

// ValidateRouteImagePricing checks configured tiers against every effective candidate.
// An empty candidate set permits drafting; adding an enabled candidate revalidates it.
func ValidateRouteImagePricing(config *imagepricing.Config, candidates []modelhub.ProviderCandidate) error {
	if err := imagepricing.Validate(config); err != nil {
		return err
	}
	if config == nil {
		return nil
	}
	var nonNative []modelhub.ProviderCandidate
	for _, c := range candidates {
		if modelhub.IsNativeImageCandidate(c) {
			cfg, err := modelhub.NativeConfig(c)
			if err != nil {
				return err
			}
			p := cfg.Profile
			for _, r := range config.Rules {
				supported := false
				for _, op := range p.Operations {
					if string(op) == r.Operation {
						supported = true
					}
				}
				if !supported {
					return fmt.Errorf("candidate %s does not support %s", c.ModelCode, r.Operation)
				}
				tiers := r.OutputTiers
				modes := p.SizeModes
				if r.Layers != nil {
					tiers = r.Layers.Tiers
					modes = p.LayerSizeModes
				}
				for _, t := range tiers {
					if t.BaseResolution != "" && (strings.EqualFold(t.BaseResolution, "auto") || !containsResolution(modes, t.BaseResolution)) {
						return fmt.Errorf("candidate %s does not support price tier %s", c.ModelCode, t.Name)
					}
				}
			}
		} else {
			nonNative = append(nonNative, c)
		}
	}
	if len(nonNative) > 0 {
		for _, r := range config.Rules {
			if r.Operation == "layer_decomposition" {
				return fmt.Errorf("candidate %s has no native layer capability", nonNative[0].ModelCode)
			}
			task := "text_to_image"
			if r.Operation == "edit" {
				task = "image_edit"
			}
			for _, c := range nonNative {
				if !containsResolution(c.SupportedTaskTypes, task) || (r.Operation == "edit" && (!c.SupportsImageInput || c.MaxReferenceImageCount < 1)) {
					return fmt.Errorf("candidate %s does not support %s", c.ModelCode, r.Operation)
				}
			}
			for _, t := range r.OutputTiers {
				if t.BaseResolution == "" {
					continue
				}
				tierSupported := false
				for _, c := range nonNative {
					if containsResolution(c.SupportedBaseResolution, t.BaseResolution) {
						tierSupported = true
						break
					}
				}
				if !tierSupported {
					return fmt.Errorf("candidate %s does not support resolution %s", nonNative[0].ModelCode, t.BaseResolution)
				}
			}
		}
	}
	return nil
}
func containsResolution(values []string, value string) bool {
	for _, v := range values {
		if strings.EqualFold(v, value) {
			return true
		}
	}
	return false
}
func (s *Service) validateRoutePricing(ctx context.Context, routeID int64, config *imagepricing.Config, replacement *modelhub.RouteCandidateConfig) error {
	if config == nil {
		return nil
	}
	snapshot, err := s.store.ModelRoutingConfig(ctx)
	if err != nil {
		return err
	}
	if replacement != nil {
		found := false
		for i, c := range snapshot.Candidates {
			if c.ID == replacement.ID && replacement.ID != 0 {
				snapshot.Candidates[i] = *replacement
				found = true
			}
		}
		if !found {
			snapshot.Candidates = append(snapshot.Candidates, *replacement)
		}
	}
	var candidates []modelhub.ProviderCandidate
	for _, rc := range snapshot.Candidates {
		if rc.RouteModelID != routeID || !rc.Enabled {
			continue
		}
		for _, c := range snapshot.ProviderModels {
			if c.AccountModelID == rc.AccountModelID {
				candidates = append(candidates, c)
			}
		}
	}
	if err := ValidateRouteImagePricing(config, candidates); err != nil {
		return errs.BadRequest(err.Error())
	}
	return nil
}
