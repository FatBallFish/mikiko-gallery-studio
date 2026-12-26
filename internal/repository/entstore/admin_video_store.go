package entstore

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"github.com/google/uuid"

	repoent "github.com/fatballfish/pic-gallery/internal/repository/ent"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/configitem"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/mediaasset"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/mediaprocessingjob"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/modelaccount"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/modelaccountmodel"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/routemodel"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/routemodelcandidate"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/videomodelcapability"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/videomodelratecard"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/videorouteconfig"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/videotask"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/videotaskitem"
	adminvideoservice "github.com/fatballfish/pic-gallery/internal/service/adminvideo"
	"github.com/fatballfish/pic-gallery/pkg/errs"
)

const (
	mediaPolicyCategory = "media_policy"
	mediaPolicyKey      = "policy"
)

type AdminVideoStore struct{ client *repoent.Client }

func NewAdminVideoStore(client *repoent.Client) *AdminVideoStore {
	return &AdminVideoStore{client: client}
}

func (s *AdminVideoStore) Snapshot(ctx context.Context) (adminvideoservice.Snapshot, error) {
	liveAccounts, err := s.client.ModelAccount.Query().Where(modelaccount.DeletedAtIsNil()).All(ctx)
	if err != nil {
		return adminvideoservice.Snapshot{}, err
	}
	liveAccountSet := make(map[int64]struct{}, len(liveAccounts))
	for _, acc := range liveAccounts {
		liveAccountSet[int64(acc.ID)] = struct{}{}
	}
	liveModels, err := s.client.ModelAccountModel.Query().Where(modelaccountmodel.DeletedAtIsNil()).All(ctx)
	if err != nil {
		return adminvideoservice.Snapshot{}, err
	}
	liveModelSet := make(map[int64]struct{}, len(liveModels))
	for _, mdl := range liveModels {
		if _, ok := liveAccountSet[mdl.AccountID]; ok {
			liveModelSet[int64(mdl.ID)] = struct{}{}
		}
	}

	capabilities, err := s.client.VideoModelCapability.Query().Where(videomodelcapability.DeletedAtIsNil()).All(ctx)
	if err != nil {
		return adminvideoservice.Snapshot{}, err
	}
	rateCards, err := s.client.VideoModelRateCard.Query().Where(videomodelratecard.DeletedAtIsNil()).All(ctx)
	if err != nil {
		return adminvideoservice.Snapshot{}, err
	}
	routeConfigs, err := s.client.VideoRouteConfig.Query().Where(videorouteconfig.DeletedAtIsNil()).All(ctx)
	if err != nil {
		return adminvideoservice.Snapshot{}, err
	}
	routes, err := s.client.RouteModel.Query().Where(routemodel.MediaTypeEQ("video"), routemodel.DeletedAtIsNil()).All(ctx)
	if err != nil {
		return adminvideoservice.Snapshot{}, err
	}

	snapshot := adminvideoservice.Snapshot{GeneratedAt: time.Now().UTC()}
	for _, row := range capabilities {
		if _, ok := liveModelSet[row.AccountModelID]; !ok {
			continue
		}
		snapshot.Capabilities = append(snapshot.Capabilities, adminvideoservice.CapabilitySummary{AccountModelID: row.AccountModelID, Version: row.CapabilityVersion, ValidationState: row.ValidationStatus, Capability: row.CapabilityJSON, Enabled: row.Enabled})
	}
	for _, row := range rateCards {
		if _, ok := liveModelSet[row.AccountModelID]; !ok {
			continue
		}
		snapshot.RateCards = append(snapshot.RateCards, projectVideoModelRateCard(row))
	}
	configsByRouteID := make(map[int64]*repoent.VideoRouteConfig, len(routeConfigs))
	for _, row := range routeConfigs {
		configsByRouteID[row.RouteModelID] = row
	}
	for _, route := range routes {
		routeID := int64(route.ID)
		candidateRows, countErr := s.client.RouteModelCandidate.Query().Where(routemodelcandidate.RouteModelIDEQ(routeID), routemodelcandidate.EnabledEQ(true), routemodelcandidate.DeletedAtIsNil()).All(ctx)
		if countErr != nil {
			return adminvideoservice.Snapshot{}, countErr
		}
		candidateIDs := make([]int64, 0, len(candidateRows))
		for _, candidate := range candidateRows {
			candidateIDs = append(candidateIDs, candidate.AccountModelID)
		}
		summary := adminvideoservice.RouteConfigSummary{
			RouteModelID: routeID, RouteCode: route.Code, RouteName: route.Name,
			CandidateCount: len(candidateRows), CandidateAccountModelIDs: candidateIDs,
		}
		if row := configsByRouteID[routeID]; row != nil {
			pricingCfg, cleanVisible := extractRoutePricingConfig(row.VisibleOptions)
			summary.ConfigVersion = row.ConfigVersion
			summary.CandidateParameterMappings = deepCloneAnyMap(row.CandidateParameterMappings)
			summary.PricingConfig = pricingCfg
			summary.MinimumTaskPoints = row.MinimumTaskPoints
			summary.RoundingStepPoints = row.RoundingStepPoints
			summary.TaskTypes = row.TaskTypes
			summary.VisibleOptions = cleanVisible
			summary.Defaults = row.Defaults
			summary.MaxOutputCount = row.MaxOutputCount
			summary.Enabled = row.Enabled && route.Enabled
		}
		snapshot.Routes = append(snapshot.Routes, summary)
	}
	return snapshot, nil
}

