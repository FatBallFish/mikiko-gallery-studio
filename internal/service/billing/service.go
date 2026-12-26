package billing

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"github.com/fatballfish/pic-gallery/internal/config"
	domainadminconfig "github.com/fatballfish/pic-gallery/internal/domain/adminconfig"
	domainbilling "github.com/fatballfish/pic-gallery/internal/domain/billing"
	"github.com/fatballfish/pic-gallery/internal/domain/imagepricing"
	"github.com/fatballfish/pic-gallery/internal/domain/modelhub"
	"github.com/fatballfish/pic-gallery/internal/provider"
	"github.com/fatballfish/pic-gallery/pkg/errs"
)

type Service struct {
	cfg              config.BillingConfig
	calc             *domainbilling.Calculator
	store            Store
	routing          modelhub.ModelRoutingSource
	admin            adminConfigResolver
	generationLimits config.GenerationLimitsConfig
}

type adminConfigResolver interface {
	GetTab(ctx context.Context, tabKey string) (domainadminconfig.Tab, error)
}

type SignupTrialGrantRequest struct {
	UserID         int64
	IdempotencyKey string
	SignupTrial    *config.SignupTrialConfig
}

type SignupTrialGrantResult struct {
	Granted   bool                         `json:"granted"`
	GrantID   int64                        `json:"grant_id,omitempty"`
	GrantType string                       `json:"grant_type,omitempty"`
	Points    string                       `json:"points,omitempty"`
	ExpiresAt *time.Time                   `json:"expires_at,omitempty"`
	Balance   domainbilling.BalanceSummary `json:"balance"`
}

func NewService(cfg config.BillingConfig) *Service {
	cfg = normalizeBillingConfig(cfg)
	return NewServiceWithStore(cfg, NewMemoryStore(cfg.PointsScale))
}

func NewServiceWithStore(cfg config.BillingConfig, store Store) *Service {
	cfg = normalizeBillingConfig(cfg)
	if store == nil {
		store = NewMemoryStore(cfg.PointsScale)
	}
	svc := &Service{cfg: cfg, calc: domainbilling.NewCalculator(cfg), store: store}
	svc.SetGenerationLimits(config.GenerationLimitsConfig{})
	return svc
}

func normalizeBillingConfig(cfg config.BillingConfig) config.BillingConfig {
	cfg.PointsScale = 5
	cfg.SignupTrial = normalizeSignupTrialConfig(cfg.SignupTrial)
	return cfg
}

func normalizeSignupTrialConfig(cfg config.SignupTrialConfig) config.SignupTrialConfig {
	if strings.TrimSpace(cfg.Points) == "" {
		cfg.Points = "20.00000"
	}
	if cfg.ValidDays == 0 {
		cfg.ValidDays = 7
	}
	if cfg.ExpiryReminderDays == 0 {
		cfg.ExpiryReminderDays = 2
	}
	cfg.GrantOncePerUser = true
	return cfg
}

// SetGenerationLimits binds estimates to the same platform limits as task creation.
// Call only during initialization, before serving requests.
func (s *Service) SetGenerationLimits(limits config.GenerationLimitsConfig) {
	// Match config loading defaults for services constructed without a runtime config.
	if limits.MaxImageCount == 0 {
		limits.MaxImageCount = 5
	}
	if limits.ReferenceImageMaxCount == 0 {
		limits.ReferenceImageMaxCount = 4
	}
	s.generationLimits = limits
}

func (s *Service) SetModelRoutingSource(source modelhub.ModelRoutingSource) {
	s.routing = source
}

func (s *Service) SetAdminConfigResolver(resolver adminConfigResolver) {
	s.admin = resolver
}

func (s *Service) CurrentBillingConfig(ctx context.Context) config.BillingConfig {
	return s.currentBillingConfig(ctx)
}

func (s *Service) CurrentGenerationLimits(ctx context.Context, fallback config.GenerationLimitsConfig) config.GenerationLimitsConfig {
	limits := fallback
	if limits.MaxImageCount <= 0 {
		limits.MaxImageCount = s.generationLimits.MaxImageCount
	}
	if limits.ReferenceImageMaxCount <= 0 {
		limits.ReferenceImageMaxCount = s.generationLimits.ReferenceImageMaxCount
	}
	if limits.ReferenceImageMaxMB <= 0 {
		limits.ReferenceImageMaxMB = s.generationLimits.ReferenceImageMaxMB
	}
	if limits.PromptMaxChars <= 0 {
		limits.PromptMaxChars = s.generationLimits.PromptMaxChars
	}
	if s == nil || s.admin == nil {
		return limits
	}
	tab, err := s.admin.GetTab(ctx, "generation_limits")
	if err != nil {
		return limits
	}
	for _, item := range tab.Items {
		raw, ok := item.ConfigValue["value"]
		if !ok {
			continue
		}
		if v, ok := intConfigValue(raw); ok && v > 0 {
			switch item.ConfigKey {
			case "max_image_count":
				limits.MaxImageCount = v
			case "reference_image_max_count":
				limits.ReferenceImageMaxCount = v
			case "reference_image_max_mb":
				limits.ReferenceImageMaxMB = v
			case "prompt_max_chars":
				limits.PromptMaxChars = v
			}
		}
	}
	return limits
}

