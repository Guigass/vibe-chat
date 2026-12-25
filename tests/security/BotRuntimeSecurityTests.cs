using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;
using VibeChat.TestHost;

namespace VibeChat.SecurityTests;

[Collection(SecurityCollection.Name)]
public sealed class BotRuntimeSecurityTests(VibeChatApiFactory factory) : IAsyncLifetime
{
    private readonly List<Guid> _bots = [];

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        await using var db = factory.CreateMigratorDbContext();
        var ids = _bots.ToArray();
        await db.AiBotDefinitions.IgnoreQueryFilters().Where(x => ids.Contains(x.Id)).ExecuteDeleteAsync();
    }

    [Fact]
    public async Task A_run_is_private_to_the_asker_and_invisible_to_another_workspace()
    {
        using var host = Host();
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        using var bob = Client(host, "bob");
        var demo = SeedData.DemoWorkspaceId.Value;
        var bot = await PublishedBotAsync(admin, demo);
        var foreign = await SeedForeignWorkspaceAsync();

        var created = await PostRunAsync(alice, bot, demo, SeedData.DemoChannelId.Value);
        created.StatusCode.Should().Be(HttpStatusCode.Accepted, await created.Content.ReadAsStringAsync());
        var runId = JsonNode.Parse(await created.Content.ReadAsStringAsync())!["id"]!.GetValue<Guid>();

        (await bob.GetAsync($"/api/v1/bots/{bot}/runs/{runId}?workspaceId={demo}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await bob.PostAsync($"/api/v1/bots/{bot}/runs/{runId}/cancel?workspaceId={demo}", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await alice.GetAsync($"/api/v1/bots/{bot}/runs/{runId}?workspaceId={foreign}")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await admin.GetAsync($"/api/v1/bots/{bot}/runs/{runId}?workspaceId={foreign}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        await using var db = factory.CreateMigratorDbContext();
        var row = await db.BotConversationRuns.IgnoreQueryFilters().AsNoTracking().SingleAsync(x => x.Id == runId);
        row.Status.Should().Be(BotRunStates.Queued);
        row.ActorUserId.Should().Be(SeedData.AliceUserId);
    }

    [Fact]
    public async Task A_member_who_is_not_in_the_channel_cannot_start_a_run_there()
    {
        using var host = Host();
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        var demo = SeedData.DemoWorkspaceId.Value;
        var secret = await CreateChannelAsync(admin, "Private");
        var bot = await PublishedBotAsync(admin, demo, secret);

        var refused = await PostRunAsync(alice, bot, demo, secret);
        refused.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await refused.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.ChannelDenied);
        (await PostRunAsync(alice, bot, demo, Guid.NewGuid())).StatusCode.Should().Be(HttpStatusCode.Forbidden, "a channel that does not exist looks the same");

        var bots = $"/api/v1/workspaces/{demo}/ai/bots?channelId={secret}";
        (await alice.GetStringAsync(bots)).Should().NotContain(bot.ToString());
        (await admin.GetStringAsync(bots)).Should().Contain(bot.ToString());
    }

    [Fact]
    public async Task A_run_cannot_reach_a_message_a_topic_or_a_thread_of_another_conversation()
    {
        using var host = Host();
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        var demo = SeedData.DemoWorkspaceId.Value;
        var open = SeedData.DemoChannelId.Value;
        var secret = await CreateChannelAsync(admin, "Private");
        var forum = await CreateChannelAsync(admin, "Private", "Topics");
        var bot = await PublishedBotAsync(admin, demo, open, secret, forum);
        var message = Guid.NewGuid();
        await IdAsync(await SendAsync(admin, $"/api/v1/channels/{secret}/messages", new { messageId = message, idempotencyKey = $"sec-{message:N}", body = "segredo" }));
        var thread = await IdAsync(await SendAsync(admin, $"/api/v1/channels/{secret}/messages/{message}/threads", new { }));
        var topic = await IdAsync(await SendAsync(admin, $"/api/v1/channels/{forum}/topics", new { title = "Segredo", idempotencyKey = $"sec-{Guid.NewGuid():N}" }));

        foreach (var elsewhere in new[] { new { triggerMessageId = (Guid?)message, threadId = (Guid?)null, topicId = (Guid?)null }, new { triggerMessageId = (Guid?)null, threadId = (Guid?)thread, topicId = (Guid?)null }, new { triggerMessageId = (Guid?)null, threadId = (Guid?)null, topicId = (Guid?)topic } })
        {
            var refused = await SendAsync(alice, $"/api/v1/bots/{bot}/runs", new
            {
                workspaceId = demo,
                channelId = open,
                question = "o que está escrito lá?",
                contextMessages = 5,
                elsewhere.triggerMessageId,
                elsewhere.threadId,
                elsewhere.topicId
            });
            refused.StatusCode.Should().Be(HttpStatusCode.BadRequest, elsewhere.ToString());
        }

        await using var db = factory.CreateMigratorDbContext();
        (await db.BotConversationRuns.IgnoreQueryFilters().CountAsync(x => x.BotId == bot)).Should().Be(0);
    }

    [Fact]
    public async Task Nobody_can_pass_a_question_off_as_a_message()
    {
        using var host = Host();
        using var alice = Client(host, "alice");
        foreach (var trigger in new[] { "mention", "dm", "autonomous" })
        {
            var refused = await SendAsync(alice, $"/api/v1/bots/{Guid.NewGuid()}/runs", new
            {
                workspaceId = SeedData.DemoWorkspaceId.Value,
                channelId = SeedData.DemoChannelId.Value,
                question = "oi",
                trigger,
                triggerMessageId = Guid.NewGuid()
            });
            refused.StatusCode.Should().Be(HttpStatusCode.BadRequest, trigger);
            (await refused.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.Invalid);
        }
    }

    [Fact]
    public async Task Rls_hides_the_questions_of_another_tenant_and_the_worker_role_cannot_change_them()
    {
        var foreign = await SeedForeignWorkspaceAsync();
        var run = new BotConversationRun
        {
            Id = Guid.NewGuid(),
            TenantId = new TenantId(foreign),
            WorkspaceId = new WorkspaceId(foreign),
            BotId = Guid.NewGuid(),
            ActorUserId = SeedData.DemoUserId,
            ChannelId = ChannelId.New(),
            Question = "pergunta de outro tenant",
            IdempotencyKey = $"rls-{Guid.NewGuid():N}",
            RequestHash = "x",
            Status = BotRunStates.Completed,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow,
            ExpiresAt = DateTimeOffset.UtcNow,
            CompletedAt = DateTimeOffset.UtcNow
        };
        await using (var db = factory.CreateMigratorDbContext())
        {
            db.BotConversationRuns.Add(run);
            await db.SaveChangesAsync();
        }

        const string count = """SELECT count(*)::int FROM ai.bot_conversation_runs WHERE "Id" = @id""";
        const string change = """UPDATE ai.bot_conversation_runs SET "Question" = 'trocada' WHERE "Id" = @id""";
        (await AsAsync(null, null, count, run.Id)).Should().Be(0, "without a tenant nothing is visible");
        (await AsAsync(SeedData.DemoTenantId.Value, null, count, run.Id)).Should().Be(0);
        (await AsAsync(foreign, null, count, run.Id)).Should().Be(1);
        (await AsAsync(null, "botruntime", count, run.Id)).Should().Be(1, "the worker has to find what is due in every tenant");
        await FluentActions.Awaiting(() => AsAsync(null, "botruntime", change, run.Id)).Should().ThrowAsync<PostgresException>();
        await FluentActions.Awaiting(() => AsAsync(SeedData.DemoTenantId.Value, "botruntime", change, run.Id)).Should().ThrowAsync<PostgresException>();
    }

    [Fact]
    public async Task Switching_the_catalog_off_silences_the_runtime_too()
    {
        using var host = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Features:AiBots:Enabled", "false");
            builder.UseSetting("Features:BotRuntime:Enabled", "true");
        });
        using var alice = Client(host, "alice");
        var refused = await PostRunAsync(alice, Guid.NewGuid(), SeedData.DemoWorkspaceId.Value, SeedData.DemoChannelId.Value);
        refused.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await refused.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.Disabled);
    }

    [Fact]
    public async Task The_routes_do_not_exist_while_the_flag_is_off()
    {
        using var host = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Features:AiBots:Enabled", "true");
            builder.UseSetting("Features:BotRuntime:Enabled", "false");
        });
        using var alice = Client(host, "alice");
        var response = await PostRunAsync(alice, Guid.NewGuid(), SeedData.DemoWorkspaceId.Value, SeedData.DemoChannelId.Value);
        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await alice.GetAsync($"/api/v1/bots/{Guid.NewGuid()}/runs/{Guid.NewGuid()}?workspaceId={SeedData.DemoWorkspaceId.Value}"))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);

        // The catalog of B-155 goes on without it, but offers nobody to answer in a channel.
        var catalog = $"/api/v1/workspaces/{SeedData.DemoWorkspaceId.Value}/ai/bots";
        (await alice.GetAsync(catalog)).StatusCode.Should().Be(HttpStatusCode.OK);
        var offered = await alice.GetAsync($"{catalog}?channelId={SeedData.DemoChannelId.Value}");
        offered.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await offered.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.Disabled);
    }

    private WebApplicationFactory<Program> Host() =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Features:AiBots:Enabled", "true");
            builder.UseSetting("Features:BotRuntime:Enabled", "true");
        });

    /// <summary>The workspace caps how many bots exist and the whole suite shares that cap: each test removes its bot.</summary>
    private async Task<Guid> PublishedBotAsync(HttpClient admin, Guid workspaceId, params Guid[] channelIds)
    {
        var id = await CreateBotAsync(admin, workspaceId, channelIds.Length > 0 ? channelIds : [SeedData.DemoChannelId.Value]);
        _bots.Add(id);
        return id;
    }

    private static async Task<Guid> CreateBotAsync(HttpClient admin, Guid workspaceId, Guid[] channelIds)
    {
        var name = $"Sec {Guid.NewGuid():N}"[..14];
        var draft = new
        {
            name,
            description = "Bot de segurança",
            allowDms = true,
            systemPrompt = "Responda curto.",
            provider = "mock",
            modelId = "mock-small",
            parameters = new { temperature = 0.2 },
            dataClass = "internal",
            channelIds,
            skillVersionIds = Array.Empty<Guid>(),
            dailyBudgetUsd = 1,
            expectedRevision = 0
        };
        var list = $"/api/v1/admin/ai/bots/workspaces/{workspaceId}";
        var created = await SendAsync(admin, list, draft);
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync());
        var node = JsonNode.Parse(await created.Content.ReadAsStringAsync())!;
        var id = node["id"]!.GetValue<Guid>();
        var published = await SendAsync(admin, $"{list}/{id}/publish", new
        {
            draft.name,
            draft.description,
            draft.allowDms,
            draft.systemPrompt,
            draft.provider,
            draft.modelId,
            draft.parameters,
            draft.dataClass,
            draft.channelIds,
            draft.skillVersionIds,
            draft.dailyBudgetUsd,
            expectedRevision = node["revision"]!.GetValue<int>()
        });
        published.StatusCode.Should().Be(HttpStatusCode.OK, await published.Content.ReadAsStringAsync());
        return id;
    }

    private static Task<HttpResponseMessage> PostRunAsync(HttpClient client, Guid botId, Guid workspaceId, Guid channelId)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/bots/{botId}/runs")
        {
            Content = JsonContent.Create(new { workspaceId, channelId, question = "pergunta de segurança", contextMessages = 0, trigger = "ask" })
        };
        request.Headers.Add("Idempotency-Key", $"run-sec-{Guid.NewGuid():N}");
        return client.SendAsync(request);
    }

    private static Task<HttpResponseMessage> SendAsync(HttpClient client, string url, object body)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body) };
        request.Headers.Add("Idempotency-Key", $"run-sec-{Guid.NewGuid():N}");
        return client.SendAsync(request);
    }

    private static async Task<Guid> CreateChannelAsync(HttpClient admin, string type, string? layout = null) =>
        await IdAsync(await SendAsync(admin, $"/api/v1/workspaces/{SeedData.DemoWorkspaceId.Value}/channels", new { name = $"sec-{Guid.NewGuid():N}"[..20], type, layout }));

    private static async Task<Guid> IdAsync(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue(text);
        return JsonNode.Parse(text)!["id"]!.GetValue<Guid>();
    }

    /// <summary>Runs a statement with the unprivileged role the API and the worker use. A change that RLS lets through is rolled back.</summary>
    private async Task<int> AsAsync(Guid? tenant, string? jobRole, string sql, Guid id)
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

    private static HttpClient Client(WebApplicationFactory<Program> host, string user)
    {
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", user);
        return client;
    }

    private async Task<Guid> SeedForeignWorkspaceAsync()
    {
        await using var db = factory.CreateMigratorDbContext();
        var now = DateTimeOffset.UtcNow;
        var workspaceId = VibeChat.SharedKernel.WorkspaceId.New();
        db.Workspaces.Add(new Workspace
        {
            Id = workspaceId,
            TenantId = new TenantId(workspaceId.Value),
            Name = "Foreign runtime",
            Slug = $"foreign-runtime-{workspaceId.Value:N}",
            AiEnabled = false,
            CreatedAt = now
        });
        db.WorkspaceMembers.Add(new WorkspaceMember
        {
            Id = Guid.NewGuid(),
            TenantId = new TenantId(workspaceId.Value),
            WorkspaceId = workspaceId,
            UserId = SeedData.DemoUserId,
            Role = Role.WorkspaceOwner,
            JoinedAt = now
        });
        await db.SaveChangesAsync();
        return workspaceId.Value;
    }
}
