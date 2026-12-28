using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Npgsql;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.Infrastructure.Ai;
using VibeChat.Integrations;
using VibeChat.Messaging;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

public sealed record PublishedBot(Guid Id, UserId Principal, int Revision, BotDraftBody Draft);

/// <summary>What the admin form sends. A test changes only what it is about.</summary>
public sealed record BotDraftBody
{
    public string Name { get; init; } = $"Bot {Guid.NewGuid():N}"[..16];
    public string Description { get; init; } = "Bot do runtime";
    public bool AllowDms { get; init; } = true;
    public string SystemPrompt { get; init; } = "Responda com base nas fontes e no contexto recebidos.";
    public string Provider { get; init; } = "mock";
    public string ModelId { get; init; } = "mock-small";
    public string? FallbackModelId { get; init; }
    public object Parameters { get; init; } = new { temperature = 0.2 };
    public string DataClass { get; init; } = "internal";
    public Guid[] ChannelIds { get; init; } = [SeedData.DemoChannelId.Value];
    public Guid[] SkillVersionIds { get; init; } = [];
    public Guid[] KnowledgeGrantIds { get; init; } = [];
    public Guid[] McpToolGrantIds { get; init; } = [];
    public int MaxTurns { get; init; } = 4;
    public int MaxInputTokens { get; init; } = 4000;
    public int MaxOutputTokens { get; init; } = 1000;
    public decimal DailyBudgetUsd { get; init; } = 1;
    public int ExpectedRevision { get; init; }
}

/// <summary>
/// One API host for a class of B-161 tests, with a scripted model and a scripted tool server. Nothing runs in the background:
/// a test moves the outbox and the worker by hand, so it decides what happens while a run is at work.
/// </summary>
public sealed class BotRuntimeHost(VibeChatApiFactory factory) : IAsyncLifetime
{
    public static readonly Guid Workspace = SeedData.DemoWorkspaceId.Value;
    public static readonly Guid Geral = SeedData.DemoChannelId.Value;

    private readonly List<Guid> _bots = [];
    private readonly List<Guid> _channels = [];
    private readonly List<Guid> _servers = [];
    private readonly List<Guid> _sources = [];
    private IAsyncDisposable _collectionHold = null!;

    public WebApplicationFactory<Program> Api { get; private set; } = null!;
    public HttpClient Admin { get; private set; } = null!;
    public HttpClient Alice { get; private set; } = null!;
    public HttpClient Bob { get; private set; } = null!;
    public ScriptedModel Model { get; } = new();
    public ScriptedTools Tools { get; } = new();
    public WatchedDatabase Database { get; } = new();

    /// <summary>Runs right before a message of the bot is written: a test throws here to end the pass at its worst moment.</summary>
    public Action? BeforeBotSpeaks { get; set; }

    /// <summary>When set, runs use the real provider choice and the real OpenRouter client, and this answers on the wire.</summary>
    public OpenRouterWire? Wire { get; set; }

    public BotRuntimeOptions Options => Api.Services.GetRequiredService<IOptions<BotRuntimeOptions>>().Value;

    public BotAuditOptions Audit => Api.Services.GetRequiredService<IOptions<BotAuditOptions>>().Value;

    public bool Guardrails
    {
        set => Api.Services.GetRequiredService<IOptions<BotGuardrailOptions>>().Value.Enabled = value;
    }

    public bool Knowledge
    {
        set => Api.Services.GetRequiredService<IOptions<BotKnowledgeOptions>>().Value.Enabled = value;
    }

    public bool Mcp
    {
        set => Api.Services.GetRequiredService<IOptions<McpOptions>>().Value.Enabled = value;
    }

