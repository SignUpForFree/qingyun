#!/usr/bin/env bash
#
# 福小运 · 远程一键回滚（v2，2026-05-09）
# ----------------------------------------------------------------------
# 把 ~/occult.bak.<最近一个时间戳> 还原回 ~/occult，重新拉起容器。
# 配合 scripts/deploy-remote.sh 留下的滚动备份目录使用。
#
# 用法：
#   bash scripts/rollback-remote.sh             # 选最近一个 .bak
#   ROLLBACK_TS=20260509-101530 bash ...        # 指定时间戳
#
# env 覆盖同 deploy-remote.sh：DEPLOY_HOST / DEPLOY_DIR

set -euo pipefail

DEPLOY_HOST="${DEPLOY_HOST:-ubuntu@192.144.226.27}"
DEPLOY_DIR="${DEPLOY_DIR:-/home/ubuntu/occult}"
ROLLBACK_TS="${ROLLBACK_TS:-}"

# 与 deploy-remote.sh 一致：默认拆分（split）。回滚到旧单体备份时用 DEPLOY_MODE=mono。
DEPLOY_MODE="${DEPLOY_MODE:-split}"
if [ "$DEPLOY_MODE" = "mono" ]; then
  COMPOSE_FILES="-f docker-compose.yml -f deploy/docker-compose.caddy.yml"
  APP_CONTAINER="qingyun"; APP_PORT="3000"
else
  COMPOSE_FILES="-f deploy/docker-compose.split.yml"
  APP_CONTAINER="qingyun-api"; APP_PORT="3001"
fi

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
log()  { echo -e "${GREEN}[✓]${NC} $*"; }
warn() { echo -e "${YELLOW}[!]${NC} $*"; }
err()  { echo -e "${RED}[✗]${NC} $*" >&2; exit 1; }

log "枚举服务器备份目录"
BAKS=$(ssh "$DEPLOY_HOST" "ls -1d ${DEPLOY_DIR}.bak.* 2>/dev/null | sort" || true)
if [ -z "$BAKS" ]; then
  err "服务器没有 ${DEPLOY_DIR}.bak.* 备份，无法回滚"
fi
echo "$BAKS" | sed 's/^/    /'

if [ -z "$ROLLBACK_TS" ]; then
  TARGET=$(echo "$BAKS" | tail -n 1)
else
  TARGET="${DEPLOY_DIR}.bak.${ROLLBACK_TS}"
  echo "$BAKS" | grep -qx "$TARGET" || err "指定备份不存在：$TARGET"
fi
log "目标: $TARGET"

read -r -p "确认回滚到 $TARGET？(y/N) " ANS
[ "$ANS" = "y" ] || [ "$ANS" = "Y" ] || { warn "已取消"; exit 0; }

TS=$(date +%Y%m%d-%H%M%S)
log "回滚模式：${DEPLOY_MODE}（compose: ${COMPOSE_FILES}）"
ssh "$DEPLOY_HOST" "DEPLOY_DIR='$DEPLOY_DIR' TARGET='$TARGET' TS='$TS' COMPOSE_FILES='$COMPOSE_FILES' bash -se" <<'REMOTE'
set -e
# 停当前（split + mono 两套都尝试 down，--remove-orphans 清残留）
cd "$DEPLOY_DIR" 2>/dev/null && {
  docker compose -p occult -f docker-compose.yml -f deploy/docker-compose.caddy.yml down --remove-orphans 2>&1 | tail -3 || true
  docker compose -p occult ${COMPOSE_FILES} down --remove-orphans 2>&1 | tail -3 || true
}
cd "$HOME"
mv "$DEPLOY_DIR" "${DEPLOY_DIR}.bad.${TS}"
mv "$TARGET" "$DEPLOY_DIR"
cd "$DEPLOY_DIR"
sudo chown -R 1001:1001 data 2>/dev/null || true
docker compose -p occult ${COMPOSE_FILES} up -d --remove-orphans 2>&1 | tail -5
REMOTE

log "等待健康..."
for i in $(seq 1 60); do
  CODE=$(ssh "$DEPLOY_HOST" "cd $DEPLOY_DIR && docker compose -p occult ${COMPOSE_FILES} exec -T ${APP_CONTAINER} node -e \"require('http').get('http://127.0.0.1:${APP_PORT}/api/healthz',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))\" >/dev/null 2>&1 && echo 200 || echo 000" 2>/dev/null || echo 000)
  [ "$CODE" = "200" ] && { log "回滚完成 ✓ ${APP_CONTAINER} healthz=200"; break; }
  sleep 2
  [ "$i" -eq 60 ] && err "回滚后 healthz 还没 200，自查 docker compose logs"
done

echo ""
log "回滚后状态（mode=${DEPLOY_MODE}）："
echo "  公网：https://fuxiaoyun.cn"
echo "  失败镜像保留在：${DEPLOY_DIR}.bad.${TS}（确认无问题后可手动删）"
