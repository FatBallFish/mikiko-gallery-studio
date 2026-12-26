package capabilities

import (
	"context"

	"github.com/fatballfish/pic-gallery/internal/config"
	"github.com/fatballfish/pic-gallery/internal/domain/modelhub"
	assetservice "github.com/fatballfish/pic-gallery/internal/service/assets"
)

type Item struct {
	AbstractModel          string   `json:"abstract_model"`
	TaskTypes              []string `json:"task_types"`
	BaseResolution         []string `json:"base_resolution"`
	AspectRatios           []string `json:"aspect_ratios"`
	MaxOutputImageCount    int      `json:"max_output_image_count"`
	MaxReferenceImageCount int      `json:"max_reference_image_count"`
}

type RouteModelGroupInfo struct {
	Code            string   `json:"code"`
	Name            string   `json:"name"`
	IconKey         string   `json:"icon_key,omitempty"`
	IconSVG         string   `json:"icon_svg,omitempty"`
	RouteModelCodes []string `json:"route_model_codes"`
}

type Response struct {
	Items                          []Item                       `json:"items,omitempty"`
	ModelGroups                    []modelhub.VisibleRouteModel `json:"model_groups,omitempty"`
	RouteModelGroups               []RouteModelGroupInfo        `json:"route_model_groups,omitempty"`
	ReferenceImageMaxMB            int                          `json:"reference_image_max_mb,omitempty"`
	ReferenceImageMaxBytes         int64                        `json:"reference_image_max_bytes,omitempty"`
	ReferenceImageAllowedFormats   []string                     `json:"reference_image_allowed_formats,omitempty"`
	ReferenceImageAllowedMIMETypes []string                     `json:"reference_image_allowed_mime_types,omitempty"`
	UnavailableReason              *UnavailableReason           `json:"unavailable_reason,omitempty"`
}

type UnavailableReason struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

type Service struct {
	cfg                   config.Config
	resolver              *modelhub.Resolver
	routing               modelhub.ModelRoutingSource
	billing               billingConfigResolver
	referenceImageMaxMB   int
	referenceImageMaxByte int64
	referenceImageFormats []string
	referenceImageMIMEs   []string
	attachmentPolicy      *assetservice.AttachmentPolicyResolver
}

type billingConfigResolver interface {
	CurrentBillingConfig(ctx context.Context) config.BillingConfig
}

func NewService(cfg config.Config) *Service {
	defaults := config.ApplyAttachmentPolicyDefaults(cfg.AttachmentPolicy, cfg.GenerationLimits.ReferenceImageMaxMB)
	return NewServiceWithAttachmentPolicy(cfg, assetservice.NewAttachmentPolicyResolver(defaults, nil))
}

func NewServiceWithAttachmentPolicy(cfg config.Config, policy *assetservice.AttachmentPolicyResolver) *Service {
	defaults := config.ApplyAttachmentPolicyDefaults(cfg.AttachmentPolicy, cfg.GenerationLimits.ReferenceImageMaxMB)
	fallback, _ := assetservice.NewAttachmentPolicyResolver(defaults, nil).Resolve(context.Background())
	return &Service{
		cfg:                   cfg,
		resolver:              modelhub.NewResolver(cfg),
		referenceImageMaxMB:   fallback.Image.MaxMB,
		referenceImageMaxByte: fallback.Image.MaxBytes,
		referenceImageFormats: append([]string(nil), fallback.Image.AllowedFormats...),
		referenceImageMIMEs:   append([]string(nil), fallback.Image.AllowedMIMETypes...),
		attachmentPolicy:      policy,
	}
}

func (s *Service) SetModelRoutingSource(source modelhub.ModelRoutingSource) {
	s.routing = source
	s.resolver.SetModelRoutingSource(source)
}

func (s *Service) SetBillingConfigResolver(resolver billingConfigResolver) {
	s.billing = resolver
}

func (s *Service) List() Response {
	resolved := s.resolver.ListCapabilities()
	items := make([]Item, 0, len(resolved))
	for _, item := range resolved {
		items = append(items, Item{
			AbstractModel:          item.AbstractModel,
			TaskTypes:              item.TaskTypes,
			BaseResolution:         item.BaseResolution,
			AspectRatios:           item.AspectRatios,
			MaxOutputImageCount:    item.MaxOutputImageCount,
			MaxReferenceImageCount: item.MaxReferenceImageCount,
		})
	}
	resp := s.withReferenceUploadLimits(context.Background(), Response{Items: items})
	return resp
}

func (s *Service) ListForGroups(ctx context.Context, groupCodes []string) (Response, error) {
	cfg := s.cfg
	if s.billing != nil {
		cfg.Billing = s.billing.CurrentBillingConfig(ctx)
		if genResolver, ok := s.billing.(interface {
			CurrentGenerationLimits(context.Context, config.GenerationLimitsConfig) config.GenerationLimitsConfig
		}); ok {
			cfg.GenerationLimits = genResolver.CurrentGenerationLimits(ctx, cfg.GenerationLimits)
		}
	}
	resolver := modelhub.NewResolver(cfg)
	if s.routing != nil {
		resolver.SetModelRoutingSource(s.routing)
	}
	items, err := resolver.ListVisibleRouteModels(ctx, groupCodes, cfg.Billing.TaskMultipliers)
	if err != nil {
		return Response{}, err
	}
	resp := s.withReferenceUploadLimits(ctx, Response{ModelGroups: items})
	if len(items) == 0 {
		resp.UnavailableReason = &UnavailableReason{
			Code:    "NO_ROUTE_MODEL",
			Message: "平台模型配置中，暂不可生成。",
		}
	}
	return resp, nil
}

func (s *Service) withReferenceUploadLimits(ctx context.Context, resp Response) Response {
	if s.attachmentPolicy != nil {
		if policy, err := s.attachmentPolicy.Resolve(ctx); err == nil {
			resp.ReferenceImageMaxMB = policy.Image.MaxMB
			resp.ReferenceImageMaxBytes = policy.Image.MaxBytes
			resp.ReferenceImageAllowedFormats = append([]string(nil), policy.Image.AllowedFormats...)
			resp.ReferenceImageAllowedMIMETypes = append([]string(nil), policy.Image.AllowedMIMETypes...)
			return resp
		}
	}
	resp.ReferenceImageMaxMB = s.referenceImageMaxMB
	resp.ReferenceImageMaxBytes = s.referenceImageMaxByte
	resp.ReferenceImageAllowedFormats = append([]string(nil), s.referenceImageFormats...)
	resp.ReferenceImageAllowedMIMETypes = append([]string(nil), s.referenceImageMIMEs...)
	return resp
}
