'use client';

/**
 * 本地工作区（Store）
 * ------------------------------------------------------------
 * 设计要点（也是面试可讲的部分）：
 *  1) 零成本持久化：数据存 localStorage，Vercel / GitHub Pages 均可直接跑，
 *     不依赖任何付费数据库；后续换真实数据库只需替换 mutate 的落盘实现。
 *  2) 单一写入口：所有业务变更都经 mutate() → 自动补审计日志 → 自动落盘，
 *     避免「前端各处直接改数组」导致的数据不一致。
 *  3) 服务端仍然承担规则校验/判分/聚合（/api/*），前端不信任本地状态。
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { buildSeed } from './seed';
import { ymdCompact } from './format';
import { calcDueAt, canTransition, STATUS_LABEL } from './sla';
import type {
  AppState,
  AuditLog,
  CourseMeta,
  Device,
  DeviceStatus,
  InfoSystem,
  Priority,
  SystemHealth,
  Ticket,
  TicketKind,
  TicketStatus,
} from './types';

const STORAGE_KEY = 'opsdesk.state.v1';
const SCHEMA_VERSION = 1;

export interface NewTicketInput {
  kind: TicketKind;
  title: string;
  description: string;
  priority: Priority;
  systemId?: string;
  deviceId?: string;
  requester: string;
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

interface Toast {
  id: number;
  msg: string;
  kind: 'ok' | 'err' | 'info';
}

interface Store {
  state: AppState;
  now: number;
  toasts: Toast[];
  toast: (msg: string, kind?: Toast['kind']) => void;
  mutate: (fn: (s: AppState) => AppState) => void;
  resetDemo: () => void;
  createTicket: (input: NewTicketInput) => ActionResult;
  transitionTicket: (id: string, to: TicketStatus, note?: string) => ActionResult;
  assignTicket: (id: string, assignee: string) => ActionResult;
  setSystemStatus: (id: string, status: SystemHealth, note?: string) => void;
  touchSystemCheck: (id: string, status: SystemHealth) => void;
  addDevice: (input: Omit<Device, 'id' | 'code'> & { code?: string }) => void;
  setDeviceStatus: (id: string, status: DeviceStatus) => void;
  stockMove: (
    partId: string,
    type: 'in' | 'out',
    qty: number,
    opts?: { ticketCode?: string; note?: string }
  ) => ActionResult;
  addExamRecord: (rec: {
    courseId: string;
    employee: string;
    score: number;
    total: number;
    passScore: number;
    passed: boolean;
    wrongCount: number;
  }) => void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore 必须在 StoreProvider 内使用');
  return v;
}

const KIND_PREFIX: Record<TicketKind, string> = {
  requirement: 'REQ',
  incident: 'INC',
  change: 'CHG',
};

function makeLog(s: AppState, action: string, target: string, detail: string): AuditLog {
  const n = s.seq.log + 1;
  return { id: `log-${n}`, at: new Date().toISOString(), actor: s.currentUser, action, target, detail };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [now, setNow] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);

  /* 首次挂载：读取本地工作区，没有则按当前时间生成演示数据 */
  useEffect(() => {
    const t0 = Date.now();
    setNow(t0);
    let initial: AppState;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AppState;
        initial = parsed && parsed.version === SCHEMA_VERSION ? parsed : buildSeed(t0);
      } else {
        initial = buildSeed(t0);
      }
    } catch {
      initial = buildSeed(t0);
    }
    setState(initial);

    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  /* 每次变更自动落盘 */
  useEffect(() => {
    if (!state) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* 容量超限时静默失败，不影响页面可用性 */
    }
  }, [state]);

  const toast = useCallback((msg: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, msg, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const mutate = useCallback((fn: (s: AppState) => AppState) => {
    setState((prev) => (prev ? fn(prev) : prev));
  }, []);

  const resetDemo = useCallback(() => {
    const fresh = buildSeed(Date.now());
    setState(fresh);
    toast('演示数据已重置为初始状态', 'info');
  }, [toast]);

  /* ----------------------------- 工单动作 ----------------------------- */

  const createTicket = useCallback(
    (input: NewTicketInput): ActionResult => {
      if (!input.title.trim()) return { ok: false, message: '工单标题不能为空' };
      if (input.description.trim().length < 5) return { ok: false, message: '请补充至少 5 个字的问题描述' };

      const createdAt = new Date();
      const code = `${KIND_PREFIX[input.kind]}-${ymdCompact(createdAt.toISOString())}-NEW`;
      let result: ActionResult = { ok: true, message: '' };

      setState((prev) => {
        if (!prev) return prev;
        let seq = prev.seq.ticket + 1;
        // 避免同一天重复单号：拿当前最大序号继续自增
        const sameDay = prev.tickets.filter((t) => ymdCompact(t.createdAt) === ymdCompact(createdAt.toISOString())).length;
        seq = Math.max(seq, 1000 + sameDay + 1);
        const finalCode = `${KIND_PREFIX[input.kind]}-${ymdCompact(createdAt.toISOString())}-${String(
          sameDay + 1
        ).padStart(3, '0')}`;
        const dueAt = calcDueAt(createdAt.getTime(), input.priority);

        const ticket: Ticket = {
          id: `tk-${seq}`,
          code: finalCode,
          kind: input.kind,
          title: input.title.trim(),
          description: input.description.trim(),
          status: 'submitted',
          priority: input.priority,
          systemId: input.systemId,
          deviceId: input.deviceId,
          requester: input.requester,
          assignee: '待指派',
          createdAt: createdAt.toISOString(),
          dueAt,
          updatedAt: createdAt.toISOString(),
          timeline: [
            {
              at: createdAt.toISOString(),
              actor: input.requester,
              action: '提交工单',
              note: `优先级 ${input.priority}，SLA 截止 ${dueAt.slice(11, 16)}Z`,
            },
          ],
        };
        result = { ok: true, message: `工单 ${finalCode} 已提交` };
        return {
          ...prev,
          tickets: [ticket, ...prev.tickets],
          logs: [makeLog(prev, '提交工单', finalCode, `${input.kind} / ${input.priority} / ${input.title.trim()}`), ...prev.logs],
          seq: { ...prev.seq, ticket: seq, log: prev.seq.log + 1 },
        };
      });

      void code;
      return result;
    },
    []
  );

  const transitionTicket = useCallback(
    (id: string, to: TicketStatus, note?: string): ActionResult => {
      const current = state?.tickets.find((t) => t.id === id);
      if (!current) return { ok: false, message: '工单不存在' };
      const check = canTransition(current.status, to);
      if (!check.allowed) return { ok: false, message: check.reason ?? '不允许的状态流转' };

      const at = new Date().toISOString();
      mutate((s) => ({
        ...s,
        tickets: s.tickets.map((t) =>
          t.id === id
            ? {
                ...t,
                status: to,
                updatedAt: at,
                closedAt: to === 'closed' ? at : t.closedAt,
                timeline: [
                  ...t.timeline,
                  {
                    at,
                    actor: s.currentUser,
                    action: `状态流转 → ${STATUS_LABEL[to]}`,
                    note,
                  },
                ],
              }
            : t
        ),
        logs: [
          makeLog(s, '工单流转', current.code, `${STATUS_LABEL[current.status]} → ${STATUS_LABEL[to]}`),
          ...s.logs,
        ],
        seq: { ...s.seq, log: s.seq.log + 1 },
      }));
      return { ok: true, message: `已流转为「${STATUS_LABEL[to]}」` };
    },
    [state, mutate]
  );

  const assignTicket = useCallback(
    (id: string, assignee: string): ActionResult => {
      if (!assignee.trim()) return { ok: false, message: '请选择处理人' };
      const current = state?.tickets.find((t) => t.id === id);
      if (!current) return { ok: false, message: '工单不存在' };
      if (current.status === 'closed' || current.status === 'rejected') {
        return { ok: false, message: '已终结的工单不能重新指派' };
      }
      const at = new Date().toISOString();
      mutate((s) => ({
        ...s,
        tickets: s.tickets.map((t) =>
          t.id === id
            ? {
                ...t,
                assignee,
                status: t.status === 'submitted' ? 'assigned' : t.status,
                updatedAt: at,
                timeline: [...t.timeline, { at, actor: s.currentUser, action: `指派给 ${assignee}` }],
              }
            : t
        ),
        logs: [makeLog(s, '工单指派', current.code, `处理人：${assignee}`), ...s.logs],
        seq: { ...s.seq, log: s.seq.log + 1 },
      }));
      return { ok: true, message: `已指派给 ${assignee}` };
    },
    [state, mutate]
  );

  /* ----------------------------- 系统动作 ----------------------------- */

  const setSystemStatus = useCallback(
    (id: string, status: SystemHealth, note?: string) => {
      const at = new Date().toISOString();
      mutate((s) => {
        const sys = s.systems.find((x) => x.id === id);
        return {
          ...s,
          systems: s.systems.map((x) => (x.id === id ? { ...x, status, lastCheckAt: at } : x)),
          logs: [
            makeLog(s, '系统状态变更', sys?.code ?? id, `状态 → ${status}${note ? `（${note}）` : ''}`),
            ...s.logs,
          ],
          seq: { ...s.seq, log: s.seq.log + 1 },
        };
      });
    },
    [mutate]
  );

  const touchSystemCheck = useCallback(
    (id: string, status: SystemHealth) => {
      const at = new Date().toISOString();
      mutate((s) => ({
        ...s,
        systems: s.systems.map((x) => (x.id === id ? { ...x, status, lastCheckAt: at } : x)),
      }));
    },
    [mutate]
  );

  /* ----------------------------- 设备动作 ----------------------------- */

  const addDevice = useCallback(
    (input: Omit<Device, 'id' | 'code'> & { code?: string }) => {
      mutate((s) => {
        const n = s.devices.length + 1;
        const prefixMap: Record<string, string> = {
          server: 'SRV',
          pc: 'PC',
          printer: 'PRN',
          network: 'NET',
          other: 'OTH',
        };
        const device: Device = {
          ...input,
          id: `dev-new-${Date.now()}`,
          code: input.code?.trim() || `${prefixMap[input.type]}-${String(100 + n)}`,
        };
        return {
          ...s,
          devices: [device, ...s.devices],
          logs: [makeLog(s, '新增设备', device.code, `${device.name} / ${device.brand} ${device.model}`), ...s.logs],
          seq: { ...s.seq, log: s.seq.log + 1 },
        };
      });
    },
    [mutate]
  );

  const setDeviceStatus = useCallback(
    (id: string, status: DeviceStatus) => {
      mutate((s) => {
        const dev = s.devices.find((d) => d.id === id);
        return {
          ...s,
          devices: s.devices.map((d) => (d.id === id ? { ...d, status } : d)),
          logs: [makeLog(s, '设备状态变更', dev?.code ?? id, `状态 → ${status}`), ...s.logs],
          seq: { ...s.seq, log: s.seq.log + 1 },
        };
      });
    },
    [mutate]
  );

  /* ----------------------------- 库存动作 ----------------------------- */

  const stockMove = useCallback(
    (
      partId: string,
      type: 'in' | 'out',
      qty: number,
      opts?: { ticketCode?: string; note?: string }
    ): ActionResult => {
      const part = state?.parts.find((p) => p.id === partId);
      if (!part) return { ok: false, message: '备件不存在' };
      if (!Number.isFinite(qty) || qty <= 0) return { ok: false, message: '数量必须为正整数' };
      if (type === 'out' && qty > part.stock) {
        return { ok: false, message: `库存不足：当前仅 ${part.stock} ${part.unit}` };
      }

      const at = new Date().toISOString();
      mutate((s) => ({
        ...s,
        parts: s.parts.map((p) =>
          p.id === partId ? { ...p, stock: p.stock + (type === 'in' ? qty : -qty) } : p
        ),
        moves: [
          {
            id: `mv-${Date.now()}`,
            partId,
            type,
            qty,
            at,
            operator: s.currentUser,
            ticketCode: opts?.ticketCode,
            note: opts?.note,
          },
          ...s.moves,
        ],
        logs: [
          makeLog(
            s,
            type === 'in' ? '备件入库' : '备件出库',
            part.code,
            `${part.name} ×${qty}${opts?.ticketCode ? `，关联 ${opts.ticketCode}` : ''}`
          ),
          ...s.logs,
        ],
        seq: { ...s.seq, log: s.seq.log + 1 },
      }));
      return { ok: true, message: `${part.name} ${type === 'in' ? '入库' : '出库'} ${qty} ${part.unit}` };
    },
    [state, mutate]
  );

  /* ----------------------------- 培训动作 ----------------------------- */

  const addExamRecord = useCallback(
    (rec: {
      courseId: string;
      employee: string;
      score: number;
      total: number;
      passScore: number;
      passed: boolean;
      wrongCount: number;
    }) => {
      mutate((s) => {
        const course: CourseMeta | undefined = s.courses.find((c) => c.id === rec.courseId);
        return {
          ...s,
          exams: [{ ...rec, id: `exam-${Date.now()}`, at: new Date().toISOString() }, ...s.exams],
          logs: [
            makeLog(
              s,
              '培训测评',
              course?.title ?? rec.courseId,
              `${rec.employee} 得分 ${rec.score}/${rec.total}，${rec.passed ? '通过' : '未通过'}`
            ),
            ...s.logs,
          ],
          seq: { ...s.seq, log: s.seq.log + 1 },
        };
      });
    },
    [mutate]
  );

  const value = useMemo<Store | null>(() => {
    if (!state) return null;
    return {
      state,
      now: now || Date.now(),
      toasts,
      toast,
      mutate,
      resetDemo,
      createTicket,
      transitionTicket,
      assignTicket,
      setSystemStatus,
      touchSystemCheck,
      addDevice,
      setDeviceStatus,
      stockMove,
      addExamRecord,
    };
  }, [
    state,
    now,
    toasts,
    toast,
    mutate,
    resetDemo,
    createTicket,
    transitionTicket,
    assignTicket,
    setSystemStatus,
    touchSystemCheck,
    addDevice,
    setDeviceStatus,
    stockMove,
    addExamRecord,
  ]);

  if (!value) {
    return (
      <div className="boot">
        <div className="boot-spinner" />
        <div className="boot-text">正在载入本地工作区…</div>
        <div className="boot-hint">数据存储在你的浏览器（localStorage），不会上传到任何服务器</div>
      </div>
    );
  }

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
