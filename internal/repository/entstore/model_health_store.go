package entstore

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	domainimagetask "github.com/fatballfish/pic-gallery/internal/domain/imagetask"
	repoent "github.com/fatballfish/pic-gallery/internal/repository/ent"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/imagetask"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/promptoptimizationrun"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/videotask"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/videotaskattempt"
	"github.com/fatballfish/pic-gallery/internal/service/modelhealth"
)

type ModelHealthStore struct {
	client *repoent.Client
}

func NewModelHealthStore(client *repoent.Client) *ModelHealthStore {
	return &ModelHealthStore{client: client}
}

type healthBucketAcc struct {
	total     int
	success   int
	failed    int
	pending   int
	errorFreq map[string]int
}

type healthModelAcc struct {
	series  modelhealth.ModelSeries
	buckets map[int]*healthBucketAcc
}

func (a *healthModelAcc) record(bucketIdx int, at time.Time, outcome string, errCode string) {
	if bucketIdx < 0 {
		return
	}
	b := a.buckets[bucketIdx]
	if b == nil {
		b = &healthBucketAcc{errorFreq: make(map[string]int)}
		a.buckets[bucketIdx] = b
	}
	switch outcome {
	case "success":
		b.total++
		b.success++
		a.series.TotalRequests++
		a.series.SuccessRequests++
	case "failed":
		b.total++
		b.failed++
		a.series.TotalRequests++
		a.series.FailedRequests++
		code := strings.TrimSpace(errCode)
		if code == "" {
			code = "UNKNOWN_ERROR"
		}
		b.errorFreq[code]++
		if a.series.LastErrorAt == nil || at.After(*a.series.LastErrorAt) {
			ts := at.UTC()
			a.series.LastErrorAt = &ts
			a.series.LastErrorCode = code
		}
	default:
		b.pending++
		a.series.PendingRequests++
	}
}

