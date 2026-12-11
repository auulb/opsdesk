/**
 * 业务规则引擎（纯函数，前后端共用）
 * ------------------------------------------------------------
 * - 工单状态机（非法流转直接拒绝，与服务端 /api/ticket-transition 一致）
 * - 优先级 → SLA 响应时限矩阵
 * - SLA 达成率 / MTTR / 趋势等指标聚合
 * - 中文文案字典
 *
 * 同样的规则在 sql/sqlserver/02_procedures.sql 里用 T-SQL 再实现一遍，
 * 面试时可以直接对着讲「同一套规则在 .NET 和 SQL 两侧如何保证一致」。
 */

import type {
  Priority,
  Ticket,
  TicketKind,
  TicketStatus,
  SystemHealth,
  DeviceStatus,
  DeviceType,
} from './types';

/* ------------------------------- 状态机 -------------------------------- */

export const TICKET_FLOW: Record<TicketStatus, TicketStatus[]> = {
  submitted: ['assigned', 'rejected'],
  assigned: ['developing', 'rejected'],
  developing: ['verifying', 'assigned'],
  verifying: ['closed', 'developing'],
  closed: [],
  rejected: [],
};

/** 状态机校验：返回是否允许，以及拒绝原因（用于服务端返回给前端） */
export function canTransition(
  from: TicketStatus,
  to: TicketStatus
): { allowed: boolean; reason?: string } {
  if (from === to) return { allowed: false, reason: '目标状态与当前状态相同' };
  const next = TICKET_FLOW[from];
  if (!next) return { allowed: false, reason: `未知的当前状态：${from}` };
  if (next.length === 0) {
    return { allowed: false, reason: `工单已处于终态（${STATUS_LABEL[from]}），不可再流转` };
  }
  if (!next.includes(to)) {
    return {
      allowed: false,
      reason: `不允许从「${STATUS_LABEL[from]}」直接流转到「${STATUS_LABEL[to]}」，允许的下一步：${next
        .map((s) => STATUS_LABEL[s])
        .join(' / ')}`,
    };
  }
  return { allowed: true };
}

/* ------------------------------ SLA 矩阵 ------------------------------- */

/** 首次响应/解决的时限（小时），对应运维考核指标 */
export const SLA_HOURS: Record<Priority, number> = {
  P1: 4,
  P2: 8,
  P3: 24,
  P4: 72,
};

export function calcDueAt(createdAt: string | number, priority: Priority): string {
  const base = typeof createdAt === 'number' ? createdAt : Date.parse(createdAt);
  return new Date(base + SLA_HOURS[priority] * 3600_000).toISOString();
}

export type SlaState = 'on_time' | 'warning' | 'breached' | 'met' | 'missed';

/**
 * SLA 健康度：
 *  - met / missed：已关闭工单，关闭时间 vs 截止时间
 *  - warning：未关闭且剩余 < 25%
 *  - breached：未关闭且已超时
 *  - on_time：其余
 */
export function slaState(ticket: Ticket, now: number): SlaState {
  const due = Date.parse(ticket.dueAt);
  if (ticket.status === 'closed') {
    const closed = ticket.closedAt ? Date.parse(ticket.closedAt) : now;
    return closed <= due ? 'met' : 'missed';
  }
  if (ticket.status === 'rejected') return 'met';
  if (now > due) return 'breached';
  const total = Math.max(1, due - Date.parse(ticket.createdAt));
  const left = due - now;
  return left / total < 0.25 ? 'warning' : 'on_time';
}

export function isOpen(t: Ticket): boolean {
  return t.status !== 'closed' && t.status !== 'rejected';
}

/** 剩余时间（毫秒，可为负） */
export function remainingMs(ticket: Ticket, now: number): number {
  return Date.parse(ticket.dueAt) - now;
}

/* ------------------------------ 指标聚合 ------------------------------- */

