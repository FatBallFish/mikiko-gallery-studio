package db

import (
	"context"
	"testing"
	"time"

	repoent "github.com/fatballfish/pic-gallery/internal/repository/ent"
)

func TestRetireSoftDeletedConfigLegacyUniquenessAllowsRecreateAfterSoftDelete(t *testing.T) {
	ctx := context.Background()
	client, err := Open("file:soft-delete-config-uniqueness?mode=memory&cache=shared&_fk=1")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	defer func() { _ = client.Close() }()

	if err := client.Schema.Create(ctx); err != nil {
		t.Fatalf("create schema: %v", err)
	}

	// Simulate an upgraded database that still carries the legacy unconditional unique indexes.
	legacyIndexes := []string{
		`CREATE UNIQUE INDEX modelaccountmodel_account_id_model_code ON model_account_models (account_id, model_code)`,
		`CREATE UNIQUE INDEX routemodel_code ON route_models (code)`,
		`CREATE UNIQUE INDEX textmodel_account_id_model_code ON text_models (account_id, model_code)`,
		`CREATE UNIQUE INDEX videomodelcapability_account_model_id ON video_model_capabilities (account_model_id)`,
	}
	for _, stmt := range legacyIndexes {
		if err := client.ExecRaw(ctx, stmt); err != nil {
			t.Fatalf("create simulated legacy index (%s): %v", stmt, err)
		}
	}

	now := time.Now().UTC()
	first, err := client.ModelAccountModel.Create().
		SetAccountID(7).
		SetModelCode("wan3.0-video").
		SetDisplayName("万相3.0（旧）").
		SetEnabled(false).
		SetDeletedAt(now).
		Save(ctx)
	if err != nil {
		t.Fatalf("seed soft-deleted model_account_model: %v", err)
	}

	// Before running RetireSoftDeletedConfigLegacyUniqueness, legacy index blocks recreating wan3.0-video.
	if _, err := client.ModelAccountModel.Create().
		SetAccountID(7).
		SetModelCode("wan3.0-video").
		SetDisplayName("万相3.0（新）").
		SetEnabled(true).
		Save(ctx); !repoent.IsConstraintError(err) {
		t.Fatalf("expected legacy unconditional index to reject recreate before migration, got err=%v", err)
	}

	// Run the migration twice to verify idempotency.
	if err := RetireSoftDeletedConfigLegacyUniqueness(ctx, client); err != nil {
		t.Fatalf("first RetireSoftDeletedConfigLegacyUniqueness: %v", err)
	}
	if err := RetireSoftDeletedConfigLegacyUniqueness(ctx, client); err != nil {
		t.Fatalf("second RetireSoftDeletedConfigLegacyUniqueness: %v", err)
	}

	// Recreating wan3.0-video after soft-delete now succeeds with a fresh ID while preserving tombstone row.
	second, err := client.ModelAccountModel.Create().
		SetAccountID(7).
		SetModelCode("wan3.0-video").
		SetDisplayName("万相3.0（新）").
		SetEnabled(true).
		Save(ctx)
	if err != nil {
		t.Fatalf("recreate wan3.0-video after migration: %v", err)
	}
	if second.ID == first.ID {
		t.Fatalf("expected fresh row ID, got %d", second.ID)
	}

	// Creating a duplicate ACTIVE wan3.0-video on the same account is still strictly rejected!
	if _, err := client.ModelAccountModel.Create().
		SetAccountID(7).
		SetModelCode("wan3.0-video").
		SetDisplayName("万相3.0（重复激活）").
		SetEnabled(true).
		Save(ctx); !repoent.IsConstraintError(err) {
		t.Fatalf("expected partial unique index to reject duplicate active model, got err=%v", err)
	}
}
