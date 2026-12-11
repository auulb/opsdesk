import type { Metadata } from 'next';
import './globals.css';
import { StoreProvider } from '@/lib/store';
import { Shell } from '@/components/Shell';

export const metadata: Metadata = {
  title: 'OpsDesk · 企业信息系统运维平台',
  description:
    '面向制造企业的 OA / CRM / ERP / MES / QMS / WMS 六系统运维与二次开发管理平台：工单流转、SLA 考核、设备与备件、员工培训测评、审计留痕。',
  keywords: ['ITSM', '运维开发', '工单系统', 'MES', 'WMS', 'Next.js', 'TypeScript'],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" data-theme="dark" suppressHydrationWarning>
      <body>
        <StoreProvider>
          <Shell>{children}</Shell>
        </StoreProvider>
      </body>
    </html>
  );
}
