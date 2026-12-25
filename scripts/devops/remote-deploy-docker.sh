#!/usr/bin/env bash
#
# Remote Docker Compose atomic upgrade driver for Mikiko Gallery Studio (/home/mikiko).
# Executed on the target Linux host by scripts/devops/yunxiao-ci.sh after SHA-256 verification.

set -euo pipefail

log() {
  printf '[mgs-remote-deploy] %s\n' "$*"
}

die() {
  printf '[mgs-remote-deploy] ERROR: %s\n' "$*" >&2
  exit 1
}

RELEASE_DIR=""
RUNTIME_DIR="/home/mikiko"
NEW_TAG=""
TARGET=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --release-dir)
      RELEASE_DIR="${2:-}"
      shift 2
      ;;
    --runtime-dir)
      RUNTIME_DIR="${2:-}"
      shift 2
      ;;
    --image-tag)
      NEW_TAG="${2:-}"
      shift 2
      ;;
    *)
      TARGET="$1"
      shift
      ;;
  esac
done

[[ -n "$RELEASE_DIR" && -d "$RELEASE_DIR" ]] || die "valid --release-dir is required"
[[ -n "$RUNTIME_DIR" && -d "$RUNTIME_DIR" ]] || die "valid --runtime-dir is required: $RUNTIME_DIR"
[[ -n "$NEW_TAG" ]] || die "--image-tag is required"
[[ -n "$TARGET" ]] || die "deploy target is required"

RUNTIME_ENV="$RUNTIME_DIR/config/runtime.env"
COMPOSE_FILE="$RUNTIME_DIR/compose.yml"
DEPLOYMENT_JSON="$RUNTIME_DIR/deployment.json"

[[ -f "$RUNTIME_ENV" ]] || die "missing runtime env: $RUNTIME_ENV"
[[ -f "$COMPOSE_FILE" ]] || die "missing compose file: $COMPOSE_FILE"

# Extract current non-secret deployment metadata cleanly via Python 3
eval "$(python3 - "$RUNTIME_ENV" <<'PY'
import shlex, sys

vals = {}
with open(sys.argv[1], "r", encoding="utf-8") as fh:
    for raw in fh:
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        vals[k.strip()] = v.strip()

def emit(var, key, default=""):
    print(f"{var}={shlex.quote(vals.get(key, default))}")

emit("INSTALLATION_ID", "INSTALLATION_ID")
emit("IMAGE_REGISTRY", "IMAGE_REGISTRY", "docker.io/fatballfish")
emit("PREV_APP_VER", "APPLICATION_VERSION")
emit("PREV_IMG_TAG", "IMAGE_TAG", "latest")
emit("PREV_REL_VER", "RELEASE_VERSION", "")
emit("API_PORT", "API_PORT", "8888")
emit("GATEWAY_PORT", "GATEWAY_PORT", "1080")
PY
)"

[[ -n "$INSTALLATION_ID" ]] || die "INSTALLATION_ID is empty in $RUNTIME_ENV"
IMAGE_REGISTRY="${IMAGE_REGISTRY%/}"
INSTALL_HEX="${INSTALLATION_ID//-/}"
PROJECT_NAME="app-${INSTALL_HEX}"
RUNTIME_UID_GID="$(id -u):$(id -g)"

log "target=${TARGET} project=${PROJECT_NAME} registry=${IMAGE_REGISTRY} prev_tag=${PREV_IMG_TAG} new_tag=${NEW_TAG}"
df -h "$RUNTIME_DIR" /var/lib/docker 2>/dev/null || true

BUILD_WORK="$(mktemp -d /tmp/mgs-docker-build.XXXXXX)"
trap 'rm -rf "$BUILD_WORK"' EXIT

build_component_image() {
  local comp="$1"
  local archive="$RELEASE_DIR/mgs-${comp}.tar.gz"
  local img_ref="${IMAGE_REGISTRY}/mikiko-gallery-studio-${comp}:${NEW_TAG}"

  if [[ ! -f "$archive" ]]; then
    local prev_ref="${IMAGE_REGISTRY}/mikiko-gallery-studio-${comp}:${PREV_IMG_TAG}"
    if docker image inspect "$prev_ref" >/dev/null 2>&1; then
      log "re-tagging unchanged component ${comp}: ${prev_ref} -> ${img_ref}"
      docker tag "$prev_ref" "$img_ref"
      return
    fi
    die "archive $archive not found and previous image $prev_ref is unavailable"
  fi

  local ctx_dir="$BUILD_WORK/$comp"
  mkdir -p "$ctx_dir"
  tar -xzf "$archive" -C "$ctx_dir"

  case "$comp" in
    api)
      cat >"$ctx_dir/Dockerfile" <<'EOF'
FROM alpine:3.22
WORKDIR /app
RUN apk add --no-cache ca-certificates ffmpeg su-exec tzdata && \
    addgroup -S picgallery && adduser -S -G picgallery picgallery && \
    mkdir -p /var/lib/pic-gallery/storage && \
    chown -R picgallery:picgallery /app /var/lib/pic-gallery
