using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;
using VibeChat.BuildingBlocks;
using VibeChat.Infrastructure;
using VibeChat.Integrations;
using VibeChat.SharedKernel;

namespace VibeChat.Api.Endpoints;

internal static class McpServerEndpoints
{
    internal static void MapMcpServers(this RouteGroupBuilder v1)
    {
        v1.MapGet("/admin/integrations/mcp/workspaces/{workspaceId:guid}", ListAsync)
            .RequirePermission(Permissions.Integration.McpManage);
        v1.MapPost("/admin/integrations/mcp/workspaces/{workspaceId:guid}", CreateAsync)
            .RequirePermission(Permissions.Integration.McpManage);
        v1.MapGet("/admin/integrations/mcp/workspaces/{workspaceId:guid}/{serverId:guid}", GetAsync)
            .RequirePermission(Permissions.Integration.McpManage);
        v1.MapPost("/admin/integrations/mcp/workspaces/{workspaceId:guid}/{serverId:guid}/discover", DiscoverAsync)
            .RequirePermission(Permissions.Integration.McpManage);
        v1.MapPost("/admin/integrations/mcp/workspaces/{workspaceId:guid}/{serverId:guid}/enable", EnableAsync)
            .RequirePermission(Permissions.Integration.McpManage);
        v1.MapPost("/admin/integrations/mcp/workspaces/{workspaceId:guid}/{serverId:guid}/disable", DisableAsync)
            .RequirePermission(Permissions.Integration.McpManage);
        v1.MapPost("/admin/integrations/mcp/workspaces/{workspaceId:guid}/{serverId:guid}/rotate", RotateAsync)
            .RequirePermission(Permissions.Integration.McpManage);
        v1.MapPost("/admin/integrations/mcp/workspaces/{workspaceId:guid}/{serverId:guid}/revoke", RevokeAsync)
            .RequirePermission(Permissions.Integration.McpManage);
        v1.MapPost("/admin/integrations/mcp/workspaces/{workspaceId:guid}/{serverId:guid}/tools/{toolId:guid}/approve", ApproveAsync)
            .RequirePermission(Permissions.Integration.McpManage);
        v1.MapPost("/admin/integrations/mcp/workspaces/{workspaceId:guid}/{serverId:guid}/grants", GrantAsync)
            .RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost("/admin/integrations/mcp/workspaces/{workspaceId:guid}/{serverId:guid}/grants/{grantId:guid}/revoke", RevokeGrantAsync)
            .RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost("/admin/integrations/mcp/workspaces/{workspaceId:guid}/call", CallAsync)
            .RequirePermission(Permissions.Ai.ManageBots);
    }