func (s *AdminVideoStore) ListTasks(ctx context.Context, filter adminvideoservice.TaskFilter) (adminvideoservice.TaskPage, error) {
	query := s.client.VideoTask.Query().Where(videotask.DeletedAtIsNil()).WithItems(func(items *repoent.VideoTaskItemQuery) {
		items.Order(repoent.Asc(videotaskitem.FieldOrdinal)).WithAttempts()
	})
	if filter.UserID > 0 {
		query.Where(videotask.UserIDEQ(filter.UserID))
	}
	if filter.TaskID != nil {
		query.Where(videotask.IDEQ(*filter.TaskID))
	}
	if filter.ProjectID != nil {
		query.Where(videotask.ProjectIDEQ(*filter.ProjectID))
	}
	if filter.RouteModelID > 0 {
		query.Where(videotask.RouteModelIDEQ(filter.RouteModelID))
	}
	if strings.TrimSpace(filter.Status) != "" {
		query.Where(videotask.StatusEQ(strings.TrimSpace(filter.Status)))
	}
	if filter.From != nil {
		query.Where(videotask.CreatedAtGTE(*filter.From))
	}
	if filter.To != nil {
		query.Where(videotask.CreatedAtLTE(*filter.To))
	}
	if cursor := strings.TrimSpace(filter.Cursor); cursor != "" {
		cursorID, parseErr := uuid.Parse(cursor)
		if parseErr != nil {
			return adminvideoservice.TaskPage{}, errs.BadRequest("invalid video task cursor")
		}
		anchor, anchorErr := s.client.VideoTask.Query().Where(videotask.IDEQ(cursorID), videotask.DeletedAtIsNil()).Only(ctx)
		if repoent.IsNotFound(anchorErr) {
			return adminvideoservice.TaskPage{}, errs.BadRequest("invalid video task cursor")
		}
		if anchorErr != nil {
			return adminvideoservice.TaskPage{}, anchorErr
		}
		query.Where(videotask.Or(videotask.CreatedAtLT(anchor.CreatedAt), videotask.And(videotask.CreatedAtEQ(anchor.CreatedAt), videotask.IDLT(anchor.ID))))
	}
	rows, err := query.Order(repoent.Desc(videotask.FieldCreatedAt), repoent.Desc(videotask.FieldID)).All(ctx)
	if err != nil {
		return adminvideoservice.TaskPage{}, err
	}
	page := adminvideoservice.TaskPage{Items: []adminvideoservice.TaskSummary{}}
	matched := make([]*repoent.VideoTask, 0, filter.Limit)
	for _, row := range rows {
		if !adminVideoTaskMatchesAttempts(row, filter) {
			continue
		}
		matched = append(matched, row)
		if len(matched) == filter.Limit {
			page.NextCursor = row.ID.String()
			break
		}
	}
	accountByID, modelByID, err := s.loadVideoTaskAccounts(ctx, matched)
	if err != nil {
		return adminvideoservice.TaskPage{}, err
	}
	for _, row := range matched {
		page.Items = append(page.Items, mapAdminVideoTaskSummaryWithAccounts(row, accountByID, modelByID))
	}
	return page, nil
}

