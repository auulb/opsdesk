/**
 * 演示数据（Seed）
 * ------------------------------------------------------------
 * 场景设定：金华某精密制造企业（500-999 人）的 IT/信息部，
 * 同时承担 OA/CRM/ERP/MES/QMS/WMS 六套系统的运维与二次开发。
 * 所有单位名称、人名、IP 均为虚构演示数据。
 *
 * 注意：票据时间都是相对「当前时间」生成的（buildSeed(now)），
 * 保证任何时候打开演示都是新鲜数据；不参与 SSR，因此不存在 hydration 差异。
 */

import { calcDueAt } from './sla';
import { ymdCompact } from './format';
import type {
  AppState,
  Course,
  CourseMeta,
  Device,
  InfoSystem,
  SparePart,
  StockMove,
  Ticket,
  TicketKind,
  TicketStatus,
  Priority,
  TimelineItem,
  AuditLog,
} from './types';

const H = 3600_000;

/* ============================= 培训课程题库 ============================= */

const RAW_COURSES: Omit<Course, 'questionCount'>[] = [
  {
    id: 'course-oa',
    title: 'OA 协同办公平台：流程发起与审批',
    systems: ['OA'],
    summary: '面向全员的基础课，覆盖流程发起、附件上传、代理设置与常见报错处理。',
    durationMin: 25,
    passScore: 80,
    questions: [
      {
        id: 'oa-q1',
        stem: '发起一条费用报销流程时，附件总大小超限导致提交失败，最规范的处理方式是？',
        options: [
          '把文件改名为 .txt 后强行上传',
          '压缩图片或将扫描件转为 PDF 后再上传，必要时拆分为多个附件',
          '让同事用自己的账号上传',
          '直接在流程备注里写明金额，不上传附件',
        ],
        answerIndex: 1,
        score: 40,
      },
      {
        id: 'oa-q2',
        stem: '出差期间无法及时审批，正确做法是？',
        options: [
          '让下属用自己的账号登录审批',
          '把账号密码告知同事代为操作',
          '在 OA 中设置审批代理人并注明代理期限',
          '等出差回来再集中审批，不做任何设置',
        ],
        answerIndex: 2,
        score: 30,
      },
      {
        id: 'oa-q3',
        stem: '流程卡在「部门经理审批」节点超过 2 天，员工应优先联系？',
        options: ['直接找 IT 部门重启服务', '流程当前节点的审批人', '财务总监', '供应商客服'],
        answerIndex: 1,
        score: 30,
      },
    ],
  },
  {
    id: 'course-mes',
    title: 'MES 生产执行：报工、不良品与异常上报',
    systems: ['MES'],
    summary: '车间班组长必修，覆盖工单报工、不良代码选择、设备异常上报的标准动作。',
    durationMin: 40,
    passScore: 80,
    questions: [
      {
        id: 'mes-q1',
        stem: '报工提交后发现数量录错，且工单已流转到下一工序，正确做法是？',
        options: [
          '在 MES 里删除该工单重新建单',
          '提交「报工冲销/返工」申请单，由工序主管确认后由 IT 协助调整',
          '不做处理，等月底盘点再说',
          '直接修改数据库中的产量字段',
        ],
        answerIndex: 1,
        score: 40,
      },
      {
        id: 'mes-q2',
        stem: '产线采集网关离线，MES 上看不到实时产量，第一步应该？',
        options: [
          '重启 MES 应用服务器',
          '检查网关电源与网线指示灯，确认交换机端口状态，再上报运维工单',
          '等 IT 巡检时发现',
          '让全体操作工手工记录，系统数据不再补录',
        ],
        answerIndex: 1,
        score: 30,
      },
      {
        id: 'mes-q3',
        stem: '不良品分类下拉缺少本工序新增的缺陷类型，属于哪类工单？',
        options: ['故障报修（incident）', '需求/二次开发（requirement）', '变更申请（change）', '无需提单'],
        answerIndex: 1,
        score: 30,
      },
    ],
  },
  {
    id: 'course-wms',
    title: 'WMS / 备件领用：出入库与安全库存',
    systems: ['WMS', 'ERP'],
    summary: '仓管与设备维修人员必修，覆盖领用单、退料、安全库存预警的处理规则。',
    durationMin: 30,
    passScore: 80,
    questions: [
      {
        id: 'wms-q1',
        stem: '备件库存低于安全库存时会触发预警，正确的处置是？',
        options: [
          '忽略预警，用完再买',
          '由仓管发起采购申请，同时 IT 评估是否有可替代件',
          '把安全库存数值调小，让预警消失',
          '从其他部门的库存中直接挪用',
        ],
        answerIndex: 1,
        score: 40,
      },
      {
        id: 'wms-q2',
        stem: '维修领用 1 个硒鼓但实际未使用，应当？',
        options: [
          '自行留在工位备用',
          '办理退料入库，关联原领用工单，库存回滚',
          '转送给同事',
          '丢弃后重新领用',
        ],
        answerIndex: 1,
        score: 30,
      },
      {
        id: 'wms-q3',
        stem: '出库操作时系统提示「库存不足」，说明业务规则中哪一项在生效？',
        options: [
          '不允许负库存出库（库存扣减前必须校验可用量）',
          '禁止跨仓调拨',
          '禁止同一工单多次领用',
          '仅管理员可出库',
        ],
        answerIndex: 0,
        score: 30,
      },
    ],
  },
];

