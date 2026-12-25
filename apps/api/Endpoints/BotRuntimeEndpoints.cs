using System.Text.Json;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.Infrastructure;
using VibeChat.Infrastructure.Ai;
using VibeChat.SharedKernel;

namespace VibeChat.Api.Endpoints;

/// <summary>B-161: conversational bot runs. The request only records the run; the Worker executes it.</summary>
internal static class BotRuntimeEndpoints
{
    internal static void MapBotRuntime(this RouteGroupBuilder v1)
    {
        v1.MapPost("/bots/{botId:guid}/runs", CreateAsync).RequirePermission(Permissions.Message.Send);
        v1.MapGet("/bots/{botId:guid}/runs/{runId:guid}", GetAsync).RequirePermission(Permissions.Message.Read);
        v1.MapPost("/bots/{botId:guid}/runs/{runId:guid}/cancel", CancelAsync).RequirePermission(Permissions.Message.Read);
    }

    private static async Task<IResult> CreateAsync(
        Guid botId,
        JsonElement body,
        HttpContext http,
        VibeChatDbContext db,
        ITenantContext tenant,
        IClock clock,
        IOptions<BotRuntimeOptions> options,
        BotRuntimeService service,
        CancellationToken ct)
    {
        var key = http.Request.Headers["Idempotency-Key"].ToString();
        if (string.IsNullOrWhiteSpace(key) || key.Length is < 8 or > 80)
        {
            return Problem(400, BotRuntimeErrors.IdempotencyRequired);
        }

        // A mention or a direct message becomes a run on its own, from the message; asking for one here would answer it twice.
        if (body.ValueKind != JsonValueKind.Object
            || GuidOf(body, "workspaceId") is not Guid workspaceId
            || GuidOf(body, "channelId") is not Guid channelId
            || (Text(body, "trigger") ?? BotRuntimeTriggers.Ask) != BotRuntimeTriggers.Ask)
        {
            return Problem(400, BotRuntimeErrors.Invalid);
        }

        var request = new BotRunRequest(
            channelId,
            Text(body, "question"),
            Number(body, "contextMessages") ?? 0,
            BotRuntimeTriggers.Ask,
            GuidOf(body, "triggerMessageId"),
            GuidOf(body, "topicId"),
            GuidOf(body, "threadId"));
        return await RunAsync(workspaceId, http, db, tenant, clock, options,
            (workspace, actor, _) => service.CreateAsync(workspace, actor, botId, request, key, ct), ct);
    }

    private static Task<IResult> GetAsync(
        Guid botId, Guid runId, Guid workspaceId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock,
        IOptions<BotRuntimeOptions> options, BotRuntimeService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options,
            (workspace, actor, canAudit) => service.GetAsync(workspace, actor, botId, runId, canAudit, ct), ct);

    private static Task<IResult> CancelAsync(
        Guid botId, Guid runId, Guid workspaceId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock,
        IOptions<BotRuntimeOptions> options, BotRuntimeService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options,
            (workspace, actor, _) => service.CancelAsync(workspace, actor, botId, runId, ct), ct);

    private static async Task<IResult> RunAsync(
        Guid workspaceId,
        HttpContext http,
        VibeChatDbContext db,
        ITenantContext tenant,
        IClock clock,
        IOptions<BotRuntimeOptions> options,
        Func<VibeChat.Tenancy.Workspace, UserId, bool, Task<BotRuntimeResult>> command,
        CancellationToken ct)
    {
        if (!options.Value.Enabled)
        {
            return Problem(404, BotRuntimeErrors.Disabled);
        }

        var profile = await RequestAuth.EnsureProfileAsync(http.User, db, clock, ct);
        var workspace = await RequestAuth.ResolveWorkspaceAsync(new WorkspaceId(workspaceId), profile.Id, db, tenant, ct);
        if (workspace is null)
        {
            return Results.Forbid();
        }

        var permissions = http.RequestServices.GetRequiredService<IPermissionChecker>();
        var canAudit = await permissions.HasPermissionAsync(workspace.TenantId, profile.Id, Permissions.Ai.AuditRead, ct);
        var result = await command(workspace, profile.Id, canAudit);
        return result.Error is null
            ? Results.Json(result.Body, statusCode: result.Status)
            : Problem(result.Status, result.Error);
    }

    private static string? Text(JsonElement body, string name) =>
        body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static Guid? GuidOf(JsonElement body, string name) =>
        Guid.TryParse(Text(body, name), out var id) ? id : null;

    private static int? Number(JsonElement body, string name) =>
        body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) ? number : null;

    private static IResult Problem(int status, string error) => Results.Json(new { error }, statusCode: status);
}
