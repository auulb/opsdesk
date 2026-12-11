/**
 * 领域模型（Domain Model）
 * ------------------------------------------------------------
 * 一份类型定义同时被三处消费：
 *  1) Next.js 前端（工单/设备/库存/培训页面）
 *  2) Next.js Route Handler（服务端规则校验、判分、指标聚合）
 *  3) SQL Server 脚本 + ASP.NET Core 示例服务（dotnet/ 目录）
 * 保证「同一业务规则、多端一致」。
 */

/* ============================== 信息系统台账 ============================== */

export type SystemCategory = 'OA' | 'CRM' | 'ERP' | 'MES' | 'QMS' | 'WMS';
export type SystemHealth = 'online' | 'degraded' | 'offline';

export interface InfoSystem {
  id: string;
  code: string;
  name: string;
  category: SystemCategory;
  vendor: string;
  version: string;
  dbName: string;
  host: string;
  port: number;
  /** 用于服务端探活的地址（本项目中由 /api/health 模拟） */
  healthPath: string;
  owner: string;
  status: SystemHealth;
  lastCheckAt: string;
  /** 近 30 天可用率，单位 % */
  uptime30d: number;
  note?: string;
}

/* ================================ 设备台账 =============================== */

export type DeviceType = 'server' | 'pc' | 'printer' | 'network' | 'other';
export type DeviceStatus = 'running' | 'repair' | 'spare' | 'retired';

export interface Device {
  id: string;
  code: string;
  name: string;
  type: DeviceType;
  brand: string;
  model: string;
  sn: string;
  ip?: string;
  location: string;
  owner: string;
  purchaseAt: string;
  warrantyUntil: string;
  status: DeviceStatus;
  note?: string;
}

/* ================================= 工单 ================================= */

export type TicketKind = 'requirement' | 'incident' | 'change';
export type Priority = 'P1' | 'P2' | 'P3' | 'P4';

/** 工单状态机：submitted → assigned → developing → verifying → closed（任意阶段可 rejected） */
export type TicketStatus =
  | 'submitted'
  | 'assigned'
  | 'developing'
  | 'verifying'
  | 'closed'
  | 'rejected';

export interface TimelineItem {
  at: string;
  actor: string;
  action: string;
  note?: string;
}

export interface Ticket {
  id: string;
  /** 对外单号，例如 REQ-20261211-001 */
  code: string;
  kind: TicketKind;
  title: string;
  description: string;
  status: TicketStatus;
  priority: Priority;
  systemId?: string;
  deviceId?: string;
  requester: string;
  assignee: string;
  createdAt: string;
  /** 依据优先级矩阵自动推算的 SLA 到期时间 */
  dueAt: string;
  updatedAt: string;
  closedAt?: string;
  /** 实际投入工时，用于统计二次开发成本 */
  effortHours?: number;
  timeline: TimelineItem[];
}

/* ============================== 备件 / 库存 ============================== */

export type StockMoveType = 'in' | 'out';

export interface SparePart {
  id: string;
  code: string;
  name: string;
  spec: string;
  unit: string;
  stock: number;
  safetyStock: number;
  location: string;
}

export interface StockMove {
  id: string;
  partId: string;
  type: StockMoveType;
  qty: number;
  at: string;
  operator: string;
  ticketCode?: string;
  note?: string;
}

/* ================================ 培训 ================================= */

export interface ExamQuestion {
  id: string;
  stem: string;
  options: string[];
  /** 正确答案下标，绝不下发到前端（只在服务端判分时使用） */
  answerIndex: number;
  score: number;
}

/** 下发给前端的课程元信息：不含任何题目与答案 */
export interface CourseMeta {
  id: string;
  title: string;
  systems: SystemCategory[];
  summary: string;
  durationMin: number;
  passScore: number;
  questionCount: number;
}

/** 服务端专用：含题库与正确答案 */
export interface Course extends CourseMeta {
  questions: ExamQuestion[];
}

export interface ExamRecord {
  id: string;
  courseId: string;
  employee: string;
  score: number;
  total: number;
  passScore: number;
  passed: boolean;
  at: string;
  wrongCount: number;
}

/** 下发给前端的题目：剔除 answerIndex */
export type PublicExamQuestion = Omit<ExamQuestion, 'answerIndex'>;

/* ================================ 审计 ================================= */

export interface AuditLog {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
}

/* ================================ 应用状态 ============================== */

export interface AppState {
  version: number;
  currentUser: string;
  systems: InfoSystem[];
  devices: Device[];
  tickets: Ticket[];
  parts: SparePart[];
  moves: StockMove[];
  courses: CourseMeta[];
  exams: ExamRecord[];
  logs: AuditLog[];
  /** 自增序号，保证单号不重复 */
  seq: { ticket: number; log: number };
}
