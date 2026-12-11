# 运维排障手册（Runbook）

> 这份手册是「运维能力」这一栏的书面证据：不是背命令，而是知道**从哪一层开始查、查什么、查到什么算正常**。
> 所有命令都在 CentOS 7 / Ubuntu 20.04 上验证过，可直接复制。

## 0. 通用排障套路（先分层，再动手）

```
用户报障
  → 影响面：几个人？一条产线？全公司？（决定 P1/P2，先建工单再处理）
  → 分层定位：网络 → 服务 → 应用 → 数据库 → 客户端
  → 每层只问一个问题：这一层通不通？
  → 恢复优先，根因后置：先让业务跑起来，再查为什么坏（并记进工单时间线）
```

| 层 | 一句话判断 | 命令 |
| --- | --- | --- |
| 网络 | 通不通 | `ping` / `telnet ip port` / `ss -lntp` |
| 服务 | 进程在不在 | `systemctl status` / `ps -ef \| grep` |
| 应用 | 接口返不返 200 | `curl -I` / 看应用日志 |
| 数据库 | 连得上、查得动 | `sqlcmd -Q "SELECT 1"` / 看阻塞 |
| 客户端 | 只有他一个人坏？ | 换机器/换浏览器/换账号试 |

---

## 1. OA / ERP 等 B/S 系统打不开

```bash
# 1) 端口是否在听（应用服务器上）
ss -lntp | grep -E ':8080|:8000'

# 2) 本机能否拿到 200（绕过负载均衡，直连应用）
curl -I --max-time 5 http://127.0.0.1:8080/

# 3) IIS 应用池是否停止（Windows 应用服务器）
#    appcmd list apppool /state
#    appcmd start apppool /apppool.name:"DefaultAppPool"

# 4) 应用日志最后 100 行找异常栈
tail -n 100 /var/log/opsdesk/app.log | grep -iE 'error|exception' 
```

**常见根因**（按出现频率排序）：
1. IIS 应用池被回收 / 内存泄漏（本项目 CRM 的 502 就是这个）→ 看应用池回收日志，抓 dump 定位。
2. 上传目录 ACL 被备份任务改掉（本项目 OA 的 500）→ `namei -l /path/UploadFiles` 逐层看权限。
3. 数据库连接池打满 → 看 `sys.dm_exec_sessions` 计数与等待类型。
4. 磁盘写满导致临时文件创建失败 → `df -h`，用 `ops/log-clean.sh` 清理。

---

## 2. MES 采集网关掉线 / 报工延迟（本项目 P1 场景）

```bash
# 1) 网关存活
ping -c 3 10.20.1.131
# 2) 采集端口是否通（Modbus/OPC 常用 502/4840）
timeout 3 bash -c '</dev/tcp/10.20.1.131/502' && echo OK || echo FAIL
# 3) 交换机端口错包（核心交换机上）
#    display interface GigabitEthernet 1/0/8   → 看 CRC / 丢包计数
# 4) 网关进程 CPU/内存（若网关是 Linux 主机）
top -b -n 1 | head -15
# 5) MES 侧采集队列积压
#    SELECT COUNT(*) FROM dbo.CollectQueue WHERE Status = 0
```

判断口径：**CPU > 90% 且队列持续增长** → 优先扩内存或限流，不要先重启（重启会丢内存里未落库的数据）。

---

## 3. 打印机故障（现场最高频的硬件问题）

| 现象 | 判断 | 处理 |
| --- | --- | --- |
| 三联单据第三联缺字 | 打印头断针 | 换打印头（备件 `SP-DS-PRINTHEAD`），做打印校准 |
| 全部共享打印机不可用 | 打印服务器 Spooler 卡死 | `net stop spooler && net start spooler`，清空 `C:\Windows\System32\spool\PRINTERS` |
| 单机打印但队列不动 | 脱机/暂停 | 取消「脱机使用打印机」，检查默认纸张与实际纸型 |
| 打印模糊/竖线 | 硒鼓寿命到 | 换硒鼓（`SP-HP-CF259A`），库存低于安全线触发采购 |

