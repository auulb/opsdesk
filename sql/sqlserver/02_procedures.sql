/* ============================================================================
   OpsDesk — SQL Server 存储过程
   1) usp_TicketTransition  : 工单状态机流转（含非法流转校验与时间线写入）
   2) usp_ConsumePart       : 备件出库扣减（事务 + 行锁 + 负库存拦截）
   3) usp_ReceivePart       : 备件入库
   4) usp_DashboardMetrics  : 驾驶舱指标（SLA 达成率 / MTTR / 超期数）
   5) usp_CreateTicket      : 建单并自动推算 SLA 截止时间
   ========================================================================== */

USE OpsDesk;
GO

/* ---------------------------------------------------------------------------
   状态机映射表：把「谁能流转到谁」变成数据而非硬编码，
   运维同事可以直接改表调整流程，不用改代码重新发版。
   -------------------------------------------------------------------------- */
IF OBJECT_ID('dbo.TicketStatusFlow', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.TicketStatusFlow
    (
        FromStatus VARCHAR(20) NOT NULL,
        ToStatus   VARCHAR(20) NOT NULL,
        CONSTRAINT PK_TicketStatusFlow PRIMARY KEY (FromStatus, ToStatus)
    );
END
GO

MERGE dbo.TicketStatusFlow AS t
USING (VALUES
    ('submitted','assigned'), ('submitted','rejected'),
    ('assigned','developing'), ('assigned','rejected'),
    ('developing','verifying'), ('developing','assigned'),
    ('verifying','closed'), ('verifying','developing')
) AS s(FromStatus, ToStatus)
ON t.FromStatus = s.FromStatus AND t.ToStatus = s.ToStatus
WHEN NOT MATCHED THEN INSERT (FromStatus, ToStatus) VALUES (s.FromStatus, s.ToStatus);
GO

/* ============================ 1. 工单状态流转 ============================ */
CREATE OR ALTER PROCEDURE dbo.usp_TicketTransition
    @TicketId   BIGINT,
    @ToStatus   VARCHAR(20),
    @ActorName  NVARCHAR(30),
    @Note       NVARCHAR(400) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @FromStatus VARCHAR(20), @TicketCode VARCHAR(30), @Priority VARCHAR(4);

    BEGIN TRY
        BEGIN TRAN;

        SELECT  @FromStatus = TicketStatus,
                @TicketCode = TicketCode,
                @Priority   = Priority
        FROM    dbo.Ticket WITH (UPDLOCK, HOLDLOCK)
        WHERE   TicketId = @TicketId;

        IF @FromStatus IS NULL
            THROW 50001, N'工单不存在', 1;

        IF @FromStatus = @ToStatus
            THROW 50002, N'目标状态与当前状态相同', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.TicketStatusFlow WHERE FromStatus = @FromStatus AND ToStatus = @ToStatus)
            THROW 50003, N'不允许的状态流转（请检查 TicketStatusFlow 配置）', 1;

        UPDATE dbo.Ticket
        SET    TicketStatus = @ToStatus,
               UpdatedAt    = SYSDATETIME(),
               ClosedAt     = CASE WHEN @ToStatus = 'closed' THEN SYSDATETIME() ELSE ClosedAt END
        WHERE  TicketId = @TicketId;

        INSERT INTO dbo.TicketTimeline (TicketId, ActorName, ActionName, Note)
        VALUES (@TicketId, @ActorName, CONCAT(N'状态流转 → ', @ToStatus), @Note);

        INSERT INTO dbo.AuditLog (ActorName, ActionName, TargetObject, Detail)
        VALUES (@ActorName, N'工单流转', @TicketCode,
                CONCAT(@FromStatus, N' → ', @ToStatus, ISNULL(N'（' + @Note + N'）', N'')));

        COMMIT;
        SELECT 1 AS Ok, @FromStatus AS FromStatus, @ToStatus AS ToStatus;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        SELECT 0 AS Ok, ERROR_MESSAGE() AS ErrorMessage,
               ERROR_NUMBER() AS ErrorNumber;
    END CATCH
END
GO

