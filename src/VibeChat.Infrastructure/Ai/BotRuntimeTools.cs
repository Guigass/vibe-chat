using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.Integrations;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

public sealed record BotGrantedTool(BotToolSpec Spec, Guid ServerId, bool ReadOnly);

public enum BotToolOutcomeKind
{
    /// <summary>It ran. The text goes to the model.</summary>
    Done,

    /// <summary>It did not run, or only read and failed. The model is told and may answer without it.</summary>
    Refused,

    /// <summary>A person has to approve it first.</summary>
    WaitingApproval,

    ApprovalDenied,
    ApprovalExpired,

    /// <summary>A write left and nobody knows whether it took effect: it must not be repeated.</summary>
    Unconfirmed
}

public sealed record BotToolOutcome(
    BotToolOutcomeKind Kind, string Text = "", Guid? ApprovalId = null, DateTimeOffset? ApprovalExpiresAt = null);

/// <summary>The bot's hands: which granted tools a run may use, and what a call through the MCP server (B-158) means for it.</summary>
public sealed class BotRuntimeTools(VibeChatDbContext db, McpServerService mcp, IOptions<McpOptions> options)
{
    /// <summary>These errors say the request was refused before the tool could act, even when an approval was already spent.</summary>
    private static readonly string[] NeverActed =
    [
        McpErrors.CircuitOpen, McpErrors.EgressBlocked, McpErrors.DnsRebinding, McpErrors.SecretUnavailable,
        McpErrors.AudienceMismatch, McpErrors.TokenRevoked, McpErrors.TokenRejected
    ];

    /// <summary>Only what the version was published with, still granted here and still the approved schema.</summary>
    public async Task<IReadOnlyList<BotGrantedTool>> CatalogAsync(
        BotConversationRun run, AiBotVersion version, string dataClass, CancellationToken ct)
    {
        if (!options.Value.Enabled || version.McpToolGrantIds.Length == 0)
        {
            return [];
        }

        var grants = await db.BotMcpGrants.AsNoTracking()
            .Where(x => x.BotId == run.BotId && x.RevokedAt == null && version.McpToolGrantIds.Contains(x.Id))
            .ToListAsync(ct);
        var toolIds = grants.Select(x => x.ToolId).Distinct().ToArray();
        var tools = await db.McpTools.AsNoTracking()
            .Where(x => toolIds.Contains(x.Id) && x.Status == McpToolStatus.Approved)
            .OrderBy(x => x.Name).ThenBy(x => x.Id)
            .ToListAsync(ct);
        var usable = tools
            .Where(tool => grants.Any(grant => grant.ToolId == tool.Id && McpPolicies.ScopeAllows(
                grant, tool.Name, tool.SchemaHash, run.ChannelId.Value, run.ActorUserId.Value, dataClass)))
            .DistinctBy(x => x.Name)
            .ToArray();
        var hashes = usable.Select(x => x.SchemaHash).ToArray();
        var ids = usable.Select(x => x.Id).ToArray();
        var schemas = await db.McpToolVersions.AsNoTracking()
            .Where(x => ids.Contains(x.ToolId) && hashes.Contains(x.SchemaHash))
            .Select(x => new { x.ToolId, x.SchemaHash, x.SchemaJson })
            .ToListAsync(ct);
        return usable
            .Select(tool => new BotGrantedTool(
                new BotToolSpec(
                    tool.Name,
                    tool.Description ?? string.Empty,
                    schemas.FirstOrDefault(x => x.ToolId == tool.Id && x.SchemaHash == tool.SchemaHash)?.SchemaJson ?? string.Empty),
                tool.ServerId,
                tool.ImpactClass == McpImpact.Read))
            .ToArray();
    }

    /// <summary>
    /// Runs the call saved in the run. Its key is stable, so a pass that repeats it after a crash gets the stored success
    /// instead of a second effect.
    /// </summary>
    public async Task<BotToolOutcome> CallAsync(
        Workspace workspace, BotConversationRun run, BotGrantedTool tool, BotToolRequest request, string dataClass, CancellationToken ct)
    {
        var key = BotRuntimePolicies.StepKey(run.Id, run.ToolCalls);
        var result = await SendAsync(workspace, run, tool, request, dataClass, run.PendingApprovalId, key, ct);
        if (run.PendingApprovalId is not null && NeedsNewApproval(result.Error))
        {
            // The approval was for a call or policy that no longer matches: ask again instead of giving up.
            result = await SendAsync(workspace, run, tool, request, dataClass, null, key, ct);
        }
        else if (tool.ReadOnly && IsReplay(result))
        {
            // The stored success keeps no text. Reading again is harmless and gives the model what it asked for.
            result = await SendAsync(workspace, run, tool, request, dataClass, null, $"{key}:{Guid.NewGuid():N}", ct);
        }

        return Read(tool, result);
    }

