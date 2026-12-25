using FluentAssertions;
using VibeChat.Integrations;

namespace VibeChat.IntegrationTests;

/// <summary>B-161: what a bot reads from the knowledge base, and the switches that take away what it may use.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class BotRuntimeSourceTests(BotRuntimeHost host) : IClassFixture<BotRuntimeHost>, IAsyncLifetime
{
    private const string Title = "Política de férias";
    private const string Text = "As férias coletivas do time são em dezembro.";
    private const string Question = "quando são as férias coletivas do time?";

    public Task InitializeAsync() => host.ResetAsync();

    public Task DisposeAsync() => host.ResetAsync();

    [Fact]
    public async Task The_answer_names_the_sources_it_used_and_the_run_keeps_no_copy_of_them()
    {
        host.Model.Answers("Em dezembro [1].");
        var bot = await host.PublishAgainAsync(await host.GrantSourceAsync(await host.DraftBotAsync(), Title, Text));
        var runId = await host.AskAsync(host.Alice, bot, Question);
        await host.WorkAsync();

        host.Model.LastPrompt.Should().Contain($"[1] {Title}: {Text}");
        (await host.SaidByAsync(bot)).Should().ContainSingle().Which.Body.Should().EndWith($"Em dezembro [1].\n\nFontes:\n[1] {Title}");
        var state = await host.StateAsync(host.Alice, bot, runId);
        state["citations"]!.AsArray().Should().ContainSingle().Which!["title"]!.GetValue<string>().Should().Be(Title);
        (await host.RunsAsync(bot)).Should().ContainSingle().Which.CitationsJson.Should()
            .NotContain("dezembro", "deleting the source has to delete its words");
    }

    [Fact]
    public async Task A_source_is_read_from_the_publish_that_brings_it_until_it_is_revoked()
    {
        var published = await host.PublishAgainAsync(await host.GrantSourceAsync(await host.DraftBotAsync(), Title, Text));
        var draft = await host.GrantSourceAsync(published, "Rascunho", "As férias coletivas do time mudam para julho.");
        (await PromptAsync(published)).Should().Contain(Text).And.NotContain("julho", "nobody published that yet");

        var again = await host.PublishAgainAsync(draft);
        (await PromptAsync(again)).Should().Contain(Text).And.Contain("julho");

        await host.RevokeSourcesAsync(again);
        (await PromptAsync(again)).Should().NotContain("<sources>");
    }

    [Fact]
    public async Task A_source_taken_away_while_the_bot_works_is_not_read_again()
    {
        var bot = await host.PublishAgainAsync(
            await host.GrantSourceAsync(await host.PublishToolBotAsync(McpImpact.Read), Title, Text));
        host.Model.Reply = async _ =>
        {
            await host.RevokeSourcesAsync(bot);
            return host.Model.Calls == 1 ? ScriptedModel.Call("A1") : "Não achei a política.";
        };
        await PromptAsync(bot);

        host.Model.Asked.Should().HaveCount(2);
        host.Model.Asked[0].UserPrompt.Should().Contain(Text);
        host.Model.Asked[1].UserPrompt.Should().NotContain("<sources>").And.Contain("A1: 42 unidades");
    }

    [Fact]
    public async Task What_is_switched_off_for_everyone_is_off_for_the_bots_too()
    {
        var reader = await host.PublishAgainAsync(await host.GrantSourceAsync(await host.DraftBotAsync(), Title, Text));
        host.Knowledge = false;
        (await PromptAsync(reader)).Should().NotContain("<sources>");

        var clerk = await host.PublishToolBotAsync(McpImpact.Read);
        host.Model.UsesStock("Não consigo consultar agora.", "A1");
        host.Mcp = false;
        await PromptAsync(clerk);
        host.Model.Asked[^1].SystemPrompt.Should().NotContain("Available tools");
        host.Tools.Done.Should().BeEmpty();
    }

    private async Task<string> PromptAsync(PublishedBot bot)
    {
        await host.AskAsync(host.Alice, bot, Question);
        await host.WorkAsync();
        return host.Model.LastPrompt;
    }
}