func intConfigValue(raw any) (int, bool) {
	switch value := raw.(type) {
	case int:
		return value, true
	case int64:
		return int(value), true
	case float64:
		return int(value), true
	case json.Number:
		if parsed, err := value.Int64(); err == nil {
			return int(parsed), true
		}
	case string:
		if parsed, err := decimal.NewFromString(strings.TrimSpace(value)); err == nil {
			return int(parsed.IntPart()), true
		}
	}
	return 0, false
}

func (s *Service) Estimate(req domainbilling.EstimateRequest) (domainbilling.EstimateResult, error) {
	return s.EstimateContext(context.Background(), req)
}

func (s *Service) EstimateContext(ctx context.Context, req domainbilling.EstimateRequest) (domainbilling.EstimateResult, error) {
	if !provider.IsSupportedTaskType(req.TaskType) {
		return domainbilling.EstimateResult{}, errs.BadRequest("unsupported task_type")
	}
	if s.routing != nil && strings.TrimSpace(req.RouteModelCode) == "" {
		req.RouteModelCode = strings.TrimSpace(req.AbstractModel)
		if req.RouteModelCode == "" {
			return domainbilling.EstimateResult{}, errs.New(409, errs.CodeRouteModelPriceMissing, "route model is required for image pricing")
		}
	}
	if strings.TrimSpace(req.RouteModelCode) != "" {
		_, estimate, err := s.ResolveAndEstimateRouteTask(ctx, req, s.generationLimits)
		return estimate, err
	}
	cfg := s.currentBillingConfig(ctx)
	return domainbilling.NewCalculator(cfg).Estimate(req)
}

func (s *Service) ResolveAndEstimateRouteTask(ctx context.Context, req domainbilling.EstimateRequest, limits config.GenerationLimitsConfig) (modelhub.ResolvedRequest, domainbilling.EstimateResult, error) {
	if s.routing == nil {
		return modelhub.ResolvedRequest{}, domainbilling.EstimateResult{}, errs.New(409, errs.CodeConflict, "model routing is not configured")
	}
	cfg := s.currentBillingConfig(ctx)
	limits = s.CurrentGenerationLimits(ctx, limits)
	routing, err := s.routing.ModelRoutingConfig(ctx)
	if err != nil {
		return modelhub.ResolvedRequest{}, domainbilling.EstimateResult{}, errs.Internal("failed to load model routing config")
	}
	resolver := modelhub.NewResolver(config.Config{
		Billing:          cfg,
		GenerationLimits: limits,
	})
	resolver.SetModelRoutingSource(immutableRoutingSource{snapshot: routing})
	groupCodes := append([]string(nil), req.UserGroupCodes...)
	if len(groupCodes) == 0 && strings.TrimSpace(req.UserGroupCode) != "" {
		groupCodes = append(groupCodes, req.UserGroupCode)
	}
	resolveReq := modelhub.ResolveRequest{
		Operation: req.Operation, NativeOptions: req.NativeOptions,
		RouteKey:                  req.RouteKey,
		RouteModelCode:            req.RouteModelCode,
		TaskType:                  req.TaskType,
		SizeMode:                  req.SizeMode,
		AspectRatio:               req.AspectRatio,
		BaseResolution:            req.BaseResolution,
		Quality:                   req.Quality,
		OutputFormat:              req.OutputFormat,
		Background:                req.Background,
		OutputCompression:         req.OutputCompression,
		Moderation:                req.Moderation,
		RequestedSize:             req.RequestedSize,
		RequestedOutputImageCount: req.RequestedOutputImageCount,
		ReferenceImageCount:       req.ReferenceImageCount,
		MaskPresent:               req.MaskPresent,
		UserGroupCodes:            groupCodes,
		ExpectedCapabilityVersion: req.CapabilityVersion,
	}
	resolved, err := resolver.ResolveContext(ctx, resolveReq)
	if err != nil {
		return resolved, domainbilling.EstimateResult{}, err
	}
	baseResolution := resolved.BaseResolution
	var routePrice *imagepricing.Config
	for _, route := range routing.RouteModels {
		if route.ID == resolved.RouteModelID {
			routePrice = route.ImagePricing
			break
		}
	}
	if len(resolved.Providers) > 0 && modelhub.IsNativeImageCandidate(resolved.Providers[0]) {
		estimate, err := estimateNative(req, resolved, cfg.CNYPerPoint, defaultBillingString(cfg.TaskMultipliers[req.TaskType], "1"), routePrice)
		return resolved, estimate, err
	}
	if routePrice != nil {
		estimate, err := estimateRouteImage(req, resolved, routePrice, cfg.CNYPerPoint, defaultBillingString(cfg.TaskMultipliers[req.TaskType], "1"))
		return resolved, estimate, err
	}
	resolveReq, err = modelhub.NormalizeResolveRequest(resolveReq)
	if err != nil {
		return resolved, domainbilling.EstimateResult{}, err
	}
	for _, price := range routing.Prices {
		if !price.Enabled || price.RouteModelID != resolved.RouteModelID || !strings.EqualFold(price.TaskType, req.TaskType) || !strings.EqualFold(price.BaseResolution, baseResolution) {
			continue
		}
		count := req.RequestedOutputImageCount
		if count <= 0 {
			count = 1
		}
		basePoints, baseErr := decimal.NewFromString(price.BasePoints)
		groupMultiplier, groupErr := decimal.NewFromString(resolved.EffectiveMultiplier)
		taskMultiplier, taskErr := decimal.NewFromString(defaultBillingString(cfg.TaskMultipliers[req.TaskType], "1.00000"))
		if baseErr != nil || groupErr != nil || taskErr != nil {
			return resolved, domainbilling.EstimateResult{}, errs.Internal("invalid route model price")
		}
		charged := basePoints.Mul(groupMultiplier).Mul(taskMultiplier).Round(5)
		total := charged.Mul(decimal.NewFromInt(int64(count))).Round(5)
		snapshot := domainbilling.PricingSnapshot{
			RouteModelCode:            resolved.RouteModelCode,
			AbstractModel:             resolved.RouteModelCode,
			TaskType:                  req.TaskType,
			SizeMode:                  modelhub.PublicSizeMode(resolveReq.SizeMode),
			AspectRatio:               resolveReq.AspectRatio,
			BaseResolution:            strings.ToLower(strings.TrimSpace(price.BaseResolution)),
			Quality:                   resolveReq.Quality,
			OutputFormat:              resolveReq.OutputFormat,
			Background:                resolveReq.Background,
			OutputCompression:         resolveReq.OutputCompression,
			Moderation:                resolveReq.Moderation,
			RequestedSize:             resolved.ResolvedSize,
			RequestedOutputImageCount: count,
			ReferenceImageCount:       req.ReferenceImageCount,
			UserGroupCode:             strings.Join(groupCodes, ","),
			UserGroupMultiplier:       resolved.EffectiveMultiplier,
			BaseUnitPoints:            basePoints.StringFixed(5),
			TaskMultiplier:            defaultBillingString(cfg.TaskMultipliers[req.TaskType], "1.00000"),
			ReferenceExtraMultiplier:  "0.00000",
			EstimatedPoints:           total.StringFixed(5),
		}
		var resolvedSize *string
		switch modelhub.PublicSizeMode(resolveReq.SizeMode) {
		case modelhub.SizeModeRatio, modelhub.SizeModePixel:
			value := resolved.ResolvedSize
			resolvedSize = &value
		}
		return resolved, domainbilling.EstimateResult{
			CapabilityVersion:         resolved.CapabilityVersion,
			BaseResolution:            strings.ToLower(strings.TrimSpace(price.BaseResolution)),
			ResolvedSize:              resolvedSize,
			EstimatedPoints:           snapshot.EstimatedPoints,
			ChargedPoints:             snapshot.EstimatedPoints,
			DisplayPoints:             total.Round(2).StringFixed(2),
			UserGroupMultiplier:       resolved.EffectiveMultiplier,
			RequestedOutputImageCount: count,
			ReferenceImageCount:       req.ReferenceImageCount,
			PricingSnapshot:           snapshot,
		}, nil
	}
	return resolved, domainbilling.EstimateResult{}, errs.New(409, errs.CodeRouteModelPriceMissing, "model pricing not found")
}

