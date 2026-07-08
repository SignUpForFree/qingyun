#!/usr/bin/env bash
#
# 福小运 · 微信小程序生产包（提交审核用）
#
# 输出：
#   dist/miniprogram-prod/          → 用微信开发者工具「导入项目」打开此目录
#   dist/qingyun-miniprogram-prod.zip → 备份 / 传审归档
#
# 用法：
#   bash scripts/package-miniprogram.sh
#   WECHAT_MINI_APPID=wx123... bash scripts/package-miniprogram.sh
#   PUBLIC_URL=https://fuxiaoyun.cn bash scripts/package-miniprogram.sh
#
# 可选 env（按优先级读取 WECHAT_MINI_APPID）：
#   WECHAT_MINI_APPID  命令行传入
#   .env.prod / .env.local 中的 WECHAT_MINI_APPID=
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PUBLIC_URL="${PUBLIC_URL:-https://fuxiaoyun.cn}"
PUBLIC_URL="${PUBLIC_URL%/}"
SRC="$ROOT/miniprogram"
OUT="$ROOT/dist/miniprogram-prod"
ZIP="$ROOT/dist/qingyun-miniprogram-prod.zip"

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
log()  { echo -e "${GREEN}[✓]${NC} $*"; }
warn() { echo -e "${YELLOW}[!]${NC} $*"; }
err()  { echo -e "${RED}[✗]${NC} $*" >&2; exit 1; }

[ -d "$SRC" ] || err "找不到 miniprogram/ 目录"

# 读取 secrets/miniprogram.local.env（若存在）
MINI_ENV="$ROOT/secrets/miniprogram.local.env"
if [ -f "$MINI_ENV" ]; then
  # shellcheck disable=SC1090
  set -a && source "$MINI_ENV" && set +a
fi

if [ -z "${WECHAT_MINI_APPID:-}" ]; then
  for f in "$ROOT/.env.prod" "$ROOT/.env.local"; do
    if [ -f "$f" ]; then
      val="$(grep -E '^WECHAT_MINI_APPID=' "$f" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '\r' | sed 's/^["'\'']//;s/["'\'']$//' || true)"
      if [ -n "$val" ]; then
        WECHAT_MINI_APPID="$val"
        log "从 $(basename "$f") 读取 WECHAT_MINI_APPID"
        break
      fi
    fi
  done
fi
WECHAT_MINI_APPID="${WECHAT_MINI_APPID:-wxd0343ebae246c1f3}"
export WECHAT_MINI_APPID

log "构建 content-safety 小程序 bundle"
pnpm run build:content-safety-mp

log "复制 miniprogram → dist/miniprogram-prod"
rm -rf "$OUT"
mkdir -p "$(dirname "$OUT")"
rsync -a --delete \
  --exclude '.DS_Store' \
  "$SRC/" "$OUT/"

log "写入生产配置 baseUrl=${PUBLIC_URL}"
OUT="$OUT" PUBLIC_URL="$PUBLIC_URL" node <<'NODE'
const fs = require("fs");
const path = require("path");
const out = process.env.OUT;
const publicUrl = process.env.PUBLIC_URL;
const appid = process.env.WECHAT_MINI_APPID || "";

const appJs = path.join(out, "app.js");
let appSrc = fs.readFileSync(appJs, "utf8");
appSrc = appSrc.replace(
  /baseUrl:\s*["'][^"']*["']/,
  `baseUrl: "${publicUrl}"`,
);
fs.writeFileSync(appJs, appSrc);

const cfgPath = path.join(out, "project.config.json");
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
cfg.setting = cfg.setting || {};
cfg.setting.urlCheck = true;
cfg.setting.minified = true;
cfg.setting.es6 = true;
cfg.setting.enhance = true;
if (appid) cfg.appid = appid;
fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + "\n");

const host = publicUrl.replace(/^https?:\/\//, "");
fs.writeFileSync(
  path.join(out, "BUILD.txt"),
  [
    `build_at: ${new Date().toISOString()}`,
    `api_base: ${publicUrl}`,
    `appid: ${cfg.appid || "(未配置)"}`,
    "",
    "微信开发者工具：导入本目录 → 预览/上传",
    `request 合法域名：${host}`,
    `业务域名（web-view）：${host}`,
    "",
    "混合模式：原生登录 + web-view 打开 H5（/mp/bridge 同步 JWT）",
    "后端须配置：WECHAT_MINI_APPID / WECHAT_MINI_APPSECRET / SESSION_SECRET",
  ].join("\n"),
);
NODE

log "打包 zip"
rm -f "$ZIP"
(
  cd "$(dirname "$OUT")"
  zip -rq "$(basename "$ZIP")" "$(basename "$OUT")"
)

# 线上 API 探活
HEALTH_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "${PUBLIC_URL}/api/healthz" --max-time 10 2>/dev/null || echo 000)"

echo ""
log "═══════════════════════════════════════"
log "  小程序生产包已就绪"
log "═══════════════════════════════════════"
echo "  API 基址：  ${PUBLIC_URL}"
echo "  探活：      ${PUBLIC_URL}/api/healthz → HTTP ${HEALTH_CODE}"
echo "  目录：      ${OUT}"
echo "  压缩包：    ${ZIP}"
echo ""

if [ "${WECHAT_MINI_APPID:-}" = "" ]; then
  warn "未设置 WECHAT_MINI_APPID — 上传前请在 project.config.json 填入小程序 AppID"
fi

if [ "$HEALTH_CODE" != "200" ]; then
  warn "线上 healthz 非 200，请确认域名 ${PUBLIC_URL} 可访问后再提审"
fi

echo "下一步："
echo "  1. 微信开发者工具 → 导入项目 → 选 ${OUT}"
echo "  2. 详情 → 本地设置：生产包已 urlCheck=true，须在微信公众平台配置 request 合法域名"
echo "  3. 预览真机 → 上传 → 提交审核"
echo ""
