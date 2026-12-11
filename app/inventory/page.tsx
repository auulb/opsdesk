'use client';

import React, { useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import { fmtDateTime } from '@/lib/format';
import { Badge, Btn, Card, Empty, Field, Icon, Modal, Progress } from '@/components/ui';
import type { SparePart, StockMoveType } from '@/lib/types';

export default function InventoryPage() {
  const { state, now, toast, stockMove } = useStore();
  const [modal, setModal] = useState<{ open: boolean; partId?: string; type: StockMoveType }>({
    open: false,
    type: 'out',
  });
  const [qty, setQty] = useState('1');
  const [ticketCode, setTicketCode] = useState('');
  const [note, setNote] = useState('');

  const lowStock = state.parts.filter((p) => p.stock <= p.safetyStock);
  const monthOut = useMemo(
    () =>
      state.moves
        .filter((m) => m.type === 'out' && now - Date.parse(m.at) < 30 * 86400_000)
        .reduce((a, m) => a + m.qty, 0),
    [state.moves, now]
  );
  const totalValue = state.parts.reduce((a, p) => a + p.stock, 0);

  const openMove = (type: StockMoveType, partId?: string) => {
    setModal({ open: true, partId, type });
    setQty('1');
    setTicketCode('');
    setNote('');
  };

  const submit = () => {
    const partId = modal.partId ?? state.parts[0]?.id;
    if (!partId) return;
    const r = stockMove(partId, modal.type, Number(qty), {
      ticketCode: ticketCode.trim() || undefined,
      note: note.trim() || undefined,
    });
    toast(r.message, r.ok ? 'ok' : 'err');
    if (r.ok) setModal({ open: false, type: modal.type });
  };

  const currentPart = state.parts.find((p) => p.id === modal.partId) ?? state.parts[0];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>备件库存</h1>
          <p>
            备件即库存：出库前必须校验可用量（不允许负库存），低于安全库存自动预警。
            出库可关联工单号，用于把维修成本归集到具体设备 —— 与 WMS / ERP 的备件领用规则一致。
          </p>
        </div>
        <div className="page-head-actions">
          <Btn onClick={() => openMove('in')}>
            <Icon name="plus" size={14} />
            入库
          </Btn>
          <Btn variant="primary" onClick={() => openMove('out')}>
            出库领用
          </Btn>
        </div>
      </div>

      <div className="grid g4">
        <Card>
          <div className="stat-inline">
            <div>
              <b>{state.parts.length}</b>
              <span>备件品类</span>
            </div>
            <div>
              <b>{totalValue}</b>
              <span>在库件数</span>
            </div>
          </div>
        </Card>
        <Card>
          <div className="stat-inline">
            <div>
              <b style={{ color: lowStock.length ? 'var(--warn)' : undefined }}>{lowStock.length}</b>
              <span>低于安全库存</span>
            </div>
          </div>
        </Card>
        <Card>
          <div className="stat-inline">
            <div>
              <b>{monthOut}</b>
              <span>近 30 天出库</span>
            </div>
          </div>
        </Card>
        <Card>
          <div className="stat-inline">
            <div>
              <b>{state.moves.length}</b>
              <span>流水记录</span>
            </div>
          </div>
        </Card>
      </div>

      <Card title="备件库存" subtitle="安全库存线以下的备件会用红色进度条提示" flush>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>备件</th>
                <th>编码</th>
                <th>库存水位</th>
                <th className="num">在库</th>
                <th className="num">安全线</th>
                <th>库位</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {state.parts.map((p) => {
                const ratio = Math.min(100, (p.stock / Math.max(1, p.safetyStock * 2)) * 100);
                const low = p.stock <= p.safetyStock;
                return (
                  <tr key={p.id}>
                    <td>
                      <div className="cell-title">
                        <b>{p.name}</b>
                        <span>{p.spec}</span>
                      </div>
                    </td>
                    <td className="mono">{p.code}</td>
                    <td style={{ minWidth: 150 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ flex: 1 }}>
                          <Progress value={ratio} tone={p.stock === 0 ? 'danger' : low ? 'warn' : 'ok'} />
                        </div>
                        {low && <Badge tone={p.stock === 0 ? 'danger' : 'warn'}>{p.stock === 0 ? '缺货' : '预警'}</Badge>}
                      </div>
                    </td>
                    <td className="num strong">{p.stock}</td>
                    <td className="num">{p.safetyStock}</td>
                    <td className="mono">{p.location}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <Btn size="sm" variant="subtle" onClick={() => openMove('in', p.id)}>
                          入库
                        </Btn>
                        <Btn size="sm" variant="subtle" onClick={() => openMove('out', p.id)}>
                          出库
                        </Btn>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="出入库流水" subtitle="最近 12 条，关联工单便于追溯">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>时间</th>
                <th>类型</th>
                <th>备件</th>
                <th className="num">数量</th>
                <th>操作人</th>
                <th>关联工单</th>
                <th>备注</th>
              </tr>
            </thead>
            <tbody>
              {state.moves.slice(0, 12).map((m) => {
                const part = state.parts.find((p) => p.id === m.partId);
                return (
                  <tr key={m.id}>
                    <td className="mono">{fmtDateTime(m.at)}</td>
                    <td>
                      <Badge tone={m.type === 'in' ? 'ok' : 'violet'}>{m.type === 'in' ? '入库' : '出库'}</Badge>
                    </td>
                    <td>{part?.name ?? m.partId}</td>
                    <td className="num strong">
                      {m.type === 'in' ? '+' : '-'}
                      {m.qty}
                    </td>
                    <td>{m.operator}</td>
                    <td className="mono">{m.ticketCode ?? '—'}</td>
                    <td className="muted" style={{ color: 'var(--muted)' }}>
                      {m.note ?? '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {state.moves.length === 0 && <Empty title="还没有出入库流水" />}
        </div>
      </Card>

      <Modal
        open={modal.open}
        title={modal.type === 'in' ? '备件入库' : '备件出库领用'}
        subtitle={
          modal.type === 'out'
            ? '出库前会校验可用库存；库存不足将被直接拒绝（不允许负库存）'
            : '入库会同步更新库存水位并解除预警'
        }
        onClose={() => setModal({ open: false, type: modal.type })}
        footer={
          <>
            <Btn variant="subtle" onClick={() => setModal({ open: false, type: modal.type })}>
              取消
            </Btn>
            <Btn variant="primary" onClick={submit}>
              确认{modal.type === 'in' ? '入库' : '出库'}
            </Btn>
          </>
        }
      >
        <div className="form-grid">
          <div className="span-2">
            <Field label="备件" required>
              <select
                className="select"
                value={modal.partId ?? state.parts[0]?.id ?? ''}
                onChange={(e) => setModal((m) => ({ ...m, partId: e.target.value }))}
              >
                {state.parts.map((p: SparePart) => (
                  <option key={p.id} value={p.id}>
                    {p.name}（{p.code}）· 在库 {p.stock} {p.unit}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="数量" required hint={currentPart ? `当前在库 ${currentPart.stock} ${currentPart.unit}` : ''}>
            <input className="input" type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
          <Field label="关联工单号" hint="建议填写，便于成本归集">
            <input
              className="input"
              placeholder="INC-20261209-004"
              value={ticketCode}
              onChange={(e) => setTicketCode(e.target.value)}
            />
          </Field>
          <div className="span-2">
            <Field label="备注">
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="更换仓库针式打印机打印头" />
            </Field>
          </div>
        </div>
      </Modal>
    </>
  );
}
