using System.Net;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using VibeChat.AI;
using VibeChat.Integrations;

namespace VibeChat.IntegrationTests;

/// <summary>B-161: the database or the worker goes away for a moment in the middle of a question. It is answered all the same, once.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class BotRuntimeOutageTests(BotRuntimeHost host) : IClassFixture<BotRuntimeHost>, IAsyncLifetime
{
    public Task InitializeAsync() => host.ResetAsync();

    public Task DisposeAsync() => host.ResetAsync();

    [Fact]
    public async Task A_question_is_not_lost_when_it_could_not_be_saved()
    {
        var bot = await host.PublishBotAsync();
        await host.MentionAsync(host.Alice, bot, "tem alguém aí?");
        host.Database.LosesTheConnectionAt("INSERT INTO ai.bot_conversation_runs");
        await host.DeliverAsync();
        host.Database.Waiting.Should().BeFalse();
        (await host.RunsAsync(bot)).Should().BeEmpty();

        await host.DeliverAsync();
        await host.WorkAsync();
        (await host.SaidByAsync(bot)).Should().ContainSingle();
    }

    [Theory]
    [InlineData("INSERT INTO messaging.messages")]
    [InlineData("FROM ai.bot_policies")]
    public async Task An_answer_already_paid_for_is_not_thrown_away(string failing)
    {
        host.Guardrails = true;
        var bot = await host.PublishBotAsync();
        await host.PublishPolicyAsync(bot.Id);
        var runId = await host.AskAsync(host.Alice, bot, "quantos dias de férias?");
        host.Model.Reply = _ =>
        {
            host.Database.LosesTheConnectionAt(failing);
            return Task.FromResult("São 30 dias.");
        };
        await host.WorkAsync();
        host.Database.Waiting.Should().BeFalse();
        await StatusAsync(bot, runId, BotRunStates.Queued);

        await host.ElapseAsync(TimeSpan.FromMinutes(1));
        await host.WorkAsync();
        await StatusAsync(bot, runId, BotRunStates.Completed);
        host.Model.Calls.Should().Be(1);
        (await host.SaidByAsync(bot)).Should().ContainSingle().Which.Body.Should().EndWith("São 30 dias.");
    }

    [Theory]
    [InlineData(McpImpact.Read)]
    [InlineData(McpImpact.WriteHighImpact)]
    public async Task A_call_made_by_a_worker_that_died_right_after_is_known_to_the_next_one(string impact)
    {
        host.Guardrails = true;
        host.Model.Reply = request => Task.FromResult(
            request.UserPrompt.Contains("<tool name=") ? "Pronto." : """{"tool":"stock","arguments":{"sku":"A1","qty":2}}""");
        var bot = await host.PublishToolBotAsync(impact);
        await host.PublishPolicyAsync(bot.Id);
        var runId = await host.AskAsync(host.Alice, bot, "veja o A1 para mim");
        host.Tools.BeforeAnswering = async () =>
        {
            host.Tools.BeforeAnswering = null;
            await host.TakeOverAsync(runId);
        };
        await host.WorkAsync();
        if (impact != McpImpact.Read)
        {
            await host.DecideAsync((await host.StateAsync(host.Alice, bot, runId))["waitingApprovalId"]!.GetValue<Guid>(), approve: true);
            await host.WorkAsync();
        }

        host.Tools.Done.Should().Equal("A1");
        await StatusAsync(bot, runId, BotRunStates.Running);
        await host.ElapseAsync(TimeSpan.FromMinutes(5));
        await host.WorkAsync();

        await StatusAsync(bot, runId, BotRunStates.Completed);
        host.Model.Calls.Should().Be(2);
        if (impact == McpImpact.Read)
        {
            host.Model.LastPrompt.Should().Contain("A1: 42 unidades", "reading again is harmless and brings the text back");
        }
        else
        {
            host.Tools.Done.Should().Equal(["A1"], "the write had already been done");
            host.Model.LastPrompt.Should().Contain("The tool ran.");
        }
    }

    [Theory]
    [InlineData("nobody came back in time", BotRunStates.Failed, BotRuntimeErrors.ActionUnconfirmed)]
    [InlineData("cancelled at work", BotRunStates.Cancelled, null)]
    [InlineData("cancelled in the queue", BotRunStates.Cancelled, null)]
    [InlineData("tool taken away", BotRunStates.Failed, BotRuntimeErrors.ActionUnconfirmed)]
    [InlineData("server switched off", BotRunStates.Failed, BotRuntimeErrors.ActionUnconfirmed)]
    public async Task A_write_that_left_with_a_worker_that_died_is_never_offered_again(string how, string status, string? error)
    {
        var (bot, runId) = await ApprovedWriteAsync();
        host.Tools.BeforeAnswering = async () =>
        {
            // From here on, nothing this worker does is saved.
            await host.TakeOverAsync(runId);
            host.Database.LosesTheConnectionAt("UPDATE integrations.mcp_tools");
        };
        await host.WorkAsync();
        await StatusAsync(bot, runId, BotRunStates.Running);
        await (how switch
        {
            "cancelled in the queue" => host.GiveBackAsync(runId),
            "tool taken away" => host.RevokeToolsAsync(bot),
            "server switched off" => host.SwitchServersOffAsync(),
            _ => Task.CompletedTask
        });
        if (status == BotRunStates.Cancelled)
        {
            (await host.CancelAsync(host.Alice, bot, runId)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        await host.ElapseAsync(how == "nobody came back in time" ? TimeSpan.FromHours(3) : TimeSpan.FromMinutes(5));
        await host.WorkAsync();

        await ActedAsync(bot, runId, status, error);
        (await host.SaidByAsync(bot)).Select(x => x.Body).Skip(1).Should().Equal(
            error is null ? [] : [BotMessageCopy.Failure(null, error)!], "the first thing it said was that it needed an approval");
    }

    [Fact]
    public async Task Giving_up_on_a_write_whose_outcome_could_not_be_saved_still_says_it_may_have_acted()
    {
        var (bot, runId) = await ApprovedWriteAsync();
        host.Tools.BeforeAnswering = async () =>
        {
            await host.CancelAsync(host.Alice, bot, runId);
            host.Database.LosesTheConnectionAt("UPDATE integrations.mcp_tools");
        };
        await host.WorkAsync();

        host.Database.Waiting.Should().BeFalse();
        await ActedAsync(bot, runId, BotRunStates.Cancelled);
    }

    [Fact]
    public async Task A_finished_run_the_trail_missed_is_recorded_later()
    {
        var bot = await host.PublishBotAsync();
        var runId = await host.AskAsync(host.Alice, bot, "isto ficou registrado?");
        host.Database.LosesTheConnectionAt("INSERT INTO ai.bot_runs");
        await host.WorkAsync();
        await StatusAsync(bot, runId, BotRunStates.Completed);
        host.Database.Waiting.Should().BeFalse();
        (await RecordedAsync(bot)).Should().BeEmpty();

        await host.WorkAsync();
        (await RecordedAsync(bot)).Should().BeEmpty("the pass that ended it may still be writing");
        await host.ElapseAsync(TimeSpan.FromMinutes(6));
        await host.WorkAsync();
        await host.WorkAsync();
        (await RecordedAsync(bot)).Should().Equal((await host.RunsAsync(bot)).Single().CorrelationId);
    }

    /// <summary>A question whose write someone just approved: the next round of the worker sends it.</summary>
    private async Task<(PublishedBot Bot, Guid RunId)> ApprovedWriteAsync()
    {
        host.Guardrails = true;
        host.Model.UsesStock("Reserva feita.", "A9");
        var bot = await host.PublishToolBotAsync(McpImpact.WriteHighImpact);
        await host.PublishPolicyAsync(bot.Id);
        await host.MentionAsync(host.Alice, bot, "reserve para mim");
        await host.DeliverAsync();
        await host.WorkAsync();
        var runId = (await host.RunsAsync(bot)).Single().Id;
        await host.DecideAsync((await host.StateAsync(host.Alice, bot, runId))["waitingApprovalId"]!.GetValue<Guid>(), approve: true);
        return (bot, runId);
    }

    /// <summary>The write left once, and nobody is invited to ask for it again.</summary>
    private async Task ActedAsync(PublishedBot bot, Guid runId, string status, string? error = null)
    {
        await StatusAsync(bot, runId, status);
        var state = await host.StateAsync(host.Alice, bot, runId);
        (state["error"]?.GetValue<string>(), state["acted"]!.GetValue<bool>(), state["retryable"]!.GetValue<bool>())
            .Should().Be((error, true, false), state.ToJsonString());
        host.Tools.Done.Should().Equal("A9");
    }

    private async Task<Guid[]> RecordedAsync(PublishedBot bot)
    {
        await using var db = host.Db();
        return await db.BotRuns.IgnoreQueryFilters().Where(x => x.BotId == bot.Id).Select(x => x.CorrelationId).ToArrayAsync();
    }

    private async Task StatusAsync(PublishedBot bot, Guid runId, string status)
    {
        var state = await host.StateAsync(host.Alice, bot, runId);
        state["status"]!.GetValue<string>().Should().Be(status, state.ToJsonString());
    }
}
