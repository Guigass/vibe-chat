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
    public async Task A_write_whose_outcome_was_lost_is_never_repeated()
    {
        var (bot, runId) = await AskForWriteAsync("A9");
        await host.WorkAsync();
        host.Tools.LosesTheAnswer = true;
        await host.DecideAsync(await PendingAsync(bot, runId), approve: true);
        await host.WorkAsync();
        await StatusAsync(bot, runId, BotRunStates.Failed, BotRuntimeErrors.ActionUnconfirmed);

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

    private async Task StatusAsync(PublishedBot bot, Guid runId, string status, string? error = null)
    {
        var state = await host.StateAsync(host.Alice, bot, runId);
        state["status"]!.GetValue<string>().Should().Be(status, state.ToJsonString());
        state["error"]?.GetValue<string>().Should().Be(error);
    }
}