    public async Task InitializeAsync()
    {
        Api = factory.WithWebHostBuilder(builder =>
        {
            foreach (var feature in new[] { "AiBots", "BotKnowledge", "Mcp", "BotToolWrites", "BotRuntime", "BotAudit" })
            {
                builder.UseSetting($"Features:{feature}:Enabled", "true");
            }

            builder.ConfigureTestServices(services =>
            {
                services.Remove(services.Single(x => x.ImplementationType == typeof(OutboxDispatcher)));
                services.AddSingleton<IConnectorAddressLookup>(new PublicLookup());
                services.AddSingleton<IMcpTransport>(Tools);
                services.ConfigureDbContext<VibeChatDbContext>(options => options.AddInterceptors(Database));
                services.AddScoped<MessageWriter>();
                services.AddScoped<IMessageWriter>(sp => new WatchedWriter(this, sp.GetRequiredService<MessageWriter>()));
                services.AddScoped<IBotModelSelector>(_ => Wire is null ? Model : new DefaultBotModelSelector(new OpenRouterAiProvider(new HttpClient(Wire))));
            });
        });
        Admin = Client("demo");
        Alice = Client("alice");
        Bob = Client("bob");

        // Last here and first to go: a hold that leaks stops the whole collection.
        _collectionHold = await factory.Services.GetRequiredService<OutboxProcessor>().HoldBatchAsync(CancellationToken.None);
    }

    public async Task DisposeAsync()
    {
        await _collectionHold.DisposeAsync();
        Admin.Dispose();
        Alice.Dispose();
        Bob.Dispose();
        await Api.DisposeAsync();
    }

    public VibeChatDbContext Db() => factory.CreateMigratorDbContext();

