'use client';

import React, { useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import { daysUntil, fmtDate } from '@/lib/format';
import { DEVICE_STATUS_LABEL, DEVICE_TYPE_LABEL } from '@/lib/sla';
import { Badge, Btn, Card, Empty, Field, Icon, Modal } from '@/components/ui';
import { DeviceStatusBadge, DeviceTypeBadge } from '@/components/ticket-bits';
import type { Device, DeviceStatus, DeviceType } from '@/lib/types';

export default function DevicesPage() {
  const { state, now, toast, addDevice, setDeviceStatus } = useStore();
  const [typeFilter, setTypeFilter] = useState<'all' | DeviceType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DeviceStatus>('all');
  const [keyword, setKeyword] = useState('');
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return state.devices
      .filter((d) => (typeFilter === 'all' ? true : d.type === typeFilter))
      .filter((d) => (statusFilter === 'all' ? true : d.status === statusFilter))
      .filter((d) =>
        kw
          ? [d.name, d.code, d.sn, d.owner, d.ip ?? '', d.location].join(' ').toLowerCase().includes(kw)
          : true
      )
      .sort((a, b) => Date.parse(a.warrantyUntil) - Date.parse(b.warrantyUntil));
  }, [state.devices, typeFilter, statusFilter, keyword]);

  const stats = useMemo(() => {
    const byType: Record<string, number> = {};
    for (const d of state.devices) byType[d.type] = (byType[d.type] ?? 0) + 1;
    return {
      total: state.devices.length,
      repair: state.devices.filter((d) => d.status === 'repair').length,
      expiring: state.devices.filter((d) => d.status !== 'retired' && daysUntil(d.warrantyUntil, now) <= 60).length,
      byType,
    };
  }, [state.devices, now]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>设备台账</h1>
          <p>
            服务器、办公电脑、打印机、网络设备的全生命周期台账：SN、位置、责任人、保修状态。
            保修到期与过保设备在清单里高亮，是年度更换预算的直接依据。
          </p>
        </div>
        <div className="page-head-actions">
          <Btn variant="primary" onClick={() => setCreating(true)}>
            <Icon name="plus" size={14} />
            新增设备
          </Btn>
        </div>
      </div>

      <div className="grid g5">
        <Card>
          <div className="stat-inline">
            <div>
              <b>{stats.total}</b>
              <span>设备总数</span>
            </div>
            <div>
              <b>{stats.repair}</b>
              <span>维修中</span>
            </div>
          </div>
        </Card>
        <Card>
          <div className="stat-inline">
            <div>
              <b>{stats.expiring}</b>
              <span>60 天内到期/已过保</span>
            </div>
          </div>
        </Card>
        {(['server', 'pc', 'printer'] as DeviceType[]).map((t) => (
          <Card key={t}>
            <div className="stat-inline">
              <div>
                <b>{stats.byType[t] ?? 0}</b>
                <span>{DEVICE_TYPE_LABEL[t]}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Card flush>
        <div className="card-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="toolbar">
            <div className="search-box">
              <Icon name="search" size={14} />
              <input
                className="input"
                placeholder="搜索名称 / SN / IP / 责任人"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>
            <select
              className="select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | DeviceType)}
            >
              <option value="all">全部类型</option>
              {(Object.keys(DEVICE_TYPE_LABEL) as DeviceType[]).map((t) => (
                <option key={t} value={t}>
                  {DEVICE_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | DeviceStatus)}
            >
              <option value="all">全部状态</option>
              {(Object.keys(DEVICE_STATUS_LABEL) as DeviceStatus[]).map((s) => (
                <option key={s} value={s}>
                  {DEVICE_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <span className="card-sub">共 {filtered.length} 台，按保修到期时间排序</span>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>设备</th>
                <th>类型</th>
                <th>型号 / SN</th>
                <th>IP / 位置</th>
                <th>责任人</th>
                <th>保修</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => {
                const days = daysUntil(d.warrantyUntil, now);
                return (
                  <tr key={d.id}>
                    <td>
                      <div className="cell-title">
                        <b>{d.name}</b>
                        <span className="mono">{d.code}</span>
                      </div>
                    </td>
                    <td>
                      <DeviceTypeBadge type={d.type} />
                    </td>
                    <td>
                      <div className="cell-title">
                        <span style={{ color: 'var(--text-2)' }}>
                          {d.brand} {d.model}
                        </span>
                        <span className="mono">SN {d.sn}</span>
                      </div>
                    </td>
                    <td>
                      <div className="cell-title">
                        <span className="mono">{d.ip ?? '—'}</span>
                        <span>{d.location}</span>
                      </div>
                    </td>
                    <td>{d.owner}</td>
                    <td>
                      <div className="cell-title">
                        <span className="mono">{fmtDate(d.warrantyUntil)}</span>
                        <Badge tone={days < 0 ? 'danger' : days <= 30 ? 'warn' : days <= 60 ? 'accent' : 'muted'}>
                          {days < 0 ? `已过保 ${Math.abs(days)} 天` : `剩 ${days} 天`}
                        </Badge>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <DeviceStatusBadge status={d.status} />
                        <select
                          className="select"
                          style={{ width: 'auto', padding: '3px 6px', fontSize: 11 }}
                          value=""
                          onChange={(e) => {
                            if (!e.target.value) return;
                            const next = e.target.value as DeviceStatus;
                            setDeviceStatus(d.id, next);
                            toast(`${d.code} 状态已更新为「${DEVICE_STATUS_LABEL[next]}」`);
                          }}
                        >
                          <option value="">变更</option>
                          {(Object.keys(DEVICE_STATUS_LABEL) as DeviceStatus[]).map((s) => (
                            <option key={s} value={s}>
                              {DEVICE_STATUS_LABEL[s]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length === 0 && <Empty title="没有匹配的设备" desc="调整筛选条件试试" />}
        </div>
      </Card>

      {state.devices.some((d) => d.note) && (
        <Card title="设备备注与故障史" subtitle="从运维记录里沉淀下来的排障结论，避免重复踩坑">
          <div className="list">
            {state.devices
              .filter((d) => d.note)
              .map((d) => (
                <div key={d.id} className="list-row">
                  <Badge tone="neutral">{d.code}</Badge>
                  <div className="grow">
                    <b>{d.name}</b>
                    <span>{d.note}</span>
                  </div>
                  <DeviceStatusBadge status={d.status} />
                </div>
              ))}
          </div>
        </Card>
      )}

      <NewDeviceModal
        open={creating}
        onClose={() => setCreating(false)}
        onSubmit={(d) => {
          addDevice(d);
          toast(`设备 ${d.name} 已登记`);
          setCreating(false);
        }}
      />
    </>
  );
}

function NewDeviceModal({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (d: Omit<Device, 'id' | 'code'>) => void;
}) {
  const [form, setForm] = useState({
    name: '',
    type: 'pc' as DeviceType,
    brand: '',
    model: '',
    sn: '',
    ip: '',
    location: '',
    owner: '',
    purchaseAt: new Date().toISOString().slice(0, 10),
    warrantyUntil: new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10),
    status: 'running' as DeviceStatus,
    note: '',
  });

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const toIso = (d: string) => (d ? `${d}T00:00:00.000Z` : new Date().toISOString());

  return (
    <Modal
      open={open}
      title="新增设备"
      subtitle="登记后自动进入台账，保修到期会自动出现在驾驶舱提醒里"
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
                name: form.name.trim() || '未命名设备',
                type: form.type,
                brand: form.brand.trim() || '—',
                model: form.model.trim() || '—',
                sn: form.sn.trim() || '—',
                ip: form.ip.trim() || undefined,
                location: form.location.trim() || '—',
                owner: form.owner.trim() || '—',
                purchaseAt: toIso(form.purchaseAt),
                warrantyUntil: toIso(form.warrantyUntil),
                status: form.status,
                note: form.note.trim() || undefined,
              })
            }
          >
            保存
          </Btn>
        </>
      }
    >
      <div className="form-grid">
        <div className="span-2">
          <Field label="设备名称" required>
            <input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="例如：质检部办公电脑" />
          </Field>
        </div>
        <Field label="设备类型">
          <select className="select" value={form.type} onChange={(e) => set('type', e.target.value)}>
            {(Object.keys(DEVICE_TYPE_LABEL) as DeviceType[]).map((t) => (
              <option key={t} value={t}>
                {DEVICE_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="当前状态">
          <select className="select" value={form.status} onChange={(e) => set('status', e.target.value)}>
            {(Object.keys(DEVICE_STATUS_LABEL) as DeviceStatus[]).map((s) => (
              <option key={s} value={s}>
                {DEVICE_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="品牌">
          <input className="input" value={form.brand} onChange={(e) => set('brand', e.target.value)} />
        </Field>
        <Field label="型号">
          <input className="input" value={form.model} onChange={(e) => set('model', e.target.value)} />
        </Field>
        <Field label="序列号 SN">
          <input className="input" value={form.sn} onChange={(e) => set('sn', e.target.value)} />
        </Field>
        <Field label="IP 地址">
          <input className="input" value={form.ip} onChange={(e) => set('ip', e.target.value)} placeholder="10.20.3.xxx" />
        </Field>
        <Field label="存放位置">
          <input className="input" value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="2F 财务部" />
        </Field>
        <Field label="责任人">
          <input className="input" value={form.owner} onChange={(e) => set('owner', e.target.value)} />
        </Field>
        <Field label="采购日期">
          <input type="date" className="input" value={form.purchaseAt} onChange={(e) => set('purchaseAt', e.target.value)} />
        </Field>
        <Field label="保修到期">
          <input type="date" className="input" value={form.warrantyUntil} onChange={(e) => set('warrantyUntil', e.target.value)} />
        </Field>
        <div className="span-2">
          <Field label="备注 / 故障史">
            <textarea className="textarea" value={form.note} onChange={(e) => set('note', e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
