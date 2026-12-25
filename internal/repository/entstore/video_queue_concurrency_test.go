package entstore

import (
	"fmt"
	"testing"
	"time"

	"github.com/google/uuid"

	domainvideo "github.com/fatballfish/pic-gallery/internal/domain/video"
	"github.com/fatballfish/pic-gallery/internal/repository/ent/videoprovidercostrule"
	billingservice "github.com/fatballfish/pic-gallery/internal/service/billing"
	videotaskservice "github.com/fatballfish/pic-gallery/internal/service/videotask"
	worker "github.com/fatballfish/pic-gallery/internal/worker/video"
)

func TestVideoClaimDueQueuesExcessTasksAndSupportsQueuedCancelWithRefund(t *testing.T) {
	ctx, client := openVideoTaskStoreTestClient(t, "video-queue-concurrency-and-cancel")
	billing := NewBillingStore(client, 5)
	store := NewVideoTaskStore(client, billing)
	now := time.Date(2026, 12, 25, 0, 30, 0, 0, time.UTC)

	const userID int64 = 9801
	if _, err := billing.Adjust(ctx, billingservice.AdjustStoreRequest{UserID: userID, ChangePoints: "100.00000", Reason: "seed"}); err != nil {
		t.Fatalf("seed balance: %v", err)
	}
	exists, err := client.VideoProviderCostRule.Query().Where(videoprovidercostrule.AccountModelIDEQ(22), videoprovidercostrule.RuleVersionEQ(1)).Exist(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !exists {
		if _, err := client.VideoProviderCostRule.Create().SetAccountModelID(22).SetBillingMode("output_second").SetRuleVersion(1).
			SetCurrency("CNY").SetRatesJSON(map[string]any{"combinations": []any{map[string]any{
			"task_type": "text_to_video", "resolution": "720p", "audio_mode": "silent", "duration_seconds": 5, "cost_cny": "0.50000",
		}}}).SetValidationStatus("verified").SetEffectiveAt(time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)).SetEnabled(true).Save(ctx); err != nil {
			t.Fatal(err)
		}
	}
	project := mustCreateVideoTaskProject(t, ctx, client, userID)

	createTask := func(idx int) (uuid.UUID, uuid.UUID) {
		taskID, itemID := uuid.New(), uuid.New()
		_, _, createErr := store.Create(ctx, videotaskservice.CreateRecord{
			Task: videotaskservice.Task{
				ID: taskID, UserID: userID, ProjectID: project.ID, SourceChannel: "web",
				TaskType: "text_to_video", Status: domainvideo.TaskStatusQueued, ProgressStage: "queued",
				PromptTemplate: "镜头运动", ExecutionPrompt: "镜头运动", RouteModelID: 7, RouteModelCode: "cinema",
				DurationSeconds: 5, Resolution: "720p", AspectRatio: "16:9", RequestedOutputCount: 1,
				EstimatedPoints: "10.00000", ReservedPoints: "10.00000", SettlementStatus: "reserved",
				PricingSnapshot: map[string]any{"schema_version": 2, "unit_points": "10.00000"},
				RoutingSnapshot: map[string]any{
					"route_candidate_id": 11, "account_model_id": 22, "model_account_id": 33,
					"provider_code": "bailian", "model_code": "happywan",
				},
				IdempotencyKey: fmt.Sprintf("batch-idem-%d", idx), RequestFingerprint: fmt.Sprintf("batch-fp-%d", idx),
				Items: []videotaskservice.Item{{ID: itemID, Ordinal: 0, Status: domainvideo.ItemStateQueued, Stage: "queued", Version: 1}},
			},
			ReservePoints: "10.00000", ReserveReason: "reserve video batch",
		})
		if createErr != nil {
			t.Fatalf("create video task %d: %v", idx, createErr)
		}
		time.Sleep(2 * time.Millisecond)
		return taskID, itemID
	}

	task1, item1 := createTask(1)
	_, item2 := createTask(2)
	task3, _ := createTask(3)
	_, item4 := createTask(4)

	// 4 tasks * 10.00000 = 40.00000 frozen, 60.00000 available.
	balBefore, err := billing.GetBalance(ctx, userID)
	if err != nil || balBefore.AvailablePoints != "60.00000" || balBefore.FrozenPoints != "40.00000" {
		t.Fatalf("unexpected reserved balance: %#v err=%v", balBefore, err)
	}

	// With MaxActiveItems=2, worker claims & submits task1 and task2.
	claim1, ok, err := store.ClaimDue(ctx, worker.ClaimRequest{Owner: "video-w1", Now: now, LeaseTTL: 30 * time.Second, MaxActiveItems: 2})
	if err != nil || !ok || claim1.ID != item1.String() {
		t.Fatalf("claim1 = (%#v, %v, %v), want item1=%s", claim1, ok, err, item1)
	}
	prep1, err := store.PrepareAttempt(ctx, worker.PrepareAttemptRequest{
		ItemID: claim1.ID, Owner: "video-w1", ExpectedVersion: claim1.Version,
		AttemptID: uuid.NewString(), ProviderIdempotencyKey: "idem-1",
	})
	if err != nil {
		t.Fatalf("PrepareAttempt 1: %v", err)
	}
	pollDue := now.Add(5 * time.Second)
	if _, err := store.ApplyStep(ctx, worker.ApplyStepRequest{
		ItemID: prep1.ID, Owner: "video-w1", ExpectedVersion: prep1.Version,
		Target: domainvideo.ItemStateProviderQueued, ProviderJobID: "job-1", AttemptStatus: "provider_queued", NextActionAt: &pollDue,
	}); err != nil {
		t.Fatalf("ApplyStep 1: %v", err)
	}

	gotTask1, err := store.Get(ctx, userID, task1)
	if err != nil || gotTask1.StartedAt == nil || gotTask1.Status != domainvideo.TaskStatusRunning {
		t.Fatalf("expected task1 running with StartedAt set, got %#v err=%v", gotTask1, err)
	}

	claim2, ok, err := store.ClaimDue(ctx, worker.ClaimRequest{Owner: "video-w2", Now: now.Add(time.Second), LeaseTTL: 30 * time.Second, MaxActiveItems: 2})
	if err != nil || !ok || claim2.ID != item2.String() {
		t.Fatalf("claim2 = (%#v, %v, %v), want item2=%s", claim2, ok, err, item2)
	}
	prep2, err := store.PrepareAttempt(ctx, worker.PrepareAttemptRequest{
		ItemID: claim2.ID, Owner: "video-w2", ExpectedVersion: claim2.Version,
		AttemptID: uuid.NewString(), ProviderIdempotencyKey: "idem-2",
	})
	if err != nil {
		t.Fatalf("PrepareAttempt 2: %v", err)
	}
	if _, err := store.ApplyStep(ctx, worker.ApplyStepRequest{
		ItemID: prep2.ID, Owner: "video-w2", ExpectedVersion: prep2.Version,
		Target: domainvideo.ItemStateProviderQueued, ProviderJobID: "job-2", AttemptStatus: "provider_queued", NextActionAt: &pollDue,
	}); err != nil {
		t.Fatalf("ApplyStep 2: %v", err)
	}

	// Platform concurrency (2) is now full: task3 and task4 MUST remain queued and NOT be claimed!
	if extra, claimed, claimErr := store.ClaimDue(ctx, worker.ClaimRequest{Owner: "video-w1", Now: now.Add(2 * time.Second), LeaseTTL: 30 * time.Second, MaxActiveItems: 2}); claimErr != nil || claimed {
		t.Fatalf("expected queued tasks to wait when MaxActiveItems=2 is full, got claimed=%v item=%#v err=%v", claimed, extra, claimErr)
	}
	gotTask3Before, err := store.Get(ctx, userID, task3)
	if err != nil || gotTask3Before.Status != domainvideo.TaskStatusQueued || gotTask3Before.StartedAt != nil {
		t.Fatalf("task3 must remain queued with nil StartedAt while waiting, got %#v err=%v", gotTask3Before, err)
	}

	// Polling due in-flight task1 at pollDue MUST NOT be blocked by MaxActiveItems=2!
	pollClaim, ok, err := store.ClaimDue(ctx, worker.ClaimRequest{Owner: "video-w1", Now: pollDue, LeaseTTL: 30 * time.Second, MaxActiveItems: 2})
	if err != nil || !ok || pollClaim.ID != item1.String() {
		t.Fatalf("in-flight polling must not be blocked by concurrency limit: claim=%#v ok=%v err=%v", pollClaim, ok, err)
	}
	if err := store.ReleaseLease(ctx, worker.LeaseRef{ItemID: pollClaim.ID, Owner: "video-w1"}); err != nil {
		t.Fatalf("ReleaseLease: %v", err)
	}

	// User cancels task3 while it is still queued: immediate transition to cancelled + 100% wallet refund!
	cancelledTask3, err := store.RequestCancel(ctx, userID, task3, "cancel-queued-task3")
	if err != nil {
		t.Fatalf("RequestCancel queued task3: %v", err)
	}
	if cancelledTask3.Status != domainvideo.TaskStatusCancelled || cancelledTask3.ProgressStage != "cancelled" || cancelledTask3.SettlementStatus != "finalized" || cancelledTask3.ActualPoints != "0.00000" {
		t.Fatalf("expected immediate finalized cancellation for queued task3, got %#v", cancelledTask3)
	}
	balAfterCancel, err := billing.GetBalance(ctx, userID)
	if err != nil || balAfterCancel.AvailablePoints != "70.00000" || balAfterCancel.FrozenPoints != "30.00000" {
		t.Fatalf("expected 10.00000 refunded on queued cancel, got %#v err=%v", balAfterCancel, err)
	}

	// Once task1 finishes, active count drops from 2 to 1, allowing queued task4 to be claimed!
	later := pollDue.Add(10 * time.Second)
	finishClaim, ok, err := store.ClaimDue(ctx, worker.ClaimRequest{Owner: "video-w1", Now: later, LeaseTTL: 30 * time.Second, MaxActiveItems: 2})
	if err != nil || !ok || finishClaim.ID != item1.String() {
		t.Fatalf("claim item1 to finish: %#v ok=%v err=%v", finishClaim, ok, err)
	}
	if _, err := store.ApplyStep(ctx, worker.ApplyStepRequest{
		ItemID: finishClaim.ID, Owner: "video-w1", ExpectedVersion: finishClaim.Version,
		Target: domainvideo.ItemStateFailed, AttemptStatus: "failed", ErrorCode: "provider_failed", ErrorMessage: "boom",
	}); err != nil {
		t.Fatalf("finish item1: %v", err)
	}
	settleClaim, ok, err := store.ClaimDue(ctx, worker.ClaimRequest{Owner: "video-w1", Now: later.Add(time.Second), LeaseTTL: 30 * time.Second, MaxActiveItems: 2})
	if err != nil || !ok || !settleClaim.NeedsSettlement {
		t.Fatalf("expected settlement claim for task1, got %#v ok=%v err=%v", settleClaim, ok, err)
	}
	if _, err := store.FinalizeTask(ctx, worker.FinalizeRequest{
		TaskID: task1.String(), Status: domainvideo.TaskStatusFailed, SuccessOutputCount: 0, ActualPoints: "0.00000", ReservedPoints: "10.00000",
	}); err != nil {
		t.Fatalf("FinalizeTask 1: %v", err)
	}
	if err := store.ReleaseLease(ctx, worker.LeaseRef{ItemID: settleClaim.ID, Owner: "video-w1"}); err != nil {
		t.Fatalf("ReleaseLease settle: %v", err)
	}

	// item2 is also due at pollDue, so Pass 1 prioritizes polling item2 first; while w2 polls item2, w1 claims queued item4!
	poll2, ok, err := store.ClaimDue(ctx, worker.ClaimRequest{Owner: "video-w2", Now: later.Add(2 * time.Second), LeaseTTL: 30 * time.Second, MaxActiveItems: 2})
	if err != nil || !ok || poll2.ID != item2.String() {
		t.Fatalf("expected due item2 poll first, got %#v ok=%v err=%v", poll2, ok, err)
	}
	claim4, ok, err := store.ClaimDue(ctx, worker.ClaimRequest{Owner: "video-w1", Now: later.Add(2 * time.Second), LeaseTTL: 30 * time.Second, MaxActiveItems: 2})
	if err != nil || !ok || claim4.ID != item4.String() {
		t.Fatalf("expected queued task4 (%s) to be claimed after slot freed, got %#v ok=%v err=%v", item4, claim4, ok, err)
	}
}
