package handlers

import (
	"net/http"

	domainbilling "github.com/fatballfish/pic-gallery/internal/domain/billing"
	"github.com/fatballfish/pic-gallery/pkg/httpx"
)

type publicModelSummary struct {
	Code          string `json:"code"`
	Name          string `json:"name"`
	MediaType     string `json:"media_type"`
	Description   string `json:"description,omitempty"`
	MinimumPoints string `json:"minimum_points,omitempty"`
}

func (a *API) HandlePublicCatalog(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeMethodNotAllowed(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	ctx := r.Context()

	cashierPlans := make([]map[string]any, 0)
	var customAmount any = map[string]any{"enabled": false}
	if a.billing != nil {
		plans, err := a.billing.ListPlans(ctx, domainbilling.SubscriptionPlanListRequest{
			Status: domainbilling.SubscriptionPlanStatusActive,
		})
		if err != nil {
			httpx.WriteError(w, r, normalizeAppError(err))
			return
		}
		for _, plan := range plans {
			if !isPurchasableCashierPlan(plan) {
				continue
			}
			cashierPlans = append(cashierPlans, cashierPlanPayload(plan))
		}
		customAmount = a.cashierCustomAmountConfig(ctx)
	}

	models := make([]publicModelSummary, 0)
	defaultGroups := []string{"DEFAULT"}
	if a.caps != nil {
		if capResult, err := a.caps.ListForGroups(ctx, defaultGroups); err == nil {
			_ = a.decorateImageCapabilities(ctx, &capResult.ModelGroups)
			for _, m := range capResult.ModelGroups {
				models = append(models, publicModelSummary{
					Code:          m.Code,
					Name:          m.Name,
					MediaType:     "image",
					Description:   m.Description,
					MinimumPoints: m.MinimumPoints,
				})
			}
		}
	}
	if a.videoRouting != nil {
		if videoCap, err := a.videoRouting.ListCapabilities(ctx, defaultGroups); err == nil {
			a.decorateVideoCapabilities(ctx, &videoCap)
			for _, m := range videoCap.Groups {
				models = append(models, publicModelSummary{
					Code:          m.RouteModelCode,
					Name:          m.Name,
					MediaType:     "video",
					Description:   m.Description,
					MinimumPoints: m.MinimumPoints,
				})
			}
		}
	}

	httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
		"plans":         cashierPlans,
		"custom_amount": customAmount,
		"models":        models,
	})
}
