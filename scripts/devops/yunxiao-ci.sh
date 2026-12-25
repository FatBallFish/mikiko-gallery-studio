#!/usr/bin/env bash
#
# Alibaba Cloud Yunxiao (阿里云云效) CI/CD build & remote push-deploy driver
# for Mikiko Gallery Studio (https://mikiko.studio).
#
# Usage:
#   ./scripts/devops/yunxiao-ci.sh build  <all|backend|frontend|api|worker|user-web|admin-web|docs-web>
#   ./scripts/devops/yunxiao-ci.sh deploy <all|backend|frontend|api|worker|user-web|admin-web|docs-web>
#
# SSH credentials reuse the Yunxiao encrypted Variable Group (e.g. sub2api-overseas-deploy, ID 2555),
# supporting MGS_DEPLOY_* overrides with fallback to SUB2API_DEPLOY_* / SUB2API_SSH_*:
#   MGS_DEPLOY_HOST / SUB2API_DEPLOY_HOST      (default: 159.195.14.17)
#   MGS_DEPLOY_PORT / SUB2API_DEPLOY_PORT      (default: 22)
#   MGS_DEPLOY_USER / SUB2API_DEPLOY_USER      (default: root)
#   MGS_SSH_KEY_B64 / SUB2API_SSH_KEY_B64      (Base64-encoded SSH private key)
#   MGS_SSH_PASSPHRASE / SUB2API_SSH_PASSPHRASE
#   MGS_RUNTIME_DIR                            (default: /home/mikiko)

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUTPUT_DIR="${OUTPUT_DIR:-$ROOT_DIR/release}"

GO_VERSION="${GO_VERSION:-1.26.0}"
NODE_VERSION="${NODE_VERSION:-22.14.0}"
CACHE_ROOT="${CACHE_ROOT:-/root/.cache}"
TOOLCHAIN_DIR="${CACHE_ROOT}/toolchains"

log() {
  printf '[mgs-yunxiao-ci] %s\n' "$*"
}

die() {
  printf '[mgs-yunxiao-ci] ERROR: %s\n' "$*" >&2
  exit 1
}

validate_target() {
  case "$1" in
    all|backend|frontend|api|worker|user-web|admin-web|docs-web) ;;
    *) die "unsupported target '$1' (expected: all|backend|frontend|api|worker|user-web|admin-web|docs-web)" ;;
  esac
}