---

## 4. SQL Server 慢查询 / 阻塞

```sql
-- 当前阻塞链（谁堵了谁）
SELECT r.session_id, r.blocking_session_id, r.wait_type, r.wait_time,
       r.total_elapsed_time/1000 AS sec, t.text
FROM sys.dm_exec_requests r
CROSS APPLY sys.dm_exec_sql_text(r.sql_handle) t
WHERE r.blocking_session_id <> 0;

-- 最耗时的语句（按平均耗时）
SELECT TOP 10 qs.total_elapsed_time/qs.execution_count/1000 AS avg_ms,
       qs.execution_count, SUBSTRING(t.text, 1, 200) AS sql_text
FROM sys.dm_exec_query_stats qs
CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) t
ORDER BY avg_ms DESC;

-- 缺失索引建议（别盲加，先看写入代价）
SELECT TOP 10 * FROM sys.dm_db_missing_index_details;
```

**处理优先级**：阻塞 → 缺失索引 → 统计信息过期（`UPDATE STATISTICS`）→ 归档历史数据 → 最后才考虑加硬件。

---

## 5. 服务器硬件（风扇 / 温度 / 磁盘）

```bash
# 温度与风扇（戴尔 iDRAC / 华为 iBMC 命令行）
#   racadm getsensorinfo | grep -i fan
#   ipmcget -d faninfo
# 系统侧温度
sensors 2>/dev/null || cat /sys/class/thermal/thermal_zone*/temp
# 磁盘健康
smartctl -a /dev/sda | grep -iE 'reallocated|pending|temperature'
# RAID 状态
#   MegaCli -LDInfo -Lall -aALL | grep State
```

冗余件故障（双电源、多风扇）**不等于停机**，但仍必须报修并登记备件，因为「冗余已经用完了」。

---

## 6. 断电 / 机房异常后的恢复顺序

```
1. UPS 与空调先恢复（环境不达标不开机）
2. 存储与数据库服务器先起（MES_DB / WMS_DB / OA_DB）
3. 应用服务器后起，按依赖顺序：ERP → MES → WMS → QMS → OA → CRM
4. 每起一个，跑一次健康检查：curl -fsS http://host:port/api/health
5. 全绿后跑 ops/healthcheck.sh，输出贴进工单时间线
```

---

## 7. 本项目的脚本清单

| 脚本 | 频率 | 作用 |
| --- | --- | --- |
| `ops/deploy.sh` | 每次发版 | 拉代码、构建、软链切换、健康检查、失败自动回滚 |
| `ops/healthcheck.sh` | 每日 08:30 | 六套系统 + 磁盘 + 内存巡检，异常返回非 0 |
| `ops/backup.sh` | 每日 02:00 | SQL Server 全量/差异备份 + `RESTORE VERIFYONLY` 校验 + 14 天保留 |
| `ops/log-clean.sh` | 每日 03:30 | 日志压缩 / 删除 / 大文件截断 / journald 收缩 |

```bash
# crontab 示例
30 8 * * *  /opt/opsdesk/ops/healthcheck.sh >> /var/log/opsdesk/healthcheck.log 2>&1
0  2 * * *  /opt/opsdesk/ops/backup.sh      >> /var/log/opsdesk/backup.log 2>&1
30 3 * * *  /opt/opsdesk/ops/log-clean.sh   >> /var/log/opsdesk/log-clean.log 2>&1
```

```bash
# systemd 单元（部署脚本会重启它）
cat >/etc/systemd/system/opsdesk.service <<'EOF'
[Unit]
Description=OpsDesk ITSM Platform
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/opsdesk/current
ExecStart=/usr/bin/node node_modules/next/dist/bin/next start -p 3000
Restart=always
RestartSec=3
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload && systemctl enable --now opsdesk
```
