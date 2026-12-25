using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.Conversations;
using VibeChat.BuildingBlocks;
using VibeChat.Integrations;
using VibeChat.Messaging;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

public sealed record BotRuntimeResult(int Status, string? Error, object? Body);

/// <summary>Picks the completion provider for a run. A seam so tests can script the model.</summary>
public interface IBotModelSelector
{
    IAiCompletionProvider? Select(EffectiveAiRuntime runtime);
}

public sealed class DefaultBotModelSelector(OpenRouterAiProvider openRouter) : IBotModelSelector
{
    public IAiCompletionProvider? Select(EffectiveAiRuntime runtime) => WorkspaceAiRuntime.SelectProvider(openRouter, runtime);
}

/// <summary>
/// B-161: creates conversational runs and drives them through a durable state machine.
/// No run executes inside the request that created it; the Worker claims queued runs.
/// </summary>
public sealed class BotRuntimeService(
    VibeChatDbContext db,
    ITenantContext tenant,
    IClock clock,
    IOptions<BotRuntimeOptions> options,
    IOptions<BotGuardrailOptions> guardrails,
    IBotPolicyEvaluator policy,
    BotKnowledgeService knowledge,
    McpServerService mcp,
    IMessageWriter messages,
    AiSettingsResolver aiSettings,
    IBotModelSelector models,
    ILogger<BotRuntimeService> logger)
{
    private const string JobRole = "botruntime";

    private BotRuntimeOptions Options => options.Value;

    public async Task<BotRuntimeResult> CreateAsync(
        Workspace workspace, UserId actor, Guid botId, BotRunRequest request, string idempotencyKey, CancellationToken ct)
    {
        if (!Options.Enabled)
        {
            return Fail(404, BotRuntimeErrors.Disabled);
        }

        if (BotRuntimePolicies.RequestError(request, Options, out var trigger) is { } invalid)
        {
            return Fail(400, invalid);
        }

        await PrepareAsync(workspace.TenantId, ct);
        var bot = await db.AiBotDefinitions.AsNoTracking()
            .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.Id == botId, ct);
        if (bot is null)
        {
            return Fail(404, BotRuntimeErrors.NotFound);
        }

        if (AiBotCatalogPolicies.InvocationBlock(bot.Status, bot.ActiveVersionNumber) is { } blocked || bot.ActiveVersionNumber is null)
        {
            return Fail(409, BotRuntimeErrors.NotInvocable);
        }

        // The version is frozen here; a publish after this point never changes what this run does.
        var versionNumber = bot.ActiveVersionNumber.Value;
        var key = BotRuntimePolicies.DeriveKey(botId, versionNumber, idempotencyKey);
        var hash = BotRuntimePolicies.RequestHashOf(botId, request, trigger);
        var existing = await db.BotConversationRuns.AsNoTracking()
            .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.IdempotencyKey == key, ct);
        if (existing is not null)
        {
            return existing.RequestHash == hash && existing.ActorUserId == actor
                ? Ok(200, Detail(existing))
                : Fail(409, BotRuntimeErrors.IdempotencyConflict);
        }

        var channelId = new ChannelId(request.ChannelId);
        var channel = await db.Channels.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == channelId && x.WorkspaceId == workspace.Id, ct);
        var member = channel is not null && await db.ChannelMembers.AsNoTracking()
            .AnyAsync(x => x.ChannelId == channelId && x.UserId == actor && x.LeftAt == null, ct);
        if (channel is null || !member || actor == bot.PrincipalUserId)
        {
            return Fail(403, BotRuntimeErrors.ChannelDenied);
        }

        if (channel.Type == ChannelType.ConfidentialE2ee)
        {
            return Fail(409, BotRuntimeErrors.Confidential);
        }

        if (!await InScopeAsync(bot, versionNumber, channel, ct))
        {
            return Fail(403, BotRuntimeErrors.ChannelDenied);
        }

        var depth = 0;
        if (request.TriggerMessageId is { } triggerId)
        {
            var parent = await db.BotConversationRuns.AsNoTracking()
                .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.ResultMessageId == triggerId, ct);
            var triggerMessage = await db.Messages.AsNoTracking()
                .Where(x => x.Id == new MessageId(triggerId) && x.ConversationId == channelId)
                .Select(x => new { x.AuthorId })
                .FirstOrDefaultAsync(ct);
            if (triggerMessage is null)
            {
                return Fail(400, BotRuntimeErrors.Invalid);
            }

            // A bot message is data for a person to act on, never a trigger by itself.
            var botAuthored = parent is not null
                || await db.AiBotDefinitions.AsNoTracking().AnyAsync(x => x.PrincipalUserId == triggerMessage.AuthorId, ct);
            if (botAuthored)
            {
                depth = (parent?.Depth ?? Options.MaxDepth) + 1;
            }
        }

        if (BotRuntimePolicies.LoopBlocked(depth, Options.MaxDepth))
        {
            return Fail(409, BotRuntimeErrors.Loop);
        }

        var active = await db.BotConversationRuns.AsNoTracking()
            .Where(x => x.WorkspaceId == workspace.Id && BotRunStates.Active.Contains(x.Status))
            .Select(x => new { x.ActorUserId, x.BotId })
            .ToListAsync(ct);
        if (BotRuntimePolicies.ConcurrencyBlock(
                active.Count(x => x.ActorUserId == actor), active.Count(x => x.BotId == botId), active.Count, Options) is { } busy)
        {
            return Fail(429, busy);
        }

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
            Trigger = trigger,
            TriggerMessageId = request.TriggerMessageId,
            Question = request.Question!.Trim(),
            ContextMessages = request.ContextMessages,
            Status = BotRunStates.Queued,
            Depth = depth,
            CorrelationId = Guid.NewGuid(),
            CausationId = request.TriggerMessageId,
            IdempotencyKey = key,
            RequestHash = hash,
            CreatedAt = now,
            UpdatedAt = now,
            ExpiresAt = now.AddMinutes(Math.Max(1, Options.RunTtlMinutes))
        };
        db.BotConversationRuns.Add(run);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Two identical requests raced: the loser adopts the winner instead of creating a second run.
            db.Entry(run).State = EntityState.Detached;
            await RollbackAsync();
            await PrepareAsync(workspace.TenantId, ct);
            var winner = await db.BotConversationRuns.AsNoTracking()
                .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.IdempotencyKey == key, ct);
            return winner is not null && winner.RequestHash == hash
                ? Ok(200, Detail(winner))
                : Fail(409, BotRuntimeErrors.IdempotencyConflict);
        }

        await RlsSession.CommitAsync(db, ct);
        return Ok(202, Detail(run));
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
        var run = await db.BotConversationRuns
            .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.BotId == botId && x.Id == runId, ct);
        if (run is null || run.ActorUserId != actor)
        {
            return Fail(404, BotRuntimeErrors.NotFound);
        }

        if (BotRuntimePolicies.IsTerminal(run.Status))
        {
            return Fail(409, BotRuntimeErrors.AlreadyFinished);
        }

        var now = clock.UtcNow;
        run.CancelRequested = true;
        run.UpdatedAt = now;
        if (run.Status is BotRunStates.Queued or BotRunStates.WaitingApproval)
        {
            Finish(run, BotRunStates.Cancelled, BotAuditStopReasons.Cancelled, null, now);
        }

        await db.SaveChangesAsync(ct);
        await RlsSession.CommitAsync(db, ct);
        return Ok(200, Detail(run));
    }

    /// <summary>Worker entry: claims due runs across tenants and advances each one inside its own tenant scope.</summary>
    public async Task<int> ProcessBatchAsync(CancellationToken ct)
    {
        if (!Options.Enabled)
        {
            return 0;
        }

        tenant.SetJobRole(JobRole);
        tenant.SetTenant(TenantId.Empty);
        await RlsSession.EnsureAppliedAsync(db, tenant, ct);
        var now = clock.UtcNow;
        var due = await db.BotConversationRuns.IgnoreQueryFilters().AsNoTracking()
            .Where(x => (x.Status == BotRunStates.Queued || x.Status == BotRunStates.Running || x.Status == BotRunStates.WaitingApproval)
                && (x.LeaseUntil == null || x.LeaseUntil <= now))
            .OrderBy(x => x.CreatedAt)
            .Take(Math.Max(1, Options.BatchSize))
            .Select(x => new { x.Id, x.TenantId })
            .ToListAsync(ct);
        await RlsSession.CommitAsync(db, ct);
        var handled = 0;
        foreach (var item in due)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                await AdvanceAsync(item.TenantId, item.Id, ct);
                handled++;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Bot run {RunId} step failed", item.Id);
                await RollbackAsync();
                db.ChangeTracker.Clear();
                await FailCrashedAsync(item.TenantId, item.Id, ct);
            }
        }

        return handled;
    }

    private async Task AdvanceAsync(TenantId tenantId, Guid runId, CancellationToken ct)
    {
        tenant.SetJobRole(null);
        await PrepareAsync(tenantId, ct);
        var now = clock.UtcNow;
        var run = await db.BotConversationRuns.FirstOrDefaultAsync(x => x.Id == runId, ct);
        if (run is null || BotRuntimePolicies.IsTerminal(run.Status) || (run.LeaseUntil is { } lease && lease > now))
        {
            await RlsSession.CommitAsync(db, ct);
            return;
        }

        if (run.CancelRequested)
        {
            Finish(run, BotRunStates.Cancelled, BotAuditStopReasons.Cancelled, null, now);
            await SaveAsync(ct);
            return;
        }

        if (BotRuntimePolicies.Expired(now, run.ExpiresAt))
        {
            Finish(run, BotRunStates.Expired, BotAuditStopReasons.Timeout, BotRuntimeErrors.Timeout, now);
            await SaveAsync(ct);
            return;
        }

        if (run.Attempts >= Math.Max(1, Options.MaxAttempts))
        {
            Finish(run, BotRunStates.Failed, BotAuditStopReasons.Error, BotRuntimeErrors.Crashed, now);
            await SaveAsync(ct);
            return;
        }

        var resuming = run.Status == BotRunStates.WaitingApproval;
        if (resuming)
        {
            // Waiting is not an attempt: the approval decides whether the run moves, and it can expire.
            var approval = await db.BotApprovalRequests.AsNoTracking().FirstOrDefaultAsync(x => x.Id == run.PendingApprovalId, ct);
            if (approval is null || approval.Status == BotApprovalStatuses.Denied)
            {
                Finish(run, BotRunStates.Failed, BotAuditStopReasons.PolicyDenied, BotRuntimeErrors.ApprovalDenied, now);
                await SaveAsync(ct);
                return;
            }

            if (approval.Status == BotApprovalStatuses.Pending)
            {
                if (now >= approval.ExpiresAt)
                {
                    Finish(run, BotRunStates.Expired, BotAuditStopReasons.Timeout, BotRuntimeErrors.ApprovalExpired, now);
                }
                else
                {
                    run.LeaseUntil = now.AddSeconds(5);
                    run.UpdatedAt = now;
                }

                await SaveAsync(ct);
                return;
            }
        }

        // Claim: the attempt is recorded before any work, so a crash always consumes one.
        run.Status = BotRunStates.Running;
        run.Attempts += 1;
        run.LeaseUntil = now.AddSeconds(Math.Max(10, Options.LeaseSeconds));
        run.UpdatedAt = now;
        run.ResultMessageId ??= Guid.NewGuid();
        await SaveAsync(ct);

        await PrepareAsync(tenantId, ct);
        run = await db.BotConversationRuns.FirstAsync(x => x.Id == runId, ct);
        var outcome = await ExecuteAsync(run, resuming, ct);
        await PrepareAsync(tenantId, ct);
        run = await db.BotConversationRuns.FirstAsync(x => x.Id == runId, ct);
        if (run.CancelRequested && !BotRuntimePolicies.IsTerminal(run.Status) && outcome.State != BotRunStates.Completed)
        {
            outcome = outcome with { State = BotRunStates.Cancelled, Stop = BotAuditStopReasons.Cancelled, Error = null };
        }

        Apply(run, outcome, clock.UtcNow);
        await SaveAsync(ct);
    }

    private async Task<RunOutcome> ExecuteAsync(BotConversationRun run, bool resuming, CancellationToken ct)
    {
        var workspace = await db.Workspaces.AsNoTracking().FirstOrDefaultAsync(x => x.Id == run.WorkspaceId, ct);
        var bot = await db.AiBotDefinitions.AsNoTracking().FirstOrDefaultAsync(x => x.Id == run.BotId, ct);
        var version = await db.AiBotVersions.AsNoTracking()
            .FirstOrDefaultAsync(x => x.BotId == run.BotId && x.VersionNumber == run.BotVersionNumber, ct);
        var binding = await db.AiModelBindings.AsNoTracking()
            .FirstOrDefaultAsync(x => x.BotId == run.BotId && x.VersionNumber == run.BotVersionNumber, ct);
        if (workspace is null || bot is null || version is null || binding is null)
        {
            return RunOutcome.Fail(BotRuntimeErrors.AccessRevoked, BotAuditStopReasons.PolicyDenied);
        }

        // Authority is re-read on every step: a disabled bot or a member who left ends the run here.
        var channel = await db.Channels.AsNoTracking().FirstOrDefaultAsync(x => x.Id == run.ChannelId, ct);
        var stillMember = await db.ChannelMembers.AsNoTracking()
            .AnyAsync(x => x.ChannelId == run.ChannelId && x.UserId == run.ActorUserId && x.LeftAt == null, ct);
        if (bot.Status != AiBotStatus.Published || channel is null || !stillMember
            || !await InScopeAsync(bot, run.BotVersionNumber, channel, ct))
        {
            return RunOutcome.Cancel(BotRuntimeErrors.AccessRevoked);
        }

        if (channel.Type == ChannelType.ConfidentialE2ee)
        {
            return RunOutcome.Fail(BotRuntimeErrors.Confidential, BotAuditStopReasons.PolicyDenied);
        }

        var runtime = await aiSettings.ResolveAsync(run.TenantId, run.WorkspaceId, ct);
        var provider = runtime.ProcessEnabled && runtime.WorkspaceEnabled ? models.Select(runtime) : null;
        if (provider is null || string.Equals(runtime.ApiKeySource, "unavailable", StringComparison.Ordinal))
        {
            return RunOutcome.Fail(BotRuntimeErrors.ProviderUnavailable, BotAuditStopReasons.Fallback);
        }

        var gateUsage = new BotUsage(Turns: run.Turns, ToolCalls: run.ToolCalls, DurationMs: (int)Math.Min(int.MaxValue, (clock.UtcNow - run.CreatedAt).TotalMilliseconds));
        BotGateDecision? input = null;
        if (guardrails.Value.Enabled)
        {
            input = await policy.EvaluateAsync(run.TenantId, run.WorkspaceId, new BotGateRequest(
                BotGates.Input, run.BotId, Provider: binding.Provider, Model: binding.ModelId, Text: run.Question,
                DataClass: binding.DataClass, ChannelId: run.ChannelId.Value, Usage: gateUsage), ct);
            if (input.Denied)
            {
                return RunOutcome.Fail(BotRuntimeErrors.PolicyDenied, BotAuditStopReasons.PolicyDenied);
            }
        }

        var state = RunState.Read(run);
        var citations = new List<BotCitation>();
        var denied = 0;
        if (version.KnowledgeGrantIds.Length > 0)
        {
            (citations, denied) = await RetrieveAsync(workspace, run, ct);
            if (guardrails.Value.Enabled && citations.Count > 0)
            {
                // Each source passes the Context gate on its own; a denied one is dropped, never summarised.
                var allowed = new List<BotCitation>();
                foreach (var citation in citations)
                {
                    var verdict = await policy.EvaluateAsync(run.TenantId, run.WorkspaceId, new BotGateRequest(
                        BotGates.Context, run.BotId, Source: citation.SourceId.ToString(), DataClass: binding.DataClass,
                        ChannelId: run.ChannelId.Value, Usage: gateUsage), ct);
                    if (verdict.Denied)
                    {
                        denied++;
                    }
                    else
                    {
                        allowed.Add(citation);
                    }
                }

                citations = allowed;
            }
        }

        var context = await ContextAsync(run, channel, ct);
        var skills = await SkillsAsync(version, ct);
        var tools = await ToolCatalogAsync(run, version, ct);
        var dataClass = binding.DataClass;
        var (system, user) = BotRuntimePolicies.Compose(
            version.SystemPrompt, skills, citations, context, run.Question, tools.Select(x => x.Name).ToArray());
        if (state.Transcript.Count > 0)
        {
            user += "\n" + string.Join("\n", state.Transcript);
        }

        var maxTurns = Math.Max(1, version.MaxTurns);
        var promptTokens = run.PromptTokens;
        var completionTokens = run.CompletionTokens;
        var usedTools = run.ToolsUsed.ToList();
        var turns = run.Turns;
        var toolCalls = run.ToolCalls;
        var pending = state.Pending;
        string? answer = null;

        if (resuming && pending is not null)
        {
            var resumed = await CallToolAsync(workspace, run, tools, pending, toolCalls, dataClass, ct);
            if (resumed.Waiting)
            {
                return RunOutcome.Wait(resumed.ApprovalId, JsonSerializer.Serialize(pending, BotRuntimePolicies.JsonOptions), toolCalls, turns, usedTools);
            }

            if (resumed.Error is not null)
            {
                return RunOutcome.Fail(resumed.Error, BotAuditStopReasons.ToolError);
            }

            toolCalls++;
            usedTools.Add(pending.Tool);
            user += $"\n<tool name=\"{pending.Tool}\">{resumed.Text}</tool>";
            pending = null;
        }

        while (answer is null)
        {
            if (BotRuntimePolicies.HitsBudget(turns, toolCalls, promptTokens, completionTokens, maxTurns, 5, version.MaxInputTokens + version.MaxOutputTokens))
            {
                return RunOutcome.Fail(BotRuntimeErrors.Budget, BotAuditStopReasons.Budget);
            }

            if (clock.UtcNow >= run.ExpiresAt || (clock.UtcNow - run.CreatedAt).TotalMilliseconds > Math.Max(1000, binding.TimeoutMs) * Math.Max(1, maxTurns))
            {
                return RunOutcome.Fail(BotRuntimeErrors.Timeout, BotAuditStopReasons.Timeout, retryable: true);
            }

            AiCompletionResponse response;
            try
            {
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
                timeout.CancelAfter(Math.Max(1000, binding.TimeoutMs));
                response = await provider.CompleteAsync(new AiCompletionRequest(system, user, runtime.ApiKey, runtime.OpenRouterBaseUrl), timeout.Token);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                logger.LogWarning("Bot run {RunId} provider call failed: {Type}", run.Id, ex.GetType().Name);
                return RunOutcome.Fail(BotRuntimeErrors.ProviderUnavailable, BotAuditStopReasons.Fallback, retryable: true);
            }

            turns++;
            promptTokens += response.PromptTokens;
            completionTokens += response.CompletionTokens;
            if (OpenRouterFailed(provider, response))
            {
                return RunOutcome.Fail(BotRuntimeErrors.ProviderUnavailable, BotAuditStopReasons.Fallback, retryable: true);
            }

            var request = tools.Count > 0 ? BotRuntimePolicies.ParseToolRequest(response.Text) : null;
            if (request is null)
            {
                answer = response.Text;
                break;
            }

            var step = await CallToolAsync(workspace, run, tools, request, toolCalls, dataClass, ct);
            if (step.Waiting)
            {
                return RunOutcome.Wait(step.ApprovalId, JsonSerializer.Serialize(request, BotRuntimePolicies.JsonOptions), toolCalls, turns, usedTools);
            }

            if (step.Error is not null)
            {
                return RunOutcome.Fail(step.Error, BotAuditStopReasons.ToolError);
            }

            toolCalls++;
            usedTools.Add(request.Tool);
            user += $"\n<tool name=\"{request.Tool}\">{step.Text}</tool>";
        }

        if (guardrails.Value.Enabled)
        {
            var output = await policy.EvaluateAsync(run.TenantId, run.WorkspaceId, new BotGateRequest(
                BotGates.Output, run.BotId, DataClass: binding.DataClass, Text: answer, CitationCount: citations.Count, ChannelId: run.ChannelId.Value,
                Usage: gateUsage with { Turns = turns, ToolCalls = toolCalls }), ct);
            if (output.Denied)
            {
                return RunOutcome.Fail(BotRuntimeErrors.PolicyDenied, BotAuditStopReasons.PolicyDenied);
            }
        }

        // Revalidate once more right before the durable effect.
        var memberNow = await db.ChannelMembers.AsNoTracking()
            .AnyAsync(x => x.ChannelId == run.ChannelId && x.UserId == run.ActorUserId && x.LeftAt == null, ct);
        var botNow = await db.AiBotDefinitions.AsNoTracking().FirstOrDefaultAsync(x => x.Id == run.BotId, ct);
        if (!memberNow || botNow?.Status != AiBotStatus.Published)
        {
            return RunOutcome.Cancel(BotRuntimeErrors.AccessRevoked);
        }

        // Only what the answer can honestly lean on is cited, and only when retrieval found something.
        var cited = citations.Take(3).ToArray();
        var body = BotRuntimePolicies.FinalBody(answer ?? string.Empty, cited, usedTools.Distinct().ToArray());
        var sent = await SendAsync(run, bot, body, ct);
        if (sent is not null)
        {
            return RunOutcome.Fail(sent, BotAuditStopReasons.Error);
        }

        return new RunOutcome(
            BotRunStates.Completed, BotAuditStopReasons.Completed, null, false, null, null, promptTokens, completionTokens,
            turns, toolCalls, [.. usedTools], JsonSerializer.Serialize(cited, BotRuntimePolicies.JsonOptions), denied);
    }

    private async Task<string?> SendAsync(BotConversationRun run, AiBotDefinition bot, string body, CancellationToken ct)
    {
        var previousUser = tenant.HasUser ? tenant.UserId : UserId.Empty;
        try
        {
            // Stable message id + idempotency key: a retry after a crash returns the same message instead of a second one.
            await messages.SendAsync(new SendMessageCommand(
                run.TenantId,
                bot.PrincipalUserId,
                run.ChannelId,
                new MessageId(run.ResultMessageId ?? Guid.NewGuid()),
                BotRuntimePolicies.MessageKey(run.Id),
                body,
                run.TriggerMessageId is { } trigger ? new MessageId(trigger) : null,
                null,
                null,
                AuthorIsBot: true), ct);
            return null;
        }
        catch (UnauthorizedAccessException)
        {
            return BotRuntimeErrors.ReplyDenied;
        }
        finally
        {
            tenant.SetTenant(run.TenantId);
            if (previousUser.Value != Guid.Empty)
            {
                tenant.SetUser(previousUser);
            }
        }
    }

    private async Task<(List<BotCitation> Citations, int Denied)> RetrieveAsync(Workspace workspace, BotConversationRun run, CancellationToken ct)
    {
        try
        {
            var result = await knowledge.RetrieveAsync(workspace, run.BotId, run.Question, ct);
            if (result.Error is not null || result.Body is null)
            {
                return ([], 0);
            }

            var json = JsonSerializer.SerializeToElement(result.Body);
            var list = new List<BotCitation>();
            if (json.TryGetProperty("citations", out var items) && items.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in items.EnumerateArray())
                {
                    list.Add(new BotCitation(
                        item.GetProperty("sourceId").GetGuid(),
                        item.GetProperty("version").GetInt32(),
                        item.GetProperty("chunkId").GetGuid(),
                        item.GetProperty("excerpt").GetString() ?? string.Empty));
                }
            }

            return (list, 0);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Qdrant/index trouble degrades to an answer without sources, never to a broken chat.
            logger.LogWarning("Bot run {RunId} retrieval unavailable: {Type}", run.Id, ex.GetType().Name);
            return ([], 0);
        }
    }

    private async Task<List<string>> ContextAsync(BotConversationRun run, Channel channel, CancellationToken ct)
    {
        if (run.ContextMessages <= 0)
        {
            return [];
        }

        var member = await db.ChannelMembers.AsNoTracking()
            .FirstOrDefaultAsync(x => x.ChannelId == run.ChannelId && x.UserId == run.ActorUserId && x.LeftAt == null, ct);
        var floor = member?.JoinedSeq ?? long.MaxValue;
        var rows = await db.Messages.AsNoTracking()
            .Where(x => x.ConversationId == run.ChannelId && x.DeletedAt == null && x.Sequence > floor)
            .OrderByDescending(x => x.Sequence)
            .Take(run.ContextMessages)
            .Select(x => new { x.Sequence, x.Body, x.AuthorId })
            .ToListAsync(ct);
        return rows.OrderBy(x => x.Sequence).Select(x => $"#{x.Sequence}: {x.Body}").ToList();
    }

    private async Task<List<string>> SkillsAsync(AiBotVersion version, CancellationToken ct)
    {
        if (version.SkillVersionIds.Length == 0)
        {
            return [];
        }

        var rows = await db.AiSkillVersions.AsNoTracking()
            .Where(x => version.SkillVersionIds.Contains(x.Id))
            .ToListAsync(ct);
        return version.SkillVersionIds.Select(id => rows.FirstOrDefault(x => x.Id == id)?.Instructions ?? string.Empty).ToList();
    }

    private async Task<List<ToolRef>> ToolCatalogAsync(BotConversationRun run, AiBotVersion version, CancellationToken ct)
    {
        if (version.McpToolGrantIds.Length == 0)
        {
            return [];
        }

        var grants = await db.BotMcpGrants.AsNoTracking()
            .Where(x => x.BotId == run.BotId && x.RevokedAt == null && version.McpToolGrantIds.Contains(x.Id))
            .Select(x => x.ToolId)
            .ToListAsync(ct);
        var rows = await db.McpTools.AsNoTracking().Where(x => grants.Contains(x.Id)).ToListAsync(ct);
        return rows.Select(x => new ToolRef(x.Name, x.ServerId)).ToList();
    }

    private async Task<ToolStep> CallToolAsync(
        Workspace workspace, BotConversationRun run, IReadOnlyList<ToolRef> tools, BotToolRequest request, int ordinal, string dataClass, CancellationToken ct)
    {
        var tool = tools.FirstOrDefault(x => x.Name == request.Tool);
        if (tool is null)
        {
            return ToolStep.Failed(McpErrors.ToolNotGranted);
        }

        var approvalId = run.PendingApprovalId;
        var call = new McpCallRequest(
            run.BotId, tool.ServerId, tool.Name, request.Arguments, run.ChannelId.Value, run.ActorUserId.Value, dataClass, false, approvalId);
        var key = BotRuntimePolicies.StepKey(run.Id, ordinal);
        var hash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes(request.Arguments.ToJsonString() + (approvalId?.ToString() ?? string.Empty))));
        var result = await mcp.CallAsync(workspace, run.ActorUserId, call, key, hash, ct);
        await PrepareAsync(run.TenantId, ct);
        var body = result.Body is null ? default : JsonSerializer.SerializeToElement(result.Body);
        if (result.Error is null)
        {
            var text = body.ValueKind == JsonValueKind.Object && body.TryGetProperty("text", out var t) && t.ValueKind == JsonValueKind.String
                ? t.GetString() ?? string.Empty
                : string.Empty;
            return ToolStep.Done(BotRuntimePolicies.Clip(text, 4000));
        }

        if (body.ValueKind == JsonValueKind.Object
            && body.TryGetProperty("approvalRequired", out var needs) && needs.ValueKind == JsonValueKind.True
            && body.TryGetProperty("approvalRequestId", out var id) && id.TryGetGuid(out var pendingId))
        {
            var status = body.TryGetProperty("approvalStatus", out var s) ? s.GetString() : null;
            return string.Equals(status, "denied", StringComparison.OrdinalIgnoreCase)
                ? ToolStep.Failed(BotRuntimeErrors.ApprovalDenied)
                : ToolStep.Wait(pendingId);
        }

        return ToolStep.Failed(result.Error);
    }

    private async Task<bool> InScopeAsync(AiBotDefinition bot, int versionNumber, Channel channel, CancellationToken ct)
    {
        var version = await db.AiBotVersions.AsNoTracking().FirstOrDefaultAsync(x => x.BotId == bot.Id && x.VersionNumber == versionNumber, ct);
        if (version is null)
        {
            return false;
        }

        var scoped = await db.AiBotChannelScopes.AsNoTracking()
            .AnyAsync(x => x.BotId == bot.Id && x.VersionNumber == versionNumber && x.ChannelId == channel.Id, ct);
        var isDm = channel.Type is ChannelType.Direct or ChannelType.GroupDm;
        return scoped || (version.AllowDms && isDm);
    }

    private async Task FailCrashedAsync(TenantId tenantId, Guid runId, CancellationToken ct)
    {
        tenant.SetJobRole(null);
        await PrepareAsync(tenantId, ct);
        var run = await db.BotConversationRuns.FirstOrDefaultAsync(x => x.Id == runId, ct);
        if (run is null || BotRuntimePolicies.IsTerminal(run.Status))
        {
            await RlsSession.CommitAsync(db, ct);
            return;
        }

        var now = clock.UtcNow;
        if (run.Attempts >= Math.Max(1, Options.MaxAttempts))
        {
            Finish(run, BotRunStates.Failed, BotAuditStopReasons.Error, BotRuntimeErrors.Crashed, now);
        }
        else
        {
            // Released for a later pass; the lease keeps a crash loop from spinning.
            run.Status = BotRunStates.Queued;
            run.LeaseUntil = now.AddSeconds(Math.Max(10, Options.LeaseSeconds));
            run.UpdatedAt = now;
        }

        await SaveAsync(ct);
    }

    private static bool OpenRouterFailed(IAiCompletionProvider provider, AiCompletionResponse response) =>
        string.Equals(provider.Name, "OpenRouter", StringComparison.OrdinalIgnoreCase)
        && response.Text.Contains("provider is unavailable", StringComparison.OrdinalIgnoreCase);

    private async Task RollbackAsync()
    {
        if (db.Database.CurrentTransaction is { } transaction)
        {
            await transaction.RollbackAsync(CancellationToken.None);
        }
    }

    private async Task PrepareAsync(TenantId tenantId, CancellationToken ct)
    {
        tenant.SetTenant(tenantId);
        await RlsSession.EnsureAppliedAsync(db, tenant, ct);
    }

    private async Task SaveAsync(CancellationToken ct)
    {
        await db.SaveChangesAsync(ct);
        await RlsSession.CommitAsync(db, ct);
    }

    private static void Apply(BotConversationRun run, RunOutcome outcome, DateTimeOffset now)
    {
        run.PromptTokens = outcome.PromptTokens > 0 ? outcome.PromptTokens : run.PromptTokens;
        run.CompletionTokens = outcome.CompletionTokens > 0 ? outcome.CompletionTokens : run.CompletionTokens;
        run.Turns = Math.Max(run.Turns, outcome.Turns);
        run.ToolCalls = Math.Max(run.ToolCalls, outcome.ToolCalls);
        if (outcome.Tools.Length > 0)
        {
            run.ToolsUsed = outcome.Tools;
        }

        if (outcome.State == BotRunStates.WaitingApproval)
        {
            run.Status = BotRunStates.WaitingApproval;
            run.PendingApprovalId = outcome.ApprovalId;
            run.PendingToolJson = outcome.PendingToolJson;
            run.StopReason = null;
            run.LeaseUntil = null;
            run.UpdatedAt = now;
            return;
        }

        if (outcome.State == BotRunStates.Queued)
        {
            run.Status = BotRunStates.Queued;
            run.ErrorCode = outcome.Error;
            run.LeaseUntil = now.AddSeconds(15 * Math.Max(1, run.Attempts));
            run.UpdatedAt = now;
            return;
        }

        run.CitationsJson = outcome.CitationsJson ?? run.CitationsJson;
        run.PendingApprovalId = null;
        run.PendingToolJson = null;
        Finish(run, outcome.State, outcome.Stop, outcome.Error, now);
        run.Retryable = outcome.Retryable;
    }

    private static void Finish(BotConversationRun run, string state, string stop, string? error, DateTimeOffset now)
    {
        run.Status = state;
        run.StopReason = stop;
        run.ErrorCode = error;
        run.LeaseUntil = null;
        run.CompletedAt = now;
        run.UpdatedAt = now;
    }

    private static object Detail(BotConversationRun run) => new
    {
        id = run.Id,
        botId = run.BotId,
        botVersion = run.BotVersionNumber,
        channelId = run.ChannelId.Value,
        trigger = run.Trigger,
        status = run.Status,
        stopReason = run.StopReason,
        error = run.ErrorCode,
        retryable = run.Retryable,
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

    private sealed record ToolRef(string Name, Guid ServerId);

    private sealed record ToolStep(string? Text, string? Error, bool Waiting, Guid? ApprovalId)
    {
        public static ToolStep Done(string text) => new(text, null, false, null);

        public static ToolStep Failed(string error) => new(null, error, false, null);

        public static ToolStep Wait(Guid approvalId) => new(null, null, true, approvalId);
    }

    private sealed record RunState(List<string> Transcript, BotToolRequest? Pending)
    {
        public static RunState Read(BotConversationRun run)
        {
            BotToolRequest? pending = null;
            if (!string.IsNullOrWhiteSpace(run.PendingToolJson))
            {
                pending = BotRuntimePolicies.ParseToolRequest(run.PendingToolJson);
            }

            return new RunState([], pending);
        }
    }

    private sealed record RunOutcome(
        string State,
        string Stop,
        string? Error,
        bool Retryable,
        Guid? ApprovalId,
        string? PendingToolJson,
        int PromptTokens,
        int CompletionTokens,
        int Turns,
        int ToolCalls,
        string[] Tools,
        string? CitationsJson,
        int Denied)
    {
        public static RunOutcome Fail(string error, string stop, bool retryable = false) =>
            retryable && BotRuntimePolicies.IsRetryable(error)
                ? new(BotRunStates.Queued, stop, error, true, null, null, 0, 0, 0, 0, [], null, 0)
                : new(BotRunStates.Failed, stop, error, false, null, null, 0, 0, 0, 0, [], null, 0);

        public static RunOutcome Cancel(string error) =>
            new(BotRunStates.Cancelled, BotAuditStopReasons.Cancelled, error, false, null, null, 0, 0, 0, 0, [], null, 0);

        public static RunOutcome Wait(Guid? approvalId, string pendingToolJson, int toolCalls, int turns, List<string> tools) =>
            new(BotRunStates.WaitingApproval, BotAuditStopReasons.Started, null, false, approvalId, pendingToolJson, 0, 0, turns, toolCalls, [.. tools], null, 0);
    }
}

/// <summary>Worker host: polls for due runs, honouring the HA job gate so only one node advances them.</summary>
public sealed class BotRuntimeDispatcher(
    IServiceScopeFactory scopes,
    HaJobGate jobs,
    ILogger<BotRuntimeDispatcher> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            if (!await jobs.WaitTurnAsync(stoppingToken))
            {
                continue;
            }

            try
            {
                using var scope = scopes.CreateScope();
                var service = scope.ServiceProvider.GetRequiredService<BotRuntimeService>();
                await service.ProcessBatchAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Bot runtime batch failed");
            }

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }
}