func (s *ModelHealthStore) QueryModelHealth(ctx context.Context, req modelhealth.NormalizedQuery) (modelhealth.Report, error) {
	// Load catalogs (including soft-deleted for historical account/model name lookup)
	allAccounts, err := s.client.ModelAccount.Query().All(ctx)
	if err != nil {
		return modelhealth.Report{}, fmt.Errorf("load model accounts for health: %w", err)
	}
	accountByID := make(map[int64]*repoent.ModelAccount, len(allAccounts))
	for _, acc := range allAccounts {
		accountByID[int64(acc.ID)] = acc
	}

	allAccountModels, err := s.client.ModelAccountModel.Query().All(ctx)
	if err != nil {
		return modelhealth.Report{}, fmt.Errorf("load model account models for health: %w", err)
	}
	accountModelByID := make(map[int64]*repoent.ModelAccountModel, len(allAccountModels))
	for _, mdl := range allAccountModels {
		accountModelByID[int64(mdl.ID)] = mdl
	}

	allRoutes, err := s.client.RouteModel.Query().All(ctx)
	if err != nil {
		return modelhealth.Report{}, fmt.Errorf("load route models for health: %w", err)
	}
	routeByCode := make(map[string]*repoent.RouteModel, len(allRoutes))
	for _, rt := range allRoutes {
		if existing, exists := routeByCode[rt.Code]; !exists || (existing.DeletedAt != nil && rt.DeletedAt == nil) {
			routeByCode[rt.Code] = rt
		}
	}

	allTextAccounts, err := s.client.TextModelAccount.Query().All(ctx)
	if err != nil {
		return modelhealth.Report{}, fmt.Errorf("load text model accounts for health: %w", err)
	}
	textAccByID := make(map[int64]*repoent.TextModelAccount, len(allTextAccounts))
	for _, acc := range allTextAccounts {
		textAccByID[int64(acc.ID)] = acc
	}

	allTextModels, err := s.client.TextModel.Query().All(ctx)
	if err != nil {
		return modelhealth.Report{}, fmt.Errorf("load text models for health: %w", err)
	}
	textModelByID := make(map[int64]*repoent.TextModel, len(allTextModels))
	for _, mdl := range allTextModels {
		textModelByID[int64(mdl.ID)] = mdl
	}

	accMap := make(map[string]*healthModelAcc)
	ensureAcc := func(key string, init modelhealth.ModelSeries) *healthModelAcc {
		if existing, ok := accMap[key]; ok {
			return existing
		}
		init.Key = key
		acc := &healthModelAcc{
			series:  init,
			buckets: make(map[int]*healthBucketAcc),
		}
		accMap[key] = acc
		return acc
	}

	includeImage := req.MediaType == modelhealth.MediaTypeAll || req.MediaType == modelhealth.MediaTypeImage
	includeVideo := req.MediaType == modelhealth.MediaTypeAll || req.MediaType == modelhealth.MediaTypeVideo
	includeText := req.MediaType == modelhealth.MediaTypeAll || req.MediaType == modelhealth.MediaTypeText

	// 1. Seed catalog with all currently active/enabled models so models with 0 requests show "no_data"
	if req.Dimension == modelhealth.DimensionAccountModel {
		for _, mdl := range allAccountModels {
			if mdl.DeletedAt != nil || !mdl.Enabled {
				continue
			}
			acc := accountByID[mdl.AccountID]
			if acc == nil || acc.DeletedAt != nil || acc.Status != "enabled" {
				continue
			}
			mt := inferAccountModelMediaType(mdl, acc)
			if (mt == "image" && !includeImage) || (mt == "video" && !includeVideo) || (mt != "image" && mt != "video") {
				continue
			}
			key := fmt.Sprintf("%s:am:%d", mt, mdl.ID)
			ensureAcc(key, modelhealth.ModelSeries{
				MediaType:   mt,
				ModelCode:   mdl.ModelCode,
				DisplayName: firstNonEmpty(mdl.DisplayName, mdl.ModelCode),
				AccountID:   int64(acc.ID),
				AccountName: acc.Name,
				AdapterType: acc.AdapterType,
				Enabled:     true,
			})
		}
		if includeText {
			for _, tm := range allTextModels {
				if tm.DeletedAt != nil || !tm.Enabled {
					continue
				}
				tacc := textAccByID[tm.AccountID]
				if tacc == nil || tacc.DeletedAt != nil || !tacc.Enabled {
					continue
				}
				key := fmt.Sprintf("text:tm:%d", tm.ID)
				ensureAcc(key, modelhealth.ModelSeries{
					MediaType:   "text",
					ModelCode:   tm.ModelCode,
					DisplayName: firstNonEmpty(tm.DisplayName, tm.ModelCode),
					AccountID:   int64(tacc.ID),
					AccountName: tacc.Name,
					AdapterType: tacc.PlatformType,
					Enabled:     true,
				})
			}
		}
	} else {
		for _, rt := range allRoutes {
			if rt.DeletedAt != nil || !rt.Enabled {
				continue
			}
			mt := strings.ToLower(strings.TrimSpace(rt.MediaType))
			if mt == "" {
				mt = "image"
			}
			if (mt == "image" && !includeImage) || (mt == "video" && !includeVideo) || (mt != "image" && mt != "video") {
				continue
			}
			key := fmt.Sprintf("%s:route:%s", mt, rt.Code)
			ensureAcc(key, modelhealth.ModelSeries{
				MediaType:   mt,
				ModelCode:   rt.Code,
				DisplayName: firstNonEmpty(rt.Name, rt.Code),
				RouteCode:   rt.Code,
				RouteName:   firstNonEmpty(rt.Name, rt.Code),
				Enabled:     true,
			})
		}
		if includeText {
			for _, tm := range allTextModels {
				if tm.DeletedAt != nil || !tm.Enabled {
					continue
				}
				tacc := textAccByID[tm.AccountID]
				if tacc == nil || tacc.DeletedAt != nil || !tacc.Enabled {
					continue
				}
				key := fmt.Sprintf("text:tm:%d", tm.ID)
				ensureAcc(key, modelhealth.ModelSeries{
					MediaType:   "text",
					ModelCode:   tm.ModelCode,
					DisplayName: firstNonEmpty(tm.DisplayName, tm.ModelCode),
					AccountID:   int64(tacc.ID),
					AccountName: tacc.Name,
					AdapterType: tacc.PlatformType,
					Enabled:     true,
				})
			}
		}
	}

	bucketDuration := time.Duration(req.BucketMinutes) * time.Minute
	bucketIndexFor := func(at time.Time) int {
		t := at.UTC()
		if t.Before(req.From) || !t.Before(req.To) {
			return -1
		}
		idx := int(t.Sub(req.From) / bucketDuration)
		if idx < 0 || idx >= req.BucketCount {
			return -1
		}
		return idx
	}

	// 2. Aggregate Image tasks / attempts
	if includeImage {
		imageTasks, imgErr := s.client.ImageTask.Query().
			Where(
				imagetask.DeletedAtIsNil(),
				imagetask.CreatedAtGTE(req.From),
				imagetask.CreatedAtLT(req.To),
			).
			All(ctx)
		if imgErr != nil {
			return modelhealth.Report{}, fmt.Errorf("query image tasks for health: %w", imgErr)
		}
		for _, task := range imageTasks {
			if req.Dimension == modelhealth.DimensionRoute {
				code := firstNonEmpty(strings.TrimSpace(task.RouteModelCode), strings.TrimSpace(task.AbstractModel), "unknown-image-route")
				rt := routeByCode[code]
				key := fmt.Sprintf("image:route:%s", code)
				entry := ensureAcc(key, modelhealth.ModelSeries{
					MediaType:   "image",
					ModelCode:   code,
					DisplayName: routeDisplayName(rt, code),
					RouteCode:   code,
					RouteName:   routeDisplayName(rt, code),
					Enabled:     rt != nil && rt.DeletedAt == nil && rt.Enabled,
				})
				outcome := classifyImageTaskOutcome(task.Status)
				errCode := ""
				if task.ErrorCode != nil {
					errCode = *task.ErrorCode
				}
				entry.record(bucketIndexFor(task.CreatedAt), task.CreatedAt, outcome, errCode)
				continue
			}

			// DimensionAccountModel: attribute to each upstream attempt if provider_trace has attempts;
			// otherwise fall back to task's account_model_id / model_account_id / upstream_model_code.
			var attempts []domainimagetask.Attempt
			if task.ProviderTrace != nil {
				if parsed, decErr := decodeAttempts(task.ProviderTrace["attempts"]); decErr == nil {
					attempts = parsed
				}
			}
			if len(attempts) > 0 {
				for _, att := range attempts {
					at := task.CreatedAt
					if att.StartedAt != nil && !att.StartedAt.IsZero() {
						at = *att.StartedAt
					}
					idx := bucketIndexFor(at)
					if idx < 0 {
						idx = bucketIndexFor(task.CreatedAt)
						at = task.CreatedAt
					}
					amID := att.AccountModelID
					if amID <= 0 && task.AccountModelID != nil {
						amID = *task.AccountModelID
					}
					accID := att.ModelAccountID
					if accID <= 0 && task.ModelAccountID != nil {
						accID = *task.ModelAccountID
					}
					modelCode := firstNonEmpty(att.ModelCode, task.UpstreamModelCode, task.RouteModelCode)
					entry := resolveImageAccountModelEntry(ensureAcc, accountByID, accountModelByID, accID, amID, modelCode, att.Provider, att.AdapterType)
					outcome := classifyAttemptOutcome(att.Status, att.ErrorCode, att.Error)
					entry.record(idx, at, outcome, firstNonEmpty(att.ErrorCode, att.Error))
				}
			} else {
				var amID, accID int64
				if task.AccountModelID != nil {
					amID = *task.AccountModelID
				}
				if task.ModelAccountID != nil {
					accID = *task.ModelAccountID
				}
				if amID <= 0 && accID <= 0 && strings.TrimSpace(task.UpstreamModelCode) == "" {
					// Preflight failure before hitting any upstream model account — skip account-level attribution
					// so route-level errors don't create bogus "unknown account" rows.
					continue
				}
				providerName := ""
				if task.ProviderTrace != nil {
					if p, ok := task.ProviderTrace["provider"].(string); ok {
						providerName = p
					}
				}
				modelCode := firstNonEmpty(task.UpstreamModelCode, task.RouteModelCode, task.AbstractModel)
				entry := resolveImageAccountModelEntry(ensureAcc, accountByID, accountModelByID, accID, amID, modelCode, providerName, "")
				outcome := classifyImageTaskOutcome(task.Status)
				errCode := ""
				if task.ErrorCode != nil {
					errCode = *task.ErrorCode
				}
				entry.record(bucketIndexFor(task.CreatedAt), task.CreatedAt, outcome, errCode)
			}
		}
	}

	// 3. Aggregate Video tasks / attempts
	if includeVideo {
		if req.Dimension == modelhealth.DimensionRoute {
			vTasks, vidErr := s.client.VideoTask.Query().
				Where(
					videotask.DeletedAtIsNil(),
					videotask.CreatedAtGTE(req.From),
					videotask.CreatedAtLT(req.To),
				).
				All(ctx)
			if vidErr != nil {
				return modelhealth.Report{}, fmt.Errorf("query video tasks for health: %w", vidErr)
			}
			for _, task := range vTasks {
				code := firstNonEmpty(strings.TrimSpace(task.RouteModelCode), "unknown-video-route")
				rt := routeByCode[code]
				key := fmt.Sprintf("video:route:%s", code)
				entry := ensureAcc(key, modelhealth.ModelSeries{
					MediaType:   "video",
					ModelCode:   code,
					DisplayName: routeDisplayName(rt, code),
					RouteCode:   code,
					RouteName:   routeDisplayName(rt, code),
					Enabled:     rt != nil && rt.DeletedAt == nil && rt.Enabled,
				})
				outcome := classifyVideoTaskOutcome(task.Status)
				errCode := ""
				if outcome == "failed" {
					errCode = strings.ToUpper(task.Status)
				}
				entry.record(bucketIndexFor(task.CreatedAt), task.CreatedAt, outcome, errCode)
			}
		} else {
			vAttempts, attErr := s.client.VideoTaskAttempt.Query().
				Where(
					videotaskattempt.CreatedAtGTE(req.From),
					videotaskattempt.CreatedAtLT(req.To),
				).
				All(ctx)
			if attErr != nil {
				return modelhealth.Report{}, fmt.Errorf("query video attempts for health: %w", attErr)
			}
			for _, att := range vAttempts {
				at := att.CreatedAt
				if att.StartedAt != nil && !att.StartedAt.IsZero() && !att.StartedAt.Before(req.From) && att.StartedAt.Before(req.To) {
					at = *att.StartedAt
				}
				mdl := accountModelByID[att.AccountModelID]
				accID := att.ModelAccountID
				if accID <= 0 && mdl != nil {
					accID = mdl.AccountID
				}
				acc := accountByID[accID]
				key := fmt.Sprintf("video:am:%d", att.AccountModelID)
				if att.AccountModelID <= 0 {
					key = fmt.Sprintf("video:acc:%d:%s", accID, att.ModelCode)
				}
				displayName := att.ModelCode
				if mdl != nil && strings.TrimSpace(mdl.DisplayName) != "" {
					displayName = mdl.DisplayName
				}
				accName := firstNonEmpty(accountNameOf(acc), att.ProviderCode)
				adapter := firstNonEmpty(accountAdapterOf(acc), att.ProviderCode)
				enabled := mdl != nil && mdl.DeletedAt == nil && mdl.Enabled && acc != nil && acc.DeletedAt == nil && acc.Status == "enabled"
				entry := ensureAcc(key, modelhealth.ModelSeries{
					MediaType:   "video",
					ModelCode:   att.ModelCode,
					DisplayName: displayName,
					AccountID:   accID,
					AccountName: accName,
					AdapterType: adapter,
					Enabled:     enabled,
				})
				errCode := ""
				if att.ErrorCode != nil {
					errCode = *att.ErrorCode
				} else if att.ErrorCategory != nil {
					errCode = *att.ErrorCategory
				}
				outcome := classifyVideoAttemptOutcome(att.Status, errCode)
				entry.record(bucketIndexFor(at), at, outcome, errCode)
			}
		}
	}

	// 4. Aggregate Text model runs (prompt_optimization_runs)
	if includeText {
		runs, txtErr := s.client.PromptOptimizationRun.Query().
			Where(
				promptoptimizationrun.CreatedAtGTE(req.From),
				promptoptimizationrun.CreatedAtLT(req.To),
			).
			All(ctx)
		if txtErr != nil {
			return modelhealth.Report{}, fmt.Errorf("query text runs for health: %w", txtErr)
		}
		for _, run := range runs {
			tm := textModelByID[run.ModelID]
			tacc := textAccByID[run.AccountID]
			key := fmt.Sprintf("text:tm:%d", run.ModelID)
			if run.ModelID <= 0 {
				key = fmt.Sprintf("text:acc:%d:%s", run.AccountID, run.ModelCode)
			}
			displayName := run.ModelCode
			if tm != nil && strings.TrimSpace(tm.DisplayName) != "" {
				displayName = tm.DisplayName
			}
			accName := ""
			adapter := run.APIStyle
			if tacc != nil {
				accName = tacc.Name
				if tacc.PlatformType != "" {
					adapter = tacc.PlatformType
				}
			}
			enabled := tm != nil && tm.DeletedAt == nil && tm.Enabled && tacc != nil && tacc.DeletedAt == nil && tacc.Enabled
			entry := ensureAcc(key, modelhealth.ModelSeries{
				MediaType:   "text",
				ModelCode:   run.ModelCode,
				DisplayName: displayName,
				AccountID:   run.AccountID,
				AccountName: accName,
				AdapterType: adapter,
				Enabled:     enabled,
			})
			outcome := classifyTextRunOutcome(run.Status)
			entry.record(bucketIndexFor(run.CreatedAt), run.CreatedAt, outcome, run.ErrorCode)
		}
	}

	// 5. Finalize series, bucket cells & summary
	models := make([]modelhealth.ModelSeries, 0, len(accMap))
	summary := modelhealth.Summary{}
	for _, acc := range accMap {
		series := acc.series
		series.ErrorRate, series.Status = modelhealth.ClassifyHealth(series.TotalRequests, series.FailedRequests)

		indices := make([]int, 0, len(acc.buckets))
		for idx := range acc.buckets {
			indices = append(indices, idx)
		}
		sort.Ints(indices)
		cells := make([]modelhealth.BucketCell, 0, len(indices))
		for _, idx := range indices {
			b := acc.buckets[idx]
			if b.total == 0 && b.pending == 0 {
				continue
			}
			errRate, status := modelhealth.ClassifyHealth(b.total, b.failed)
			cells = append(cells, modelhealth.BucketCell{
				Index:     idx,
				Total:     b.total,
				Success:   b.success,
				Failed:    b.failed,
				Pending:   b.pending,
				ErrorRate: errRate,
				Status:    status,
				TopError:  topErrorCode(b.errorFreq),
			})
		}
		series.Buckets = cells
		models = append(models, series)

		summary.TotalModels++
		summary.TotalRequests += series.TotalRequests
		summary.SuccessRequests += series.SuccessRequests
		summary.FailedRequests += series.FailedRequests
		if series.TotalRequests > 0 {
			summary.ActiveModels++
		}
		switch series.Status {
		case modelhealth.StatusHealthy:
			summary.HealthyModels++
		case modelhealth.StatusDegraded:
			summary.DegradedModels++
		case modelhealth.StatusCritical:
			summary.CriticalModels++
		default:
			summary.NoDataModels++
		}
	}
	summary.OverallErrorRate, _ = modelhealth.ClassifyHealth(summary.TotalRequests, summary.FailedRequests)

	sort.Slice(models, func(i, j int) bool {
		si, sj := statusSortRank(models[i].Status), statusSortRank(models[j].Status)
		if si != sj {
			return si < sj
		}
		if models[i].TotalRequests != models[j].TotalRequests {
			return models[i].TotalRequests > models[j].TotalRequests
		}
		if models[i].MediaType != models[j].MediaType {
			return models[i].MediaType < models[j].MediaType
		}
		if models[i].AccountName != models[j].AccountName {
			return models[i].AccountName < models[j].AccountName
		}
		return models[i].DisplayName < models[j].DisplayName
	})

	return modelhealth.Report{
		GeneratedAt:   req.Now,
		From:          req.From,
		To:            req.To,
		Window:        req.Window,
		BucketMinutes: req.BucketMinutes,
		BucketCount:   req.BucketCount,
		BucketStarts:  req.BucketStarts,
		Dimension:     req.Dimension,
		MediaType:     req.MediaType,
		Summary:       summary,
		Models:        models,
	}, nil
}

