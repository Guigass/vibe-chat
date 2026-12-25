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

internal static class BotAuditEndpoints
{
    internal static void MapBotAudit(this RouteGroupBuilder v1)
    {
        v1.MapGet("/admin/ai/audit/workspaces/{workspaceId:guid}/metrics", MetricsAsync)
            .RequirePermission(Permissions.Ai.AuditRead);
        v1.MapGet("/admin/ai/audit/workspaces/{workspaceId:guid}/export", ExportAsync)
            .RequirePermission(Permissions.Ai.AuditRead);
        v1.MapGet("/admin/ai/audit/workspaces/{workspaceId:guid}/runs", ListAsync)
            .RequirePermission(Permissions.Ai.AuditRead);
        v1.MapPost("/admin/ai/audit/workspaces/{workspaceId:guid}/runs", RecordAsync)
            .RequirePermission(Permissions.Ai.ManageBots);
        v1.MapGet("/admin/ai/audit/workspaces/{workspaceId:guid}/runs/{runId:guid}", GetAsync)
            .RequirePermission(Permissions.Ai.AuditRead);
        v1.MapPost("/admin/ai/audit/workspaces/{workspaceId:guid}/purge", PurgeAsync)
            .RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost("/workspaces/{workspaceId:guid}/ai/audit/runs/{runId:guid}/reports", ReportAsync)
            .RequirePermission(Permissions.Message.Read);
    }

    private static Task<IResult> MetricsAsync(Guid workspaceId, Guid? botId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotAuditOptions> options, BotAuditService service, CancellationToken ct) =>
        ReadAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, _, token) => svc.MetricsAsync(workspace, botId, token), ct);

    private static Task<IResult> ExportAsync(Guid workspaceId, string? cursor, int? limit, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotAuditOptions> options, BotAuditService service, CancellationToken ct) =>
        ReadAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, _, token) => svc.ExportAsync(workspace, cursor, limit ?? 20, token), ct);

    private static Task<IResult> ListAsync(Guid workspaceId, Guid? botId, string? cursor, int? limit, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotAuditOptions> options, BotAuditService service, CancellationToken ct) =>
        ReadAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, _, token) => svc.ListAsync(workspace, botId, cursor, limit ?? 20, token), ct);

    private static Task<IResult> GetAsync(Guid workspaceId, Guid runId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotAuditOptions> options, BotAuditService service, CancellationToken ct) =>
        ReadAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, _, token) => svc.GetAsync(workspace, runId, token), ct);

    private static async Task<IResult> RecordAsync(Guid workspaceId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotAuditOptions> options, BotAuditService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        return await ReadAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, profile, token) =>
            svc.RecordAsync(workspace, profile.Id, body, HeaderKey(http), hash, capped: true, token), ct);
    }

    private static async Task<IResult> PurgeAsync(Guid workspaceId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotAuditOptions> options, BotAuditService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out _, out var error))
        {
            return Problem(400, error!);
        }

        return await ReadAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, profile, token) =>
            svc.PurgeAsync(workspace, profile.Id, token), ct);
    }

    private static async Task<IResult> ReportAsync(Guid workspaceId, Guid runId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotAuditOptions> options, BotAuditService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        return await ReadAsync(workspaceId, http, db, tenant, clock, options, service, (svc, workspace, profile, token) =>
            svc.ReportAsync(workspace, profile.Id, runId, body, HeaderKey(http), hash, token), ct);
    }

    private static async Task<IResult> ReadAsync(
        Guid workspaceId,
        HttpContext http,
        VibeChatDbContext db,
        ITenantContext tenant,
        IClock clock,
        IOptions<BotAuditOptions> options,
        BotAuditService service,
        Func<BotAuditService, VibeChat.Tenancy.Workspace, VibeChat.Identity.UserProfile, CancellationToken, Task<BotAuditCommandResult>> command,
        CancellationToken ct)
    {
        if (!options.Value.Enabled)
        {
            return Problem(404, BotAuditErrors.Disabled);
        }

        var profile = await RequestAuth.EnsureProfileAsync(http.User, db, clock, ct);
        var workspace = await RequestAuth.ResolveWorkspaceAsync(new WorkspaceId(workspaceId), profile.Id, db, tenant, ct);
        if (workspace is null)
        {
            return Results.Forbid();
        }

        var result = await command(service, workspace, profile, ct);
        return result.Error is null
            ? Results.Json(result.Body, statusCode: result.Status)
            : Problem(result.Status, result.Error);
    }

    private static bool TryKey(HttpContext http, JsonElement body, out string hash, out string? error)
    {
        hash = string.Empty;
        error = null;
        if (!http.Request.Headers.TryGetValue("Idempotency-Key", out var keys) || keys.Count != 1 || string.IsNullOrWhiteSpace(keys[0]) || keys[0]!.Length is < 8 or > 80)
        {
            error = BotAuditErrors.IdempotencyRequired;
            return false;
        }

        hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(body.GetRawText()))).ToLowerInvariant();
        return true;
    }

    private static string HeaderKey(HttpContext http) => http.Request.Headers["Idempotency-Key"].ToString();

    private static IResult Problem(int status, string error) =>
        Results.Json(new { error }, statusCode: status);
}
