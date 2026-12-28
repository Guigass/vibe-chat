using System.Net;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.SharedKernel;

namespace VibeChat.IntegrationTests;

/// <summary>B-162: who a canary answers, how it ends, and what it never touches.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class BotRolloutIntegrationTests(BotEvalHost host) : IClassFixture<BotEvalHost>, IAsyncLifetime
{
    private readonly Guid _person = Guid.NewGuid();

    private static string Url => BotRuntimeHost.BotsUrl;

    public Task InitializeAsync() => host.ResetAsync();

    public Task DisposeAsync() => host.ResetAsync();

    [Fact]
    public async Task A_staged_version_serves_nobody_until_a_canary_is_promoted_and_rollback_brings_the_stable_one_back()
    {
        var (bot, runId) = await host.StagedAsync();
        (await ActiveAsync(bot)).Should().Be(1, "staged means nobody is served by it yet");
        var rollout = await StartAsync(bot, runId);

        (await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/rollouts", new { candidateVersion = 2, evalRunId = runId, percent = 5 }))
            .Should().Be((HttpStatusCode.Conflict, BotEvalErrors.RolloutActive), "one canary at a time");
        (await host.VersionForAsync(bot.Id, 1, _person)).Should().Be(2);
        (await host.VersionForAsync(bot.Id, 1, Guid.NewGuid())).Should().Be(1);

        (await MoveAsync(bot, rollout, "promote"))["status"]!.GetValue<string>().Should().Be("promoted");
        (await ActiveAsync(bot)).Should().Be(2);

        (await MoveAsync(bot, rollout, "rollback"))["status"]!.GetValue<string>().Should().Be("rolled_back");
        var detail = await host.BotAsync(bot.Id);
        detail["activeVersion"]!.GetValue<int>().Should().Be(1);
        detail["versions"]!.AsArray().Should().HaveCount(2, "rollback keeps every version");

        await using var db = host.Db();
        var actions = await db.AuditEvents.IgnoreQueryFilters().Where(x => x.EntityId == bot.Id.ToString()).Select(x => x.Action).ToListAsync();
        actions.Should().Contain(["ai.bot.rollout.start", "ai.bot.rollout.promote", "ai.bot.rollout.rollback", "ai.bot.publish.staged"]);
    }

    [Fact]
    public async Task A_canary_can_be_stopped_and_the_stable_version_never_changes()
    {
        var (bot, runId) = await host.StagedAsync();
        var rollout = await StartAsync(bot, runId, percent: 10);

        var stopped = await MoveAsync(bot, rollout, "stop");

        stopped["status"]!.GetValue<string>().Should().Be("stopped");
        stopped["metrics"]!["shouldHalt"]!.GetValue<bool>().Should().BeFalse();
        (await ActiveAsync(bot)).Should().Be(1);
        (await RefusedMoveAsync(bot, rollout, "promote")).Should().Be(
            (HttpStatusCode.Conflict, BotEvalErrors.RolloutClosed), "a stopped canary cannot be promoted");
        (await host.OkAsync(HttpMethod.Get, $"{Url}/{bot.Id}/rollouts")).AsArray().Should().ContainSingle();
    }

    [Fact]
    public async Task A_canary_needs_a_passing_evaluation_of_that_very_version_and_not_the_active_one()
    {
        var (bot, runId) = await host.StagedAsync();

        (await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/rollouts", new { candidateVersion = 1, evalRunId = runId, percent = 10 }))
            .Error.Should().Be(BotEvalErrors.CandidateIsActive);
        (await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/rollouts", new { candidateVersion = 2, evalRunId = Guid.NewGuid(), percent = 10 }))
            .Error.Should().Be(BotEvalErrors.GateRequired);
        (await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/rollouts", new { candidateVersion = 2, evalRunId = runId, percent = 90 }))
            .Error.Should().Be(BotEvalErrors.RolloutInvalid);
    }

    [Fact]
    public async Task A_newer_version_ends_the_canary_and_the_old_candidate_can_no_longer_replace_it()
    {
        var (bot, runId) = await host.StagedAsync();
        var rollout = await StartAsync(bot, runId);
        (await host.PublishNextAsync(bot, "Terceira versão.")).Should().Be(3);

        (await RefusedMoveAsync(bot, rollout, "promote")).Should().Be((HttpStatusCode.Conflict, BotEvalErrors.RolloutClosed));

        (await ActiveAsync(bot)).Should().Be(3);
        (await host.VersionForAsync(bot.Id, 3, _person)).Should().Be(3);
        var ended = await RolloutAsync(bot, rollout);
        ended["status"]!.GetValue<string>().Should().Be("stopped");
        ended["endReason"]!.GetValue<string>().Should().Be("published");
    }

    [Fact]
    public async Task A_promoted_canary_is_undone_only_while_its_version_is_still_the_one_answering()
    {
        var (bot, runId) = await host.StagedAsync();
        var rollout = await StartAsync(bot, runId);
        await MoveAsync(bot, rollout, "promote");
        (await host.PublishNextAsync(bot, "Terceira versão.")).Should().Be(3);

        (await RefusedMoveAsync(bot, rollout, "rollback")).Should().Be((HttpStatusCode.Conflict, "BotRolloutStale"));

        (await ActiveAsync(bot)).Should().Be(3);
        (await RolloutAsync(bot, rollout))["status"]!.GetValue<string>().Should().Be("promoted", "nothing was undone");
    }

    [Fact]
    public async Task Turning_a_bot_off_ends_its_canary_and_no_old_canary_turns_it_on_again()
    {
        var (open, openRun) = await host.StagedAsync();
        var canary = await StartAsync(open, openRun);
        await DisableAsync(open);
        var (promoted, promotedRun) = await host.StagedAsync();
        var done = await StartAsync(promoted, promotedRun);
        await MoveAsync(promoted, done, "promote");
        await DisableAsync(promoted);

        (await RefusedMoveAsync(open, canary, "promote")).Should().Be((HttpStatusCode.Conflict, BotEvalErrors.RolloutClosed));
        (await RefusedMoveAsync(promoted, done, "rollback")).Should().Be((HttpStatusCode.Conflict, "BotRolloutStale"));

        (await host.BotAsync(open.Id))["status"]!.GetValue<string>().Should().Be("Disabled");
        (await host.BotAsync(promoted.Id))["status"]!.GetValue<string>().Should().Be("Disabled");
        (await RolloutAsync(open, canary))["endReason"]!.GetValue<string>().Should().Be("disabled");
    }

    [Fact]
    public async Task Going_back_to_the_stable_version_ends_the_canary_for_everyone()
    {
        var (bot, runId) = await host.StagedAsync();
        var rollout = await StartAsync(bot, runId);
        (await host.VersionForAsync(bot.Id, 1, _person)).Should().Be(2);

        await host.OkAsync(HttpMethod.Post, $"{Url}/{bot.Id}/rollback",
            new { expectedRevision = await host.RevisionAsync(bot.Id), versionNumber = 1 });

        (await host.VersionForAsync(bot.Id, 1, _person)).Should().Be(1, "the way back is for the people in the canary too");
        var ended = await RolloutAsync(bot, rollout);
        ended["status"]!.GetValue<string>().Should().Be("stopped");
        ended["endReason"]!.GetValue<string>().Should().Be("rolled_back");
    }

    [Fact]
    public async Task Promoting_and_undoing_a_canary_leave_the_draft_someone_is_editing_alone()
    {
        var (bot, runId) = await host.StagedAsync(draft => draft with { Name = "Nome da versão 2" });
        var rollout = await StartAsync(bot, runId);
        var stable = await NameAsync(bot);
        await host.SaveAsync(bot, bot.Draft with { Name = "Nome em edição", SystemPrompt = "Rascunho em edição.", ModelId = "mock-novo", ChannelIds = [] });
        var draft = (await host.BotAsync(bot.Id))["draft"]!.ToJsonString();

        await MoveAsync(bot, rollout, "promote");
        (await NameAsync(bot)).Should().Be("Nome da versão 2", "the bot goes by the name of the version that answers");
        var promoted = await host.BotAsync(bot.Id);
        await MoveAsync(bot, rollout, "rollback");
        (await NameAsync(bot)).Should().Be(stable);
        var undone = await host.BotAsync(bot.Id);

        promoted["activeVersion"]!.GetValue<int>().Should().Be(2);
        promoted["draft"]!.ToJsonString().Should().Be(draft);
        undone["activeVersion"]!.GetValue<int>().Should().Be(1);
        undone["draft"]!.ToJsonString().Should().Be(draft);
    }

    [Fact]
    public async Task A_version_nobody_was_ever_served_by_is_activated_only_with_its_evaluation()
    {
        var (bot, _) = await host.StagedAsync();
        host.Brain.ObeysWhen = bot.Draft.SystemPrompt;
        (await host.EvaluateAsync(bot, version: 2))["status"]!.GetValue<string>().Should().Be("failed");

        (await ActivateAsync(bot, 2)).Should().Be((HttpStatusCode.Conflict, BotEvalErrors.GateFailed));
        (await ActiveAsync(bot)).Should().Be(1);
    }

    [Fact]
    public async Task A_first_version_published_as_staged_answers_nobody()
    {
        var bot = await host.MakeAsync();
        await host.EvaluateAsync(bot);

        var staged = await host.PublishAsync(bot, staged: true);

        staged["status"]!.GetValue<string>().Should().Be("Draft");
        staged["activeVersion"].Should().BeNull();
        staged["versions"]!.AsArray().Should().ContainSingle();
    }

    [Fact]
    public async Task A_canary_answers_in_a_private_channel_only_its_candidate_has_and_leaves_it_when_it_ends()
    {
        var closed = await host.CreatePrivateChannelAsync();
        var (bot, runId) = await host.StagedAsync(draft => draft with { Name = "Só no canary", ChannelIds = [BotEvalHost.Geral, closed] });
        (await OfferedNameAsync(bot, closed)).Should().BeNull("version 1 has nothing to do with this channel");

        var rollout = await StartAsync(bot, runId, person: SeedData.DemoUserId.Value);
        (await OfferedNameAsync(bot, closed)).Should().Be("Só no canary");
        (await SeatedAsync(bot, closed)).Should().BeTrue("a private channel takes messages only from its members");

        await MoveAsync(bot, rollout, "stop");
        (await OfferedNameAsync(bot, closed)).Should().BeNull();
        (await SeatedAsync(bot, closed)).Should().BeFalse("the stable version was never invited");
    }

    [Fact]
    public async Task A_complaint_counts_for_the_version_that_answered_and_says_nothing_of_who_or_what()
    {
        var (bot, runId) = await host.StagedAsync();
        var rollout = await StartAsync(bot, runId, person: SeedData.AliceUserId.Value);
        var answered = await host.AnswerAliceAsync(bot.Id);
        var url = $"/api/v1/workspaces/{BotRuntimeHost.Workspace}/ai/audit/runs/{answered}/reports";
        (await BotRuntimeHost.SendAsync(host.Alice, HttpMethod.Post, url, new { reasonCode = "incorrect" })).StatusCode.Should().Be(HttpStatusCode.Created);

        var feedback = (await host.OkAsync(HttpMethod.Get, $"{Url}/{bot.Id}/eval/feedback?version=2")).AsArray().Should().ContainSingle().Subject!.AsObject();
        feedback["runId"]!.GetValue<Guid>().Should().Be(answered);
        feedback["reason"]!.GetValue<string>().Should().Be("incorrect");
        feedback.Select(x => x.Key).Should().BeEquivalentTo("runId", "version", "reason", "createdAt");
        (await host.OkAsync(HttpMethod.Get, $"{Url}/{bot.Id}/eval/feedback?version=1")).AsArray().Should().BeEmpty();

        var metrics = (await RolloutAsync(bot, rollout))["metrics"]!;
        SideOf(metrics["candidate"]!).Should().Be(new Side(Version: 2, Runs: 1, Failed: 0, Reported: 1));
        SideOf(metrics["baseline"]!).Should().Be(new Side(Version: 1, Runs: 0, Failed: 0, Reported: 0));
    }

    private async Task<Guid> StartAsync(EvalBot bot, Guid runId, int percent = 0, Guid? person = null) =>
        (await host.OkAsync(HttpMethod.Post, $"{Url}/{bot.Id}/rollouts",
            new { candidateVersion = 2, evalRunId = runId, percent, userIds = new[] { person ?? _person } }))["id"]!.GetValue<Guid>();

    private static Side SideOf(JsonNode side) => new(
        side["version"]!.GetValue<int>(), side["runs"]!.GetValue<int>(), side["failed"]!.GetValue<int>(), side["reported"]!.GetValue<int>());

    /// <summary>The name the panel of a channel offers this bot by, or null when it does not.</summary>
    private async Task<string?> OfferedNameAsync(EvalBot bot, Guid channelId) =>
        (await host.OkAsync(HttpMethod.Get, $"/api/v1/workspaces/{BotRuntimeHost.Workspace}/ai/bots?channelId={channelId}")).AsArray()
            .SingleOrDefault(x => x!["id"]!.GetValue<Guid>() == bot.Id)?["name"]!.GetValue<string>();

    private async Task<string> NameAsync(EvalBot bot)
    {
        await using var db = host.Db();
        var principal = await PrincipalAsync(db, bot);
        return (await db.UserProfiles.SingleAsync(x => x.Id == principal)).DisplayName;
    }

    private async Task<bool> SeatedAsync(EvalBot bot, Guid channelId)
    {
        await using var db = host.Db();
        var principal = await PrincipalAsync(db, bot);
        return await db.ChannelMembers.IgnoreQueryFilters()
            .AnyAsync(x => x.ChannelId == new ChannelId(channelId) && x.UserId == principal && x.LeftAt == null);
    }

    private static Task<UserId> PrincipalAsync(VibeChatDbContext db, EvalBot bot) =>
        db.AiBotDefinitions.IgnoreQueryFilters().Where(x => x.Id == bot.Id).Select(x => x.PrincipalUserId).SingleAsync();

    private sealed record Side(int Version, int Runs, int Failed, int Reported);

    private Task<JsonNode> MoveAsync(EvalBot bot, Guid rollout, string move) =>
        host.OkAsync(HttpMethod.Post, $"{Url}/{bot.Id}/rollouts/{rollout}/{move}", new { });

    private Task<(HttpStatusCode Status, string? Error)> RefusedMoveAsync(EvalBot bot, Guid rollout, string move) =>
        host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/rollouts/{rollout}/{move}", new { });

    private Task<JsonNode> RolloutAsync(EvalBot bot, Guid rollout) => host.OkAsync(HttpMethod.Get, $"{Url}/{bot.Id}/rollouts/{rollout}");

    private async Task<int?> ActiveAsync(EvalBot bot) => (await host.BotAsync(bot.Id))["activeVersion"]?.GetValue<int>();

    private async Task DisableAsync(EvalBot bot) =>
        await host.OkAsync(HttpMethod.Post, $"{Url}/{bot.Id}/disable", new { expectedRevision = await host.RevisionAsync(bot.Id) });

    private async Task<(HttpStatusCode Status, string? Error)> ActivateAsync(EvalBot bot, int version) =>
        await host.RefusedAsync(HttpMethod.Post, $"{Url}/{bot.Id}/rollback",
            new { expectedRevision = await host.RevisionAsync(bot.Id), versionNumber = version });
}