type immutableRoutingSource struct {
	snapshot modelhub.ModelRoutingSnapshot
}

func (s immutableRoutingSource) ModelRoutingConfig(context.Context) (modelhub.ModelRoutingSnapshot, error) {
	return s.snapshot, nil
}

func defaultBillingString(value, fallback string) string {
	if strings.TrimSpace(value) == "" {
		return fallback
	}
	return strings.TrimSpace(value)
}

func (s *Service) ActualPoints(snapshot domainbilling.PricingSnapshot, successOutputImageCount int) (string, error) {
	return s.calc.ActualPoints(snapshot, successOutputImageCount)
}

func (s *Service) currentBillingConfig(ctx context.Context) config.BillingConfig {
	cfg := s.cfg
	if s == nil || s.admin == nil {
		return normalizeBillingConfig(cfg)
	}
	tab, err := s.admin.GetTab(ctx, "billing_pricing")
	if err != nil {
		return normalizeBillingConfig(cfg)
	}
	for _, item := range tab.Items {
		raw, ok := item.ConfigValue["value"]
		if !ok {
			continue
		}
		switch item.ConfigKey {
		case "cny_per_point":
			if value := stringConfigValue(raw); value != "" {
				cfg.CNYPerPoint = value
			}
		case "auto_base_resolution_default_by_group":
			if value := stringMapConfigValue(raw); len(value) > 0 {
				cfg.AutoBaseResolutionDefaultByGroup = value
			}
		case "task_multipliers":
			if value := stringMapConfigValue(raw); len(value) > 0 {
				cfg.TaskMultipliers = value
			}
		case "reference_image_extra":
			if value, ok := referenceExtraConfigValue(raw); ok {
				cfg.ReferenceImageExtra = value
			}
		}
	}
	return normalizeBillingConfig(cfg)
}

func stringConfigValue(raw any) string {
	switch typed := raw.(type) {
	case string:
		return strings.TrimSpace(typed)
	case fmt.Stringer:
		return strings.TrimSpace(typed.String())
	default:
		return strings.TrimSpace(fmt.Sprint(raw))
	}
}

func stringMapConfigValue(raw any) map[string]string {
	values, ok := raw.(map[string]any)
	if !ok {
		return nil
	}
	result := map[string]string{}
	for key, value := range values {
		normalizedKey := strings.TrimSpace(key)
		normalizedValue := stringConfigValue(value)
		if normalizedKey == "" || normalizedValue == "" {
			continue
		}
		result[normalizedKey] = normalizedValue
	}
	return result
}

