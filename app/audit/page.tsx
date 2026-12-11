'use client';

import React, { useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import { fmtDateTime, relTime } from '@/lib/format';
import { Badge, Card, Empty, Icon } from '@/components/ui';

export default function AuditPage() {
  const { state, now } = useStore();
  const [actor, setActor] = useState('all');
  const [action, setAction] = useState('all');
  const [keyword, setKeyword] = useState('');

  const actors = useMemo(() => Array.from(new Set(state.logs.map((l) => l.actor))), [state.logs]);
  const actions = useMemo(() => Array.from(new Set(state.logs.map((l) => l.action))), [state.logs]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return state.logs
      .filter((l) => (actor === 'all' ? true : l.actor === actor))
      .filter((l) => (action === 'all' ? true : l.action === action))
      .filter((l) =>
        kw ? [l.detail, l.target, l.action, l.actor].join(' ').toLowerCase().includes(kw) : true
      )
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [state.logs, actor, action, keyword]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>审计日志</h1>
          <p>
            所有写操作（提交工单、状态流转、指派、系统状态变更、备件出入库、培训测评、设备变更）
            都会由 store 的单一写入口自动留痕：<b>谁、什么时候、对什么对象、做了什么</b>。
            这既是运维合规要求，也是排障时还原现场的第一手材料。
          </p>
        </div>
      </div>

      <Card flush>
        <div className="card-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="toolbar">
            <div className="search-box">
              <Icon name="search" size={14} />
              <input
                className="input"
                placeholder="搜索对象 / 明细"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>
            <select className="select" value={actor} onChange={(e) => setActor(e.target.value)}>
              <option value="all">全部操作人</option>
              {actors.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <select className="select" value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="all">全部动作</option>
              {actions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <span className="card-sub">共 {filtered.length} 条记录</span>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>时间</th>
                <th>操作人</th>
                <th>动作</th>
                <th>对象</th>
                <th>明细</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l.id}>
                  <td className="mono">
                    {fmtDateTime(l.at)}
                    <span style={{ marginLeft: 6, color: 'var(--muted)' }}>({relTime(l.at, now)})</span>
                  </td>
                  <td>
                    <Badge tone="neutral">{l.actor}</Badge>
                  </td>
                  <td>{l.action}</td>
                  <td className="mono">{l.target}</td>
                  <td>{l.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && <Empty title="没有匹配的日志" desc="试试调整筛选条件" />}
        </div>
      </Card>

      <div className="note-box">
        <b>为什么把审计做在 store 层：</b>如果把写日志散落在各个页面事件里，一定会漏记。
        本项目所有变更都必须经过 <span className="code-inline">mutate()</span>，
        日志与数据在同一次状态更新中写入，天然保证「有变更就有日志」。
        迁移到真实数据库时，这一层会换成 SQL Server 触发器（见
        <span className="code-inline"> sql/sqlserver/03_triggers.sql</span>），业务代码零改动。
      </div>
    </>
  );
}
