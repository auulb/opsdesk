using Microsoft.EntityFrameworkCore;
using OpsDesk.Api.Data;
using OpsDesk.Api.Models;
using OpsDesk.Api.Services;

/*
 * OpsDesk.Api —— 与前端 Next.js 版完全同构的 ASP.NET Core 8 后端（B/S 接口层）。
 *
 * 为什么项目里要放这个：
 *   招聘要求「熟悉 C#、ASP.NET 开发，至少 2 年 B/S 开发经验」「精通 SQL Server」。
 *   TS 版负责"能跑、能演示"，这个 .NET 版负责"能对上岗位技术栈"。
 *   两者共用同一套业务规则（状态机 / SLA 矩阵 / 指标聚合），可以互相印证。
 *
 * 运行：
 *   dotnet run                        # 默认 SQLite（Data Source=opsdesk.db），零依赖
 *   dotnet run -- --use-sqlserver     # 切到 SQL Server（需改 appsettings 连接串）
 *
 * 接口：
 *   GET  /api/health
 *   GET  /api/tickets?status=
 *   POST /api/tickets
 *   POST /api/tickets/{id}/transition
 *   POST /api/parts/{code}/consume
 *   GET  /api/metrics
 *   GET  /api/systems
 */

var builder = WebApplication.CreateBuilder(args);

var useSqlServer = args.Contains("--use-sqlserver");
var sqliteConn = builder.Configuration.GetConnectionString("Sqlite") ?? "Data Source=opsdesk.db";
var sqlServerConn = builder.Configuration.GetConnectionString("SqlServer")
                     ?? "Server=localhost;Database=OpsDesk;User Id=sa;Password=Your_password123;TrustServerCertificate=True";

builder.Services.AddDbContext<AppDbContext>(opt =>
{
    if (useSqlServer) opt.UseSqlServer(sqlServerConn);
    else opt.UseSqlite(sqliteConn);
});
builder.Services.AddScoped<TicketService>();
builder.Services.AddProblemDetails();

var app = builder.Build();

/* 启动时建库 + 初始化演示数据（生产环境应改用 EF Core Migrations） */
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.EnsureCreated();
    SeedData.Ensure(db);
}

/* ------------------------------- 健康检查 ------------------------------- */
app.MapGet("/api/health", () => Results.Ok(new
{
    ok = true,
    service = "opsdesk-dotnet",
    version = "1.0.0",
    runtime = $".NET {Environment.Version}",
    db = useSqlServer ? "sqlserver" : "sqlite",
    time = DateTime.UtcNow
}));

/* -------------------------------- 系统台账 ------------------------------ */
app.MapGet("/api/systems", async (AppDbContext db) =>
    Results.Ok(await db.Systems.OrderBy(s => s.Code).ToListAsync()));

/* --------------------------------- 工单 --------------------------------- */
app.MapGet("/api/tickets", async (string? status, AppDbContext db) =>
{
    var q = db.Tickets.Include(t => t.Timeline).AsQueryable();
    if (!string.IsNullOrWhiteSpace(status)) q = q.Where(t => t.Status == status);
    var list = await q.OrderByDescending(t => t.UpdatedAt).Take(200).ToListAsync();
    return Results.Ok(list);
});