    /// <summary>
    /// The workspace caps how many bots, MCP servers and sources exist, and the whole suite shares those caps:
    /// each test leaves nothing behind that counts.
    /// </summary>
    public async Task ResetAsync()
    {
        Model.Reset();
        Tools.Reset();
        Database.Reset();
        Wire = null;
        BeforeBotSpeaks = null;
        (Guardrails, Knowledge, Mcp) = (false, true, true);
        var fresh = new BotRuntimeOptions();
        (Options.Enabled, Options.MaxAttempts) = (true, fresh.MaxAttempts);
        (Options.MaxActiveRunsPerUser, Options.MaxActiveRunsPerBot) = (fresh.MaxActiveRunsPerUser, fresh.MaxActiveRunsPerBot);
        Audit.MaxRunsPerWorkspace = new BotAuditOptions().MaxRunsPerWorkspace;
        await using var db = Db();
        var (bots, channels) = (_bots.ToArray(), _channels.Select(x => new ChannelId(x)).ToArray());
        await db.BotConversationRuns.IgnoreQueryFilters().Where(x => bots.Contains(x.BotId)).ExecuteDeleteAsync();
        await db.AiBotDefinitions.IgnoreQueryFilters().Where(x => bots.Contains(x.Id)).ExecuteDeleteAsync();
        await db.ChannelMembers.IgnoreQueryFilters().Where(x => channels.Contains(x.ChannelId)).ExecuteDeleteAsync();
        await db.McpServers.IgnoreQueryFilters().Where(x => _servers.Contains(x.Id))
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.Status, McpServerStatus.Revoked));
        await db.BotKnowledgeSources.IgnoreQueryFilters().Where(x => _sources.Contains(x.Id))
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.DeletedAt, DateTimeOffset.UtcNow));
        _bots.Clear();
        _channels.Clear();
        _servers.Clear();
        _sources.Clear();
    }

    public async Task<PublishedBot> PublishBotAsync(BotDraftBody? draft = null) => await PublishAgainAsync(await DraftBotAsync(draft));

    public async Task<PublishedBot> PublishAgainAsync(PublishedBot bot, BotDraftBody? draft = null)
    {
        var body = (draft ?? bot.Draft) with { ExpectedRevision = bot.Revision };
        var published = await OkAsync(Admin, HttpMethod.Post, $"{BotsUrl}/{bot.Id}/publish", body);
        return new PublishedBot(
            bot.Id, new UserId(published["principalUserId"]!.GetValue<Guid>()), published["revision"]!.GetValue<int>(), body);
    }

    /// <summary>A bot that may use the tool "stock", approved with the given impact.</summary>
    public async Task<PublishedBot> PublishToolBotAsync(string impact, BotDraftBody? draft = null)
    {
        const string endpoint = "https://mcp.example/mcp";
        var url = $"/api/v1/admin/integrations/mcp/workspaces/{Workspace}";
        var server = (await OkAsync(Admin, HttpMethod.Post, url, new
        {
            name = $"ERP {Guid.NewGuid():N}",
            endpoint,
            transport = McpTransportKind.StreamableHttp,
            authKind = McpAuthKind.SecretReference,
            token = "mcp-live-token-runtime",
            audience = endpoint,
            resource = endpoint,
            allowlist = new[] { "mcp.example" }
        }))["id"]!.GetValue<Guid>();
        _servers.Add(server);
        var found = await OkAsync(Admin, HttpMethod.Post, $"{url}/{server}/discover", new { });
        var toolId = found["tools"]!.AsArray().Single(x => x!["name"]!.GetValue<string>() == ScriptedTools.Stock)!["id"]!.GetValue<Guid>();
        await OkAsync(Admin, HttpMethod.Post, $"{url}/{server}/tools/{toolId}/approve", new { impactClass = impact });
        await OkAsync(Admin, HttpMethod.Post, $"{url}/{server}/enable", new { });

        var bot = await DraftBotAsync(draft);
        var grant = await OkAsync(Admin, HttpMethod.Post, $"{url}/{server}/grants",
            new { botId = bot.Id, toolId, classification = "internal", channelIds = bot.Draft.ChannelIds });
        return await PublishAgainAsync(bot with { Draft = bot.Draft with { McpToolGrantIds = [grant["id"]!.GetValue<Guid>()] } });
    }

    /// <summary>Gives the draft of the bot something to read. People only notice after the next publish.</summary>
    public async Task<PublishedBot> GrantSourceAsync(PublishedBot bot, string name, string text)
    {
        var url = $"/api/v1/admin/ai/knowledge/workspaces/{Workspace}";
        var source = (await OkAsync(Admin, HttpMethod.Post, url, new { name, classification = "internal", kind = "file", text }))["id"]!.GetValue<Guid>();
        _sources.Add(source);
        var grant = (await OkAsync(Admin, HttpMethod.Post, $"{url}/{source}/grants", new { botId = bot.Id }))["id"]!.GetValue<Guid>();
        var revision = (await OkAsync(Admin, HttpMethod.Get, $"{BotsUrl}/{bot.Id}"))["revision"]!.GetValue<int>();
        return bot with { Revision = revision, Draft = bot.Draft with { KnowledgeGrantIds = [.. bot.Draft.KnowledgeGrantIds, grant] } };
    }

    public Task DisableAsync(PublishedBot bot) =>
        OkAsync(Admin, HttpMethod.Post, $"{BotsUrl}/{bot.Id}/disable", new { expectedRevision = bot.Revision });

    public async Task RevokeToolsAsync(PublishedBot bot)
    {
        await using var db = Db();
        await db.BotMcpGrants.IgnoreQueryFilters().Where(x => x.BotId == bot.Id)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.RevokedAt, DateTimeOffset.UtcNow));
    }

    public async Task SwitchServersOffAsync()
    {
        await using var db = Db();
        await db.McpServers.IgnoreQueryFilters().Where(x => _servers.Contains(x.Id))
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.Status, McpServerStatus.Disabled));
    }

    public async Task RevokeSourcesAsync(PublishedBot bot)
    {
        await using var db = Db();
        await db.BotKnowledgeGrants.IgnoreQueryFilters().Where(x => x.BotId == bot.Id)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.RevokedAt, DateTimeOffset.UtcNow));
    }

    public async Task<PublishedBot> DraftBotAsync(BotDraftBody? draft = null)
    {
        draft ??= new BotDraftBody();
        var created = await OkAsync(Admin, HttpMethod.Post, BotsUrl, draft);
        var id = created["id"]!.GetValue<Guid>();
        _bots.Add(id);
        return new PublishedBot(id, default, created["revision"]!.GetValue<int>(), draft);
    }

    public Task PublishPolicyAsync(Guid botId, int maxDurationMs = 3_600_000, decimal dailyBudgetUsd = 5m, int maxConcurrentRuns = 5) =>
        OkAsync(Admin, HttpMethod.Post, $"/api/v1/admin/ai/guardrails/workspaces/{Workspace}/policy", new
        {
            botId,
            expectedVersion = 0,
            document = new
            {
                providers = Everything,
                models = Everything,
                sources = Everything,
                tools = new { allow = new[] { ScriptedTools.Stock }, deny = Array.Empty<string>() },
                destinations = new { allow = new[] { "mcp.example" }, deny = Array.Empty<string>() },
                dataClasses = new { allow = new[] { "internal" }, deny = Array.Empty<string>() },
                limits = new
                {
                    maxPromptTokens = 4000,
                    maxContextTokens = 4000,
                    maxTurns = 5,
                    maxToolCalls = 5,
                    maxDepth = 3,
                    maxDurationMs,
                    maxConcurrentRuns,
                    dailyBudgetUsd
                },
                requireCitations = false,
                approvalTtlSeconds = 3600
            }
        });

    public Task DecideAsync(Guid approvalId, bool approve) =>
        OkAsync(Admin, HttpMethod.Post, $"/api/v1/admin/ai/guardrails/workspaces/{Workspace}/approvals/{approvalId}/decision", new { approve });

    public async Task<Guid> CreateChannelAsync(string type, string? layout = null)
    {
        var name = $"b161-{Guid.NewGuid():N}"[..20];
        var id = (await OkAsync(Admin, HttpMethod.Post, $"/api/v1/workspaces/{Workspace}/channels", new { name, type, layout }))["id"]!.GetValue<Guid>();
        _channels.Add(id);
        return id;
    }

    public async Task<Guid> CreateTopicAsync(Guid channelId) =>
        (await OkAsync(Admin, HttpMethod.Post, $"/api/v1/channels/{channelId}/topics",
            new { title = "Assunto", idempotencyKey = $"topic-{Guid.NewGuid():N}" }))["id"]!.GetValue<Guid>();

    public async Task<Guid> OpenDirectAsync(HttpClient who, UserId other) =>
        (await OkAsync(who, HttpMethod.Post, $"/api/v1/workspaces/{Workspace}/dms", new { userId = other.Value }))["id"]!.GetValue<Guid>();

    public async Task<Guid> OpenThreadAsync(HttpClient who, Guid channelId, Guid messageId) =>
        (await OkAsync(who, HttpMethod.Post, $"/api/v1/channels/{channelId}/messages/{messageId}/threads", new { }))["id"]!.GetValue<Guid>();

    /// <summary>What a person writes in a conversation: <c>channels/{id}</c>, <c>topics/{id}</c> or <c>threads/{id}</c>.</summary>
    public async Task<Guid> WriteAsync(HttpClient who, string conversation, string body, Guid? replyTo = null)
    {
        var id = Guid.NewGuid();
        await OkAsync(who, HttpMethod.Post, $"/api/v1/{conversation}/messages",
            new { messageId = id, idempotencyKey = $"b161-{id:N}", body, replyToMessageId = replyTo });
        return id;
    }

    /// <summary>Calls the bot by name in a conversation, #geral unless told otherwise.</summary>
    public Task<Guid> MentionAsync(HttpClient who, PublishedBot bot, string text, string? conversation = null) =>
        WriteAsync(who, conversation ?? $"channels/{Geral}", $"{MentionTokens.UserBodyToken(bot.Principal)} {text}");

    public async Task<Guid> AskAsync(HttpClient who, PublishedBot bot, string question, Guid? channel = null, Guid? topic = null, Guid? thread = null, Guid? about = null)
    {
        var response = await PostRunAsync(who, bot.Id, question, channel, topic, thread, about);
        var text = await response.Content.ReadAsStringAsync();
        response.StatusCode.Should().Be(HttpStatusCode.Accepted, text);
        return JsonNode.Parse(text)!["id"]!.GetValue<Guid>();
    }

    public Task<HttpResponseMessage> PostRunAsync(
        HttpClient who, Guid botId, string question, Guid? channel = null, Guid? topic = null, Guid? thread = null, Guid? about = null, string? key = null) =>
        SendAsync(who, HttpMethod.Post, $"/api/v1/bots/{botId}/runs", new
        {
            workspaceId = Workspace,
            channelId = channel ?? Geral,
            topicId = topic,
            threadId = thread,
            question,
            contextMessages = 3,
            triggerMessageId = about
        }, key);

    public async Task<JsonNode> StateAsync(HttpClient who, PublishedBot bot, Guid runId) =>
        JsonNode.Parse(await who.GetStringAsync(RunUrl(bot.Id, runId)))!;

    public Task<HttpResponseMessage> CancelAsync(HttpClient who, PublishedBot bot, Guid runId) =>
        who.PostAsync($"/api/v1/bots/{bot.Id}/runs/{runId}/cancel?workspaceId={Workspace}", null);

    public static string RunUrl(Guid botId, Guid runId) => $"/api/v1/bots/{botId}/runs/{runId}?workspaceId={Workspace}";

    /// <summary>One round of the worker: every run that is due is advanced once.</summary>
    public Task<int> WorkAsync() =>
        ActivatorUtilities.CreateInstance<BotRuntimeDispatcher>(Api.Services).RunOnceAsync(CancellationToken.None);

    /// <summary>Delivers what was written: real time, search and, for a bot, the question it becomes.</summary>
    public async Task DeliverAsync()
    {
        var outbox = Api.Services.GetRequiredService<OutboxProcessor>();
        for (var i = 0; i < 80 && await outbox.ProcessBatchAsync(CancellationToken.None) > 0; i++)
        {
        }
    }

    /// <summary>Another worker takes the run over, as when the lease of this one ran out.</summary>
    public async Task<Guid> TakeOverAsync(Guid runId)
    {
        var other = Guid.NewGuid();
        await using var db = Db();
        await db.BotConversationRuns.IgnoreQueryFilters().Where(x => x.Id == runId)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.ClaimId, other));
        return other;
    }

    /// <summary>The run is back in the queue, as a worker leaves it when it is told to stop.</summary>
    public async Task GiveBackAsync(Guid runId)
    {
        await using var db = Db();
        await db.BotConversationRuns.IgnoreQueryFilters().Where(x => x.Id == runId)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.Status, BotRunStates.Queued));
    }

    /// <summary>Time goes by for the runs of this test. The clock of the host cannot move, so the rows do.</summary>
    public async Task ElapseAsync(TimeSpan time)
    {
        await using var db = Db();
        var bots = _bots.ToArray();
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            UPDATE ai.bot_conversation_runs
            SET "CreatedAt" = "CreatedAt" - {time}, "UpdatedAt" = "UpdatedAt" - {time}, "ExpiresAt" = "ExpiresAt" - {time},
                "ClaimedAt" = "ClaimedAt" - {time}, "LeaseUntil" = "LeaseUntil" - {time}, "CompletedAt" = "CompletedAt" - {time}
            WHERE "BotId" = ANY ({bots})
            """);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            UPDATE ai.bot_approval_requests
            SET "CreatedAt" = "CreatedAt" - {time}, "ExpiresAt" = "ExpiresAt" - {time}
            WHERE "BotId" = ANY ({bots})
            """);
    }

    public async Task<BotConversationRun[]> RunsAsync(PublishedBot bot)
    {
        await using var db = Db();
        return await db.BotConversationRuns.IgnoreQueryFilters().AsNoTracking()
            .Where(x => x.BotId == bot.Id).OrderBy(x => x.CreatedAt).ToArrayAsync();
    }

    /// <summary>Everything the bot wrote, oldest first.</summary>
    public async Task<Message[]> SaidByAsync(PublishedBot bot)
    {
        await using var db = Db();
        return await db.Messages.IgnoreQueryFilters().AsNoTracking()
            .Where(x => x.AuthorId == bot.Principal).OrderBy(x => x.CreatedAt).ToArrayAsync();
    }

    public async Task<JsonNode> OkAsync(HttpClient who, HttpMethod method, string url, object? body = null)
    {
        var response = await SendAsync(who, method, url, body);
        var text = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue($"{method} {url} -> {(int)response.StatusCode} {text}");
        return text.Length == 0 ? new JsonObject() : JsonNode.Parse(text)!;
    }

    public static async Task<HttpResponseMessage> SendAsync(HttpClient who, HttpMethod method, string url, object? body = null, string? key = null)
    {
        var request = new HttpRequestMessage(method, url) { Content = body is null ? null : JsonContent.Create(body) };
        request.Headers.Add("Idempotency-Key", key ?? $"b161-{Guid.NewGuid():N}");
        return await who.SendAsync(request);
    }

    private static readonly object Everything = new { allow = new[] { "*" }, deny = Array.Empty<string>() };

    public static string BotsUrl => $"/api/v1/admin/ai/bots/workspaces/{Workspace}";

    private HttpClient Client(string user)
    {
        var client = Api.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", user);
        return client;
    }

    private sealed class WatchedWriter(BotRuntimeHost host, IMessageWriter writer) : IMessageWriter
    {
        public Task<MessageSendResult> SendAsync(SendMessageCommand command, CancellationToken cancellationToken)
        {
            if (command.AuthorIsBot)
            {
                host.BeforeBotSpeaks?.Invoke();
            }

            return writer.SendAsync(command, cancellationToken);
        }

        public Task<ForwardMessageResult> ForwardAsync(ForwardMessageCommand command, CancellationToken cancellationToken) =>
            writer.ForwardAsync(command, cancellationToken);
    }

    private sealed class PublicLookup : IConnectorAddressLookup
    {
        public IReadOnlyList<IPAddress> Lookup(string host) => [IPAddress.Parse("1.1.1.1")];
    }
}