/** 服务端题库（含正确答案），只在 Route Handler 内使用 */
export const COURSES: Course[] = RAW_COURSES.map((c) => ({
  ...c,
  questionCount: c.questions.length,
}));

/** 可安全下发前端的课程元信息 */
export const COURSE_METAS: CourseMeta[] = COURSES.map(({ questions, ...meta }) => meta);

/* ============================== 系统台账 =============================== */

function buildSystems(now: number): InfoSystem[] {
  const iso = (hAgo: number) => new Date(now - hAgo * H).toISOString();
  return [
    {
      id: 'sys-oa',
      code: 'SYS-OA-01',
      name: '协同办公平台',
      category: 'OA',
      vendor: '泛微网络（e-cology 9.0）',
      version: '9.0.2023',
      dbName: 'OA_DB',
      host: '10.20.1.11',
      port: 8080,
      healthPath: '/api/health?svc=oa',
      owner: '郑海涛',
      status: 'online',
      lastCheckAt: iso(0.2),
      uptime30d: 99.92,
      note: '流程引擎与门户；每日 02:00 全量备份',
    },
    {
      id: 'sys-erp',
      code: 'SYS-ERP-01',
      name: 'ERP 企业资源计划',
      category: 'ERP',
      vendor: '用友 U8 cloud',
      version: '16.5',
      dbName: 'UFDATA_001_2026',
      host: '10.20.1.21',
      port: 8080,
      healthPath: '/api/health?svc=erp',
      owner: '郑海涛',
      status: 'online',
      lastCheckAt: iso(0.5),
      uptime30d: 99.85,
      note: '财务、采购、销售主数据源头；变更需走停服窗口',
    },
    {
      id: 'sys-mes',
      code: 'SYS-MES-01',
      name: 'MES 生产执行系统',
      category: 'MES',
      vendor: '自研（ASP.NET WebForm + SQL Server）',
      version: '3.8.2',
      dbName: 'MES_DB',
      host: '10.20.1.31',
      port: 8000,
      healthPath: '/api/health?svc=mes',
      owner: '王静',
      status: 'degraded',
      lastCheckAt: iso(0.1),
      uptime30d: 98.6,
      note: '采集网关 3 台，其中 GW-03 近 7 天掉线 4 次，已立项排查',
    },
    {
      id: 'sys-qms',
      code: 'SYS-QMS-01',
      name: 'QMS 质量管理系统',
      category: 'QMS',
      vendor: '自研（ASP.NET Core 6 + SQL Server）',
      version: '2.4.0',
      dbName: 'QMS_DB',
      host: '10.20.1.41',
      port: 8000,
      healthPath: '/api/health?svc=qms',
      owner: '王静',
      status: 'online',
      lastCheckAt: iso(0.4),
      uptime30d: 99.7,
      note: '检验报告、8D 单、SPC 图表',
    },
    {
      id: 'sys-wms',
      code: 'SYS-WMS-01',
      name: 'WMS 仓储管理系统',
      category: 'WMS',
      vendor: '自研（WinForm 客户端 + SQL Server）',
      version: '1.9.5',
      dbName: 'WMS_DB',
      host: '10.20.1.51',
      port: 1433,
      healthPath: '/api/health?svc=wms',
      owner: '李思远',
      status: 'online',
      lastCheckAt: iso(1.2),
      uptime30d: 99.4,
      note: '原料/半成品/备件三仓；PDA 扫码出入库',
    },
    {
      id: 'sys-crm',
      code: 'SYS-CRM-01',
      name: 'CRM 客户关系管理',
      category: 'CRM',
      vendor: '自研（B/S，Ajax + jQuery 老版本）',
      version: '1.2.7',
      dbName: 'CRM_DB',
      host: '10.20.1.61',
      port: 8000,
      healthPath: '/api/health?svc=crm',
      owner: '李思远',
      status: 'offline',
      lastCheckAt: iso(0.05),
      uptime30d: 97.2,
      note: '移动端登录接口 502，正在排查 IIS 应用池回收问题',
    },
  ];
}

