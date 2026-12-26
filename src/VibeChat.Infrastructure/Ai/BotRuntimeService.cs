using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.Messaging;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

public sealed record BotRuntimeResult(int Status, string? Error, object? Body);

/// <summary>
/// B-161: what a person can do with a run: ask, follow, cancel. A question comes from the panel or from a message
/// (<see cref="BotRuntimeIntake"/>). Nothing is answered here; the worker does it (<see cref="BotRuntimeRunner"/>).
/// </summary>
public sealed class BotRuntimeService(
    VibeChatDbContext db,
    ITenantContext tenant,
    IClock clock,
    IOptions<BotRuntimeOptions> options,
    BotRuntimeAccess access,
    BotRuntimeTrail trail,
    BotRolloutResolver rollouts)
{
    private BotRuntimeOptions Options => options.Value;

    public async Task<BotRuntimeResult> CreateAsync(
        Workspace workspace, UserId actor, Guid botId, BotRunRequest request, string idempotencyKey, CancellationToken ct)
    {
        var (settled, run) = await AcceptAsync(workspace, actor, botId, request, idempotencyKey, ct);
        if (run is null)
        {
            return settled!;
        }

        await db.SaveChangesAsync(ct);
        await RlsSession.CommitAsync(db, ct);
        return Ok(202, Detail(run));
    }

    /// <summary>
    /// Checks a question and adds its run, for the caller to save in the transaction it already has. Without a run, the result
    /// says why: a refusal, or the run the same question already had.
    /// </summary>
    public async Task<(BotRuntimeResult? Settled, BotConversationRun? Run)> AcceptAsync(
        Workspace workspace, UserId actor, Guid botId, BotRunRequest request, string idempotencyKey, CancellationToken ct)
    {
        if (!Options.Enabled)
        {
            return (Fail(404, BotRuntimeErrors.Disabled), null);
        }

        if (BotRuntimePolicies.RequestError(request, Options, out var trigger) is { } invalid)
        {
            return (Fail(400, invalid), null);
        }

        await PrepareAsync(workspace.TenantId, ct);
        var bot = await db.AiBotDefinitions.AsNoTracking()
            .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.Id == botId, ct);
        if (bot is null)
        {
            return (Fail(404, BotRuntimeErrors.NotFound), null);
        }

        if (AiBotCatalogPolicies.InvocationBlock(bot.Status, bot.ActiveVersionNumber) is not null
            || bot.ActiveVersionNumber is not { } versionNumber)
        {
            return (Fail(409, BotRuntimeErrors.NotInvocable), null);
        }

        // Questions of a workspace are accepted one at a time until the commit. Otherwise several sent together would all count
        // the same open runs, and pass the limit, or not find each other's key.
        var gate = $"botruns:{workspace.Id.Value:N}";
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock(hashtextextended({gate}, 0))", ct);

        // A canary (B-162) answers the people it names; anyone else, and anyone the candidate may not serve here, keeps the active version.
        var activeVersion = versionNumber;
        versionNumber = await rollouts.VersionForAsync(botId, activeVersion, actor.Value, request.ChannelId, ct);

        // The version is frozen here; a publish after this point never changes what this run does.
        // One message is one question whatever the version, and its key can never be one a client chose.
        var key = trigger == BotRuntimeTriggers.Ask
            ? BotRuntimePolicies.DeriveKey(botId, versionNumber, idempotencyKey)
            : BotRuntimePolicies.DeriveKey(botId, 0, $"message:{idempotencyKey}");
        var hash = BotRuntimePolicies.RequestHashOf(botId, request, trigger);
        if (await FindAsync(workspace, key, ct) is { } existing)
        {
            return (Replay(existing, hash, actor), null);
        }

        var channelId = new ChannelId(request.ChannelId);
        var seat = await access.CheckAsync(bot, versionNumber, actor, channelId, request.TopicId, request.ThreadId, ct);
        if (seat.Place is null && versionNumber != activeVersion)
        {
            versionNumber = activeVersion;
            seat = await access.CheckAsync(bot, versionNumber, actor, channelId, request.TopicId, request.ThreadId, ct);
        }

        if (seat.Place is not { } place)
        {
            return (Fail(StatusOf(seat.Error), seat.Error ?? BotRuntimeErrors.ChannelDenied), null);
        }

        var origin = await OriginAsync(workspace, request.TriggerMessageId, place, ct);
        if (origin is null)
        {
            return (Fail(400, BotRuntimeErrors.Invalid), null);
        }

        if (BotRuntimePolicies.LoopBlocked(origin.Depth, Options.MaxDepth))
        {
            return (Fail(409, BotRuntimeErrors.Loop), null);
        }

        var active = await db.BotConversationRuns.AsNoTracking()
            .Where(x => x.WorkspaceId == workspace.Id && BotRunStates.Active.Contains(x.Status))
            .Select(x => new { x.ActorUserId, x.BotId, x.ErrorCode })
            .ToListAsync(ct);
        var busy = BotRuntimePolicies.ConcurrencyBlock(
            active.Count(x => x.ActorUserId == actor), active.Count(x => x.BotId == botId), active.Count, Options);
        if (busy is not null
            && (trigger == BotRuntimeTriggers.Ask || active.Any(x => x.ActorUserId == actor && x.BotId == botId && x.ErrorCode == busy)))
        {
            return (Fail(429, busy), null);
        }

        // The bot reads up to the question: a message asked about, or the last one when the question came from the panel.
        var until = trigger != BotRuntimeTriggers.Ask && origin.Sequence is { } asked
            ? asked - 1
            : await db.Messages.AsNoTracking()
                .Where(x => x.ConversationId == place.ConversationId)
                .MaxAsync(x => (long?)x.Sequence, ct) ?? 0;
        var now = clock.UtcNow;
        var run = new BotConversationRun
        {
            Id = Guid.NewGuid(),
            TenantId = workspace.TenantId,
            WorkspaceId = workspace.Id,
            BotId = botId,
            BotVersionNumber = versionNumber,
            ActorUserId = actor,
            ChannelId = channelId,
            TopicId = request.TopicId,
            ThreadId = request.ThreadId,
            Trigger = trigger,
            TriggerMessageId = request.TriggerMessageId,
            Question = request.Question!.Trim(),
            ContextMessages = request.ContextMessages,
            ContextUntilSeq = until,
            Status = BotRunStates.Queued,

            // Whoever wrote to the bot has no panel to read a refusal in: the worker ends this run saying it is busy, once.
            ErrorCode = busy,
            Depth = origin.Depth,
            CorrelationId = Guid.NewGuid(),
            CausationId = request.TriggerMessageId,
            IdempotencyKey = key,
            RequestHash = hash,
            ResultMessageId = Guid.NewGuid(),
            CreatedAt = now,
            UpdatedAt = now,
            ExpiresAt = now.AddMinutes(Math.Max(1, Options.RunTtlMinutes))
        };
        db.BotConversationRuns.Add(run);
        return (null, run);
    }

    public async Task<BotRuntimeResult> GetAsync(Workspace workspace, UserId actor, Guid botId, Guid runId, bool canAudit, CancellationToken ct)
    {
        if (!Options.Enabled)
        {
            return Fail(404, BotRuntimeErrors.Disabled);
        }

        await PrepareAsync(workspace.TenantId, ct);
        var run = await db.BotConversationRuns.AsNoTracking()
            .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.BotId == botId && x.Id == runId, ct);

        // The asker and an auditor can read a run; for anyone else it does not exist.
        return run is null || (run.ActorUserId != actor && !canAudit)
            ? Fail(404, BotRuntimeErrors.NotFound)
            : Ok(200, Detail(run));
    }

    public async Task<BotRuntimeResult> CancelAsync(Workspace workspace, UserId actor, Guid botId, Guid runId, CancellationToken ct)
    {
        if (!Options.Enabled)
        {
            return Fail(404, BotRuntimeErrors.Disabled);
        }

        await PrepareAsync(workspace.TenantId, ct);
        var mine = db.BotConversationRuns.AsNoTracking()
            .Where(x => x.WorkspaceId == workspace.Id && x.BotId == botId && x.Id == runId && x.ActorUserId == actor);
        var run = await mine.FirstOrDefaultAsync(ct);
        if (run is null)
        {
            return Fail(404, BotRuntimeErrors.NotFound);
        }

        // The worker may move the run between two of these updates, never for long: looking again settles it.
        for (var tries = 0; tries < 3 && !BotRuntimePolicies.IsTerminal(run.Status); tries++)
        {
            var changed = run.Status == BotRunStates.Running ? await TellAsync(mine, ct) : await EndAsync(mine, ct);
            run = await mine.FirstAsync(ct);
            if (changed)
            {
                await RlsSession.CommitAsync(db, ct);
                if (BotRuntimePolicies.IsTerminal(run.Status))
                {
                    await trail.RecordAsync(run, ct);
                }

                return Ok(200, Detail(run));
            }
        }

        return Fail(409, BotRuntimeErrors.AlreadyFinished);
    }

    /// <summary>Nobody is working on it: it ends here. A spent approval is a write that already left with the pass before.</summary>
    private async Task<bool> EndAsync(IQueryable<BotConversationRun> mine, CancellationToken ct)
    {
        var now = clock.UtcNow;
        return await mine
            .Where(x => x.Status == BotRunStates.Queued || x.Status == BotRunStates.WaitingApproval)
            .ExecuteUpdateAsync(
                set => set
                    .SetProperty(x => x.Status, BotRunStates.Cancelled)
                    .SetProperty(x => x.StopReason, BotAuditStopReasons.Cancelled)
                    .SetProperty(x => x.ErrorCode, (string?)null)
                    .SetProperty(x => x.Retryable, false)
                    .SetProperty(x => x.CancelRequested, true)
                    .SetProperty(x => x.Acted, x => x.Acted || db.BotApprovalRequests.Any(
                        approval => approval.Id == x.PendingApprovalId && approval.Status == BotApprovalStatuses.Consumed))
                    .SetProperty(x => x.ProgressJson, (string?)null)
                    .SetProperty(x => x.PendingToolJson, (string?)null)
                    .SetProperty(x => x.PendingApprovalId, (Guid?)null)
                    .SetProperty(x => x.LeaseUntil, (DateTimeOffset?)null)
                    .SetProperty(x => x.UpdatedAt, now)
                    .SetProperty(x => x.CompletedAt, now),
                ct) > 0;
    }

    /// <summary>A pass is working on it: it is told, and stops at its next step without publishing.</summary>
    private async Task<bool> TellAsync(IQueryable<BotConversationRun> mine, CancellationToken ct)
    {
        var now = clock.UtcNow;
        return await mine
            .Where(x => x.Status == BotRunStates.Running)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.CancelRequested, true).SetProperty(x => x.UpdatedAt, now), ct) > 0;
    }

    /// <summary>
    /// The message that caused the question: where it sits in the conversation and how deep in a chain of bot answers.
    /// Null when that message is not in this conversation.
    /// </summary>
    private async Task<Origin?> OriginAsync(Workspace workspace, Guid? triggerMessageId, BotRunPlace place, CancellationToken ct)
    {
        if (triggerMessageId is not { } triggerId)
        {
            return new Origin(0, null);
        }

        var trigger = await db.Messages.AsNoTracking()
            .Where(x => x.Id == new MessageId(triggerId)
                && x.DeletedAt == null
                && (x.ConversationId == place.ConversationId || x.Id == place.ThreadParentId))
            .Select(x => new { x.AuthorId, x.Sequence })
            .FirstOrDefaultAsync(ct);
        if (trigger is null)
        {
            return null;
        }

        // A bot message is data for a person to act on, never a trigger by itself.
        var parent = await db.BotConversationRuns.AsNoTracking()
            .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.ResultMessageId == triggerId, ct);
        var byBot = parent is not null
            || await db.AiBotDefinitions.AsNoTracking().AnyAsync(x => x.PrincipalUserId == trigger.AuthorId, ct);
        return new Origin(byBot ? (parent?.Depth ?? Options.MaxDepth) + 1 : 0, trigger.Sequence);
    }

    private Task<BotConversationRun?> FindAsync(Workspace workspace, string key, CancellationToken ct) =>
        db.BotConversationRuns.AsNoTracking()
            .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.IdempotencyKey == key, ct);

    private async Task PrepareAsync(TenantId tenantId, CancellationToken ct)
    {
        tenant.SetTenant(tenantId);
        await RlsSession.EnsureAppliedAsync(db, tenant, ct);
    }

    private static BotRuntimeResult Replay(BotConversationRun run, string hash, UserId actor) =>
        run.RequestHash == hash && run.ActorUserId == actor
            ? Ok(200, Detail(run))
            : Fail(409, BotRuntimeErrors.IdempotencyConflict);

    private static int StatusOf(string? error) => error switch
    {
        BotRuntimeErrors.Invalid or BotRuntimeErrors.TopicRequired => 400,
        BotRuntimeErrors.Confidential => 409,
        _ => 403
    };

    private static object Detail(BotConversationRun run) => new
    {
        id = run.Id,
        botId = run.BotId,
        botVersion = run.BotVersionNumber,
        channelId = run.ChannelId.Value,
        topicId = run.TopicId,
        threadId = run.ThreadId,
        trigger = run.Trigger,
        status = run.Status,
        stopReason = run.StopReason,
        error = run.ErrorCode,
        retryable = run.Retryable,
        acted = run.Acted,
        cancelRequested = run.CancelRequested,
        depth = run.Depth,
        turns = run.Turns,
        toolCalls = run.ToolCalls,
        tools = run.ToolsUsed,
        waitingApprovalId = run.Status == BotRunStates.WaitingApproval ? run.PendingApprovalId : null,
        citations = JsonSerializer.Deserialize<JsonElement>(run.CitationsJson),
        messageId = run.Status == BotRunStates.Completed ? run.ResultMessageId : null,
        correlationId = run.CorrelationId,
        createdAt = run.CreatedAt,
        updatedAt = run.UpdatedAt,
        expiresAt = run.ExpiresAt,
        completedAt = run.CompletedAt
    };

    private static BotRuntimeResult Ok(int status, object body) => new(status, null, body);

    private static BotRuntimeResult Fail(int status, string error) => new(status, error, new { error });

    private sealed record Origin(int Depth, long? Sequence);
}
