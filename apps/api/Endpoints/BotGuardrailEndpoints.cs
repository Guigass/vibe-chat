using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.Infrastructure;
using VibeChat.Infrastructure.Ai;
using VibeChat.SharedKernel;

namespace VibeChat.Api.Endpoints;

internal static class BotGuardrailEndpoints
{
    private const string Root = "/admin/ai/guardrails/workspaces/{workspaceId:guid}";

    internal static void MapBotGuardrails(this RouteGroupBuilder v1)
    {
        v1.MapGet(Root + "/policy", GetPolicyAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost(Root + "/policy", PublishAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost(Root + "/policy/rollback", RollbackAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost(Root + "/policy/simulate", SimulateAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost(Root + "/kill-switches", KillAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapGet(Root + "/approvals", ApprovalsAsync).RequirePermission(Permissions.Ai.ApproveTools);
        v1.MapPost(Root + "/approvals/{approvalId:guid}/decision", DecideAsync).RequirePermission(Permissions.Ai.ApproveTools);
        v1.MapGet(Root + "/findings", FindingsAsync).RequirePermission(Permissions.Ai.AuditRead);
    }

    private static Task<IResult> GetPolicyAsync(Guid workspaceId, Guid? botId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotGuardrailOptions> options, BotGuardrailService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, _) => service.GetPolicyAsync(workspace, botId ?? Guid.Empty, ct), ct);

    private static async Task<IResult> PublishAsync(Guid workspaceId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotGuardrailOptions> options, BotGuardrailService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var key, out var hash))
        {
            return Problem(400, BotGuardrailErrors.IdempotencyRequired);
        }

        var document = ObjectText(body, "document");
        var expected = Number(body, "expectedVersion");
        if (document is null || expected is null)
        {
            return Problem(400, BotGuardrailErrors.PolicyInvalid);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, actor) =>
            service.PublishAsync(workspace, actor, GuidOf(body, "botId") ?? Guid.Empty, document, expected.Value, key, hash, ct), ct);
    }

    private static async Task<IResult> RollbackAsync(Guid workspaceId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotGuardrailOptions> options, BotGuardrailService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var key, out var hash))
        {
            return Problem(400, BotGuardrailErrors.IdempotencyRequired);
        }

        if (Number(body, "version") is not int version)
        {
            return Problem(400, BotGuardrailErrors.Invalid);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, actor) =>
            service.RollbackAsync(workspace, actor, GuidOf(body, "botId") ?? Guid.Empty, version, key, hash, ct), ct);
    }

    private static async Task<IResult> SimulateAsync(Guid workspaceId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotGuardrailOptions> options, BotGuardrailService service, CancellationToken ct)
    {
        BotGateRequest? request = null;
        try
        {
            if (ObjectText(body, "request") is { } raw)
            {
                request = JsonSerializer.Deserialize<BotGateRequest>(raw, BotPolicyRules.JsonOptions);
            }
        }
        catch (JsonException)
        {
            request = null;
        }

        if (request?.Gate is null)
        {
            return Problem(400, BotGuardrailErrors.Invalid);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, _) =>
            service.SimulateAsync(workspace, GuidOf(body, "botId") ?? Guid.Empty, ObjectText(body, "document"), request, ct), ct);
    }

    private static async Task<IResult> KillAsync(Guid workspaceId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotGuardrailOptions> options, BotGuardrailService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var key, out var hash))
        {
            return Problem(400, BotGuardrailErrors.IdempotencyRequired);
        }

        if (Text(body, "kind") is not { } kind || Flag(body, "active") is not bool active)
        {
            return Problem(400, BotGuardrailErrors.Invalid);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, actor) =>
            service.KillAsync(workspace, actor, kind, GuidOf(body, "botId"), GuidOf(body, "serverId"), Text(body, "toolName"), active, key, hash, ct), ct);
    }

    private static Task<IResult> ApprovalsAsync(Guid workspaceId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotGuardrailOptions> options, BotGuardrailService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, actor) => service.ApprovalsAsync(workspace, actor, ct), ct);

    private static async Task<IResult> DecideAsync(Guid workspaceId, Guid approvalId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotGuardrailOptions> options, BotGuardrailService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var key, out var hash))
        {
            return Problem(400, BotGuardrailErrors.IdempotencyRequired);
        }

        if (Flag(body, "approve") is not bool approve)
        {
            return Problem(400, BotGuardrailErrors.Invalid);
        }

        // The route id is part of the request identity, not only the body.
        return await RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, actor) =>
            service.DecideApprovalAsync(workspace, actor, approvalId, approve, key, BotApprovalBinding.Hash($"{approvalId:N}:{hash}"), ct), ct);
    }

    private static Task<IResult> FindingsAsync(Guid workspaceId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotGuardrailOptions> options, BotGuardrailService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, _) => service.FindingsAsync(workspace, ct), ct);

    private static async Task<IResult> RunAsync(
        Guid workspaceId,
        HttpContext http,
        VibeChatDbContext db,
        ITenantContext tenant,
        IClock clock,
        IOptions<BotGuardrailOptions> options,
        Func<VibeChat.Tenancy.Workspace, UserId, Task<BotGuardrailResult>> command,
        CancellationToken ct)
    {
        if (!options.Value.Enabled)
        {
            return Problem(404, BotGuardrailErrors.Disabled);
        }

        var profile = await RequestAuth.EnsureProfileAsync(http.User, db, clock, ct);
        var workspace = await RequestAuth.ResolveWorkspaceAsync(new WorkspaceId(workspaceId), profile.Id, db, tenant, ct);
        if (workspace is null)
        {
            return Results.Forbid();
        }

        var result = await command(workspace, profile.Id);
        return result.Error is null
            ? Results.Json(result.Body, statusCode: result.Status)
            : Problem(result.Status, result.Error);
    }

    private static bool TryKey(HttpContext http, JsonElement body, out string key, out string hash)
    {
        key = http.Request.Headers["Idempotency-Key"].ToString();
        hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(body.GetRawText()))).ToLowerInvariant();
        return !string.IsNullOrWhiteSpace(key) && key.Length is >= 8 and <= 80;
    }

    private static JsonElement? Property(JsonElement body, string name) =>
        body.ValueKind == JsonValueKind.Object && body.TryGetProperty(name, out var value) ? value : null;

    private static string? Text(JsonElement body, string name) =>
        Property(body, name) is { ValueKind: JsonValueKind.String } value ? value.GetString() : null;

    private static string? ObjectText(JsonElement body, string name) =>
        Property(body, name) is { ValueKind: JsonValueKind.Object } value ? value.GetRawText() : null;

    private static Guid? GuidOf(JsonElement body, string name) =>
        Guid.TryParse(Text(body, name), out var id) ? id : null;

    private static int? Number(JsonElement body, string name) =>
        Property(body, name) is { ValueKind: JsonValueKind.Number } value && value.TryGetInt32(out var number) ? number : null;

    private static bool? Flag(JsonElement body, string name) =>
        Property(body, name) is { ValueKind: JsonValueKind.True or JsonValueKind.False } value ? value.GetBoolean() : null;

    private static IResult Problem(int status, string error) =>
        Results.Json(new { error }, statusCode: status);
}
