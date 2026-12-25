package app

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"github.com/fatballfish/pic-gallery/internal/config"
	domaincluster "github.com/fatballfish/pic-gallery/internal/domain/cluster"
)

type stubWorkerNodeLister struct {
	list func(ctx context.Context, installationID string, request domaincluster.ListNodesRequest) ([]domaincluster.Node, int, error)
}

func (s stubWorkerNodeLister) ListNodes(ctx context.Context, installationID string, request domaincluster.ListNodesRequest) ([]domaincluster.Node, int, error) {
	return s.list(ctx, installationID, request)
}

func TestVerifyActiveWorkerAtStartupSkipsWhenDisabled(t *testing.T) {
	cfg := config.Config{}
	cfg.Worker.RequireActiveOnStartup = false
	if err := verifyActiveWorkerAtStartup(context.Background(), cfg, nil, nil); err != nil {
		t.Fatalf("verifyActiveWorkerAtStartup disabled error = %v, want nil", err)
	}
}

func TestVerifyActiveWorkerAtStartupFailsWhenNoActiveWorkerExists(t *testing.T) {
	now := time.Date(2026, 12, 23, 0, 0, 0, 0, time.UTC)
	stale := now.Add(-2 * time.Minute)
	cfg := config.Config{}
	cfg.Runtime.InstallationID = "install-local-1"
	cfg.Worker.RequireActiveOnStartup = true
	cfg.Worker.StartupGracePeriod = 80 * time.Millisecond

	store := stubWorkerNodeLister{
		list: func(_ context.Context, _ string, _ domaincluster.ListNodesRequest) ([]domaincluster.Node, int, error) {
			return []domaincluster.Node{
				{
					NodeID:          "worker-stale",
					Role:            domaincluster.NodeRoleWorker,
					Health:          domaincluster.NodeHealthHealthy,
					LastHeartbeatAt: &stale,
				},
			}, 1, nil
		},
	}

	err := verifyActiveWorkerAtStartup(context.Background(), cfg, store, func() time.Time { return now })
	if !errors.Is(err, ErrWorkerRequiredOnStartup) {
		t.Fatalf("verifyActiveWorkerAtStartup stale worker error = %v, want ErrWorkerRequiredOnStartup", err)
	}
}

func TestVerifyActiveWorkerAtStartupSucceedsOnceWorkerHeartbeatArrives(t *testing.T) {
	now := time.Date(2026, 12, 23, 0, 0, 0, 0, time.UTC)
	fresh := now.Add(-3 * time.Second)
	cfg := config.Config{}
	cfg.Runtime.InstallationID = "install-local-2"
	cfg.Worker.RequireActiveOnStartup = true
	cfg.Worker.StartupGracePeriod = 900 * time.Millisecond

	var calls atomic.Int32
	store := stubWorkerNodeLister{
		list: func(_ context.Context, _ string, _ domaincluster.ListNodesRequest) ([]domaincluster.Node, int, error) {
			if calls.Add(1) < 2 {
				return nil, 0, nil
			}
			return []domaincluster.Node{
				{
					NodeID:          "worker-live",
					Role:            domaincluster.NodeRoleWorker,
					Health:          domaincluster.NodeHealthHealthy,
					LastHeartbeatAt: &fresh,
				},
			}, 1, nil
		},
	}

	if err := verifyActiveWorkerAtStartup(context.Background(), cfg, store, func() time.Time { return now }); err != nil {
		t.Fatalf("verifyActiveWorkerAtStartup live worker error = %v, want nil", err)
	}
}
