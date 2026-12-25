using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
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
        var bot = await PublishedBotAsync(admin, demo);

        var someoneElsesChannel = Guid.NewGuid();
        var refused = await PostRunAsync(alice, bot, demo, someoneElsesChannel);
        refused.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await refused.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.ChannelDenied);
    }

    [Fact]
    public async Task The_routes_do_not_exist_while_the_flag_is_off()
    {
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("Features:BotRuntime:Enabled", "false"));
        using var alice = Client(host, "alice");
        var response = await PostRunAsync(alice, Guid.NewGuid(), SeedData.DemoWorkspaceId.Value, SeedData.DemoChannelId.Value);
        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await alice.GetAsync($"/api/v1/bots/{Guid.NewGuid()}/runs/{Guid.NewGuid()}?workspaceId={SeedData.DemoWorkspaceId.Value}"))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    private WebApplicationFactory<Program> Host() =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Features:AiBots:Enabled", "true");
            builder.UseSetting("Features:BotRuntime:Enabled", "true");
        });

    /// <summary>The workspace caps how many bots exist and the whole suite shares that cap: each test removes its bot.</summary>
    private async Task<Guid> PublishedBotAsync(HttpClient admin, Guid workspaceId)
    {
        var id = await CreateBotAsync(admin, workspaceId);
        _bots.Add(id);
        return id;
    }

    private static async Task<Guid> CreateBotAsync(HttpClient admin, Guid workspaceId)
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
            channelIds = new[] { SeedData.DemoChannelId.Value },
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
