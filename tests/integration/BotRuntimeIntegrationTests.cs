using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.Infrastructure.Ai;
using VibeChat.Integrations;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

[Collection(IntegrationCollection.Name)]
public sealed class BotRuntimeIntegrationTests(VibeChatApiFactory factory) : IAsyncLifetime
{
    private readonly List<Guid> _bots = [];

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        await using var db = factory.CreateMigratorDbContext();
        var ids = _bots.ToArray();
        await db.AiBotDefinitions.IgnoreQueryFilters().Where(x => ids.Contains(x.Id)).ExecuteDeleteAsync();
    }

    private static readonly Guid WorkspaceId = SeedData.DemoWorkspaceId.Value;
    private static readonly Guid Channel = SeedData.DemoChannelId.Value;

    [Fact]
    public async Task Disabled_flag_hides_the_routes()
    {
        using var host = Host(new RuntimeScriptedModel(), runtime: false);
        using var alice = Client(host, "alice");
        var response = await PostRunAsync(alice, Guid.NewGuid(), "oi");
        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await response.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.Disabled);
    }

    [Fact]
    public async Task One_question_gets_one_durable_answer_even_when_everything_repeats()
    {
        var model = new RuntimeScriptedModel { Answer = "Resposta única do bot." };
        using var host = Host(model);
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        using var bob = Client(host, "bob");
        var bot = await PublishedBotAsync(admin);

        var key = $"ask-{Guid.NewGuid():N}";
        var first = await PostRunAsync(alice, bot.Id, "Qual é a política de férias?", key);
        first.StatusCode.Should().Be(HttpStatusCode.Accepted, await first.Content.ReadAsStringAsync());
        var run = JsonNode.Parse(await first.Content.ReadAsStringAsync())!;
        var runId = run["id"]!.GetValue<Guid>();
        run["status"]!.GetValue<string>().Should().Be(BotRunStates.Queued);
        model.Calls.Should().Be(0, "no model runs inside the request");

        var replay = await PostRunAsync(alice, bot.Id, "Qual é a política de férias?", key);
        replay.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonNode.Parse(await replay.Content.ReadAsStringAsync())!["id"]!.GetValue<Guid>().Should().Be(runId);
        (await PostRunAsync(alice, bot.Id, "Outra pergunta", key)).StatusCode.Should().Be(HttpStatusCode.Conflict);

        (await bob.GetAsync(RunUrl(bot.Id, runId))).StatusCode.Should().Be(HttpStatusCode.NotFound);

        await DrainAsync(host);
        await DrainAsync(host);
        var done = JsonNode.Parse(await alice.GetStringAsync(RunUrl(bot.Id, runId)))!;
        done["status"]!.GetValue<string>().Should().Be(BotRunStates.Completed);
        var messageId = done["messageId"]!.GetValue<Guid>();
        model.Calls.Should().Be(1);

        await using var db = factory.CreateMigratorDbContext();
        var replies = await db.Messages.IgnoreQueryFilters()
            .Where(x => x.AuthorId == new UserId(bot.PrincipalUserId) && x.Body.Contains("Resposta única do bot."))
            .ToListAsync();
        replies.Should().ContainSingle().Which.Id.Value.Should().Be(messageId);
        model.LastUserPrompt.Should().Contain("<question>Qual é a política de férias?</question>");
    }

    [Fact]
    public async Task Cancel_before_the_worker_runs_leaves_no_answer_and_cannot_repeat()
    {
        var model = new RuntimeScriptedModel { Answer = "nunca deve aparecer cancelada" };
        using var host = Host(model);
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        var bot = await PublishedBotAsync(admin);
        var runId = await CreateAsync(alice, bot.Id, "pergunta cancelada");

        var cancelled = await alice.PostAsync(CancelUrl(bot.Id, runId), null);
        cancelled.StatusCode.Should().Be(HttpStatusCode.OK, await cancelled.Content.ReadAsStringAsync());
        JsonNode.Parse(await cancelled.Content.ReadAsStringAsync())!["status"]!.GetValue<string>().Should().Be(BotRunStates.Cancelled);
        (await alice.PostAsync(CancelUrl(bot.Id, runId), null)).StatusCode.Should().Be(HttpStatusCode.Conflict);

        await DrainAsync(host);
        model.Calls.Should().Be(0);
        await using var db = factory.CreateMigratorDbContext();
        (await db.Messages.IgnoreQueryFilters().AnyAsync(x => x.Body.Contains("nunca deve aparecer cancelada"))).Should().BeFalse();
    }

    [Fact]
    public async Task Leaving_the_channel_before_the_worker_runs_stops_the_run()
    {
        var model = new RuntimeScriptedModel { Answer = "resposta para quem saiu" };
        using var host = Host(model);
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        var bot = await PublishedBotAsync(admin);
        var runId = await CreateAsync(alice, bot.Id, "pergunta antes de sair");

        await SetLeftAsync(SeedData.AliceUserId, DateTimeOffset.UtcNow);
        try
        {
            await DrainAsync(host);
        }
        finally
        {
            await SetLeftAsync(SeedData.AliceUserId, null);
        }

        var state = JsonNode.Parse(await alice.GetStringAsync(RunUrl(bot.Id, runId)))!;
        state["status"]!.GetValue<string>().Should().Be(BotRunStates.Cancelled);
        state["error"]!.GetValue<string>().Should().Be(BotRuntimeErrors.AccessRevoked);
        model.Calls.Should().Be(0);
    }

    [Fact]
    public async Task A_disabled_bot_stops_a_queued_run_and_refuses_new_ones()
    {
        var model = new RuntimeScriptedModel();
        using var host = Host(model);
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        var bot = await FreshBotAsync(admin);
        var runId = await CreateAsync(alice, bot.Id, "pergunta com bot desligado");

        var disabled = await SendAsync(admin, $"{BotUrl(bot.Id)}/disable", new { expectedRevision = bot.Revision });
        disabled.StatusCode.Should().Be(HttpStatusCode.OK, await disabled.Content.ReadAsStringAsync());
        await DrainAsync(host);

        JsonNode.Parse(await alice.GetStringAsync(RunUrl(bot.Id, runId)))!["status"]!.GetValue<string>().Should().Be(BotRunStates.Cancelled);
        var refused = await PostRunAsync(alice, bot.Id, "outra pergunta");
        refused.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await refused.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.NotInvocable);
        model.Calls.Should().Be(0);
    }

    [Fact]
    public async Task A_provider_outage_degrades_the_run_and_never_the_chat()
    {
        var model = new RuntimeScriptedModel { Fail = true };
        using var host = Host(model);
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        var bot = await PublishedBotAsync(admin);
        var runId = await CreateAsync(alice, bot.Id, "pergunta sem provedor");

        await DrainAsync(host);
        var state = JsonNode.Parse(await alice.GetStringAsync(RunUrl(bot.Id, runId)))!;
        state["status"]!.GetValue<string>().Should().Be(BotRunStates.Queued, "a transient error is retried later");
        state["error"]!.GetValue<string>().Should().Be(BotRuntimeErrors.ProviderUnavailable);
        state["messageId"].Should().BeNull();

        var chat = await alice.PostAsJsonAsync($"/api/v1/channels/{Channel}/messages", new
        {
            messageId = Guid.NewGuid(),
            idempotencyKey = $"chat-{Guid.NewGuid():N}",
            body = "o chat segue"
        });
        chat.StatusCode.Should().BeOneOf(HttpStatusCode.OK, HttpStatusCode.Created, HttpStatusCode.Accepted);
    }

    [Fact]
    public async Task A_bot_answer_cannot_start_another_bot_chain_past_the_depth_limit()
    {
        var model = new RuntimeScriptedModel { Answer = "elo da cadeia" };
        using var host = Host(model);
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        var bot = await PublishedBotAsync(admin);

        var first = await CreateAsync(alice, bot.Id, "primeira");
        await DrainAsync(host);
        var firstMessage = JsonNode.Parse(await alice.GetStringAsync(RunUrl(bot.Id, first)))!["messageId"]!.GetValue<Guid>();

        var second = await PostRunAsync(alice, bot.Id, "reagindo à resposta do bot", trigger: "mention", triggerMessageId: firstMessage);
        second.StatusCode.Should().Be(HttpStatusCode.Accepted, await second.Content.ReadAsStringAsync());
        var secondId = JsonNode.Parse(await second.Content.ReadAsStringAsync())!["id"]!.GetValue<Guid>();
        await DrainAsync(host);
        var secondMessage = JsonNode.Parse(await alice.GetStringAsync(RunUrl(bot.Id, secondId)))!["messageId"]!.GetValue<Guid>();

        var third = await PostRunAsync(alice, bot.Id, "mais um elo", trigger: "mention", triggerMessageId: secondMessage);
        third.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await third.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.Loop);
    }

    [Fact]
    public async Task Concurrent_runs_per_user_are_capped()
    {
        using var host = Host(new RuntimeScriptedModel(), perUser: 2);
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        var bot = await PublishedBotAsync(admin);
        await CreateAsync(alice, bot.Id, "uma");
        await CreateAsync(alice, bot.Id, "duas");
        var third = await PostRunAsync(alice, bot.Id, "três");
        third.StatusCode.Should().Be(HttpStatusCode.TooManyRequests);
        (await third.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.Concurrency);
        await DrainAsync(host);
    }

    [Fact]
    public async Task A_granted_tool_runs_once_and_is_disclosed()
    {
        var mcp = new StockMcp();
        var model = new RuntimeScriptedModel { ToolName = "stock", ToolArguments = new JsonObject { ["sku"] = "A1" }, Answer = "Há 42 unidades." };
        using var host = Host(model, mcp);
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        var ready = await ToolBotAsync(admin, McpImpact.Read);

        var runId = await CreateAsync(alice, ready.BotId, "quanto estoque do A1?");
        await DrainAsync(host);
        await DrainAsync(host);
        var state = JsonNode.Parse(await alice.GetStringAsync(RunUrl(ready.BotId, runId)))!;
        state["status"]!.GetValue<string>().Should().Be(BotRunStates.Completed, state.ToJsonString());
        state["tools"]!.AsArray().Select(x => x!.GetValue<string>()).Should().Equal("stock");
        mcp.ToolCalls.Should().Be(1);
        model.LastUserPrompt.Should().Contain("42 unidades");

        await using var db = factory.CreateMigratorDbContext();
        var message = await db.Messages.IgnoreQueryFilters()
            .SingleAsync(x => x.Id == new MessageId(state["messageId"]!.GetValue<Guid>()));
        message.Body.Should().Contain("Há 42 unidades.").And.EndWith("tools: stock");
    }

    [Fact]
    public async Task A_write_tool_waits_for_approval_and_runs_exactly_once_after_it()
    {
        var mcp = new StockMcp();
        var model = new RuntimeScriptedModel { ToolName = "stock", ToolArguments = new JsonObject { ["sku"] = "A9" }, Answer = "Reserva feita." };
        using var host = Host(model, mcp, guardrails: true);
        using var admin = Client(host, "demo");
        using var alice = Client(host, "alice");
        var ready = await ToolBotAsync(admin, McpImpact.WriteHighImpact);
        var policy = await SendAsync(admin, $"/api/v1/admin/ai/guardrails/workspaces/{WorkspaceId}/policy", new
        {
            botId = ready.BotId,
            expectedVersion = 0,
            document = new
            {
                providers = new { allow = new[] { "mock" }, deny = Array.Empty<string>() },
                models = new { allow = new[] { "*" }, deny = Array.Empty<string>() },
                sources = new { allow = new[] { "*" }, deny = Array.Empty<string>() },
                tools = new { allow = new[] { "stock" }, deny = Array.Empty<string>() },
                destinations = new { allow = new[] { "mcp.example" }, deny = Array.Empty<string>() },
                dataClasses = new { allow = new[] { "internal" }, deny = Array.Empty<string>() },
                limits = new { maxPromptTokens = 1000, maxContextTokens = 1000, maxTurns = 5, maxToolCalls = 5, maxDepth = 3, maxDurationMs = 30000, maxConcurrentRuns = 5, dailyBudgetUsd = 5 },
                requireCitations = false,
                approvalTtlSeconds = 300
            }
        });
        policy.StatusCode.Should().Be(HttpStatusCode.OK, await policy.Content.ReadAsStringAsync());

        var runId = await CreateAsync(alice, ready.BotId, "reserve o A9");
        await DrainAsync(host);
        var waiting = JsonNode.Parse(await alice.GetStringAsync(RunUrl(ready.BotId, runId)))!;
        waiting["status"]!.GetValue<string>().Should().Be(BotRunStates.WaitingApproval, waiting.ToJsonString());
        var approvalId = waiting["waitingApprovalId"]!.GetValue<Guid>();
        mcp.ToolCalls.Should().Be(0);

        await ExpireLeasesAsync();
        await DrainAsync(host);
        mcp.ToolCalls.Should().Be(0, "an undecided approval never executes");
        (await alice.GetStringAsync(RunUrl(ready.BotId, runId))).Should().Contain(BotRunStates.WaitingApproval);

        var decided = await SendAsync(admin,
            $"/api/v1/admin/ai/guardrails/workspaces/{WorkspaceId}/approvals/{approvalId}/decision", new { approve = true });
        decided.StatusCode.Should().Be(HttpStatusCode.OK, await decided.Content.ReadAsStringAsync());
        await ExpireLeasesAsync();
        await DrainAsync(host);
        await DrainAsync(host);

        var done = JsonNode.Parse(await alice.GetStringAsync(RunUrl(ready.BotId, runId)))!;
        done["status"]!.GetValue<string>().Should().Be(BotRunStates.Completed, done.ToJsonString());
        mcp.ToolCalls.Should().Be(1);
        await DrainAsync(host);
        mcp.ToolCalls.Should().Be(1);
    }

    private async Task DrainAsync(WebApplicationFactory<Program> host)
    {
        using var scope = host.Services.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<BotRuntimeService>();
        // A fresh lease on a requeued run keeps it out of an immediate second pass, which is the point.
        await service.ProcessBatchAsync(CancellationToken.None);
    }

    /// <summary>Stands in for the wait between worker passes.</summary>
    private async Task ExpireLeasesAsync()
    {
        await using var db = factory.CreateMigratorDbContext();
        await db.BotConversationRuns.IgnoreQueryFilters().ExecuteUpdateAsync(x => x.SetProperty(r => r.LeaseUntil, (DateTimeOffset?)null));
    }

    /// <summary>Runs left active by another test would count against the caps of this one.</summary>
    private async Task ResetRunsAsync()
    {
        await using var db = factory.CreateMigratorDbContext();
        await db.BotConversationRuns.IgnoreQueryFilters()
            .Where(x => x.Status == BotRunStates.Queued || x.Status == BotRunStates.Running || x.Status == BotRunStates.WaitingApproval)
            .ExecuteUpdateAsync(x => x.SetProperty(r => r.Status, BotRunStates.Cancelled));
    }

    private async Task SetLeftAsync(UserId user, DateTimeOffset? leftAt)
    {
        await using var db = factory.CreateMigratorDbContext();
        var member = await db.ChannelMembers.IgnoreQueryFilters()
            .SingleAsync(x => x.ChannelId == SeedData.DemoChannelId && x.UserId == user);
        member.LeftAt = leftAt;
        await db.SaveChangesAsync();
    }

    private static async Task<Guid> CreateAsync(HttpClient client, Guid botId, string question)
    {
        var response = await PostRunAsync(client, botId, question);
        response.StatusCode.Should().Be(HttpStatusCode.Accepted, await response.Content.ReadAsStringAsync());
        return JsonNode.Parse(await response.Content.ReadAsStringAsync())!["id"]!.GetValue<Guid>();
    }

    private static Task<HttpResponseMessage> PostRunAsync(
        HttpClient client, Guid botId, string question, string? key = null, string trigger = "ask", Guid? triggerMessageId = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/bots/{botId}/runs")
        {
            Content = JsonContent.Create(new
            {
                workspaceId = WorkspaceId,
                channelId = Channel,
                question,
                contextMessages = 3,
                trigger,
                triggerMessageId
            })
        };
        request.Headers.Add("Idempotency-Key", key ?? $"run-{Guid.NewGuid():N}");
        return client.SendAsync(request);
    }

    private static string RunUrl(Guid botId, Guid runId) => $"/api/v1/bots/{botId}/runs/{runId}?workspaceId={WorkspaceId}";

    private static string CancelUrl(Guid botId, Guid runId) => $"/api/v1/bots/{botId}/runs/{runId}/cancel?workspaceId={WorkspaceId}";

    private static string BotUrl(Guid botId) => $"/api/v1/admin/ai/bots/workspaces/{WorkspaceId}/{botId}";

    private static async Task<HttpResponseMessage> SendAsync(HttpClient client, string url, object body)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body) };
        request.Headers.Add("Idempotency-Key", $"rt-{Guid.NewGuid():N}");
        return await client.SendAsync(request);
    }

    private static async Task<JsonNode> JsonAsync(HttpClient client, string url, object body, HttpMethod? method = null)
    {
        var request = new HttpRequestMessage(method ?? HttpMethod.Post, url) { Content = JsonContent.Create(body) };
        request.Headers.Add("Idempotency-Key", $"rt-{Guid.NewGuid():N}");
        var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue(text);
        return JsonNode.Parse(text)!;
    }

    private static object BotDraft(string name, Guid[]? grants = null, int revision = 0) => new
    {
        name,
        description = "Bot do runtime",
        allowDms = true,
        systemPrompt = "Responda com base nas fontes e no contexto recebidos.",
        provider = "mock",
        modelId = "mock-small",
        parameters = new { temperature = 0.2 },
        dataClass = "internal",
        channelIds = new[] { Channel },
        skillVersionIds = Array.Empty<Guid>(),
        mcpToolGrantIds = grants ?? Array.Empty<Guid>(),
        maxTurns = 4,
        maxInputTokens = 4000,
        maxOutputTokens = 1000,
        dailyBudgetUsd = 1,
        expectedRevision = revision
    };

    /// <summary>The workspace caps how many bots exist and the whole suite shares that cap: each test removes its bots.</summary>
    private async Task<BotRef> PublishedBotAsync(HttpClient admin) => await FreshBotAsync(admin);

    private async Task<BotRef> FreshBotAsync(HttpClient admin, Guid[]? grants = null)
    {
        await ResetRunsAsync();
        var name = $"Run {Guid.NewGuid():N}"[..16];
        var list = $"/api/v1/admin/ai/bots/workspaces/{WorkspaceId}";
        var created = await JsonAsync(admin, list, BotDraft(name, grants));
        var id = created["id"]!.GetValue<Guid>();
        _bots.Add(id);
        var published = await JsonAsync(admin, $"{list}/{id}/publish", BotDraft(name, grants, created["revision"]!.GetValue<int>()));
        return new BotRef(id, published["principalUserId"]!.GetValue<Guid>(), published["revision"]!.GetValue<int>());
    }

    private async Task<ToolBot> ToolBotAsync(HttpClient admin, string impact)
    {
        await ResetRunsAsync();
        const string endpoint = "https://mcp.example/mcp";
        var mcpUrl = $"/api/v1/admin/integrations/mcp/workspaces/{WorkspaceId}";
        var server = await JsonAsync(admin, mcpUrl, new
        {
            name = $"ERP {Guid.NewGuid():N}",
            endpoint,
            transport = McpTransportKind.StreamableHttp,
            authKind = McpAuthKind.SecretReference,
            token = "mcp-live-token-runtime",
            audience = endpoint,
            resource = endpoint,
            allowlist = new[] { "mcp.example" }
        });
        var serverId = server["id"]!.GetValue<Guid>();
        var detail = await JsonAsync(admin, $"{mcpUrl}/{serverId}/discover", new { });
        var toolId = detail["tools"]!.AsArray().Single(x => x!["name"]!.GetValue<string>() == "stock")!["id"]!.GetValue<Guid>();
        await JsonAsync(admin, $"{mcpUrl}/{serverId}/tools/{toolId}/approve", new { impactClass = impact });
        await JsonAsync(admin, $"{mcpUrl}/{serverId}/enable", new { });

        var name = $"ERP {Guid.NewGuid():N}"[..16];
        var list = $"/api/v1/admin/ai/bots/workspaces/{WorkspaceId}";
        var created = await JsonAsync(admin, list, BotDraft(name));
        var botId = created["id"]!.GetValue<Guid>();
        _bots.Add(botId);
        var grant = await JsonAsync(admin, $"{mcpUrl}/{serverId}/grants", new { botId, toolId, classification = "internal", channelIds = new[] { Channel } });
        var grantId = grant["id"]!.GetValue<Guid>();
        var draft = await JsonAsync(admin, $"{list}/{botId}", BotDraft(name, [grantId], created["revision"]!.GetValue<int>()), HttpMethod.Put);
        await JsonAsync(admin, $"{list}/{botId}/publish", BotDraft(name, [grantId], draft["revision"]!.GetValue<int>()));
        return new ToolBot(botId, serverId, toolId, grantId);
    }

    private WebApplicationFactory<Program> Host(
        RuntimeScriptedModel model, IMcpTransport? mcp = null, bool runtime = true, bool guardrails = false, int perUser = 3) =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Features:AiBots:Enabled", "true");
            builder.UseSetting("Features:Mcp:Enabled", "true");
            builder.UseSetting("Features:BotToolWrites:Enabled", "true");
            builder.UseSetting("Features:BotGuardrails:Enabled", guardrails ? "true" : "false");
            builder.UseSetting("Features:BotRuntime:Enabled", runtime ? "true" : "false");
            builder.UseSetting("Features:BotRuntime:MaxActiveRunsPerUser", perUser.ToString());
            builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<IConnectorAddressLookup>(new PublicLookup());
                services.AddSingleton(mcp ?? new StockMcp());
                services.AddSingleton<IBotModelSelector>(model);
            });
        });

    private static HttpClient Client(WebApplicationFactory<Program> host, string user)
    {
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", user);
        return client;
    }

    private sealed record BotRef(Guid Id, Guid PrincipalUserId, int Revision);

    private sealed record ToolBot(Guid BotId, Guid ServerId, Guid ToolId, Guid GrantId);
}