func adminVideoTaskMatchesAttempts(row *repoent.VideoTask, filter adminvideoservice.TaskFilter) bool {
	if strings.TrimSpace(filter.ProviderTaskID) == "" && filter.AccountModelID == 0 {
		return true
	}
	for _, item := range row.Edges.Items {
		for _, attempt := range item.Edges.Attempts {
			if filter.AccountModelID > 0 && attempt.AccountModelID != filter.AccountModelID {
				continue
			}
			if filter.ProviderTaskID != "" && (attempt.ProviderJobID == nil || *attempt.ProviderJobID != filter.ProviderTaskID) {
				continue
			}
			return true
		}
	}
	return false
}

func (s *AdminVideoStore) GetTask(ctx context.Context, id uuid.UUID) (adminvideoservice.TaskDetail, error) {
	row, err := s.client.VideoTask.Query().Where(videotask.IDEQ(id), videotask.DeletedAtIsNil()).WithItems(func(items *repoent.VideoTaskItemQuery) {
		items.Order(repoent.Asc(videotaskitem.FieldOrdinal)).WithAttempts()
	}).Only(ctx)
	if repoent.IsNotFound(err) {
		return adminvideoservice.TaskDetail{}, errs.New(404, errs.CodeNotFound, "video task not found")
	}
	if err != nil {
		return adminvideoservice.TaskDetail{}, err
	}
	accountByID, modelByID, err := s.loadVideoTaskAccounts(ctx, []*repoent.VideoTask{row})
	if err != nil {
		return adminvideoservice.TaskDetail{}, err
	}
	detail := adminvideoservice.TaskDetail{TaskSummary: mapAdminVideoTaskSummaryWithAccounts(row, accountByID, modelByID), PricingSnapshot: row.PricingSnapshot, RoutingSnapshot: row.RoutingSnapshot, ReservedPoints: row.ReservedPoints, Items: []adminvideoservice.TaskItem{}}
	for _, item := range row.Edges.Items {
		mapped := adminvideoservice.TaskItem{ID: item.ID, Ordinal: item.Ordinal, Status: item.Status, Stage: item.Stage, ResultAssetID: item.ResultAssetID, ActualPoints: item.ActualPoints, ProviderCost: item.ProviderCost, ArtifactSnapshot: item.ArtifactSnapshot, Attempts: []adminvideoservice.Attempt{}}
		if item.ErrorCode != nil {
			mapped.ErrorCode = *item.ErrorCode
		}
		if item.ErrorMessage != nil {
			mapped.ErrorMessage = *item.ErrorMessage
		}
		for _, attempt := range item.Edges.Attempts {
			mdl := modelByID[attempt.AccountModelID]
			accID := attempt.ModelAccountID
			if accID <= 0 && mdl != nil {
				accID = mdl.AccountID
			}
			acc := accountByID[accID]
			a := adminvideoservice.Attempt{
				ID:                      attempt.ID,
				ItemID:                  attempt.ItemID,
				AttemptNo:               attempt.AttemptNo,
				AccountModelID:          attempt.AccountModelID,
				ModelAccountID:          accID,
				ModelAccountName:        accountNameOf(acc),
				ModelAccountAdapter:     firstNonEmpty(accountAdapterOf(acc), attempt.ProviderCode),
				AccountModelDisplayName: firstNonEmpty(modelDisplayNameOf(mdl), attempt.ModelCode),
				ProviderCode:            attempt.ProviderCode,
				ModelCode:               attempt.ModelCode,
				Status:                  attempt.Status,
				UsageRaw:                attempt.UsageRaw,
				UsageNormalized:         attempt.UsageNormalized,
				CostSnapshot:            attempt.CostSnapshot,
				ProviderCost:            attempt.ProviderCost,
				StartedAt:               attempt.StartedAt,
				FinishedAt:              attempt.FinishedAt,
			}
			if attempt.ProviderJobID != nil {
				a.ProviderJobID = *attempt.ProviderJobID
			}
			if attempt.ErrorCategory != nil {
				a.ErrorCategory = *attempt.ErrorCategory
			}
			if attempt.ErrorCode != nil {
				a.ErrorCode = *attempt.ErrorCode
			}
			if attempt.ErrorMessage != nil {
				a.ErrorMessage = *attempt.ErrorMessage
			}
			mapped.Attempts = append(mapped.Attempts, a)
		}
		detail.Items = append(detail.Items, mapped)
	}
	return detail, nil
}

