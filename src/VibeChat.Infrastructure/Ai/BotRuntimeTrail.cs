using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.BuildingBlocks;

namespace VibeChat.Infrastructure.Ai;

/// <summary>
/// Leaves every finished run in the B-159 trail: sizes, hashes, cost and why it stopped, never the text.
/// The audit panel reads from there, so a run missing from the trail would be an answer, and a cost, that nobody sees.
/// </summary>
public sealed class BotRuntimeTrail(
    VibeChatDbContext db,
    ITenantContext tenant,
    BotAuditService audit,
    IOptions<BotAuditOptions> options,
    ILogger<BotRuntimeTrail> logger)
{
    public bool Enabled => options.Value.Enabled;

    /// <summary>Recording the same run twice leaves one entry.</summary>
    public async Task RecordAsync(BotConversationRun run, CancellationToken ct)
    {
        if (!Enabled)
        {
            return;
        }

        try
        {
            tenant.SetTenant(run.TenantId);
            await RlsSession.EnsureAppliedAsync(db, tenant, ct);
            var workspace = await db.Workspaces.AsNoTracking().FirstOrDefaultAsync(x => x.Id == run.WorkspaceId, ct);
            var version = await db.AiBotVersions.AsNoTracking()
                .FirstOrDefaultAsync(x => x.BotId == run.BotId && x.VersionNumber == run.BotVersionNumber, ct);
            var binding = await db.AiModelBindings.AsNoTracking()
                .FirstOrDefaultAsync(x => x.BotId == run.BotId && x.VersionNumber == run.BotVersionNumber, ct);
            if (workspace is not null && version is not null && binding is not null)
            {
                var body = JsonSerializer.SerializeToElement(Entry(run, version, binding), BotRuntimePolicies.JsonOptions);
                var key = BotRuntimePolicies.MessageKey(run.Id);
                var result = await audit.RecordAsync(workspace, run.ActorUserId, body, key, Hash(key), capped: false, ct);
                if (result.Error is not null)
                {
                    logger.LogWarning("Bot run {RunId} not recorded in the trail: {Error}", run.Id, result.Error);
                }
            }

            await RlsSession.CommitAsync(db, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The answer is already out: the trail failing must not turn it into an error.
            logger.LogWarning(ex, "Bot run {RunId} not recorded in the trail", run.Id);
            if (db.Database.CurrentTransaction is { } transaction)
            {
                await transaction.RollbackAsync(CancellationToken.None);
            }
        }
        finally
        {
            db.ChangeTracker.Clear();
        }
    }

    private static object Entry(BotConversationRun run, AiBotVersion version, AiModelBinding binding) => new
    {
        botId = run.BotId,
        botVersion = run.BotVersionNumber,
        promptSha256 = version.PromptSha256,
        provider = binding.Provider,
        modelId = binding.ModelId,
        parametersHash = Hash(binding.ParametersJson),
        skillVersionIds = version.SkillVersionIds,
        knowledgeGrantIds = version.KnowledgeGrantIds,
        mcpToolGrantIds = version.McpToolGrantIds,
        policyVersion = version.GuardrailPolicyVersion,
        delegatorUserId = run.ActorUserId.Value,
        conversationId = run.ChannelId.Value,
        correlationId = run.CorrelationId,
        causationId = run.CausationId,
        status = run.Status switch
        {
            BotRunStates.Completed => BotAuditStatuses.Completed,
            BotRunStates.Cancelled => BotAuditStatuses.Cancelled,
            _ => BotAuditStatuses.Failed
        },
        stopReason = run.StopReason,
        promptTokens = run.PromptTokens,
        completionTokens = run.CompletionTokens,
        estimatedCostUsd = run.CostUsd,
        latencyMs = run.ActiveMs,
        retryCount = Math.Clamp(run.Attempts - 1, 0, 20),
        citationCount = JsonSerializer.Deserialize<BotCitation[]>(run.CitationsJson, BotRuntimePolicies.JsonOptions)?.Length ?? 0,
        steps = run.ToolsUsed.Select(name => new { kind = "tool", status = "completed", latencyMs = 0, summary = name })
    };

    private static string Hash(string? text) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text ?? string.Empty))).ToLowerInvariant();
}
