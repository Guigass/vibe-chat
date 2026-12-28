using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using VibeChat.AI;
using VibeChat.Administration;
using VibeChat.BuildingBlocks;
using VibeChat.Infrastructure.Compliance;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

/// <summary>Picks the completion provider for a run. A seam so tests can script the model.</summary>
public interface IBotModelSelector
{
    /// <summary>The provider the version is bound to, or null when this workspace cannot use it now.</summary>
    IAiCompletionProvider? Select(EffectiveAiRuntime runtime, string boundProvider);
}

public sealed class DefaultBotModelSelector(OpenRouterAiProvider openRouter) : IBotModelSelector
{
    public IAiCompletionProvider? Select(EffectiveAiRuntime runtime, string boundProvider) => boundProvider.ToLowerInvariant() switch
    {
        "mock" => new MockAiProvider(),
        "openrouter" => WorkspaceAiRuntime.SelectProvider(openRouter, runtime with { Provider = "OpenRouter" }),

        // "none" was the only choice before a version could name its provider: it follows the workspace.
        "none" or "" => WorkspaceAiRuntime.SelectProvider(openRouter, runtime),
        _ => null
    };
}

/// <param name="Models">What to ask for, in order: the bound model and its fallback. A null name is the provider's default.</param>
public sealed record BotModelSession(
    IAiCompletionProvider Provider, EffectiveAiRuntime Runtime, AiSampling Sampling, TimeSpan Timeout, IReadOnlyList<string?> Models)
{
    public bool Paid => !string.Equals(Provider.Name, "Mock", StringComparison.OrdinalIgnoreCase);
}

/// <summary>
/// The paid part of a run, and of an evaluation (B-162): which provider answers, what every call costs and when there is no money left.
/// </summary>
public sealed class BotRuntimeModel(
    VibeChatDbContext db,
    IClock clock,
    AiSettingsResolver aiSettings,
    IBotModelSelector selector,
    DelegatedAdminService quotas,
    ILogger<BotRuntimeModel> logger)
{
    public async Task<BotModelSession?> OpenAsync(BotConversationRun run, AiBotVersion version, AiModelBinding binding, CancellationToken ct)
    {
        var runtime = await aiSettings.ResolveAsync(run.TenantId, run.WorkspaceId, ct);
        return runtime.ProcessEnabled && runtime.WorkspaceEnabled
            ? Open(
                runtime, binding.Provider, binding.ModelId, binding.FallbackModelId,
                BotPrompts.SamplingOf(binding.ParametersJson, binding.MaxTokens, version.MaxOutputTokens), binding.TimeoutMs)
            : null;
    }

    /// <summary>
    /// The model that would answer for a version, to evaluate it. A free one needs no AI turned on: a bot can be prepared before that.
    /// </summary>
    public async Task<BotModelSession?> OpenAsync(Workspace workspace, AiBotSnapshot version, CancellationToken ct)
    {
        var runtime = await aiSettings.ResolveAsync(workspace.TenantId, workspace.Id, ct);
        var session = Open(
            runtime, version.Provider, version.ModelId, version.FallbackModelId,
            BotPrompts.SamplingOf(version.ParametersJson, version.MaxTokens, version.MaxOutputTokens), version.TimeoutMs);
        return session is { Paid: true } && !(runtime.ProcessEnabled && runtime.WorkspaceEnabled) ? null : session;
    }

    private BotModelSession? Open(
        EffectiveAiRuntime runtime, string boundProvider, string? modelId, string? fallbackModelId, AiSampling sampling, int timeoutMs)
    {
        if (selector.Select(runtime, boundProvider) is not { } provider)
        {
            return null;
        }

        var models = new[] { Named(modelId), Named(fallbackModelId) };
        return new BotModelSession(
            provider,
            runtime,
            sampling,
            TimeSpan.FromMilliseconds(Math.Max(1000, timeoutMs)),
            models[1] is null || models[1] == models[0] ? [models[0]] : models);
    }

    /// <summary>What this bot spent in the last 24 hours, answering people and being evaluated: the daily budget is one.</summary>
    public async Task<decimal> SpentAsync(Guid botId, CancellationToken ct)
    {
        var since = clock.UtcNow.AddDays(-1);
        return await db.BotConversationRuns.AsNoTracking()
                .Where(x => x.BotId == botId && x.CreatedAt >= since)
                .SumAsync(x => x.CostUsd, ct)
            + await db.BotEvalRuns.AsNoTracking()
                .Where(x => x.BotId == botId && x.CreatedAt >= since)
                .SumAsync(x => x.CostUsd, ct);
    }

    /// <summary>Asked before every call. The bot's own budget holds for a provider that charges; the workspace quota always does.</summary>
    public async Task<bool> MaySpendAsync(
        TenantId tenantId, WorkspaceId workspaceId, Guid botId, BotModelSession session, BotRunLimits limits, CancellationToken ct) =>
        !limits.OutOfMoney(session.Paid, session.Paid ? await SpentAsync(botId, ct) : 0m)
        && (await quotas.TryConsumeAsync(tenantId, workspaceId, DelegatedResources.AiBudget, 1, ct)).Allowed;

    /// <summary>One call. Null when nothing came back; a response marked as failed may still have cost money.</summary>
    public async Task<AiCompletionResponse?> AskAsync(
        Guid runId, BotModelSession session, string? model, BotPromptText prompt, CancellationToken ct)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(session.Timeout);
            return await session.Provider.CompleteAsync(
                new AiCompletionRequest(
                    prompt.System, prompt.User, session.Runtime.ApiKey, session.Runtime.OpenRouterBaseUrl,
                    model, session.Sampling, BotMessageCopy.MaxBodyChars),
                timeout.Token);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            // Never the message: a provider error can carry the prompt or the key.
            logger.LogWarning("Bot run {RunId} provider call failed: {Type}", runId, ex.GetType().Name);
            return null;
        }
    }

    /// <summary>Adds the call to the run and to the workspace's AI usage. The caller saves both together.</summary>
    public void Account(BotConversationRun run, BotModelSession session, AiCompletionResponse response)
    {
        if (!Record(run.TenantId, run.WorkspaceId, session, response))
        {
            return;
        }

        run.PromptTokens += response.PromptTokens;
        run.CompletionTokens += response.CompletionTokens;
        run.CostUsd += response.CostUsd ?? 0m;
    }

    /// <summary>Adds the call to the workspace's AI usage. The caller saves. False when nothing was used.</summary>
    public bool Record(TenantId tenantId, WorkspaceId workspaceId, BotModelSession session, AiCompletionResponse response)
    {
        var cost = response.CostUsd ?? 0m;
        if (response.Failed && cost == 0m)
        {
            return false;
        }

        db.AiUsageRecords.Add(new AiUsageRecord
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            WorkspaceId = workspaceId,
            Provider = session.Provider.Name,
            PromptTokens = response.PromptTokens,
            CompletionTokens = response.CompletionTokens,
            CostUsd = cost,
            LatencyMs = response.LatencyMs,
            CreatedAt = clock.UtcNow
        });
        return true;
    }

    private static string? Named(string? model) =>
        string.IsNullOrWhiteSpace(model) || string.Equals(model, "none", StringComparison.OrdinalIgnoreCase) ? null : model.Trim();
}