app.MapPost("/api/tickets", async (CreateTicketRequest req, AppDbContext db, TicketService svc) =>
{
    if (string.IsNullOrWhiteSpace(req.Title))
        return Results.BadRequest(new { ok = false, error = "工单标题不能为空" });
    if (!TicketService.SlaHours.ContainsKey(req.Priority))
        return Results.BadRequest(new { ok = false, error = "优先级必须是 P1-P4" });

    var now = DateTime.UtcNow;
    var prefix = req.Kind switch
    {
        "requirement" => "REQ",
        "incident" => "INC",
        _ => "CHG"
    };
    var today = $"{now:yyyyMMdd}";
    var seq = await db.Tickets.CountAsync(t => t.Code.StartsWith($"{prefix}-{today}")) + 1;

    var ticket = new Ticket
    {
        Code = $"{prefix}-{today}-{seq:000}",
        Kind = req.Kind,
        Title = req.Title.Trim(),
        Description = req.Description,
        Priority = req.Priority,
        Requester = req.Requester,
        SystemId = req.SystemId,
        CreatedAt = now,
        UpdatedAt = now,
        DueAt = svc.CalcDueAt(now, req.Priority)
    };
    ticket.Timeline.Add(new TicketTimeline
    {
        Actor = req.Requester,
        Action = "提交工单",
        Note = $"优先级 {req.Priority}",
        At = now
    });

    db.Tickets.Add(ticket);
    db.Logs.Add(new AuditLog
    {
        Actor = req.Requester,
        Action = "提交工单",
        Target = ticket.Code,
        Detail = $"{req.Kind} / {req.Priority} / {ticket.Title}"
    });

    await db.SaveChangesAsync();
    return Results.Ok(new { ok = true, ticket.Code, ticket.DueAt });
});

app.MapPost("/api/tickets/{id:long}/transition", async (long id, TransitionRequest req, AppDbContext db, TicketService svc) =>
{
    var ticket = await db.Tickets.Include(t => t.Timeline).FirstOrDefaultAsync(t => t.Id == id);
    if (ticket is null) return Results.NotFound(new { ok = false, error = "工单不存在" });

    var (allowed, reason) = svc.CanTransition(ticket.Status, req.To);
    if (!allowed)
    {
        return Results.UnprocessableEntity(new TransitionResponse(
            true, false, reason, ticket.Status, req.To,
            TicketService.Flow[ticket.Status]));
    }

    var now = DateTime.UtcNow;
    var from = ticket.Status;
    ticket.Status = req.To;
    ticket.UpdatedAt = now;
    if (req.To == TicketStatus.Closed) ticket.ClosedAt = now;

    ticket.Timeline.Add(new TicketTimeline
    {
        Actor = req.Actor,
        Action = $"状态流转 → {req.To}",
        Note = req.Note,
        At = now
    });
    db.Logs.Add(new AuditLog
    {
        Actor = req.Actor,
        Action = "工单流转",
        Target = ticket.Code,
        Detail = $"{from} → {req.To}"
    });

    await db.SaveChangesAsync();
    return Results.Ok(new TransitionResponse(true, true, null, from, req.To, TicketService.Flow[req.To]));
});

/* ------------------------------ 备件出库扣减 ---------------------------- */
app.MapPost("/api/parts/{code}/consume", async (string code, ConsumeRequest req, AppDbContext db) =>
{
    if (req.Qty <= 0) return Results.BadRequest(new { ok = false, error = "数量必须大于 0" });

    await using var tx = await db.Database.BeginTransactionAsync();

    var part = await db.Parts.FirstOrDefaultAsync(p => p.Code == code);
    if (part is null) return Results.NotFound(new { ok = false, error = "备件不存在" });

    // 关键：库存不足直接拒绝，绝不允许负库存
    if (part.Stock < req.Qty)
        return Results.UnprocessableEntity(new
        {
            ok = false,
            error = $"库存不足：当前仅 {part.Stock} {part.Unit}",
            stock = part.Stock
        });

    part.Stock -= req.Qty;
    db.Moves.Add(new StockMove
    {
        PartId = part.Id,
        MoveType = "OUT",
        Qty = req.Qty,
        Operator = req.Operator,
        TicketCode = req.TicketCode,
        Note = req.Note,
        At = DateTime.UtcNow
    });
    db.Logs.Add(new AuditLog
    {
        Actor = req.Operator,
        Action = "备件出库",
        Target = part.Code,
        Detail = $"×{req.Qty}{part.Unit}" + (req.TicketCode is null ? "" : $"，关联 {req.TicketCode}")
    });

    await db.SaveChangesAsync();
    await tx.CommitAsync();

    return Results.Ok(new
    {
        ok = true,
        remaining = part.Stock,
        warning = part.Stock <= part.SafetyStock ? "库存已低于安全库存线" : null
    });
});

