package modeladmin

import (
	"context"
	"errors"
	"github.com/fatballfish/pic-gallery/internal/domain/imagepricing"
	"github.com/fatballfish/pic-gallery/internal/domain/nativeimage"
	"strings"

	domainmodeladmin "github.com/fatballfish/pic-gallery/internal/domain/modeladmin"
	"github.com/fatballfish/pic-gallery/internal/domain/modelhub"
	"github.com/fatballfish/pic-gallery/internal/provider"
	"github.com/fatballfish/pic-gallery/internal/repository/repoerr"
	"github.com/fatballfish/pic-gallery/pkg/errs"
)

type Service struct {
	store Store
}

func NewServiceWithStore(store Store) *Service {
	if store == nil {
		store = NewMemoryStore()
	}
	return &Service{store: store}
}

func (s *Service) ListModelAccounts(ctx context.Context, req domainmodeladmin.ModelAccountListRequest) (domainmodeladmin.ModelAccountListPage, error) {
	req.Page, req.PageSize = normalizePage(req.Page, req.PageSize)
	req.AdapterType = normalizeCode(req.AdapterType)
	req.AuthType = normalizeCode(req.AuthType)
	req.Status = normalizeCode(req.Status)
	return s.store.ListModelAccounts(ctx, req)
}

func (s *Service) GetModelAccount(ctx context.Context, accountID int64) (domainmodeladmin.ModelAccount, error) {
	if accountID <= 0 {
		return domainmodeladmin.ModelAccount{}, errs.BadRequest("invalid account_id")
	}
	item, err := s.store.GetModelAccount(ctx, accountID)
	return item, normalizeStoreError(err, "model account not found")
}

func (s *Service) CreateModelAccount(ctx context.Context, req domainmodeladmin.ModelAccountWriteRequest) (domainmodeladmin.ModelAccount, error) {
	normalized, err := normalizeModelAccountWrite(req, true)
	if err != nil {
		return domainmodeladmin.ModelAccount{}, err
	}
	item, err := s.store.CreateModelAccount(ctx, normalized)
	return item, normalizeStoreError(err, "model account already exists")
}

func (s *Service) UpdateModelAccount(ctx context.Context, accountID int64, req domainmodeladmin.ModelAccountWriteRequest) (domainmodeladmin.ModelAccount, error) {
	if accountID <= 0 {
		return domainmodeladmin.ModelAccount{}, errs.BadRequest("invalid account_id")
	}
	normalized, err := normalizeModelAccountWrite(req, false)
	if err != nil {
		return domainmodeladmin.ModelAccount{}, err
	}
	item, err := s.store.UpdateModelAccount(ctx, accountID, normalized)
	return item, normalizeStoreError(err, "model account not found")
}

func (s *Service) DeleteModelAccount(ctx context.Context, accountID int64) error {
	if accountID <= 0 {
		return errs.BadRequest("invalid account_id")
	}
	return normalizeStoreError(s.store.DeleteModelAccount(ctx, accountID), "model account not found")
}

func (s *Service) DeleteModelAccountAudited(ctx context.Context, accountID int64, audit domainmodeladmin.LifecycleAudit) error {
	if accountID <= 0 {
		return errs.BadRequest("invalid account_id")
	}
	return normalizeStoreError(s.store.DeleteModelAccountAudited(ctx, accountID, audit), "model account not found")
}

func (s *Service) ListModelAccountModels(ctx context.Context, req domainmodeladmin.ModelAccountModelListRequest) (domainmodeladmin.ModelAccountModelListPage, error) {
	req.Page, req.PageSize = normalizePage(req.Page, req.PageSize)
	req.ModelCode = strings.TrimSpace(req.ModelCode)
	return s.store.ListModelAccountModels(ctx, req)
}

func (s *Service) GetModelAccountModel(ctx context.Context, accountModelID int64) (domainmodeladmin.ModelAccountModel, error) {
	if accountModelID <= 0 {
		return domainmodeladmin.ModelAccountModel{}, errs.BadRequest("invalid account_model_id")
	}
	item, err := s.store.GetModelAccountModel(ctx, accountModelID)
	return item, normalizeStoreError(err, "model account model not found")
}

func (s *Service) CreateModelAccountModel(ctx context.Context, req domainmodeladmin.ModelAccountModelWriteRequest) (domainmodeladmin.ModelAccountModel, error) {
	normalized, err := s.normalizeModelAccountModelWriteForAccount(ctx, req)
	if err != nil {
		return domainmodeladmin.ModelAccountModel{}, err
	}
	if err := s.validateModelNativeDefaults(ctx, normalized.AccountID, normalized.ModelCode, normalized.Extra); err != nil {
		return domainmodeladmin.ModelAccountModel{}, err
	}
	item, err := s.store.CreateModelAccountModel(ctx, normalized)
	return item, normalizeStoreError(err, "model account model already exists")
}

func (s *Service) UpdateModelAccountModel(ctx context.Context, accountModelID int64, req domainmodeladmin.ModelAccountModelWriteRequest) (domainmodeladmin.ModelAccountModel, error) {
	if accountModelID <= 0 {
		return domainmodeladmin.ModelAccountModel{}, errs.BadRequest("invalid account_model_id")
	}
	normalized, err := s.normalizeModelAccountModelWriteForAccount(ctx, req)
	if err != nil {
		return domainmodeladmin.ModelAccountModel{}, err
	}
	if err := s.validateModelNativeDefaults(ctx, normalized.AccountID, normalized.ModelCode, normalized.Extra); err != nil {
		return domainmodeladmin.ModelAccountModel{}, err
	}
	item, err := s.store.UpdateModelAccountModel(ctx, accountModelID, normalized)
	return item, normalizeStoreError(err, "model account model not found")
}

