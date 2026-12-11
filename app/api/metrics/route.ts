import { NextResponse } from 'next/server';
import { computeMetrics } from '@/lib/sla';
import type { Ticket } from '@/lib/types';

/**
 * POST /api/metrics
 * 服务端指标复核：前端把当前工单快照 POST 上来，服务端用同一套规则重新聚合，
 * 页面上可以对比「前端本地计算」与「服务端复核」是否一致。
 * 这样做的价值：把口径统一到服务端，避免各端各算一套指标。
 */

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  let body: { tickets?: Ticket[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: '请求体必须是合法 JSON' }, { status: 400 });
  }

  const tickets = Array.isArray(body.tickets) ? body.tickets : null;
  if (!tickets) {
    return NextResponse.json({ ok: false, error: '缺少 tickets 字段' }, { status: 400 });
  }
  if (tickets.length > 2000) {
    return NextResponse.json({ ok: false, error: '单次最多复核 2000 条工单' }, { status: 413 });
  }

  const invalid = tickets.find(
    (t) => !t || typeof t.createdAt !== 'string' || typeof t.priority !== 'string'
  );
  if (invalid) {
    return NextResponse.json(
      { ok: false, error: '存在字段不完整的工单（createdAt / priority 必填）' },
      { status: 422 }
    );
  }

  const metrics = computeMetrics(tickets, Date.now());
  return NextResponse.json({ ok: true, computedBy: 'server/route-handler', metrics });
}