/// <summary>A free model that says what the test tells it to.</summary>
public sealed class ScriptedModel : IBotModelSelector, IAiCompletionProvider
{
    private readonly List<AiCompletionRequest> _asked = [];

    public string Name => "Mock";

    public Func<AiCompletionRequest, Task<string>> Reply { get; set; } = null!;

    public int Calls => Asked.Count;

    public IReadOnlyList<AiCompletionRequest> Asked
    {
        get
        {
            lock (_asked)
            {
                return _asked.ToArray();
            }
        }
    }

    public string LastPrompt => Asked[^1].UserPrompt;

    public void Reset()
    {
        lock (_asked)
        {
            _asked.Clear();
        }

        Answers("Resposta do bot.");
    }

    public void Answers(string text) => Reply = _ => Task.FromResult(text);

    /// <summary>Asks for the tool once per item and, with every result in hand, answers.</summary>
    public void UsesStock(string answer, params string[] items) => Reply = request =>
    {
        var done = request.UserPrompt.Split("<tool name=").Length - 1;
        return Task.FromResult(done < items.Length ? Call(items[done]) : answer);
    };

    /// <summary>How a model asks for the tool.</summary>
    public static string Call(string item) =>
        new JsonObject { ["tool"] = ScriptedTools.Stock, ["arguments"] = new JsonObject { ["sku"] = item } }.ToJsonString();