COPY --chmod=755 bin/mikiko-gallery-studio-api /usr/local/bin/mikiko-gallery-studio-api
COPY --chmod=755 bin/mikiko-gallery-studio-db-migrate /usr/local/bin/mikiko-gallery-studio-db-migrate
COPY --chmod=755 bin/mikiko-gallery-studio-media-backfill /usr/local/bin/mikiko-gallery-studio-media-backfill
COPY --chmod=755 bin/mikiko-gallery-studio-local-bootstrap /usr/local/bin/mikiko-gallery-studio-local-bootstrap
COPY --chmod=755 bin/mikiko-gallery-studio-local-entrypoint /usr/local/bin/mikiko-gallery-studio-local-entrypoint
COPY api/openapi ./api/openapi
USER picgallery
EXPOSE 8080
VOLUME ["/var/lib/pic-gallery/storage"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${API_PORT:-8080}/readyz >/dev/null || exit 1
ENTRYPOINT ["mikiko-gallery-studio-api"]
EOF
      ;;
    worker)
      cat >"$ctx_dir/Dockerfile" <<'EOF'
FROM alpine:3.22
WORKDIR /app
RUN apk add --no-cache ca-certificates ffmpeg su-exec tzdata && \
    addgroup -S picgallery && adduser -S -G picgallery picgallery && \
    mkdir -p /var/lib/pic-gallery/storage /var/lib/pic-gallery/tmp && \
    chown -R picgallery:picgallery /app /var/lib/pic-gallery
COPY --chmod=755 bin/mikiko-gallery-studio-worker /usr/local/bin/mikiko-gallery-studio-worker
COPY --chmod=755 bin/mikiko-gallery-studio-local-entrypoint /usr/local/bin/mikiko-gallery-studio-local-entrypoint
USER picgallery
VOLUME ["/var/lib/pic-gallery/storage", "/var/lib/pic-gallery/tmp"]
ENTRYPOINT ["mikiko-gallery-studio-worker"]
EOF
      ;;
    user-web)
      cat >"$ctx_dir/Dockerfile" <<'EOF'
FROM nginx:1.27-alpine
COPY frontend.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 40-render-frontend-env.sh /docker-entrypoint.d/40-render-frontend-env.sh
COPY dist /usr/share/nginx/html
ENV PIC_GALLERY_DOCS_URL=/developer-docs/
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
EOF
      ;;
    admin-web)
      cat >"$ctx_dir/Dockerfile" <<'EOF'
FROM nginx:1.27-alpine
COPY frontend.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 40-render-frontend-env.sh /docker-entrypoint.d/40-render-frontend-env.sh
COPY dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
EOF
      ;;
    docs-web)
      cat >"$ctx_dir/Dockerfile" <<'EOF'
FROM nginx:1.27-alpine
COPY frontend.conf /etc/nginx/conf.d/default.conf
COPY dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
EOF
      ;;
    *)
      die "unknown component: $comp"
      ;;
  esac

  log "assembling runtime Docker image ${img_ref}..."
  docker build -t "$img_ref" "$ctx_dir"
}

for comp in api worker user-web admin-web docs-web; do
  build_component_image "$comp"
done

# Backup runtime.env & deployment.json for instant rollback safety
BACKUP_DIR="$RUNTIME_DIR/backups/yunxiao-${NEW_TAG}-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"
cp -a "$RUNTIME_ENV" "$BACKUP_DIR/runtime.env"
if [[ -f "$DEPLOYMENT_JSON" ]]; then
  cp -a "$DEPLOYMENT_JSON" "$BACKUP_DIR/deployment.json"
fi
log "backed up configuration to $BACKUP_DIR"

restore_backup() {
  log "restoring backed-up runtime.env and deployment.json from $BACKUP_DIR..."
  cp -a "$BACKUP_DIR/runtime.env" "$RUNTIME_ENV"
  if [[ -f "$BACKUP_DIR/deployment.json" ]]; then
    cp -a "$BACKUP_DIR/deployment.json" "$DEPLOYMENT_JSON"
  fi
}

# Atomically update APPLICATION_VERSION & IMAGE_TAG in runtime.env and deployment.json
python3 - "$RUNTIME_ENV" "$DEPLOYMENT_JSON" "$IMAGE_REGISTRY" "$NEW_TAG" <<'PY'
import json, os, subprocess, sys, tempfile

env_path, deploy_path, registry, new_tag = sys.argv[1:5]

st = os.stat(env_path)
with open(env_path, "r", encoding="utf-8") as fh:
    lines = fh.readlines()

seen = set()
out_lines = []
for line in lines:
    stripped = line.strip()
    if stripped and not stripped.startswith("#") and "=" in stripped:
        k = stripped.split("=", 1)[0].strip()
        if k == "APPLICATION_VERSION":
            out_lines.append(f"APPLICATION_VERSION={new_tag}\n")
            seen.add(k)
            continue
        if k == "IMAGE_TAG":
            out_lines.append(f"IMAGE_TAG={new_tag}\n")
            seen.add(k)
            continue
    out_lines.append(line)

if "APPLICATION_VERSION" not in seen:
    out_lines.append(f"APPLICATION_VERSION={new_tag}\n")
