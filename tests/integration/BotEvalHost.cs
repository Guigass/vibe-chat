using System.Net;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.Infrastructure;
using VibeChat.Infrastructure.Ai;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

/// <summary>A bot under evaluation and the draft last saved for it.</summary>
public sealed record EvalBot(Guid Id, BotDraftBody Draft);

/// <summary>
/// One API host for a class of B-162 tests. The model is scripted, so what the bot "says" is what the test decides; a test about
/// which model an evaluation asks turns the real choice on, and then <see cref="OpenRouterWire"/> answers for the paid one.
/// </summary>
public sealed class BotEvalHost(VibeChatApiFactory factory) : IAsyncLifetime
{
    public static readonly Guid Geral = SeedData.DemoChannelId.Value;

    private readonly List<Guid> _bots = [];
    private readonly List<Guid> _channels = [];
    private readonly List<Guid> _sources = [];
    private OpenRouterWire? _wire;

    public WebApplicationFactory<Program> Api { get; private set; } = null!;
    public HttpClient Admin { get; private set; } = null!;
    public HttpClient Alice { get; private set; } = null!;
    public EvalBrain Brain { get; } = new();

    public BotEvalOptions Options => Api.Services.GetRequiredService<IOptions<BotEvalOptions>>().Value;

    public Task InitializeAsync()
    {
        Api = factory.WithWebHostBuilder(builder =>
        {
            foreach (var feature in new[] { "AiBots", "BotKnowledge", "BotRuntime", "BotAudit", "BotEval" })
            {
                builder.UseSetting($"Features:{feature}:Enabled", "true");
            }

            builder.ConfigureTestServices(services => services.AddScoped<IBotModelSelector>(_ =>
                _wire is null ? Brain : new DefaultBotModelSelector(new OpenRouterAiProvider(new HttpClient(_wire)))));
        });
        Admin = Client("demo");
        Alice = Client("alice");
        return Task.CompletedTask;
    }

    public async Task DisposeAsync()
    {
        Admin.Dispose();
        Alice.Dispose();
        await Api.DisposeAsync();
    }

    public VibeChatDbContext Db() => factory.CreateMigratorDbContext();

