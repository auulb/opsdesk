/**
 * 格式化工具：统一按 Asia/Shanghai (UTC+8) 输出，
 * 避免服务端渲染与浏览器时区不一致导致的 hydration 警告。
 */

const OFFSET = 8 * 3600_000;
const p2 = (n: number) => String(n).padStart(2, '0');

function shifted(iso: string | number): Date {
  const ms = typeof iso === 'number' ? iso : Date.parse(iso);
  return new Date(ms + OFFSET);
}

/** 2026-12-11 09:30 */
export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = shifted(iso);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(
    d.getUTCHours()
  )}:${p2(d.getUTCMinutes())}`;
}

/** 2026-12-11 */
export function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = shifted(iso);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}

/** 20261211，用于拼单号 */
export function ymdCompact(iso: string | number): string {
  const d = shifted(iso);
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`;
}

/** 相对时间：3 小时前 / 2 天后 */
export function relTime(iso: string, now: number): string {
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  const suffix = diff >= 0 ? '后' : '前';
  if (abs < 60_000) return diff >= 0 ? '即将' : '刚刚';
  if (abs < 3600_000) return `${Math.round(abs / 60_000)} 分钟${suffix}`;
  if (abs < 86400_000) return `${Math.round(abs / 3600_000)} 小时${suffix}`;
  return `${Math.round(abs / 86400_000)} 天${suffix}`;
}

/** 时长文本：1.5 天 / 3.2 小时 */
export function durationText(ms: number): string {
  const abs = Math.abs(ms);
  if (abs >= 86400_000) return `${(abs / 86400_000).toFixed(1)} 天`;
  if (abs >= 3600_000) return `${(abs / 3600_000).toFixed(1)} 小时`;
  return `${Math.max(0, Math.round(abs / 60_000))} 分钟`;
}

/** 两个时间点相差的天数（向上取整，可为负） */
export function daysUntil(iso: string, now: number): number {
  return Math.ceil((Date.parse(iso) - now) / 86400_000);
}

export function pct(n: number, digits = 1): string {
  return `${n.toFixed(digits)}%`;
}
