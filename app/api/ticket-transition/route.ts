import { NextResponse } from 'next/server';
import { canTransition, SLA_HOURS, TICKET_FLOW, STATUS_LABEL } from '@/lib/sla';
import type { Priority, TicketStatus } from '@/lib/types';

/**
 * POST /api/ticket-transition
 * 服务端状态机校验。前端在点「流转」之前先问一次服务端，
 * 保证规则只有一份权威实现（前端只是镜像渲染）。
 *
 * 请求：{ from: 'submitted', to: 'assigned', actor: '李思远' }
 * 响应：{ ok, allowed, reason?, nextStates, slaHours? }
 */

export const dynamic = 'force-dynamic';

const STATUSES: TicketStatus[] = ['submitted', 'assigned', 'developing', 'verifying', 'closed', 'rejected'];

export async function POST(req: Request) {
  let body: { from?: string; to?: string; actor?: string; priority?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: '请求体必须是合法 JSON' }, { status: 400 });
  }

  const from = body.from as TicketStatus;
  const to = body.to as TicketStatus;
  if (!STATUSES.includes(from) || !STATUSES.includes(to)) {
    return NextResponse.json(
      { ok: false, error: '状态值非法', accepted: STATUSES },
      { status: 422 }
    );
  }

  const result = canTransition(from, to);
  return NextResponse.json({
    ok: true,
    allowed: result.allowed,
    reason: result.reason ?? null,
    actor: body.actor ?? 'unknown',
    from: { key: from, label: STATUS_LABEL[from] },
    to: { key: to, label: STATUS_LABEL[to] },
    nextStates: TICKET_FLOW[from].map((s) => ({ key: s, label: STATUS_LABEL[s] })),
    slaHours: body.priority ? SLA_HOURS[body.priority as Priority] ?? null : null,
    checkedAt: new Date().toISOString(),
  });
}
