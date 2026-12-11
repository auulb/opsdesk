'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useStore, type NewTicketInput } from '@/lib/store';
import { TICKET_FLOW, SLA_HOURS, KIND_LABEL, PRIORITY_LABEL, STATUS_LABEL, isOpen } from '@/lib/sla';
import { fmtDateTime, relTime } from '@/lib/format';
import { Badge, Btn, Card, Drawer, Empty, Field, Icon, Modal, Tabs } from '@/components/ui';
import { KindBadge, PriorityBadge, SlaBadge, StatusBadge } from '@/components/ticket-bits';
import type { Priority, Ticket, TicketKind, TicketStatus } from '@/lib/types';

const ASSIGNEES = ['王静', '李思远', '郑海涛', '待指派'];

type StatusFilter = 'all' | TicketStatus;

export default function TicketsPage() {
  const { state, now, toast, createTicket, transitionTicket, assignTicket } = useStore();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [kindFilter, setKindFilter] = useState<'all' | TicketKind>('all');
  const [keyword, setKeyword] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  /* 支持从驾驶舱跳转过来直接打开详情：/tickets?focus=tk-1005 */
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('focus');
    if (id) setOpenId(id);
  }, []);

  const counts = useMemo(() => {
    const base: Record<string, number> = { all: state.tickets.length };
    for (const s of Object.keys(STATUS_LABEL) as TicketStatus[]) {
      base[s] = state.tickets.filter((t) => t.status === s).length;
    }
    return base;
  }, [state.tickets]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return state.tickets
      .filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter))
      .filter((t) => (kindFilter === 'all' ? true : t.kind === kindFilter))
      .filter((t) =>
        kw
          ? t.title.toLowerCase().includes(kw) ||
            t.code.toLowerCase().includes(kw) ||
            t.requester.toLowerCase().includes(kw) ||
            t.assignee.toLowerCase().includes(kw)
          : true
      )
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [state.tickets, statusFilter, kindFilter, keyword]);

  const active = state.tickets.find((t) => t.id === openId) ?? null;

  /* ---------------------- 状态流转：先问服务端规则 ---------------------- */
  const doTransition = async (t: Ticket, to: TicketStatus) => {
    setBusy(true);
    try {
      const res = await fetch('/api/ticket-transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: t.status, to, actor: state.currentUser, priority: t.priority }),
      });
      const data = (await res.json()) as { ok: boolean; allowed: boolean; reason?: string | null };
      if (!res.ok || !data.ok) {
        toast('服务端校验请求异常', 'err');
        return;
      }
      if (!data.allowed) {
        toast(data.reason ?? '服务端拒绝该流转', 'err');
        return;
      }
      const r = transitionTicket(t.id, to);
      toast(r.ok ? `${r.message}（服务端规则校验通过）` : r.message, r.ok ? 'ok' : 'err');
    } catch {
      toast('网络异常，流转失败', 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>工单中心</h1>
          <p>
            需求整理与二次开发、故障报修、变更申请统一入口。每条工单按优先级自动推算 SLA 截止时间，
            状态流转由服务端 <span className="code-inline">/api/ticket-transition</span> 二次校验后才落库。
          </p>
        </div>
        <div className="page-head-actions">
          <Btn variant="primary" onClick={() => setCreating(true)}>
            <Icon name="plus" size={14} />
            新建工单
          </Btn>
        </div>
      </div>

      <div className="grid g4">
        <Card>
          <div className="stat-inline">
            <div>
              <b>{state.tickets.filter(isOpen).length}</b>
              <span>在办</span>
            </div>
            <div>
              <b>{counts.developing}</b>
              <span>处理中</span>
            </div>
            <div>
              <b>{counts.verifying}</b>
              <span>待验证</span>
            </div>
            <div>
              <b>{counts.closed}</b>
              <span>已关闭</span>
            </div>
          </div>
        </Card>
        <Card>
          <div className="stat-inline">
            {(['P1', 'P2', 'P3', 'P4'] as Priority[]).map((p) => (
              <div key={p}>
                <b>{state.tickets.filter((t) => t.priority === p && isOpen(t)).length}</b>
                <span>{p} 在办</span>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <p className="section-title">SLA 时限矩阵</p>
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            {(['P1', 'P2', 'P3', 'P4'] as Priority[]).map((p) => (
              <Badge key={p} tone={p === 'P1' ? 'danger' : p === 'P2' ? 'warn' : 'accent'}>
                {p} · {SLA_HOURS[p]}h
              </Badge>
            ))}
          </div>
        </Card>
        <Card>
          <p className="section-title">本周新增 / 关闭</p>
          <div className="stat-inline" style={{ marginTop: 6 }}>
            <div>
              <b>
                {
                  state.tickets.filter((t) => now - Date.parse(t.createdAt) < 7 * 86400_000)
                    .length
                }
              </b>
              <span>7 天开单</span>
            </div>
            <div>
              <b>
                {
                  state.tickets.filter((t) => t.closedAt && now - Date.parse(t.closedAt) < 7 * 86400_000)
                    .length
                }
              </b>
              <span>7 天关单</span>
            </div>
          </div>
        </Card>
      </div>

      <Card flush>
        <div className="card-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <Tabs<StatusFilter>
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: '全部', count: counts.all },
              ...(Object.keys(STATUS_LABEL) as TicketStatus[]).map((s) => ({
                value: s as StatusFilter,
                label: STATUS_LABEL[s],
                count: counts[s],
              })),
            ]}
          />
          <div className="toolbar">
            <div className="search-box">
              <Icon name="search" size={14} />
              <input
                className="input"
                placeholder="搜索标题 / 单号 / 人员"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>
            <select
              className="select"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as 'all' | TicketKind)}
            >
              <option value="all">全部类型</option>
              {(Object.keys(KIND_LABEL) as TicketKind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>工单</th>
                <th>类型</th>
                <th>优先级</th>
                <th>状态</th>
                <th>处理人</th>
                <th>SLA</th>
                <th>截止时间</th>
                <th>更新时间</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id} className="row-click" onClick={() => setOpenId(t.id)}>
                  <td>
                    <div className="cell-title">
                      <b>{t.title}</b>
                      <span className="mono">{t.code}</span>
                    </div>
                  </td>
                  <td>
                    <KindBadge kind={t.kind} />
                  </td>
                  <td>
                    <PriorityBadge priority={t.priority} />
                  </td>
                  <td>
                    <StatusBadge status={t.status} />
                  </td>
                  <td>{t.assignee}</td>
                  <td>
                    <SlaBadge ticket={t} now={now} />
                  </td>
                  <td className="mono">{fmtDateTime(t.dueAt)}</td>
                  <td className="mono">{relTime(t.updatedAt, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && <Empty title="没有匹配的工单" desc="试着清空筛选条件或新建一条工单" />}
        </div>
      </Card>

      {/* ------------------------------ 详情抽屉 ------------------------------ */}
      <Drawer
        open={!!active}
        title={active ? active.title : ''}
        subtitle={active ? `${active.code} · 由 ${active.requester} 提交 · ${fmtDateTime(active.createdAt)}` : ''}
        onClose={() => setOpenId(null)}
        footer={
          active && (
            <>
              <Btn variant="subtle" onClick={() => setOpenId(null)}>
                关闭
              </Btn>
              {TICKET_FLOW[active.status].map((next) => (
                <Btn
                  key={next}
                  variant={next === 'closed' ? 'primary' : 'ghost'}
                  disabled={busy}
                  onClick={() => doTransition(active, next)}
                >
                  → {STATUS_LABEL[next]}
                </Btn>
              ))}
            </>
          )
        }
      >
        {active && (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <KindBadge kind={active.kind} />
              <PriorityBadge priority={active.priority} />
              <StatusBadge status={active.status} />
              <SlaBadge ticket={active} now={now} />
            </div>

            <dl className="kv">
              <dt>提交人</dt>
              <dd>{active.requester}</dd>
              <dt>处理人</dt>
              <dd>{active.assignee}</dd>
              <dt>关联系统</dt>
              <dd>
                {active.systemId
                  ? state.systems.find((s) => s.id === active.systemId)?.name ?? active.systemId
                  : '—'}
              </dd>
              <dt>关联设备</dt>
              <dd>
                {active.deviceId
                  ? state.devices.find((d) => d.id === active.deviceId)?.name ?? active.deviceId
                  : '—'}
              </dd>
              <dt>SLA 截止</dt>
              <dd className="mono">{fmtDateTime(active.dueAt)}（{SLA_HOURS[active.priority]}h 时限）</dd>
              <dt>关闭时间</dt>
              <dd className="mono">{active.closedAt ? fmtDateTime(active.closedAt) : '—'}</dd>
              <dt>投入工时</dt>
              <dd>{active.effortHours ? `${active.effortHours} 人时` : '尚未登记'}</dd>
            </dl>

            <div>
              <p className="section-title">需求/故障描述</p>
              <div className="note-box" style={{ marginTop: 6 }}>
                {active.description}
              </div>
            </div>

            {isOpen(active) && (
              <Field label="指派处理人" hint="指派后状态自动进入「已指派」">
                <select
                  className="select"
                  value={active.assignee}
                  onChange={(e) => {
                    const r = assignTicket(active.id, e.target.value);
                    toast(r.message, r.ok ? 'ok' : 'err');
                  }}
                >
                  {ASSIGNEES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <div>
              <p className="section-title">处理时间线</p>
              <ul className="timeline" style={{ marginTop: 10 }}>
                {active.timeline
                  .slice()
                  .reverse()
                  .map((item, i) => (
                    <li key={`${item.at}-${i}`}>
                      <div className="tl-head">
                        <b>{item.action}</b>
                        <span className="tl-time">{item.actor} · {fmtDateTime(item.at)}</span>
                      </div>
                      {item.note && <p className="tl-note">{item.note}</p>}
                    </li>
                  ))}
              </ul>
            </div>

            <div className="note-box">
              <b>状态机：</b>
              {STATUS_LABEL[active.status]} → 可流转到{' '}
              {TICKET_FLOW[active.status].length
                ? TICKET_FLOW[active.status].map((s) => STATUS_LABEL[s]).join(' / ')
                : '（终态，不可再流转）'}
              <br />
              点击底部按钮会先请求服务端校验，服务端拒绝时会给出具体原因。
            </div>
          </>
        )}
      </Drawer>

      {/* ------------------------------ 新建工单 ------------------------------ */}
      <NewTicketModal
        open={creating}
        onClose={() => setCreating(false)}
        onSubmit={(input) => {
          const r = createTicket(input);
          toast(r.message, r.ok ? 'ok' : 'err');
          if (r.ok) setCreating(false);
        }}
        systems={state.systems.map((s) => ({ id: s.id, label: `${s.category} · ${s.name}` }))}
        devices={state.devices.map((d) => ({ id: d.id, label: `${d.code} · ${d.name}` }))}
        currentUser={state.currentUser}
      />
    </>
  );
}

function NewTicketModal({
  open,
  onClose,
  onSubmit,
  systems,
  devices,
  currentUser,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: NewTicketInput) => void;
  systems: { id: string; label: string }[];
  devices: { id: string; label: string }[];
  currentUser: string;
}) {
  const [kind, setKind] = useState<TicketKind>('requirement');
  const [priority, setPriority] = useState<Priority>('P3');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [systemId, setSystemId] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [requester, setRequester] = useState(currentUser);

  const dueText = useMemo(() => {
    const d = new Date(Date.now() + SLA_HOURS[priority] * 3600_000);
    return fmtDateTime(d.toISOString());
  }, [priority]);

  return (
    <Modal
      open={open}
      title="新建工单"
      subtitle={`SLA 截止时间将自动计算为 ${dueText}（${SLA_HOURS[priority]} 小时）`}
      onClose={onClose}
      footer={
        <>
          <Btn variant="subtle" onClick={onClose}>
            取消
          </Btn>
          <Btn
            variant="primary"
            onClick={() =>
              onSubmit({
                kind,
                priority,
                title,
                description,
                systemId: systemId || undefined,
                deviceId: deviceId || undefined,
                requester: requester.trim() || currentUser,
              })
            }
          >
            提交工单
          </Btn>
        </>
      }
    >
      <div className="form-grid">
        <Field label="工单类型" required>
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value as TicketKind)}>
            {(Object.keys(KIND_LABEL) as TicketKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="优先级" required hint="P1 4h · P2 8h · P3 24h · P4 72h">
          <select className="select" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            {(Object.keys(PRIORITY_LABEL) as Priority[]).map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
        </Field>
        <div className="span-2">
          <Field label="工单标题" required>
            <input
              className="input"
              placeholder="例如：MES 报工页面增加不良品分类下拉"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
        </div>
        <div className="span-2">
          <Field label="问题/需求描述" required hint="越具体越好：涉及谁、哪个页面、期望效果、影响范围">
            <textarea
              className="textarea"
              placeholder="例如：车间反馈报工界面不良品原因只能手写备注，统计口径不统一，需要增加下拉选择并在提交时校验…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        </div>
        <Field label="关联系统">
          <select className="select" value={systemId} onChange={(e) => setSystemId(e.target.value)}>
            <option value="">不关联</option>
            {systems.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="关联设备">
          <select className="select" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
            <option value="">不关联</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="span-2">
          <Field label="提交人">
            <input className="input" value={requester} onChange={(e) => setRequester(e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
