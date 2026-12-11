# OpsDesk · 企业信息系统运维平台

> 面向制造企业 IT / 信息部的全栈实战项目：把 **OA / CRM / ERP / MES / QMS / WMS** 六套系统的
> 「需求整理 → 二次开发 → 上线验证 → 设备与备件保障 → 员工培训」串成一条可追溯的闭环。
>
> **零数据库成本**：数据落在浏览器 localStorage，克隆下来就能跑，部署到 Vercel 即得公网地址。
> 同时附带 **SQL Server 存储过程/触发器/函数** 与 **ASP.NET Core 8** 两个真实后端实现。

**在线演示**：https://opsdesk-jet.vercel.app ｜ **源码**：https://github.com/auulb/opsdesk

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/auulb/opsdesk)

```
Next.js 15 · React 19 · TypeScript · Route Handlers · 零数据库依赖（localStorage）
ASP.NET Core 8 · EF Core · SQL Server（5 存储过程 / 6 触发器 / 4 函数）
Bash 运维脚本 · jQuery + Ajax 联调页
```

---

## 1. 这个项目在解决什么问题

岗位描述里的三条职责，对应三个真实痛点，也就是本项目的三个核心模块：

| 岗位职责 | 真实痛点 | 本项目怎么做 |
| --- | --- | --- |
| 负责 OA/CRM/ERP/MES/QMS/WMS 系统业务需求整理及**二次开发** | 需求靠嘴说、靠微信传，做完没人验收，工作量无法统计 | 工单中心：需求/故障/变更三类，强制填「涉及页面 + 期望效果 + 影响范围」，状态机走「待受理→已指派→处理中→待验证→已关闭」，验收人点关闭，工作量（人时）可累计 |
| 负责信息系统、信息设备**日常运维** | 系统出问题才想起没人巡检；设备保修到期才发现 | 系统台账（六套系统 + 探活 + 30 天可用率）+ 设备台账（SN/保修倒计时/故障史）+ 备件库存（负库存拦截、安全库存预警） |
| 负责对公司员工进行**信息系统使用培训** | 培训签到、考核靠纸质，答完不知道谁没过 | 培训中心：按系统分课、在线单选测评、**服务端判分**、成绩自动进培训档案 |

另外两个"运维必须有"的模块：**SLA 考核**（P1 4h / P2 8h / P3 24h / P4 72h，达成率与 MTTR）和
**审计日志**（谁、何时、对什么对象、做了什么，一条都不能漏）。

---

## 2. 功能一览

| 页面 | 关键能力 |
| --- | --- |
| 运维驾驶舱 `/` | 5 个 KPI（在办/超期/SLA 达成率/系统可用率/备件预警）、8 周开单关单趋势、工单构成、系统健康巡检、保修与库存提醒、最近动态；支持「服务端复核指标」对比前后端计算口径 |
| 工单中心 `/tickets` | 状态 Tab + 类型筛选 + 关键词搜索、新建工单（自动算 SLA 截止）、详情抽屉（时间线 + 指派 + 流转）；流转前先请求服务端状态机校验 |
| 系统台账 `/systems` | 六套系统的责任人/版本/数据库/可用率；单点或一键探活（真实 HTTP 请求），状态变更留审计 |
| 设备台账 `/devices` | 服务器/电脑/打印机/网络设备，SN、IP、位置、保修倒计时高亮，保修与故障史沉淀 |
| 备件库存 `/inventory` | 库存水位对比安全线、入库/出库、出库校验不允许负库存、可关联工单号做成本归集、流水记录 |
| 培训与测评 `/training` | 课程卡、在线答题、服务端判分（答案不下发浏览器）、培训档案与通过率 |
| 审计日志 `/audit` | 全量写操作留痕，按人/动作/关键词筛选 |
| 关于 / 架构 `/about` | 分层架构、技术栈、**岗位要求 → 项目落点对照表**、部署步骤、面试话术 |
| 接口联调台 `/legacy-demo.html` | 纯 **jQuery + `$.ajax`** 页面，模拟"老系统改造"，直接调真实接口 |

---

