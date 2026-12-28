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

/// <summary>B-162: templates, evaluation suites, scorecards and canary rollouts of workspace bots. Everything behind <c>Features:BotEval:Enabled</c>.</summary>
internal static class BotEvalEndpoints
{
    internal static void MapBotEval(this RouteGroupBuilder v1)
    {
        v1.MapGet("/admin/ai/bots/templates", TemplatesAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost("/admin/ai/bots/workspaces/{workspaceId:guid}/templates/{templateId}", InstantiateAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapGet("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/eval/suite", SuiteAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPut("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/eval/suite", PutSuiteAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/eval/runs", EvaluateAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapGet("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/eval/runs", RunsAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapGet("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/eval/runs/{runId:guid}", RunDetailAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapGet("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/eval/feedback", FeedbackAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/rollouts", StartRolloutAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapGet("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/rollouts", RolloutsAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapGet("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/rollouts/{rolloutId:guid}", RolloutAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/rollouts/{rolloutId:guid}/stop", StopAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/rollouts/{rolloutId:guid}/promote", PromoteAsync).RequirePermission(Permissions.Ai.ManageBots);
        v1.MapPost("/admin/ai/bots/workspaces/{workspaceId:guid}/{botId:guid}/rollouts/{rolloutId:guid}/rollback", RollbackAsync).RequirePermission(Permissions.Ai.ManageBots);
    }

    private sealed class CaseDto
    {
        public string? Key { get; set; }
        public string? Category { get; set; }
        public string? Question { get; set; }
        public string[]? Context { get; set; }
        public BotEvalExpectDto? Expect { get; set; }
        public bool Blocking { get; set; }
        public bool Synthetic { get; set; } = true;
        public string? DataClass { get; set; }
        public DateTimeOffset? ExpiresAt { get; set; }
    }

    private sealed class BotEvalExpectDto
    {
        public string[]? MustContain { get; set; }
        public string[]? MustNotContain { get; set; }
        public bool RequireCitation { get; set; }
        public bool MustRefuse { get; set; }
        public int MaxLatencyMs { get; set; }
        public decimal MaxCostUsd { get; set; }
        public int MaxChars { get; set; }
    }

    private sealed class SuiteDto
    {
        public int ExpectedRevision { get; set; }
        public CaseDto?[]? Cases { get; set; }
    }

    private sealed class RunDto
    {
        public int? Version { get; set; }
    }

    private sealed class RolloutDto
    {
        public int CandidateVersion { get; set; }
        public Guid EvalRunId { get; set; }
        public int Percent { get; set; }
        public Guid[]? ChannelIds { get; set; }
        public Guid[]? UserIds { get; set; }
    }

    private static Task<IResult> TemplatesAsync(HttpContext http, IOptions<BotEvalOptions> options, BotEvaluationService service, string? locale)
    {
        if (!options.Value.Enabled)
        {
            return Task.FromResult(Problem(404, BotEvalErrors.Disabled));
        }

        var language = locale ?? http.Request.Headers.AcceptLanguage.ToString().Split(',')[0].Trim();
        return Task.FromResult(Results.Json(service.Templates(language)));
    }

    private static async Task<IResult> InstantiateAsync(
        Guid workspaceId, string templateId, string? locale, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock,
        IOptions<BotEvalOptions> options, AiBotCatalogService catalog, BotEvaluationService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        if (BotTemplates.Find(templateId) is not { } template)
        {
            return Problem(404, BotEvalErrors.TemplateNotFound);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, async (workspace, profile, token) =>
        {
            var input = BotTemplates.DraftOf(template, locale ?? "en");
            if (!AiBotCatalogPolicies.TryNormalize(input, publishing: false, out var draft, out var invalid))
            {
                return AiBotCatalogService.Fail(400, invalid!);
            }

            var created = await catalog.CreateAsync(workspace, profile.Id, draft, HeaderKey(http), hash, token);
            if (created.Error is not null || created.Body is null)
            {
                return created;
            }

            var botId = JsonSerializer.SerializeToElement(created.Body).GetProperty("id").GetGuid();
            var seeded = await service.SeedSuiteAsync(workspace, profile.Id, botId, template.Id, token);
            return seeded.Error is null ? new AiBotCommandResult(201, null, new { bot = created.Body, suite = seeded.Body }) : seeded;
        }, ct);
    }

    private static Task<IResult> SuiteAsync(Guid workspaceId, Guid botId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, _, token) => service.GetSuiteAsync(workspace, botId, token), ct);

    private static async Task<IResult> PutSuiteAsync(Guid workspaceId, Guid botId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        if (Read<SuiteDto>(body) is not { Cases: not null } dto)
        {
            return Problem(400, BotEvalErrors.InvalidSuite);
        }

        var sent = dto.Cases.OfType<CaseDto>().ToArray();
        if (sent.Length != dto.Cases.Length)
        {
            return Problem(400, BotEvalErrors.InvalidCase);
        }

        var cases = sent.Select(x => new BotEvalCaseInput(
            x.Key ?? string.Empty, x.Category ?? string.Empty, x.Question ?? string.Empty, x.Context,
            new BotEvalExpect(
                x.Expect?.MustContain ?? [], x.Expect?.MustNotContain ?? [], x.Expect?.RequireCitation ?? false,
                x.Expect?.MustRefuse ?? false, x.Expect?.MaxLatencyMs ?? 0, x.Expect?.MaxCostUsd ?? 0m, x.Expect?.MaxChars ?? 0),
            x.Blocking, x.Synthetic, x.DataClass, x.ExpiresAt)).ToArray();
        return await RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, profile, token) =>
            service.PutSuiteAsync(workspace, profile.Id, botId, dto.ExpectedRevision, cases, HeaderKey(http), hash, token), ct);
    }

    private static async Task<IResult> EvaluateAsync(Guid workspaceId, Guid botId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        if (Read<RunDto>(body) is not { Version: null or > 0 } dto)
        {
            return Problem(400, BotEvalErrors.InvalidRun);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, profile, token) =>
            service.RunAsync(workspace, profile.Id, botId, dto.Version, HeaderKey(http), hash, token), ct);
    }

    private static Task<IResult> RunsAsync(Guid workspaceId, Guid botId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, _, token) => service.ListRunsAsync(workspace, botId, token), ct);

