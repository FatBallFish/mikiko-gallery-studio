package entstore

import (
	"testing"
	"time"

	"github.com/google/uuid"

	domainadmincallrecord "github.com/fatballfish/pic-gallery/internal/domain/admincallrecord"
	"github.com/fatballfish/pic-gallery/internal/service/modelhealth"
)

func TestModelHealthStoreAggregatesModelsAndResolvesAccounts(t *testing.T) {
	client, videoStore := openAdminVideoTestStore(t, "model-health-and-accounts")
	ctx := t.Context()
	now := time.Date(2026, 12, 26, 20, 30, 0, 0, time.UTC)

	imgAcc, err := client.ModelAccount.Create().
		SetName("[GAsic] Image 专线").
		SetAdapterType("openai_compatible").
		SetAuthType("api_key").
		SetBaseURL("https://img.example.invalid").
		SetStatus("enabled").
		Save(ctx)
	if err != nil {
		t.Fatal(err)
	}
	imgMdl, err := client.ModelAccountModel.Create().
		SetAccountID(int64(imgAcc.ID)).
		SetModelCode("gpt-image-2.5").
		SetDisplayName("GPT Image 2.5").
		SetEnabled(true).
		SetExtra(map[string]any{"media_type": "image"}).
		Save(ctx)
	if err != nil {
		t.Fatal(err)
	}
	idleMdl, err := client.ModelAccountModel.Create().
		SetAccountID(int64(imgAcc.ID)).
		SetModelCode("gpt-image-idle").
		SetDisplayName("GPT Image Idle").
		SetEnabled(true).
		SetExtra(map[string]any{"media_type": "image"}).
		Save(ctx)
	if err != nil {
		t.Fatal(err)
	}

	// 4 succeeded + 1 failed => 20% error rate => degraded (yellow)
	for i := 0; i < 5; i++ {
		status := "succeeded"
		var errCode *string
		attStatus := "succeeded"
		attErr := ""
		if i == 4 {
			status = "failed"
			c := "UPSTREAM_UNAVAILABLE"
			errCode = &c
			attStatus = "failed"
			attErr = c
		}
		createdAt := now.Add(-10*time.Minute + time.Duration(i)*10*time.Second)
		create := client.ImageTask.Create().
			SetID(uuid.New()).
			SetUserID(7).
			SetSourceChannel("web").
			SetTaskType("text_to_image").
			SetStatus(status).
			SetPrompt("cat").
			SetRouteModelCode("gpt-image-2.5").
			SetAbstractModel("gpt-image-2.5").
			SetAccountModelID(int64(imgMdl.ID)).
			SetModelAccountID(int64(imgAcc.ID)).
			SetUpstreamModelCode("gpt-image-2.5").
			SetBaseResolution("1k").
			SetQuality("auto").
			SetCreatedAt(createdAt).
			SetUpdatedAt(createdAt).
			SetProviderTrace(map[string]any{
				"provider": "openai_compatible",
				"attempts": []map[string]any{{
					"provider":         "openai_compatible",
					"adapter_type":     "openai_compatible",
					"account_model_id": int64(imgMdl.ID),
					"model_account_id": int64(imgAcc.ID),
					"model_code":       "gpt-image-2.5",
					"status":           attStatus,
					"error_code":       attErr,
					"started_at":       createdAt.Format(time.RFC3339),
				}},
			})
		if errCode != nil {
			create.SetErrorCode(*errCode)
		}
		if _, err := create.Save(ctx); err != nil {
			t.Fatal(err)
		}
	}

	// Verify AdminCallRecordStore resolves account name and model display name
	callPage, err := NewAdminCallRecordStore(client).ListCallRecords(ctx, domainadmincallrecord.ListRequest{Page: 1, PageSize: 10})
	if err != nil {
		t.Fatal(err)
	}
	if len(callPage.Items) != 5 {
		t.Fatalf("expected 5 call records, got %d", len(callPage.Items))
	}
	firstRec := callPage.Items[0]
	if firstRec.ModelAccountName != "[GAsic] Image 专线" || firstRec.AccountModelDisplayName != "GPT Image 2.5" {
		t.Fatalf("expected resolved account & model names on call record, got account=%q model=%q", firstRec.ModelAccountName, firstRec.AccountModelDisplayName)
	}
	if len(firstRec.Attempts) == 0 || firstRec.Attempts[0].ModelAccountName != "[GAsic] Image 专线" {
		t.Fatalf("expected resolved account name on call record attempt, got %+v", firstRec.Attempts)
	}

	// Verify ModelHealthService report
	healthSvc := modelhealth.NewService(NewModelHealthStore(client), func() time.Time { return now })
	report, err := healthSvc.Query(ctx, modelhealth.QueryRequest{
		Window:        "60m",
		BucketMinutes: 5,
		Dimension:     modelhealth.DimensionAccountModel,
		MediaType:     modelhealth.MediaTypeAll,
	})
	if err != nil {
		t.Fatal(err)
	}
	if report.Summary.TotalModels != 2 || report.Summary.DegradedModels != 1 || report.Summary.NoDataModels != 1 {
		t.Fatalf("unexpected model health summary: %+v", report.Summary)
	}
	if report.Models[0].AccountName != "[GAsic] Image 专线" || report.Models[0].Status != modelhealth.StatusDegraded || report.Models[0].ErrorRate != 20 {
		t.Fatalf("unexpected degraded model entry: %+v", report.Models[0])
	}
	if report.Models[1].ModelCode != idleMdl.ModelCode || report.Models[1].Status != modelhealth.StatusNoData {
		t.Fatalf("unexpected idle model entry: %+v", report.Models[1])
	}

	// Verify ClearFailedMediaProcessingJobs clears only failed jobs
	project, err := client.Project.Create().SetUserID(7).SetName("P1").SetNameKey("p1").Save(ctx)
	if err != nil {
		t.Fatal(err)
	}
	asset, err := client.MediaAsset.Create().
		SetUserID(7).
		SetProjectID(project.ID).
		SetMediaType("image").
		SetSourceType("generated").
		SetName("a.png").
		SetNameKey("a.png").
		SetStorageDriver("s3").
		SetObjectKey("k/a.png").
		SetMimeType("image/png").
		SetFileSizeBytes(10).
		SetStatus("processing_failed").
		Save(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := client.MediaProcessingJob.Create().SetAssetID(asset.ID).SetJobType("probe").SetTransformVersion(1).SetStatus("failed").Save(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := client.MediaProcessingJob.Create().SetAssetID(asset.ID).SetJobType("thumb").SetTransformVersion(1).SetStatus("succeeded").Save(ctx); err != nil {
		t.Fatal(err)
	}
	cleared, err := videoStore.ClearFailedMediaProcessingJobs(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if cleared != 1 {
		t.Fatalf("expected 1 failed media job cleared, got %d", cleared)
	}
	readiness, err := videoStore.Readiness(ctx, now)
	if err != nil {
		t.Fatal(err)
	}
	if readiness.DerivativeBacklog != 0 {
		t.Fatalf("expected 0 derivative backlog after clearing failed jobs, got %d", readiness.DerivativeBacklog)
	}
}
