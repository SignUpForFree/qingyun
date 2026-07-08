#!/usr/bin/env bash
#
# 福小运 · 小程序一键打包 + 上传微信（miniprogram-ci）
#
# 前置（一次性）：
#   1. secrets/miniprogram.local.env   — AppID / AppSecret / upload.key 路径
#   2. secrets/miniprogram/upload.key  — 代码上传 RSA 私钥
#   3. 微信公众平台 request 合法域名：https://fuxiaoyun.cn
#
# 用法：
#   bash scripts/upload-miniprogram.sh
#   MINIPROGRAM_VERSION=1.0.2 MINIPROGRAM_DESC="修复登录" bash scripts/upload-miniprogram.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

ENV_FILE="${MINIPROGRAM_ENV:-$ROOT/secrets/miniprogram.local.env}"
KEY_DEFAULT="$ROOT/secrets/miniprogram/upload.key"

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
log()  { echo -e "${GREEN}[✓]${NC} $*"; }
warn() { echo -e "${YELLOW}[!]${NC} $*"; }
err()  { echo -e "${RED}[✗]${NC} $*" >&2; exit 1; }

[ -f "$ENV_FILE" ] || err "缺少 $ENV_FILE（可复制 secrets/miniprogram.local.env.example）"

# shellcheck disable=SC1090
set -a && source "$ENV_FILE" && set +a

APPID="${WECHAT_MINI_APPID:-}"
UPLOAD_KEY="${WECHAT_MINI_UPLOAD_KEY:-$KEY_DEFAULT}"
if [[ "$UPLOAD_KEY" != /* ]]; then UPLOAD_KEY="$ROOT/$UPLOAD_KEY"; fi

[ -n "$APPID" ] || err "WECHAT_MINI_APPID 未配置"
[ -f "$UPLOAD_KEY" ] || err "上传私钥不存在：$UPLOAD_KEY"

export WECHAT_MINI_APPID="$APPID"
export PUBLIC_URL="${PUBLIC_URL:-https://fuxiaoyun.cn}"

log "打包小程序（API=${PUBLIC_URL}）"
bash "$ROOT/scripts/package-miniprogram.sh"

VERSION="${MINIPROGRAM_VERSION:-$(date +%Y.%m.%d.%H%M)}"
DESC="${MINIPROGRAM_DESC:-auto upload $(date '+%Y-%m-%d %H:%M')}"

log "上传到微信（appid=${APPID} version=${VERSION}）"
UPLOAD_CI_DIR="$ROOT/scripts/miniprogram-upload"
if [ ! -d "$UPLOAD_CI_DIR/node_modules/miniprogram-ci" ]; then
  log "首次运行：安装 miniprogram-ci（npm）"
  (cd "$UPLOAD_CI_DIR" && npm install --omit=dev --no-fund --no-audit)
fi
# 上传走直连，避免本地代理导致 IP 白名单校验失败
(
  unset HTTP_PROXY HTTPS_PROXY http_proxy https_proxy ALL_PROXY all_proxy
  APPID="$APPID" UPLOAD_KEY="$UPLOAD_KEY" ROOT="$ROOT" OUT="$ROOT/dist/miniprogram-prod" \
    VERSION="$VERSION" DESC="$DESC" \
    node "$UPLOAD_CI_DIR/upload.mjs"
)

# 同步线上登录配置（有 AppSecret 才写服务器）
if [ -n "${WECHAT_MINI_APPSECRET:-}" ]; then
  log "同步 WECHAT_MINI_* 到线上 ${DEPLOY_HOST:-ubuntu@192.144.226.27}"
  DEPLOY_HOST="${DEPLOY_HOST:-ubuntu@192.144.226.27}"
  DEPLOY_DIR="${DEPLOY_DIR:-/home/ubuntu/occult}"
  ssh "$DEPLOY_HOST" "ENV_FILE='$DEPLOY_DIR/.env.prod' APPID='$APPID' SECRET='$WECHAT_MINI_APPSECRET' bash -se" <<'REMOTE'
set -euo pipefail
touch "$ENV_FILE"
upsert() {
  local key="$1" val="$2"
  if grep -q "^${key}=" "$ENV_FILE" 2>/dev/null; then
    sed -i.bak "s|^${key}=.*|${key}=${val}|" "$ENV_FILE"
  else
    echo "${key}=${val}" >> "$ENV_FILE"
  fi
}
upsert WECHAT_MINI_APPID "$APPID"
upsert WECHAT_MINI_APPSECRET "$SECRET"
cd "$(dirname "$ENV_FILE")"
docker compose -p occult -f deploy/docker-compose.split.yml up -d qingyun-api 2>&1 | tail -3
REMOTE
  log "线上 api 已 reload（登录 env 已更新）"
else
  warn "未配置 WECHAT_MINI_APPSECRET — 代码已上传，但小程序登录仍不可用"
  warn "请在 secrets/miniprogram.local.env 填入 AppSecret 后再跑一次本脚本"
fi

echo ""
log "═══════════════════════════════════════"
log "  小程序上传完成"
log "═══════════════════════════════════════"
echo "  版本：   ${VERSION}"
echo "  说明：   ${DESC}"
echo "  下一步： 微信公众平台 → 版本管理 → 提交审核"
echo ""
