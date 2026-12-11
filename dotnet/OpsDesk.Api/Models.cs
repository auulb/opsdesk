namespace OpsDesk.Api.Models;

/// <summary>工单状态机状态</summary>
public static class TicketStatus
{
    public const string Submitted = "submitted";
    public const string Assigned = "assigned";
    public const string Developing = "developing";
    public const string Verifying = "verifying";
    public const string Closed = "closed";
    public const string Rejected = "rejected";
}

public static class TicketPriority
{
    public const string P1 = "P1";
    public const string P2 = "P2";
    public const string P3 = "P3";
    public const string P4 = "P4";
}

public class Ticket
{
    public long Id { get; set; }
    public string Code { get; set; } = "";
    public string Kind { get; set; } = "requirement";
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public string Status { get; set; } = TicketStatus.Submitted;
    public string Priority { get; set; } = "P3";
    public int? SystemId { get; set; }
    public int? DeviceId { get; set; }
    public string Requester { get; set; } = "";
    public string Assignee { get; set; } = "待指派";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime DueAt { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ClosedAt { get; set; }
    public double? EffortHours { get; set; }

    public List<TicketTimeline> Timeline { get; set; } = new();
}

public class TicketTimeline
{
    public long Id { get; set; }
    public long TicketId { get; set; }
    public string Actor { get; set; } = "";
    public string Action { get; set; } = "";
    public string? Note { get; set; }
    public DateTime At { get; set; } = DateTime.UtcNow;
    public Ticket? Ticket { get; set; }
}

public class InfoSystem
{
    public int Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string Category { get; set; } = "OA";
    public string? Vendor { get; set; }
    public string? Version { get; set; }
    public string? DbName { get; set; }
    public string? Host { get; set; }
    public int? Port { get; set; }
    public string? Owner { get; set; }
    public string Status { get; set; } = "online";
    public double Uptime30d { get; set; } = 99.9;
    public DateTime? LastCheckAt { get; set; }
}

public class SparePart
{
    public int Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Spec { get; set; }
    public string Unit { get; set; } = "个";
    public double Stock { get; set; }
    public double SafetyStock { get; set; }
    public string? Location { get; set; }
}

public class StockMove
{
    public long Id { get; set; }
    public int PartId { get; set; }
    public string MoveType { get; set; } = "OUT";  // IN / OUT
    public double Qty { get; set; }
    public string Operator { get; set; } = "";
    public string? TicketCode { get; set; }
    public string? Note { get; set; }
    public DateTime At { get; set; } = DateTime.UtcNow;
}

public class AuditLog
{
    public long Id { get; set; }
    public string Actor { get; set; } = "";
    public string Action { get; set; } = "";
    public string Target { get; set; } = "";
    public string? Detail { get; set; }
    public DateTime At { get; set; } = DateTime.UtcNow;
}

/* ----------------------------- API 契约 ----------------------------- */

public record CreateTicketRequest(
    string Kind,
    string Title,
    string Priority,
    string Requester,
    string? Description = null,
    int? SystemId = null);

public record TransitionRequest(string To, string Actor, string? Note = null);

public record TransitionResponse(
    bool Ok,
    bool Allowed,
    string? Reason,
    string? From,
    string? To,
    IEnumerable<string> NextStates);

public record ConsumeRequest(double Qty, string Operator, string? TicketCode = null, string? Note = null);

public record MetricsResponse(
    int Total,
    int Open,
    int Closed,
    int Breached,
    double SlaRate,
    double MttrHours,
    Dictionary<string, int> ByKind,
    Dictionary<string, int> ByPriority);