/* ============================== 设备台账 =============================== */

function buildDevices(now: number): Device[] {
  const iso = (daysFromNow: number) => new Date(now + daysFromNow * 24 * H).toISOString();
  return [
    {
      id: 'dev-srv-01',
      code: 'SRV-001',
      name: 'ERP 应用服务器',
      type: 'server',
      brand: 'Dell',
      model: 'PowerEdge R740',
      sn: 'CN7A2R3X',
      ip: '10.20.1.21',
      location: '1F 机房 A 柜 U12',
      owner: '李思远',
      purchaseAt: iso(-1080),
      warrantyUntil: iso(18),
      status: 'running',
      note: '双电源，RAID10；保修将在 18 天后到期，需报续保',
    },
    {
      id: 'dev-srv-02',
      code: 'SRV-002',
      name: 'MES 数据库服务器',
      type: 'server',
      brand: '华为',
      model: 'FusionServer 2288H V5',
      sn: 'HW2288V5-0091',
      ip: '10.20.1.31',
      location: '1F 机房 A 柜 U14',
      owner: '李思远',
      purchaseAt: iso(-900),
      warrantyUntil: iso(240),
      status: 'repair',
      note: '风扇 2 号位转速异常（告警代码 FAN-002），已报修待件',
    },
    {
      id: 'dev-pc-01',
      code: 'PC-1207',
      name: '财务部办公电脑',
      type: 'pc',
      brand: '联想',
      model: 'ThinkCentre M720t',
      sn: 'PC0M720T20407',
      ip: '10.20.3.107',
      location: '2F 财务部',
      owner: '陈丽',
      purchaseAt: iso(-1300),
      warrantyUntil: iso(-20),
      status: 'running',
      note: '已过保，蓝屏 3 次，建议纳入年度更换计划',
    },
    {
      id: 'dev-pc-02',
      code: 'PC-1311',
      name: '生产部办公电脑',
      type: 'pc',
      brand: '惠普',
      model: 'ProDesk 400 G6',
      sn: 'HP400G6-7712',
      ip: '10.20.3.111',
      location: '3F 生产部',
      owner: '王强',
      purchaseAt: iso(-700),
      warrantyUntil: iso(430),
      status: 'running',
    },
    {
      id: 'dev-prn-01',
      code: 'PRN-002',
      name: '仓库单据针式打印机',
      type: 'printer',
      brand: '得实',
      model: 'DS-200',
      sn: 'DS200-3321',
      location: '1F 仓库办公区',
      owner: '李思远',
      purchaseAt: iso(-820),
      warrantyUntil: iso(-60),
      status: 'repair',
      note: '打印头断针，三联单据第三联缺失；已领用打印头 1 个',
    },
    {
      id: 'dev-prn-02',
      code: 'PRN-004',
      name: '行政部激光打印机',
      type: 'printer',
      brand: '惠普',
      model: 'LaserJet Pro M405dn',
      sn: 'HP405-88213',
      location: '2F 行政部',
      owner: '周敏',
      purchaseAt: iso(-420),
      warrantyUntil: iso(310),
      status: 'running',
      note: '网络打印，IP 10.20.3.240；硒鼓余量约 15%',
    },
    {
      id: 'dev-net-01',
      code: 'NET-001',
      name: '核心交换机',
      type: 'network',
      brand: 'H3C',
      model: 'S5130S-28P-EI',
      sn: 'H3CS5130-4410',
      ip: '10.20.1.2',
      location: '1F 机房 A 柜 U1',
      owner: '李思远',
      purchaseAt: iso(-1500),
      warrantyUntil: iso(-120),
      status: 'running',
      note: '24 口千兆；端口 8 近 7 天有 CRC 错包，待查网线',
    },
    {
      id: 'dev-up-01',
      code: 'UPS-001',
      name: '机房 UPS',
      type: 'other',
      brand: '山特',
      model: 'C6KS',
      sn: 'STC6KS-1188',
      location: '1F 机房 A 柜 U40',
      owner: '李思远',
      purchaseAt: iso(-1600),
      warrantyUntil: iso(-200),
      status: 'spare',
      note: '电池组 2027 年到寿，需列入更换预算',
    },
  ];
}

/* ============================== 备件库存 =============================== */