    private async Task<McpCommandResult> SendAsync(
        Workspace workspace,
        BotConversationRun run,
        BotGrantedTool tool,
        BotToolRequest request,
        string dataClass,
        Guid? approvalId,
        string key,
        CancellationToken ct)
    {
        var call = new McpCallRequest(
            run.BotId, tool.ServerId, tool.Spec.Name, request.Arguments, run.ChannelId.Value, run.ActorUserId.Value, dataClass, false,
            approvalId, run.Id);

        // Canonical: the database gives the saved arguments back in another order, and the same call has to have the same hash.
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
            $"{tool.ServerId:N}|{tool.Spec.Name}|{McpPolicies.Canonical(request.Arguments)}")));
        return await mcp.CallAsync(workspace, run.ActorUserId, call, key, hash, ct);
    }

    private static BotToolOutcome Read(BotGrantedTool tool, McpCommandResult result)
    {
        var body = BodyOf(result);
        if (result.Error is null)
        {
            if (Text(body, "text") is { } text)
            {
                return new(BotToolOutcomeKind.Done, BotRuntimePolicies.Clip(BotRuntimePolicies.Storable(text), BotPrompts.MaxToolResultChars));
            }

            return new(BotToolOutcomeKind.Done, Text(body, "outputWithheld") is null
                ? "The tool ran. Its output is not available."
                : "The tool ran. Its output was withheld by the workspace policy.");
        }

        if (Flag(body, "approvalRequired") && Text(body, "approvalRequestId") is { } id && Guid.TryParse(id, out var approvalId))
        {
            DateTimeOffset? expiresAt = DateTimeOffset.TryParse(
                Text(body, "expiresAt"), System.Globalization.CultureInfo.InvariantCulture, out var at) ? at : null;
            return new(BotToolOutcomeKind.WaitingApproval, ApprovalId: approvalId, ApprovalExpiresAt: expiresAt);
        }

        return result.Error switch
        {
            BotGuardrailErrors.ApprovalRejected => new(BotToolOutcomeKind.ApprovalDenied),
            BotGuardrailErrors.ApprovalExpired => new(BotToolOutcomeKind.ApprovalExpired),

            // The approval is spent before the call leaves, so a spent one means a previous pass may have acted.
            BotGuardrailErrors.ApprovalConsumed => new(BotToolOutcomeKind.Unconfirmed),
            _ when !tool.ReadOnly && LeftWithoutAnswer(result) => new(BotToolOutcomeKind.Unconfirmed),
            _ => new(BotToolOutcomeKind.Refused, $"The tool was not used: {result.Error}.")
        };
    }

    /// <summary>
    /// A remote failure carries a body; a refusal before the call does not. An answer that arrived and was rejected (422)
    /// is a failure the tool itself reported.
    /// </summary>
    private static bool LeftWithoutAnswer(McpCommandResult result) =>
        result.Status is 429 or >= 500
        && result.Body is not null
        && !NeverActed.Contains(result.Error, StringComparer.Ordinal);

    private static bool NeedsNewApproval(string? error) =>
        error is BotGuardrailErrors.ApprovalMismatch or BotGuardrailErrors.ApprovalOutOfScope
            or BotGuardrailErrors.ApprovalNotFound or BotGuardrailErrors.ApprovalNotPending;

    private static bool IsReplay(McpCommandResult result) => result.Error is null && Flag(BodyOf(result), "redacted");

    private static JsonElement BodyOf(McpCommandResult result) =>
        result.Body is null ? default : JsonSerializer.SerializeToElement(result.Body, BotRuntimePolicies.JsonOptions);

    private static string? Text(JsonElement body, string name) =>
        body.ValueKind == JsonValueKind.Object && body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;

    private static bool Flag(JsonElement body, string name) =>
        body.ValueKind == JsonValueKind.Object && body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;
}