func (s *Service) DeleteModelAccountModel(ctx context.Context, accountID, accountModelID int64) error {
	if accountID <= 0 || accountModelID <= 0 {
		return errs.BadRequest("invalid account_id or account_model_id")
	}
	return normalizeStoreError(s.store.DeleteModelAccountModel(ctx, accountID, accountModelID), "model account model not found")
}

func (s *Service) DeleteModelAccountModelAudited(ctx context.Context, accountID, accountModelID int64, audit domainmodeladmin.LifecycleAudit) error {
	if accountID <= 0 || accountModelID <= 0 {
		return errs.BadRequest("invalid account_id or account_model_id")
	}
	return normalizeStoreError(s.store.DeleteModelAccountModelAudited(ctx, accountID, accountModelID, audit), "model account model not found")
}

func (s *Service) ListProviders(ctx context.Context, req domainmodeladmin.ProviderListRequest) (domainmodeladmin.ProviderListPage, error) {
	req.Page, req.PageSize = normalizePage(req.Page, req.PageSize)
	req.ProviderType = strings.ToLower(strings.TrimSpace(req.ProviderType))
	return s.store.ListProviders(ctx, req)
}

func (s *Service) GetProvider(ctx context.Context, providerCode string) (domainmodeladmin.Provider, error) {
	providerCode = normalizeCode(providerCode)
	if providerCode == "" {
		return domainmodeladmin.Provider{}, errs.BadRequest("provider_code is required")
	}
	item, err := s.store.GetProvider(ctx, providerCode)
	return item, normalizeStoreError(err, "model provider not found")
}

func (s *Service) CreateProvider(ctx context.Context, req domainmodeladmin.ProviderWriteRequest) (domainmodeladmin.Provider, error) {
	normalized, err := normalizeProviderWrite(req, true)
	if err != nil {
		return domainmodeladmin.Provider{}, err
	}
	item, err := s.store.CreateProvider(ctx, normalized)
	return item, normalizeStoreError(err, "model provider already exists")
}

func (s *Service) UpdateProvider(ctx context.Context, providerCode string, req domainmodeladmin.ProviderWriteRequest) (domainmodeladmin.Provider, error) {
	providerCode = normalizeCode(providerCode)
	if providerCode == "" {
		return domainmodeladmin.Provider{}, errs.BadRequest("provider_code is required")
	}
	if strings.TrimSpace(req.ProviderCode) == "" {
		req.ProviderCode = providerCode
	}
	normalized, err := normalizeProviderWrite(req, false)
	if err != nil {
		return domainmodeladmin.Provider{}, err
	}
	item, err := s.store.UpdateProvider(ctx, providerCode, normalized)
	return item, normalizeStoreError(err, "model provider not found")
}

func (s *Service) DeleteProvider(ctx context.Context, providerCode string) error {
	providerCode = normalizeCode(providerCode)
	if providerCode == "" {
		return errs.BadRequest("provider_code is required")
	}
	return normalizeStoreError(s.store.DeleteProvider(ctx, providerCode), "model provider not found")
}

func (s *Service) ListProviderModels(ctx context.Context, req domainmodeladmin.ProviderModelListRequest) (domainmodeladmin.ProviderModelListPage, error) {
	req.Page, req.PageSize = normalizePage(req.Page, req.PageSize)
	req.ProviderCode = normalizeCode(req.ProviderCode)
	req.ModelCode = normalizeCode(req.ModelCode)
	return s.store.ListProviderModels(ctx, req)
}

func (s *Service) GetProviderModel(ctx context.Context, providerModelID int64) (domainmodeladmin.ProviderModel, error) {
	if providerModelID <= 0 {
		return domainmodeladmin.ProviderModel{}, errs.BadRequest("invalid provider_model_id")
	}
	item, err := s.store.GetProviderModel(ctx, providerModelID)
	return item, normalizeStoreError(err, "provider model not found")
}

func (s *Service) CreateProviderModel(ctx context.Context, req domainmodeladmin.ProviderModelWriteRequest) (domainmodeladmin.ProviderModel, error) {
	normalized, err := normalizeProviderModelWrite(req)
	if err != nil {
		return domainmodeladmin.ProviderModel{}, err
	}
	item, err := s.store.CreateProviderModel(ctx, normalized)
	return item, normalizeStoreError(err, "provider model already exists")
}

func (s *Service) UpdateProviderModel(ctx context.Context, providerModelID int64, req domainmodeladmin.ProviderModelWriteRequest) (domainmodeladmin.ProviderModel, error) {
	if providerModelID <= 0 {
		return domainmodeladmin.ProviderModel{}, errs.BadRequest("invalid provider_model_id")
	}
	normalized, err := normalizeProviderModelWrite(req)
	if err != nil {
		return domainmodeladmin.ProviderModel{}, err
	}
	item, err := s.store.UpdateProviderModel(ctx, providerModelID, normalized)
	return item, normalizeStoreError(err, "provider model not found")
}

func (s *Service) DeleteProviderModel(ctx context.Context, providerModelID int64) error {
	if providerModelID <= 0 {
		return errs.BadRequest("invalid provider_model_id")
	}
	return normalizeStoreError(s.store.DeleteProviderModel(ctx, providerModelID), "provider model not found")
}

