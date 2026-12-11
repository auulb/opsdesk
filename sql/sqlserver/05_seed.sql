/* ============================================================================
   OpsDesk — SQL Server 初始化数据（ERP 场景样例）
   执行顺序：01_schema → 02_procedures → 03_triggers → 04_functions → 05_seed
   ========================================================================== */

USE OpsDesk;
GO

/* ------------------------------ 系统台账 --------------------------------- */
MERGE dbo.InfoSystem AS t
USING (VALUES
    ('SYS-OA-01',  N'协同办公平台',       'OA',  N'泛微网络（e-cology 9.0）', '9.0.2023', 'OA_DB',          '10.20.1.11', 8080, N'郑海涛', 'online',   99.92),
    ('SYS-ERP-01', N'ERP 企业资源计划',   'ERP', N'用友 U8 cloud',            '16.5',     'UFDATA_001_2026','10.20.1.21', 8080, N'郑海涛', 'online',   99.85),
    ('SYS-MES-01', N'MES 生产执行系统',   'MES', N'自研（ASP.NET WebForm）',   '3.8.2',    'MES_DB',         '10.20.1.31', 8000, N'王静',   'degraded', 98.60),
    ('SYS-QMS-01', N'QMS 质量管理系统',   'QMS', N'自研（ASP.NET Core 6）',    '2.4.0',    'QMS_DB',         '10.20.1.41', 8000, N'王静',   'online',   99.70),
    ('SYS-WMS-01', N'WMS 仓储管理系统',   'WMS', N'自研（WinForm 客户端）',    '1.9.5',    'WMS_DB',         '10.20.1.51', 1433, N'李思远', 'online',   99.40),
    ('SYS-CRM-01', N'CRM 客户关系管理',   'CRM', N'自研（B/S，jQuery）',       '1.2.7',    'CRM_DB',         '10.20.1.61', 8000, N'李思远', 'offline',  97.20)
) AS s(SystemCode, SystemName, Category, Vendor, Version, DbName, HostIp, HostPort, OwnerName, HealthStatus, Uptime30d)
ON t.SystemCode = s.SystemCode
WHEN NOT MATCHED THEN
    INSERT (SystemCode, SystemName, Category, Vendor, Version, DbName, HostIp, HostPort, OwnerName, HealthStatus, Uptime30d)
    VALUES (s.SystemCode, s.SystemName, s.Category, s.Vendor, s.Version, s.DbName, s.HostIp, s.HostPort, s.OwnerName, s.HealthStatus, s.Uptime30d);
GO

/* ------------------------------- 设备台账 -------------------------------- */
MERGE dbo.Device AS t
USING (VALUES
    ('SRV-001', N'ERP 应用服务器',     'server',  N'Dell',  N'PowerEdge R740',      'CN7A2R3X',        '10.20.1.21',  N'1F 机房 A 柜 U12', N'李思远', DATEADD(DAY,-1080,GETDATE()), DATEADD(DAY,   18,GETDATE()), 'running'),
    ('SRV-002', N'MES 数据库服务器',   'server',  N'华为',  N'FusionServer 2288H V5','HW2288V5-0091',  '10.20.1.31',  N'1F 机房 A 柜 U14', N'李思远', DATEADD(DAY, -900,GETDATE()), DATEADD(DAY,  240,GETDATE()), 'repair'),
    ('PC-1207', N'财务部办公电脑',     'pc',      N'联想',  N'ThinkCentre M720t',   'PC0M720T20407',   '10.20.3.107', N'2F 财务部',        N'陈丽',   DATEADD(DAY,-1300,GETDATE()), DATEADD(DAY,  -20,GETDATE()), 'running'),
    ('PRN-002', N'仓库单据针式打印机', 'printer', N'得实',  N'DS-200',              'DS200-3321',      NULL,          N'1F 仓库办公区',    N'李思远', DATEADD(DAY, -820,GETDATE()), DATEADD(DAY,  -60,GETDATE()), 'repair'),
    ('PRN-004', N'行政部激光打印机',   'printer', N'惠普',  N'LaserJet Pro M405dn', 'HP405-88213',     '10.20.3.240', N'2F 行政部',        N'周敏',   DATEADD(DAY, -420,GETDATE()), DATEADD(DAY,  310,GETDATE()), 'running'),
    ('NET-001', N'核心交换机',         'network', N'H3C',   N'S5130S-28P-EI',       'H3CS5130-4410',   '10.20.1.2',   N'1F 机房 A 柜 U1',  N'李思远', DATEADD(DAY,-1500,GETDATE()), DATEADD(DAY, -120,GETDATE()), 'running')
) AS s(DeviceCode, DeviceName, DeviceType, Brand, Model, SerialNo, IpAddress, Location, OwnerName, PurchaseAt, WarrantyUntil, DeviceStatus)
ON t.DeviceCode = s.DeviceCode
WHEN NOT MATCHED THEN
    INSERT (DeviceCode, DeviceName, DeviceType, Brand, Model, SerialNo, IpAddress, Location, OwnerName, PurchaseAt, WarrantyUntil, DeviceStatus)
    VALUES (s.DeviceCode, s.DeviceName, s.DeviceType, s.Brand, s.Model, s.SerialNo, s.IpAddress, s.Location, s.OwnerName, s.PurchaseAt, s.WarrantyUntil, s.DeviceStatus);