func resolveImageAccountModelEntry(
	ensure func(string, modelhealth.ModelSeries) *healthModelAcc,
	accountByID map[int64]*repoent.ModelAccount,
	accountModelByID map[int64]*repoent.ModelAccountModel,
	accID, amID int64,
	modelCode, providerName, adapterType string,
) *healthModelAcc {
	mdl := accountModelByID[amID]
	if accID <= 0 && mdl != nil {
		accID = mdl.AccountID
	}
	acc := accountByID[accID]
	key := fmt.Sprintf("image:am:%d", amID)
	if amID <= 0 {
		key = fmt.Sprintf("image:acc:%d:%s", accID, firstNonEmpty(modelCode, providerName, "unknown"))
	}
	resolvedCode := firstNonEmpty(modelCode, modelCodeOf(mdl), "unknown")
	displayName := firstNonEmpty(modelDisplayNameOf(mdl), resolvedCode)
	accName := firstNonEmpty(accountNameOf(acc), providerName)
	adapter := firstNonEmpty(accountAdapterOf(acc), adapterType)
	enabled := mdl != nil && mdl.DeletedAt == nil && mdl.Enabled && acc != nil && acc.DeletedAt == nil && acc.Status == "enabled"
	return ensure(key, modelhealth.ModelSeries{
		MediaType:   "image",
		ModelCode:   resolvedCode,
		DisplayName: displayName,
		AccountID:   accID,
		AccountName: accName,
		AdapterType: adapter,
		Enabled:     enabled,
	})
}

