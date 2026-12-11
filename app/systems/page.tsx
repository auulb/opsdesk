'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useStore } from '@/lib/store';
import { isOpen, SYSTEM_STATUS_LABEL } from '@/lib/sla';
import { pct, relTime } from '@/lib/format';
import { Badge, Btn, Card, Icon, Progress } from '@/components/ui';
import { SysStatusBadge } from '@/components/ticket-bits';
import type { InfoSystem, SystemHealth } from '@/lib/types';

export default function SystemsPage() {
  const { state, now, toast, setSystemStatus, touchSystemCheck } = useStore();
  const [pings, setPings] = useState<Record<string, number | 'checking' | 'fail'>>({});
  const [busyAll, setBusyAll] = useState(false);

  const ping = async (sys: InfoSystem) => {
    setPings((p) => ({ ...p, [sys.id]: 'checking' }));
    const t0 = performance.now();
    try {
      const res = await fetch(`/api/health?svc=${sys.category.toLowerCase()}`, { cache: 'no-store' });
      const data = (await res.json()) as { ok: boolean; uptimeSec: number };
      touchSystemCheck(sys.id, data.ok ? 'online' : 'degraded');
      const latency = Math.round(performance.now() - t0);
      setPings((p) => ({ ...p, [sys.id]: latency }));
      return { ok: data.ok, latency };
    } catch {
      touchSystemCheck(sys.id, 'offline');
      setPings((p) => ({ ...p, [sys.id]: 'fail' }));
      return { ok: false, latency: 0 };
    }
  };

  const pingAll = async () => {
    setBusyAll(true);
    const results = await Promise.all(state.systems.map(ping));
    setBusyAll(false);
    const ok = results.filter((r) => r.ok).length;
    toast(`巡检完成：${ok}/${results.length} 套系统返回 200`, ok === results.length ? 'ok' : 'err');
  };

  const openTicketsOf = (systemId: string) =>
    state.tickets.filter((t) => t.systemId === systemId && isOpen(t)).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>系统台账</h1>
          <p>
            六套生产系统的责任人、版本、数据库与可用率台账。运维日常的三件事在这里闭环：
            <b> 知道有哪些系统 → 定期探活 → 有异常能立刻关联工单</b>。
          </p>
        </div>
        <div className="page-head-actions">
          <Btn variant="primary" onClick={pingAll} disabled={busyAll}>
            <Icon name="refresh" size={14} />
            {busyAll ? '巡检中…' : '一键巡检全部'}
          </Btn>
        </div>
      </div>

      <div className="grid g3">
        {state.systems.map((sys) => {
          const p = pings[sys.id];
          const open = openTicketsOf(sys.id);
          return (
            <Card key={sys.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Badge tone="accent">{sys.category}</Badge>
                    <SysStatusBadge status={sys.status} />
                  </div>
                  <h3 className="card-title" style={{ marginTop: 8, fontSize: 15 }}>
                    {sys.name}
                  </h3>
                  <p className="card-sub">{sys.vendor}</p>
                </div>
                <span className="mono" style={{ fontSize: 10.5 }}>
                  {sys.code}
                </span>
              </div>

              <dl className="kv" style={{ marginTop: 12 }}>
                <dt>访问地址</dt>
                <dd className="mono">
                  {sys.host}:{sys.port}
                </dd>
                <dt>数据库</dt>
                <dd className="mono">{sys.dbName}</dd>
                <dt>版本</dt>
                <dd>{sys.version}</dd>
                <dt>负责人</dt>
                <dd>{sys.owner}</dd>
                <dt>近 30 天</dt>
                <dd>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="mono">{pct(sys.uptime30d, 2)}</span>
                    <div style={{ flex: 1, minWidth: 60 }}>
                      <Progress
                        value={sys.uptime30d}
                        tone={sys.uptime30d >= 99.5 ? 'ok' : sys.uptime30d >= 98 ? 'warn' : 'danger'}
                      />
                    </div>
                  </div>
                </dd>
              </dl>

              {sys.note && (
                <div className="note-box" style={{ marginTop: 10 }}>
                  {sys.note}
                </div>
              )}

              <div className="toolbar" style={{ marginTop: 12 }}>
                <Btn size="sm" onClick={() => ping(sys)} disabled={p === 'checking'}>
                  {p === 'checking' ? '探活中…' : typeof p === 'number' ? `响应 ${p}ms` : p === 'fail' ? '探活失败' : '探活'}
                </Btn>
                <select
                  className="select"
                  style={{ width: 'auto', minWidth: 104 }}
                  value={sys.status}
                  onChange={(e) => {
                    const next = e.target.value as SystemHealth;
                    setSystemStatus(sys.id, next, '手动标记');
                    toast(`${sys.name} 状态已更新为「${SYSTEM_STATUS_LABEL[next]}」`);
                  }}
                >
                  {(Object.keys(SYSTEM_STATUS_LABEL) as SystemHealth[]).map((s) => (
                    <option key={s} value={s}>
                      {SYSTEM_STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
                <Link className="ghost-link" href="/tickets">
                  {open > 0 ? `${open} 条在办工单 →` : '无在办工单'}
                </Link>
              </div>
              <p className="card-sub" style={{ marginTop: 8 }}>
                最近检查：{relTime(sys.lastCheckAt, now)}
              </p>
            </Card>
          );
        })}
      </div>

      <div className="note-box">
        <b>巡检在做什么：</b>每张卡片的「探活」会发起真实的 <span className="code-inline">GET /api/health?svc=xxx</span>
        ，测量往返耗时并把结果写回台账（状态 + 最近检查时间），同时产生一条审计日志。
        生产环境把 healthPath 换成各系统自己的健康接口（例如 <span className="code-inline">/actuator/health</span>、
        <span className="code-inline">/healthcheck.aspx</span>）即可，判断逻辑不用改。
      </div>
    </>
  );
}
