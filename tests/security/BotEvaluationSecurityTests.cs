using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.Infrastructure.Ai;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.SecurityTests;

/// <summary>B-162: suites, scorecards and canaries belong to one tenant, and only who manages bots may touch them.</summary>
[Collection(SecurityCollection.Name)]
public sealed class BotEvaluationSecurityTests(VibeChatApiFactory factory)
{
    private static readonly Guid Demo = SeedData.DemoWorkspaceId.Value;

    [Fact]
    public async Task Suites_cases_runs_and_rollouts_are_invisible_to_other_tenants_and_cannot_be_written_across_them()
    {
        var foreign = Guid.NewGuid();
        var (bot, suite, run) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        var rollout = Guid.NewGuid();
        var now = DateTimeOffset.UtcNow;
        await using (var db = factory.CreateMigratorDbContext())
        {
            var (tenant, workspace) = (new TenantId(foreign), new WorkspaceId(foreign));
            db.BotEvalSuites.Add(new BotEvalSuite { Id = suite, TenantId = tenant, WorkspaceId = workspace, BotId = bot, Revision = 1, CreatedAt = now, UpdatedAt = now });
            db.BotEvalCases.Add(new BotEvalCase { Id = Guid.NewGuid(), TenantId = tenant, WorkspaceId = workspace, SuiteId = suite, Key = "a", Question = "q" });
            db.BotEvalRuns.Add(new BotEvalRun { Id = run, TenantId = tenant, WorkspaceId = workspace, BotId = bot, SuiteId = suite, CreatedAt = now });
            db.BotRollouts.Add(new BotRollout { Id = rollout, TenantId = tenant, WorkspaceId = workspace, BotId = bot, StartedAt = now, Percent = 5 });
            await db.SaveChangesAsync();
        }

        foreach (var table in new[] { "bot_eval_suites", "bot_eval_cases", "bot_eval_runs", "bot_rollouts" })
        {
            var count = $"""SELECT count(*)::int FROM ai.{table} WHERE "TenantId" = @id""";
            (await AsAsync(null, count, foreign)).Should().Be(0, $"{table}: without a tenant nothing is visible");
            (await AsAsync(SeedData.DemoTenantId.Value, count, foreign)).Should().Be(0, $"{table}: another tenant sees nothing");
            (await AsAsync(foreign, count, foreign)).Should().BeGreaterThan(0, $"{table}: the owner sees its rows");
            (await AsAsync(null, count, foreign, "boteval")).Should().Be(
                table == "bot_eval_cases" ? 1 : 0, $"{table}: the cleanup only has to find which tenants have expired cases");
        }

        const string change = """UPDATE ai.bot_eval_cases SET "Question" = 'trocada' WHERE "TenantId" = @id""";
        await FluentActions.Awaiting(() => AsAsync(null, change, foreign, "boteval")).Should().ThrowAsync<PostgresException>(
            "the cleanup changes nothing outside the tenant it is in");

        const string forge = """
            INSERT INTO ai.bot_rollouts ("Id", "TenantId", "WorkspaceId", "BotId", "BaselineVersion", "CandidateVersion", "EvalRunId", "Status", "Percent", "ChannelIds", "UserIds", "StartedBy", "StartedAt")
            VALUES (gen_random_uuid(), @id, @id, gen_random_uuid(), 1, 2, gen_random_uuid(), 'canary', 5, '{}', '{}', gen_random_uuid(), now())
            """;
        await FluentActions.Awaiting(() => AsAsync(SeedData.DemoTenantId.Value, forge, foreign)).Should().ThrowAsync<PostgresException>(
            "a tenant cannot write a rollout into another tenant");

        await using var cleanup = factory.CreateMigratorDbContext();
        await cleanup.BotEvalCases.IgnoreQueryFilters().Where(x => x.SuiteId == suite).ExecuteDeleteAsync();
        await cleanup.BotEvalSuites.IgnoreQueryFilters().Where(x => x.Id == suite).ExecuteDeleteAsync();
        await cleanup.BotEvalRuns.IgnoreQueryFilters().Where(x => x.Id == run).ExecuteDeleteAsync();
        await cleanup.BotRollouts.IgnoreQueryFilters().Where(x => x.Id == rollout).ExecuteDeleteAsync();
    }