func inferAccountModelMediaType(mdl *repoent.ModelAccountModel, acc *repoent.ModelAccount) string {
	if mdl != nil && mdl.Extra != nil {
		if mt, ok := mdl.Extra["media_type"].(string); ok {
			mt = strings.ToLower(strings.TrimSpace(mt))
			if mt == "image" || mt == "video" || mt == "audio" || mt == "text" {
				return mt
			}
		}
	}
	if acc != nil {
		if acc.Extra != nil {
			if mt, ok := acc.Extra["media_type"].(string); ok {
				mt = strings.ToLower(strings.TrimSpace(mt))
				if mt == "image" || mt == "video" || mt == "audio" || mt == "text" {
					return mt
				}
			}
		}
		switch strings.ToLower(strings.TrimSpace(acc.AdapterType)) {
		case "bailian", "seedance", "minimax", "wan", "kling", "vidu", "sora", "veo":
			return "video"
		}
	}
	return "image"
}

func classifyImageTaskOutcome(status string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "succeeded":
		return "success"
	case "failed", "rejected":
		return "failed"
	default:
		return "pending"
	}
}

func classifyAttemptOutcome(status, errCode, errMsg string) string {
	st := strings.ToLower(strings.TrimSpace(status))
	if st == "succeeded" || st == "success" {
		return "success"
	}
	if st == "failed" || st == "error" || strings.TrimSpace(errCode) != "" || strings.TrimSpace(errMsg) != "" {
		return "failed"
	}
	return "pending"
}