    public IAiCompletionProvider? Select(EffectiveAiRuntime runtime, string boundProvider) => this;

    public async Task<AiCompletionResponse> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken)
    {
        lock (_asked)
        {
            _asked.Add(request);
        }

        return new AiCompletionResponse(await Reply(request), 10, 5, 1);
    }
}

/// <summary>A tool server with one tool. Remembers what it was asked to do.</summary>
public sealed class ScriptedTools : IMcpTransport
{
    public const string Stock = "stock";

    private readonly List<string> _done = [];

    /// <summary>The items asked for, in order: one entry per call that reached the server.</summary>
    public IReadOnlyList<string> Done => _done;

    /// <summary>The server acts and then fails to answer.</summary>
    public bool LosesTheAnswer { get; set; }

    /// <summary>Runs after the server acted and before the bot hears of it.</summary>
    public Func<Task>? BeforeAnswering { get; set; }

    public void Reset()
    {
        _done.Clear();
        LosesTheAnswer = false;
        BeforeAnswering = null;
    }

    public async Task<McpHttpResult> SendAsync(McpHttpRequest request, CancellationToken cancellationToken)
    {
        var sent = JsonNode.Parse(request.Body)!;
        JsonObject result;
        switch (sent["method"]?.GetValue<string>())
        {
            case "tools/list":
                result = new JsonObject
                {
                    ["tools"] = new JsonArray(new JsonObject
                    {
                        ["name"] = Stock,
                        ["description"] = "Consulta e reserva de estoque",
                        ["inputSchema"] = new JsonObject
                        {
                            ["type"] = "object",
                            ["properties"] = new JsonObject { ["sku"] = new JsonObject { ["type"] = "string" } }
                        }
                    })
                };
                break;
            case "tools/call":
                var item = sent["params"]!["arguments"]!["sku"]!.GetValue<string>();
                _done.Add(item);
                if (BeforeAnswering is not null)
                {
                    await BeforeAnswering();
                }

                if (LosesTheAnswer)
                {
                    return new McpHttpResult(500, "text/plain", "gateway error", null);
                }

                result = new JsonObject
                {
                    ["content"] = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = $"{item}: 42 unidades" })
                };
                break;
            default:
                result = new JsonObject { ["protocolVersion"] = "2025-06-18" };
                break;
        }

        var body = new JsonObject { ["jsonrpc"] = "2.0", ["id"] = 1, ["result"] = result }.ToJsonString();
        return new McpHttpResult(200, "application/json", body, null);
    }
}

