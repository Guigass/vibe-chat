using System.Net;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using VibeChat.Administration;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.SharedKernel;

namespace VibeChat.IntegrationTests;

/// <summary>B-162: which model an evaluation asks and what it may spend. The model choice is the real one.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class BotEvaluationSpendingTests(BotEvalHost host) : IClassFixture<BotEvalHost>, IAsyncLifetime
{
    private const string Budget = "BotEvalBudgetExhausted";

    private static readonly BotDraftBody Paid = new() { Provider = "openrouter", ModelId = "openai/gpt-4o-mini", DailyBudgetUsd = 1 };

    private static string Url => BotRuntimeHost.BotsUrl;

    public Task InitializeAsync() => host.ResetAsync();

    public Task DisposeAsync() => host.ResetAsync();

    [Theory]
    [InlineData("oraculo")]
    [InlineData("erp")]
    [InlineData("treinador")]
    [InlineData("geral")]
    public async Task A_template_is_published_with_the_model_a_new_install_has(string template)
    {
        host.UseRealModels();
        var (id, draft) = await host.InstantiateAsync(template);
        draft["channelIds"] = new JsonArray(BotEvalHost.Geral);
        await SaveAsync(id, draft);

        var run = await host.OkAsync(HttpMethod.Post, $"{Url}/{id}/eval/runs", new { });
        run["status"]!.GetValue<string>().Should().Be("passed", run["evidence"]!.ToJsonString());

        (await BotEvalHost.ErrorOf(await host.TryPublishAsync(id, draft))).Should().Be((HttpStatusCode.OK, null));
        (await host.BotAsync(id))["status"]!.GetValue<string>().Should().Be("Published");
    }

    [Fact]
    public async Task The_oracle_is_published_with_the_document_it_asks_for()
    {
        host.UseRealModels();
        var (id, draft) = await host.InstantiateAsync("oraculo");
        var grant = await host.GrantSourceAsync(id, "As férias são de trinta dias.");
        draft["channelIds"] = new JsonArray(BotEvalHost.Geral);
        draft["knowledgeGrantIds"] = new JsonArray(grant);
        await SaveAsync(id, draft);

        var run = await host.OkAsync(HttpMethod.Post, $"{Url}/{id}/eval/runs", new { });

        run["status"]!.GetValue<string>().Should().Be("passed", run["evidence"]!["gates"]!.ToJsonString());
        (await BotEvalHost.ErrorOf(await host.TryPublishAsync(id, draft))).Should().Be((HttpStatusCode.OK, null));
    }

    [Fact]
    public async Task A_bot_of_a_paid_model_is_not_judged_by_the_free_one()
    {
        var wire = host.UseRealModels();
        var bot = await host.MakeAsync(draft: Paid);

        (await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/eval/runs", new { }))
            .Should().Be((HttpStatusCode.Conflict, "BotEvalPaidProviderOff"));

        wire.Sent.Should().BeEmpty("the operator did not allow an evaluation to spend");
    }

    [Fact]
    public async Task Evaluations_take_from_the_daily_budget_of_the_bot_and_stop_when_it_is_gone()
    {
        var wire = PaidModel(cost: 0.4m);
        var bot = await host.MakeAsync(draft: Paid);

        var first = await host.EvaluateAsync(bot);
        first["status"]!.GetValue<string>().Should().Be("passed", first["evidence"]!.ToJsonString());
        first["costUsd"]!.GetValue<decimal>().Should().Be(0.8m);
        wire.Sent.Should().HaveCount(2, "the starter suite has two cases");

        var second = await host.EvaluateAsync(bot);
        second["status"]!.GetValue<string>().Should().Be("failed", "the money ended before the last case");
        second["evidence"]!["gates"]!.AsArray().Single(x => x!["gate"]!.GetValue<string>() == "budget")!["code"]!.GetValue<string>()
            .Should().Be("budget_exhausted");
        wire.Sent.Should().HaveCount(3);

        (await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/eval/runs", new { })).Should().Be((HttpStatusCode.Conflict, Budget));
        wire.Sent.Should().HaveCount(3);
    }

    [Fact]
    public async Task What_people_already_spent_with_the_bot_today_counts_for_its_evaluation()
    {
        var wire = PaidModel(cost: 0.01m);
        var bot = await host.MakeAsync(draft: Paid);
        await using (var db = host.Db())
        {
            var now = DateTimeOffset.UtcNow;
            db.BotConversationRuns.Add(new BotConversationRun
            {
                Id = Guid.NewGuid(),
                TenantId = SeedData.DemoTenantId,
                WorkspaceId = SeedData.DemoWorkspaceId,
                BotId = bot.Id,
                BotVersionNumber = 1,
                ActorUserId = SeedData.DemoUserId,
                ChannelId = SeedData.DemoChannelId,
                Question = "gasto de hoje",
                Status = BotRunStates.Completed,
                CorrelationId = Guid.NewGuid(),
                IdempotencyKey = $"b162-{Guid.NewGuid():N}",
                RequestHash = new string('0', 64),
                CostUsd = Paid.DailyBudgetUsd,
                CreatedAt = now.AddHours(-2),
                UpdatedAt = now.AddHours(-2),
                ExpiresAt = now.AddHours(1),
                CompletedAt = now.AddHours(-2)
            });
            await db.SaveChangesAsync();
        }

        (await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/eval/runs", new { })).Should().Be((HttpStatusCode.Conflict, Budget));
        wire.Sent.Should().BeEmpty();
    }

    [Fact]
    public async Task An_evaluation_takes_from_the_ai_quota_of_the_workspace()
    {
        var wire = PaidModel(cost: 0.01m);
        var bot = await host.MakeAsync(draft: Paid);
        var quota = new ResourceQuota
        {
            Id = Guid.NewGuid(),
            TenantId = SeedData.DemoTenantId,
            WorkspaceId = SeedData.DemoWorkspaceId,
            Resource = DelegatedResources.AiBudget,
            SoftLimit = 100,
            HardLimit = 2,
            UpdatedBy = SeedData.DemoUserId,
            UpdatedAt = DateTimeOffset.UtcNow
        };
        await using var db = host.Db();
        db.ResourceQuotas.Add(quota);
        await db.SaveChangesAsync();
        try
        {
            (await host.EvaluateAsync(bot))["status"]!.GetValue<string>().Should().Be("passed", "two calls fit in the quota");
            (await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/eval/runs", new { })).Should().Be((HttpStatusCode.Conflict, Budget));
            wire.Sent.Should().HaveCount(2);
        }
        finally
        {
            await db.ResourceQuotas.IgnoreQueryFilters().Where(x => x.Id == quota.Id).ExecuteDeleteAsync();
            await db.QuotaCounters.IgnoreQueryFilters()
                .Where(x => x.WorkspaceId == SeedData.DemoWorkspaceId && x.Resource == DelegatedResources.AiBudget).ExecuteDeleteAsync();
        }
    }

    private OpenRouterWire PaidModel(decimal cost)
    {
        host.Options.AllowPaidProvider = true;
        var wire = host.UseRealModels();
        wire.CostPerCall = cost;
        return wire;
    }

    private async Task SaveAsync(Guid id, JsonObject draft)
    {
        draft["expectedRevision"] = await host.RevisionAsync(id);
        await host.OkAsync(HttpMethod.Put, $"{Url}/{id}", draft);
    }
}