function buildParts(): SparePart[] {
  return [
    {
      id: 'part-1',
      code: 'SP-HP-CF259A',
      name: 'HP 硒鼓',
      spec: 'CF259A / 适用 M405 系列',
      unit: '个',
      stock: 3,
      safetyStock: 2,
      location: '备件柜 A-03',
    },
    {
      id: 'part-2',
      code: 'SP-DS-PRINTHEAD',
      name: '针式打印头',
      spec: 'DS-200 24 针打印头',
      unit: '个',
      stock: 1,
      safetyStock: 2,
      location: '备件柜 A-05',
    },
    {
      id: 'part-3',
      code: 'SP-RAM-DDR4-16G',
      name: '内存条',
      spec: 'DDR4 2666 16GB ECC',
      unit: '条',
      stock: 6,
      safetyStock: 4,
      location: '备件柜 B-01',
    },
    {
      id: 'part-4',
      code: 'SP-HDD-1T',
      name: '企业级硬盘',
      spec: 'SATA 1TB 7200rpm',
      unit: '块',
      stock: 2,
      safetyStock: 3,
      location: '备件柜 B-02',
    },
    {
      id: 'part-5',
      code: 'SP-NET-CAT6-5M',
      name: '六类网线',
      spec: 'CAT6 5 米成品线',
      unit: '根',
      stock: 24,
      safetyStock: 10,
      location: '备件柜 C-01',
    },
    {
      id: 'part-6',
      code: 'SP-PWR-550W',
      name: '服务器电源',
      spec: '550W 热插拔冗余电源',
      unit: '个',
      stock: 1,
      safetyStock: 1,
      location: '备件柜 B-04',
    },
  ];
}

/* ================================ 工单 ================================= */

interface TicketInput {
  id: string;
  kind: TicketKind;
  title: string;
  description: string;
  status: TicketStatus;
  priority: Priority;
  systemId?: string;
  deviceId?: string;
  requester: string;
  assignee: string;
  createdHoursAgo: number;
  closedHoursAgo?: number;
  effortHours?: number;
  timeline: { hAgo: number; actor: string; action: string; note?: string }[];
}

const KIND_PREFIX: Record<TicketKind, string> = {
  requirement: 'REQ',
  incident: 'INC',
  change: 'CHG',
};