func (s *AdminVideoStore) loadVideoTaskAccounts(ctx context.Context, rows []*repoent.VideoTask) (map[int64]*repoent.ModelAccount, map[int64]*repoent.ModelAccountModel, error) {
	modelIDSet := make(map[int]struct{})
	accountIDSet := make(map[int]struct{})
	for _, row := range rows {
		for _, item := range row.Edges.Items {
			for _, att := range item.Edges.Attempts {
				if att.AccountModelID > 0 {
					modelIDSet[int(att.AccountModelID)] = struct{}{}
				}
				if att.ModelAccountID > 0 {
					accountIDSet[int(att.ModelAccountID)] = struct{}{}
				}
			}
		}
	}
	modelByID := make(map[int64]*repoent.ModelAccountModel, len(modelIDSet))
	if len(modelIDSet) > 0 {
		ids := make([]int, 0, len(modelIDSet))
		for id := range modelIDSet {
			ids = append(ids, id)
		}
		models, err := s.client.ModelAccountModel.Query().Where(modelaccountmodel.IDIn(ids...)).All(ctx)
		if err != nil {
			return nil, nil, err
		}
		for _, mdl := range models {
			modelByID[int64(mdl.ID)] = mdl
			if mdl.AccountID > 0 {
				accountIDSet[int(mdl.AccountID)] = struct{}{}
			}
		}
	}
	accountByID := make(map[int64]*repoent.ModelAccount, len(accountIDSet))
	if len(accountIDSet) > 0 {
		ids := make([]int, 0, len(accountIDSet))
		for id := range accountIDSet {
			ids = append(ids, id)
		}
		accounts, err := s.client.ModelAccount.Query().Where(modelaccount.IDIn(ids...)).All(ctx)
		if err != nil {
			return nil, nil, err
		}
		for _, acc := range accounts {
			accountByID[int64(acc.ID)] = acc
		}
	}
	return accountByID, modelByID, nil
}

func mapAdminVideoTaskSummaryWithAccounts(row *repoent.VideoTask, accountByID map[int64]*repoent.ModelAccount, modelByID map[int64]*repoent.ModelAccountModel) adminvideoservice.TaskSummary {
	summary := adminvideoservice.TaskSummary{
		ID:                   row.ID,
		UserID:               row.UserID,
		ProjectID:            row.ProjectID,
		SourceChannel:        row.SourceChannel,
		TaskType:             row.TaskType,
		Prompt:               firstNonEmpty(row.ExecutionPrompt, row.PromptTemplate),
		DurationSeconds:      row.DurationSeconds,
		Resolution:           row.Resolution,
		AspectRatio:          row.AspectRatio,
		GenerateAudio:        row.GenerateAudio,
		RequestedOutputCount: row.RequestedOutputCount,
		SuccessOutputCount:   row.SuccessOutputCount,
		RouteModelID:         row.RouteModelID,
		RouteModelCode:       row.RouteModelCode,
		Status:               row.Status,
		SettlementStatus:     row.SettlementStatus,
		EstimatedPoints:      row.EstimatedPoints,
		ActualPoints:         row.ActualPoints,
		StartedAt:            row.StartedAt,
		FinishedAt:           row.FinishedAt,
		CreatedAt:            row.CreatedAt,
		UpdatedAt:            row.UpdatedAt,
	}
	var chosen *repoent.VideoTaskAttempt
	for _, item := range row.Edges.Items {
		for _, att := range item.Edges.Attempts {
			if chosen == nil || att.Status == "succeeded" || (chosen.Status != "succeeded" && att.AttemptNo >= chosen.AttemptNo) {
				chosen = att
			}
		}
	}
	if chosen != nil {
		mdl := modelByID[chosen.AccountModelID]
		accID := chosen.ModelAccountID
		if accID <= 0 && mdl != nil {
			accID = mdl.AccountID
		}
		acc := accountByID[accID]
		summary.AccountModelID = chosen.AccountModelID
		summary.ModelAccountID = accID
		summary.ModelAccountName = accountNameOf(acc)
		summary.ModelAccountAdapter = firstNonEmpty(accountAdapterOf(acc), chosen.ProviderCode)
		summary.UpstreamModelCode = firstNonEmpty(chosen.ModelCode, modelCodeOf(mdl))
		summary.UpstreamModelDisplayName = firstNonEmpty(modelDisplayNameOf(mdl), summary.UpstreamModelCode)
	}
	return summary
}

