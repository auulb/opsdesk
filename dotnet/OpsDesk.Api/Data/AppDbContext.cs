using Microsoft.EntityFrameworkCore;
using OpsDesk.Api.Models;

namespace OpsDesk.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<Ticket> Tickets => Set<Ticket>();
    public DbSet<TicketTimeline> Timelines => Set<TicketTimeline>();
    public DbSet<InfoSystem> Systems => Set<InfoSystem>();
    public DbSet<SparePart> Parts => Set<SparePart>();
    public DbSet<StockMove> Moves => Set<StockMove>();
    public DbSet<AuditLog> Logs => Set<AuditLog>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Ticket>(e =>
        {
            e.ToTable("Ticket");
            e.HasIndex(x => x.Code).IsUnique();
            e.HasIndex(x => new { x.Status, x.DueAt });
            e.Property(x => x.Kind).HasMaxLength(20).IsRequired();
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.Property(x => x.Priority).HasMaxLength(4).IsRequired();
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.HasMany(x => x.Timeline)
             .WithOne(x => x.Ticket!)
             .HasForeignKey(x => x.TicketId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<TicketTimeline>(e =>
        {
            e.ToTable("TicketTimeline");
            e.Property(x => x.Actor).HasMaxLength(30);
            e.Property(x => x.Action).HasMaxLength(60);
        });

        b.Entity<InfoSystem>(e =>
        {
            e.ToTable("InfoSystem");
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Code).HasMaxLength(20);
        });

        b.Entity<SparePart>(e =>
        {
            e.ToTable("SparePart");
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Code).HasMaxLength(30);
            // 数据库层的负库存兜底校验
            e.ToTable(t => t.HasCheckConstraint("CK_SparePart_Stock", "Stock >= 0"));
        });

        b.Entity<StockMove>(e =>
        {
            e.ToTable("StockMove");
            e.Property(x => x.MoveType).HasMaxLength(3);
        });

        b.Entity<AuditLog>(e =>
        {
            e.ToTable("AuditLog");
            e.HasIndex(x => x.At);
        });
    }
}