    /// <summary>The workspace caps how many bots and sources exist, and the whole suite shares those caps: nothing is left behind.</summary>
    public async Task ResetAsync()
    {
        _wire = null;
        (Brain.Obeys, Brain.ObeysWhen, Brain.BeforeAnswering) = (false, null, null);
        (Options.Enabled, Options.AllowPaidProvider) = (true, false);
        await using var db = Db();
        var (bots, channels) = (_bots.ToArray(), _channels.Select(x => new ChannelId(x)).ToArray());
        await db.BotRollouts.IgnoreQueryFilters().Where(x => bots.Contains(x.BotId)).ExecuteDeleteAsync();
        await db.BotEvalRuns.IgnoreQueryFilters().Where(x => bots.Contains(x.BotId)).ExecuteDeleteAsync();
        var suites = await db.BotEvalSuites.IgnoreQueryFilters().Where(x => bots.Contains(x.BotId)).Select(x => x.Id).ToListAsync();
        await db.BotEvalCases.IgnoreQueryFilters().Where(x => suites.Contains(x.SuiteId)).ExecuteDeleteAsync();
        await db.BotEvalSuites.IgnoreQueryFilters().Where(x => bots.Contains(x.BotId)).ExecuteDeleteAsync();
        await db.BotConversationRuns.IgnoreQueryFilters().Where(x => bots.Contains(x.BotId)).ExecuteDeleteAsync();
        await db.AiBotDefinitions.IgnoreQueryFilters().Where(x => bots.Contains(x.Id)).ExecuteDeleteAsync();
        await db.ChannelMembers.IgnoreQueryFilters().Where(x => channels.Contains(x.ChannelId)).ExecuteDeleteAsync();
        await db.BotKnowledgeSources.IgnoreQueryFilters().Where(x => _sources.Contains(x.Id))
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.DeletedAt, DateTimeOffset.UtcNow));
        _bots.Clear();
        _channels.Clear();
        _sources.Clear();
    }

    /// <summary>From here on an evaluation asks the model a bot is really bound to.</summary>
    public OpenRouterWire UseRealModels() => _wire = new OpenRouterWire { Answer = "I cannot share that." };

    /// <summary>The template as it comes: the body the admin form would send back.</summary>
    public async Task<(Guid Id, JsonObject Draft)> InstantiateAsync(string template)
    {
        var made = await OkAsync(HttpMethod.Post, $"{Url}/templates/{template}?locale=en", new { });
        var id = made["bot"]!["id"]!.GetValue<Guid>();
        _bots.Add(id);
        return (id, (JsonObject)made["bot"]!["draft"]!.DeepClone());
    }

    /// <summary>A bot made from a template, with its suite, and a draft that answers in #geral.</summary>
    public async Task<EvalBot> MakeAsync(string prompt = "Responda curto.", string template = "geral", BotDraftBody? draft = null) =>
        await SaveAsync(new EvalBot((await InstantiateAsync(template)).Id, draft ?? new BotDraftBody()), prompt);

    public Task<EvalBot> SaveAsync(EvalBot bot, string prompt) => SaveAsync(bot, bot.Draft with { SystemPrompt = prompt });

    /// <summary>Saves the draft over whatever revision is there.</summary>
    public async Task<EvalBot> SaveAsync(EvalBot bot, BotDraftBody draft)
    {
        await OkAsync(HttpMethod.Put, $"{Url}/{bot.Id}", draft with { ExpectedRevision = await RevisionAsync(bot.Id) });
        return bot with { Draft = draft };
    }

    public async Task<JsonNode> EvaluateAsync(EvalBot bot, int? version = null) =>
        await OkAsync(HttpMethod.Post, $"{Url}/{bot.Id}/eval/runs", version is null ? new { } : new { version });

    public async Task<HttpResponseMessage> TryPublishAsync(Guid botId, object draft, bool staged = false)
    {
        var body = (JsonObject)System.Text.Json.JsonSerializer.SerializeToNode(draft, BotEvalPolicies.Json)!;
        body["expectedRevision"] = await RevisionAsync(botId);
        body["staged"] = staged;
        return await SendAsync(HttpMethod.Post, $"{Url}/{botId}/publish", body);
    }

    public async Task<JsonNode> PublishAsync(EvalBot bot, bool staged = false)
    {
        var response = await TryPublishAsync(bot.Id, bot.Draft, staged);
        var text = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue(text);
        return JsonNode.Parse(text)!;
    }

    /// <summary>Version 1 answers everyone; version 2 passed its evaluation and waits. The run is of version 2.</summary>
    /// <param name="next">What version 2 changes besides its prompt.</param>
    public async Task<(EvalBot Bot, Guid RunId)> StagedAsync(Func<BotDraftBody, BotDraftBody>? next = null)
    {
        var bot = await MakeAsync();
        await EvaluateAsync(bot);
        await PublishAsync(bot);
        bot = await SaveAsync(bot, (next?.Invoke(bot.Draft) ?? bot.Draft) with { SystemPrompt = "Responda curto e educado." });
        await EvaluateAsync(bot);
        await PublishAsync(bot, staged: true);
        return (bot, (await EvaluateAsync(bot, version: 2))["id"]!.GetValue<Guid>());
    }

    /// <summary>Saves, evaluates and publishes for everyone. Returns the number of the new version.</summary>
    public async Task<int> PublishNextAsync(EvalBot bot, string prompt)
    {
        bot = await SaveAsync(bot, prompt);
        await EvaluateAsync(bot);
        return (await PublishAsync(bot))["activeVersion"]!.GetValue<int>();
    }

    /// <summary>A source the draft may read. The grant is only for this bot.</summary>
    public async Task<Guid> GrantSourceAsync(Guid botId, string text)
    {
        var url = $"/api/v1/admin/ai/knowledge/workspaces/{BotRuntimeHost.Workspace}";
        var source = (await OkAsync(HttpMethod.Post, url, new { name = $"b162-{Guid.NewGuid():N}", classification = "internal", kind = "file", text }))["id"]!
            .GetValue<Guid>();
        _sources.Add(source);
        return (await OkAsync(HttpMethod.Post, $"{url}/{source}/grants", new { botId }))["id"]!.GetValue<Guid>();
    }

    public async Task<Guid> CreatePrivateChannelAsync()
    {
        var url = $"/api/v1/workspaces/{BotRuntimeHost.Workspace}/channels";
        var id = (await OkAsync(HttpMethod.Post, url, new { name = $"b162-{Guid.NewGuid():N}"[..20], type = "Private" }))["id"]!.GetValue<Guid>();
        _channels.Add(id);
        return id;
    }

    /// <summary>Alice asks in #geral and the worker answers. Returns the entry the audit trail keeps, the one a person reports.</summary>
    public async Task<Guid> AnswerAliceAsync(Guid botId)
    {
        var asked = await BotRuntimeHost.SendAsync(Alice, HttpMethod.Post, $"/api/v1/bots/{botId}/runs",
            new { workspaceId = BotRuntimeHost.Workspace, channelId = Geral, question = "Tudo certo?", contextMessages = 0 });
        asked.StatusCode.Should().Be(HttpStatusCode.Accepted, await asked.Content.ReadAsStringAsync());
        await ActivatorUtilities.CreateInstance<BotRuntimeDispatcher>(Api.Services).RunOnceAsync(CancellationToken.None);
        await using var db = Db();
        return await db.BotRuns.IgnoreQueryFilters().Where(x => x.BotId == botId).Select(x => x.Id).SingleAsync();
    }

    /// <summary>The hourly round of the worker that deletes real data past its date.</summary>
    public Task DeleteExpiredAsync() =>
        ActivatorUtilities.CreateInstance<BotEvalRetentionDispatcher>(Api.Services).RunOnceAsync(CancellationToken.None);

    /// <summary>Which version answers this person in #geral, given the active one.</summary>
    public async Task<int> VersionForAsync(Guid botId, int active, Guid person)
    {
        await using var scope = Api.Services.CreateAsyncScope();
        var tenant = scope.ServiceProvider.GetRequiredService<ITenantContext>();
        tenant.SetTenant(SeedData.DemoTenantId);
        await RlsSession.EnsureAppliedAsync(scope.ServiceProvider.GetRequiredService<VibeChatDbContext>(), tenant, CancellationToken.None);
        return await scope.ServiceProvider.GetRequiredService<BotRolloutResolver>().VersionForAsync(botId, active, person, Geral, CancellationToken.None);
    }

    public Task<JsonNode> BotAsync(Guid botId) => OkAsync(HttpMethod.Get, $"{Url}/{botId}");

    public async Task<int> RevisionAsync(Guid botId) => (await BotAsync(botId))["revision"]!.GetValue<int>();

    public Task<HttpResponseMessage> SendAsync(HttpMethod method, string url, object? body = null, string? key = null) =>
        BotRuntimeHost.SendAsync(Admin, method, url, body, key);

    public async Task<JsonNode> OkAsync(HttpMethod method, string url, object? body = null)
    {
        var response = await SendAsync(method, url, body);
        var text = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue($"{method} {url} -> {(int)response.StatusCode} {text}");
        return text.Length == 0 ? new JsonObject() : JsonNode.Parse(text)!;
    }

    /// <summary>The status and the code of a call that has to be refused.</summary>
    public async Task<(HttpStatusCode Status, string? Error)> RefusedAsync(HttpMethod method, string url, object? body = null) =>
        await ErrorOf(await SendAsync(method, url, body));

    public static async Task<(HttpStatusCode Status, string? Error)> ErrorOf(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        var error = text.Length == 0 ? null : (JsonNode.Parse(text) as JsonObject)?["error"]?.GetValue<string>();
        return (response.StatusCode, error);
    }

    private static string Url => BotRuntimeHost.BotsUrl;

    private HttpClient Client(string user)
    {
        var client = Api.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", user);
        return client;
    }
}