func classifyVideoTaskOutcome(status string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "succeeded":
		return "success"
	case "failed", "partial":
		return "failed"
	default:
		return "pending"
	}
}

func classifyVideoAttemptOutcome(status, errCode string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "succeeded":
		return "success"
	case "failed", "expired", "rejected":
		return "failed"
	default:
		if strings.TrimSpace(errCode) != "" {
			return "failed"
		}
		return "pending"
	}
}

func classifyTextRunOutcome(status string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "succeeded", "completed":
		return "success"
	case "failed", "error":
		return "failed"
	default:
		return "pending"
	}
}

func statusSortRank(status modelhealth.HealthStatus) int {
	switch status {
	case modelhealth.StatusCritical:
		return 0
	case modelhealth.StatusDegraded:
		return 1
	case modelhealth.StatusHealthy:
		return 2
	default:
		return 3
	}
}

func topErrorCode(freq map[string]int) string {
	bestCode := ""
	bestCount := 0
	for code, count := range freq {
		if count > bestCount || (count == bestCount && (bestCode == "" || code < bestCode)) {
			bestCode = code
			bestCount = count
		}
	}
	return bestCode
}

func routeDisplayName(rt *repoent.RouteModel, fallback string) string {
	if rt != nil && strings.TrimSpace(rt.Name) != "" {
		return rt.Name
	}
	return fallback
}

func accountNameOf(acc *repoent.ModelAccount) string {
	if acc == nil {
		return ""
	}
	return strings.TrimSpace(acc.Name)
}

func accountAdapterOf(acc *repoent.ModelAccount) string {
	if acc == nil {
		return ""
	}
	return strings.TrimSpace(acc.AdapterType)
}

func modelCodeOf(mdl *repoent.ModelAccountModel) string {
	if mdl == nil {
		return ""
	}
	return strings.TrimSpace(mdl.ModelCode)
}

func modelDisplayNameOf(mdl *repoent.ModelAccountModel) string {
	if mdl == nil {
		return ""
	}
	return strings.TrimSpace(mdl.DisplayName)
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