func referenceExtraConfigValue(raw any) (config.ReferenceExtra, bool) {
	values, ok := raw.(map[string]any)
	if !ok {
		return config.ReferenceExtra{}, false
	}
	return config.ReferenceExtra{
		First:      stringConfigValue(values["first"]),
		Additional: stringConfigValue(values["additional"]),
	}, true
}

func (s *Service) GetBalance(ctx context.Context, userID int64, userGroupMultiplier string) (domainbilling.BalanceSummary, error) {
	state, err := s.store.GetBalance(ctx, userID)
	if err != nil {
		return domainbilling.BalanceSummary{}, errs.Internal("failed to load points balance")
	}
	return s.balanceSummaryFromState(ctx, state, userGroupMultiplier)
}

func (s *Service) ListLedger(ctx context.Context, userID int64, page, pageSize int) (domainbilling.LedgerPage, error) {
	pageResult, err := s.store.ListLedger(ctx, userID, page, pageSize)
	if err != nil {
		return domainbilling.LedgerPage{}, errs.Internal("failed to load points ledger")
	}
	return pageResult, nil
}

func (s *Service) ListPlans(ctx context.Context, req domainbilling.SubscriptionPlanListRequest) ([]domainbilling.SubscriptionPlan, error) {
	req.Status = strings.ToLower(strings.TrimSpace(req.Status))
	switch req.Status {
	case "", "all", domainbilling.SubscriptionPlanStatusActive, domainbilling.SubscriptionPlanStatusDisabled, domainbilling.SubscriptionPlanStatusArchived:
	default:
		return nil, errs.BadRequest("invalid subscription plan status")
	}
	items, err := s.store.ListPlans(ctx, req)
	if err != nil {
		return nil, errs.Internal("failed to load subscription plans")
	}
	return items, nil
}

func (s *Service) ListPlansPage(ctx context.Context, req domainbilling.SubscriptionPlanListRequest) (domainbilling.SubscriptionPlanPage, error) {
	normalized, err := normalizePlanListRequest(req)
	if err != nil {
		return domainbilling.SubscriptionPlanPage{}, err
	}
	page, err := s.store.ListPlansPage(ctx, normalized)
	if err != nil {
		return domainbilling.SubscriptionPlanPage{}, errs.Internal("failed to load subscription plans")
	}
	return page, nil
}

func normalizePlanListRequest(req domainbilling.SubscriptionPlanListRequest) (domainbilling.SubscriptionPlanListRequest, error) {
	req.Query = strings.TrimSpace(req.Query)
	req.PlanType = strings.ToLower(strings.TrimSpace(req.PlanType))
	req.Status = strings.ToLower(strings.TrimSpace(req.Status))
	req.SortBy = strings.ToLower(strings.TrimSpace(req.SortBy))
	req.SortOrder = strings.ToLower(strings.TrimSpace(req.SortOrder))
	if req.Page <= 0 {
		req.Page = 1
	}
	if req.PageSize <= 0 {
		req.PageSize = 20
	}
	if req.PageSize > 100 {
		req.PageSize = 100
	}
	switch req.Status {
	case "", "all", domainbilling.SubscriptionPlanStatusActive, domainbilling.SubscriptionPlanStatusDisabled, domainbilling.SubscriptionPlanStatusArchived:
	default:
		return req, errs.BadRequest("invalid subscription plan status")
	}
	switch req.PlanType {
	case "", "all", "points_package", "subscription":
	default:
		return req, errs.BadRequest("invalid subscription plan type")
	}
	switch req.SortBy {
	case "", "price_cny", "sort_order", "points":
	default:
		return req, errs.BadRequest("invalid subscription plan sort field")
	}
	switch req.SortOrder {
	case "", "asc", "desc":
	default:
		return req, errs.BadRequest("invalid subscription plan sort order")
	}
	return req, nil
}

func (s *Service) TransitionPlan(ctx context.Context, req domainbilling.TransitionSubscriptionPlanRequest) (domainbilling.SubscriptionPlan, error) {
	normalized, err := normalizePlanTransition(req)
	if err != nil {
		return domainbilling.SubscriptionPlan{}, err
	}
	return s.store.TransitionPlan(ctx, normalized)
}

func (s *Service) TransitionPlanAudited(ctx context.Context, req domainbilling.TransitionSubscriptionPlanRequest, audit domainbilling.PlanLifecycleAudit) (domainbilling.SubscriptionPlan, error) {
	normalized, err := normalizePlanTransition(req)
	if err != nil {
		return domainbilling.SubscriptionPlan{}, err
	}
	return s.store.TransitionPlanAudited(ctx, normalized, audit)
}

func normalizePlanTransition(req domainbilling.TransitionSubscriptionPlanRequest) (domainbilling.TransitionSubscriptionPlanRequest, error) {
	if req.PlanID <= 0 {
		return req, errs.BadRequest("plan_id is required")
	}
	req.Action = strings.ToLower(strings.TrimSpace(req.Action))
	switch req.Action {
	case domainbilling.SubscriptionPlanActionEnable,
		domainbilling.SubscriptionPlanActionDisable,
		domainbilling.SubscriptionPlanActionArchive,
		domainbilling.SubscriptionPlanActionRestore:
	default:
		return req, errs.BadRequest("invalid subscription plan action")
	}
	return req, nil
}