/* -------------------------------- 指标聚合 ------------------------------ */
app.MapGet("/api/metrics", async (AppDbContext db, TicketService svc) =>
{
    var tickets = await db.Tickets.AsNoTracking().ToListAsync();
    return Results.Ok(new { ok = true, computedBy = "dotnet/efcore", metrics = svc.ComputeMetrics(tickets, DateTime.UtcNow) });
});

app.Run();

/* ============================== 演示数据 =============================== */
internal static class SeedData
{
    public static void Ensure(AppDbContext db)
    {
        if (db.Systems.Any()) return;

        db.Systems.AddRange(
            new InfoSystem { Code = "SYS-OA-01", Name = "协同办公平台", Category = "OA", Vendor = "泛微 e-cology 9.0", DbName = "OA_DB", Host = "10.20.1.11", Port = 8080, Owner = "郑海涛", Status = "online", Uptime30d = 99.92, LastCheckAt = DateTime.UtcNow },
            new InfoSystem { Code = "SYS-ERP-01", Name = "ERP 企业资源计划", Category = "ERP", Vendor = "用友 U8 cloud", DbName = "UFDATA_001_2026", Host = "10.20.1.21", Port = 8080, Owner = "郑海涛", Status = "online", Uptime30d = 99.85, LastCheckAt = DateTime.UtcNow },
            new InfoSystem { Code = "SYS-MES-01", Name = "MES 生产执行系统", Category = "MES", Vendor = "自研 ASP.NET WebForm", DbName = "MES_DB", Host = "10.20.1.31", Port = 8000, Owner = "王静", Status = "degraded", Uptime30d = 98.6, LastCheckAt = DateTime.UtcNow }
        );

        db.Parts.AddRange(
            new SparePart { Code = "SP-HP-CF259A", Name = "HP 硒鼓", Spec = "CF259A", Unit = "个", Stock = 3, SafetyStock = 2, Location = "备件柜 A-03" },
            new SparePart { Code = "SP-DS-PRINTHEAD", Name = "针式打印头", Spec = "DS-200", Unit = "个", Stock = 1, SafetyStock = 2, Location = "备件柜 A-05" },
            new SparePart { Code = "SP-RAM-DDR4-16G", Name = "内存条", Spec = "DDR4 2666 16GB ECC", Unit = "条", Stock = 6, SafetyStock = 4, Location = "备件柜 B-01" }
        );

        var now = DateTime.UtcNow;
        db.Tickets.AddRange(
            new Ticket
            {
                Code = $"REQ-{now:yyyyMMdd}-001", Kind = "requirement",
                Title = "MES 报工页面增加不良品分类下拉与校验", Priority = TicketPriority.P2,
                Requester = "王强（生产部）", Assignee = "王静", Status = TicketStatus.Developing,
                CreatedAt = now.AddHours(-26), UpdatedAt = now.AddHours(-9),
                DueAt = now.AddHours(-26).AddHours(8)
            },
            new Ticket
            {
                Code = $"INC-{now:yyyyMMdd}-001", Kind = "incident",
                Title = "OA 流程附件上传 500 错误", Priority = TicketPriority.P2,
                Requester = "周敏（市场部）", Assignee = "李思远", Status = TicketStatus.Closed,
                CreatedAt = now.AddHours(-52), UpdatedAt = now.AddHours(-46), ClosedAt = now.AddHours(-46),
                DueAt = now.AddHours(-52).AddHours(8)
            },
            new Ticket
            {
                Code = $"INC-{now:yyyyMMdd}-002", Kind = "incident",
                Title = "MES 采集网关 GW-03 CPU 持续 95%", Priority = TicketPriority.P1,
                Requester = "刘涛（生产部）", Assignee = "李思远", Status = TicketStatus.Assigned,
                CreatedAt = now.AddHours(-3.5), UpdatedAt = now.AddHours(-3),
                DueAt = now.AddHours(-3.5).AddHours(4)
            }
        );

        db.SaveChanges();
    }
}