function buildTickets(now: number): Ticket[] {
  const inputs: TicketInput[] = [
    {
      id: 'tk-1001',
      kind: 'requirement',
      title: 'MES 报工页面增加不良品分类下拉与不良代码校验',
      description:
        '车间反馈：报工界面不良品原因只能手写备注，统计口径不统一。需要在报工页面增加「不良分类」下拉（数据源 QMS 的不良代码表），并在提交时校验：选择不良品数量>0 时必填分类。',
      status: 'developing',
      priority: 'P2',
      systemId: 'sys-mes',
      requester: '王强（生产部）',
      assignee: '王静',
      createdHoursAgo: 26,
      timeline: [
        { hAgo: 26, actor: '王强', action: '提交需求工单', note: '附带车间手写记录照片 3 张' },
        { hAgo: 22, actor: '郑海涛', action: '需求评审通过，指派开发', note: '评估工作量约 8 人时' },
        { hAgo: 9, actor: '王静', action: '进入开发', note: '已建分支 feature/mes-defect-code' },
      ],
    },
    {
      id: 'tk-1002',
      kind: 'incident',
      title: 'OA 流程附件上传 500 错误（市场部 6 人受影响）',
      description:
        '市场部提交合同评审流程时，上传 PDF 附件报「系统内部错误」。查看 IIS 日志为文件上传目录权限被变更（前一日备份任务改动）。',
      status: 'closed',
      priority: 'P2',
      systemId: 'sys-oa',
      requester: '周敏（市场部）',
      assignee: '李思远',
      createdHoursAgo: 52,
      closedHoursAgo: 46,
      timeline: [
        { hAgo: 52, actor: '周敏', action: '提交故障工单' },
        { hAgo: 51, actor: '李思远', action: '受理并远程接入', note: '定位 IIS 进程池账户对 UploadFiles 目录无写权限' },
        { hAgo: 47, actor: '李思远', action: '恢复目录 ACL，重启应用池', note: '已复测 5 个流程上传正常' },
        { hAgo: 46, actor: '周敏', action: '验收关闭' },
      ],
    },
    {
      id: 'tk-1003',
      kind: 'requirement',
      title: 'WMS 备件领用增加二级审批（部门主管 → IT 主管）',
      description: '为控制备件成本，领用金额超过 500 元需增加 IT 主管审批节点；领用单需关联工单号，便于按设备归集维修成本。',
      status: 'verifying',
      priority: 'P3',
      systemId: 'sys-wms',
      requester: '李思远',
      assignee: '王静',
      createdHoursAgo: 30,
      effortHours: 12,
      timeline: [
        { hAgo: 30, actor: '李思远', action: '提交需求工单' },
        { hAgo: 24, actor: '郑海涛', action: '指派开发', note: '要求在测试库先行验证' },
        { hAgo: 6, actor: '王静', action: '提交测试版本待验证' },
      ],
    },
    {
      id: 'tk-1004',
      kind: 'incident',
      title: '仓库针式打印机三联单据第三联缺字',
      description: '打印入库单时第三联（财务联）字迹缺失，初判打印头断针，需更换打印头并做打印校准。',
      status: 'closed',
      priority: 'P3',
      deviceId: 'dev-prn-01',
      requester: '仓管 张伟',
      assignee: '李思远',
      createdHoursAgo: 76,
      closedHoursAgo: 70,
      effortHours: 1.5,
      timeline: [
        { hAgo: 76, actor: '张伟', action: '提交故障工单', note: '附打印样张照片' },
        { hAgo: 74, actor: '李思远', action: '现场确认断针', note: '从备件柜领用 DS-200 打印头 1 个' },
        { hAgo: 70, actor: '李思远', action: '更换并校准完成，验收关闭' },
      ],
    },
    {
      id: 'tk-1005',
      kind: 'incident',
      title: 'MES 采集网关 GW-03 CPU 持续 95% 导致报工延迟',
      description: 'GW-03 近 7 天掉线 4 次，今日 CPU 持续 95%，采集队列积压约 3800 条。需现场排查网关进程与网络抖动。',
      status: 'assigned',
      priority: 'P1',
      systemId: 'sys-mes',
      requester: '生产部值班长 刘涛',
      assignee: '李思远',
      createdHoursAgo: 3.5,
      timeline: [
        { hAgo: 3.5, actor: '刘涛', action: '电话+工单双报急', note: '影响 2 条产线报工' },
        { hAgo: 3, actor: '郑海涛', action: '指派 P1 处理，同步启动应急' },
      ],
    },
    {
      id: 'tk-1006',
      kind: 'change',
      title: 'ERP 数据库 2026-12 补丁升级（停服窗口 周六 22:00-24:00）',
      description: 'U8 cloud 发布安全补丁，需在测试库验证后于停服窗口实施；涉及财务结账期，必须提前通知财务与采购。',
      status: 'submitted',
      priority: 'P2',
      systemId: 'sys-erp',
      requester: '郑海涛',
      assignee: '待指派',
      createdHoursAgo: 2,
      timeline: [{ hAgo: 2, actor: '郑海涛', action: '提交变更申请', note: '附回滚方案与影响范围' }],
    },
    {
      id: 'tk-1007',
      kind: 'requirement',
      title: 'QMS 检验报告批量导出 Excel（按批次/日期区间）',
      description: '质检部每月需要人工逐张复制检验报告，希望支持按批次号和日期区间批量导出 Excel，包含 SPC 关键尺寸数据。',
      status: 'closed',
      priority: 'P4',
      systemId: 'sys-qms',
      requester: '质检部 孙倩',
      assignee: '王静',
      createdHoursAgo: 200,
      closedHoursAgo: 150,
      effortHours: 6,
      timeline: [
        { hAgo: 200, actor: '孙倩', action: '提交需求工单' },
        { hAgo: 190, actor: '郑海涛', action: '指派开发' },
        { hAgo: 152, actor: '王静', action: '开发完成，交付测试' },
        { hAgo: 150, actor: '孙倩', action: '验收通过并关闭' },
      ],
    },
    {
      id: 'tk-1008',
      kind: 'incident',
      title: '财务部办公电脑频繁蓝屏（STOP 0x0000007E）',
      description: '蓝屏 dump 指向网卡驱动，更新驱动后观察 48 小时无复现。设备已过保，建议纳入明年更换计划。',
      status: 'closed',
      priority: 'P3',
      deviceId: 'dev-pc-01',
      requester: '陈丽（财务部）',
      assignee: '李思远',
      createdHoursAgo: 120,
      closedHoursAgo: 96,
      effortHours: 2,
      timeline: [
        { hAgo: 120, actor: '陈丽', action: '提交故障工单' },
        { hAgo: 116, actor: '李思远', action: '抓取 dump 分析，定位网卡驱动' },
        { hAgo: 96, actor: '李思远', action: '更新驱动并观察 48h，关闭工单' },
      ],
    },
    {
      id: 'tk-1009',
      kind: 'change',
      title: 'OA 组织架构调整同步（新增品质工程部，撤销工艺二科）',
      description: '人事发文后需同步 OA 组织架构与角色权限，涉及 14 人岗位调整。因流程尚未最终确认，暂予驳回，待人事正式发文后重新提交。',
      status: 'rejected',
      priority: 'P3',
      systemId: 'sys-oa',
      requester: '人事部 吴倩',
      assignee: '郑海涛',
      createdHoursAgo: 140,
      timeline: [
        { hAgo: 140, actor: '吴倩', action: '提交变更申请' },
        { hAgo: 132, actor: '郑海涛', action: '驳回：组织架构文件未正式签发', note: '请附人事发文编号后重提' },
      ],
    },
    {
      id: 'tk-1010',
      kind: 'incident',
      title: 'CRM 移动端登录接口 502（外勤 8 人无法打卡）',
      description: 'CRM 移动端登录返回 502，IIS 应用池出现规律性回收，疑似内存泄漏；已临时扩大应用池内存上限并安排夜间抓取 dump。',
      status: 'developing',
      priority: 'P2',
      systemId: 'sys-crm',
      requester: '销售部 赵磊',
      assignee: '王静',
      createdHoursAgo: 10,
      timeline: [
        { hAgo: 10, actor: '赵磊', action: '提交故障工单' },
        { hAgo: 9, actor: '李思远', action: '临时调大应用池内存，恢复登录' },
        { hAgo: 5, actor: '王静', action: '进入排查：怀疑 jQuery Ajax 轮询未释放句柄' },
      ],
    },
    {
      id: 'tk-1011',
      kind: 'requirement',
      title: '新增 MES↔ERP 物料主数据同步接口（每 30 分钟增量）',
      description: 'ERP 新增物料后 MES 需人工补录，易出错。希望开发定时同步接口：按 modify_time 增量拉取，失败重试 3 次并写同步日志表。',
      status: 'assigned',
      priority: 'P1',
      systemId: 'sys-mes',
      requester: '郑海涛',
      assignee: '王静',
      createdHoursAgo: 1.5,
      timeline: [
        { hAgo: 1.5, actor: '郑海涛', action: '提交需求工单' },
        { hAgo: 1, actor: '郑海涛', action: '指派开发（P1：影响月末盘点）' },
      ],
    },
    {
      id: 'tk-1012',
      kind: 'incident',
      title: '机房温度告警，MES 数据库服务器风扇异响',
      description: '机房空调回风温度 29℃，MES 数据库服务器风扇 2 号位转速异常。已切换冗余风扇、报修备件，临时加装移动空调。',
      status: 'closed',
      priority: 'P1',
      deviceId: 'dev-srv-02',
      requester: '机房动环告警',
      assignee: '李思远',
      createdHoursAgo: 30,
      closedHoursAgo: 27,
      effortHours: 3,
      timeline: [
        { hAgo: 30, actor: '动环系统', action: '自动生成故障工单（温度阈值 28℃）' },
        { hAgo: 29.5, actor: '李思远', action: '现场确认：风扇故障 + 空调压缩机停机' },
        { hAgo: 28, actor: '李思远', action: '切换冗余、联系空调维保、加装移动空调' },
        { hAgo: 27, actor: '郑海涛', action: '温度恢复 24℃，验收关闭' },
      ],
    },
    /* ------------------ 以下为历史工单：让 8 周趋势图有真实起伏 ------------------ */
    {
      id: 'tk-0901',
      kind: 'requirement',
      title: 'OA 请假流程增加「调休」类型并同步考勤接口',
      description: '人事提出调休需要在 OA 走流程并回写考勤系统，涉及流程字段扩展与接口对接。',
      status: 'closed',
      priority: 'P3',
      systemId: 'sys-oa',
      requester: '人事部 吴倩',
      assignee: '王静',
      createdHoursAgo: 162,
      closedHoursAgo: 142,
      effortHours: 5,
      timeline: [
        { hAgo: 162, actor: '吴倩', action: '提交需求工单' },
        { hAgo: 150, actor: '王静', action: '开发完成，配置流程版本' },
        { hAgo: 142, actor: '吴倩', action: '验收通过，关闭' },
      ],
    },
    {
      id: 'tk-0902',
      kind: 'incident',
      title: 'WMS PDA 手持机无法扫码（无线 AP 掉线）',
      description: '二号仓 3 台 PDA 无法连接无线网络，排查为 AP 供电模块故障，更换后恢复。',
      status: 'closed',
      priority: 'P2',
      systemId: 'sys-wms',
      requester: '仓管 张伟',
      assignee: '李思远',
      createdHoursAgo: 300,
      closedHoursAgo: 292,
      effortHours: 2,
      timeline: [
        { hAgo: 300, actor: '张伟', action: '提交故障工单' },
        { hAgo: 297, actor: '李思远', action: '定位 AP 供电故障，取备用 AP 更换' },
        { hAgo: 292, actor: '张伟', action: '复测扫码正常，关闭' },
      ],
    },
    {
      id: 'tk-0903',
      kind: 'incident',
      title: 'ERP 月末结账报表超时（查询未走索引）',
      description: '财务结账时「月度出入库汇总」查询超 20 分钟。分析执行计划发现缺索引，已补索引并归档历史数据。',
      status: 'closed',
      priority: 'P2',
      systemId: 'sys-erp',
      requester: '财务部 陈丽',
      assignee: '王静',
      createdHoursAgo: 480,
      closedHoursAgo: 428,
      effortHours: 9,
      timeline: [
        { hAgo: 480, actor: '陈丽', action: '提交故障工单' },
        { hAgo: 470, actor: '王静', action: '抓执行计划，确认缺复合索引' },
        { hAgo: 440, actor: '王静', action: '建索引 + 归档 3 年前数据，查询降至 8 秒' },
        { hAgo: 428, actor: '陈丽', action: '结账验证通过，关闭（超期完成）' },
      ],
    },
    {
      id: 'tk-0904',
      kind: 'requirement',
      title: 'QMS 8D 报告增加电子签核与 PDF 归档',
      description: '质量部要求 8D 报告走电子签核，签核完成后自动生成 PDF 存入共享盘。',
      status: 'closed',
      priority: 'P3',
      systemId: 'sys-qms',
      requester: '质检部 孙倩',
      assignee: '王静',
      createdHoursAgo: 700,
      closedHoursAgo: 640,
      effortHours: 14,
      timeline: [
        { hAgo: 700, actor: '孙倩', action: '提交需求工单' },
        { hAgo: 690, actor: '郑海涛', action: '评审通过，指派开发' },
        { hAgo: 660, actor: '王静', action: '完成签核与 PDF 归档' },
        { hAgo: 640, actor: '孙倩', action: '验收，关闭' },
      ],
    },
    {
      id: 'tk-0905',
      kind: 'change',
      title: 'MES 服务器扩容（内存 64G → 128G）',
      description: '采集数据量增长导致内存吃紧，利用周末窗口停机扩容，扩容后 GC 频率下降明显。',
      status: 'closed',
      priority: 'P3',
      systemId: 'sys-mes',
      requester: '李思远',
      assignee: '李思远',
      createdHoursAgo: 900,
      closedHoursAgo: 880,
      effortHours: 4,
      timeline: [
        { hAgo: 900, actor: '李思远', action: '提交变更申请' },
        { hAgo: 890, actor: '郑海涛', action: '审批通过，通知生产停线窗口' },
        { hAgo: 880, actor: '李思远', action: '扩容完成，压测通过' },
      ],
    },
    {
      id: 'tk-0906',
      kind: 'incident',
      title: '打印机共享失效（打印服务器 Spooler 卡死）',
      description: '行政部共享打印机全部无法打印，重启 Print Spooler 并清理卡住的打印队列后恢复。',
      status: 'closed',
      priority: 'P3',
      deviceId: 'dev-prn-02',
      requester: '行政部 周敏',
      assignee: '李思远',
      createdHoursAgo: 1100,
      closedHoursAgo: 1094,
      effortHours: 1,
      timeline: [
        { hAgo: 1100, actor: '周敏', action: '提交故障工单' },
        { hAgo: 1097, actor: '李思远', action: '清理打印队列，重启 Spooler' },
        { hAgo: 1094, actor: '周敏', action: '复测打印正常，关闭' },
      ],
    },
    {
      id: 'tk-0907',
      kind: 'requirement',
      title: 'CRM 客户拜访记录支持拍照上传与定位',
      description: '外勤销售反馈拜访记录无法附现场照片，希望支持移动端拍照上传并记录签到定位。',
      status: 'closed',
      priority: 'P4',
      systemId: 'sys-crm',
      requester: '销售部 赵磊',
      assignee: '王静',
      createdHoursAgo: 1300,
      closedHoursAgo: 1200,
      effortHours: 16,
      timeline: [
        { hAgo: 1300, actor: '赵磊', action: '提交需求工单' },
        { hAgo: 1260, actor: '郑海涛', action: '评审通过，分两期交付' },
        { hAgo: 1200, actor: '王静', action: '一期上线（拍照上传），关闭' },
      ],
    },
  ];

  const counters: Record<string, number> = {};
  return inputs.map((input) => {
    const createdAt = now - input.createdHoursAgo * H;
    const key = ymdCompact(createdAt);
    counters[key] = (counters[key] ?? 0) + 1;
    const timeline: TimelineItem[] = input.timeline
      .slice()
      .sort((a, b) => b.hAgo - a.hAgo)
      .map((t) => ({
        at: new Date(now - t.hAgo * H).toISOString(),
        actor: t.actor,
        action: t.action,
        note: t.note,
      }));
    const lastAt = timeline.length ? timeline[timeline.length - 1].at : new Date(createdAt).toISOString();
    return {
      id: input.id,
      code: `${KIND_PREFIX[input.kind]}-${key}-${String(counters[key]).padStart(3, '0')}`,
      kind: input.kind,
      title: input.title,
      description: input.description,
      status: input.status,
      priority: input.priority,
      systemId: input.systemId,
      deviceId: input.deviceId,
      requester: input.requester,
      assignee: input.assignee,
      createdAt: new Date(createdAt).toISOString(),
      dueAt: calcDueAt(createdAt, input.priority),
      updatedAt: lastAt,
      closedAt:
        input.closedHoursAgo !== undefined
          ? new Date(now - input.closedHoursAgo * H).toISOString()
          : undefined,
      effortHours: input.effortHours,
      timeline,
    } satisfies Ticket;
  });
}