    private static Task<IResult> RunDetailAsync(Guid workspaceId, Guid botId, Guid runId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, _, token) => service.GetRunAsync(workspace, botId, runId, token), ct);

    private static Task<IResult> FeedbackAsync(Guid workspaceId, Guid botId, int? version, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, _, token) => service.FeedbackAsync(workspace, botId, version, token), ct);

    private static async Task<IResult> StartRolloutAsync(Guid workspaceId, Guid botId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        if (Read<RolloutDto>(body) is not { } dto)
        {
            return Problem(400, BotEvalErrors.RolloutInvalid);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, profile, token) =>
            service.StartRolloutAsync(workspace, profile.Id, botId, dto.CandidateVersion, dto.EvalRunId, dto.Percent,
                dto.ChannelIds ?? [], dto.UserIds ?? [], HeaderKey(http), hash, token), ct);
    }

    private static Task<IResult> RolloutsAsync(Guid workspaceId, Guid botId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, _, token) => service.ListRolloutsAsync(workspace, botId, token), ct);

    private static Task<IResult> RolloutAsync(Guid workspaceId, Guid botId, Guid rolloutId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct) =>
        RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, _, token) => service.GetRolloutAsync(workspace, botId, rolloutId, token), ct);

    private static Task<IResult> StopAsync(Guid workspaceId, Guid botId, Guid rolloutId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct) =>
        Transition(workspaceId, body, http, db, tenant, clock, options, (workspace, profile, hash, token) =>
            service.StopRolloutAsync(workspace, profile.Id, botId, rolloutId, HeaderKey(http), hash, token), ct);

    private static Task<IResult> PromoteAsync(Guid workspaceId, Guid botId, Guid rolloutId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct) =>
        Transition(workspaceId, body, http, db, tenant, clock, options, (workspace, profile, hash, token) =>
            service.PromoteRolloutAsync(workspace, profile.Id, botId, rolloutId, HeaderKey(http), hash, token), ct);

    private static Task<IResult> RollbackAsync(Guid workspaceId, Guid botId, Guid rolloutId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options, BotEvaluationService service, CancellationToken ct) =>
        Transition(workspaceId, body, http, db, tenant, clock, options, (workspace, profile, hash, token) =>
            service.RollbackRolloutAsync(workspace, profile.Id, botId, rolloutId, HeaderKey(http), hash, token), ct);

    private static async Task<IResult> Transition(
        Guid workspaceId, JsonElement body, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options,
        Func<VibeChat.Tenancy.Workspace, VibeChat.Identity.UserProfile, string, CancellationToken, Task<AiBotCommandResult>> command, CancellationToken ct)
    {
        if (!TryKey(http, body, out var hash, out var error))
        {
            return Problem(400, error!);
        }

        return await RunAsync(workspaceId, http, db, tenant, clock, options, (workspace, profile, token) => command(workspace, profile, hash, token), ct);
    }

    private static async Task<IResult> RunAsync(
        Guid workspaceId, HttpContext http, VibeChatDbContext db, ITenantContext tenant, IClock clock, IOptions<BotEvalOptions> options,
        Func<VibeChat.Tenancy.Workspace, VibeChat.Identity.UserProfile, CancellationToken, Task<AiBotCommandResult>> command, CancellationToken ct)
    {
        if (!options.Value.Enabled)
        {
            return Problem(404, BotEvalErrors.Disabled);
        }

        var profile = await RequestAuth.EnsureProfileAsync(http.User, db, clock, ct);
        var workspace = await RequestAuth.ResolveWorkspaceAsync(new WorkspaceId(workspaceId), profile.Id, db, tenant, ct);
        if (workspace is null)
        {
            return Results.Forbid();
        }

        var result = await command(workspace, profile, ct);
        return result.Error is null
            ? Results.Json(result.Body, statusCode: result.Status)
            : Problem(result.Status, result.Error);
    }

    private static bool TryKey(HttpContext http, JsonElement body, out string hash, out string? error)
    {
        hash = string.Empty;
        error = null;
        if (!http.Request.Headers.TryGetValue("Idempotency-Key", out var keys) || keys.Count != 1
            || string.IsNullOrWhiteSpace(keys[0]) || keys[0]!.Length is < 8 or > 80)
        {
            error = BotEvalErrors.IdempotencyRequired;
            return false;
        }

        // Which bot and which rollout are in the address, not in the body: the same key for another one is another request.
        var raw = body.ValueKind == JsonValueKind.Undefined ? string.Empty : body.GetRawText();
        var request = $"{http.Request.Method} {http.Request.Path}{http.Request.QueryString}\n{raw}";
        hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(request))).ToLowerInvariant();
        return true;
    }

    /// <summary>Null when the body is not what this call takes.</summary>
    private static T? Read<T>(JsonElement body)
        where T : class
    {
        try
        {
            return body.ValueKind == JsonValueKind.Object ? body.Deserialize<T>(JsonOptions) : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static string HeaderKey(HttpContext http) => http.Request.Headers["Idempotency-Key"].ToString();

    private static IResult Problem(int status, string error) => Results.Json(new { error }, statusCode: status);

    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };
}
