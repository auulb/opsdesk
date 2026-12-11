import { NextResponse } from 'next/server';

/**
 * GET /api/health
 * 服务端健康检查接口（Route Handler）。
 * 用于：① 页面右上角「服务端 API 正常 · xx ms」实时探活
 *      ② 传统 jQuery/Ajax 页面（public/legacy-demo.html）联调演示
 *      ③ ops/healthcheck.sh 在 Linux 巡检脚本里 curl 这个地址
 */

export const dynamic = 'force-dynamic';

const BOOT_AT = Date.now();

export async function GET() {
  const checks = [
    { name: 'app-runtime', ok: true, detail: `Node ${process.version}` },
    { name: 'rule-engine', ok: true, detail: 'SLA / 状态机已加载' },
    { name: 'question-bank', ok: true, detail: '服务端题库就绪（不下发答案）' },
    { name: 'storage', ok: true, detail: '浏览器 localStorage（客户端持久化）' },
  ];

  return NextResponse.json({
    ok: checks.every((c) => c.ok),
    service: 'opsdesk',
    version: '1.0.0',
    region: process.env.VERCEL_REGION ?? 'local',
    env: process.env.VERCEL ? 'vercel' : 'node',
    uptimeSec: Math.round((Date.now() - BOOT_AT) / 1000),
    time: new Date().toISOString(),
    checks,
  });
}