/* ============================ 2. 备件出库扣减 ============================ */
CREATE OR ALTER PROCEDURE dbo.usp_ConsumePart
    @PartCode   VARCHAR(30),
    @Qty        DECIMAL(10,2),
    @Operator   NVARCHAR(30),
    @TicketCode VARCHAR(30) = NULL,
    @Note       NVARCHAR(400) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @PartId INT, @Stock DECIMAL(10,2), @Safety DECIMAL(10,2), @Unit NVARCHAR(10);

    IF @Qty <= 0
    BEGIN
        SELECT 0 AS Ok, N'数量必须大于 0' AS ErrorMessage;
        RETURN;
    END

    BEGIN TRY
        BEGIN TRAN;

        -- UPDLOCK + HOLDLOCK：出库期间锁住该行，避免并发超卖
        SELECT  @PartId = PartId, @Stock = StockQty, @Safety = SafetyStock, @Unit = Unit
        FROM    dbo.SparePart WITH (UPDLOCK, HOLDLOCK)
        WHERE   PartCode = @PartCode;

        IF @PartId IS NULL
            THROW 50011, N'备件不存在', 1;

        IF @Stock < @Qty
            THROW 50012, N'库存不足，出库被拒绝（不允许负库存）', 1;

        UPDATE dbo.SparePart
        SET    StockQty = StockQty - @Qty
        WHERE  PartId = @PartId;

        INSERT INTO dbo.StockMove (PartId, MoveType, Qty, OperatorName, TicketCode, Note)
        VALUES (@PartId, 'OUT', @Qty, @Operator, @TicketCode, @Note);

        INSERT INTO dbo.AuditLog (ActorName, ActionName, TargetObject, Detail)
        VALUES (@Operator, N'备件出库', @PartCode,
                CONCAT(N'×', @Qty, @Unit, ISNULL(N'，关联 ' + @TicketCode, N'')));

        DECLARE @After DECIMAL(10,2) = @Stock - @Qty;

        -- 扣减后触及安全库存线：提示采购（生产环境可在此发企业微信/邮件告警）
        IF @After <= @Safety
        BEGIN
            INSERT INTO dbo.AuditLog (ActorName, ActionName, TargetObject, Detail)
            VALUES (N'system', N'库存预警', @PartCode,
                    CONCAT(N'剩余 ', @After, @Unit, N'，低于安全库存 ', @Safety, @Unit));
        END

        COMMIT;
        SELECT 1 AS Ok, @After AS RemainingStock, CAST(NULL AS NVARCHAR(200)) AS ErrorMessage;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        SELECT 0 AS Ok, CAST(NULL AS DECIMAL(10,2)) AS RemainingStock, ERROR_MESSAGE() AS ErrorMessage;
    END CATCH
END
GO

/* ============================ 3. 备件入库 ============================ */
CREATE OR ALTER PROCEDURE dbo.usp_ReceivePart
    @PartCode VARCHAR(30),
    @Qty      DECIMAL(10,2),
    @Operator NVARCHAR(30),
    @Note     NVARCHAR(400) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Qty <= 0
    BEGIN
        SELECT 0 AS Ok, N'数量必须大于 0' AS ErrorMessage;
        RETURN;
    END

    DECLARE @PartId INT;

    BEGIN TRY
        BEGIN TRAN;

        SELECT @PartId = PartId FROM dbo.SparePart WITH (UPDLOCK, HOLDLOCK) WHERE PartCode = @PartCode;
        IF @PartId IS NULL THROW 50021, N'备件不存在', 1;

        UPDATE dbo.SparePart SET StockQty = StockQty + @Qty WHERE PartId = @PartId;

        INSERT INTO dbo.StockMove (PartId, MoveType, Qty, OperatorName, Note)
        VALUES (@PartId, 'IN', @Qty, @Operator, @Note);

        INSERT INTO dbo.AuditLog (ActorName, ActionName, TargetObject, Detail)
        VALUES (@Operator, N'备件入库', @PartCode, CONCAT(N'×', @Qty));

        COMMIT;
        SELECT 1 AS Ok;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        SELECT 0 AS Ok, ERROR_MESSAGE() AS ErrorMessage;
    END CATCH
END
GO

