package imagetask_test

import (
	"context"
	"testing"
	"time"

	domainimagetask "github.com/fatballfish/pic-gallery/internal/domain/imagetask"
	"github.com/fatballfish/pic-gallery/internal/provider"
	billingservice "github.com/fatballfish/pic-gallery/internal/service/billing"
	"github.com/fatballfish/pic-gallery/internal/service/imagetask"
	"github.com/fatballfish/pic-gallery/pkg/errs"
)

func TestCancelQueuedImageTaskRefundsReservedPointsAndPreventsWorkerClaim(t *testing.T) {
	ctx := context.Background()
	cfg := taskTestConfig()
	store := imagetask.NewMemoryStore()
	billing := billingservice.NewService(cfg.Billing)
	const userID int64 = 701
	seedBalance(t, billing, userID, "100.00000")

	providers := map[string]provider.ImageProvider{
		"openrouter": fakeProvider{generateFunc: func(context.Context, provider.ImageRequest) (provider.ImageResponse, error) {
			return provider.ImageResponse{Data: []provider.ImageResult{{URL: "https://cdn.example.com/ok.png"}}}, nil
		}},
	}
	svc := imagetask.NewServiceWithProvidersStoreAssetsAndBilling(cfg, providers, store, nil, billing)

	initialBal, err := billing.GetBalance(ctx, userID, "1.00000")
	if err != nil {
		t.Fatalf("GetBalance initial: %v", err)
	}

	created, err := svc.CreateTask(ctx, domainimagetask.CreateRequest{
		UserID:           userID,
		AbstractModel:    "plus",
		TaskType:         string(provider.TaskTypeTextToImage),
		Prompt:           "清晨柔和侧光下的一滴金黄色血浆",
		SizeMode:         "ratio",
		AspectRatio:      "1:1",
		BaseResolution:   "1k",
		Quality:          "auto",
		OutputFormat:     "png",
		OutputImageCount: 1,
	})
	if err != nil {
		t.Fatalf("CreateTask: %v", err)
	}
	if created.Status != domainimagetask.StatusQueued || created.StartedAt != nil {
		t.Fatalf("expected queued task with nil StartedAt, got status=%s started_at=%v", created.Status, created.StartedAt)
	}

	reservedBal, err := billing.GetBalance(ctx, userID, "1.00000")
	if err != nil {
		t.Fatalf("GetBalance after reserve: %v", err)
	}
	if reservedBal.FrozenPoints == "0.00000" || reservedBal.AvailablePoints == initialBal.AvailablePoints {
		t.Fatalf("expected reserved points to be held, got balance=%#v", reservedBal)
	}

	cancelled, err := svc.CancelTask(ctx, userID, created.ID)
	if err != nil {
		t.Fatalf("CancelTask: %v", err)
	}
	if cancelled.Status != domainimagetask.StatusCancelled || cancelled.ProgressStage != domainimagetask.ProgressStageCancelled {
		t.Fatalf("unexpected cancelled task state: %#v", cancelled)
	}
	if cancelled.ActualPoints != "0.00000" || cancelled.FinishedAt == nil {
		t.Fatalf("expected zero actual points and FinishedAt set, got actual=%s finished_at=%v", cancelled.ActualPoints, cancelled.FinishedAt)
	}

	again, err := svc.CancelTask(ctx, userID, created.ID)
	if err != nil || again.Status != domainimagetask.StatusCancelled {
		t.Fatalf("idempotent CancelTask = (%#v, %v)", again, err)
	}

	refundedBal, err := billing.GetBalance(ctx, userID, "1.00000")
	if err != nil {
		t.Fatalf("GetBalance after cancel: %v", err)
	}
	if refundedBal.AvailablePoints != initialBal.AvailablePoints || refundedBal.FrozenPoints != "0.00000" {
		t.Fatalf("expected 100%% reserved points refund, initial=%#v after=%#v", initialBal, refundedBal)
	}

	if _, claimed, claimErr := svc.AcquireNextTask(ctx, "worker-1", 30*time.Second); claimErr != nil || claimed {
		t.Fatalf("cancelled task must not be claimed: claimed=%v err=%v", claimed, claimErr)
	}
}

func TestCancelAlreadySubmittedImageTaskReturnsConflict(t *testing.T) {
	ctx := context.Background()
	store := imagetask.NewMemoryStore()
	svc := imagetask.NewServiceWithProvidersStoreAssetsAndBilling(taskTestConfig(), map[string]provider.ImageProvider{}, store, nil, nil)

	now := time.Now().UTC()
	task := domainimagetask.Task{
		ID:                "in-flight-upstream-task",
		UserID:            88,
		Status:            domainimagetask.StatusRunning,
		StartedAt:         &now,
		UpstreamStartedAt: &now,
		EstimatedPoints:   "10.00000",
	}
	if err := store.Save(ctx, task); err != nil {
		t.Fatalf("store.Save: %v", err)
	}

	_, err := svc.CancelTask(ctx, 88, task.ID)
	if err == nil {
		t.Fatal("expected conflict when upstream submission already started")
	}
	appErr, ok := err.(*errs.Error)
	if !ok || appErr.StatusCode != 409 || appErr.Code != "IMAGE_TASK_NOT_CANCELLABLE" {
		t.Fatalf("unexpected error: %#v", err)
	}
}