    private static Task<IResult> ListAsync(Guid workspaceId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, _, token) => svc.ListAsync(workspace, token), ct);

    private static Task<IResult> GetAsync(Guid workspaceId, Guid serverId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, _, token) => svc.GetAsync(workspace, serverId, token), ct);

    private static async Task<IResult> CreateAsync(Guid workspaceId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, profile, token) =>
            svc.CreateAsync(workspace, profile.Id, ReadRegistration(body), HeaderKey(http), hash, token), ct);
    }

    private static Task<IResult> DiscoverAsync(Guid workspaceId, Guid serverId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct) =>
        Mutate(workspaceId, body, http, db, tenant, clock, options, service, (svc, workspace, profile, hash, token) =>
            svc.DiscoverAsync(workspace, profile.Id, serverId, HeaderKey(http), hash, token), ct);

    private static Task<IResult> EnableAsync(Guid workspaceId, Guid serverId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct) =>
        Mutate(workspaceId, body, http, db, tenant, clock, options, service, (svc, workspace, profile, hash, token) =>
            svc.SetEnabledAsync(workspace, profile.Id, serverId, enabled: true, HeaderKey(http), hash, token), ct);

    private static Task<IResult> DisableAsync(Guid workspaceId, Guid serverId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct) =>
        Mutate(workspaceId, body, http, db, tenant, clock, options, service, (svc, workspace, profile, hash, token) =>
            svc.SetEnabledAsync(workspace, profile.Id, serverId, enabled: false, HeaderKey(http), hash, token), ct);

    private static async Task<IResult> RotateAsync(Guid workspaceId, Guid serverId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, profile, token) =>
            svc.RotateAsync(workspace, profile.Id, serverId, ReadRegistration(body), HeaderKey(http), hash, token), ct);
    }

    private static Task<IResult> RevokeAsync(Guid workspaceId, Guid serverId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct) =>
        Mutate(workspaceId, body, http, db, tenant, clock, options, service, (svc, workspace, profile, hash, token) =>
            svc.RevokeAsync(workspace, profile.Id, serverId, HeaderKey(http), hash, token), ct);

    private static async Task<IResult> ApproveAsync(Guid workspaceId, Guid serverId, Guid toolId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        var impact = body.TryGetProperty("impactClass", out var value) ? value.GetString() : null;
        return await RunAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, profile, token) =>
            svc.ApproveAsync(workspace, profile.Id, serverId, toolId, impact, HeaderKey(http), hash, token), ct);
    }

    private static async Task<IResult> GrantAsync(Guid workspaceId, Guid serverId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        var toolId = GuidOf(body, "toolId");
        var botId = GuidOf(body, "botId");
        var classification = body.TryGetProperty("classification", out var value) ? value.GetString() : null;
        return await RunAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, profile, token) =>
            svc.GrantAsync(workspace, profile.Id, serverId, toolId, botId, classification, Guids(body, "channelIds"), Guids(body, "userIds"), HeaderKey(http), hash, token), ct);
    }

    private static Task<IResult> RevokeGrantAsync(Guid workspaceId, Guid serverId, Guid grantId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct) =>
        Mutate(workspaceId, body, http, db, tenant, clock, options, service, (svc, workspace, profile, hash, token) =>
            svc.RevokeGrantAsync(workspace, profile.Id, serverId, grantId, HeaderKey(http), hash, token), ct);

    private static async Task<IResult> CallAsync(Guid workspaceId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<McpOptions> options, McpServerService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        var request = new McpCallRequest(
            GuidOf(body, "botId"),
            GuidOf(body, "serverId"),
            body.TryGetProperty("toolName", out var name) ? name.GetString() : null,
            body.TryGetProperty("arguments", out var arguments) && arguments.ValueKind == JsonValueKind.Object
                ? JsonNode.Parse(arguments.GetRawText())?.AsObject()
                : new JsonObject(),
            NullableGuid(body, "channelId"),
            NullableGuid(body, "userId"),
            body.TryGetProperty("classification", out var classification) ? classification.GetString() : null,
            body.TryGetProperty("confirmed", out var confirmed) && confirmed.ValueKind == JsonValueKind.True,
            NullableGuid(body, "approvalId"));
        return await RunAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, profile, token) =>
            svc.CallAsync(workspace, profile.Id, request, HeaderKey(http), hash, token), ct);
    }

    private static async Task<IResult> Mutate(
        Guid workspaceId,
        JsonElement body,
        HttpContext http,
        VibeChatDbContext db,
        ITenantContext tenant,
        IClock clock,
        IOptions<McpOptions> options,
        McpServerService service,
        Func<McpServerService, VibeChat.Tenancy.Workspace, VibeChat.Identity.UserProfile, string, CancellationToken, Task<McpCommandResult>> command,
        CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, profile, token) =>
            command(svc, workspace, profile, hash, token), ct);
    }

    private static async Task<IResult> RunAsync(
        Guid workspaceId,
        HttpContext http,
        VibeChatDbContext db,
        ITenantContext tenant,
        IClock clock,
        IOptions<McpOptions> options,
        McpServerService service,
        Func<McpServerService, VibeChat.Tenancy.Workspace, VibeChat.Identity.UserProfile, CancellationToken, Task<McpCommandResult>> command,
        CancellationToken ct)
    {
        if (!options.Value.Enabled)
        {
            return Problem(404, McpErrors.Disabled);
        }

        var profile = await RequestAuth.EnsureProfileAsync(http.User, db, clock, ct);
        var workspace = await RequestAuth.ResolveWorkspaceAsync(new WorkspaceId(workspaceId), profile.Id, db, tenant, ct);
        if (workspace is null)
        {
            return Results.Forbid();
        }

        var result = await command(service, workspace, profile, ct);
        if (result.Error is null)
        {
            return Results.Json(result.Body, statusCode: result.Status);
        }

        return result.Body is null
            ? Problem(result.Status, result.Error)
            : Results.Json(result.Body, statusCode: result.Status);
    }

    private static McpRegistration ReadRegistration(JsonElement body) => new(
        Text(body, "name"),
        Text(body, "endpoint"),
        Text(body, "transport"),
        Text(body, "command"),
        Text(body, "authKind"),
        Text(body, "token"),
        Text(body, "audience"),
        Text(body, "resource"),
        body.TryGetProperty("allowlist", out var allow) && allow.ValueKind == JsonValueKind.Array
            ? allow.EnumerateArray().Select(item => item.GetString() ?? string.Empty).ToArray()
            : []);

    private static string? Text(JsonElement body, string name) =>
        body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static Guid GuidOf(JsonElement body, string name) =>
        body.TryGetProperty(name, out var value) && value.TryGetGuid(out var id) ? id : Guid.Empty;

    private static Guid? NullableGuid(JsonElement body, string name)
    {
        if (!body.TryGetProperty(name, out var value) || value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
        {
            return null;
        }

        return value.TryGetGuid(out var id) && id != Guid.Empty ? id : null;
    }

    private static Guid[] Guids(JsonElement body, string name)
    {
        if (!body.TryGetProperty(name, out var value) || value.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        return value.EnumerateArray().Select(item => item.TryGetGuid(out var id) ? id : Guid.Empty).Where(id => id != Guid.Empty).ToArray();
    }

    private static bool TryKey(HttpContext http, JsonElement body, out string hash, out string? error)
    {
        hash = string.Empty;
        error = null;
        if (!http.Request.Headers.TryGetValue("Idempotency-Key", out var keys) || keys.Count != 1 || string.IsNullOrWhiteSpace(keys[0]) || keys[0]!.Length is < 8 or > 80)
        {
            error = McpErrors.IdempotencyRequired;
            return false;
        }

        hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(body.GetRawText()))).ToLowerInvariant();
        return true;
    }

    private static string HeaderKey(HttpContext http) => http.Request.Headers["Idempotency-Key"].ToString();

    private static IResult Problem(int status, string error) =>
        Results.Json(new { error }, statusCode: status);
}