## 3. 技术栈

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 框架 | Next.js 15（App Router）+ React 19 + TypeScript | 全栈一体，Route Handler 即后端，Vercel 零配置部署 |
| 样式 | 手写 CSS 变量设计系统 | 无 UI 框架依赖，暗/亮双主题、响应式，首屏 JS ≈ 100KB |
| 图表 | 原生 SVG 自绘（折线/环形/条形） | 不引 recharts，构建产物更小、样式随主题 |
| 持久化 | `localStorage`（单 key 工作区） | 唯一写入口 `mutate()`，同时自动落盘 + 自动审计 |
| 后端规则 | `lib/sla.ts` 纯函数 | 状态机 / SLA 矩阵 / 指标聚合，前端、Route Handler、.NET、SQL 四处同口径 |
| 附属后端 | **ASP.NET Core 8 Minimal API + EF Core**（`dotnet/`） | 同一套规则的 C# 实现，可切 SQLite / SQL Server |
| 数据库脚本 | **SQL Server** 存储过程 / 触发器 / 函数（`sql/`） | 完整建表 + 5 个存储过程 + 6 个触发器 + 4 个函数 |
| 运维脚本 | Bash（`ops/`） | 部署（软链+回滚）/ 每日巡检 / 备份 / 日志清理 |

---

## 4. 快速开始

```bash
git clone https://github.com/<你的账号>/opsdesk.git
cd opsdesk
npm install
npm run dev          # http://localhost:3000
```

首次打开会自动生成本地演示数据（12 条工单、6 套系统、8 台设备、6 类备件、3 门课程），
时间轴以「当前时间」为基准生成，所以任何时候打开都是新鲜现场。

想清空重来：侧边栏底部「重置演示数据」。

### 可选：跑一遍 .NET 后端

```bash
cd dotnet/OpsDesk.Api
dotnet run --urls http://localhost:5080
# GET http://localhost:5080/api/health
```

### 可选：执行 SQL Server 脚本

```
sql/sqlserver/01_schema.sql      → 建库建表 + 索引 + 检查约束
sql/sqlserver/02_procedures.sql  → 5 个存储过程（状态流转、备件扣减、指标聚合、建单）
sql/sqlserver/03_triggers.sql    → 6 个触发器（状态留痕、禁止物理删除、负库存兜底、测评审计）
sql/sqlserver/04_functions.sql   → 4 个函数（SLA 截止时间、SLA 状态、保修天数、在办工单 TVF）
sql/sqlserver/05_seed.sql        → 演示数据
```

---

## 5. 部署到 Vercel + GitHub

```bash
git init
git add .
git commit -m "feat: OpsDesk 企业信息系统运维平台"
git branch -M main
git remote add origin https://github.com/<你的账号>/opsdesk.git
git push -u origin main
```