/* ============================== 库存流水 =============================== */

function buildMoves(now: number): StockMove[] {
  const iso = (hAgo: number) => new Date(now - hAgo * H).toISOString();
  return [
    {
      id: 'mv-1',
      partId: 'part-2',
      type: 'out',
      qty: 1,
      at: iso(74),
      operator: '李思远',
      ticketCode: 'INC-20261209-004',
      note: '更换仓库针式打印机打印头',
    },
    {
      id: 'mv-2',
      partId: 'part-1',
      type: 'in',
      qty: 4,
      at: iso(96),
      operator: '张伟',
      note: '采购入库：硒鼓 4 个',
    },
    {
      id: 'mv-3',
      partId: 'part-5',
      type: 'out',
      qty: 6,
      at: iso(50),
      operator: '李思远',
      ticketCode: 'INC-20261210-002',
      note: '办公区网络改造更换跳线',
    },
    {
      id: 'mv-4',
      partId: 'part-3',
      type: 'in',
      qty: 8,
      at: iso(200),
      operator: '张伟',
      note: '采购入库：内存条 8 条',
    },
  ];
}

/* ============================== 培训记录 =============================== */

function buildExams(now: number): AppState['exams'] {
  const iso = (hAgo: number) => new Date(now - hAgo * H).toISOString();
  return [
    {
      id: 'exam-1',
      courseId: 'course-oa',
      employee: '陈丽（财务部）',
      score: 100,
      total: 100,
      passScore: 80,
      passed: true,
      at: iso(120),
      wrongCount: 0,
    },
    {
      id: 'exam-2',
      courseId: 'course-mes',
      employee: '刘涛（生产部）',
      score: 70,
      total: 100,
      passScore: 80,
      passed: false,
      at: iso(72),
      wrongCount: 1,
    },
    {
      id: 'exam-3',
      courseId: 'course-wms',
      employee: '张伟（仓储）',
      score: 90,
      total: 100,
      passScore: 80,
      passed: true,
      at: iso(30),
      wrongCount: 1,
    },
  ];
}

