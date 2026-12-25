package db

import (
	"context"
	"fmt"

	repoent "github.com/fatballfish/pic-gallery/internal/repository/ent"
)

type retiredSoftDeleteUniqueTarget struct {
	table      string
	index      string
	constraint string
}

var retiredSoftDeleteUniqueTargets = []retiredSoftDeleteUniqueTarget{
	{table: "model_account_models", index: "modelaccountmodel_account_id_model_code", constraint: "model_account_models_account_id_model_code_key"},
	{table: "route_models", index: "routemodel_code", constraint: "route_models_code_key"},
	{table: "route_model_groups", index: "routemodelgroup_code", constraint: "route_model_groups_code_key"},
	{table: "route_model_candidates", index: "routemodelcandidate_route_model_id_account_model_id", constraint: "route_model_candidates_route_model_id_account_model_id_key"},
	{table: "route_model_prices", index: "routemodelprice_route_model_id_task_type_base_resolution", constraint: "route_model_prices_route_model_id_task_type_base_resolution_key"},
	{table: "text_models", index: "textmodel_account_id_model_code", constraint: "text_models_account_id_model_code_key"},
	{table: "video_model_capabilities", index: "videomodelcapability_account_model_id", constraint: "video_model_capabilities_account_model_id_key"},
	{table: "video_model_rate_cards", index: "videomodelratecard_account_model_id_rate_version", constraint: "video_model_rate_cards_account_model_id_rate_version_key"},
	{table: "video_route_configs", index: "videorouteconfig_route_model_id", constraint: "video_route_configs_route_model_id_key"},
}

// RetireSoftDeletedConfigLegacyUniqueness removes legacy unconditional unique
// constraints/indexes on soft-deleted model, route, video, and text configuration
// tables after Ent Schema.Create installs their partial `WHERE deleted_at IS NULL`
// replacements. Ent Schema.Create does not drop removed indexes automatically.
func RetireSoftDeletedConfigLegacyUniqueness(ctx context.Context, client *repoent.Client) error {
	if client == nil {
		return fmt.Errorf("soft-delete config uniqueness migration client is required")
	}
	dialectName := client.DialectName()
	switch dialectName {
	case "postgres", "sqlite3":
	default:
		return fmt.Errorf("unsupported soft-delete config uniqueness migration dialect %q", dialectName)
	}
	for _, target := range retiredSoftDeleteUniqueTargets {
		target := target
		_, err := runLegacyStorageIdentityBatchWithRetry(ctx, func() (int, error) {
			if dialectName == "postgres" && target.constraint != "" {
				dropConstraintSQL := fmt.Sprintf("ALTER TABLE IF EXISTS %s DROP CONSTRAINT IF EXISTS %s", target.table, target.constraint)
				if err := client.ExecRaw(ctx, dropConstraintSQL); err != nil {
					return 0, err
				}
			}
			dropIndexSQL := fmt.Sprintf("DROP INDEX IF EXISTS %s", target.index)
			return 0, client.ExecRaw(ctx, dropIndexSQL)
		})
		if err != nil {
			return fmt.Errorf("retire legacy unique index %s on %s: %w", target.index, target.table, err)
		}
	}
	return nil
}
