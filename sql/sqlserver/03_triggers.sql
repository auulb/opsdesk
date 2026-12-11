/* ============================================================================
   OpsDesk — SQL Server 触发器
   设计原则：触发器只做「旁路动作」——审计留痕、状态变更留痕、禁止物理删除，
   不承担主业务逻辑（主逻辑在存储过程里），避免出现「触发器里再触发触发器」的混乱。
   ========================================================================== */

USE OpsDesk;
GO

/* ========================= 1. 工单状态变更 → 时间线 ======================== */
CREATE OR ALTER TRIGGER dbo.trg_Ticket_StatusChanged
ON dbo.Ticket
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT UPDATE(TicketStatus) RETURN;

    -- 只对真正发生了状态变化的行写入时间线
    INSERT INTO dbo.TicketTimeline (TicketId, ActorName, ActionName, Note)
    SELECT  i.TicketId,
            ISNULL(CAST(SUSER_SNAME() AS NVARCHAR(30)), N'system'),
            CONCAT(N'状态变更：', d.TicketStatus, N' → ', i.TicketStatus),
            CASE WHEN i.TicketStatus = 'closed'
                 THEN CONCAT(N'解决耗时 ', DATEDIFF(HOUR, i.CreatedAt, ISNULL(i.ClosedAt, SYSDATETIME())), N' 小时')
                 ELSE NULL END
    FROM    inserted i
    JOIN    deleted  d ON d.TicketId = i.TicketId
    WHERE   d.TicketStatus <> i.TicketStatus;
END
GO

/* ======================= 2. 工单禁止物理删除 ============================== */
CREATE OR ALTER TRIGGER dbo.trg_Ticket_NoHardDelete
ON dbo.Ticket
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;

    -- 工单是审计对象，物理删除会破坏追溯链：改为「软删除 = 驳回」
    UPDATE dbo.Ticket
    SET    TicketStatus = 'rejected',
           UpdatedAt    = SYSDATETIME()
    FROM   dbo.Ticket t
    JOIN   deleted    d ON d.TicketId = t.TicketId;

    INSERT INTO dbo.AuditLog (ActorName, ActionName, TargetObject, Detail)
    SELECT  ISNULL(CAST(SUSER_SNAME() AS NVARCHAR(30)), N'system'),
            N'工单禁止物理删除',
            d.TicketCode,
            N'删除请求已被拦截，工单已改为「已驳回」状态'
    FROM    deleted d;

    THROW 50101, N'工单不允许物理删除，已按软删除（驳回）处理', 16;
END
GO

/* ==================== 3. 系统台账状态变更 → 审计 ========================== */
CREATE OR ALTER TRIGGER dbo.trg_InfoSystem_StatusAudit
ON dbo.InfoSystem
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT UPDATE(HealthStatus) RETURN;

    INSERT INTO dbo.AuditLog (ActorName, ActionName, TargetObject, Detail)
    SELECT  ISNULL(CAST(SUSER_SNAME() AS NVARCHAR(30)), N'system'),
            N'系统状态变更',
            i.SystemCode,
            CONCAT(N'状态：', d.HealthStatus, N' → ', i.HealthStatus)
    FROM    inserted i
    JOIN    deleted  d ON d.SystemId = i.SystemId
    WHERE   d.HealthStatus <> i.HealthStatus;
END
GO

/* ====================== 4. 设备状态变更 → 审计 ============================ */
CREATE OR ALTER TRIGGER dbo.trg_Device_StatusAudit
ON dbo.Device
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT UPDATE(DeviceStatus) RETURN;

    INSERT INTO dbo.AuditLog (ActorName, ActionName, TargetObject, Detail)
    SELECT  ISNULL(CAST(SUSER_SNAME() AS NVARCHAR(30)), N'system'),
            N'设备状态变更',
            i.DeviceCode,
            CONCAT(N'状态：', d.DeviceStatus, N' → ', i.DeviceStatus)
    FROM    inserted i
    JOIN    deleted  d ON d.DeviceId = i.DeviceId
    WHERE   d.DeviceStatus <> i.DeviceStatus;
END
GO

/* ============ 5. 备件库存被直接改表时兜底校验（防止绕过存储过程） ========== */
CREATE OR ALTER TRIGGER dbo.trg_SparePart_NoNegativeStock
ON dbo.SparePart
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT UPDATE(StockQty) RETURN;

    -- 任何途径把库存改到负数都回滚整个事务
    IF EXISTS (SELECT 1 FROM inserted WHERE StockQty < 0)
    BEGIN
        INSERT INTO dbo.AuditLog (ActorName, ActionName, TargetObject, Detail)
        SELECT ISNULL(CAST(SUSER_SNAME() AS NVARCHAR(30)), N'system'),
               N'负库存写入被拦截',
               p.PartCode,
               CONCAT(N'尝试写入库存 ', i.StockQty)
        FROM   inserted i
        JOIN   dbo.SparePart p ON p.PartId = i.PartId
        WHERE  i.StockQty < 0;

        ROLLBACK TRANSACTION;
        THROW 50102, N'库存不允许为负数，事务已回滚', 16;
    END
END
GO

/* ===================== 6. 测评记录写入 → 审计 + 补考提醒 ================== */
CREATE OR ALTER TRIGGER dbo.trg_ExamRecord_Audit
ON dbo.ExamRecord
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    INSERT INTO dbo.AuditLog (ActorName, ActionName, TargetObject, Detail)
    SELECT  i.EmployeeName,
            N'培训测评',
            ISNULL(c.Title, CONCAT(N'Course#', i.CourseId)),
            CONCAT(N'得分 ', i.Score, N'/', i.TotalScore, N'，', 
                   CASE WHEN i.Passed = 1 THEN N'通过' ELSE N'未通过（待补考）' END)
    FROM    inserted i
    LEFT JOIN dbo.Course c ON c.CourseId = i.CourseId;
END
GO

PRINT N'触发器创建完成：状态留痕 / 禁止物理删除 / 负库存兜底 / 测评审计';
GO
