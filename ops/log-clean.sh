#!/usr/bin/env bash
# ============================================================================
# OpsDesk — 日志清理脚本
# 为什么单独一个脚本：磁盘 80% 以上的告警里，八成是日志没清。
# crontab: 30 3 * * * /opt/opsdesk/ops/log-clean.sh >> /var/log/opsdesk/log-clean.log 2>&1
#
# 规则：
#   1) 应用日志 > 7 天先压缩，> 30 天删除
#   2) 只截断正在写入的大文件（copytruncate 思路），不直接 rm，避免应用句柄失效
#   3) 清理前先打印将处理哪些文件，执行后打印释放了多少空间
# ============================================================================
set -euo pipefail

LOG_DIRS=("/var/log/opsdesk" "/opt/opsdesk/logs")
COMPRESS_DAYS=7
DELETE_DAYS=30
MAX_SIZE_MB=200

before="$(df -m / | awk 'NR==2 {print $4}')"

echo "==================== 日志清理 $(date '+%F %T') ===================="

for dir in "${LOG_DIRS[@]}"; do
  [ -d "${dir}" ] || continue

  echo "--- 目录 ${dir} ---"

  # 1) 压缩 7 天前的 .log
  find "${dir}" -type f -name "*.log" -mtime "+${COMPRESS_DAYS}" -print -exec gzip -f {} \;

  # 2) 删除 30 天前的压缩包
  find "${dir}" -type f -name "*.log.gz" -mtime "+${DELETE_DAYS}" -print -delete

  # 3) 单个日志超过 200MB：截断（保留最后 1 万行再写回，既不丢近期现场又立刻释放空间）
  while IFS= read -r f; do
    size_mb=$(( $(stat -c%s "$f") / 1024 / 1024 ))
    echo "  截断大日志 ${f}（${size_mb}MB）"
    tail -n 10000 "$f" > "${f}.tmp" && cat "${f}.tmp" > "$f" && rm -f "${f}.tmp"
  done < <(find "${dir}" -type f -name "*.log" -size "+${MAX_SIZE_MB}M" 2>/dev/null)
done

# 4) systemd journal 也顺手收缩到 500M
if command -v journalctl >/dev/null; then
  journalctl --vacuum-size=500M >/dev/null 2>&1 && echo "  journald 已收缩至 500M"
fi

after="$(df -m / | awk 'NR==2 {print $4}')"
echo "清理完成，根分区可用空间：$((after - before)) MB 增加（清理后剩余 ${after} MB）"