func (s *Service) CreatePlan(ctx context.Context, req domainbilling.CreateSubscriptionPlanRequest) (domainbilling.SubscriptionPlan, error) {
	normalized, err := normalizePlanWrite(req)
	if err != nil {
		return domainbilling.SubscriptionPlan{}, err
	}
	item, err := s.store.CreatePlan(ctx, normalized)
	if err != nil {
		return domainbilling.SubscriptionPlan{}, err
	}
	return item, nil
}

func (s *Service) UpdatePlan(ctx context.Context, req domainbilling.UpdateSubscriptionPlanRequest) (domainbilling.SubscriptionPlan, error) {
	if req.PlanID <= 0 {
		return domainbilling.SubscriptionPlan{}, errs.BadRequest("plan_id is required")
	}
	normalizedCreate, err := normalizePlanWrite(domainbilling.CreateSubscriptionPlanRequest{
		PlanCode:            "existing",
		PlanName:            req.PlanName,
		PlanType:            req.PlanType,
		PurchaseEnabled:     req.PurchaseEnabled,
		Status:              req.Status,
		PriceCNY:            req.PriceCNY,
		Points:              req.Points,
		BonusPoints:         req.BonusPoints,
		CreditExpiryEnabled: req.CreditExpiryEnabled,
		DurationDays:        req.DurationDays,
		Currency:            req.Currency,
		SortOrder:           req.SortOrder,
		Description:         req.Description,
	})
	if err != nil {
		return domainbilling.SubscriptionPlan{}, err
	}
	item, err := s.store.UpdatePlan(ctx, domainbilling.UpdateSubscriptionPlanRequest{
		PlanID:              req.PlanID,
		PlanName:            normalizedCreate.PlanName,
		PlanType:            normalizedCreate.PlanType,
		PurchaseEnabled:     normalizedCreate.PurchaseEnabled,
		Status:              normalizedCreate.Status,
		PriceCNY:            normalizedCreate.PriceCNY,
		Points:              normalizedCreate.Points,
		BonusPoints:         normalizedCreate.BonusPoints,
		CreditExpiryEnabled: normalizedCreate.CreditExpiryEnabled,
		DurationDays:        normalizedCreate.DurationDays,
		Currency:            normalizedCreate.Currency,
		SortOrder:           normalizedCreate.SortOrder,
		Description:         normalizedCreate.Description,
	})
	if err != nil {
		return domainbilling.SubscriptionPlan{}, err
	}
	return item, nil
}

func (s *Service) DeletePlan(ctx context.Context, planID int64) (domainbilling.SubscriptionPlan, error) {
	return s.TransitionPlan(ctx, domainbilling.TransitionSubscriptionPlanRequest{
		PlanID: planID,
		Action: domainbilling.SubscriptionPlanActionArchive,
	})
}

func normalizePlanWrite(req domainbilling.CreateSubscriptionPlanRequest) (domainbilling.CreateSubscriptionPlanRequest, error) {
	req.PlanCode = strings.ToLower(strings.TrimSpace(req.PlanCode))
	if req.PlanCode == "" {
		return req, errs.BadRequest("plan_code is required")
	}
	req.PlanName = strings.TrimSpace(req.PlanName)
	if req.PlanName == "" {
		return req, errs.BadRequest("plan_name is required")
	}
	req.PlanType = strings.ToLower(strings.TrimSpace(req.PlanType))
	if req.PlanType == "" {
		req.PlanType = "points_package"
	}
	if req.PlanType != "points_package" && req.PlanType != "subscription" {
		return req, errs.BadRequest("plan_type must be points_package or subscription")
	}
	req.Status = strings.ToLower(strings.TrimSpace(req.Status))
	if req.Status == "" {
		req.Status = "active"
	}
	if req.Status != "active" && req.Status != "disabled" && req.Status != "archived" {
		return req, errs.BadRequest("status must be active, disabled, or archived")
	}
	price, err := positivePlanDecimal(req.PriceCNY, "price_cny")
	if err != nil {
		return req, err
	}
	points, err := positivePlanDecimal(req.Points, "points")
	if err != nil {
		return req, err
	}
	bonus, err := nonNegativePlanDecimal(req.BonusPoints, "bonus_points")
	if err != nil {
		return req, err
	}
	req.PriceCNY = price
	req.Points = points
	req.BonusPoints = bonus
	expiryPolicyExplicit := req.CreditExpiryEnabled != nil
	if !expiryPolicyExplicit {
		enabled := true
		req.CreditExpiryEnabled = &enabled
	}
	if !*req.CreditExpiryEnabled {
		req.DurationDays = nil
	} else if expiryPolicyExplicit && (req.DurationDays == nil || *req.DurationDays <= 0) {
		return req, errs.BadRequest("duration_days must be positive when credit expiry is enabled")
	} else if req.DurationDays == nil || *req.DurationDays <= 0 {
		days := 30
		req.DurationDays = &days
	}
	req.Currency = "CNY"
	req.Description = strings.TrimSpace(req.Description)
	return req, nil
}

func positivePlanDecimal(raw, field string) (string, error) {
	value, err := decimal.NewFromString(strings.TrimSpace(raw))
	if err != nil || !value.IsPositive() {
		return "", errs.BadRequest(field + " must be positive")
	}
	return value.StringFixed(5), nil
}

