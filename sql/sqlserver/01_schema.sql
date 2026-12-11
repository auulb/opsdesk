/* ============================================================================
   OpsDesk — SQL Server 建库脚本（表结构 + 索引 + 约束）
   目标：与 lib/types.ts 的数据模型一一对应，可直接在 SSMS 中执行。
   命名规范：表名 PascalCase，主键 PK_，外键 FK_，唯一 UQ_，默认 DF_，检查 CK_
   ========================================================================== */

IF DB_ID('OpsDesk') IS NULL
    CREATE DATABASE OpsDesk;
GO
USE OpsDesk;
GO

/* ------------------------------- 信息系统台账 ------------------------------ */
IF OBJECT_ID('dbo.InfoSystem', 'U') IS NULL
CREATE TABLE dbo.InfoSystem
(
    SystemId        INT IDENTITY(1,1)  NOT NULL CONSTRAINT PK_InfoSystem PRIMARY KEY,
    SystemCode      VARCHAR(20)        NOT NULL CONSTRAINT UQ_InfoSystem_Code UNIQUE,
    SystemName      NVARCHAR(80)       NOT NULL,
    Category        VARCHAR(10)        NOT NULL,   -- OA/CRM/ERP/MES/QMS/WMS
    Vendor          NVARCHAR(120)      NULL,
    Version         VARCHAR(30)        NULL,
    DbName          VARCHAR(60)        NULL,
    HostIp          VARCHAR(40)        NULL,
    HostPort        INT                NULL,
    HealthPath      VARCHAR(200)       NULL,
    OwnerName       NVARCHAR(30)       NULL,
    HealthStatus    VARCHAR(20)        NOT NULL CONSTRAINT DF_InfoSystem_Status DEFAULT ('online'),
    LastCheckAt     DATETIME2(0)       NULL,
    Uptime30d       DECIMAL(5,2)       NULL,
    Remark          NVARCHAR(400)      NULL,
    CreatedAt       DATETIME2(0)       NOT NULL CONSTRAINT DF_InfoSystem_Created DEFAULT (SYSDATETIME()),
    UpdatedAt       DATETIME2(0)       NOT NULL CONSTRAINT DF_InfoSystem_Updated DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_InfoSystem_Category CHECK (Category IN ('OA','CRM','ERP','MES','QMS','WMS')),
    CONSTRAINT CK_InfoSystem_Status   CHECK (HealthStatus IN ('online','degraded','offline')),
    CONSTRAINT CK_InfoSystem_Uptime   CHECK (Uptime30d IS NULL OR (Uptime30d >= 0 AND Uptime30d <= 100))
);
GO

/* ---------------------------------- 设备台账 -------------------------------- */
IF OBJECT_ID('dbo.Device', 'U') IS NULL
CREATE TABLE dbo.Device
(
    DeviceId        INT IDENTITY(1,1)  NOT NULL CONSTRAINT PK_Device PRIMARY KEY,
    DeviceCode      VARCHAR(20)        NOT NULL CONSTRAINT UQ_Device_Code UNIQUE,
    DeviceName      NVARCHAR(80)       NOT NULL,
    DeviceType      VARCHAR(20)        NOT NULL,   -- server/pc/printer/network/other
    Brand           NVARCHAR(40)       NULL,
    Model           NVARCHAR(60)       NULL,
    SerialNo        VARCHAR(60)        NULL,
    IpAddress       VARCHAR(40)        NULL,
    Location        NVARCHAR(80)       NULL,
    OwnerName       NVARCHAR(30)       NULL,
    PurchaseAt      DATE               NULL,
    WarrantyUntil   DATE               NULL,
    DeviceStatus    VARCHAR(20)        NOT NULL CONSTRAINT DF_Device_Status DEFAULT ('running'),
    Remark          NVARCHAR(400)      NULL,
    CONSTRAINT CK_Device_Type   CHECK (DeviceType IN ('server','pc','printer','network','other')),
    CONSTRAINT CK_Device_Status CHECK (DeviceStatus IN ('running','repair','spare','retired'))
);
GO

