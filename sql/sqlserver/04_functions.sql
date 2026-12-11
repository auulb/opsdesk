/* ============================================================================
   OpsDesk — SQL Server 函数
   1) fn_SlaDueAt          标量：按优先级推算 SLA 截止时间（与 lib/sla.ts 的 SLA_HOURS 一致）
   2) fn_SlaState          标量：工单 SLA 健康度（met/missed/breached/warning/on_time）
   3) fn_DeviceWarrantyDays 标量：设备保修剩余天数（负数表示已过保）
   4) fn_OpenTickets       内联表值：按系统查在办工单（替代 N+1 查询）
   ========================================================================== */

USE OpsDesk;
GO

/* ------------------------ 1. SLA 截止时间推算 ---------------------------- */
CREATE OR ALTER FUNCTION dbo.fn_SlaDueAt
(
    @CreatedAt DATETIME2(0),
    @Priority  VARCHAR(4)
)
RETURNS DATETIME2(0)
AS
BEGIN
    -- 与前端 lib/sla.ts 中的 SLA_HOURS 保持严格一致：P1=4h P2=8h P3=24h P4=72h
    DECLARE @Hours INT =
        CASE @Priority
            WHEN 'P1' THEN 4
            WHEN 'P2' THEN 8
            WHEN 'P3' THEN 24
            WHEN 'P4' THEN 72
            ELSE 24
        END;

    RETURN DATEADD(HOUR, @Hours, @CreatedAt);
END
GO

/* --------------------------- 2. SLA 健康度 ------------------------------- */
CREATE OR ALTER FUNCTION dbo.fn_SlaState
(
    @Status    VARCHAR(20),
    @DueAt     DATETIME2(0),
    @ClosedAt  DATETIME2(0)
)
RETURNS VARCHAR(10)
AS
BEGIN
    IF @Status = 'rejected' RETURN 'met';

    IF @Status = 'closed'
        RETURN CASE WHEN ISNULL(@ClosedAt, SYSDATETIME()) <= @DueAt THEN 'met' ELSE 'missed' END;

    IF SYSDATETIME() > @DueAt RETURN 'breached';

    -- 剩余不足 1 小时视为预警（前端 lib/sla.ts 用「剩余 < 总时限 25%」，口径可在此统一调整）
    IF DATEDIFF(MINUTE, SYSDATETIME(), @DueAt) < 60 RETURN 'warning';

    RETURN 'on_time';
END
GO

/* ------------------------- 3. 保修剩余天数 ------------------------------- */
CREATE OR ALTER FUNCTION dbo.fn_DeviceWarrantyDays
(
    @WarrantyUntil DATE
)
RETURNS INT
AS
BEGIN
    IF @WarrantyUntil IS NULL RETURN 0;
    RETURN DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), @WarrantyUntil);
END
GO

/* --------------------- 4. 按系统查在办工单（内联 TVF） ------------------- */
CREATE OR ALTER FUNCTION dbo.fn_OpenTickets
(
    @SystemId INT = NULL,
    @WithinHours INT = 72
)
RETURNS TABLE
AS
RETURN
(
    SELECT  t.TicketId,
            t.TicketCode,
            t.TicketKind,
            t.Title,
            t.Priority,
            t.TicketStatus,
            t.AssigneeName,
            t.DueAt,
            dbo.fn_SlaState(t.TicketStatus, t.DueAt, t.ClosedAt) AS SlaState,
            DATEDIFF(MINUTE, SYSDATETIME(), t.DueAt) / 60.0      AS HoursLeft
    FROM    dbo.Ticket t
    WHERE   t.TicketStatus NOT IN ('closed','rejected')
      AND  (@SystemId IS NULL OR t.SystemId = @SystemId)
      AND  t.DueAt <= DATEADD(HOUR, @WithinHours, SYSDATETIME())
);
GO

PRINT N'函数创建完成：fn_SlaDueAt / fn_SlaState / fn_DeviceWarrantyDays / fn_OpenTickets';
GO

/* ============================================================================
   常用查询示例（面试现场可以直接演示）
   ========================================================================== */

-- 示例 1：在办工单 + SLA 状态 + 剩余小时
-- SELECT * FROM dbo.fn_OpenTickets(NULL, 168) ORDER BY HoursLeft;

-- 示例 2：近 30 天各系统工单量、SLA 达成率、平均解决时长
-- SELECT  s.SystemName,
--         COUNT(*) AS TicketCount,
--         CAST(AVG(CASE WHEN t.TicketStatus = 'closed' AND t.ClosedAt <= t.DueAt THEN 1.0 ELSE 0 END) * 100 AS DECIMAL(5,1)) AS SlaRate,
--         CAST(AVG(CASE WHEN t.ClosedAt IS NOT NULL THEN DATEDIFF(MINUTE, t.CreatedAt, t.ClosedAt) / 60.0 END) AS DECIMAL(6,1)) AS MttrHours
-- FROM    dbo.Ticket t
-- JOIN    dbo.InfoSystem s ON s.SystemId = t.SystemId
-- WHERE   t.CreatedAt >= DATEADD(DAY, -30, SYSDATETIME())
-- GROUP BY s.SystemName
-- ORDER BY TicketCount DESC;

-- 示例 3：60 天内保修到期或已过保的设备（年度更换预算依据）
-- SELECT DeviceCode, DeviceName, WarrantyUntil, dbo.fn_DeviceWarrantyDays(WarrantyUntil) AS DaysLeft
-- FROM   dbo.Device
-- WHERE  DeviceStatus <> 'retired'
--   AND  dbo.fn_DeviceWarrantyDays(WarrantyUntil) <= 60
-- ORDER BY DaysLeft;