func (s *Service) ListRoutes(ctx context.Context, req domainmodeladmin.RouteListRequest) (domainmodeladmin.RouteListPage, error) {
	req.Page, req.PageSize = normalizePage(req.Page, req.PageSize)
	req.GroupCode = normalizeCode(req.GroupCode)
	req.TaskType = normalizeCode(req.TaskType)
	req.ProviderCode = normalizeCode(req.ProviderCode)
	return s.store.ListRoutes(ctx, req)
}

func (s *Service) GetRoute(ctx context.Context, routeID int64) (domainmodeladmin.Route, error) {
	if routeID <= 0 {
		return domainmodeladmin.Route{}, errs.BadRequest("invalid route_id")
	}
	item, err := s.store.GetRoute(ctx, routeID)
	return item, normalizeStoreError(err, "model route not found")
}

func (s *Service) CreateRoute(ctx context.Context, req domainmodeladmin.RouteWriteRequest) (domainmodeladmin.Route, error) {
	normalized, err := normalizeRouteWrite(req)
	if err != nil {
		return domainmodeladmin.Route{}, err
	}
	item, err := s.store.CreateRoute(ctx, normalized)
	return item, normalizeStoreError(err, "model provider not found")
}

func (s *Service) UpdateRoute(ctx context.Context, routeID int64, req domainmodeladmin.RouteWriteRequest) (domainmodeladmin.Route, error) {
	if routeID <= 0 {
		return domainmodeladmin.Route{}, errs.BadRequest("invalid route_id")
	}
	normalized, err := normalizeRouteWrite(req)
	if err != nil {
		return domainmodeladmin.Route{}, err
	}
	item, err := s.store.UpdateRoute(ctx, routeID, normalized)
	return item, normalizeStoreError(err, "model route not found")
}

func (s *Service) DeleteRoute(ctx context.Context, routeID int64) error {
	if routeID <= 0 {
		return errs.BadRequest("invalid route_id")
	}
	return normalizeStoreError(s.store.DeleteRoute(ctx, routeID), "model route not found")
}

func (s *Service) ListRouteModels(ctx context.Context, req domainmodeladmin.RouteModelListRequest) (domainmodeladmin.RouteModelListPage, error) {
	req.Page, req.PageSize = normalizePage(req.Page, req.PageSize)
	req.Visibility = normalizeCode(req.Visibility)
	return s.store.ListRouteModels(ctx, req)
}

func (s *Service) CreateRouteModel(ctx context.Context, req domainmodeladmin.RouteModelWriteRequest) (domainmodeladmin.RouteModel, error) {
	normalized, err := normalizeRouteModelWrite(req, true)
	if err != nil {
		return domainmodeladmin.RouteModel{}, err
	}
	item, err := s.store.CreateRouteModel(ctx, normalized)
	return item, normalizeStoreError(err, "route model already exists")
}

func (s *Service) UpdateRouteModel(ctx context.Context, routeModelID int64, req domainmodeladmin.RouteModelWriteRequest) (domainmodeladmin.RouteModel, error) {
	if routeModelID <= 0 {
		return domainmodeladmin.RouteModel{}, errs.BadRequest("invalid route_model_id")
	}
	normalized, err := normalizeRouteModelWrite(req, false)
	if err != nil {
		return domainmodeladmin.RouteModel{}, err
	}
	pricing := normalized.ImagePricing
	if !normalized.ImagePricingPresent && pricing == nil {
		current, err := s.store.GetRouteModel(ctx, routeModelID)
		if err != nil {
			return domainmodeladmin.RouteModel{}, normalizeStoreError(err, "route model not found")
		}
		pricing = current.ImagePricing
	}
	if pricing != nil && normalized.MediaType != "image" {
		return domainmodeladmin.RouteModel{}, errs.BadRequest("image_pricing requires image route")
	}
	if err := s.validateRoutePricing(ctx, routeModelID, pricing, nil); err != nil {
		return domainmodeladmin.RouteModel{}, err
	}
	item, err := s.store.UpdateRouteModel(ctx, routeModelID, normalized)
	return item, normalizeStoreError(err, "route model not found")
}

func (s *Service) DeleteRouteModel(ctx context.Context, routeModelID int64) error {
	if routeModelID <= 0 {
		return errs.BadRequest("invalid route_model_id")
	}
	return normalizeStoreError(s.store.DeleteRouteModel(ctx, routeModelID), "route model not found")
}

func (s *Service) DeleteRouteModelAudited(ctx context.Context, routeModelID int64, audit domainmodeladmin.LifecycleAudit) error {
	if routeModelID <= 0 {
		return errs.BadRequest("invalid route_model_id")
	}
	return normalizeStoreError(s.store.DeleteRouteModelAudited(ctx, routeModelID, audit), "route model not found")
}

func (s *Service) ListRouteModelCandidates(ctx context.Context, routeModelID int64) ([]domainmodeladmin.RouteModelCandidate, error) {
	return s.store.ListRouteModelCandidates(ctx, routeModelID)
}

func (s *Service) GetRouteModelCandidate(ctx context.Context, candidateID int64) (domainmodeladmin.RouteModelCandidate, error) {
	if candidateID <= 0 {
		return domainmodeladmin.RouteModelCandidate{}, errs.BadRequest("invalid candidate_id")
	}
	item, err := s.store.GetRouteModelCandidate(ctx, candidateID)
	return item, normalizeStoreError(err, "route model candidate not found")
}