/// <summary>Scripted model: first answers with a tool call when one is configured, then with the final text.</summary>
internal sealed class RuntimeScriptedModel : IBotModelSelector, IAiCompletionProvider
{
    private int _calls;

    public string Answer { get; set; } = "Resposta do bot.";
    public string? ToolName { get; set; }
    public JsonObject ToolArguments { get; set; } = new();
    public bool Fail { get; set; }
    public string LastUserPrompt { get; private set; } = string.Empty;
    public int Calls => _calls;
    public string Name => "Mock";

    public IAiCompletionProvider? Select(EffectiveAiRuntime runtime) => this;

    public Task<AiCompletionResponse> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _calls);
        if (Fail)
        {
            throw new HttpRequestException("provider down");
        }

        LastUserPrompt = request.UserPrompt;
        var toolDone = request.UserPrompt.Contains("<tool name=", StringComparison.Ordinal);
        var text = ToolName is not null && !toolDone
            ? new JsonObject { ["tool"] = ToolName, ["arguments"] = ToolArguments.DeepClone() }.ToJsonString()
            : Answer;
        return Task.FromResult(new AiCompletionResponse(text, 10, 5, 1));
    }
}

file sealed class PublicLookup : IConnectorAddressLookup
{
    public IReadOnlyList<System.Net.IPAddress> Lookup(string host) => [System.Net.IPAddress.Parse("1.1.1.1")];
}

file sealed class StockMcp : IMcpTransport
{
    public int ToolCalls { get; private set; }

    public Task<McpHttpResult> SendAsync(McpHttpRequest request, CancellationToken cancellationToken)
    {
        var method = JsonNode.Parse(request.Body)?["method"]?.GetValue<string>();
        JsonObject result;
        if (method == "tools/list")
        {
            result = new JsonObject
            {
                ["tools"] = new JsonArray(new JsonObject
                {
                    ["name"] = "stock",
                    ["description"] = "estoque",
                    ["inputSchema"] = new JsonObject
                    {
                        ["type"] = "object",
                        ["properties"] = new JsonObject { ["sku"] = new JsonObject { ["type"] = "string" } }
                    }
                })
            };
        }
        else if (method == "tools/call")
        {
            ToolCalls++;
            result = new JsonObject { ["content"] = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = "42 unidades" }) };
        }
        else
        {
            result = new JsonObject { ["protocolVersion"] = "2025-06-18" };
        }

        var body = new JsonObject { ["jsonrpc"] = "2.0", ["id"] = 1, ["result"] = result }.ToJsonString();
        return Task.FromResult(new McpHttpResult(200, "application/json", body, null));
    }
}
