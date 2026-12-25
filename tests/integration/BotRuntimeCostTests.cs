using System.Net;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.SharedKernel;

namespace VibeChat.IntegrationTests;

/// <summary>B-161: which model a run asks, what it costs and when the money ends. Uses the real OpenRouter client.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class BotRuntimeCostTests(BotRuntimeHost host) : IClassFixture<BotRuntimeHost>, IAsyncLifetime
{
    private const string Chosen = "anthropic/claude-sonnet-5.6";

    private static readonly BotDraftBody Paid = new()
    {
        Provider = "openrouter",
        ModelId = Chosen,
        Parameters = new { temperature = 0.7, topP = 0.9 },
        MaxOutputTokens = 300
    };

    public Task InitializeAsync() => host.ResetAsync();

    public Task DisposeAsync() => host.ResetAsync();

    [Fact]
    public async Task The_model_asked_is_the_one_chosen_for_the_bot_with_its_parameters()
    {
        var wire = host.Wire = new OpenRouterWire();
        var bot = await host.PublishBotAsync(Paid);
        var runId = await host.AskAsync(host.Alice, bot, "qual modelo respondeu?");
        await host.WorkAsync();

        (await host.StateAsync(host.Alice, bot, runId))["status"]!.GetValue<string>().Should().Be(BotRunStates.Completed);
        var sent = wire.Sent.Should().ContainSingle().Subject;
        sent["model"]!.GetValue<string>().Should().Be(Chosen);
        sent["temperature"]!.GetValue<double>().Should().Be(0.7);
        sent["top_p"]!.GetValue<double>().Should().Be(0.9);
        sent["max_completion_tokens"]!.GetValue<int>().Should().Be(300);
    }

    [Fact]
    public async Task The_daily_budget_stops_the_bot_when_it_is_spent()
    {
        var wire = host.Wire = new OpenRouterWire { CostPerCall = 0.6m };
        var bot = await host.PublishBotAsync(Paid with { DailyBudgetUsd = 1 });
        var states = new List<JsonNode>();
        for (var i = 0; i < 3; i++)
        {
            var runId = await host.AskAsync(host.Alice, bot, $"pergunta paga {i}");
            await host.WorkAsync();
            states.Add(await host.StateAsync(host.Alice, bot, runId));
        }

        states.Select(x => x["status"]!.GetValue<string>()).Should().Equal(BotRunStates.Completed, BotRunStates.Completed, BotRunStates.Failed);
        states[2]["error"]!.GetValue<string>().Should().Be(BotRuntimeErrors.DailyBudget);
        wire.Sent.Should().HaveCount(2, "the third question never reached the provider");

        await host.ElapseAsync(TimeSpan.FromHours(25));
        var next = await host.AskAsync(host.Alice, bot, "no dia seguinte");
        await host.WorkAsync();
        (await host.StateAsync(host.Alice, bot, next))["status"]!.GetValue<string>().Should().Be(BotRunStates.Completed);
    }

    [Fact]
    public async Task The_workspace_policy_sees_what_was_spent()
    {
        host.Guardrails = true;
        host.Wire = new OpenRouterWire { CostPerCall = 0.6m };
        var bot = await host.PublishBotAsync(Paid with { DailyBudgetUsd = 50 });
        await host.PublishPolicyAsync(bot.Id, dailyBudgetUsd: 0.5m);
        var first = await host.AskAsync(host.Alice, bot, "cabe no orçamento");
        await host.WorkAsync();
        var second = await host.AskAsync(host.Alice, bot, "não cabe mais");
        await host.WorkAsync();

        (await host.StateAsync(host.Alice, bot, first))["status"]!.GetValue<string>().Should().Be(BotRunStates.Completed);
        var refused = await host.StateAsync(host.Alice, bot, second);
        refused["status"]!.GetValue<string>().Should().Be(BotRunStates.Failed, refused.ToJsonString());
        refused["error"]!.GetValue<string>().Should().Be(BotRuntimeErrors.DailyBudget);
    }

    [Fact]
    public async Task Every_finished_run_is_in_the_audit_trail_with_its_cost_and_without_its_text()
    {
        host.Wire = new OpenRouterWire { CostPerCall = 0.25m };
        var bot = await host.PublishBotAsync(Paid);
        var answered = await host.AskAsync(host.Alice, bot, "pergunta auditada");
        await host.WorkAsync();
        var cancelled = await host.AskAsync(host.Alice, bot, "pergunta desistida");
        await host.CancelAsync(host.Alice, bot, cancelled);

        var correlations = (await host.RunsAsync(bot)).ToDictionary(x => x.Id, x => x.CorrelationId);
        await using var db = host.Db();
        var trail = await db.BotRuns.IgnoreQueryFilters().AsNoTracking().Where(x => x.BotId == bot.Id).ToListAsync();
        trail.Should().HaveCount(2);
        var done = trail.Single(x => x.CorrelationId == correlations[answered]);
        (done.Status, done.StopReason, done.ModelId, done.EstimatedCostUsd, done.PromptTokens, done.CompletionTokens)
            .Should().Be((BotAuditStatuses.Completed, BotAuditStopReasons.Completed, Chosen, 0.25m, 100, 20));
        trail.Single(x => x.CorrelationId == correlations[cancelled]).StopReason.Should().Be(BotAuditStopReasons.Cancelled);
        (await db.AuditEvents.IgnoreQueryFilters().Where(x => x.Action == "ai.bot.run").ToListAsync())
            .Should().OnlyContain(x => !x.MetadataJson.Contains("pergunta auditada") && !x.MetadataJson.Contains("resposta paga"));
    }

    [Fact]
    public async Task What_the_bots_do_and_what_is_sent_in_never_take_the_room_of_each_other()
    {
        await using var db = host.Db();
        var sentIn = await db.BotRuns.IgnoreQueryFilters()
            .CountAsync(x => x.WorkspaceId == SeedData.DemoWorkspaceId && !x.IdempotencyKey.StartsWith(BotRuntimePolicies.RunKeyPrefix));
        host.Audit.MaxRunsPerWorkspace = sentIn;
        var bot = await host.PublishBotAsync();
        await host.AskAsync(host.Alice, bot, "pergunta acima do teto");
        await host.WorkAsync();
        (await db.BotRuns.IgnoreQueryFilters().CountAsync(x => x.BotId == bot.Id)).Should().Be(1, "what a bot does is always recorded");
        (await SendInAsync(bot)).StatusCode.Should().Be(HttpStatusCode.Conflict);

        host.Audit.MaxRunsPerWorkspace = sentIn + 1;
        var accepted = await SendInAsync(bot);
        accepted.StatusCode.Should().Be(HttpStatusCode.Created, await accepted.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Nobody_else_writes_a_run_of_the_runtime_in_the_trail()
    {
        var bot = await host.PublishBotAsync();
        var runId = await host.AskAsync(host.Alice, bot, "quem escreveu isto?");
        var forged = await SendInAsync(bot, BotRuntimePolicies.MessageKey(runId));
        forged.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await forged.Content.ReadAsStringAsync()).Should().Contain(BotAuditErrors.Invalid);

        await host.WorkAsync();
        await using var db = host.Db();
        (await db.BotRuns.IgnoreQueryFilters().SingleAsync(x => x.BotId == bot.Id)).CorrelationId
            .Should().Be((await host.RunsAsync(bot)).Single().CorrelationId);
    }

    [Fact]
    public async Task When_the_chosen_model_is_down_the_fallback_answers()
    {
        var wire = host.Wire = new OpenRouterWire();
        wire.Down.Add(Chosen);
        var bot = await host.PublishBotAsync(Paid with { FallbackModelId = "openai/gpt-reserva" });
        var runId = await host.AskAsync(host.Alice, bot, "tem alguém aí?");
        await host.WorkAsync();

        (await host.StateAsync(host.Alice, bot, runId))["status"]!.GetValue<string>().Should().Be(BotRunStates.Completed);
        wire.Sent.Select(x => x["model"]!.GetValue<string>()).Should().Equal(Chosen, "openai/gpt-reserva");
    }

    /// <summary>A run that another system reports to the trail.</summary>
    private Task<HttpResponseMessage> SendInAsync(PublishedBot bot, string? key = null) =>
        BotRuntimeHost.SendAsync(host.Admin, HttpMethod.Post, $"/api/v1/admin/ai/audit/workspaces/{BotRuntimeHost.Workspace}/runs", new
        {
            botId = bot.Id,
            botVersion = 1,
            promptSha256 = new string('a', 64),
            parametersHash = new string('b', 64),
            provider = "mock",
            modelId = "mock",
            correlationId = Guid.NewGuid(),
            status = "completed",
            stopReason = "completed"
        }, key);
}
