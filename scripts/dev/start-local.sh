#!/usr/bin/env bash
set -euo pipefail

# Canonical local full-stack launcher for Mikiko Gallery Studio.
# Enforces mandatory Worker co-startup BEFORE API startup (REQUIRE_WORKER_ON_STARTUP=true),
# preventing queued image/video generation tasks from ever timing out due to a missing Worker.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

RUNTIME_DIR="$ROOT_DIR/runtime-local"
ENV_FILE="$RUNTIME_DIR/runtime.env"
WORKER_BIN="$RUNTIME_DIR/worker"
API_BIN="$RUNTIME_DIR/api"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "error: missing $ENV_FILE" >&2
  exit 1
fi

# Note: Do NOT mutate runtime.env after setup completion because install-state.json
# verifies the sealed runtime.env snapshot; pass REQUIRE_WORKER_ON_STARTUP via process env.

# 1. Ensure Docker PostgreSQL & Redis are running
docker start mikiko-dev-postgres mikiko-dev-redis >/dev/null

# 3. Compile fresh Worker & API binaries
echo "[1/3] Building cmd/worker and cmd/api..."
go build -o "$WORKER_BIN" ./cmd/worker
go build -o "$API_BIN" ./cmd/api

# 4. Start Worker FIRST and verify metrics & heartbeat readiness
echo "[2/3] Starting Worker and verifying readiness on 127.0.0.1:19091..."
pkill -f "$WORKER_BIN" >/dev/null 2>&1 || true
APP_ENV_FILE="$ENV_FILE" nohup "$WORKER_BIN" >"$RUNTIME_DIR/worker.log" 2>&1 &
WORKER_PID="$!"

worker_ready=false
for _ in {1..40}; do
  if ! kill -0 "$WORKER_PID" >/dev/null 2>&1; then
    echo "FATAL: Worker exited during startup! Refusing to start API." >&2
    tail -n 40 "$RUNTIME_DIR/worker.log" >&2 || true
    exit 1
  fi
  if curl -fsS --max-time 1 "http://127.0.0.1:19091/metrics" >/dev/null 2>&1; then
    worker_ready=true
    break
  fi
  sleep 0.25
done

if [[ "$worker_ready" != "true" ]]; then
  echo "FATAL: Worker failed readiness probe on 127.0.0.1:19091! Refusing to start API." >&2
  tail -n 40 "$RUNTIME_DIR/worker.log" >&2 || true
  exit 1
fi

# 5. Start API (which independently verifies active Worker heartbeat in DB via REQUIRE_WORKER_ON_STARTUP=true)
echo "[3/3] Starting API on 127.0.0.1:18088 (with REQUIRE_WORKER_ON_STARTUP=true)..."
pkill -f "$API_BIN" >/dev/null 2>&1 || true
REQUIRE_WORKER_ON_STARTUP=true APP_ENV_FILE="$ENV_FILE" nohup "$API_BIN" >"$RUNTIME_DIR/api.log" 2>&1 &
API_PID="$!"

api_ready=false
for _ in {1..40}; do
  if ! kill -0 "$API_PID" >/dev/null 2>&1; then
    echo "FATAL: API exited during startup!" >&2
    tail -n 40 "$RUNTIME_DIR/api.log" >&2 || true
    exit 1
  fi
  if curl -fsS --max-time 1 "http://127.0.0.1:18088/readyz" >/dev/null 2>&1; then
    api_ready=true
    break
  fi
  sleep 0.25
done

if [[ "$api_ready" != "true" ]]; then
  echo "FATAL: API failed /readyz probe on 127.0.0.1:18088!" >&2
  tail -n 40 "$RUNTIME_DIR/api.log" >&2 || true
  exit 1
fi

echo "OK: Worker (PID $WORKER_PID) + API (PID $API_PID) are both healthy and co-running."
