package modelhealth

import (
	"context"
	"testing"
	"time"
)

type captureStore struct {
	got NormalizedQuery
}

func (s *captureStore) QueryModelHealth(_ context.Context, req NormalizedQuery) (Report, error) {
	s.got = req
	return Report{
		GeneratedAt:   req.Now,
		From:          req.From,
		To:            req.To,
		Window:        req.Window,
		BucketMinutes: req.BucketMinutes,
		BucketCount:   req.BucketCount,
		BucketStarts:  req.BucketStarts,
		Dimension:     req.Dimension,
		MediaType:     req.MediaType,
	}, nil
}

func TestClassifyHealthThresholds(t *testing.T) {
	tests := []struct {
		name       string
		total      int
		failed     int
		wantStatus HealthStatus
		wantRate   float64
	}{
		{name: "no requests -> no_data", total: 0, failed: 0, wantStatus: StatusNoData, wantRate: 0},
		{name: "all success -> healthy", total: 10, failed: 0, wantStatus: StatusHealthy, wantRate: 0},
		{name: "10% error -> degraded", total: 10, failed: 1, wantStatus: StatusDegraded, wantRate: 10},
		{name: "exact 20% error -> degraded", total: 5, failed: 1, wantStatus: StatusDegraded, wantRate: 20},
		{name: "above 20% error -> critical", total: 4, failed: 1, wantStatus: StatusCritical, wantRate: 25},
		{name: "100% error -> critical", total: 3, failed: 3, wantStatus: StatusCritical, wantRate: 100},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			rate, status := ClassifyHealth(tc.total, tc.failed)
			if status != tc.wantStatus || rate != tc.wantRate {
				t.Fatalf("ClassifyHealth(%d,%d) = (%v, %s), want (%v, %s)", tc.total, tc.failed, rate, status, tc.wantRate, tc.wantStatus)
			}
		})
	}
}

func TestServiceQueryPresetsAndCustomRange(t *testing.T) {
	now := time.Date(2026, 12, 26, 20, 30, 0, 0, time.UTC)
	store := &captureStore{}
	svc := NewService(store, func() time.Time { return now })

	if _, err := svc.Query(t.Context(), QueryRequest{Window: "24h", BucketMinutes: 10}); err != nil {
		t.Fatalf("24h@10m failed: %v", err)
	}
	if store.got.BucketMinutes != 10 || store.got.BucketCount != 144 {
		t.Fatalf("expected 144 buckets of 10m, got count=%d min=%d", store.got.BucketCount, store.got.BucketMinutes)
	}

	if _, err := svc.Query(t.Context(), QueryRequest{Window: "48h", BucketMinutes: 1}); err != nil {
		t.Fatalf("48h@1m failed: %v", err)
	}
	if store.got.BucketCount != 2880 {
		t.Fatalf("expected 2880 buckets for 48h@1m, got %d", store.got.BucketCount)
	}

	if _, err := svc.Query(t.Context(), QueryRequest{Window: "7d", BucketMinutes: 1}); err == nil {
		t.Fatal("expected error when bucket count exceeds max limit")
	}

	customFrom := now.Add(-36 * time.Hour)
	if _, err := svc.Query(t.Context(), QueryRequest{Window: "custom", From: customFrom, To: now, BucketMinutes: 5}); err != nil {
		t.Fatalf("custom 36h@5m failed: %v", err)
	}
	if store.got.Window != "custom" || store.got.BucketCount != 432 {
		t.Fatalf("expected 432 buckets for custom 36h@5m, got window=%s count=%d", store.got.Window, store.got.BucketCount)
	}
}