export interface Metrics {
  total: number;
  open: number;
  closed: number;
  breached: number;
  warning: number;
  /** SLA 达成率 %：已关闭工单中按截止时间完成的比例 */
  slaRate: number;
  /** 平均解决时长（小时），仅统计已关闭工单 */
  mttrHours: number;
  /** 二次开发累计投入工时 */
  effortHours: number;
  byKind: Record<TicketKind, number>;
  byStatus: Record<TicketStatus, number>;
  byPriority: Record<Priority, number>;
  /** 近 8 周开单/关单趋势 */
  trend: { label: string; opened: number; closed: number }[];
}

const WEEK = 7 * 86400_000;

export function computeMetrics(tickets: Ticket[], now: number): Metrics {
  const byKind: Record<TicketKind, number> = { requirement: 0, incident: 0, change: 0 };
  const byStatus: Record<TicketStatus, number> = {
    submitted: 0,
    assigned: 0,
    developing: 0,
    verifying: 0,
    closed: 0,
    rejected: 0,
  };
  const byPriority: Record<Priority, number> = { P1: 0, P2: 0, P3: 0, P4: 0 };

  let open = 0;
  let closed = 0;
  let breached = 0;
  let warning = 0;
  let metCount = 0;
  let missedCount = 0;
  let sumHours = 0;
  let effortHours = 0;

  for (const t of tickets) {
    byKind[t.kind] += 1;
    byStatus[t.status] += 1;
    byPriority[t.priority] += 1;
    effortHours += t.effortHours ?? 0;

    if (t.status === 'closed') {
      closed += 1;
      const state = slaState(t, now);
      if (state === 'missed') missedCount += 1;
      else metCount += 1;
      if (t.closedAt) {
        sumHours += Math.max(0, (Date.parse(t.closedAt) - Date.parse(t.createdAt)) / 3600_000);
      }
    } else if (t.status !== 'rejected') {
      open += 1;
      const state = slaState(t, now);
      if (state === 'breached') breached += 1;
      if (state === 'warning') warning += 1;
    }
  }

  const judged = metCount + missedCount;
  const trend: Metrics['trend'] = [];
  for (let i = 7; i >= 0; i--) {
    const end = now - i * WEEK;
    const start = end - WEEK;
    const opened = tickets.filter((t) => {
      const at = Date.parse(t.createdAt);
      return at >= start && at < end;
    }).length;
    const closedIn = tickets.filter((t) => {
      if (!t.closedAt) return false;
      const at = Date.parse(t.closedAt);
      return at >= start && at < end;
    }).length;
    const d = new Date(end);
    trend.push({
      label: `${d.getUTCMonth() + 1}/${d.getUTCDate()}`,
      opened,
      closed: closedIn,
    });
  }

  return {
    total: tickets.length,
    open,
    closed,
    breached,
    warning,
    slaRate: judged === 0 ? 100 : Math.round((metCount / judged) * 1000) / 10,
    mttrHours: closed === 0 ? 0 : Math.round((sumHours / closed) * 10) / 10,
    effortHours,
    byKind,
    byStatus,
    byPriority,
    trend,
  };
}

/* ------------------------------ 文案字典 ------------------------------- */

export const STATUS_LABEL: Record<TicketStatus, string> = {
  submitted: '待受理',
  assigned: '已指派',
  developing: '处理中',
  verifying: '待验证',
  closed: '已关闭',
  rejected: '已驳回',
};

export const KIND_LABEL: Record<TicketKind, string> = {
  requirement: '需求/二次开发',
  incident: '故障报修',
  change: '变更申请',
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  P1: 'P1 紧急',
  P2: 'P2 高',
  P3: 'P3 中',
  P4: 'P4 低',
};

export const SYSTEM_STATUS_LABEL: Record<SystemHealth, string> = {
  online: '正常',
  degraded: '降级',
  offline: '故障',
};

export const DEVICE_TYPE_LABEL: Record<DeviceType, string> = {
  server: '服务器',
  pc: '办公电脑',
  printer: '打印机',
  network: '网络设备',
  other: '其他',
};

export const DEVICE_STATUS_LABEL: Record<DeviceStatus, string> = {
  running: '在用',
  repair: '维修中',
  spare: '备用',
  retired: '已报废',
};