func (s *Service) CreateRouteModelCandidate(ctx context.Context, req domainmodeladmin.RouteModelCandidateWriteRequest) (domainmodeladmin.RouteModelCandidate, error) {
	normalized, err := normalizeRouteModelCandidateWrite(req)
	if err != nil {
		return domainmodeladmin.RouteModelCandidate{}, err
	}
	route, routeErr := s.store.GetRouteModel(ctx, normalized.RouteModelID)
	if routeErr != nil {
		return domainmodeladmin.RouteModelCandidate{}, normalizeStoreError(routeErr, "route model not found")
	}
	if err := s.validateRoutePricing(ctx, normalized.RouteModelID, route.ImagePricing, &modelhub.RouteCandidateConfig{ID: 0, RouteModelID: normalized.RouteModelID, AccountModelID: normalized.AccountModelID, Enabled: normalized.Enabled}); err != nil {
		return domainmodeladmin.RouteModelCandidate{}, err
	}
	item, err := s.store.CreateRouteModelCandidate(ctx, normalized)
	return item, normalizeStoreError(err, "route model candidate already exists")
}

func (s *Service) UpdateRouteModelCandidate(ctx context.Context, candidateID int64, req domainmodeladmin.RouteModelCandidateWriteRequest) (domainmodeladmin.RouteModelCandidate, error) {
	if candidateID <= 0 {
		return domainmodeladmin.RouteModelCandidate{}, errs.BadRequest("invalid candidate_id")
	}
	normalized, err := normalizeRouteModelCandidateWrite(req)
	if err != nil {
		return domainmodeladmin.RouteModelCandidate{}, err
	}
	route, routeErr := s.store.GetRouteModel(ctx, normalized.RouteModelID)
	if routeErr != nil {
		return domainmodeladmin.RouteModelCandidate{}, normalizeStoreError(routeErr, "route model not found")
	}
	if err := s.validateRoutePricing(ctx, normalized.RouteModelID, route.ImagePricing, &modelhub.RouteCandidateConfig{ID: candidateID, RouteModelID: normalized.RouteModelID, AccountModelID: normalized.AccountModelID, Enabled: normalized.Enabled}); err != nil {
		return domainmodeladmin.RouteModelCandidate{}, err
	}
	item, err := s.store.UpdateRouteModelCandidate(ctx, candidateID, normalized)
	return item, normalizeStoreError(err, "route model candidate not found")
}

func (s *Service) DeleteRouteModelCandidate(ctx context.Context, routeModelID, candidateID int64) error {
	if routeModelID <= 0 || candidateID <= 0 {
		return errs.BadRequest("invalid route_model_id or candidate_id")
	}
	return normalizeStoreError(s.store.DeleteRouteModelCandidate(ctx, routeModelID, candidateID), "route model candidate not found")
}

func (s *Service) DeleteRouteModelCandidateAudited(ctx context.Context, routeModelID, candidateID int64, audit domainmodeladmin.LifecycleAudit) error {
	if routeModelID <= 0 || candidateID <= 0 {
		return errs.BadRequest("invalid route_model_id or candidate_id")
	}
	return normalizeStoreError(s.store.DeleteRouteModelCandidateAudited(ctx, routeModelID, candidateID, audit), "route model candidate not found")
}

func (s *Service) ListRouteModelPrices(ctx context.Context, req domainmodeladmin.RouteModelPriceListRequest) (domainmodeladmin.RouteModelPriceListPage, error) {
	req.Page, req.PageSize = normalizePage(req.Page, req.PageSize)
	req.TaskType = normalizeCode(req.TaskType)
	req.BaseResolution = normalizeCode(req.BaseResolution)
	return s.store.ListRouteModelPrices(ctx, req)
}

func (s *Service) GetRouteModelPrice(ctx context.Context, priceID int64) (domainmodeladmin.RouteModelPrice, error) {
	if priceID <= 0 {
		return domainmodeladmin.RouteModelPrice{}, errs.BadRequest("invalid price_id")
	}
	item, err := s.store.GetRouteModelPrice(ctx, priceID)
	return item, normalizeStoreError(err, "route model price not found")
}

func (s *Service) CreateRouteModelPrice(ctx context.Context, req domainmodeladmin.RouteModelPriceWriteRequest) (domainmodeladmin.RouteModelPrice, error) {
	normalized, err := normalizeRouteModelPriceWrite(req)
	if err != nil {
		return domainmodeladmin.RouteModelPrice{}, err
	}
	item, err := s.store.CreateRouteModelPrice(ctx, normalized)
	return item, normalizeStoreError(err, "route model price already exists")
}

func (s *Service) UpdateRouteModelPrice(ctx context.Context, priceID int64, req domainmodeladmin.RouteModelPriceWriteRequest) (domainmodeladmin.RouteModelPrice, error) {
	if priceID <= 0 {
		return domainmodeladmin.RouteModelPrice{}, errs.BadRequest("invalid price_id")
	}
	normalized, err := normalizeRouteModelPriceWrite(req)
	if err != nil {
		return domainmodeladmin.RouteModelPrice{}, err
	}
	item, err := s.store.UpdateRouteModelPrice(ctx, priceID, normalized)
	return item, normalizeStoreError(err, "route model price not found")
}

func (s *Service) DeleteRouteModelPrice(ctx context.Context, priceID int64) error {
	if priceID <= 0 {
		return errs.BadRequest("invalid price_id")
	}
	return normalizeStoreError(s.store.DeleteRouteModelPrice(ctx, priceID), "route model price not found")
}

func (s *Service) DeleteRouteModelPriceAudited(ctx context.Context, priceID int64, audit domainmodeladmin.LifecycleAudit) error {
	if priceID <= 0 {
		return errs.BadRequest("invalid price_id")
	}
	return normalizeStoreError(s.store.DeleteRouteModelPriceAudited(ctx, priceID, audit), "route model price not found")
}