func (s *AdminVideoStore) Retry(ctx context.Context, request adminvideoservice.RetryRequest) error {
	switch request.Kind {
	case adminvideoservice.RetryArtifact:
		query := s.client.VideoTaskItem.Update().Where(
			videotaskitem.TaskIDEQ(request.TaskID),
			videotaskitem.Or(
				videotaskitem.StatusIn("artifact_failed", "artifact_retry"),
				videotaskitem.StageEQ("artifact_failed"),
				// Exhausted items went terminal-failed, but the provider URL
				// usually stays valid for hours (Ark 24h, DashScope 24h):
				// operators fixing an allowlist or storage issue within that
				// window can still redrive the download.
				videotaskitem.And(
					videotaskitem.StatusEQ("failed"),
					videotaskitem.ArtifactSnapshotNotNil(),
				),
			),
		)
		if request.ItemID != uuid.Nil {
			query.Where(videotaskitem.IDEQ(request.ItemID))
		}
		count, err := query.SetStatus("artifact_pending").SetStage("artifact").SetNextActionAt(time.Now().UTC()).ClearLeaseOwner().ClearLeaseExpiresAt().Save(ctx)
		if err != nil {
			return err
		}
		if count == 0 {
			return errs.New(404, errs.CodeNotFound, "video task item not found")
		}
		return nil
	case adminvideoservice.RetryDerivative:
		job, err := s.client.MediaProcessingJob.Query().Where(mediaprocessingjob.IDEQ(request.JobID)).Only(ctx)
		if repoent.IsNotFound(err) {
			return errs.New(404, errs.CodeNotFound, "media processing job not found")
		}
		if err != nil {
			return err
		}
		if job.Status != "failed" && job.Status != "retry" {
			return errs.New(409, errs.CodeConflict, "only failed derivative processing can be retried")
		}
		_, err = job.Update().SetStatus("pending").SetNextRetryAt(time.Now().UTC()).ClearErrorCode().ClearErrorMessage().ClearLeaseOwner().ClearLeaseExpiresAt().Save(ctx)
		return err
	case adminvideoservice.RetrySettlement:
		return s.retrySettlement(ctx, request.TaskID)
	default:
		return errs.BadRequest("unsupported video recovery kind")
	}
}

func (s *AdminVideoStore) retrySettlement(ctx context.Context, taskID uuid.UUID) error {
	_, err := withSerializableTx(ctx, s.client, func(tx *repoent.Tx) (struct{}, error) {
		task, err := tx.VideoTask.Query().Where(videotask.IDEQ(taskID), videotask.DeletedAtIsNil()).WithItems().Only(ctx)
		if repoent.IsNotFound(err) {
			return struct{}{}, errs.New(404, errs.CodeNotFound, "video task not found")
		}
		if err != nil {
			return struct{}{}, err
		}
		if task.SettlementStatus == "finalized" {
			return struct{}{}, errs.New(409, errs.CodeConflict, "video task settlement is already finalized")
		}
		if len(task.Edges.Items) == 0 {
			return struct{}{}, errs.New(409, errs.CodeConflict, "video task has no result items to settle")
		}
		terminal := map[string]bool{"succeeded": true, "failed": true, "cancelled": true}
		for _, item := range task.Edges.Items {
			if !terminal[item.Status] {
				return struct{}{}, errs.New(409, errs.CodeConflict, "video task is still running and cannot be settled manually")
			}
		}
		now := time.Now().UTC()
		_, err = tx.VideoTaskItem.Update().Where(videotaskitem.TaskIDEQ(taskID)).SetNextActionAt(now).ClearLeaseOwner().ClearLeaseExpiresAt().Save(ctx)
		return struct{}{}, err
	})
	return err
}

