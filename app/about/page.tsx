'use client';

import React from 'react';
import { Card } from '@/components/ui';

const STACK = [
  ['前端', 'React 19 + Next.js 15 App Router + TypeScript', 'JD：JavaScript / HTML / CSS 页面开发、Ajax 交互'],
  ['后端', 'Next.js Route Handler（Node.js 运行时，Serverless）', 'JD：B/S 结构应用开发、REST 接口设计'],
  ['业务规则层', 'lib/sla.ts（状态机 / SLA 矩阵 / 指标聚合，纯函数）', '一套规则多处复用：前端、服务端、.NET 版本'],
  ['持久化', 'localStorage（零成本，无需数据库账号）', 'JD：可平滑迁移到 SQL Server / 免费云数据库'],
  ['样式', '手写 CSS 变量设计系统（暗/亮双主题）', '不依赖 UI 框架，便于面试现场改样式'],
  ['图表', '原生 SVG 自绘（折线 / 环形 / 条形）', '不引 recharts 等重依赖，构建产物更小'],
  ['部署', 'Vercel（零配置）+ GitHub Actions 可选', '可一键预览、免费额度足够'],
];

const APIS = [
  ['GET', '/api/health', '健康检查 + 运行时信息', '供页面探活、Shell 巡检脚本 curl'],
  ['POST', '/api/metrics', '服务端重算 SLA / MTTR 指标', '与前端本地计算比对，统一指标口径'],
  ['POST', '/api/ticket-transition', '工单状态机校验', '非法流转返回具体原因，前端只做镜像'],
  ['GET', '/api/courses', '课程元信息列表', '不含题目与答案'],
  ['GET', '/api/courses/[courseId]', '下发试卷', '剔除 answerIndex，浏览器拿不到答案'],
  ['POST', '/api/exam-grade', '服务端判分', '答案比对与合分全部在服务端完成'],
];

const MATRIX = [
  ['C# / ASP.NET B/S 开发', 'dotnet/OpsDesk.Api：ASP.NET Core 8 Minimal API + EF Core（同一套业务规则）', 'dotnet/'],
  ['JavaScript / HTML / CSS', 'React + TypeScript 全站页面，无 UI 框架手写样式', 'app/ · components/'],
  ['Ajax / jQuery', 'public/legacy-demo.html：jQuery + $.ajax 调用真实接口的老系统改造范例', 'public/'],
  ['SQL Server：存储过程 / 触发器 / 函数', '工单流转存储过程、库存扣减存储过程、审计触发器、SLA 计算函数', 'sql/sqlserver/'],
  ['Linux 命令 + Shell 脚本', '部署、巡检、备份、日志清理四个脚本 + 排障手册', 'ops/ · docs/'],
  ['OA/ERP/MES/QMS/WMS 运维', '系统台账 + 探活 + 故障工单 + 变更窗口管理', '/systems · /tickets'],
  ['服务器 / 打印机等硬件运维', '设备台账、保修到期提醒、故障史沉淀、备件领用', '/devices · /inventory'],
  ['员工系统使用培训', '课程 + 在线测评 + 服务端判分 + 培训档案', '/training'],
];

const DEPLOY = `# 1) 推到 GitHub
git init && git add . && git commit -m "feat: OpsDesk ITSM platform"
git branch -M main
git remote add origin https://github.com/<你的账号>/opsdesk.git
git push -u origin main

# 2) 本地验证（Node 18+）
npm install
npm run dev      # http://localhost:3000
npm run build    # 生产构建自检

# 3) 部署到 Vercel
#    vercel.com → Add New Project → 选择该仓库 → Framework: Next.js → Deploy
#    无需任何环境变量、无需数据库，构建完成后即得公网地址`;

