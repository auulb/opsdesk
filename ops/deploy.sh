#!/usr/bin/env bash
# ============================================================================
# OpsDesk — 生产部署脚本（Linux / CentOS 7+ / Ubuntu 20.04+）
# 用法：./deploy.sh [分支名]   默认 main
# 流程：拉代码 → 装依赖 → 构建 → 保留上一版本 → 切换软链 → 重启服务 → 健康检查
# 设计要点：发布失败自动回滚，不留下半死不活的服务
# ============================================================================
set -euo pipefail

APP_NAME="opsdesk"
BRANCH="${1:-main}"
APP_ROOT="/opt/${APP_NAME}"
RELEASE_DIR="${APP_ROOT}/releases/$(date +%Y%m%d-%H%M%S)"
CURRENT_LINK="${APP_ROOT}/current"
REPO_URL="${REPO_URL:-git@github.com:your-account/opsdesk.git}"
HEALTH_URL="http://127.0.0.1:3000/api/health"
KEEP_RELEASES=5

log()  { echo -e "\033[32m[$(date '+%F %T')]\033[0m $*"; }
warn() { echo -e "\033[33m[$(date '+%F %T')] WARN:\033[0m $*"; }
die()  { echo -e "\033[31m[$(date '+%F %T')] ERROR:\033[0m $*" >&2; exit 1; }

command -v node >/dev/null || die "未安装 Node.js（建议 18 LTS 以上）"
command -v npm  >/dev/null || die "未安装 npm"

log "1/6 准备发布目录 ${RELEASE_DIR}"
mkdir -p "${RELEASE_DIR}"
PREVIOUS="$(readlink -f "${CURRENT_LINK}" 2>/dev/null || true)"

log "2/6 拉取代码（分支 ${BRANCH}）"
if [ -d "${APP_ROOT}/repo/.git" ]; then
    git -C "${APP_ROOT}/repo" fetch --prune origin
    git -C "${APP_ROOT}/repo" reset --hard "origin/${BRANCH}"
else
    git clone --branch "${BRANCH}" "${REPO_URL}" "${APP_ROOT}/repo"
fi
cp -a "${APP_ROOT}/repo/." "${RELEASE_DIR}/"
rm -rf "${RELEASE_DIR}/.git"

log "3/6 安装依赖并构建"
cd "${RELEASE_DIR}"
npm ci --omit=dev --no-audit --no-fund || npm install --omit=dev --no-audit --no-fund
# Next.js 构建需要 devDependencies（TS/类型），因此构建阶段先全量安装
npm install --no-audit --no-fund
npm run build

log "4/6 切换软链 → ${RELEASE_DIR}"
ln -sfn "${RELEASE_DIR}" "${CURRENT_LINK}.new"
mv -Tf "${CURRENT_LINK}.new" "${CURRENT_LINK}"

log "5/6 重启 systemd 服务"
sudo systemctl restart "${APP_NAME}" || die "服务启动失败，请查看 journalctl -u ${APP_NAME} -n 50"

log "6/6 健康检查 ${HEALTH_URL}"
for i in $(seq 1 20); do
    if curl -fsS --max-time 3 "${HEALTH_URL}" | grep -q '"ok":true'; then
        log "✅ 发布成功：$(readlink -f "${CURRENT_LINK}")"
        # 只保留最近 N 个版本
        ls -1dt "${APP_ROOT}"/releases/* | tail -n +$((KEEP_RELEASES + 1)) | xargs -r rm -rf
        exit 0
    fi
    sleep 1
done

warn "健康检查失败，开始回滚"
if [ -n "${PREVIOUS}" ] && [ -d "${PREVIOUS}" ]; then
    ln -sfn "${PREVIOUS}" "${CURRENT_LINK}.rollback"
    mv -Tf "${CURRENT_LINK}.rollback" "${CURRENT_LINK}"
    sudo systemctl restart "${APP_NAME}"
    warn "已回滚到 ${PREVIOUS}，请检查新版本日志后再发布"
else
    warn "没有上一版本可回滚，请人工介入"
fi
exit 1