if "IMAGE_TAG" not in seen:
    out_lines.append(f"IMAGE_TAG={new_tag}\n")

fd, tmp_env = tempfile.mkstemp(prefix=".runtime.env.yx-", dir=os.path.dirname(env_path))
with os.fdopen(fd, "w", encoding="utf-8") as fh:
    fh.writelines(out_lines)
os.chmod(tmp_env, st.st_mode & 0o777)
os.chown(tmp_env, st.st_uid, st.st_gid)
os.replace(tmp_env, env_path)

if os.path.exists(deploy_path):
    dst = os.stat(deploy_path)
    with open(deploy_path, "r", encoding="utf-8") as fh:
        manifest = json.load(fh)
    plan = manifest.setdefault("plan", {})
    plan["application_version"] = new_tag
    plan["image_tag"] = new_tag
    digests = plan.setdefault("image_digests", {})
    for comp in ("api", "worker", "user-web", "admin-web", "docs-web"):
        ref = f"{registry}/mikiko-gallery-studio-{comp}:{new_tag}"
        img_id = subprocess.check_output(["docker", "image", "inspect", "--format", "{{.Id}}", ref], text=True).strip()
        if img_id.startswith("sha256:"):
            digests[comp] = img_id
    fd2, tmp_dep = tempfile.mkstemp(prefix=".deployment.json.yx-", dir=os.path.dirname(deploy_path))
    with os.fdopen(fd2, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
        fh.write("\n")
    os.chmod(tmp_dep, dst.st_mode & 0o777)
    os.chown(tmp_dep, dst.st_uid, dst.st_gid)
    os.replace(tmp_dep, deploy_path)
PY

# Run explicit schema migration + legacy setup binding reconciliation whenever backend or version changes
log "running mikiko-gallery-studio-db-migrate with setup binding reconciliation..."
if ! docker run --rm \
  --network "${PROJECT_NAME}_default" \
  --user "$RUNTIME_UID_GID" \
  --volume "${RUNTIME_DIR}/config:/app/config" \
  --entrypoint mikiko-gallery-studio-db-migrate \
  "${IMAGE_REGISTRY}/mikiko-gallery-studio-api:${NEW_TAG}" \
  --env-file /app/config/runtime.env \
  --reconcile-legacy-setup-binding \
  --legacy-application-version "$PREV_APP_VER" \
  --legacy-image-registry "$IMAGE_REGISTRY" \
  --legacy-image-tag "$PREV_IMG_TAG" \
  --legacy-release-version "$PREV_REL_VER"; then
  restore_backup
  die "database migration failed; configuration rolled back safely"
fi

# Determine which application containers to recreate (never restarting postgres, redis, or rustfs)
SERVICES_TO_ROLL=()
case "$TARGET" in
  all)
    SERVICES_TO_ROLL=(api worker user-web admin-web docs-web gateway)
    ;;
  backend)
    SERVICES_TO_ROLL=(api worker gateway)
    ;;
  frontend)
    SERVICES_TO_ROLL=(user-web admin-web docs-web gateway)
    ;;
  api)
    SERVICES_TO_ROLL=(api gateway)
    ;;
  worker)
    SERVICES_TO_ROLL=(worker)
    ;;
  user-web|admin-web|docs-web)
    SERVICES_TO_ROLL=("$TARGET" gateway)
    ;;
  *)
    die "unsupported target: $TARGET"
    ;;
esac

log "rolling Docker Compose services: ${SERVICES_TO_ROLL[*]}"
MGSCTL_RUNTIME_DIR="$RUNTIME_DIR" \
MGSCTL_RUNTIME_USER="$RUNTIME_UID_GID" \
docker compose \
  --project-directory "$RUNTIME_DIR" \
  --env-file "$RUNTIME_ENV" \
  --file "$COMPOSE_FILE" \
  --project-name "$PROJECT_NAME" \
  --profile full \
  up --detach --wait --no-deps --force-recreate "${SERVICES_TO_ROLL[@]}"

log "running post-deployment health checks..."
curl -fsS --retry 10 --retry-delay 2 --retry-connrefused "http://127.0.0.1:${API_PORT}/healthz" >/dev/null
curl -fsS --retry 10 --retry-delay 2 --retry-connrefused "http://127.0.0.1:${API_PORT}/readyz" && echo ""
curl -fsS --retry 10 --retry-delay 2 --retry-connrefused "http://127.0.0.1:${GATEWAY_PORT}/healthz" >/dev/null

for path_check in "/" "/admin/" "/developer-docs/"; do
  http_code="$(curl -sk -o /dev/null -w '%{http_code}' --resolve "mikiko.studio:443:127.0.0.1" "https://mikiko.studio${path_check}" || echo "000")"
  log "probe https://mikiko.studio${path_check} -> HTTP ${http_code}"
  [[ "$http_code" == "200" ]] || die "HTTPS probe failed for https://mikiko.studio${path_check} (HTTP ${http_code})"
done

docker ps --filter "name=${PROJECT_NAME}" --format "table {{.Names}}\t{{.Image}}\t{{.Status}}"
log "deployment of ${NEW_TAG} (${TARGET}) completed and verified!"