/* =============================== 审计日志 ============================== */

function buildLogs(now: number): AuditLog[] {
  const iso = (hAgo: number) => new Date(now - hAgo * H).toISOString();
  return [
    {
      id: 'log-1',
      at: iso(26),
      actor: '郑海涛',
      action: '工单指派',
      target: 'tk-1001',
      detail: '需求评审通过，指派给 王静，预计 8 人时',
    },
    {
      id: 'log-2',
      at: iso(51),
      actor: '李思远',
      action: '系统状态变更',
      target: 'sys-oa',
      detail: 'OA 状态：正常 → 降级（附件上传 500）',
    },
    {
      id: 'log-3',
      at: iso(74),
      actor: '李思远',
      action: '备件出库',
      target: 'part-2',
      detail: '针式打印头 ×1，关联 INC-20261209-004',
    },
    {
      id: 'log-4',
      at: iso(2),
      actor: '郑海涛',
      action: '提交变更',
      target: 'tk-1006',
      detail: 'ERP 补丁升级，停服窗口周六 22:00-24:00',
    },
  ];
}

/* ============================== 组装 State ============================= */

export function buildSeed(now: number): AppState {
  return {
    version: 1,
    currentUser: '李思远',
    systems: buildSystems(now),
    devices: buildDevices(now),
    tickets: buildTickets(now),
    parts: buildParts(),
    moves: buildMoves(now),
    courses: COURSE_METAS,
    exams: buildExams(now),
    logs: buildLogs(now),
    seq: { ticket: 1012, log: 4 },
  };
}
