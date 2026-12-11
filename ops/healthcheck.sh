#!/usr/bin/env bash
# ============================================================================
# OpsDesk — 系统巡检脚本（每日 08:30 由 crontab 触发，结果推送企业微信/邮件）
# crontab: 30 8 * * * /opt/opsdesk/ops/healthcheck.sh >> /var/log/opsdesk/healthcheck.log 2>&1
#
# 巡检内容：
#   1) OpsDesk 自身健康接口
#   2) OA / ERP / MES / QMS / WMS / CRM 六套系统的端口与 HTTP 状态
#   3) 数据库连通性与磁盘余量
# 退出码：0 全部正常；1 存在异常（便于 Jenkins / 监控平台接管道）
# ============================================================================
set -uo pipefail

LOG_DIR="/var/log/opsdesk"
mkdir -p "${LOG_DIR}"
STAMP="$(date '+%F %T')"
FAILED=0

ok()   { echo "[${STAMP}] [OK]   $*"; }
fail() { echo "[${STAMP}] [FAIL] $*"; FAILED=$((FAILED + 1)); }

# 系统清单：名称|主机|端口|健康路径
SYSTEMS=(
  "OA|10.20.1.11|8080|/"
  "ERP|10.20.1.21|8080|/"
  "MES|10.20.1.31|8000|/health"
  "QMS|10.20.1.41|8000|/health"
  "WMS|10.20.1.51|1433|"
  "CRM|10.20.1.61|8000|/"
)

echo "==================== OpsDesk 每日巡检 ${STAMP} ===================="

# 1) 自身服务
if curl -fsS --max-time 5 "http://127.0.0.1:3000/api/health" -o /tmp/opsdesk-health.json; then
  ok "OpsDesk 应用健康接口正常：$(head -c 120 /tmp/opsdesk-health.json)"
else
  fail "OpsDesk 应用健康接口不可达（systemctl status opsdesk）"
fi

# 2) 各系统端口 + HTTP
for item in "${SYSTEMS[@]}"; do
  IFS='|' read -r name host port path <<< "${item}"

  if timeout 3 bash -c "</dev/tcp/${host}/${port}" 2>/dev/null; then
    if [ -n "${path}" ]; then
      code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://${host}:${port}${path}")"
      if [ "${code}" -ge 200 ] && [ "${code}" -lt 400 ]; then
        ok "${name} ${host}:${port} HTTP ${code}"
      else
        fail "${name} ${host}:${port} HTTP ${code}（应用池异常/配置错误）"
      fi
    else
      ok "${name} ${host}:${port} 端口可达（数据库服务）"
    fi
  else
    fail "${name} ${host}:${port} 端口不通（网络/服务未启动）"
  fi
done

# 3) 磁盘与内存
for mount in / /opt /var; do
  usage="$(df -h "${mount}" | awk 'NR==2 {gsub("%","",$5); print $5}')"
  if [ "${usage}" -ge 90 ]; then
    fail "磁盘 ${mount} 使用率 ${usage}%（>90%，需清理日志或扩容）"
  elif [ "${usage}" -ge 80 ]; then
    echo "[${STAMP}] [WARN] 磁盘 ${mount} 使用率 ${usage}%，建议排查"
  else
    ok "磁盘 ${mount} 使用率 ${usage}%"
  fi
done

mem_used="$(free -m | awk '/^Mem:/ {printf "%d", $3/$2*100}')"
[ "${mem_used}" -ge 90 ] && fail "内存使用率 ${mem_used}%" || ok "内存使用率 ${mem_used}%"

# 4) 汇总
if [ "${FAILED}" -eq 0 ]; then
  echo "[${STAMP}] 巡检结论：全部正常 ✅"
  exit 0
else
  echo "[${STAMP}] 巡检结论：发现 ${FAILED} 项异常 ❌，请按 docs/runbook.md 处理"
  exit 1
fi
