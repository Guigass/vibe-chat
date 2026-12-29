using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.Infrastructure.Messaging;
using VibeChat.Messaging;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

/// <summary>
/// One pass over one run (B-161). Each step (a model turn, a tool call, the answer) is saved before the next one starts, so a
/// pass that dies is continued by another without paying or acting twice. One instance per pass.
/// </summary>
public sealed class BotRuntimeRunner(
    VibeChatDbContext db,
    IClock clock,
    IOptions<BotRuntimeOptions> options,
    BotRunLedger ledger,
    BotRuntimeAccess access,
    BotRuntimeGates gates,
    BotRuntimeSources sources,
    BotRuntimeTools tools,
    BotRuntimeModel model,
    BotRuntimeMessenger messenger,
    BotRuntimeTrail trail,
    ILogger<BotRuntimeRunner> logger)
{
    /// <summary>The run stays held a little longer than the model may take, so nobody else starts it meanwhile.</summary>
    private static readonly TimeSpan ModelMargin = TimeSpan.FromSeconds(30);

    private static readonly TimeSpan BusyDelay = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan CrowdedDelay = TimeSpan.FromMinutes(1);

    public async Task AdvanceAsync(BotRunRef item, CancellationToken ct)
    {
        if (await ledger.ClaimAsync(item, ct) is not { } run)
        {
            return;
        }

        try
        {
            if ((Overdue(run) ?? await WorkAsync(run, ct)) is { } verdict)
            {
                await LeaveAsync(run, verdict, ct);
            }
        }
        catch (BotRunLostException)
        {
            await ledger.ResetAsync();
            return;
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // The worker is stopping; the run did nothing wrong.
            ct = CancellationToken.None;
            await ledger.ResetAsync();
            await LeaveAsync(run, Verdict.Later(TimeSpan.Zero), ct);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Bot run {RunId} pass failed", run.Id);
            await ledger.ResetAsync();
            await LeaveAsync(run, Verdict.Retry(BotRuntimeErrors.Crashed), ct);
        }

        if (BotRuntimePolicies.IsTerminal(run.Status))
        {
            await trail.RecordAsync(run, ct);
        }
    }

    /// <summary>What ended while nobody was working on the run.</summary>
    private Verdict? Overdue(BotConversationRun run)
    {
        if (run.CancelRequested)
        {
            return Verdict.Cancel();
        }

        if (run.ErrorCode == BotRuntimeErrors.Concurrency)
        {
            return Verdict.Fail(BotRuntimeErrors.Concurrency);
        }

        if (BotRuntimePolicies.Expired(clock.UtcNow, run.ExpiresAt))
        {
            return Verdict.Expire(run.ErrorCode ?? BotRuntimeErrors.Timeout);
        }

        return run.Attempts > MaxAttempts ? Verdict.Fail(run.ErrorCode ?? BotRuntimeErrors.Crashed) : null;
    }

    private int MaxAttempts => Math.Max(1, options.Value.MaxAttempts);

    /// <summary>Null means the answer is already published.</summary>
    private async Task<Verdict?> WorkAsync(BotConversationRun run, CancellationToken ct)
    {
        while (BotRunProgress.Parse(run.ProgressJson).Answer is null)
        {
            if (await StepAsync(run, ct) is { } stop)
            {
                return stop;
            }

            if (run.CancelRequested)
            {
                return Verdict.Cancel();
            }
        }

        return await PublishAsync(run, ct);
    }

    /// <summary>
    /// One turn with the model or one tool call. A step can take minutes, so each one reads again who takes part, what the
    /// policy allows and which tools and sources are still granted: a switch turned off stops the next step, not the next question.
    /// </summary>
    private async Task<Verdict?> StepAsync(BotConversationRun run, CancellationToken ct)
    {
        await ledger.EnterAsync(run.TenantId, ct);
        var (cast, stop) = await CastAsync(run, ct);
        if (cast is null)
        {
            return stop;
        }

        if (await model.OpenAsync(run, cast.Version, cast.Binding, ct) is not { } session)
        {
            return Verdict.Fail(BotRuntimeErrors.ProviderUnavailable);
        }

        var question = MentionTokens.FormatPlainText(run.Question);
        var admitted = await AdmitAsync(run, cast, session, question, cast.Binding.ModelId, ct);
        if (admitted.Verdict is not null)
        {
            return admitted.Verdict;
        }

        var limits = BotRunLimits.Of(cast.Version, cast.Binding.TimeoutMs, admitted.Limits);
        var catalog = await tools.CatalogAsync(run, cast.Version, cast.Binding.DataClass, ct);
        var work = new Work(run, cast, session, limits, catalog, question, BotRunProgress.Parse(run.ProgressJson));
        return run.PendingToolJson is null ? await AskAsync(work, ct) : await UseToolAsync(work, ct);
    }

    /// <summary>
    /// Who takes part and where. Read again before every step and right before anything is said: a disabled bot, a person who
    /// left the channel or a question that was deleted or moved ends the run.
    /// </summary>
    private async Task<(Cast? Cast, Verdict? Stop)> CastAsync(BotConversationRun run, CancellationToken ct)
    {
        var workspace = await db.Workspaces.AsNoTracking().FirstOrDefaultAsync(x => x.Id == run.WorkspaceId, ct);
        var bot = await db.AiBotDefinitions.AsNoTracking().FirstOrDefaultAsync(x => x.Id == run.BotId, ct);
        var version = await db.AiBotVersions.AsNoTracking()
            .FirstOrDefaultAsync(x => x.BotId == run.BotId && x.VersionNumber == run.BotVersionNumber, ct);
        var binding = await db.AiModelBindings.AsNoTracking()
            .FirstOrDefaultAsync(x => x.BotId == run.BotId && x.VersionNumber == run.BotVersionNumber, ct);
        if (workspace is null || bot is null || version is null || binding is null || bot.Status != AiBotStatus.Published)
        {
            return (null, Verdict.Cancel(BotRuntimeErrors.AccessRevoked));
        }

        if (run.TriggerMessageId is { } trigger
            && !await db.Messages.AsNoTracking().WithContent().AnyAsync(x => x.Id == new MessageId(trigger), ct))
        {
            // Deleting the question is how a person says "never mind", and an answer would repeat what was moved away.
            return (null, Verdict.Cancel());
        }

        var seat = await access.CheckAsync(bot, run.BotVersionNumber, run.ActorUserId, run.ChannelId, run.TopicId, run.ThreadId, ct);
        if (seat.Place is not { } place)
        {
            return (null, seat.Error == BotRuntimeErrors.ChannelDenied
                ? Verdict.Cancel(BotRuntimeErrors.AccessRevoked)
                : Verdict.Fail(seat.Error ?? BotRuntimeErrors.Invalid));
        }

        return (new Cast(workspace, bot, version, binding, place), null);
    }

    /// <summary>The workspace policy sees the question, who would answer it and what the bot already used.</summary>
    private async Task<(Verdict? Verdict, BotPolicyLimits? Limits)> AdmitAsync(
        BotConversationRun run, Cast cast, BotModelSession session, string question, string? modelId, CancellationToken ct)
    {
        var usage = new BotUsage(
            PromptTokens: BotPrompts.EstimateTokens(question),
            Turns: run.Turns,
            ToolCalls: run.ToolCalls,
            Depth: run.Depth,
            DurationMs: run.ActiveMs,
            ConcurrentRuns: 1,
            SpentUsd: gates.PolicyEnabled && session.Paid ? await model.SpentAsync(run.BotId, ct) : 0m);
        var decision = await gates.EvaluateAsync(
            cast.Workspace,
            cast.Place.Channel,
            new BotGateRequest(
                BotGates.Input, run.BotId, Provider: cast.Binding.Provider, Model: modelId, DataClass: cast.Binding.DataClass,
                Text: question, ChannelId: run.ChannelId.Value, Usage: usage),
            ct);
        if (!BotRuntimeGates.Passes(decision))
        {
            return (decision.ReasonCode switch
            {
                // One run alone is within the limit, so the others are runs an external system reported and did not close. With a
                // limit of zero there is nothing to wait for.
                BotGuardrailReasons.ConcurrencyLimit when decision.Limits is not { MaxConcurrentRuns: < 1 } => Verdict.Later(CrowdedDelay),
                BotGuardrailReasons.BudgetExceeded => Verdict.Fail(BotRuntimeErrors.DailyBudget),
                BotGuardrailReasons.DurationLimit => Verdict.Fail(BotRuntimeErrors.Timeout),
                BotGuardrailReasons.PromptTokenLimit or BotGuardrailReasons.TurnLimit or BotGuardrailReasons.ToolCallLimit
                    => Verdict.Fail(BotRuntimeErrors.Budget),
                _ => Verdict.Fail(BotRuntimeErrors.PolicyDenied)
            }, null);
        }

        // Its turn has not come yet: it waits in the queue. That is not a refusal, so it is not left to the evaluator, which
        // would write one in the audit log every time. An approved call does not wait: the approval would run out meanwhile.
        return run.PendingApprovalId is null && decision.Limits is { } limits && await EarlierRunsAsync(run, ct) >= limits.MaxConcurrentRuns
            ? (Verdict.Later(BusyDelay), null)
            : (null, decision.Limits);
    }

    /// <summary>
    /// Runs of this bot already at work when this one was taken. Counting only the earlier ones lets the first always pass, and
    /// a run that comes back from a long wait does not go ahead of one that is already working.
    /// </summary>
    private Task<int> EarlierRunsAsync(BotConversationRun run, CancellationToken ct)
    {
        var now = clock.UtcNow;
        return db.BotConversationRuns.AsNoTracking().CountAsync(
            x => x.BotId == run.BotId && x.Id != run.Id && x.Status == BotRunStates.Running && x.LeaseUntil > now
                && (x.ClaimedAt < run.ClaimedAt || (x.ClaimedAt == run.ClaimedAt && x.Id.CompareTo(run.Id) < 0)),
            ct);
    }

    /// <summary>One turn. The model either answers or asks for a tool; which one is saved before anything else happens.</summary>
    private async Task<Verdict?> AskAsync(Work work, CancellationToken ct)
    {
        var (run, session, limits) = (work.Run, work.Session, work.Limits);
        if (run.Turns >= limits.MaxTurns)
        {
            return Verdict.Fail(BotRuntimeErrors.Budget);
        }

        if (limits.OutOfTime(run.ActiveMs))
        {
            return Verdict.Fail(BotRuntimeErrors.Timeout);
        }

        var offered = limits.MayUseTools(run.Turns, run.ToolCalls) ? work.Catalog : [];
        if (BotPrompts.Fit(await GatherAsync(work, offered, ct), limits.MaxInputTokens) is not { } prompt)
        {
            return Verdict.Fail(BotRuntimeErrors.Budget);
        }

        for (var i = 0; i < session.Models.Count; i++)
        {
            var name = session.Models[i];
            if (i > 0 && (await AdmitAsync(run, work.Cast, session, work.Question, name, ct)).Verdict is not null)
            {
                // The policy does not know the fallback model: the bound one is tried again later.
                break;
            }

            if (!await model.MaySpendAsync(run.TenantId, run.WorkspaceId, run.BotId, session, limits, ct))
            {
                return Verdict.Fail(BotRuntimeErrors.DailyBudget);
            }

            await ledger.SaveAsync(run, session.Timeout + ModelMargin, ct);
            if (run.CancelRequested)
            {
                return Verdict.Cancel();
            }

            var response = await model.AskAsync(run.Id, session, name, prompt.Text, ct);
            await ledger.EnterAsync(run.TenantId, ct);
            if (response is not null)
            {
                model.Account(run, session, response);
            }

            if (response is { Failed: false } && BotRuntimePolicies.Storable(response.Text) is var text && !string.IsNullOrWhiteSpace(text))
            {
                return await TakeAsync(work, text, offered.Count > 0, prompt.Input.Sources, ct);
            }
        }

        return Verdict.Retry(BotRuntimeErrors.ProviderUnavailable);
    }

    private async Task<Verdict?> TakeAsync(
        Work work, string text, bool toolsOffered, IReadOnlyList<BotPassage> shown, CancellationToken ct)
    {
        var run = work.Run;
        run.Turns++;
        Progressed(run);

        // A run that knew tools may still ask for one after losing them all. Whatever it asks, a call is never an answer to read.
        var knowsTools = work.Catalog.Count > 0 || work.Progress.Exchanges.Count > 0;
        var request = knowsTools ? BotPrompts.ParseToolRequest(text) : null;
        if (request is null && !(knowsTools && BotPrompts.IsBrokenToolRequest(text)))
        {
            run.ProgressJson = (work.Progress with { Answer = text }).ToJson();
            run.CitationsJson = JsonSerializer.Serialize(BotPrompts.CitedIn(text, shown), BotRuntimePolicies.JsonOptions);
        }
        else if (work.Catalog.Count > 0 && !toolsOffered)
        {
            // No turn, or no call, left to use it.
            return Verdict.Fail(BotRuntimeErrors.Budget);
        }
        else if (request is null)
        {
            run.ProgressJson = (work.Progress with { Exchanges = [.. work.Progress.Exchanges, BotExchange.Unreadable] }).ToJson();
        }
        else
        {
            run.PendingToolJson = JsonSerializer.Serialize(request, BotRuntimePolicies.JsonOptions);
        }

        await ledger.SaveAsync(run, TimeSpan.Zero, ct);
        return null;
    }

    /// <summary>Everything the model may read, screened piece by piece: what the policy or DLP refuses is left out, not summarised.</summary>
    private async Task<BotPromptInput> GatherAsync(Work work, IReadOnlyList<BotGrantedTool> offered, CancellationToken ct)
    {
        var (run, cast) = (work.Run, work.Cast);
        var found = await sources.RetrieveAsync(cast.Workspace, run, cast.Version, ct);
        await ledger.EnterAsync(run.TenantId, ct);
        var allowed = new List<BotPassage>();
        var tokens = 0;
        foreach (var (source, excerpt) in found)
        {
            var size = BotPrompts.EstimateTokens(excerpt);
            var decision = await gates.EvaluateAsync(
                cast.Workspace,
                cast.Place.Channel,
                new BotGateRequest(
                    BotGates.Context, run.BotId, Source: source.SourceId.ToString(), DataClass: cast.Binding.DataClass,
                    Text: excerpt, ChannelId: run.ChannelId.Value, Usage: new BotUsage(ContextTokens: tokens + size)),
                ct);
            if (BotRuntimeGates.Passes(decision))
            {
                tokens += size;
                allowed.Add(new BotPassage(source with { Number = allowed.Count + 1 }, excerpt));
            }
        }

        var lines = new List<string>();
        foreach (var line in await sources.ConversationAsync(run, cast.Bot, cast.Place, ct))
        {
            if (await gates.AllowsTextAsync(cast.Workspace, cast.Place.Channel, line, ct))
            {
                lines.Add(line);
            }
        }

        return new BotPromptInput(
            cast.Version.SystemPrompt, await sources.SkillsAsync(cast.Version.SkillVersionIds, ct), allowed, lines, work.Question,
            offered.Select(x => x.Spec).ToArray(), work.Progress.Exchanges);
    }

    /// <summary>
    /// Runs the call saved in the run. What came back, good or bad, goes to the model, which can still answer without the tool.
    /// Only a decision about the approval, or a write nobody can confirm, ends the run.
    /// </summary>
    private async Task<Verdict?> UseToolAsync(Work work, CancellationToken ct)
    {
        var (run, cast) = (work.Run, work.Cast);
        var (undecided, spent) = await ApprovalAsync(run, ct);
        if (undecided is not null)
        {
            return undecided;
        }

        var request = JsonSerializer.Deserialize<BotToolRequest>(run.PendingToolJson!, BotRuntimePolicies.JsonOptions)!;
        var tool = work.Catalog.FirstOrDefault(x => string.Equals(x.Spec.Name, request.Tool, StringComparison.Ordinal));
        var outcome = tool is null
            ? new BotToolOutcome(BotToolOutcomeKind.Refused, "There is no such tool.")
            : await tools.CallAsync(cast.Workspace, run, tool, request, cast.Binding.DataClass, ct);
        await ledger.EnterAsync(run.TenantId, ct);
        switch (outcome.Kind)
        {
            case BotToolOutcomeKind.WaitingApproval:
                run.PendingApprovalId = outcome.ApprovalId;
                return Verdict.Wait(outcome.ApprovalExpiresAt);
            case BotToolOutcomeKind.ApprovalDenied:
                return Verdict.Fail(BotRuntimeErrors.ApprovalDenied);
            case BotToolOutcomeKind.ApprovalExpired:
                return Verdict.Expire(BotRuntimeErrors.ApprovalExpired);

            // The write had left with a pass that died: what stops the call now says nothing about that one.
            case BotToolOutcomeKind.Refused when spent:
            case BotToolOutcomeKind.Unconfirmed:
                return Verdict.Fail(BotRuntimeErrors.ActionUnconfirmed);
        }

        var text = await gates.AllowsTextAsync(cast.Workspace, cast.Place.Channel, outcome.Text, ct)
            ? outcome.Text
            : "The result was withheld by the workspace policy.";
        if (outcome.Kind == BotToolOutcomeKind.Done)
        {
            run.ToolsUsed = [.. run.ToolsUsed.Append(request.Tool).Distinct(StringComparer.Ordinal)];
            run.Acted |= !tool!.ReadOnly;
        }

        run.ProgressJson = (work.Progress with
        {
            Exchanges = [.. work.Progress.Exchanges, new BotExchange(request.Tool, request.Arguments.ToJsonString(), text)]
        }).ToJson();
        run.PendingToolJson = null;
        run.PendingApprovalId = null;
        run.ToolCalls++;
        Progressed(run);
        await ledger.SaveAsync(run, TimeSpan.Zero, ct);
        return null;
    }

    /// <summary>A run that waited for a person finds out here what was decided, and whether a pass before this one already used it.</summary>
    private async Task<(Verdict? Stop, bool Spent)> ApprovalAsync(BotConversationRun run, CancellationToken ct)
    {
        if (run.PendingApprovalId is not { } id)
        {
            return (null, false);
        }

        var approval = await db.BotApprovalRequests.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        return approval?.Status switch
        {
            BotApprovalStatuses.Approved => (null, false),
            BotApprovalStatuses.Consumed => (null, true),
            BotApprovalStatuses.Pending when approval.ExpiresAt > clock.UtcNow => (Verdict.Wait(approval.ExpiresAt), false),
            BotApprovalStatuses.Pending => (Verdict.Expire(BotRuntimeErrors.ApprovalExpired), false),
            _ => (Verdict.Fail(BotRuntimeErrors.ApprovalDenied), false)
        };
    }

    private async Task<Verdict?> PublishAsync(BotConversationRun run, CancellationToken ct)
    {
        await ledger.EnterAsync(run.TenantId, ct);
        var (cast, stop) = await CastAsync(run, ct);
        if (cast is null)
        {
            return stop;
        }

        var answer = BotRunProgress.Parse(run.ProgressJson).Answer!;
        var cited = JsonSerializer.Deserialize<BotCitation[]>(run.CitationsJson, BotRuntimePolicies.JsonOptions) ?? [];
        var decision = await gates.EvaluateAsync(
            cast.Workspace,
            cast.Place.Channel,
            new BotGateRequest(
                BotGates.Output, run.BotId, DataClass: cast.Binding.DataClass, Text: answer, CitationCount: cited.Length,
                ChannelId: run.ChannelId.Value),
            ct);
        if (!BotRuntimeGates.Passes(decision))
        {
            return Verdict.Fail(BotRuntimeErrors.PolicyDenied);
        }

        try
        {
            Settle(run, new Verdict(BotRunStates.Completed));
            return await ledger.LeaveAsync(run, () => messenger.AnswerAsync(run, cast.Bot.PrincipalUserId, answer, cited, ct), ct)
                ? null
                : Verdict.Cancel();
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or ArgumentException or InvalidOperationException { InnerException: null })
        {
            // The writer refused the bot's message: trying again would be refused again. With an inner exception it is the
            // database that failed, and the answer, already paid for, goes out on the next pass.
            logger.LogWarning("Bot run {RunId} answer refused: {Reason}", run.Id, ex.Message);
            await ledger.ResetAsync();
            return Verdict.Fail(BotRuntimeErrors.ReplyDenied);
        }
    }

    private async Task LeaveAsync(BotConversationRun run, Verdict verdict, CancellationToken ct)
    {
        if (verdict is { Status: BotRunStates.Queued, Spent: true } && run.Attempts >= MaxAttempts)
        {
            verdict = Verdict.Fail(verdict.Error ?? BotRuntimeErrors.Crashed);
        }

        if (BotRuntimePolicies.IsTerminal(verdict.Status) && await LeftUnansweredAsync(run, ct))
        {
            run.Acted = true;
            verdict = verdict.Status == BotRunStates.Cancelled ? verdict : Verdict.Fail(BotRuntimeErrors.ActionUnconfirmed);
        }

        Settle(run, verdict);
        if (Notice(run) is { } notice)
        {
            try
            {
                var left = await ledger.LeaveAsync(
                    run,
                    async () =>
                    {
                        // The same rule as an answer: nothing is said to a place or about a question that is gone.
                        if ((await CastAsync(run, ct)).Cast is { } cast)
                        {
                            await messenger.NoticeAsync(run, cast.Bot.PrincipalUserId, notice.Kind, notice.Text, ct);
                        }
                    },
                    ct);
                if (left)
                {
                    return;
                }
            }
            catch (Exception ex) when (ex is not (OperationCanceledException or BotRunLostException))
            {
                // Saying it is a courtesy; the state is not.
                logger.LogWarning("Bot run {RunId} notice not posted: {Type}", run.Id, ex.GetType().Name);
                await ledger.ResetAsync();
            }
        }

        if (!await ledger.LeaveAsync(run, null, ct))
        {
            // The person gave up while the pass was ending: that is how it ends, and nobody needs a word about it.
            run.Acted |= await LeftUnansweredAsync(run, ct);
            Settle(run, Verdict.Cancel());
            await ledger.LeaveAsync(run, null, ct);
        }
    }

    /// <summary>
    /// The approval of a write is spent before the call goes out. A run that ends still holding a spent one, because the pass that
    /// made the call died or the answer was lost, may have acted, and nobody can say.
    /// </summary>
    private async Task<bool> LeftUnansweredAsync(BotConversationRun run, CancellationToken ct)
    {
        if (run.PendingApprovalId is not { } id)
        {
            return false;
        }

        await ledger.EnterAsync(run.TenantId, ct);
        return await db.BotApprovalRequests.AsNoTracking().AnyAsync(x => x.Id == id && x.Status == BotApprovalStatuses.Consumed, ct);
    }

    private void Settle(BotConversationRun run, Verdict verdict)
    {
        var now = clock.UtcNow;
        run.Status = verdict.Status;
        run.ErrorCode = verdict.Error;
        run.StopReason = BotRuntimePolicies.StopReasonOf(verdict.Status, verdict.Error);

        // The run itself may go on after a write, because it knows what it did. A person asking again would repeat it.
        run.Retryable = verdict.Error is { } error && BotRuntimePolicies.IsRetryable(error)
            && !(run.Acted && BotRuntimePolicies.IsTerminal(verdict.Status));
        run.LeaseUntil = null;
        switch (verdict.Status)
        {
            case BotRunStates.Queued:
                run.LeaseUntil = now + (verdict.Delay ?? BotRuntimePolicies.RetryDelay(run.Attempts));
                run.Attempts -= verdict.Spent ? 0 : 1;
                break;
            case BotRunStates.WaitingApproval:
                // The person's time is not the run's: once decided, it has a whole deadline ahead again.
                var resumeBy = (verdict.WaitUntil ?? now).AddMinutes(Math.Max(1, options.Value.RunTtlMinutes));
                run.ExpiresAt = resumeBy > run.ExpiresAt ? resumeBy : run.ExpiresAt;
                run.Attempts = 0;
                break;
        }
    }

    /// <summary>
    /// A question written in the conversation deserves a word when there is no answer yet. In the panel the person already
    /// follows the state there.
    /// </summary>
    private static (string Kind, Func<string?, string> Text)? Notice(BotConversationRun run)
    {
        if (run.Trigger == BotRuntimeTriggers.Ask || run.TriggerMessageId is null)
        {
            return null;
        }

        if (run.Status == BotRunStates.WaitingApproval)
        {
            var tool = JsonSerializer.Deserialize<BotToolRequest>(run.PendingToolJson!, BotRuntimePolicies.JsonOptions)!.Tool;
            return ($"approval:{run.ToolCalls}", locale => BotMessageCopy.WaitingApproval(locale, tool));
        }

        return run.Status is BotRunStates.Failed or BotRunStates.Expired && BotMessageCopy.Failure(null, run.ErrorCode) is not null
            ? ("failure", locale => BotMessageCopy.Failure(locale, run.ErrorCode, run.Acted)!)
            : null;
    }

    /// <summary>The attempt limit is about getting nowhere, so a step that got somewhere starts the count again.</summary>
    private static void Progressed(BotConversationRun run) => run.Attempts = 1;

    private sealed record Cast(
        Workspace Workspace, AiBotDefinition Bot, AiBotVersion Version, AiModelBinding Binding, BotRunPlace Place);

    /// <summary>What one step works with, as it was read when the step began.</summary>
    private sealed record Work(
        BotConversationRun Run, Cast Cast, BotModelSession Session, BotRunLimits Limits, IReadOnlyList<BotGrantedTool> Catalog,
        string Question, BotRunProgress Progress);

    /// <summary>Where a pass leaves the run and why.</summary>
    /// <param name="Spent">Whether going back to the queue counts as a failed attempt.</param>
    private sealed record Verdict(
        string Status, string? Error = null, bool Spent = true, TimeSpan? Delay = null, DateTimeOffset? WaitUntil = null)
    {
        public static Verdict Fail(string error) => new(BotRunStates.Failed, error);

        public static Verdict Expire(string error) => new(BotRunStates.Expired, error);

        public static Verdict Cancel(string? error = null) => new(BotRunStates.Cancelled, error);

        public static Verdict Wait(DateTimeOffset? until) => new(BotRunStates.WaitingApproval, WaitUntil: until);

        public static Verdict Retry(string error) => new(BotRunStates.Queued, error);

        public static Verdict Later(TimeSpan delay) => new(BotRunStates.Queued, Spent: false, Delay: delay);
    }
}
