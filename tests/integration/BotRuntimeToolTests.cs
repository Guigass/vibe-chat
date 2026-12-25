using System.Net;
using FluentAssertions;
using VibeChat.AI;
using VibeChat.Integrations;

namespace VibeChat.IntegrationTests;

/// <summary>B-161: what a run does with tools. A write happens once, only after a person approves it, however long that takes.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class BotRuntimeToolTests(BotRuntimeHost host) : IClassFixture<BotRuntimeHost>, IAsyncLifetime
{
    public Task InitializeAsync() => host.ResetAsync();

    public Task DisposeAsync() => host.ResetAsync();

    [Fact]
    public async Task A_granted_tool_runs_once_and_is_disclosed()
    {
        host.Model.UsesStock("Há 42 unidades.", "A1");
        var bot = await host.PublishToolBotAsync(McpImpact.Read);

        var runId = await host.AskAsync(host.Alice, bot, "quanto estoque do A1?");
        await host.WorkAsync();

        var state = await host.StateAsync(host.Alice, bot, runId);
        state["status"]!.GetValue<string>().Should().Be(BotRunStates.Completed, state.ToJsonString());
        state["tools"]!.AsArray().Select(x => x!.GetValue<string>()).Should().Equal(ScriptedTools.Stock);
        host.Tools.Done.Should().Equal("A1");
        host.Model.LastPrompt.Should().Contain("A1: 42 unidades");
        (await host.SaidByAsync(bot)).Should().ContainSingle().Which.Body
            .Should().Contain("Há 42 unidades.").And.EndWith("Ferramentas usadas: stock");
    }

    [Fact]
    public async Task A_write_waits_for_approval_and_runs_exactly_once_after_it()
    {
        var (bot, runId) = await AskForWriteAsync("A9");
        await host.WorkAsync();
        var approval = await PendingAsync(bot, runId);

        await host.ElapseAsync(TimeSpan.FromMinutes(1));
        await host.WorkAsync();
        (await PendingAsync(bot, runId)).Should().Be(approval);
        host.Tools.Done.Should().BeEmpty("an undecided approval never executes");

        await host.DecideAsync(approval, approve: true);
        await host.WorkAsync();
        await StatusAsync(bot, runId, BotRunStates.Completed);
        await host.ElapseAsync(TimeSpan.FromMinutes(1));
        await host.WorkAsync();
        host.Tools.Done.Should().Equal("A9");
    }

    [Fact]
    public async Task An_approval_that_takes_longer_than_every_limit_still_gets_its_answer()
    {
        // The run may work for 30 s and stay in the queue for 30 min. The person took 50 min.
        var (bot, runId) = await AskForWriteAsync("A9", maxDurationMs: 30_000);
        await host.WorkAsync();
        var approval = await PendingAsync(bot, runId);
        await host.ElapseAsync(TimeSpan.FromMinutes(50));
        await host.DecideAsync(approval, approve: true);

        await host.WorkAsync();

        await StatusAsync(bot, runId, BotRunStates.Completed);
        host.Tools.Done.Should().Equal("A9");
    }

    [Fact]
    public async Task A_second_write_asks_for_its_own_approval()
    {
        var (bot, runId) = await AskForWriteAsync("A9", "B7");
        await host.WorkAsync();
        var first = await PendingAsync(bot, runId);
        await host.DecideAsync(first, approve: true);
        await host.WorkAsync();

        var second = await PendingAsync(bot, runId);
        second.Should().NotBe(first);
        host.Tools.Done.Should().Equal("A9");

        await host.DecideAsync(second, approve: true);
        await host.WorkAsync();
        await StatusAsync(bot, runId, BotRunStates.Completed);
        host.Tools.Done.Should().Equal("A9", "B7");
    }

    [Fact]
    public async Task One_approval_lets_only_its_own_question_act()
    {
        var (bot, first) = await AskForWriteAsync("A9");
        await host.WorkAsync();

        // One after the other: two at the same time do not see each other's request, and each would open its own anyway.
        var second = await host.AskAsync(host.Alice, bot, "reserve para mim");
        await host.WorkAsync();
        var (one, other) = (await PendingAsync(bot, first), await PendingAsync(bot, second));
        other.Should().NotBe(one, "the same words asked twice are two decisions");

        await host.DecideAsync(one, approve: true);
        await host.WorkAsync();
        await StatusAsync(bot, first, BotRunStates.Completed);
        (await PendingAsync(bot, second)).Should().Be(other);
        host.Tools.Done.Should().Equal("A9");
    }

    [Fact]
    public async Task An_approved_action_goes_out_at_once_and_the_rest_waits_for_the_question_at_work()
    {
        host.Guardrails = true;
        var bot = await host.PublishToolBotAsync(McpImpact.WriteHighImpact);
        await host.PublishPolicyAsync(bot.Id, maxConcurrentRuns: 1);
        host.Model.UsesStock("Reserva feita.", "A9");
        var older = await host.AskAsync(host.Alice, bot, "reserve para mim");
        await host.WorkAsync();
        var approval = await PendingAsync(bot, older);

        var (asked, release) = (new TaskCompletionSource(), new TaskCompletionSource());
        host.Model.Reply = async request =>
        {
            if (request.UserPrompt.Contains("uma pergunta demorada"))
            {
                asked.TrySetResult();
                await release.Task;
            }

            return "Pronto.";
        };
        await host.AskAsync(host.Bob, bot, "uma pergunta demorada");
        var slow = host.WorkAsync();
        await asked.Task.WaitAsync(TimeSpan.FromSeconds(20));
        await host.DecideAsync(approval, approve: true);
        await host.WorkAsync();
        host.Tools.Done.Should().Equal(["A9"], "an approval runs out, so what it allows does not wait in line");
        await StatusAsync(bot, older, BotRunStates.Queued);
        host.Model.Asked.Should().NotContain(
            x => x.UserPrompt.Contains("A9: 42 unidades"), "the policy lets one question work at a time, and another one is at it");

        release.SetResult();
        await slow;
        await host.ElapseAsync(TimeSpan.FromSeconds(6));
        await host.WorkAsync();
        await StatusAsync(bot, older, BotRunStates.Completed);
        host.Tools.Done.Should().Equal("A9");
    }

    [Fact]
    public async Task A_refused_approval_ends_the_run_without_acting()
    {
        var (bot, runId) = await AskForWriteAsync("A9");
        await host.WorkAsync();
        await host.DecideAsync(await PendingAsync(bot, runId), approve: false);
        await host.WorkAsync();

        await StatusAsync(bot, runId, BotRunStates.Failed, BotRuntimeErrors.ApprovalDenied);
        host.Tools.Done.Should().BeEmpty();
    }

    [Fact]
    public async Task An_approval_nobody_decided_expires_the_run()
    {
        var (bot, runId) = await AskForWriteAsync("A9");
        await host.WorkAsync();
        await PendingAsync(bot, runId);
        await host.ElapseAsync(TimeSpan.FromMinutes(61));
        await host.WorkAsync();

        await StatusAsync(bot, runId, BotRunStates.Expired, BotRuntimeErrors.ApprovalExpired);
        host.Tools.Done.Should().BeEmpty();
    }

    [Fact]
    public async Task A_run_cancelled_while_it_waits_never_acts_even_if_approved_later()
    {
        var (bot, runId) = await AskForWriteAsync("A9");
        await host.WorkAsync();
        var approval = await PendingAsync(bot, runId);
        (await host.CancelAsync(host.Alice, bot, runId)).StatusCode.Should().Be(HttpStatusCode.OK);
        await host.DecideAsync(approval, approve: true);
        await host.WorkAsync();

        await StatusAsync(bot, runId, BotRunStates.Cancelled);
        host.Tools.Done.Should().BeEmpty();
    }

    [Fact]
    public async Task A_run_cancelled_right_when_it_asks_for_approval_does_not_wait_for_it()
    {
        host.Guardrails = true;
        host.Model.UsesStock("Reserva feita.", "A9");
        var bot = await host.PublishToolBotAsync(McpImpact.WriteHighImpact);
        await host.PublishPolicyAsync(bot.Id);
        await host.MentionAsync(host.Alice, bot, "reserve para mim");
        await host.DeliverAsync();
        var runId = (await host.RunsAsync(bot)).Single().Id;
        host.Database.Before("INSERT INTO ai.bot_approval_requests", () => host.CancelAsync(host.Alice, bot, runId));
        await host.WorkAsync();

        host.Database.Waiting.Should().BeFalse();
        await StatusAsync(bot, runId, BotRunStates.Cancelled);
        (await host.SaidByAsync(bot)).Should().BeEmpty("nobody asks for the approval of something already given up on");
    }

    [Fact]
    public async Task After_a_write_a_failure_says_it_was_done_and_never_offers_to_repeat_it()
    {
        host.Guardrails = true;
        host.Options.MaxAttempts = 1;
        host.Model.UsesStock("Reserva feita.", "A9");
        var bot = await host.PublishToolBotAsync(McpImpact.WriteHighImpact);
        await host.PublishPolicyAsync(bot.Id);
        await host.MentionAsync(host.Alice, bot, "reserve para mim");
        await host.DeliverAsync();
        await host.WorkAsync();
        var runId = (await host.RunsAsync(bot)).Single().Id;
        host.Model.Reply = _ => throw new HttpRequestException("provider down");
        await host.DecideAsync(await PendingAsync(bot, runId), approve: true);
        await host.WorkAsync();

        await StatusAsync(bot, runId, BotRunStates.Failed, BotRuntimeErrors.ProviderUnavailable);
        host.Tools.Done.Should().Equal("A9");
        await ActedAsync(bot, runId);
        (await host.SaidByAsync(bot))[^1].Body.Should()
            .Be(BotMessageCopy.Failure(null, BotRuntimeErrors.ProviderUnavailable, acted: true));
    }

    [Fact]
    public async Task A_bot_switched_off_while_it_works_does_nothing_more()
    {
        var bot = await host.PublishToolBotAsync(McpImpact.Read);
        host.Model.Reply = async _ =>
        {
            await host.DisableAsync(bot);
            return ScriptedModel.Call("A1");
        };
        var runId = await host.AskAsync(host.Alice, bot, "quanto estoque do A1?");
        await host.WorkAsync();

        await StatusAsync(bot, runId, BotRunStates.Cancelled, BotRuntimeErrors.AccessRevoked);
        host.Tools.Done.Should().BeEmpty();
    }

    [Fact]
    public async Task A_tool_taken_away_while_the_bot_works_is_not_used_again()
    {
        var bot = await host.PublishToolBotAsync(McpImpact.Read);
        host.Model.Reply = async _ =>
        {
            if (host.Model.Calls == 2)
            {
                await host.RevokeToolsAsync(bot);
            }

            return host.Model.Calls switch { 1 => ScriptedModel.Call("A1"), 2 => ScriptedModel.Call("B7"), _ => "Só consegui ver o A1." };
        };
        var runId = await host.AskAsync(host.Alice, bot, "quanto estoque do A1 e do B7?");
        await host.WorkAsync();

        await StatusAsync(bot, runId, BotRunStates.Completed);
        host.Tools.Done.Should().Equal("A1");
        host.Model.Calls.Should().Be(3, "nothing already paid for is asked again");
        host.Model.LastPrompt.Should().Contain("A1: 42 unidades").And.Contain("There is no such tool.");
    }

    [Fact]
    public async Task A_call_nobody_can_read_is_never_published_as_the_answer()
    {
        host.Model.Reply = request => Task.FromResult(
            request.UserPrompt.Contains("<tool-error>") ? "Há 42 unidades." : ScriptedModel.Call("A1")[..^3]);
        var bot = await host.PublishToolBotAsync(McpImpact.Read);
        var runId = await host.AskAsync(host.Alice, bot, "quanto estoque do A1?");
        await host.WorkAsync();

        await StatusAsync(bot, runId, BotRunStates.Completed);
        (await host.SaidByAsync(bot)).Should().ContainSingle().Which.Body.Should().EndWith("Há 42 unidades.");
    }

    [Fact]
    public async Task A_write_whose_outcome_was_lost_is_never_repeated()
    {
        var (bot, runId) = await AskForWriteAsync("A9");
        await host.WorkAsync();
        host.Tools.LosesTheAnswer = true;
        await host.DecideAsync(await PendingAsync(bot, runId), approve: true);
        await host.WorkAsync();
        await StatusAsync(bot, runId, BotRunStates.Failed, BotRuntimeErrors.ActionUnconfirmed);
        await ActedAsync(bot, runId);

        await host.ElapseAsync(TimeSpan.FromMinutes(5));
        await host.WorkAsync();
        host.Tools.Done.Should().Equal("A9");
    }

    private async Task<(PublishedBot Bot, Guid RunId)> AskForWriteAsync(string item, string? another = null, int maxDurationMs = 3_600_000)
    {
        host.Guardrails = true;
        host.Model.UsesStock("Reserva feita.", another is null ? [item] : [item, another]);
        var bot = await host.PublishToolBotAsync(McpImpact.WriteHighImpact);
        await host.PublishPolicyAsync(bot.Id, maxDurationMs);
        return (bot, await host.AskAsync(host.Alice, bot, "reserve para mim"));
    }

    private async Task<Guid> PendingAsync(PublishedBot bot, Guid runId)
    {
        var state = await host.StateAsync(host.Alice, bot, runId);
        state["status"]!.GetValue<string>().Should().Be(BotRunStates.WaitingApproval, state.ToJsonString());
        return state["waitingApprovalId"]!.GetValue<Guid>();
    }

    private async Task ActedAsync(PublishedBot bot, Guid runId)
    {
        var state = await host.StateAsync(host.Alice, bot, runId);
        (state["acted"]!.GetValue<bool>(), state["retryable"]!.GetValue<bool>()).Should().Be((true, false), state.ToJsonString());
    }

    private async Task StatusAsync(PublishedBot bot, Guid runId, string status, string? error = null)
    {
        var state = await host.StateAsync(host.Alice, bot, runId);
        state["status"]!.GetValue<string>().Should().Be(status, state.ToJsonString());
        state["error"]?.GetValue<string>().Should().Be(error);
    }
}