/// <summary>The commands the API and the worker send, so a test can act, or break the connection, right before one of them.</summary>
public sealed class WatchedDatabase : DbCommandInterceptor
{
    private Trap? _trap;

    /// <summary>The awaited command has not come yet.</summary>
    public bool Waiting => _trap is not null;

    /// <summary>Runs once, right before the first command that has this text in it.</summary>
    public void Before(string sql, Func<Task> act) => _trap = new Trap(sql, act);

    /// <summary>The connection is gone for an instant, as the driver reports it.</summary>
    public void LosesTheConnectionAt(string sql) =>
        Before(sql, () => throw new NpgsqlException("connection lost", new TimeoutException()));

    public void Reset() => _trap = null;

    public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        await SeeAsync(command);
        return result;
    }

    public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        await SeeAsync(command);
        return result;
    }

    private async Task SeeAsync(DbCommand command)
    {
        if (_trap is { } trap
            && command.CommandText.Contains(trap.Sql, StringComparison.Ordinal)
            && Interlocked.CompareExchange(ref _trap, null, trap) == trap)
        {
            await trap.Act();
        }
    }

    private sealed record Trap(string Sql, Func<Task> Act);
}

/// <summary>OpenRouter on the other side of the wire: answers, charges and remembers what it was sent.</summary>
public sealed class OpenRouterWire : HttpMessageHandler
{
    public List<JsonNode> Sent { get; } = [];

    public decimal CostPerCall { get; set; } = 0.01m;

    public string Answer { get; set; } = "resposta paga";

    /// <summary>Models that are down.</summary>
    public HashSet<string> Down { get; } = [];

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var sent = JsonNode.Parse(await request.Content!.ReadAsStringAsync(cancellationToken))!;
        Sent.Add(sent);
        if (Down.Contains(sent["model"]!.GetValue<string>()))
        {
            return new HttpResponseMessage(HttpStatusCode.BadGateway);
        }

        var answer = new JsonObject
        {
            ["choices"] = new JsonArray(new JsonObject { ["message"] = new JsonObject { ["content"] = Answer } }),
            ["usage"] = new JsonObject { ["prompt_tokens"] = 100, ["completion_tokens"] = 20, ["cost"] = CostPerCall }
        };
        return new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(answer.ToJsonString(), Encoding.UTF8, "application/json")
        };
    }
}
