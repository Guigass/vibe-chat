using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using VibeChat.AI;
using VibeChat.Administration;
using VibeChat.BuildingBlocks;
using VibeChat.Infrastructure.Compliance;
using VibeChat.SharedKernel;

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

/// <summary>The paid part of a run: which provider answers, what every call costs and when there is no money left.</summary>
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
        if (!runtime.ProcessEnabled || !runtime.WorkspaceEnabled || selector.Select(runtime, binding.Provider) is not { } provider)
        {
            return null;
        }

        var models = new[] { Named(binding.ModelId), Named(binding.FallbackModelId) };
        return new BotModelSession(
            provider,
            runtime,
            BotPrompts.SamplingOf(binding.ParametersJson, binding.MaxTokens, version.MaxOutputTokens),
            TimeSpan.FromMilliseconds(Math.Max(1000, binding.TimeoutMs)),
            models[1] is null || models[1] == models[0] ? [models[0]] : models);
    }

    /// <summary>What this bot spent on the questions of the last 24 hours, this one included.</summary>
    public async Task<decimal> SpentAsync(BotConversationRun run, CancellationToken ct)
    {
        var since = clock.UtcNow.AddDays(-1);
        return await db.BotConversationRuns.AsNoTracking()
            .Where(x => x.BotId == run.BotId && x.CreatedAt >= since)
            .SumAsync(x => x.CostUsd, ct);
    }

    /// <summary>Asked before every call. The bot's own budget holds for a provider that charges; the workspace quota always does.</summary>
    public async Task<bool> MaySpendAsync(BotConversationRun run, BotModelSession session, BotRunLimits limits, CancellationToken ct) =>
        !limits.OutOfMoney(session.Paid, session.Paid ? await SpentAsync(run, ct) : 0m)
        && (await quotas.TryConsumeAsync(run.TenantId, run.WorkspaceId, DelegatedResources.AiBudget, 1, ct)).Allowed;

    /// <summary>One call. Null when nothing came back; a response marked as failed may still have cost money.</summary>
    public async Task<AiCompletionResponse?> AskAsync(
        BotConversationRun run, BotModelSession session, string? model, BotPromptText prompt, CancellationToken ct)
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
            logger.LogWarning("Bot run {RunId} provider call failed: {Type}", run.Id, ex.GetType().Name);
            return null;
        }
    }

    /// <summary>Adds the call to the run and to the workspace's AI usage. The caller saves both together.</summary>
    public void Account(BotConversationRun run, BotModelSession session, AiCompletionResponse response)
    {
        var cost = response.CostUsd ?? 0m;
        if (response.Failed && cost == 0m)
        {
            return;
        }

        run.PromptTokens += response.PromptTokens;
        run.CompletionTokens += response.CompletionTokens;
        run.CostUsd += cost;
        db.AiUsageRecords.Add(new AiUsageRecord
        {
            Id = Guid.NewGuid(),
            TenantId = run.TenantId,
            WorkspaceId = run.WorkspaceId,
            Provider = session.Provider.Name,
            PromptTokens = response.PromptTokens,
            CompletionTokens = response.CompletionTokens,
            CostUsd = cost,
            LatencyMs = response.LatencyMs,
            CreatedAt = clock.UtcNow
        });
    }

    private static string? Named(string? model) =>
        string.IsNullOrWhiteSpace(model) || string.Equals(model, "none", StringComparison.OrdinalIgnoreCase) ? null : model.Trim();
}