ensure_system_tools() {
  local need_install=()
  for bin in curl tar gzip xz; do
    command -v "$bin" >/dev/null 2>&1 || need_install+=("$bin")
  done
  if ! command -v ssh >/dev/null 2>&1 || ! command -v ssh-keygen >/dev/null 2>&1; then
    need_install+=("openssh-clients")
  fi
  if (( ${#need_install[@]} > 0 )); then
    log "installing system packages: ${need_install[*]}"
    if command -v yum >/dev/null 2>&1; then
      yum install -y "${need_install[@]}"
    elif command -v apt-get >/dev/null 2>&1; then
      apt-get update -y && apt-get install -y openssh-client xz-utils tar gzip curl ca-certificates
    fi
  fi
}

ensure_go() {
  if command -v go >/dev/null 2>&1 && [[ "$(uname -s)" == "Darwin" ]]; then
    log "using local $(go version)"
    return
  fi

  local go_home="${TOOLCHAIN_DIR}/go${GO_VERSION}"
  if [[ ! -x "${go_home}/bin/go" ]]; then
    log "downloading Go ${GO_VERSION} from domestic mirror..."
    mkdir -p "$TOOLCHAIN_DIR"
    local tmp_tar="/tmp/go${GO_VERSION}.linux-amd64.tar.gz"
    rm -f "$tmp_tar"
    curl -fL --retry 3 --connect-timeout 15 \
      "https://mirrors.aliyun.com/golang/go${GO_VERSION}.linux-amd64.tar.gz" \
      -o "$tmp_tar" \
      || curl -fL --retry 3 --connect-timeout 15 \
        "https://golang.google.cn/dl/go${GO_VERSION}.linux-amd64.tar.gz" \
        -o "$tmp_tar"
    local tmp_extract="${TOOLCHAIN_DIR}/.go-extract-$$"
    rm -rf "$tmp_extract" "$go_home"
    mkdir -p "$tmp_extract"
    tar -xzf "$tmp_tar" -C "$tmp_extract"
    mv "$tmp_extract/go" "$go_home"
    rm -rf "$tmp_extract" "$tmp_tar"
  fi

  export GOROOT="$go_home"
  export PATH="${go_home}/bin:${PATH}"
  export GOPROXY="${GOPROXY:-https://goproxy.cn,https://mirrors.aliyun.com/goproxy/,direct}"
  export GOMODCACHE="${GOMODCACHE:-/go/pkg/mod}"
  export GOCACHE="${GOCACHE:-${CACHE_ROOT}/mgs-go-build}"
  export GOTOOLCHAIN=local
  mkdir -p "$GOMODCACHE" "$GOCACHE"
  log "using $(go version)"
}

ensure_node() {
  if command -v node >/dev/null 2>&1 && [[ "$(uname -s)" == "Darwin" ]]; then
    log "using local node $(node -v)"
    return
  fi

  local node_home="${TOOLCHAIN_DIR}/node-v${NODE_VERSION}-linux-x64"
  if [[ ! -x "${node_home}/bin/node" ]]; then
    log "downloading Node.js v${NODE_VERSION} from npmmirror..."
    mkdir -p "$TOOLCHAIN_DIR"
    local tmp_tar="/tmp/node-v${NODE_VERSION}-linux-x64.tar.xz"
    rm -f "$tmp_tar"
    curl -fL --retry 3 --connect-timeout 15 \
      "https://npmmirror.com/mirrors/node/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
      -o "$tmp_tar"
    local tmp_extract="${TOOLCHAIN_DIR}/.node-extract-$$"
    rm -rf "$tmp_extract" "$node_home"
    mkdir -p "$tmp_extract"
    tar -xJf "$tmp_tar" -C "$tmp_extract"
    mv "${tmp_extract}/node-v${NODE_VERSION}-linux-x64" "$node_home"
    rm -rf "$tmp_extract" "$tmp_tar"
  fi

  export PATH="${node_home}/bin:${PATH}"
  export npm_config_registry="${npm_config_registry:-https://registry.npmmirror.com}"
  export npm_config_cache="${npm_config_cache:-${CACHE_ROOT}/npm}"
  mkdir -p "$npm_config_cache"
  log "using node $(node -v), npm $(npm -v)"
}

resolve_image_tag() {
  local explicit="${TAG:-${VERSION:-}}"
  if [[ -n "$explicit" && "$explicit" != "auto" && "$explicit" != "latest" ]]; then
    printf '%s\n' "$explicit"
    return
  fi
  local sha="local"
  if command -v git >/dev/null 2>&1 && git -C "$ROOT_DIR" rev-parse --short=7 HEAD >/dev/null 2>&1; then
    sha="$(git -C "$ROOT_DIR" rev-parse --short=7 HEAD)"
  fi
  local bnum="${BUILD_NUMBER:-0}"
  printf 'v0.1.0-yx%s-%s\n' "$bnum" "$sha"
}

compute_sha256() {
  local file="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{print $1}'
  else
    shasum -a 256 "$file" | awk '{print $1}'
  fi
}

build_api_bundle() {
  log "building Linux/amd64 backend API + migration executables..."
  local stage
  stage="$(mktemp -d)"
  mkdir -p "$stage/bin" "$stage/api"
  (
    cd "$ROOT_DIR"
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$stage/bin/mikiko-gallery-studio-api" ./cmd/api
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$stage/bin/mikiko-gallery-studio-db-migrate" ./cmd/db-migrate
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$stage/bin/mikiko-gallery-studio-media-backfill" ./cmd/media-backfill
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$stage/bin/mikiko-gallery-studio-local-bootstrap" ./cmd/local-bootstrap
  )
  cp "$ROOT_DIR/scripts/docker/local-runtime-entrypoint.sh" "$stage/bin/mikiko-gallery-studio-local-entrypoint"
  chmod 755 "$stage/bin/"*
  cp -R "$ROOT_DIR/api/openapi" "$stage/api/openapi"
  COPYFILE_DISABLE=1 tar -C "$stage" -czf "$OUTPUT_DIR/mgs-api.tar.gz" .
  rm -rf "$stage"
}

build_worker_bundle() {
  log "building Linux/amd64 backend Worker executable..."
  local stage
  stage="$(mktemp -d)"
  mkdir -p "$stage/bin"
  (
    cd "$ROOT_DIR"
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$stage/bin/mikiko-gallery-studio-worker" ./cmd/worker
  )
  cp "$ROOT_DIR/scripts/docker/local-runtime-entrypoint.sh" "$stage/bin/mikiko-gallery-studio-local-entrypoint"
  chmod 755 "$stage/bin/"*
  COPYFILE_DISABLE=1 tar -C "$stage" -czf "$OUTPUT_DIR/mgs-worker.tar.gz" .
  rm -rf "$stage"
}

build_web_bundle() {
  local app="$1"
  local web_dir="$ROOT_DIR/web/$app"
  local base_path="./"
  if [[ "$app" == "user" ]]; then
    base_path="/"
  fi

  log "building ${app}-web (VITE_BASE_PATH=${base_path})..."
  (
    cd "$web_dir"
    npm ci --prefer-offline --no-audit --no-fund
    VITE_API_BASE_URL="" VITE_BASE_PATH="$base_path" npm run build
  )

  local stage
  stage="$(mktemp -d)"
  cp -R "$web_dir/dist" "$stage/dist"
  if [[ "$app" == "docs" ]]; then
    cp "$ROOT_DIR/deployments/devops/nginx-docs-web.conf" "$stage/frontend.conf"
  else
    cp "$ROOT_DIR/deployments/nginx/frontend.conf" "$stage/frontend.conf"
    cp "$ROOT_DIR/deployments/nginx/40-render-frontend-env.sh" "$stage/40-render-frontend-env.sh"
    chmod 755 "$stage/40-render-frontend-env.sh"
  fi
  COPYFILE_DISABLE=1 tar -C "$stage" -czf "$OUTPUT_DIR/mgs-${app}-web.tar.gz" .
  rm -rf "$stage"
}

run_build() {
  local target="$1"
  validate_target "$target"
  ensure_system_tools

  case "$target" in
    all)
      ensure_go
      ensure_node
      ;;
    backend|api|worker)
      ensure_go
      ;;
    frontend|user-web|admin-web|docs-web)
      ensure_node
      ;;
  esac

  rm -rf "$OUTPUT_DIR"
  mkdir -p "$OUTPUT_DIR"

  local img_tag
  img_tag="$(resolve_image_tag)"
  printf '%s\n' "$img_tag" > "$OUTPUT_DIR/RELEASE_TAG"
  log "packaging target='${target}' image_tag='${img_tag}'"

  case "$target" in
    all)
      build_api_bundle
      build_worker_bundle
      build_web_bundle user
      build_web_bundle admin
      build_web_bundle docs
      ;;
    backend)
      build_api_bundle
      build_worker_bundle
      ;;
    frontend)
      build_web_bundle user
      build_web_bundle admin
      build_web_bundle docs
      ;;
    api)
      build_api_bundle
      ;;
    worker)
      build_worker_bundle
      ;;
    user-web)
      build_web_bundle user
      ;;
    admin-web)
      build_web_bundle admin
      ;;
    docs-web)
      build_web_bundle docs
      ;;
  esac

  cp "$ROOT_DIR/scripts/devops/remote-deploy-docker.sh" "$OUTPUT_DIR/remote-deploy-docker.sh"
  chmod 755 "$OUTPUT_DIR/remote-deploy-docker.sh"

  (
    cd "$OUTPUT_DIR"
    : > checksums.txt
    for archive in mgs-*.tar.gz; do
      [[ -f "$archive" ]] || continue
      printf '%s  %s\n' "$(compute_sha256 "$archive")" "$archive" >> checksums.txt
    done
  )

  log "release artifacts ready in $OUTPUT_DIR:"
  ls -lh "$OUTPUT_DIR"
  cat "$OUTPUT_DIR/checksums.txt"
}