func (s *Service) ModelRoutingConfig(ctx context.Context) (modelhub.ModelRoutingSnapshot, error) {
	return s.store.ModelRoutingConfig(ctx)
}

func normalizeProviderWrite(req domainmodeladmin.ProviderWriteRequest, create bool) (domainmodeladmin.ProviderWriteRequest, error) {
	req.ProviderCode = normalizeCode(req.ProviderCode)
	req.ProviderType = normalizeCode(req.ProviderType)
	req.HealthStatus = normalizeCode(req.HealthStatus)
	req.AuthConfigEncrypted = strings.TrimSpace(req.AuthConfigEncrypted)
	if req.ProviderCode == "" {
		return domainmodeladmin.ProviderWriteRequest{}, errs.BadRequest("provider_code is required")
	}
	if req.ProviderType == "" {
		return domainmodeladmin.ProviderWriteRequest{}, errs.BadRequest("provider_type is required")
	}
	if req.HealthStatus == "" {
		req.HealthStatus = "unknown"
	}
	if create && !req.Enabled {
		req.Enabled = false
	}
	return req, nil
}

func normalizeModelAccountWrite(req domainmodeladmin.ModelAccountWriteRequest, create bool) (domainmodeladmin.ModelAccountWriteRequest, error) {
	req.Name = strings.TrimSpace(req.Name)
	req.AdapterType = normalizeCode(req.AdapterType)
	req.AuthType = normalizeCode(req.AuthType)
	req.BaseURL = strings.TrimSpace(req.BaseURL)
	req.Status = normalizeCode(req.Status)
	if req.Name == "" || req.AdapterType == "" || req.AuthType == "" || req.BaseURL == "" {
		return domainmodeladmin.ModelAccountWriteRequest{}, errs.BadRequest("name, adapter_type, auth_type and base_url are required")
	}
	if req.AdapterType != domainmodeladmin.AdapterTypeOpenAICompatible && req.AdapterType != domainmodeladmin.AdapterTypeOpenRouter && req.AdapterType != domainmodeladmin.AdapterTypeSeedance && req.AdapterType != domainmodeladmin.AdapterTypeMiniMax && req.AdapterType != domainmodeladmin.AdapterTypeGasic && req.AdapterType != domainmodeladmin.AdapterTypeQwenImage && req.AdapterType != domainmodeladmin.AdapterTypeSeedreamImage && req.AdapterType != domainmodeladmin.AdapterTypeGeminiBanana && req.AdapterType != domainmodeladmin.AdapterTypeBailian {
		return domainmodeladmin.ModelAccountWriteRequest{}, errs.BadRequest("unsupported adapter_type")
	}
	if req.AuthType != domainmodeladmin.AuthTypeAPIKey {
		return domainmodeladmin.ModelAccountWriteRequest{}, errs.BadRequest("unsupported auth_type")
	}
	if req.Status == "" {
		req.Status = domainmodeladmin.ModelAccountStatusDisabled
	}
	if req.Status != domainmodeladmin.ModelAccountStatusEnabled && req.Status != domainmodeladmin.ModelAccountStatusDisabled && req.Status != domainmodeladmin.ModelAccountStatusError {
		return domainmodeladmin.ModelAccountWriteRequest{}, errs.BadRequest("invalid status")
	}
	if req.Status == domainmodeladmin.ModelAccountStatusEnabled && (req.Credentials == nil || strings.TrimSpace(req.Credentials["api_key"]) == "") && create {
		return domainmodeladmin.ModelAccountWriteRequest{}, errs.BadRequest("api_key credentials are required to enable account")
	}
	if req.Weight <= 0 {
		req.Weight = 100
	}
	if req.ConcurrencyLimit <= 0 {
		req.ConcurrencyLimit = 1
	}
	if req.TimeoutMS <= 0 {
		req.TimeoutMS = 120000
	}
	if req.Extra == nil {
		req.Extra = map[string]any{}
	}
	if err := validateNativeDefaults(req.Extra, req.AdapterType, ""); err != nil {
		return req, err
	}
	return req, nil
}

func (s *Service) normalizeModelAccountModelWriteForAccount(ctx context.Context, req domainmodeladmin.ModelAccountModelWriteRequest) (domainmodeladmin.ModelAccountModelWriteRequest, error) {
	if req.AccountID <= 0 || strings.TrimSpace(req.ModelCode) == "" {
		return domainmodeladmin.ModelAccountModelWriteRequest{}, errs.BadRequest("account_id and model_code are required")
	}
	var nativeProfile *nativeimage.CapabilityProfile
	if s != nil && s.store != nil {
		if account, err := s.store.GetModelAccount(ctx, req.AccountID); err == nil {
			candidate := modelhub.ProviderCandidate{
				AdapterType:  account.AdapterType,
				ModelCode:    strings.TrimSpace(req.ModelCode),
				AccountExtra: account.Extra,
				ModelExtra:   req.Extra,
			}
			if modelhub.IsNativeImageCandidate(candidate) {
				cfg, cfgErr := modelhub.NativeConfig(candidate)
				if cfgErr != nil {
					return domainmodeladmin.ModelAccountModelWriteRequest{}, errs.BadRequest(cfgErr.Error())
				}
				nativeProfile = cfg.Profile
			}
		}
	}
	return normalizeModelAccountModelWriteWithProfile(req, nativeProfile)
}

func normalizeModelAccountModelWrite(req domainmodeladmin.ModelAccountModelWriteRequest) (domainmodeladmin.ModelAccountModelWriteRequest, error) {
	return normalizeModelAccountModelWriteWithProfile(req, nil)
}