1. 打开 [vercel.com](https://vercel.com) → **Add New Project** → 导入该仓库
2. Framework Preset 自动识别为 **Next.js**，Root Directory 保持 `./`
3. **不需要任何环境变量，不需要数据库** → 点 **Deploy**
4. 构建约 1 分钟，拿到 `https://opsdesk-xxx.vercel.app`

> 验证过：`npm run build` 本地零报错，11 个路由（8 个页面 + 6 个接口，含并行预渲染）。
> 页面右上角的「服务端 API 正常 · xx ms」就是部署后 Route Handler 真实探活的结果。

---

## 6. 目录结构

```
opsdesk/
├── app/
│   ├── page.tsx                 驾驶舱（KPI / 趋势 / 巡检）
│   ├── tickets/page.tsx         工单中心（列表 + 抽屉 + 状态机流转）
│   ├── systems/page.tsx         系统台账（六套系统 + 探活）
│   ├── devices/page.tsx         设备台账（保修倒计时）
│   ├── inventory/page.tsx       备件库存（出入库）
│   ├── training/page.tsx        培训与测评（服务端判分）
│   ├── audit/page.tsx           审计日志
│   ├── about/page.tsx           架构与岗位对照
│   ├── globals.css              设计系统（CSS 变量 / 双主题 / 响应式）
│   └── api/
│       ├── health/route.ts              GET  健康检查
│       ├── metrics/route.ts             POST 服务端指标复核
│       ├── ticket-transition/route.ts   POST 状态机校验
│       ├── courses/route.ts             GET  课程元信息
│       ├── courses/[courseId]/route.ts  GET  下发试卷（剔除答案）
│       └── exam-grade/route.ts          POST 服务端判分
├── components/                  Shell / UI 原语 / SVG 图表 / 业务徽章
├── lib/
│   ├── types.ts                 领域模型（与 SQL、.NET 一一对应）
│   ├── sla.ts                   状态机 + SLA 矩阵 + 指标聚合（纯函数）
│   ├── grading.ts               判分（服务端专用）
│   ├── seed.ts                  演示数据 + 题库
│   ├── store.tsx                localStorage 工作区（单一写入口 + 自动审计）
│   └── format.ts                时区安全的格式化工具
├── public/legacy-demo.html      jQuery + Ajax 联调台（老系统改造范例）
├── sql/sqlserver/               01_schema ~ 05_seed
├── dotnet/OpsDesk.Api/          ASP.NET Core 8 + EF Core 同构实现
├── ops/                         deploy / healthcheck / backup / log-clean
└── docs/
    ├── runbook.md               运维排障手册（B/S 打不开、网关掉线、打印机、慢查询、硬件、断电恢复）
    └── interview-guide.md       岗位要求逐条对照 + 高频追问 + 简历写法
```

---

## 7. 关键设计决策（面试必问）

**① 为什么数据放 localStorage 而不是"真数据库"？**
第一目标是「任何人克隆下来就能看到完整可点的系统」。数据层被收敛在 `store.mutate()` 一个函数里，
换 SQL Server 只替换这一处落盘实现；对应的表结构、存储过程、触发器我已经写好在 `sql/`。
代价是数据只在本机、换浏览器就没了——这是明知的取舍，不是遗漏（真要多端同步就上数据库）。

**② 为什么规则要写三遍（TS / C# / T-SQL）？**
不是重复造轮子，是刻意验证「口径一致」：SLA 达成率、状态机、负库存三条规则，
我用三种技术栈各实现一遍并对齐。真实企业里 MES 的 .NET 服务、报表的 SQL、
前端的展示经常各算一套，最后数字对不上——这个项目就是在演示怎么避免这件事。

**③ 为什么判分放服务端？**
浏览器里的答案改个 JS 就能看到。`/api/courses/[id]` 下发的题目里没有 `answerIndex` 字段，
判分走 `/api/exam-grade`，前端只拿到分数和错题编号。很多自建考试系统栽在这里。

**④ 审计为什么做在 store 层？**
如果把写日志散落在各页面按钮事件里，一定会漏。所有变更必须过 `mutate()`，
日志与数据在同一次状态更新中写入，天然保证"有变更就有日志"。

---

## 8. 已知限制与后续计划

- 数据仅存本机浏览器（单用户演示），暂无登录与权限（角色矩阵已在 `lib/types.ts` 预留）
- 工单附件上传未实现（需要对象存储，Vercel Blob 免费额度可接）
- 探活是请求本项目的 `/api/health`，接入真实系统时把 `healthPath` 换成各系统健康接口即可
- 计划：导出 Excel 台账、企业微信/邮件告警、把 store 换成 Prisma + 免费 Postgres

---

## 9. 一句话放进简历

> **OpsDesk 企业信息系统运维平台**（个人项目 · Next.js + TypeScript + SQL Server + ASP.NET Core）
> 覆盖制造企业 OA/ERP/MES/QMS/WMS/CRM 六系统的工单二次开发管理、SLA 考核（P1-P4 矩阵、达成率与 MTTR）、
> 系统与设备台账、备件库存（负库存拦截 + 安全库存预警）、员工培训在线测评（服务端判分）、全量操作审计；
> 配套 SQL Server 存储过程/触发器/函数、ASP.NET Core 8 同构后端与 Linux 部署/巡检/备份脚本，部署于 Vercel。

---

演示数据中的企业名、人名、IP、设备 SN 均为虚构，仅用于展示。
