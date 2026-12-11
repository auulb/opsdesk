'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useStore } from '@/lib/store';
import { Icon } from './ui';

const NAV = [
  { href: '/', label: '运维驾驶舱', icon: 'dashboard', desc: 'SLA 与可用率总览' },
  { href: '/tickets', label: '工单中心', icon: 'ticket', desc: '需求 / 故障 / 变更' },
  { href: '/systems', label: '系统台账', icon: 'server', desc: 'OA·ERP·MES·QMS·WMS·CRM' },
  { href: '/devices', label: '设备台账', icon: 'device', desc: '服务器 / 电脑 / 打印机' },
  { href: '/inventory', label: '备件库存', icon: 'box', desc: '出入库与安全库存' },
  { href: '/training', label: '培训与测评', icon: 'book', desc: '员工用系统培训' },
  { href: '/audit', label: '审计日志', icon: 'shield', desc: '全量操作留痕' },
  { href: '/about', label: '关于 / 架构', icon: 'info', desc: '技术栈与能力对照' },
];

type ApiState = { status: 'checking' | 'ok' | 'fail'; latency: number; version?: string };

export function Shell({ children }: { children: React.ReactNode }) {
  const { state, resetDemo } = useStore();
  const pathname = usePathname();
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [api, setApi] = useState<ApiState>({ status: 'checking', latency: 0 });

  useEffect(() => {
    const saved = localStorage.getItem('opsdesk.theme');
    const next = saved === 'light' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
  }, []);

  useEffect(() => {
    let alive = true;
    const t0 = performance.now();
    fetch('/api/health')
      .then((r) => r.json())
      .then((d: { ok: boolean; version: string }) => {
        if (!alive) return;
        setApi({
          status: d.ok ? 'ok' : 'fail',
          latency: Math.round(performance.now() - t0),
          version: d.version,
        });
      })
      .catch(() => alive && setApi({ status: 'fail', latency: 0 }));
    return () => {
      alive = false;
    };
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    localStorage.setItem('opsdesk.theme', next);
  };

  const current = NAV.find((n) => n.href === pathname) ?? NAV[0];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">OD</span>
          <div className="brand-text">
            <b>OpsDesk</b>
            <span>企业信息系统运维平台</span>
          </div>
        </div>

        <nav className="nav">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-item ${pathname === item.href ? 'active' : ''}`}
            >
              <span className="nav-icon">
                <Icon name={item.icon} size={17} />
              </span>
              <span className="nav-text">
                <b>{item.label}</b>
                <em>{item.desc}</em>
              </span>
            </Link>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="who">
            <span className="avatar">{state.currentUser.slice(0, 1)}</span>
            <div>
              <b>{state.currentUser}</b>
              <span>IT 运维工程师 · 金华</span>
            </div>
          </div>
          <button className="ghost-link" onClick={resetDemo}>
            <Icon name="refresh" size={14} />
            重置演示数据
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="crumb">
            <span className="crumb-root">信息部</span>
            <span className="crumb-sep">/</span>
            <span className="crumb-now">{current.label}</span>
          </div>
          <div className="topbar-actions">
            <span className={`api-pill api-${api.status}`} title="浏览器实时请求 Next.js Route Handler 的健康检查接口">
              <i />
              {api.status === 'ok'
                ? `服务端 API 正常 · ${api.latency}ms`
                : api.status === 'checking'
                  ? '探活中…'
                  : '服务端不可达'}
              {api.version && <em>v{api.version}</em>}
            </span>
            <button className="icon-btn" onClick={toggleTheme} aria-label="切换主题" title="切换明暗主题">
              {theme === 'dark' ? '☾' : '☀'}
            </button>
            <a
              className="ghost-link"
              href="https://github.com"
              target="_blank"
              rel="noreferrer"
              title="源码仓库（部署后替换为你自己的地址）"
            >
              GitHub
            </a>
          </div>
        </header>

        <main className="page">{children}</main>

        <footer className="page-foot">
          OpsDesk · 演示数据均为虚构 · 数据存储于浏览器 localStorage，零数据库成本 · 可部署于 Vercel
        </footer>
      </div>
    </div>
  );
}