/* ========================== 4. 驾驶舱指标聚合 =========================== */
CREATE OR ALTER PROCEDURE dbo.usp_DashboardMetrics
    @FromDate DATETIME2(0) = NULL,
    @ToDate   DATETIME2(0) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SET @FromDate = ISNULL(@FromDate, DATEADD(DAY, -90, SYSDATETIME()));
    SET @ToDate   = ISNULL(@ToDate,   SYSDATETIME());

    ;WITH Scope AS (
        SELECT * FROM dbo.Ticket
        WHERE  CreatedAt >= @FromDate AND CreatedAt < @ToDate
    ),
    Agg AS (
        SELECT
            COUNT(*)                                                                   AS TotalCount,
            SUM(CASE WHEN TicketStatus NOT IN ('closed','rejected') THEN 1 ELSE 0 END) AS OpenCount,
            SUM(CASE WHEN TicketStatus = 'closed' THEN 1 ELSE 0 END)                   AS ClosedCount,
            SUM(CASE WHEN TicketStatus = 'closed' AND ClosedAt <= DueAt THEN 1 ELSE 0 END)      AS MetCount,
            SUM(CASE WHEN TicketStatus = 'closed' AND ClosedAt > DueAt  THEN 1 ELSE 0 END)      AS MissedCount,
            SUM(CASE WHEN TicketStatus NOT IN ('closed','rejected') AND DueAt < SYSDATETIME()
                     THEN 1 ELSE 0 END)                                                AS BreachedCount,
            AVG(CASE WHEN TicketStatus = 'closed'
                     THEN DATEDIFF(MINUTE, CreatedAt, ClosedAt) / 60.0 END)            AS AvgResolveHours,
            SUM(ISNULL(EffortHours, 0))                                                AS EffortHours
        FROM Scope
    )
    SELECT
        TotalCount,
        OpenCount,
        ClosedCount,
        BreachedCount,
        EffortHours,
        -- SLA 达成率（只统计已关闭工单，避免未关闭工单拉低指标）
        CAST(CASE WHEN (MetCount + MissedCount) = 0 THEN 100.0
                  ELSE MetCount * 100.0 / (MetCount + MissedCount) END AS DECIMAL(5,1)) AS SlaRate,
        CAST(ISNULL(AvgResolveHours, 0) AS DECIMAL(6,1))                                   AS MttrHours
    FROM Agg;
END
GO

/* ============================ 5. 新建工单 ============================== */
CREATE OR ALTER PROCEDURE dbo.usp_CreateTicket
    @Kind       VARCHAR(20),
    @Title      NVARCHAR(200),
    @Desc       NVARCHAR(MAX) = NULL,
    @Priority   VARCHAR(4),
    @Requester  NVARCHAR(30),
    @SystemId   INT = NULL,
    @DeviceId   INT = NULL,
    @NewCode    VARCHAR(30) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Prefix VARCHAR(5) =
        CASE @Kind WHEN 'requirement' THEN 'REQ' WHEN 'incident' THEN 'INC' ELSE 'CHG' END;

    BEGIN TRY
        BEGIN TRAN;

        -- 单号：前缀-YYYYMMDD-当日流水（加 UPDLOCK 防并发重号）
        DECLARE @Day VARCHAR(8) = CONVERT(VARCHAR(8), SYSDATETIME(), 112);
        DECLARE @Seq INT;

        SELECT @Seq = ISNULL(MAX(CAST(RIGHT(TicketCode, 3) AS INT)), 0) + 1
        FROM   dbo.Ticket WITH (UPDLOCK, HOLDLOCK)
        WHERE  TicketCode LIKE @Prefix + '-' + @Day + '-%';

        SET @NewCode = CONCAT(@Prefix, '-', @Day, '-', RIGHT('000' + CAST(@Seq AS VARCHAR(3)), 3));

        INSERT INTO dbo.Ticket (TicketCode, TicketKind, Title, Description, Priority,
                                RequesterName, SystemId, DeviceId, DueAt)
        VALUES (@NewCode, @Kind, @Title, @Desc, @Priority,
                @Requester, @SystemId, @DeviceId,
                dbo.fn_SlaDueAt(SYSDATETIME(), @Priority));   -- 复用标量函数

        INSERT INTO dbo.TicketTimeline (TicketId, ActorName, ActionName, Note)
        VALUES (SCOPE_IDENTITY(), @Requester, N'提交工单', CONCAT(N'优先级 ', @Priority));

        COMMIT;
        SELECT 1 AS Ok, @NewCode AS TicketCode;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        SELECT 0 AS Ok, CAST(NULL AS VARCHAR(30)) AS TicketCode, ERROR_MESSAGE() AS ErrorMessage;
    END CATCH
END
GO

PRINT N'存储过程创建完成：usp_TicketTransition / usp_ConsumePart / usp_ReceivePart / usp_DashboardMetrics / usp_CreateTicket';
GO
