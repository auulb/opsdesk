using OpsDesk.Api.Models;

namespace OpsDesk.Api.Services;

/// <summary>
/// 工单业务服务：状态机 + SLA 矩阵 + 指标聚合。
/// 这里的规则与前端 lib/sla.ts、SQL 脚本 02_procedures.sql / 04_functions.sql 完全一致，
/// 面试时可以直接对比三份实现，说明"规则只有一套口径"。
/// </summary>
public class TicketService
{
    /// <summary>SLA 时限矩阵（小时）</summary>
    public static readonly Dictionary<string, int> SlaHours = new()
    {
        [TicketPriority.P1] = 4,
        [TicketPriority.P2] = 8,
        [TicketPriority.P3] = 24,
        [TicketPriority.P4] = 72,
    };

    /// <summary>状态机：key 为当前状态，value 为允许流转到的状态</summary>
    public static readonly Dictionary<string, string[]> Flow = new()
    {
        [TicketStatus.Submitted] = new[] { TicketStatus.Assigned, TicketStatus.Rejected },
        [TicketStatus.Assigned] = new[] { TicketStatus.Developing, TicketStatus.Rejected },
        [TicketStatus.Developing] = new[] { TicketStatus.Verifying, TicketStatus.Assigned },
        [TicketStatus.Verifying] = new[] { TicketStatus.Closed, TicketStatus.Developing },
        [TicketStatus.Closed] = Array.Empty<string>(),
        [TicketStatus.Rejected] = Array.Empty<string>(),
    };

    public (bool Allowed, string? Reason) CanTransition(string from, string to)
    {
        if (from == to) return (false, "目标状态与当前状态相同");
        if (!Flow.TryGetValue(from, out var next)) return (false, $"未知的当前状态：{from}");
        if (next.Length == 0) return (false, $"工单已处于终态（{from}），不可再流转");
        if (!next.Contains(to))
            return (false, $"不允许从「{from}」直接流转到「{to}」，允许的下一步：{string.Join(" / ", next)}");
        return (true, null);
    }

    public DateTime CalcDueAt(DateTime createdAt, string priority) =>
        createdAt.AddHours(SlaHours.TryGetValue(priority, out var h) ? h : 24);

    /// <summary>SLA 健康度：met / missed / breached / warning / on_time</summary>
    public string SlaState(Ticket t, DateTime now)
    {
        if (t.Status == TicketStatus.Rejected) return "met";
        if (t.Status == TicketStatus.Closed)
            return (t.ClosedAt ?? now) <= t.DueAt ? "met" : "missed";
        if (now > t.DueAt) return "breached";

        var total = Math.Max(1, (t.DueAt - t.CreatedAt).TotalMilliseconds);
        var left = (t.DueAt - now).TotalMilliseconds;
        return left / total < 0.25 ? "warning" : "on_time";
    }

    public MetricsResponse ComputeMetrics(IReadOnlyList<Ticket> tickets, DateTime now)
    {
        var byKind = new Dictionary<string, int> { ["requirement"] = 0, ["incident"] = 0, ["change"] = 0 };
        var byPriority = new Dictionary<string, int> { ["P1"] = 0, ["P2"] = 0, ["P3"] = 0, ["P4"] = 0 };

        int open = 0, closed = 0, breached = 0, met = 0, missed = 0;
        double sumHours = 0;

        foreach (var t in tickets)
        {
            if (byKind.ContainsKey(t.Kind)) byKind[t.Kind]++;
            if (byPriority.ContainsKey(t.Priority)) byPriority[t.Priority]++;

            if (t.Status == TicketStatus.Closed)
            {
                closed++;
                var state = SlaState(t, now);
                if (state == "missed") missed++; else met++;
                if (t.ClosedAt.HasValue)
                    sumHours += Math.Max(0, (t.ClosedAt.Value - t.CreatedAt).TotalHours);
            }
            else if (t.Status != TicketStatus.Rejected)
            {
                open++;
                if (SlaState(t, now) == "breached") breached++;
            }
        }

        var judged = met + missed;
        var slaRate = judged == 0 ? 100 : Math.Round(met * 100.0 / judged, 1);
        var mttr = closed == 0 ? 0 : Math.Round(sumHours / closed, 1);

        return new MetricsResponse(tickets.Count, open, closed, breached, slaRate, mttr, byKind, byPriority);
    }
}
