using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VibeChat.Administration;
using VibeChat.BuildingBlocks;
using VibeChat.SharedKernel;

namespace VibeChat.Infrastructure.Ai;

internal static class BotRetention
{
    /// <summary>
    /// The workspaces of the current tenant whose data may not be deleted. A release that nobody approved yet still holds: what is
    /// deleted does not come back.
    /// </summary>
    public static async Task<IReadOnlyList<WorkspaceId>> HeldAsync(VibeChatDbContext db, DateTimeOffset now, CancellationToken ct) =>
        await db.LegalHolds.AsNoTracking()
            .Where(x => (x.Status == LegalHoldStatus.Active || x.Status == LegalHoldStatus.ReleaseRequested)
                && (x.ExpiresAt == null || x.ExpiresAt > now))
            .Select(x => x.WorkspaceId)
            .Distinct()
            .ToListAsync(ct);
}

/// <summary>
/// A case with real data has a date to go (B-162). It goes then, whether or not anyone evaluates its bot again and even with the
/// feature turned off.
/// </summary>
public sealed class BotEvalRetention(
    VibeChatDbContext db, ITenantContext tenant, IClock clock, BotRunLedger ledger, ILogger<BotEvalRetention> logger)
{
    private const string JobRole = "boteval";

    /// <summary>Deletes what expired in the caller's tenant and transaction.</summary>
    public async Task PurgeAsync(CancellationToken ct)
    {
        var now = clock.UtcNow;
        var held = await BotRetention.HeldAsync(db, now, ct);
        await db.BotEvalCases.Where(x => x.ExpiresAt <= now && !held.Contains(x.WorkspaceId)).ExecuteDeleteAsync(ct);
    }

    /// <summary>The same for every tenant. Only their ids are read across tenants; each deletion happens inside its own.</summary>
    public async Task PurgeAllAsync(CancellationToken ct)
    {
        foreach (var tenantId in await TenantsAsync(ct))
        {
            try
            {
                await ledger.EnterAsync(tenantId, ct);
                await PurgeAsync(ct);
                await RlsSession.CommitAsync(db, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Expired evaluation cases of one tenant were not deleted");
                await ledger.ResetAsync();
            }
        }
    }

    private async Task<IReadOnlyList<TenantId>> TenantsAsync(CancellationToken ct)
    {
        tenant.SetTenant(TenantId.Empty);
        tenant.SetJobRole(JobRole);
        try
        {
            await RlsSession.EnsureAppliedAsync(db, tenant, ct);
            var now = clock.UtcNow;
            var tenants = await db.BotEvalCases.IgnoreQueryFilters().AsNoTracking()
                .Where(x => x.ExpiresAt <= now).Select(x => x.TenantId).Distinct().ToListAsync(ct);
            await RlsSession.CommitAsync(db, ct);
            return tenants;
        }
        finally
        {
            tenant.SetJobRole(null);
        }
    }
}

/// <summary>Worker host. Once an hour, so real data outlives its date by no more than that.</summary>
public sealed class BotEvalRetentionDispatcher(
    IServiceScopeFactory scopes, HaJobGate jobs, ILogger<BotEvalRetentionDispatcher> logger) : BackgroundService
{
    private static readonly TimeSpan Pause = TimeSpan.FromHours(1);

    public async Task RunOnceAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<BotEvalRetention>().PurgeAllAsync(ct);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                if (!await jobs.WaitTurnAsync(stoppingToken))
                {
                    continue;
                }

                try
                {
                    await RunOnceAsync(stoppingToken);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    logger.LogWarning(ex, "Expired evaluation cases were not deleted");
                }

                await Task.Delay(Pause, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Stopping.
        }
    }
}