func normalizeModelAccountModelWriteWithProfile(req domainmodeladmin.ModelAccountModelWriteRequest, nativeProfile *nativeimage.CapabilityProfile) (domainmodeladmin.ModelAccountModelWriteRequest, error) {
	req.ModelCode = strings.TrimSpace(req.ModelCode)
	req.DisplayName = strings.TrimSpace(req.DisplayName)
	req.Currency = strings.ToUpper(strings.TrimSpace(req.Currency))
	if req.AccountID <= 0 || req.ModelCode == "" {
		return domainmodeladmin.ModelAccountModelWriteRequest{}, errs.BadRequest("account_id and model_code are required")
	}
	if req.DisplayName == "" {
		req.DisplayName = req.ModelCode
	}
	if req.CostPerImage == "" {
		req.CostPerImage = "0.00000"
	}
	if req.Currency == "" {
		req.Currency = "USD"
	}
	req.TaskTypes = cloneNormalizedStrings(req.TaskTypes)
	hasImageTask := false
	for _, taskType := range req.TaskTypes {
		if !provider.IsSupportedTaskType(taskType) {
			return domainmodeladmin.ModelAccountModelWriteRequest{}, errs.BadRequest("unsupported task_type")
		}
		if taskType == string(provider.TaskTypeTextToImage) || taskType == string(provider.TaskTypeImageEdit) {
			hasImageTask = true
		}
	}
	if !hasImageTask {
		if req.MaxImageCount <= 0 {
			req.MaxImageCount = 1
		}
		if req.MaxImageCount > 10 {
			return domainmodeladmin.ModelAccountModelWriteRequest{}, errs.BadRequest("max_image_count must be between 1 and 10")
		}
		if req.Extra == nil {
			req.Extra = map[string]any{}
		}
		return req, nil
	}
	rawCapability := modelhub.ImageModelCapability{
		MaxReferenceImageCount:    req.MaxReferenceImageCount,
		MaxImageCount:             req.MaxImageCount,
		BaseResolution:            req.BaseResolution,
		Quality:                   req.Quality,
		SizeModes:                 req.SizeModes,
		SupportedRatios:           req.SupportedRatios,
		SupportedPixelSizes:       req.SupportedPixelSizes,
		SupportsCustomRatio:       req.SupportsCustomRatio,
		SupportedBackgrounds:      req.SupportedBackgrounds,
		OutputFormat:              req.OutputFormat,
		OutputCompression:         req.OutputCompression,
		SupportsOutputCompression: req.SupportsOutputCompression,
		SupportsCustomSize:        req.SupportsCustomSize,
		MinWidth:                  req.MinWidth,
		MaxWidth:                  req.MaxWidth,
		MinHeight:                 req.MinHeight,
		MaxHeight:                 req.MaxHeight,
		Moderation:                req.Moderation,
	}
	var (
		capability modelhub.ImageModelCapability
		err        error
	)
	if nativeProfile != nil {
		capability, err = modelhub.NormalizeCapabilityForNativeProfile(rawCapability, *nativeProfile)
	} else {
		capability, err = modelhub.NormalizeCapability(rawCapability)
	}
	if err != nil {
		return domainmodeladmin.ModelAccountModelWriteRequest{}, err
	}
	req.BaseResolution = capability.BaseResolution
	req.Quality = capability.Quality
	req.MaxReferenceImageCount = capability.MaxReferenceImageCount
	req.MaxImageCount = capability.MaxImageCount
	req.SizeModes = capability.SizeModes
	req.SupportedRatios = capability.SupportedRatios
	req.SupportedPixelSizes = capability.SupportedPixelSizes
	req.SupportsCustomRatio = capability.SupportsCustomRatio
	req.SupportedBackgrounds = capability.SupportedBackgrounds
	req.OutputFormat = capability.OutputFormat
	req.OutputCompression = capability.OutputCompression
	req.SupportsOutputCompression = capability.SupportsOutputCompression
	req.SupportsCustomSize = capability.SupportsCustomSize
	req.MinWidth, req.MaxWidth = capability.MinWidth, capability.MaxWidth
	req.MinHeight, req.MaxHeight = capability.MinHeight, capability.MaxHeight
	req.Moderation = capability.Moderation
	if req.Extra == nil {
		req.Extra = map[string]any{}
	}
	return req, nil
}

func (s *Service) ListRouteModelGroups(ctx context.Context, mediaType string) ([]domainmodeladmin.RouteModelGroup, error) {
	return s.store.ListRouteModelGroups(ctx, normalizeCode(mediaType))
}

func (s *Service) ListVisibleRouteModelGroups(ctx context.Context, mediaType string) ([]domainmodeladmin.RouteModelGroup, []domainmodeladmin.RouteModel, error) {
	return s.store.ListVisibleRouteModelGroups(ctx, normalizeCode(mediaType))
}

func (s *Service) GetRouteModelGroup(ctx context.Context, groupID int64) (domainmodeladmin.RouteModelGroup, error) {
	if groupID <= 0 {
		return domainmodeladmin.RouteModelGroup{}, errs.BadRequest("invalid route model group id")
	}
	return s.store.GetRouteModelGroup(ctx, groupID)
}

func (s *Service) CreateRouteModelGroup(ctx context.Context, req domainmodeladmin.RouteModelGroupWriteRequest) (domainmodeladmin.RouteModelGroup, error) {
	normalized, err := normalizeRouteModelGroupWrite(req, true)
	if err != nil {
		return domainmodeladmin.RouteModelGroup{}, err
	}
	return s.store.CreateRouteModelGroup(ctx, normalized)
}

