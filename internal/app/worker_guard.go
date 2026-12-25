package app

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/fatballfish/pic-gallery/internal/config"
	domaincluster "github.com/fatballfish/pic-gallery/internal/domain/cluster"
)

const activeWorkerHeartbeatMaxAge = 35 * time.Second

// ErrWorkerRequiredOnStartup indicates that REQUIRE_WORKER_ON_STARTUP is enabled
// and no healthy worker heartbeat was detected within the configured grace period.
var ErrWorkerRequiredOnStartup = errors.New("pic-gallery api refused to start: no active worker node heartbeat detected; start cmd/worker alongside cmd/api")

type workerNodeLister interface {
	ListNodes(ctx context.Context, installationID string, request domaincluster.ListNodesRequest) ([]domaincluster.Node, int, error)
}

func verifyActiveWorkerAtStartup(ctx context.Context, cfg config.Config, store workerNodeLister, now func() time.Time) error {
	required := cfg.Worker.RequireActiveOnStartup
	if rawEnv := strings.TrimSpace(os.Getenv("REQUIRE_WORKER_ON_STARTUP")); rawEnv != "" {
		if parsed, err := strconv.ParseBool(rawEnv); err == nil {
			required = parsed
		}
	}
	if !required {
		return nil
	}
	if store == nil {
		return ErrWorkerRequiredOnStartup
	}
	if now == nil {
		now = func() time.Time { return time.Now().UTC() }
	}
	grace := cfg.Worker.StartupGracePeriod
	if rawGrace := strings.TrimSpace(os.Getenv("WORKER_STARTUP_GRACE_PERIOD")); rawGrace != "" {
		if parsedGrace, err := time.ParseDuration(rawGrace); err == nil && parsedGrace > 0 {
			grace = parsedGrace
		}
	}
	if grace <= 0 {
		grace = 10 * time.Second
	}
	checkCtx, cancel := context.WithTimeout(ctx, grace)
	defer cancel()

	ticker := time.NewTicker(250 * time.Millisecond)
	defer ticker.Stop()

	for {
		nodes, _, err := store.ListNodes(checkCtx, cfg.Runtime.InstallationID, domaincluster.ListNodesRequest{
			Page:     1,
			PageSize: 50,
			Role:     domaincluster.NodeRoleWorker,
		})
		if err == nil {
			current := now()
			for _, node := range nodes {
				if isWorkerNodeHeartbeatActive(node, current) {
					slog.Info("verified active worker heartbeat before api startup",
						"installation_id", cfg.Runtime.InstallationID,
						"worker_node_id", node.NodeID,
						"last_heartbeat_at", node.LastHeartbeatAt.UTC().Format(time.RFC3339),
					)
					return nil
				}
			}
		}
		select {
		case <-checkCtx.Done():
			slog.Error("api startup blocked: active worker node is required but none was detected",
				"installation_id", cfg.Runtime.InstallationID,
				"grace_period", grace.String(),
			)
			if errors.Is(ctx.Err(), context.Canceled) {
				return ctx.Err()
			}
			return fmt.Errorf("%w (waited %s)", ErrWorkerRequiredOnStartup, grace)
		case <-ticker.C:
		}
	}
}

func isWorkerNodeHeartbeatActive(node domaincluster.Node, now time.Time) bool {
	if node.Role != domaincluster.NodeRoleWorker {
		return false
	}
	if node.Health == domaincluster.NodeHealthOffline || node.LastHeartbeatAt == nil {
		return false
	}
	return now.Sub(*node.LastHeartbeatAt) <= activeWorkerHeartbeatMaxAge
}
