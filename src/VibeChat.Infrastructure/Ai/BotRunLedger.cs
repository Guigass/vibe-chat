using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.SharedKernel;

namespace VibeChat.Infrastructure.Ai;

public sealed record BotRunRef(TenantId TenantId, Guid Id);

/// <summary>Another worker holds the run now: this pass must stop without writing anything.</summary>
public sealed class BotRunLostException : Exception;

/// <summary>
/// The durable state of a run. A pass works on its own copy in memory and every write here is conditional on still holding
/// the run, so a pass that lost it can never undo a cancel nor what another worker did.
/// </summary>
public sealed class BotRunLedger(VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotRuntimeOptions> options)
{
    private readonly Stopwatch _working = new();
    private int _workedBefore;

    private TimeSpan Lease => TimeSpan.FromSeconds(Math.Max(10, options.Value.LeaseSeconds));

    /// <summary>Opens the tenant's transaction. Every save ends it, so each step of a pass starts here.</summary>
    public async Task EnterAsync(TenantId tenantId, CancellationToken ct)
    {
        tenant.SetJobRole(null);
        tenant.SetTenant(tenantId);
        await RlsSession.EnsureAppliedAsync(db, tenant, ct);
    }

    /// <summary>Throws away what the pass had not saved.</summary>
    public async Task ResetAsync()
    {
        await RlsSession.RollbackAsync(db, CancellationToken.None);
        db.ChangeTracker.Clear();
    }

    /// <summary>Takes a due run, or null when someone else already did. Taking it counts as an attempt, so a crash always spends one.</summary>
    public async Task<BotConversationRun?> ClaimAsync(BotRunRef item, CancellationToken ct)
    {
        await EnterAsync(item.TenantId, ct);
        var now = clock.UtcNow;
        DateTimeOffset? lease = now + Lease;
        Guid? claim = Guid.NewGuid();
        var taken = await db.BotConversationRuns
            .Where(x => x.Id == item.Id
                && (x.Status == BotRunStates.Queued || x.Status == BotRunStates.Running)
                && (x.LeaseUntil == null || x.LeaseUntil <= now))
            .ExecuteUpdateAsync(
                set => set
                    .SetProperty(x => x.Status, BotRunStates.Running)
                    .SetProperty(x => x.ClaimId, claim)
                    .SetProperty(x => x.ClaimedAt, now)
                    .SetProperty(x => x.Attempts, x => x.Attempts + 1)
                    .SetProperty(x => x.LeaseUntil, lease)
                    .SetProperty(x => x.UpdatedAt, now),
                ct);
        var run = taken == 0 ? null : await db.BotConversationRuns.AsNoTracking().FirstAsync(x => x.Id == item.Id, ct);
        await RlsSession.CommitAsync(db, ct);
        _workedBefore = run?.ActiveMs ?? 0;
        _working.Restart();
        return run;
    }

    /// <summary>
    /// Saves what the pass already obtained, keeps the run for at least <paramref name="hold"/> more and learns whether the
    /// person cancelled. Commits: nothing stays open after it, nor in memory, so the next step reads everything as it is by then.
    /// </summary>
    public async Task SaveAsync(BotConversationRun run, TimeSpan hold, CancellationToken ct)
    {
        run.LeaseUntil = clock.UtcNow + (hold > Lease ? hold : Lease);
        if (!await WriteAsync(run, ct))
        {
            throw new BotRunLostException();
        }

        run.CancelRequested = await db.BotConversationRuns.AsNoTracking()
            .Where(x => x.Id == run.Id)
            .Select(x => x.CancelRequested)
            .FirstAsync(ct);
        await db.SaveChangesAsync(ct);
        await RlsSession.CommitAsync(db, ct);
        db.ChangeTracker.Clear();
    }

    /// <summary>
    /// Ends the pass, leaving the run in the status it now has. What has to be true together with it (the answer, a notice)
    /// goes in the same transaction. False means the person cancelled meanwhile: nothing was written, and "cancelled" is the
    /// only status the run may still take.
    /// </summary>
    public async Task<bool> LeaveAsync(BotConversationRun run, Func<Task>? together, CancellationToken ct)
    {
        if (!BotRuntimePolicies.CanTransition(BotRunStates.Running, run.Status))
        {
            throw new InvalidOperationException($"A pass cannot leave a run as '{run.Status}'.");
        }

        await EnterAsync(run.TenantId, ct);
        if (!await WriteAsync(run, ct))
        {
            var held = await Held(run).AnyAsync(ct);
            await RlsSession.CommitAsync(db, ct);
            return held ? false : throw new BotRunLostException();
        }

        if (together is not null)
        {
            await together();
        }

        await db.SaveChangesAsync(ct);
        await RlsSession.CommitAsync(db, ct);
        return true;
    }

    private IQueryable<BotConversationRun> Held(BotConversationRun run) =>
        db.BotConversationRuns.Where(x => x.Id == run.Id && x.ClaimId == run.ClaimId && x.Status == BotRunStates.Running);

    private async Task<bool> WriteAsync(BotConversationRun run, CancellationToken ct)
    {
        var now = clock.UtcNow;
        var ended = BotRuntimePolicies.IsTerminal(run.Status);
        run.ActiveMs = (int)Math.Min(int.MaxValue, _workedBefore + _working.ElapsedMilliseconds);
        run.UpdatedAt = now;

        // The copy in memory keeps the claim and the progress, so a pass that has to end another way still can.
        var claim = run.Status == BotRunStates.Running ? run.ClaimId : null;
        var completedAt = ended ? now : (DateTimeOffset?)null;
        var progress = ended ? null : run.ProgressJson;
        var pendingTool = ended ? null : run.PendingToolJson;
        var pendingApproval = ended ? null : run.PendingApprovalId;
        var held = run.Status is BotRunStates.Running or BotRunStates.Cancelled ? Held(run) : Held(run).Where(x => !x.CancelRequested);
        return await held.ExecuteUpdateAsync(
            set => set
                .SetProperty(x => x.Status, run.Status)
                .SetProperty(x => x.StopReason, run.StopReason)
                .SetProperty(x => x.ErrorCode, run.ErrorCode)
                .SetProperty(x => x.Retryable, run.Retryable)
                .SetProperty(x => x.CitationsJson, run.CitationsJson)
                .SetProperty(x => x.ToolsUsed, run.ToolsUsed)
                .SetProperty(x => x.Acted, run.Acted)
                .SetProperty(x => x.PendingToolJson, pendingTool)
                .SetProperty(x => x.PendingApprovalId, pendingApproval)
                .SetProperty(x => x.ProgressJson, progress)
                .SetProperty(x => x.Turns, run.Turns)
                .SetProperty(x => x.ToolCalls, run.ToolCalls)
                .SetProperty(x => x.PromptTokens, run.PromptTokens)
                .SetProperty(x => x.CompletionTokens, run.CompletionTokens)
                .SetProperty(x => x.CostUsd, run.CostUsd)
                .SetProperty(x => x.ActiveMs, run.ActiveMs)
                .SetProperty(x => x.Attempts, run.Attempts)
                .SetProperty(x => x.ClaimId, claim)
                .SetProperty(x => x.LeaseUntil, run.LeaseUntil)
                .SetProperty(x => x.UpdatedAt, now)
                .SetProperty(x => x.ExpiresAt, run.ExpiresAt)
                .SetProperty(x => x.CompletedAt, completedAt),
            ct) > 0;
    }
}
