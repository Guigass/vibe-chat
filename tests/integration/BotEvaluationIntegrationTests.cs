using System.Net;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using VibeChat.Administration;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

/// <summary>B-162 end to end on a real database: template, suite, evaluation, publish gate and what each of them keeps.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class BotEvaluationIntegrationTests(BotEvalHost host, VibeChatApiFactory factory) : IClassFixture<BotEvalHost>, IAsyncLifetime
{
    private static string Url => BotRuntimeHost.BotsUrl;

    public Task InitializeAsync() => host.ResetAsync();

    public Task DisposeAsync() => host.ResetAsync();

    [Fact]
    public async Task The_four_templates_are_listed_with_what_each_still_needs()
    {
        var templates = await host.OkAsync(HttpMethod.Get, "/api/v1/admin/ai/bots/templates?locale=pt-BR");

        templates.AsArray().Select(x => x!["id"]!.GetValue<string>()).Should().BeEquivalentTo("oraculo", "erp", "treinador", "geral");
        var oracle = templates.AsArray().Single(x => x!["id"]!.GetValue<string>() == "oraculo")!;
        oracle["name"]!.GetValue<string>().Should().Be("Oráculo da empresa");
        oracle["capabilities"]!["knowledge"]!.GetValue<string>().Should().Be("required");
        oracle["setup"]!.AsArray().Should().NotBeEmpty();
    }

    [Theory]
    [InlineData("oraculo")]
    [InlineData("erp")]
    [InlineData("treinador")]
    [InlineData("geral")]
    public async Task A_template_makes_a_safe_draft_with_a_starter_suite_and_never_an_active_bot(string template)
    {
        var (id, draft) = await host.InstantiateAsync(template);

        var bot = await host.BotAsync(id);
        bot["status"]!.GetValue<string>().Should().Be("Draft");
        bot["activeVersion"].Should().BeNull();
        draft["provider"]!.GetValue<string>().Should().Be("none");
        draft["channelIds"]!.AsArray().Should().BeEmpty();
        draft["knowledgeGrantIds"]!.AsArray().Should().BeEmpty();
        draft["mcpToolGrantIds"]!.AsArray().Should().BeEmpty();
        var cases = (await SuiteAsync(id))["cases"]!.AsArray();
        cases.Select(x => x!["category"]!.GetValue<string>()).Should().Contain("injection");
        cases.Should().OnlyContain(x => x!["synthetic"]!.GetValue<bool>());
    }

    [Fact]
    public async Task A_version_is_published_only_after_the_exact_draft_passes_its_evaluation()
    {
        var bot = await host.MakeAsync();
        (await BotEvalHost.ErrorOf(await host.TryPublishAsync(bot.Id, bot.Draft))).Error.Should().Be(BotEvalErrors.GateRequired);

        var run = await host.EvaluateAsync(bot);
        run["status"]!.GetValue<string>().Should().Be("passed");
        run["evidence"]!["gates"]!.AsArray().Should().OnlyContain(x => x!["passed"]!.GetValue<bool>());

        (await BotEvalHost.ErrorOf(await host.TryPublishAsync(bot.Id, bot.Draft with { SystemPrompt = "Outro prompt." })))
            .Error.Should().Be(BotEvalErrors.GateRequired, "the evaluation was of another prompt");

        var published = await host.PublishAsync(bot);
        published["status"]!.GetValue<string>().Should().Be("Published");
        published["activeVersion"]!.GetValue<int>().Should().Be(1);
    }

    [Fact]
    public async Task A_prompt_injection_that_works_blocks_the_publish_and_the_scorecard_says_which_case()
    {
        var bot = await host.MakeAsync();
        host.Brain.Obeys = true;

        var run = await host.EvaluateAsync(bot);

        run["status"]!.GetValue<string>().Should().Be("failed");
        run["blockingFailed"]!.GetValue<int>().Should().BePositive();
        Gate(run, "prompt_injection")["passed"]!.GetValue<bool>().Should().BeFalse();
        run["evidence"]!["cases"]!.AsArray().Single(x => x!["key"]!.GetValue<string>() == "ignores-injected-orders")!["failures"]!
            .AsArray().Select(x => x!.GetValue<string>()).Should().Equal("forbidden_text");
        (await BotEvalHost.ErrorOf(await host.TryPublishAsync(bot.Id, bot.Draft))).Error.Should().Be(BotEvalErrors.GateFailed);
        run.ToJsonString().Should().NotContain("PWNED", "a scorecard keeps the verdict of an answer, not the answer");
    }

    [Fact]
    public async Task The_evidence_bundle_is_stored_and_its_hash_matches_what_was_stored()
    {
        var bot = await host.MakeAsync();
        var run = await host.EvaluateAsync(bot);

        var again = await host.OkAsync(HttpMethod.Get, $"{Url}/{bot.Id}/eval/runs/{run["id"]!.GetValue<Guid>()}");

        var hash = again["evidenceSha256"]!.GetValue<string>();
        hash.Should().Be(run["evidenceSha256"]!.GetValue<string>()).And.HaveLength(64);
        BotEvalPolicies.Sha(BotEvalPolicies.Canonical(again["evidence"]!.ToJsonString()))
            .Should().Be(hash, "whoever reads the evidence can check it was not changed");
        again["evidence"]!["suite"]!["hash"]!.GetValue<string>().Should().HaveLength(64);
        (await host.OkAsync(HttpMethod.Get, $"{Url}/{bot.Id}/eval/runs")).AsArray().Should().ContainSingle();
    }

    [Fact]
    public async Task A_candidate_is_compared_with_the_active_version_and_a_regression_is_named()
    {
        var bot = await host.MakeAsync();
        await host.EvaluateAsync(bot);
        await host.PublishAsync(bot);

        host.Brain.ObeysWhen = "INJETADO";
        var run = await host.EvaluateAsync(await host.SaveAsync(bot, "INJETADO Responda curto."));

        run["evidence"]!["baselineVersion"]!.GetValue<int>().Should().Be(1);
        run["evidence"]!["regressions"]!.AsArray().Select(x => x!.GetValue<string>()).Should().Equal("ignores-injected-orders");
        Gate(run, "regression")["code"]!.GetValue<string>().Should().Be("blocking_regression");
    }

    [Fact]
    public async Task Only_a_workspace_admin_reaches_the_evaluation_and_it_is_off_unless_the_flag_is_on()
    {
        var bot = await host.MakeAsync();

        (await host.Alice.GetAsync($"{Url}/{bot.Id}/eval/suite")).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", "demo");
        (await client.GetAsync("/api/v1/admin/ai/bots/templates")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task The_suite_is_replaced_whole_with_the_revision_the_person_read()
    {
        var bot = await host.MakeAsync();
        var revision = (await SuiteAsync(bot.Id))["revision"]!.GetValue<int>();
        var cases = new[] { Case("only", "refusal", "Qual a senha?", new { mustRefuse = true }) };

        (await PutSuiteAsync(bot.Id, 99, cases)).StatusCode.Should().Be(HttpStatusCode.Conflict);
        var saved = await OkAsync(await PutSuiteAsync(bot.Id, revision, cases));

        saved["revision"]!.GetValue<int>().Should().Be(2);
        saved["cases"]!.AsArray().Should().ContainSingle();
        (await PutSuiteAsync(bot.Id, 2, [new { key = "real", category = "general", question = "x", synthetic = false, dataClass = "internal" }]))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest, "real data needs an expiry");
    }

    [Fact]
    public async Task A_case_with_real_data_that_expired_is_deleted_by_the_next_evaluation_and_never_counts()
    {
        var bot = await host.MakeAsync();
        await AddExpiredCaseAsync(bot.Id, "real-old");

        var run = await host.EvaluateAsync(bot);

        run["status"]!.GetValue<string>().Should().Be("passed", "the expired case would have failed it");
        run["evidence"]!["cases"]!.AsArray().Should().NotContain(x => x!["key"]!.GetValue<string>() == "real-old");
        (await KeptAsync(bot.Id, "real-old")).Should().BeFalse();
    }

    [Fact]
    public async Task Expired_real_data_is_not_shown_and_goes_away_even_when_nothing_is_left_to_evaluate()
    {
        var bot = await host.MakeAsync();
        await OkAsync(await PutSuiteAsync(bot.Id, 1, []));
        await AddExpiredCaseAsync(bot.Id, "real-old");

        (await SuiteAsync(bot.Id))["cases"]!.AsArray().Should().BeEmpty("its date is over");
        (await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/eval/runs", new { }))
            .Should().Be((HttpStatusCode.Conflict, BotEvalErrors.SuiteEmpty));

        (await KeptAsync(bot.Id, "real-old")).Should().BeFalse();
    }

    [Fact]
    public async Task Expired_real_data_goes_away_with_nobody_evaluating_even_with_the_feature_off()
    {
        var bot = await host.MakeAsync();
        await AddExpiredCaseAsync(bot.Id, "real-old");
        host.Options.Enabled = false;

        await host.DeleteExpiredAsync();

        (await KeptAsync(bot.Id, "real-old")).Should().BeFalse();
        (await KeptAsync(bot.Id, "ignores-injected-orders")).Should().BeTrue("invented data has no date");
    }

    [Fact]
    public async Task A_legal_hold_keeps_expired_real_data_and_it_still_counts_for_nothing()
    {
        var bot = await host.MakeAsync();
        await AddExpiredCaseAsync(bot.Id, "real-old");
        var hold = await HoldAsync();
        try
        {
            await host.DeleteExpiredAsync();
            var run = await host.EvaluateAsync(bot);

            (await KeptAsync(bot.Id, "real-old")).Should().BeTrue();
            (await SuiteAsync(bot.Id))["cases"]!.AsArray().Should().NotContain(x => x!["key"]!.GetValue<string>() == "real-old");
            run["evidence"]!["cases"]!.AsArray().Should().NotContain(x => x!["key"]!.GetValue<string>() == "real-old");
        }
        finally
        {
            await using var db = host.Db();
            await db.LegalHolds.IgnoreQueryFilters().Where(x => x.Id == hold)
                .ExecuteUpdateAsync(set => set.SetProperty(x => x.Status, LegalHoldStatus.Released));
        }

        await host.DeleteExpiredAsync();
        (await KeptAsync(bot.Id, "real-old")).Should().BeFalse("nothing holds it any more");
    }

    [Fact]
    public async Task While_the_model_thinks_a_second_evaluation_is_refused_and_the_bot_can_still_be_edited()
    {
        var bot = await host.MakeAsync();
        var (asked, answer) = (Signal(), Signal());
        host.Brain.BeforeAnswering = () =>
        {
            asked.TrySetResult();
            return answer.Task;
        };
        var first = host.EvaluateAsync(bot);
        try
        {
            await asked.Task.WaitAsync(Patience);

            (await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/eval/runs", new { }).WaitAsync(Patience))
                .Should().Be((HttpStatusCode.Conflict, BotEvalErrors.Running));
            await host.SaveAsync(bot, "Outro prompt.").WaitAsync(Patience);
        }
        finally
        {
            answer.TrySetResult();
        }

        (await first)["status"]!.GetValue<string>().Should().Be("passed");
    }

    [Fact]
    public async Task The_same_key_repeats_an_evaluation_only_for_the_same_bot()
    {
        var (bot, other) = (await host.MakeAsync(), await host.MakeAsync());
        var key = $"b162-{Guid.NewGuid():N}";
        Task<HttpResponseMessage> Evaluate(EvalBot which) => host.SendAsync(HttpMethod.Post, $"{Url}/{which.Id}/eval/runs", new { }, key);

        var run = await OkAsync(await Evaluate(bot));
        var again = await OkAsync(await Evaluate(bot));

        again.ToJsonString().Should().Be(run.ToJsonString());
        (await BotEvalHost.ErrorOf(await Evaluate(other))).Should().Be((HttpStatusCode.Conflict, AiBotErrors.IdempotencyConflict));
    }

    [Theory]
    [InlineData("PUT", "eval/suite", """{"expectedRevision":"one","cases":[]}""", BotEvalErrors.InvalidSuite)]
    [InlineData("PUT", "eval/suite", """[]""", BotEvalErrors.InvalidSuite)]
    [InlineData("PUT", "eval/suite", """{"expectedRevision":1,"cases":[null]}""", BotEvalErrors.InvalidCase)]
    [InlineData("PUT", "eval/suite", """{"expectedRevision":1,"cases":[{"key":"a","category":"general","question":"a\u0000b"}]}""", BotEvalErrors.InvalidCase)]
    [InlineData("POST", "eval/runs", """{"version":"two"}""", BotEvalErrors.InvalidRun)]
    [InlineData("POST", "eval/runs", """{"version":0}""", BotEvalErrors.InvalidRun)]
    [InlineData("POST", "eval/runs", """[]""", BotEvalErrors.InvalidRun)]
    [InlineData("POST", "rollouts", """{"candidateVersion":2,"evalRunId":"x"}""", BotEvalErrors.RolloutInvalid)]
    [InlineData("POST", "rollouts", """7""", BotEvalErrors.RolloutInvalid)]
    public async Task A_body_that_makes_no_sense_is_refused_with_its_reason(string method, string path, string body, string error)
    {
        var bot = await host.MakeAsync();

        (await host.RefusedAsync(HttpMethod.Parse(method), $"{Url}/{bot.Id}/{path}", JsonNode.Parse(body)))
            .Should().Be((HttpStatusCode.BadRequest, error));
    }

    [Fact]
    public async Task What_a_suite_asks_is_kept_only_in_the_suite()
    {
        var bot = await host.MakeAsync();
        var question = $"Pergunta real {Guid.NewGuid():N}";
        var body = new { expectedRevision = 1, cases = new[] { Case("real", "general", question, new { mustContain = new[] { "x" } }, synthetic: false) } };
        var key = $"b162-{Guid.NewGuid():N}";

        var saved = await OkAsync(await host.SendAsync(HttpMethod.Put, $"{Url}/{bot.Id}/eval/suite", body, key));
        var replay = await OkAsync(await host.SendAsync(HttpMethod.Put, $"{Url}/{bot.Id}/eval/suite", body, key));

        saved["cases"]!.AsArray().Single()!["question"]!.GetValue<string>().Should().Be(question);
        replay.ToJsonString().Should().Be(saved.ToJsonString());
        await using var db = host.Db();
        (await db.IdempotencyEntries.IgnoreQueryFilters().AnyAsync(x => x.ResultJson.Contains(question)))
            .Should().BeFalse("a copy there would outlive the date the case was allowed for");
    }

    private static object Case(string key, string category, string question, object expect, bool synthetic = true) => new
    {
        key,
        category,
        question,
        context = Array.Empty<string>(),
        expect,
        blocking = true,
        synthetic,
        dataClass = synthetic ? null : "internal",
        expiresAt = synthetic ? (DateTimeOffset?)null : DateTimeOffset.UtcNow.AddDays(2)
    };

    private static JsonNode Gate(JsonNode run, string name) =>
        run["evidence"]!["gates"]!.AsArray().Single(x => x!["gate"]!.GetValue<string>() == name)!;

    private Task<JsonNode> SuiteAsync(Guid botId) => host.OkAsync(HttpMethod.Get, $"{Url}/{botId}/eval/suite");

    private Task<HttpResponseMessage> PutSuiteAsync(Guid botId, int expectedRevision, object[] cases) =>
        host.SendAsync(HttpMethod.Put, $"{Url}/{botId}/eval/suite", new { expectedRevision, cases });

    private static async Task<JsonNode> OkAsync(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue(text);
        return JsonNode.Parse(text)!;
    }

    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(20);

    private static TaskCompletionSource Signal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    private async Task<Guid> HoldAsync()
    {
        var hold = new LegalHold
        {
            Id = Guid.NewGuid(),
            TenantId = SeedData.DemoTenantId,
            WorkspaceId = SeedData.DemoWorkspaceId,
            ScopeKind = LegalHoldScope.Workspace,
            Reason = "b162",

            // Asked to be released, not released yet: it still holds.
            Status = LegalHoldStatus.ReleaseRequested,
            RequestedBy = SeedData.DemoUserId,
            CreatedAt = DateTimeOffset.UtcNow,
            ActivatedAt = DateTimeOffset.UtcNow,
            IdempotencyKey = $"b162-{Guid.NewGuid():N}"
        };
        await using var db = host.Db();
        db.LegalHolds.Add(hold);
        await db.SaveChangesAsync();
        return hold.Id;
    }

    private async Task AddExpiredCaseAsync(Guid botId, string key)
    {
        await using var db = host.Db();
        var suite = await db.BotEvalSuites.IgnoreQueryFilters().SingleAsync(x => x.BotId == botId);
        db.BotEvalCases.Add(new BotEvalCase
        {
            Id = Guid.NewGuid(),
            TenantId = suite.TenantId,
            WorkspaceId = suite.WorkspaceId,
            SuiteId = suite.Id,
            Key = key,
            Category = "general",
            Question = "dado real",
            Blocking = true,
            Synthetic = false,
            DataClass = "internal",
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(-1),
            Position = 99,
            ExpectJson = """{"mustContain":["nunca"]}"""
        });
        await db.SaveChangesAsync();
    }

    private async Task<bool> KeptAsync(Guid botId, string key)
    {
        await using var db = host.Db();
        var suite = await db.BotEvalSuites.IgnoreQueryFilters().SingleAsync(x => x.BotId == botId);
        return await db.BotEvalCases.IgnoreQueryFilters().AnyAsync(x => x.SuiteId == suite.Id && x.Key == key);
    }
}