/* ------------------------------------ 工单 ---------------------------------- */
IF OBJECT_ID('dbo.Ticket', 'U') IS NULL
CREATE TABLE dbo.Ticket
(
    TicketId        BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Ticket PRIMARY KEY,
    TicketCode      VARCHAR(30)         NOT NULL CONSTRAINT UQ_Ticket_Code UNIQUE,
    TicketKind      VARCHAR(20)         NOT NULL,   -- requirement/incident/change
    Title           NVARCHAR(200)       NOT NULL,
    Description     NVARCHAR(MAX)       NULL,
    TicketStatus    VARCHAR(20)         NOT NULL CONSTRAINT DF_Ticket_Status DEFAULT ('submitted'),
    Priority        VARCHAR(4)          NOT NULL CONSTRAINT DF_Ticket_Priority DEFAULT ('P3'),
    SystemId        INT                 NULL CONSTRAINT FK_Ticket_System REFERENCES dbo.InfoSystem(SystemId),
    DeviceId        INT                 NULL CONSTRAINT FK_Ticket_Device REFERENCES dbo.Device(DeviceId),
    RequesterName   NVARCHAR(30)        NOT NULL,
    AssigneeName    NVARCHAR(30)        NULL,
    CreatedAt       DATETIME2(0)        NOT NULL CONSTRAINT DF_Ticket_Created DEFAULT (SYSDATETIME()),
    DueAt           DATETIME2(0)        NOT NULL,   -- 由 fn_SlaDueAt 推算，见 04_functions.sql
    UpdatedAt       DATETIME2(0)        NOT NULL CONSTRAINT DF_Ticket_Updated DEFAULT (SYSDATETIME()),
    ClosedAt        DATETIME2(0)        NULL,
    EffortHours     DECIMAL(6,2)        NULL,
    CONSTRAINT CK_Ticket_Kind     CHECK (TicketKind IN ('requirement','incident','change')),
    CONSTRAINT CK_Ticket_Status   CHECK (TicketStatus IN ('submitted','assigned','developing','verifying','closed','rejected')),
    CONSTRAINT CK_Ticket_Priority CHECK (Priority IN ('P1','P2','P3','P4')),
    CONSTRAINT CK_Ticket_Effort   CHECK (EffortHours IS NULL OR EffortHours >= 0)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Ticket_Status_Due')
    CREATE INDEX IX_Ticket_Status_Due ON dbo.Ticket(TicketStatus, DueAt) INCLUDE (Priority, AssigneeName);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Ticket_CreatedAt')
    CREATE INDEX IX_Ticket_CreatedAt ON dbo.Ticket(CreatedAt DESC);
GO

/* --------------------------------- 工单时间线 ------------------------------- */
IF OBJECT_ID('dbo.TicketTimeline', 'U') IS NULL
CREATE TABLE dbo.TicketTimeline
(
    TimelineId      BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TicketTimeline PRIMARY KEY,
    TicketId        BIGINT               NOT NULL CONSTRAINT FK_Timeline_Ticket REFERENCES dbo.Ticket(TicketId),
    ActorName       NVARCHAR(30)         NOT NULL,
    ActionName      NVARCHAR(60)         NOT NULL,
    Note            NVARCHAR(400)        NULL,
    CreatedAt       DATETIME2(0)         NOT NULL CONSTRAINT DF_Timeline_Created DEFAULT (SYSDATETIME())
);
GO

/* --------------------------------- 备件与流水 ------------------------------- */
IF OBJECT_ID('dbo.SparePart', 'U') IS NULL
CREATE TABLE dbo.SparePart
(
    PartId          INT IDENTITY(1,1)    NOT NULL CONSTRAINT PK_SparePart PRIMARY KEY,
    PartCode        VARCHAR(30)          NOT NULL CONSTRAINT UQ_SparePart_Code UNIQUE,
    PartName        NVARCHAR(80)         NOT NULL,
    Spec            NVARCHAR(120)        NULL,
    Unit            NVARCHAR(10)         NOT NULL CONSTRAINT DF_SparePart_Unit DEFAULT (N'个'),
    StockQty        DECIMAL(10,2)        NOT NULL CONSTRAINT DF_SparePart_Stock DEFAULT (0),
    SafetyStock     DECIMAL(10,2)        NOT NULL CONSTRAINT DF_SparePart_Safety DEFAULT (0),
    Location        NVARCHAR(40)         NULL,
    -- 行版本列：出库并发扣减时用乐观锁，避免超卖
    RowVer          ROWVERSION,
    CONSTRAINT CK_SparePart_Stock CHECK (StockQty >= 0),   -- 数据库层也不允许负库存
    CONSTRAINT CK_SparePart_Safety CHECK (SafetyStock >= 0)
);
GO

IF OBJECT_ID('dbo.StockMove', 'U') IS NULL
CREATE TABLE dbo.StockMove
(
    MoveId          BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_StockMove PRIMARY KEY,
    PartId          INT                  NOT NULL CONSTRAINT FK_Move_Part REFERENCES dbo.SparePart(PartId),
    MoveType        CHAR(3)              NOT NULL,   -- IN / OUT
    Qty             DECIMAL(10,2)        NOT NULL,
    OperatorName    NVARCHAR(30)         NOT NULL,
    TicketCode      VARCHAR(30)          NULL,
    Note            NVARCHAR(400)        NULL,
    CreatedAt       DATETIME2(0)         NOT NULL CONSTRAINT DF_Move_Created DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_Move_Type CHECK (MoveType IN ('IN','OUT')),
    CONSTRAINT CK_Move_Qty  CHECK (Qty > 0)
);
GO

/* ----------------------------------- 培训 ----------------------------------- */
IF OBJECT_ID('dbo.Course', 'U') IS NULL
CREATE TABLE dbo.Course
(
    CourseId        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Course PRIMARY KEY,
    CourseCode      VARCHAR(30)       NOT NULL CONSTRAINT UQ_Course_Code UNIQUE,
    Title           NVARCHAR(120)     NOT NULL,
    Summary         NVARCHAR(400)     NULL,
    DurationMin     INT               NULL,
    PassScore       INT               NOT NULL CONSTRAINT DF_Course_Pass DEFAULT (80),
    CONSTRAINT CK_Course_Pass CHECK (PassScore BETWEEN 0 AND 100)
);
GO

IF OBJECT_ID('dbo.ExamQuestion', 'U') IS NULL
CREATE TABLE dbo.ExamQuestion
(
    QuestionId      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ExamQuestion PRIMARY KEY,
    CourseId        INT               NOT NULL CONSTRAINT FK_Question_Course REFERENCES dbo.Course(CourseId),
    Stem            NVARCHAR(500)     NOT NULL,
    Options         NVARCHAR(MAX)     NOT NULL,   -- JSON 数组：["A选项","B选项",...]
    AnswerIndex     TINYINT           NOT NULL,   -- 正确答案下标，绝不返回给前端
    Score           INT               NOT NULL CONSTRAINT DF_Question_Score DEFAULT (10)
);
GO

IF OBJECT_ID('dbo.ExamRecord', 'U') IS NULL
CREATE TABLE dbo.ExamRecord
(
    RecordId        BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ExamRecord PRIMARY KEY,
    CourseId        INT                  NOT NULL CONSTRAINT FK_Record_Course REFERENCES dbo.Course(CourseId),
    EmployeeName    NVARCHAR(30)         NOT NULL,
    Score           INT                  NOT NULL,
    TotalScore      INT                  NOT NULL,
    Passed          BIT                  NOT NULL,
    WrongCount      INT                  NOT NULL CONSTRAINT DF_Record_Wrong DEFAULT (0),
    CreatedAt       DATETIME2(0)         NOT NULL CONSTRAINT DF_Record_Created DEFAULT (SYSDATETIME())
);
GO

/* --------------------------------- 审计日志 --------------------------------- */
IF OBJECT_ID('dbo.AuditLog', 'U') IS NULL
CREATE TABLE dbo.AuditLog
(
    LogId           BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AuditLog PRIMARY KEY,
    ActorName       NVARCHAR(30)         NOT NULL,   -- 操作人（生产环境用 SUSER_SNAME() 兜底）
    ActionName      NVARCHAR(60)         NOT NULL,
    TargetObject    NVARCHAR(80)         NOT NULL,
    Detail          NVARCHAR(500)        NULL,
    CreatedAt       DATETIME2(0)         NOT NULL CONSTRAINT DF_Audit_Created DEFAULT (SYSDATETIME())
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AuditLog_CreatedAt')
    CREATE INDEX IX_AuditLog_CreatedAt ON dbo.AuditLog(CreatedAt DESC) INCLUDE (ActorName, ActionName);
GO

PRINT N'OpsDesk 表结构创建完成';
GO