func (s *Service) UpdateRouteModelGroup(ctx context.Context, groupID int64, req domainmodeladmin.RouteModelGroupWriteRequest) (domainmodeladmin.RouteModelGroup, error) {
	if groupID <= 0 {
		return domainmodeladmin.RouteModelGroup{}, errs.BadRequest("invalid route model group id")
	}
	normalized, err := normalizeRouteModelGroupWrite(req, false)
	if err != nil {
		return domainmodeladmin.RouteModelGroup{}, err
	}
	return s.store.UpdateRouteModelGroup(ctx, groupID, normalized)
}

func (s *Service) DeleteRouteModelGroup(ctx context.Context, groupID int64) error {
	if groupID <= 0 {
		return errs.BadRequest("invalid route model group id")
	}
	return s.store.DeleteRouteModelGroup(ctx, groupID)
}

func normalizeRouteModelGroupWrite(req domainmodeladmin.RouteModelGroupWriteRequest, requireCode bool) (domainmodeladmin.RouteModelGroupWriteRequest, error) {
	req.Code = normalizeCode(req.Code)
	req.Name = strings.TrimSpace(req.Name)
	req.Description = strings.TrimSpace(req.Description)
	req.MediaType = normalizeCode(req.MediaType)
	req.IconKey = normalizeCode(req.IconKey)
	req.IconSVG = strings.TrimSpace(req.IconSVG)
	if requireCode && req.Code == "" {
		return domainmodeladmin.RouteModelGroupWriteRequest{}, errs.BadRequest("code is required")
	}
	if req.Name == "" {
		return domainmodeladmin.RouteModelGroupWriteRequest{}, errs.BadRequest("name is required")
	}
	if req.MediaType == "" {
		req.MediaType = "image"
	}
	if req.MediaType != "image" && req.MediaType != "video" {
		return domainmodeladmin.RouteModelGroupWriteRequest{}, errs.BadRequest("invalid media_type")
	}
	if err := validateIconWrite(req.IconKey, req.IconSVG); err != nil {
		return domainmodeladmin.RouteModelGroupWriteRequest{}, err
	}
	return req, nil
}

// validateIconWrite guards the admin-provided icon pair: the built-in key is
// a short slug, and an uploaded SVG must be an SVG document within the
// column budget. Empty values fall back to the site favicon at render time.
func validateIconWrite(iconKey, iconSVG string) error {
	if len(iconKey) > 64 {
		return errs.BadRequest("icon_key is too long")
	}
	if iconSVG == "" {
		return nil
	}
	if len(iconSVG) > 65536 {
		return errs.BadRequest("icon_svg exceeds 64KB")
	}
	if !strings.HasPrefix(strings.ToLower(iconSVG), "<svg") {
		return errs.BadRequest("icon_svg must be an SVG document")
	}
	return nil
}

func normalizeRouteModelWrite(req domainmodeladmin.RouteModelWriteRequest, requireCode bool) (domainmodeladmin.RouteModelWriteRequest, error) {
	if err := imagepricing.Validate(req.ImagePricing); err != nil {
		return req, errs.BadRequest(err.Error())
	}
	if req.ImagePricing != nil && req.MediaType == "video" {
		return req, errs.BadRequest("image_pricing requires image route")
	}
	req.Code = normalizeCode(req.Code)
	req.Name = strings.TrimSpace(req.Name)
	req.Description = strings.TrimSpace(req.Description)
	req.Visibility = normalizeCode(req.Visibility)
	req.MediaType = normalizeCode(req.MediaType)
	if requireCode && req.Code == "" {
		return domainmodeladmin.RouteModelWriteRequest{}, errs.BadRequest("code is required")
	}
	if req.Name == "" {
		return domainmodeladmin.RouteModelWriteRequest{}, errs.BadRequest("name is required")
	}
	if req.Visibility == "" {
		req.Visibility = domainmodeladmin.RouteModelVisibilityHidden
	}
	if req.Visibility != domainmodeladmin.RouteModelVisibilityPublic && req.Visibility != domainmodeladmin.RouteModelVisibilityGroups && req.Visibility != domainmodeladmin.RouteModelVisibilityHidden {
		return domainmodeladmin.RouteModelWriteRequest{}, errs.BadRequest("invalid visibility")
	}
	if req.MediaType == "" {
		req.MediaType = "image"
	}
	if req.MediaType != "image" && req.MediaType != "video" {
		return domainmodeladmin.RouteModelWriteRequest{}, errs.BadRequest("invalid media_type")
	}
	req.IconKey = normalizeCode(req.IconKey)
	req.IconSVG = strings.TrimSpace(req.IconSVG)
	if err := validateIconWrite(req.IconKey, req.IconSVG); err != nil {
		return domainmodeladmin.RouteModelWriteRequest{}, err
	}
	return req, nil
}

func normalizeRouteModelCandidateWrite(req domainmodeladmin.RouteModelCandidateWriteRequest) (domainmodeladmin.RouteModelCandidateWriteRequest, error) {
	if req.RouteModelID <= 0 || req.AccountModelID <= 0 {
		return domainmodeladmin.RouteModelCandidateWriteRequest{}, errs.BadRequest("route_model_id and account_model_id are required")
	}
	if req.Weight <= 0 {
		req.Weight = 100
	}
	return req, nil
}