func nonNegativePlanDecimal(raw, field string) (string, error) {
	if strings.TrimSpace(raw) == "" {
		raw = "0"
	}
	value, err := decimal.NewFromString(strings.TrimSpace(raw))
	if err != nil || value.IsNegative() {
		return "", errs.BadRequest(field + " must be non-negative")
	}
	return value.StringFixed(5), nil
}

func (s *Service) GetSubscription(ctx context.Context, userID int64) (*domainbilling.UserSubscriptionSummary, error) {
	item, err := s.store.GetActiveSubscription(ctx, userID)
	if err != nil {
		return nil, errs.Internal("failed to load active subscription")
	}
	return item, nil
}

func (s *Service) ListOrders(ctx context.Context, req domainbilling.ListOrdersRequest) (domainbilling.PaymentOrderPage, error) {
	if _, err := s.store.ExpirePendingOrdersForList(ctx, time.Now().UTC(), req); err != nil {
		return domainbilling.PaymentOrderPage{}, errs.Internal("failed to expire payment orders")
	}
	items, err := s.store.ListOrders(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrderPage{}, errs.Internal("failed to load payment orders")
	}
	return items, nil
}

func (s *Service) ListAdminOrders(ctx context.Context, req domainbilling.ListOrdersRequest) (domainbilling.AdminPaymentOrderPage, error) {
	if _, err := s.store.ExpirePendingOrdersForList(ctx, time.Now().UTC(), req); err != nil {
		return domainbilling.AdminPaymentOrderPage{}, errs.Internal("failed to expire payment orders")
	}
	items, err := s.store.ListAdminOrders(ctx, req)
	if err != nil {
		return domainbilling.AdminPaymentOrderPage{}, errs.Internal("failed to load payment orders")
	}
	return items, nil
}

func (s *Service) ListWebhookEvents(ctx context.Context, page, pageSize int) (domainbilling.PaymentWebhookEventPage, error) {
	items, err := s.store.ListWebhookEvents(ctx, page, pageSize)
	if err != nil {
		return domainbilling.PaymentWebhookEventPage{}, errs.Internal("failed to load payment webhook events")
	}
	return items, nil
}

func (s *Service) GetOrder(ctx context.Context, userID, orderID int64) (domainbilling.PaymentOrder, error) {
	item, err := s.store.GetOrder(ctx, userID, orderID)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	if shouldReload, err := s.expireOrderOnRead(ctx, item); err != nil {
		return domainbilling.PaymentOrder{}, err
	} else if shouldReload {
		return s.store.GetOrder(ctx, userID, orderID)
	}
	return item, nil
}

func (s *Service) GetOrderByIdempotencyKey(ctx context.Context, userID int64, idempotencyKey string) (domainbilling.PaymentOrder, error) {
	if strings.TrimSpace(idempotencyKey) == "" {
		return domainbilling.PaymentOrder{}, errs.New(http.StatusNotFound, errs.CodeNotFound, "payment order not found")
	}
	item, err := s.store.GetOrderByIdempotencyKey(ctx, userID, idempotencyKey)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	if shouldReload, err := s.expireOrderOnRead(ctx, item); err != nil {
		return domainbilling.PaymentOrder{}, err
	} else if shouldReload {
		return s.store.GetOrderByIdempotencyKey(ctx, userID, idempotencyKey)
	}
	return item, nil
}

func (s *Service) GetOrderForAdmin(ctx context.Context, orderID int64) (domainbilling.PaymentOrder, error) {
	if orderID <= 0 {
		return domainbilling.PaymentOrder{}, errs.BadRequest("order_id is required")
	}
	item, err := s.store.GetOrderForAdmin(ctx, orderID)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	if shouldReload, err := s.expireOrderOnRead(ctx, item); err != nil {
		return domainbilling.PaymentOrder{}, err
	} else if shouldReload {
		return s.store.GetOrderForAdmin(ctx, orderID)
	}
	return item, nil
}

func (s *Service) expireOrderOnRead(ctx context.Context, order domainbilling.PaymentOrder) (bool, error) {
	now := time.Now().UTC()
	if order.Status != "pending" || order.ExpiresAt.After(now) {
		return false, nil
	}
	if _, err := s.store.ExpirePendingOrder(ctx, now, order.ID); err != nil {
		return false, errs.Internal("failed to expire payment order")
	}
	return true, nil
}