func (s *AdminVideoStore) GetMediaPolicy(ctx context.Context) (adminvideoservice.MediaPolicy, error) {
	row, err := s.client.ConfigItem.Query().Where(configitem.ConfigCategoryEQ(mediaPolicyCategory), configitem.ConfigKeyEQ(mediaPolicyKey), configitem.ScopeEQ("global")).Only(ctx)
	if repoent.IsNotFound(err) {
		return adminvideoservice.DefaultMediaPolicy(), nil
	}
	if err != nil {
		return adminvideoservice.MediaPolicy{}, err
	}
	payload, err := json.Marshal(row.ConfigValue)
	if err != nil {
		return adminvideoservice.MediaPolicy{}, err
	}
	var policy adminvideoservice.MediaPolicy
	if err := json.Unmarshal(payload, &policy); err != nil {
		return adminvideoservice.MediaPolicy{}, err
	}
	policy.Version = row.Version
	return policy, nil
}

func (s *AdminVideoStore) SaveMediaPolicy(ctx context.Context, policy adminvideoservice.MediaPolicy, updatedBy int64) (adminvideoservice.MediaPolicy, error) {
	payload, err := json.Marshal(policy)
	if err != nil {
		return adminvideoservice.MediaPolicy{}, err
	}
	value := map[string]any{}
	if err := json.Unmarshal(payload, &value); err != nil {
		return adminvideoservice.MediaPolicy{}, err
	}
	delete(value, "version")
	now := time.Now().UTC()
	row, err := s.client.ConfigItem.Query().Where(configitem.ConfigCategoryEQ(mediaPolicyCategory), configitem.ConfigKeyEQ(mediaPolicyKey), configitem.ScopeEQ("global")).Only(ctx)
	if repoent.IsNotFound(err) {
		_, err = s.client.ConfigItem.Create().SetConfigCategory(mediaPolicyCategory).SetConfigKey(mediaPolicyKey).SetScope("global").SetConfigValue(value).SetVersion(policy.Version).SetUpdatedBy(updatedBy).SetUpdatedAt(now).Save(ctx)
		return policy, err
	}
	if err != nil {
		return adminvideoservice.MediaPolicy{}, err
	}
	if row.Version+1 != policy.Version {
		return adminvideoservice.MediaPolicy{}, errs.New(409, errs.CodeConflict, "media policy version conflict")
	}
	_, err = row.Update().SetConfigValue(value).SetVersion(policy.Version).SetUpdatedBy(updatedBy).SetUpdatedAt(now).Save(ctx)
	return policy, err
}

func (s *AdminVideoStore) Readiness(ctx context.Context, now time.Time) (adminvideoservice.ReadinessSnapshot, error) {
	snapshot, err := s.Snapshot(ctx)
	if err != nil {
		return adminvideoservice.ReadinessSnapshot{}, err
	}
	result := adminvideoservice.ReadinessSnapshot{}
	for _, route := range snapshot.Routes {
		if !route.Enabled {
			continue
		}
		result.EnabledVideoRoutes++
		if route.CandidateCount == 0 {
			result.RoutesMissingCandidate++
		}
	}
	artifact, err := s.client.VideoTaskItem.Query().Where(videotaskitem.StatusIn("artifact_pending", "artifact_failed", "artifact_retry")).Count(ctx)
	if err != nil {
		return result, err
	}
	derivative, err := s.client.MediaProcessingJob.Query().
		Where(
			mediaprocessingjob.StatusIn("pending", "retry", "failed"),
			mediaprocessingjob.HasAssetWith(mediaasset.DeletedAtIsNil()),
		).
		Count(ctx)
	if err != nil {
		return result, err
	}
	settlement, err := s.client.VideoTask.Query().Where(videotask.SettlementStatusIn("reserved", "pending", "refund_pending"), videotask.UpdatedAtLT(now.Add(-10*time.Minute)), videotask.DeletedAtIsNil()).Count(ctx)
	if err != nil {
		return result, err
	}
	result.ArtifactBacklog, result.DerivativeBacklog, result.SettlementBacklog = artifact, derivative, settlement
	return result, nil
}

func (s *AdminVideoStore) ClearFailedMediaProcessingJobs(ctx context.Context) (int, error) {
	cleared, err := s.client.MediaProcessingJob.Delete().
		Where(mediaprocessingjob.StatusEQ("failed")).
		Exec(ctx)
	if err != nil {
		return 0, err
	}
	return cleared, nil
}