func normalizeRouteModelPriceWrite(req domainmodeladmin.RouteModelPriceWriteRequest) (domainmodeladmin.RouteModelPriceWriteRequest, error) {
	req.TaskType = normalizeCode(req.TaskType)
	req.BaseResolution = normalizeCode(req.BaseResolution)
	req.BasePoints = strings.TrimSpace(req.BasePoints)
	req.ReferenceMultiplier = strings.TrimSpace(req.ReferenceMultiplier)
	if req.RouteModelID <= 0 || req.TaskType == "" || req.BaseResolution == "" {
		return domainmodeladmin.RouteModelPriceWriteRequest{}, errs.BadRequest("route_model_id, task_type and base_resolution are required")
	}
	if !provider.IsSupportedTaskType(req.TaskType) {
		return domainmodeladmin.RouteModelPriceWriteRequest{}, errs.BadRequest("unsupported task_type")
	}
	if req.BasePoints == "" {
		req.BasePoints = "0.00000"
	}
	if req.ReferenceMultiplier == "" {
		req.ReferenceMultiplier = "1.00000"
	}
	return req, nil
}

func normalizeRouteWrite(req domainmodeladmin.RouteWriteRequest) (domainmodeladmin.RouteWriteRequest, error) {
	req.GroupCode = normalizeCode(req.GroupCode)
	req.TaskType = normalizeCode(req.TaskType)
	req.ProviderCode = normalizeCode(req.ProviderCode)
	if req.GroupCode == "" || req.TaskType == "" {
		return domainmodeladmin.RouteWriteRequest{}, errs.BadRequest("group_code and task_type are required")
	}
	if !provider.IsSupportedTaskType(req.TaskType) {
		return domainmodeladmin.RouteWriteRequest{}, errs.BadRequest("unsupported task_type")
	}
	if req.ProviderCode == "" && req.ProviderModelID <= 0 {
		return domainmodeladmin.RouteWriteRequest{}, errs.BadRequest("provider_code or provider_model_id is required")
	}
	if req.WeightPercent < 0 || req.WeightPercent > 100 {
		return domainmodeladmin.RouteWriteRequest{}, errs.BadRequest("weight_percent must be between 0 and 100")
	}
	if req.WeightPercent == 0 {
		req.WeightPercent = 100
	}
	return req, nil
}

func normalizeProviderModelWrite(req domainmodeladmin.ProviderModelWriteRequest) (domainmodeladmin.ProviderModelWriteRequest, error) {
	req.ProviderCode = normalizeCode(req.ProviderCode)
	req.ModelCode = normalizeCode(req.ModelCode)
	req.CompatMode = normalizeCode(req.CompatMode)
	req.HealthStatus = normalizeCode(req.HealthStatus)
	req.Currency = strings.ToUpper(strings.TrimSpace(req.Currency))
	if req.ProviderCode == "" {
		return domainmodeladmin.ProviderModelWriteRequest{}, errs.BadRequest("provider_code is required")
	}
	if req.ModelCode == "" {
		return domainmodeladmin.ProviderModelWriteRequest{}, errs.BadRequest("model_code is required")
	}
	if req.HealthStatus == "" {
		req.HealthStatus = "unknown"
	}
	if req.Currency == "" {
		req.Currency = "CNY"
	}
	if req.MaxReferenceImageCount < 0 {
		return domainmodeladmin.ProviderModelWriteRequest{}, errs.BadRequest("max_reference_image_count must be non-negative")
	}
	if req.TimeoutMS <= 0 {
		req.TimeoutMS = 60000
	}
	capability, err := modelhub.NormalizeCapability(modelhub.ImageModelCapability{
		MaxReferenceImageCount: req.MaxReferenceImageCount,
		MaxImageCount:          req.MaxImageCount,
		BaseResolution:         req.SupportedBaseResolution,
		Quality:                req.Quality,
		SupportedRatios:        req.SupportedRatios,
		OutputFormat:           req.OutputFormat,
		OutputCompression:      req.OutputCompression,
		Moderation:             req.Moderation,
	})
	if err != nil {
		return domainmodeladmin.ProviderModelWriteRequest{}, err
	}
	req.SupportedBaseResolution = capability.BaseResolution
	req.Quality = capability.Quality
	req.SupportedRatios = capability.SupportedRatios
	req.OutputFormat = capability.OutputFormat
	req.OutputCompression = capability.OutputCompression
	req.Moderation = capability.Moderation
	req.MaxImageCount = capability.MaxImageCount
	req.MaxReferenceImageCount = capability.MaxReferenceImageCount
	return req, nil
}

func normalizePage(page, pageSize int) (int, int) {
	if page <= 0 {
		page = 1
	}
	if pageSize <= 0 {
		pageSize = 20
	}
	if pageSize > 100 {
		pageSize = 100
	}
	return page, pageSize
}

func normalizeCode(value string) string {
	return strings.ToLower(strings.TrimSpace(value))
}

func cloneNormalizedStrings(input []string) []string {
	if len(input) == 0 {
		return []string{}
	}
	items := make([]string, 0, len(input))
	for _, item := range input {
		trimmed := strings.ToLower(strings.TrimSpace(item))
		if trimmed != "" {
			items = append(items, trimmed)
		}
	}
	return items
}

func normalizeStoreError(err error, notFoundMessage string) error {
	if err == nil {
		return nil
	}
	switch {
	case errors.Is(err, repoerr.ErrNotFound):
		return errs.New(404, errs.CodeNotFound, notFoundMessage)
	case errors.Is(err, repoerr.ErrConfigurationInUse):
		dependency, count, _ := repoerr.ConfigurationInUseDetails(err)
		return errs.WithDetails(
			errs.New(409, errs.CodeConfigurationInUse, "configuration is still in use; remove its dependencies first"),
			map[string]any{"dependency": dependency, "count": count},
		)
	case errors.Is(err, repoerr.ErrConflict):
		return errs.New(409, errs.CodeConflict, notFoundMessage)
	default:
		return err
	}
}