    [Fact]
    public async Task A_member_who_cannot_manage_bots_gets_nothing_from_any_evaluation_route()
    {
        using var host = Host(enabled: true);
        using var alice = Client(host, "alice");
        var bot = Guid.NewGuid();
        var root = $"/api/v1/admin/ai/bots/workspaces/{Demo}";

        foreach (var url in new[]
        {
            "/api/v1/admin/ai/bots/templates", $"{root}/{bot}/eval/suite", $"{root}/{bot}/eval/runs", $"{root}/{bot}/eval/feedback",
            $"{root}/{bot}/rollouts", $"{root}/{bot}/rollouts/{Guid.NewGuid()}"
        })
        {
            (await alice.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.Forbidden, url);
        }

        foreach (var url in new[]
        {
            $"{root}/templates/geral", $"{root}/{bot}/eval/runs", $"{root}/{bot}/rollouts",
            $"{root}/{bot}/rollouts/{Guid.NewGuid()}/promote", $"{root}/{bot}/rollouts/{Guid.NewGuid()}/rollback", $"{root}/{bot}/rollouts/{Guid.NewGuid()}/stop"
        })
        {
            (await Post(alice, url)).StatusCode.Should().Be(HttpStatusCode.Forbidden, url);
        }
    }

    [Fact]
    public async Task With_the_flag_off_every_evaluation_route_is_a_404_and_publishing_is_untouched()
    {
        using var host = Host(enabled: false);
        using var admin = Client(host, "demo");
        var bot = Guid.NewGuid();
        var root = $"/api/v1/admin/ai/bots/workspaces/{Demo}";

        (await admin.GetAsync("/api/v1/admin/ai/bots/templates")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await admin.GetAsync($"{root}/{bot}/eval/suite")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Post(admin, $"{root}/{bot}/eval/runs")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Post(admin, $"{root}/{bot}/rollouts")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Post(admin, $"{root}/templates/geral")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        using var scope = host.Services.CreateScope();
        var gate = scope.ServiceProvider.GetRequiredService<IBotPublishGate>();
        (await gate.CheckAsync(bot, "hash", CancellationToken.None)).Should().BeNull("with the flag off the publish gate never blocks");
    }

    private static Task<HttpResponseMessage> Post(HttpClient client, string url)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(new { }) };
        request.Headers.Add("Idempotency-Key", $"eval-sec-{Guid.NewGuid():N}");
        return client.SendAsync(request);
    }

    private WebApplicationFactory<Program> Host(bool enabled) =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Features:AiBots:Enabled", "true");
            builder.UseSetting("Features:BotEval:Enabled", enabled ? "true" : "false");
        });

    private static HttpClient Client(WebApplicationFactory<Program> host, string user)
    {
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", user);
        return client;
    }

    /// <summary>Runs a statement with the unprivileged role the API uses. A change that RLS lets through is rolled back.</summary>
    private async Task<int> AsAsync(Guid? tenant, string sql, Guid id, string? jobRole = null)
    {
        await using var connection = new NpgsqlConnection(factory.RuntimeDatabaseConnectionString);
        await connection.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        await using var command = new NpgsqlCommand(
            "SELECT set_config('app.tenant_id', @tenant, true), set_config('app.user_id', '', true), set_config('app.job_role', @role, true)", connection, transaction);
        command.Parameters.AddWithValue("tenant", tenant?.ToString() ?? string.Empty);
        command.Parameters.AddWithValue("role", jobRole ?? string.Empty);
        await command.ExecuteNonQueryAsync();
        command.CommandText = sql;
        command.Parameters.Clear();
        command.Parameters.AddWithValue("id", id);
        return await command.ExecuteScalarAsync() as int? ?? 0;
    }
}