func (s *Service) RecordChargebackSummary(ctx context.Context, req ChargebackSummaryStoreRequest) (domainbilling.PaymentOrder, error) {
	if req.OrderID <= 0 {
		return domainbilling.PaymentOrder{}, errs.BadRequest("order_id is required")
	}
	points, err := decimal.NewFromString(strings.TrimSpace(req.ChargePoints))
	if err != nil || !points.IsPositive() {
		return domainbilling.PaymentOrder{}, errs.BadRequest("charge_points must be positive")
	}
	req.ChargePoints = points.Round(5).StringFixed(5)
	req.Reason = strings.TrimSpace(req.Reason)
	if req.Reason == "" {
		return domainbilling.PaymentOrder{}, errs.BadRequest("reason is required")
	}
	req.IdempotencyKey = strings.TrimSpace(req.IdempotencyKey)
	item, err := s.store.RecordChargebackSummary(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) RetryWebhookEvent(ctx context.Context, eventID int64) (domainbilling.PaymentWebhookEvent, error) {
	if eventID <= 0 {
		return domainbilling.PaymentWebhookEvent{}, errs.BadRequest("event_id is required")
	}
	item, err := s.store.RetryWebhookEvent(ctx, eventID)
	if err != nil {
		return domainbilling.PaymentWebhookEvent{}, err
	}
	return item, nil
}

func (s *Service) ProcessRefundFinalizeFailures(ctx context.Context, limit int) (int, error) {
	if limit <= 0 {
		limit = 5
	}
	return s.store.ProcessRefundFinalizeFailures(ctx, limit)
}

func (s *Service) RecordRefundFinalizeFailure(ctx context.Context, req RefundFinalizeFailureRequest) (domainbilling.PaymentWebhookEvent, error) {
	if req.UserID <= 0 || req.OrderID <= 0 {
		return domainbilling.PaymentWebhookEvent{}, errs.BadRequest("user_id and order_id are required")
	}
	if strings.TrimSpace(req.RefundTradeNo) == "" {
		return domainbilling.PaymentWebhookEvent{}, errs.BadRequest("refund_trade_no is required")
	}
	item, err := s.store.RecordRefundFinalizeFailure(ctx, req)
	if err != nil {
		return domainbilling.PaymentWebhookEvent{}, err
	}
	return item, nil
}

func (s *Service) CreateOrder(ctx context.Context, req domainbilling.CreateOrderRequest) (domainbilling.PaymentOrder, error) {
	if req.ExpiresAt.IsZero() {
		req.ExpiresAt = time.Now().UTC().Add(15 * time.Minute)
	}
	item, err := s.store.CreateOrder(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) CreateCustomAmountOrder(ctx context.Context, req domainbilling.CreateCustomAmountOrderRequest) (domainbilling.PaymentOrder, error) {
	if req.ExpiresAt.IsZero() {
		req.ExpiresAt = time.Now().UTC().Add(15 * time.Minute)
	}
	item, err := s.store.CreateCustomAmountOrder(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) ExpirePendingOrders(ctx context.Context, now time.Time, limit int) (int, error) {
	if limit <= 0 {
		return 0, nil
	}
	return s.store.ExpirePendingOrders(ctx, now.UTC(), limit)
}

func (s *Service) CancelOrder(ctx context.Context, userID, orderID int64) (domainbilling.PaymentOrder, error) {
	item, err := s.store.CancelOrder(ctx, userID, orderID)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) InitializePaymentOrder(ctx context.Context, req domainbilling.InitializePaymentOrderRequest) (domainbilling.PaymentOrder, error) {
	return s.store.InitializePaymentOrder(ctx, req)
}

func (s *Service) FailPaymentOrderInitialization(ctx context.Context, req domainbilling.FailPaymentOrderInitializationRequest) (domainbilling.PaymentOrder, error) {
	return s.store.FailPaymentOrderInitialization(ctx, req)
}

func (s *Service) MarkOrderPaid(ctx context.Context, req domainbilling.MarkOrderPaidRequest) (domainbilling.PaymentOrder, error) {
	item, err := s.store.MarkOrderPaid(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) CompleteRechargeOrder(ctx context.Context, req domainbilling.CompleteRechargeOrderRequest) (domainbilling.PaymentOrder, error) {
	item, err := s.store.CompleteRechargeOrder(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) RefundPaymentOrder(ctx context.Context, req domainbilling.RefundPaymentOrderRequest) (domainbilling.PaymentOrder, error) {
	item, err := s.store.RefundPaymentOrder(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) CheckRefundPaymentOrder(ctx context.Context, req domainbilling.RefundPaymentOrderRequest) (domainbilling.PaymentOrder, error) {
	item, err := s.store.CheckRefundPaymentOrder(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) FreezeRefundPaymentOrder(ctx context.Context, req domainbilling.RefundPaymentOrderRequest) (domainbilling.PaymentOrder, error) {
	item, err := s.store.FreezeRefundPaymentOrder(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) ReleaseRefundPaymentOrder(ctx context.Context, req domainbilling.RefundPaymentOrderRequest) (domainbilling.PaymentOrder, error) {
	item, err := s.store.ReleaseRefundPaymentOrder(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) RecordProviderRefundStatus(ctx context.Context, req ProviderRefundStatusRequest) (domainbilling.PaymentOrder, error) {
	item, err := s.store.RecordProviderRefundStatus(ctx, req)
	if err != nil {
		return domainbilling.PaymentOrder{}, err
	}
	return item, nil
}

func (s *Service) ReserveTask(ctx context.Context, req domainbilling.ReserveRequest) (domainbilling.BalanceSummary, error) {
	state, err := s.store.ReserveTask(ctx, ReserveStoreRequest(req))
	if err != nil {
		return domainbilling.BalanceSummary{}, err
	}
	return s.balanceSummaryFromState(ctx, state, "")
}

func (s *Service) FinalizeTask(ctx context.Context, req domainbilling.FinalizeRequest) (domainbilling.BalanceSummary, error) {
	state, err := s.store.FinalizeTask(ctx, FinalizeStoreRequest(req))
	if err != nil {
		return domainbilling.BalanceSummary{}, err
	}
	return s.balanceSummaryFromState(ctx, state, "")
}

func (s *Service) AdminAdjust(ctx context.Context, req domainbilling.AdjustRequest) (domainbilling.BalanceSummary, error) {
	state, err := s.store.Adjust(ctx, AdjustStoreRequest(req))
	if err != nil {
		return domainbilling.BalanceSummary{}, err
	}
	return s.balanceSummaryFromState(ctx, state, "")
}

func (s *Service) EnsureSignupTrialGrant(ctx context.Context, req SignupTrialGrantRequest) (SignupTrialGrantResult, error) {
	if req.UserID <= 0 {
		return SignupTrialGrantResult{}, errs.BadRequest("user id is required")
	}
	trial := s.cfg.SignupTrial
	if req.SignupTrial != nil {
		trial = normalizeSignupTrialConfig(*req.SignupTrial)
	}
	if !trial.Enabled {
		balance, err := s.GetBalance(ctx, req.UserID, "")
		if err != nil {
			return SignupTrialGrantResult{}, err
		}
		return SignupTrialGrantResult{Balance: balance}, nil
	}
	points, err := decimal.NewFromString(strings.TrimSpace(trial.Points))
	if err != nil {
		return SignupTrialGrantResult{}, errs.Internal("invalid signup trial points config")
	}
	if !points.IsPositive() {
		balance, err := s.GetBalance(ctx, req.UserID, "")
		if err != nil {
			return SignupTrialGrantResult{}, err
		}
		return SignupTrialGrantResult{Balance: balance}, nil
	}
	idempotencyKey := strings.TrimSpace(req.IdempotencyKey)
	if idempotencyKey == "" || trial.GrantOncePerUser {
		idempotencyKey = signupTrialLedgerKey(req.UserID)
	}
	result, err := s.store.EnsureSignupTrialGrant(ctx, SignupTrialGrantStoreRequest{
		UserID:             req.UserID,
		Points:             points.Round(int32(s.cfg.PointsScale)).StringFixed(int32(s.cfg.PointsScale)),
		ValidDays:          trial.ValidDays,
		ExpiryReminderDays: trial.ExpiryReminderDays,
		IdempotencyKey:     idempotencyKey,
	})
	if err != nil {
		return SignupTrialGrantResult{}, err
	}
	balance, err := s.balanceSummaryFromState(ctx, result.Balance, "")
	if err != nil {
		return SignupTrialGrantResult{}, err
	}
	signupGrant := SignupTrialGrantResult{Granted: result.Granted, Balance: balance}
	if result.Granted {
		signupGrant.GrantType = "trial"
		signupGrant.Points = points.Round(int32(s.cfg.PointsScale)).StringFixed(int32(s.cfg.PointsScale))
		if balance.NextExpiringGrant != nil && balance.NextExpiringGrant.GrantType == "trial" {
			signupGrant.GrantID = balance.NextExpiringGrant.GrantID
			signupGrant.ExpiresAt = balance.NextExpiringGrant.ExpiresAt
		} else {
			for _, bucket := range balance.Buckets {
				if bucket.Bucket == "trial" {
					signupGrant.ExpiresAt = bucket.ExpiresAt
					break
				}
			}
		}
	}
	return signupGrant, nil
}

func (s *Service) RedeemCode(ctx context.Context, req RedeemCodeRequest) (domainbilling.BalanceSummary, error) {
	state, err := s.store.RedeemCode(ctx, req)
	if err != nil {
		return domainbilling.BalanceSummary{}, err
	}
	return s.balanceSummaryFromState(ctx, state, "")
}

func (s *Service) APIKeyUsage(ctx context.Context, apiKeyID int64, since *time.Time) (string, error) {
	return s.store.APIKeyUsage(ctx, apiKeyID, since)
}

func (s *Service) balanceSummaryFromState(ctx context.Context, state BalanceState, userGroupMultiplier string) (domainbilling.BalanceSummary, error) {
	cfg := s.currentBillingConfig(ctx)
	groupMultiplier, err := scaledDecimalString(userGroupMultiplier, "1", cfg.PointsScale)
	if err != nil {
		return domainbilling.BalanceSummary{}, errs.Internal("invalid user group multiplier")
	}
	cnyPerPoint, err := scaledDecimalString(cfg.CNYPerPoint, "0", cfg.PointsScale)
	if err != nil {
		return domainbilling.BalanceSummary{}, errs.Internal("invalid cny per point config")
	}
	return domainbilling.BalanceSummary{
		AvailablePoints:     state.AvailablePoints,
		FrozenPoints:        state.FrozenPoints,
		TrialPoints:         state.TrialPoints,
		SubscriptionPoints:  state.SubscriptionPoints,
		GiftPoints:          state.GiftPoints,
		RechargePoints:      state.RechargePoints,
		Buckets:             state.Buckets,
		UserGroupMultiplier: groupMultiplier,
		CNYPerPoint:         cnyPerPoint,
		ActiveSubscription:  state.ActiveSubscription,
		NextExpiringGrant:   state.NextExpiringGrant,
	}, nil
}

func scaledDecimalString(value, fallback string, scale int) (string, error) {
	trimmed := value
	if trimmed == "" {
		trimmed = fallback
	}
	parsed, err := decimal.NewFromString(trimmed)
	if err != nil {
		return "", err
	}
	return parsed.StringFixed(int32(scale)), nil
}