export default function AboutPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>关于 / 架构</h1>
          <p>
            OpsDesk 是一个面向制造企业 IT / 信息部的运维开发实战项目：把「工单需求整理 → 二次开发 →
            上线验证 → 设备与备件保障 → 员工培训」串成一条闭环，同时覆盖招聘要求里的
            C#/ASP.NET、JavaScript/Ajax、SQL Server 存储过程、Linux 脚本与企业系统运维五条能力线。
          </p>
        </div>
      </div>

      <Card title="分层架构" subtitle="前端与后端共享同一份业务规则（lib/sla.ts），服务端负责校验、判分与聚合">
        <div className="arch">
          <div className="arch-row">
            <div className="arch-node">
              <b>浏览器 UI</b>
              <span>React 19 页面 · 驾驶舱 / 工单 / 台账 / 库存 / 培训</span>
            </div>
            <div className="arch-arrow">→</div>
            <div className="arch-node">
              <b>客户端工作区</b>
              <span>localStorage 持久化 · 单一写入口 mutate() · 自动审计</span>
            </div>
          </div>
          <div className="arch-row">
            <div className="arch-arrow">↓ axios / fetch (Ajax)</div>
          </div>
          <div className="arch-row">
            <div className="arch-node accent">
              <b>Route Handlers</b>
              <span>/api/health · /api/metrics · /api/ticket-transition · /api/courses · /api/exam-grade</span>
            </div>
            <div className="arch-arrow">→</div>
            <div className="arch-node accent">
              <b>业务规则层</b>
              <span>状态机 · SLA 矩阵 · 指标聚合 · 判分（纯函数，可单测）</span>
            </div>
          </div>
          <div className="arch-row">
            <div className="arch-arrow">↓ 生产环境可替换为</div>
          </div>
          <div className="arch-row">
            <div className="arch-node">
              <b>SQL Server</b>
              <span>sp_TicketTransition · sp_ConsumePart · 审计触发器 · fn_SlaDueAt</span>
            </div>
            <div className="arch-arrow">或</div>
            <div className="arch-node">
              <b>ASP.NET Core 8 API</b>
              <span>dotnet/ 目录：与 TS 版同一套规则的 Minimal API + EF Core</span>
            </div>
          </div>
        </div>
      </Card>

      <div className="layout-main-side">
        <Card title="技术栈" subtitle="每一层都对应岗位要求里的一条">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>层</th>
                  <th>技术选型</th>
                  <th>对应岗位要求</th>
                </tr>
              </thead>
              <tbody>
                {STACK.map(([layer, tech, jd]) => (
                  <tr key={layer}>
                    <td className="strong">{layer}</td>
                    <td>{tech}</td>
                    <td style={{ color: 'var(--muted)' }}>{jd}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="接口清单" subtitle="全部是可被 curl / Postman / jQuery 直接调用的 REST 接口">
          <div className="list">
            {APIS.map(([m, path, use, note]) => (
              <div key={path} className="list-row">
                <span className={`badge tone-${m === 'GET' ? 'accent' : 'violet'}`}>{m}</span>
                <div className="grow">
                  <b className="mono" style={{ fontSize: 11.5 }}>
                    {path}
                  </b>
                  <span>
                    {use} · {note}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card title="岗位要求 → 项目落点对照" subtitle="面试时按这张表讲，一句一条，不空谈">
        <div className="table-wrap">
          <table className="table matrix">
            <thead>
              <tr>
                <th>岗位要求</th>
                <th>本项目中的实现</th>
                <th>代码位置</th>
              </tr>
            </thead>
            <tbody>
              {MATRIX.map(([req, impl, where]) => (
                <tr key={req}>
                  <td>{req}</td>
                  <td>{impl}</td>
                  <td className="mono">{where}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="layout-main-side">
        <Card title="部署到 Vercel + GitHub" subtitle="零数据库、零环境变量，全程免费额度">
          <pre className="code-block">{DEPLOY}</pre>
        </Card>

        <Card title="为什么这样选型" subtitle="取舍说明（面试官一定会问「为什么不用真数据库」）">
          <div className="list">
            <div className="list-row">
              <div className="grow">
                <b>先解决「能演示」再解决「能生产」</b>
                <span>
                  用 localStorage 让项目在任何机器、任何账号上都能一键跑起来，没有环境配置门槛；
                  数据层被收敛在 store.mutate 一个函数里，换 SQL Server 只改这一处。
                </span>
              </div>
            </div>
            <div className="list-row">
              <div className="grow">
                <b>规则一定要放服务端</b>
                <span>
                  状态机校验、判分、指标聚合都在 Route Handler 里再算一遍。前端可以改，服务端说了算。
                </span>
              </div>
            </div>
            <div className="list-row">
              <div className="grow">
                <b>同时给出 .NET + SQL Server 版本</b>
                <span>
                  企业侧真实系统八成是 .NET + SQL Server。dotnet/ 与 sql/ 目录让「我会 C#」这句话有代码可查。
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="note-box">
        <b>面试话术（可直接背）：</b>
        「这个小程序（系统）解决的是信息部最花时间的四件事：需求收集与二次开发、故障响应、设备与备件、员工培训。
        我把工单做成状态机 + SLA 矩阵，流转在服务端再校验一次，避免前端改状态；指标前端算一遍、服务端再复核一遍，
        保证口径一致；备件出库不允许负库存，低于安全库存自动预警；培训测评的答案不下发浏览器。
        整套系统部署在 Vercel，数据先落浏览器，迁移到 SQL Server 时只需要换掉 store 的落盘实现 —— 我在 sql/ 目录里
        已经把对应的存储过程、触发器和函数写好了。」
      </div>
    </>
  );
}
