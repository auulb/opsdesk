#!/usr/bin/env bash
# ============================================================================
# OpsDesk — SQL Server 数据库备份脚本
# 场景：SQL Server 在 Linux（mssql-tools）或通过 sqlcmd 连远程实例
# crontab: 0 2 * * * /opt/opsdesk/ops/backup.sh >> /var/log/opsdesk/backup.log 2>&1
#
# 策略：每周日全量 + 其余日差异备份；备份后校验并压缩；保留 14 天
# ============================================================================
set -euo pipefail

SQL_HOST="${SQL_HOST:-10.20.1.31}"
SQL_USER="${SQL_USER:-sa}"
SQL_PASS="${SQL_PASS:?请通过环境变量 SQL_PASS 传入密码，不要硬编码在脚本里}"
BACKUP_ROOT="${BACKUP_ROOT:-/data/backup/opsdesk}"
RETENTION_DAYS=14
STAMP="$(date +%Y%m%d-%H%M)"
DOW="$(date +%u)"   # 1=周一 ... 7=周日

DATABASES=("OpsDesk" "MES_DB" "WMS_DB")

mkdir -p "${BACKUP_ROOT}"

sql() {
  # -b：遇错返回非 0；-r1：错误输出到 stderr
  sqlcmd -S "${SQL_HOST}" -U "${SQL_USER}" -P "${SQL_PASS}" -b -r1 -Q "$1"
}

for DB in "${DATABASES[@]}"; do
  if [ "${DOW}" -eq 7 ]; then
    TYPE="FULL"; SUFFIX="full"
  else
    TYPE="DIFF"; SUFFIX="diff"
  fi

  FILE="${BACKUP_ROOT}/${DB}_${STAMP}_${SUFFIX}.bak"
  echo "[$(date '+%F %T')] ${DB} 开始 ${TYPE} 备份 → ${FILE}"

  if [ "${TYPE}" = "FULL" ]; then
    sql "BACKUP DATABASE [${DB}] TO DISK = N'${FILE}' WITH INIT, COMPRESSION, CHECKSUM, STATS = 25" \
      || { echo "[$(date '+%F %T')] ${DB} 全量备份失败"; exit 1; }
  else
    # 差异备份要求存在一次全量基线，否则 SQL Server 会直接报错
    sql "BACKUP DATABASE [${DB}] TO DISK = N'${FILE}' WITH DIFFERENTIAL, INIT, COMPRESSION, CHECKSUM, STATS = 25" \
      || { echo "[$(date '+%F %T')] ${DB} 差异备份失败（检查全量基线是否存在）"; exit 1; }
  fi

  # 校验备份集可读（RESTORE VERIFYONLY 不落盘，只验证）
  sql "RESTORE VERIFYONLY FROM DISK = N'${FILE}' WITH CHECKSUM" \
    || { echo "[$(date '+%F %T')] ${DB} 备份校验失败，备份文件不可信！"; exit 1; }

  gzip -f "${FILE}"
  SIZE="$(du -h "${FILE}.gz" | cut -f1)"
  echo "[$(date '+%F %T')] ${DB} 备份完成并压缩：${FILE}.gz（${SIZE}）"
done

echo "[$(date '+%F %T')] 清理 ${RETENTION_DAYS} 天前的备份"
find "${BACKUP_ROOT}" -type f -name "*.bak.gz" -mtime "+${RETENTION_DAYS}" -print -delete

# 磁盘水位保护：备份目录超过 85% 时提前告警，避免写满磁盘把数据库一起拖死
USAGE="$(df -h "${BACKUP_ROOT}" | awk 'NR==2 {gsub("%","",$5); print $5}')"
[ "${USAGE}" -ge 85 ] && echo "[$(date '+%F %T')] [WARN] 备份磁盘使用率 ${USAGE}%，请扩容或缩短保留期"
echo "[$(date '+%F %T')] 全部数据库备份任务结束"