GO

/* -------------------------------- 备件 ----------------------------------- */
MERGE dbo.SparePart AS t
USING (VALUES
    ('SP-HP-CF259A',      N'HP 硒鼓',      N'CF259A / 适用 M405 系列', N'个', 3.00, 2.00, N'备件柜 A-03'),
    ('SP-DS-PRINTHEAD',   N'针式打印头',   N'DS-200 24 针打印头',      N'个', 1.00, 2.00, N'备件柜 A-05'),
    ('SP-RAM-DDR4-16G',   N'内存条',       N'DDR4 2666 16GB ECC',      N'条', 6.00, 4.00, N'备件柜 B-01'),
    ('SP-HDD-1T',         N'企业级硬盘',   N'SATA 1TB 7200rpm',        N'块', 2.00, 3.00, N'备件柜 B-02'),
    ('SP-NET-CAT6-5M',    N'六类网线',     N'CAT6 5 米成品线',         N'根',24.00,10.00, N'备件柜 C-01'),
    ('SP-PWR-550W',       N'服务器电源',   N'550W 热插拔冗余电源',     N'个', 1.00, 1.00, N'备件柜 B-04')
) AS s(PartCode, PartName, Spec, Unit, StockQty, SafetyStock, Location)
ON t.PartCode = s.PartCode
WHEN NOT MATCHED THEN
    INSERT (PartCode, PartName, Spec, Unit, StockQty, SafetyStock, Location)
    VALUES (s.PartCode, s.PartName, s.Spec, s.Unit, s.StockQty, s.SafetyStock, s.Location);
GO

/* -------------------------------- 课程 ----------------------------------- */
MERGE dbo.Course AS t
USING (VALUES
    ('COURSE-OA',  N'OA 协同办公平台：流程发起与审批',      25, 80),
    ('COURSE-MES', N'MES 生产执行：报工、不良品与异常上报', 40, 80),
    ('COURSE-WMS', N'WMS / 备件领用：出入库与安全库存',     30, 80)
) AS s(CourseCode, Title, DurationMin, PassScore)
ON t.CourseCode = s.CourseCode
WHEN NOT MATCHED THEN
    INSERT (CourseCode, Title, DurationMin, PassScore)
    VALUES (s.CourseCode, s.Title, s.DurationMin, s.PassScore);
GO

/* -------------------------------- 题库 ----------------------------------- */
DECLARE @MesCourseId INT = (SELECT CourseId FROM dbo.Course WHERE CourseCode = 'COURSE-MES');

IF @MesCourseId IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM dbo.ExamQuestion WHERE CourseId = @MesCourseId)
BEGIN
    INSERT INTO dbo.ExamQuestion (CourseId, Stem, Options, AnswerIndex, Score)
    VALUES
        (@MesCourseId,
         N'报工提交后发现数量录错，且工单已流转到下一工序，正确做法是？',
         N'["在 MES 里删除该工单重新建单","提交「报工冲销/返工」申请单，由工序主管确认后由 IT 协助调整","不做处理，等月底盘点再说","直接修改数据库中的产量字段"]',
         1, 40),
        (@MesCourseId,
         N'产线采集网关离线，MES 上看不到实时产量，第一步应该？',
         N'["重启 MES 应用服务器","检查网关电源与网线指示灯，确认交换机端口状态，再上报运维工单","等 IT 巡检时发现","让全体操作工手工记录，系统数据不再补录"]',
         1, 30),
        (@MesCourseId,
         N'不良品分类下拉缺少本工序新增的缺陷类型，属于哪类工单？',
         N'["故障报修（incident）","需求/二次开发（requirement）","变更申请（change）","无需提单"]',
         1, 30);
END
GO

PRINT N'初始化数据写入完成';
GO
