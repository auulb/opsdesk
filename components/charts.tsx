'use client';

/**
 * 轻量 SVG 图表组件（无第三方图表库，减少依赖、构建更快）
 * 颜色全部走 CSS 变量，因此自动适配明暗主题。
 */

import React from 'react';

/* ============================== 趋势折线图 ============================== */

export function TrendChart({
  data,
  height = 210,
}: {
  data: { label: string; opened: number; closed: number }[];
  height?: number;
}) {
  const W = 720;
  const H = height;
  const padL = 34;
  const padR = 12;
  const padT = 16;
  const padB = 26;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const max = Math.max(4, ...data.map((d) => Math.max(d.opened, d.closed)));
  const stepX = data.length > 1 ? innerW / (data.length - 1) : innerW;

  const point = (i: number, v: number) => {
    const x = padL + i * stepX;
    const y = padT + innerH - (v / max) * innerH;
    return [x, y] as const;
  };

  const line = (key: 'opened' | 'closed') =>
    data.map((d, i) => {
      const [x, y] = point(i, d[key]);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');

  const area = `${line('opened')} L${(padL + (data.length - 1) * stepX).toFixed(1)},${padT + innerH} L${padL},${
    padT + innerH
  } Z`;

  const ticks = [0, 0.5, 1];

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="工单开/关单趋势">
      {ticks.map((t) => {
        const y = padT + innerH - t * innerH;
        return (
          <g key={t}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} className="chart-grid" />
            <text x={padL - 8} y={y + 3.5} className="chart-axis" textAnchor="end">
              {Math.round(max * t)}
            </text>
          </g>
        );
      })}
      <path d={area} className="chart-area" />
      <path d={line('opened')} className="chart-line line-a" />
      <path d={line('closed')} className="chart-line line-b" />
      {data.map((d, i) => {
        const [x] = point(i, d.opened);
        const [, y1] = point(i, d.opened);
        return (
          <g key={d.label + i}>
            <circle cx={x} cy={y1} r="2.8" className="chart-dot-a" />
            <text x={x} y={H - 8} className="chart-axis" textAnchor="middle">
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function Legend({ items }: { items: { label: string; cls: string }[] }) {
  return (
    <div className="legend">
      {items.map((it) => (
        <span key={it.label} className="legend-item">
          <i className={it.cls} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/* ================================ 环形图 =============================== */

export function Donut({
  slices,
  size = 168,
  centerLabel,
  centerValue,
}: {
  slices: { label: string; value: number; color: string }[];
  size?: number;
  centerLabel?: string;
  centerValue?: string;
}) {
  const total = slices.reduce((a, b) => a + b.value, 0) || 1;
  const r = size / 2 - 14;
  const C = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="donut-wrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="工单构成">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          <circle cx={size / 2} cy={size / 2} r={r} className="donut-track" strokeWidth="14" fill="none" />
          {slices.map((s) => {
            const len = (s.value / total) * C;
            const dash = `${len} ${C - len}`;
            const el = (
              <circle
                key={s.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                strokeWidth="14"
                stroke={s.color}
                strokeDasharray={dash}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              />
            );
            offset += len;
            return el;
          })}
        </g>
        {centerValue && (
          <text x="50%" y="47%" textAnchor="middle" className="donut-value">
            {centerValue}
          </text>
        )}
        {centerLabel && (
          <text x="50%" y="60%" textAnchor="middle" className="donut-label">
            {centerLabel}
          </text>
        )}
      </svg>
      <ul className="donut-legend">
        {slices.map((s) => (
          <li key={s.label}>
            <i style={{ background: s.color }} />
            <span>{s.label}</span>
            <b>{s.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* =============================== 横向条形 ============================== */

export function BarList({
  items,
  max,
}: {
  items: { label: string; value: number; color?: string }[];
  max?: number;
}) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="barlist">
      {items.map((i) => (
        <div key={i.label} className="barrow">
          <span className="barrow-label">{i.label}</span>
          <div className="barrow-track">
            <i style={{ width: `${Math.max(2, (i.value / top) * 100)}%`, background: i.color ?? 'var(--accent)' }} />
          </div>
          <b className="barrow-value">{i.value}</b>
        </div>
      ))}
    </div>
  );
}
