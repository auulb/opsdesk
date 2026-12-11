'use client';

/**
 * 业务语义徽章：把领域规则的「状态 / 优先级 / SLA 健康度」直接映射成视觉。
 * 所有页面复用同一套，避免各页面对「超期」的定义出现分歧。
 */

import { Badge, type Tone } from './ui';
import {
  slaState,
  remainingMs,
  STATUS_LABEL,
  KIND_LABEL,
  PRIORITY_LABEL,
  SYSTEM_STATUS_LABEL,
  DEVICE_STATUS_LABEL,
  DEVICE_TYPE_LABEL,
} from '@/lib/sla';
import { durationText } from '@/lib/format';
import type {
  Ticket,
  TicketStatus,
  TicketKind,
  Priority,
  SystemHealth,
  DeviceStatus,
  DeviceType,
} from '@/lib/types';

const STATUS_TONE: Record<TicketStatus, Tone | 'muted'> = {
  submitted: 'warn',
  assigned: 'accent',
  developing: 'violet',
  verifying: 'accent',
  closed: 'ok',
  rejected: 'muted',
};

const PRIORITY_TONE: Record<Priority, Tone> = {
  P1: 'danger',
  P2: 'warn',
  P3: 'accent',
  P4: 'neutral',
};

const KIND_TONE: Record<TicketKind, Tone> = {
  requirement: 'violet',
  incident: 'danger',
  change: 'accent',
};

const SYS_TONE: Record<SystemHealth, Tone> = {
  online: 'ok',
  degraded: 'warn',
  offline: 'danger',
};

const DEV_TONE: Record<DeviceStatus, Tone | 'muted'> = {
  running: 'ok',
  repair: 'warn',
  spare: 'accent',
  retired: 'neutral',
};

export function StatusBadge({ status }: { status: TicketStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <Badge tone={PRIORITY_TONE[priority]}>{PRIORITY_LABEL[priority]}</Badge>;
}

export function KindBadge({ kind }: { kind: TicketKind }) {
  return <Badge tone={KIND_TONE[kind]}>{KIND_LABEL[kind]}</Badge>;
}

export function SysStatusBadge({ status }: { status: SystemHealth }) {
  return (
    <Badge tone={SYS_TONE[status]}>
      <i className="dot" style={{ background: 'currentColor' }} />
      {SYSTEM_STATUS_LABEL[status]}
    </Badge>
  );
}

export function DeviceStatusBadge({ status }: { status: DeviceStatus }) {
  return <Badge tone={DEV_TONE[status]}>{DEVICE_STATUS_LABEL[status]}</Badge>;
}

export function DeviceTypeBadge({ type }: { type: DeviceType }) {
  return <Badge tone="neutral">{DEVICE_TYPE_LABEL[type]}</Badge>;
}

/** SLA 健康度：达标 / 超期完成 / 已超期 xx / 剩余 xx */
export function SlaBadge({ ticket, now }: { ticket: Ticket; now: number }) {
  const state = slaState(ticket, now);
  const left = remainingMs(ticket, now);

  switch (state) {
    case 'met':
      return <Badge tone="ok">SLA 达标</Badge>;
    case 'missed':
      return <Badge tone="warn">超期完成</Badge>;
    case 'breached':
      return <Badge tone="danger">已超期 {durationText(left)}</Badge>;
    case 'warning':
      return <Badge tone="warn">剩余 {durationText(left)}</Badge>;
    default:
      return <Badge tone="muted">剩余 {durationText(left)}</Badge>;
  }
}