run_deploy() {
  local target="$1"
  validate_target "$target"
  ensure_system_tools

  [[ -d "$OUTPUT_DIR" ]] || die "release directory $OUTPUT_DIR not found (run 'build' first)"

  local host="${MGS_DEPLOY_HOST:-${SUB2API_DEPLOY_HOST:-159.195.14.17}}"
  local port="${MGS_DEPLOY_PORT:-${SUB2API_DEPLOY_PORT:-22}}"
  local user="${MGS_DEPLOY_USER:-${SUB2API_DEPLOY_USER:-root}}"
  local key_b64="${MGS_SSH_KEY_B64:-${SUB2API_SSH_KEY_B64:-}}"
  local passphrase="${MGS_SSH_PASSPHRASE:-${SUB2API_SSH_PASSPHRASE:-}}"
  local runtime_dir="${MGS_RUNTIME_DIR:-/home/mikiko}"
  local dry_run="${DRY_RUN:-false}"

  [[ -n "$key_b64" ]] || die "SSH key is empty; bind the sub2api-overseas-deploy variable group (ID 2555) in Yunxiao"

  local img_tag
  if [[ -f "$OUTPUT_DIR/RELEASE_TAG" ]]; then
    img_tag="$(tr -d '\r\n' < "$OUTPUT_DIR/RELEASE_TAG")"
  else
    img_tag="$(resolve_image_tag)"
  fi

  local tmp_ssh_dir
  tmp_ssh_dir="$(mktemp -d /tmp/mgs-ssh.XXXXXX)"
  chmod 700 "$tmp_ssh_dir"
  trap 'rm -rf "'"$tmp_ssh_dir"'"' EXIT

  local key_file="${tmp_ssh_dir}/id_deploy"
  printf '%s' "$key_b64" | tr -d ' \t\r\n' | base64 -d > "$key_file"
  if [[ -n "$(tail -c 1 "$key_file" 2>/dev/null || true)" ]]; then
    printf '\n' >> "$key_file"
  fi
  chmod 600 "$key_file"

  if [[ -n "$passphrase" ]]; then
    ssh-keygen -p -P "$passphrase" -N "" -f "$key_file" </dev/null >/dev/null
  fi

  local files_to_ship=("remote-deploy-docker.sh" "checksums.txt")
  [[ -f "$OUTPUT_DIR/RELEASE_TAG" ]] && files_to_ship+=("RELEASE_TAG")
  while IFS= read -r f; do
    [[ -n "$f" ]] && files_to_ship+=("$f")
  done < <(cd "$OUTPUT_DIR" && ls -1 mgs-*.tar.gz)

  local remote_stage="/tmp/mgs-yunxiao-release-${BUILD_NUMBER:-$$}-$(date +%s)"
  log "pushing [${files_to_ship[*]}] to ${user}@${host}:${port} (target=${target}, tag=${img_tag}, dry_run=${dry_run})"

  local ssh_opts=(
    -F /dev/null
    -p "$port"
    -i "$key_file"
    -o BatchMode=yes
    -o IdentitiesOnly=yes
    -o StrictHostKeyChecking=accept-new
    -o ConnectTimeout=20
    -o ServerAliveInterval=15
    -o ServerAliveCountMax=8
  )

  tar -cf - -C "$OUTPUT_DIR" "${files_to_ship[@]}" | ssh "${ssh_opts[@]}" "${user}@${host}" "
    set -euo pipefail
    REMOTE_STAGE='${remote_stage}'
    trap 'rm -rf \"\$REMOTE_STAGE\"' EXIT
    mkdir -p \"\$REMOTE_STAGE\"
    tar -xf - -C \"\$REMOTE_STAGE\"
    chmod 755 \"\$REMOTE_STAGE/remote-deploy-docker.sh\"

    echo '[remote] uploaded artifacts:'
    ls -lh \"\$REMOTE_STAGE\"
    (
      cd \"\$REMOTE_STAGE\"
      sha256sum -c checksums.txt
    )

    if [[ '${dry_run}' == 'true' ]]; then
      echo '[remote] DRY_RUN=true: verified SSH transport and SHA256 checksums without modifying live services.'
      exit 0
    fi

    \"\$REMOTE_STAGE/remote-deploy-docker.sh\" \
      --release-dir \"\$REMOTE_STAGE\" \
      --runtime-dir '${runtime_dir}' \
      --image-tag '${img_tag}' \
      '${target}'
  "
}

main() {
  local action="${1:-}"
  local target="${2:-}"
  [[ -n "$action" && -n "$target" ]] || die "usage: $0 <build|deploy> <all|backend|frontend|api|worker|user-web|admin-web|docs-web>"
  case "$action" in
    build)
      run_build "$target"
      ;;
    deploy)
      run_deploy "$target"
      ;;
    *)
      die "unknown action '$action' (expected: build|deploy)"
      ;;
  esac
}

main "$@"
