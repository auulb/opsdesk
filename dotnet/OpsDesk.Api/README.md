# OpsDesk.Api — ASP.NET Core 8 后端（对应招聘要求「C# / ASP.NET / SQL Server」）

这个目录是 OpsDesk 的 **.NET 实现**，与前端 Next.js 版共用同一套业务规则：

| 规则 | TypeScript 版 | SQL Server 版 | .NET 版 |
| --- | --- | --- | --- |
| SLA 时限矩阵（P1=4h / P2=8h / P3=24h / P4=72h） | `lib/sla.ts` | `fn_SlaDueAt` | `TicketService.SlaHours` |
| 工单状态机 | `lib/sla.ts` `TICKET_FLOW` | `TicketStatusFlow` 表 + `usp_TicketTransition` | `TicketService.Flow` |
| SLA 健康度判定 | `slaState()` | `fn_SlaState` | `TicketService.SlaState` |
| 指标聚合（达成率 / MTTR） | `computeMetrics()` | `usp_DashboardMetrics` | `TicketService.ComputeMetrics` |
| 备件不允许负库存 | `store.stockMove()` | `usp_ConsumePart` + 检查约束 | `POST /api/parts/{code}/consume` |

## 运行

```bash
cd dotnet/OpsDesk.Api
dotnet restore
dotnet run                       # 默认 SQLite，零外部依赖，端口 5000/5001
# 或指定端口
dotnet run --urls http://localhost:5080
```

切换 SQL Server（先执行 `sql/sqlserver/*.sql` 建库）：

```bash
dotnet run -- --use-sqlserver
# 连接串在 appsettings.json → ConnectionStrings:SqlServer
```

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查、运行时与数据库类型 |
| GET | `/api/systems` | 系统台账 |
| GET | `/api/tickets?status=developing` | 工单列表（含时间线） |
| POST | `/api/tickets` | 建单（自动推算 SLA 截止时间与单号） |
| POST | `/api/tickets/{id}/transition` | 状态机流转，非法流转返回 422 + 原因 |
| POST | `/api/parts/{code}/consume` | 备件出库，库存不足返回 422 |
| GET | `/api/metrics` | SLA 达成率 / MTTR / 超期数 |

## 验证过的调用示例

```bash
# 非法流转（已关闭 → 处理中）会被拒绝
curl -X POST http://localhost:5080/api/tickets/2/transition \
  -H "Content-Type: application/json" -d '{"to":"developing","actor":"lisy"}'
# → {"ok":true,"allowed":false,"reason":"工单已处于终态（closed），不可再流转",...}

# 合法流转
curl -X POST http://localhost:5080/api/tickets/1/transition \
  -H "Content-Type: application/json" -d '{"to":"verifying","actor":"wangjing"}'
# → {"ok":true,"allowed":true,"from":"developing","to":"verifying","nextStates":["closed","developing"]}

# 库存不足被拦截
curl -X POST http://localhost:5080/api/parts/SP-DS-PRINTHEAD/consume \
  -H "Content-Type: application/json" -d '{"qty":5,"operator":"lisy"}'
# → HTTP 422 {"ok":false,"error":"库存不足：当前仅 1 个","stock":1}
```

> 注意：Windows 下用 Git Bash 的 `curl -d` 传中文可能因编码变成非法 UTF-8 而返回 400，
> 换成英文或把 JSON 存成文件用 `--data-binary @body.json` 即可（这是我实际踩过的坑）。

## 为什么不用 Minimal API 换成 MVC？

内部接口、无服务端渲染视图，Minimal API 更轻；一旦要做后台管理页面（Razor）或复杂模型绑定，
直接换成 Controller + View 即可，业务逻辑已经隔离在 `TicketService` 里，搬迁成本很低。
