using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Npgsql;
using VibeChat.Administration;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.SharedKernel;

namespace VibeChat.Infrastructure.Ai;

/// <summary>
/// What the worker looks at between runs, across tenants: the ones that are due, the ones that waited for a person and the
/// ones old enough to go. Only ids cross tenants; every change is made inside its own tenant.
/// </summary>
public sealed class BotRunQueue(
    VibeChatDbContext db,
    ITenantContext tenant,
    IClock clock,
    IOptions<BotRuntimeOptions> options,
    BotRunLedger ledger,
    ILogger<BotRunQueue> logger)
{
    private const string JobRole = "botruntime";

    /// <summary>The next runs to advance, oldest first, leaving out the ones this worker already has in hand.</summary>
    public async Task<IReadOnlyList<BotRunRef>> NextAsync(int limit, IReadOnlyCollection<Guid> inHand, CancellationToken ct)
    {
        if (limit <= 0)
        {
            return [];
        }

        var rows = await AcrossTenantsAsync(() => LookAsync(limit, inHand, ct), ct);
        var next = new List<BotRunRef>();
        foreach (var group in rows.Where(x => x.Waiting).GroupBy(x => x.Run.TenantId))
        {
            await InTenantAsync(group.Key, async () => next.AddRange(await WakeAsync(group, ct)), ct);
        }

        next.AddRange(rows.Where(x => !x.Waiting).Select(x => x.Run));
        return next.Take(limit).ToArray();
    }

    /// <summary>
    /// Finished runs carry the question someone asked, so they do not stay forever. They always outlive the 24 hours the daily
    /// budget looks at, and a workspace under legal hold keeps them.
    /// </summary>
    public async Task PurgeAsync(CancellationToken ct)
    {
        var limit = clock.UtcNow.AddDays(-Math.Max(BotRuntimePolicies.MinRetentionDays, options.Value.RetentionDays));
        var tenants = await AcrossTenantsAsync(
            () => db.BotConversationRuns.IgnoreQueryFilters().AsNoTracking()
                .Where(x => x.CompletedAt < limit)
                .Select(x => x.TenantId)
                .Distinct()
                .ToListAsync(ct),
            ct);
        foreach (var tenantId in tenants)
        {
            await InTenantAsync(
                tenantId,
                async () =>
                {
                    var now = clock.UtcNow;

                    // A release that nobody approved yet still holds: what is deleted here does not come back.
                    var held = await db.LegalHolds.AsNoTracking()
                        .Where(x => (x.Status == LegalHoldStatus.Active || x.Status == LegalHoldStatus.ReleaseRequested)
                            && (x.ExpiresAt == null || x.ExpiresAt > now))
                        .Select(x => x.WorkspaceId)
                        .Distinct()
                        .ToListAsync(ct);
                    await db.BotConversationRuns
                        .Where(x => x.CompletedAt < limit && BotRunStates.Finished.Contains(x.Status) && !held.Contains(x.WorkspaceId))
                        .ExecuteDeleteAsync(ct);
                },
                ct);
        }
    }

    /// <summary>
    /// Approvals are decided elsewhere. A run goes back to the queue as soon as its approval is decided or runs out; the pass
    /// that takes it finds out which.
    /// </summary>
    private async Task<IReadOnlyList<BotRunRef>> WakeAsync(IEnumerable<Row> waiting, CancellationToken ct)
    {
        var now = clock.UtcNow;
        var approvals = waiting.Where(x => x.ApprovalId is not null).Select(x => x.ApprovalId!.Value).ToArray();
        var open = await db.BotApprovalRequests.AsNoTracking()
            .Where(x => approvals.Contains(x.Id) && x.Status == BotApprovalStatuses.Pending && x.ExpiresAt > now)
            .Select(x => x.Id)
            .ToListAsync(ct);
        var ready = waiting.Where(x => x.ApprovalId is not { } id || !open.Contains(id)).Select(x => x.Run).ToArray();
        if (ready.Length > 0)
        {
            var ids = ready.Select(x => x.Id).ToArray();
            await db.BotConversationRuns
                .Where(x => ids.Contains(x.Id) && x.Status == BotRunStates.WaitingApproval)
                .ExecuteUpdateAsync(set => set.SetProperty(x => x.Status, BotRunStates.Queued).SetProperty(x => x.UpdatedAt, now), ct);
        }

        return ready;
    }

    private async Task<List<Row>> LookAsync(int limit, IReadOnlyCollection<Guid> inHand, CancellationToken ct)
    {
        // EF writes each of its commands to the log, and this one runs all day on an empty queue.
        await using var command = new NpgsqlCommand(
            """
            (SELECT "TenantId", "Id", TRUE, "PendingApprovalId", "CreatedAt"
             FROM ai.bot_conversation_runs
             WHERE "Status" = @waiting)
            UNION ALL
            (SELECT "TenantId", "Id", FALSE, NULL::uuid, "CreatedAt"
             FROM ai.bot_conversation_runs
             WHERE "Status" = ANY (@due)
               AND ("LeaseUntil" IS NULL OR "LeaseUntil" <= @now)
               AND "Id" <> ALL (@inHand)
             ORDER BY "CreatedAt"
             LIMIT @limit)
            ORDER BY 5
            """,
            (NpgsqlConnection)db.Database.GetDbConnection(),
            (NpgsqlTransaction?)db.Database.CurrentTransaction?.GetDbTransaction());
        command.Parameters.AddWithValue("waiting", BotRunStates.WaitingApproval);
        command.Parameters.AddWithValue("due", new[] { BotRunStates.Queued, BotRunStates.Running });
        command.Parameters.AddWithValue("now", clock.UtcNow);
        command.Parameters.AddWithValue("inHand", inHand.ToArray());
        command.Parameters.AddWithValue("limit", limit);
        var rows = new List<Row>();
        await using var reader = await command.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            rows.Add(new Row(
                new BotRunRef(new TenantId(reader.GetGuid(0)), reader.GetGuid(1)),
                reader.GetBoolean(2),
                reader.IsDBNull(3) ? null : reader.GetGuid(3)));
        }

        return rows;
    }

    private async Task<T> AcrossTenantsAsync<T>(Func<Task<T>> read, CancellationToken ct)
    {
        tenant.SetTenant(TenantId.Empty);
        tenant.SetJobRole(JobRole);
        try
        {
            await RlsSession.EnsureAppliedAsync(db, tenant, ct);
            var rows = await read();
            await RlsSession.CommitAsync(db, ct);
            return rows;
        }
        finally
        {
            tenant.SetJobRole(null);
        }
    }

    /// <summary>One tenant's trouble never stops the others.</summary>
    private async Task InTenantAsync(TenantId tenantId, Func<Task> work, CancellationToken ct)
    {
        try
        {
            await ledger.EnterAsync(tenantId, ct);
            await work();
            await RlsSession.CommitAsync(db, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Bot runtime housekeeping failed for one tenant");
            await ledger.ResetAsync();
        }
    }

    private sealed record Row(BotRunRef Run, bool Waiting, Guid? ApprovalId);
}
