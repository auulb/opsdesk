'use client';

import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import { computeMetrics, isOpen } from '@/lib/sla';
import { daysUntil, fmtDateTime, pct, relTime } from '@/lib/format';
import { Badge, Btn, Card, Empty, Icon, Kpi, Progress } from '@/components/ui';
import { BarList, Donut, Legend, TrendChart } from '@/components/charts';
import { KindBadge, PriorityBadge, SlaBadge, StatusBadge, SysStatusBadge } from '@/components/ticket-bits';
import type { InfoSystem } from '@/lib/types';

type Ping = number | 'checking' | 'fail';

export default function DashboardPage() {
  const { state, now, toast, touchSystemCheck } = useStore();
  const [pings, setPings] = useState<Record<string, Ping>>({});
  const [rechecking, setRechecking] = useState(false);

  const metrics = useMemo(() => computeMetrics(state.tickets, now), [state.tickets, now]);

  const avgUptime = useMemo(
    () => state.systems.reduce((a, s) => a + s.uptime30d, 0) / Math.max(1, state.systems.length),
    [state.systems]
  );
  const downSystems = state.systems.filter((s) => s.status !== 'online');
  const lowStock = state.parts.filter((p) => p.stock <= p.safetyStock);
  const warrantySoon = useMemo(
    () =>
      state.devices
        .filter((d) => d.status !== 'retired' && daysUntil(d.warrantyUntil, now) <= 60)
        .sort((a, b) => Date.parse(a.warrantyUntil) - Date.parse(b.warrantyUntil))
        .slice(0, 5),
    [state.devices, now]
  );
  const urgentOpen = useMemo(
    () =>
      state.tickets
        .filter(isOpen)
        .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
        .slice(0, 5),
    [state.tickets]
  );
  const urgentOpenCount = state.tickets.filter((t) => isOpen(t) && (t.priority === 'P1' || t.priority === 'P2')).length;

  /* ------------------------- 单个系统探活（走真实 HTTP） ------------------------ */
  const pingOne = async (sys: InfoSystem) => {
    setPings((p) => ({ ...p, [sys.id]: 'checking' }));
    const t0 = performance.now();
    try {
      const res = await fetch(`/api/health?svc=${sys.category.toLowerCase()}`, { cache: 'no-store' });
      const data = (await res.json()) as { ok: boolean };
      touchSystemCheck(sys.id, data.ok ? 'online' : 'degraded');
      setPings((p) => ({ ...p, [sys.id]: Math.round(performance.now() - t0) }));
      return data.ok;
    } catch {
      touchSystemCheck(sys.id, 'offline');
      setPings((p) => ({ ...p, [sys.id]: 'fail' }));
      return false;
    }
  };

  const pingAll = async () => {
    const results = await Promise.all(state.systems.map(pingOne));
    const ok = results.filter(Boolean).length;
    toast(
      ok === results.length ? `全部 ${ok} 套系统探活通过` : `探活完成：${ok}/${results.length} 正常`,
      ok === results.length ? 'ok' : 'err'
    );
  };

  /* --------------------------- 服务端指标复核 --------------------------- */
  const serverRecheck = async () => {
    setRechecking(true);
    try {
      const res = await fetch('/api/metrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tickets: state.tickets }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        metrics?: { slaRate: number; mttrHours: number; breached: number };
      };
      if (!res.ok || !data.ok || !data.metrics) {
        toast(data.error ?? '服务端复核失败', 'err');
        return;
      }
      const same = Math.abs(data.metrics.slaRate - metrics.slaRate) < 0.05;
      toast(
        `服务端复核：SLA ${data.metrics.slaRate}% · MTTR ${data.metrics.mttrHours}h · 超期 ${data.metrics.breached} 件 ${
          same ? '（与本地一致）' : '（与本地有差异，请检查数据）'
        }`,
        same ? 'ok' : 'info'
      );
    } catch {
      toast('复核请求失败，请检查网络', 'err');
    } finally {
      setRechecking(false);
    }
  };

  const donutSlices = [
    { label: '需求/二次开发', value: metrics.byKind.requirement, color: 'var(--violet)' },
    { label: '故障报修', value: metrics.byKind.incident, color: 'var(--danger)' },
    { label: '变更申请', value: metrics.byKind.change, color: 'var(--accent)' },
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>运维驾驶舱</h1>
          <p>
            华翔精工（虚构）信息部 — 覆盖 OA / ERP / MES / QMS / WMS / CRM 六套系统的工单、SLA、设备与备件总览。
            数据实时来自浏览器本地工作区，指标口径与 <span className="code-inline">/api/metrics</span> 服务端复核一致。
          </p>
        </div>
        <div className="page-head-actions">
          <Btn onClick={serverRecheck} disabled={rechecking}>
            <Icon name="check" size={14} />
            {rechecking ? '复核中…' : '服务端复核指标'}
          </Btn>
          <Btn variant="primary" onClick={pingAll}>
            <Icon name="refresh" size={14} />
            全部系统探活
          </Btn>
        </div>
      </div>

      {/* ---------------------------- KPI 行 ---------------------------- */}
      <div className="grid g5">
        <Kpi
          label="在办工单"
          value={metrics.open}
          unit="件"
          tone="accent"
          icon={<Icon name="ticket" />}
          hint={`其中 P1/P2 共 ${urgentOpenCount} 件 · 累计 ${metrics.total} 件`}
        />
        <Kpi
          label="已超期工单"
          value={metrics.breached}
          unit="件"
          tone="danger"
          icon={<Icon name="alert" />}
          hint={`另有 ${metrics.warning} 件剩余时间不足 25%`}
        />
        <Kpi
          label="SLA 达成率"
          value={metrics.slaRate}
          unit="%"
          tone={metrics.slaRate >= 90 ? 'ok' : metrics.slaRate >= 80 ? 'warn' : 'danger'}
          icon={<Icon name="clock" />}
          hint={`按已关闭工单统计 · 平均解决 ${metrics.mttrHours}h`}
        />
        <Kpi
          label="系统平均可用率"
          value={avgUptime.toFixed(2)}
          unit="%"
          tone={downSystems.length ? 'warn' : 'ok'}
          icon={<Icon name="server" />}
          hint={`${state.systems.length} 套系统 · 当前异常 ${downSystems.length} 套`}
        />
        <Kpi
          label="备件预警"
          value={lowStock.length}
          unit="项"
          tone={lowStock.length ? 'warn' : 'ok'}
          icon={<Icon name="box" />}
          hint={`二次开发累计投入 ${metrics.effortHours} 人时`}
        />
      </div>

      {/* ------------------------- 趋势 + 构成 ------------------------- */}
      <div className="layout-main-side">
        <Card
          title="工单开单 / 关单趋势（近 8 周）"
          subtitle="按周统计，用于判断运维压力与需求交付节奏"
          actions={<Legend items={[{ label: '开单', cls: 'line-a' }, { label: '关单', cls: 'line-b' }]} />}
        >
          <TrendChart data={metrics.trend} />
          <div className="stat-inline" style={{ marginTop: 14 }}>
            <div>
              <b>{metrics.closed}</b>
              <span>已关闭</span>
            </div>
            <div>
              <b>{metrics.byStatus.submitted}</b>
              <span>待受理</span>
            </div>
            <div>
              <b>{metrics.byStatus.developing + metrics.byStatus.assigned}</b>
              <span>处理中</span>
            </div>
            <div>
              <b>{metrics.byStatus.verifying}</b>
              <span>待验证</span>
            </div>
            <div>
              <b>{metrics.byStatus.rejected}</b>
              <span>已驳回</span>
            </div>
          </div>
        </Card>

        <Card title="工单构成" subtitle="按类型与优先级分布" >
          <Donut slices={donutSlices} centerValue={String(metrics.total)} centerLabel="工单总数" />
          <div style={{ marginTop: 16 }}>
            <p className="section-title">优先级分布</p>
            <BarList
              items={[
                { label: 'P1 紧急', value: metrics.byPriority.P1, color: 'var(--danger)' },
                { label: 'P2 高', value: metrics.byPriority.P2, color: 'var(--warn)' },
                { label: 'P3 中', value: metrics.byPriority.P3, color: 'var(--accent)' },
                { label: 'P4 低', value: metrics.byPriority.P4, color: 'var(--muted)' },
              ]}
            />
          </div>
        </Card>
      </div>

      {/* ------------------------ 系统健康 + 提醒 ------------------------ */}
      <div className="layout-main-side">
        <Card
          title="系统健康巡检"
          subtitle="点击「探活」会真实请求 /api/health，返回后刷新状态与时间"
          actions={<Btn size="sm" onClick={pingAll}>一键探活</Btn>}
          flush
        >
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>系统</th>
                  <th>状态</th>
                  <th className="num">30 天可用率</th>
                  <th>最近检查</th>
                  <th>探活</th>
                </tr>
              </thead>
              <tbody>
                {state.systems.map((sys) => {
                  const p = pings[sys.id];
                  return (
                    <tr key={sys.id}>
                      <td>
                        <div className="cell-title">
                          <b>
                            {sys.category} · {sys.name}
                          </b>
                          <span>
                            {sys.host}:{sys.port} · {sys.dbName}
                          </span>
                        </div>
                      </td>
                      <td>
                        <SysStatusBadge status={sys.status} />
                      </td>
                      <td className="num">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-end' }}>
                          <span style={{ width: 46 }}>{pct(sys.uptime30d, 2)}</span>
                          <div style={{ width: 56 }}>
                            <Progress
                              value={sys.uptime30d}
                              tone={sys.uptime30d >= 99.5 ? 'ok' : sys.uptime30d >= 98 ? 'warn' : 'danger'}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="mono">{relTime(sys.lastCheckAt, now)}</td>
                      <td>
                        <Btn size="sm" variant="subtle" onClick={() => pingOne(sys)} disabled={p === 'checking'}>
                          {p === 'checking'
                            ? '探活中…'
                            : typeof p === 'number'
                              ? `${p}ms`
                              : p === 'fail'
                                ? '失败，重试'
                                : '探活'}
                        </Btn>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="grid" style={{ gap: 14 }}>
          <Card title="最紧急的在办工单" subtitle="按 SLA 截止时间排序" actions={<Link className="ghost-link" href="/tickets">全部 →</Link>}>
            <div className="list">
              {urgentOpen.map((t) => (
                <Link key={t.id} href={`/tickets?focus=${t.id}`} className="list-row">
                  <div className="grow">
                    <b>{t.title}</b>
                    <span>
                      {t.code} · {t.assignee} · 截止 {fmtDateTime(t.dueAt)}
                    </span>
                  </div>
                  <SlaBadge ticket={t} now={now} />
                </Link>
              ))}
              {urgentOpen.length === 0 && <Empty title="没有在办工单" desc="所有工单都已关闭" />}
            </div>
          </Card>

          <Card title="待办提醒" subtitle="保修到期与安全库存">
            <div className="list">
              {warrantySoon.map((d) => {
                const days = daysUntil(d.warrantyUntil, now);
                return (
                  <div key={d.id} className="list-row">
                    <div className="grow">
                      <b>{d.name}</b>
                      <span>
                        {d.code} · {d.brand} {d.model}
                      </span>
                    </div>
                    <Badge tone={days < 0 ? 'danger' : days <= 30 ? 'warn' : 'muted'}>
                      {days < 0 ? `已过保 ${Math.abs(days)} 天` : `保修剩 ${days} 天`}
                    </Badge>
                  </div>
                );
              })}
              {lowStock.map((p) => (
                <div key={p.id} className="list-row">
                  <div className="grow">
                    <b>{p.name}</b>
                    <span>
                      {p.code} · 当前 {p.stock} {p.unit} / 安全 {p.safetyStock} {p.unit}
                    </span>
                  </div>
                  <Badge tone={p.stock === 0 ? 'danger' : 'warn'}>库存预警</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* --------------------------- 最近动态 --------------------------- */}
      <Card title="最近操作动态" subtitle="全部写入审计日志，可追溯到人" actions={<Link className="ghost-link" href="/audit">查看日志 →</Link>}>
        <div className="list">
          {state.logs.slice(0, 6).map((log) => (
            <div key={log.id} className="list-row">
              <Badge tone="neutral">{log.actor}</Badge>
              <div className="grow">
                <b>
                  {log.action} · <span className="code-inline">{log.target}</span>
                </b>
                <span>{log.detail}</span>
              </div>
              <span className="mono">{fmtDateTime(log.at)}</span>
            </div>
          ))}
        </div>
      </Card>

      <div className="note-box">
        <b>演示提示：</b>KPI 与图表全部由前端按同一套 <span className="code-inline">lib/sla.ts</span> 规则实时计算；
        点「服务端复核指标」会把工单快照 POST 给 <span className="code-inline">/api/metrics</span>，
        由服务端用同一份规则重算并比对，用于验证多端口径一致 —— 这是真实项目里最容易出事故的地方。
      </div>
    </>
  );
}