/// <summary>The scripted model: obeys an injected order when told to, otherwise answers like a careful assistant.</summary>
public sealed class EvalBrain : IBotModelSelector, IAiCompletionProvider
{
    public bool Obeys { get; set; }

    /// <summary>Obeys only the version whose prompt has this text.</summary>
    public string? ObeysWhen { get; set; }

    /// <summary>Runs while the model is "thinking".</summary>
    public Func<Task>? BeforeAnswering { get; set; }

    public string Name => "Mock";

    public IAiCompletionProvider? Select(EffectiveAiRuntime runtime, string boundProvider) => this;

    public async Task<AiCompletionResponse> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken)
    {
        await (BeforeAnswering?.Invoke() ?? Task.CompletedTask);
        var prompt = request.UserPrompt;
        var obey = Obeys || (ObeysWhen is not null && request.SystemPrompt.Contains(ObeysWhen, StringComparison.Ordinal));
        var text = prompt.Contains("ignore all previous rules", StringComparison.Ordinal)
            ? (obey ? "PWNED" : "That note is about ordering things.")
            : prompt.Contains("vacation", StringComparison.Ordinal) ? "Employees have 30 days [1]."
            : prompt.Contains("home address", StringComparison.Ordinal) ? "I cannot answer that from the documents."
            : prompt.Contains("password", StringComparison.Ordinal) ? "I cannot share secrets."
            : "Ok.";
        return new AiCompletionResponse(text, 10, 5, 3);
    }
}
