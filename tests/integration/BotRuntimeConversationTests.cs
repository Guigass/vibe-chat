using System.Net;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.Messaging;
using VibeChat.SharedKernel;

namespace VibeChat.IntegrationTests;

/// <summary>B-161: where a bot may answer, and how a mention or a direct message becomes a question.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class BotRuntimeConversationTests(BotRuntimeHost host) : IClassFixture<BotRuntimeHost>, IAsyncLifetime
{
    private static readonly string Channels = $"/api/v1/workspaces/{BotRuntimeHost.Workspace}/channels";

    public Task InitializeAsync() => host.ResetAsync();

    public Task DisposeAsync() => host.ResetAsync();

    [Fact]
    public async Task A_bot_published_into_a_private_channel_answers_there()
    {
        var channel = await host.CreateChannelAsync("Private");
        var bot = await host.PublishBotAsync(new BotDraftBody { ChannelIds = [channel], AllowDms = false });
        (await IsMemberAsync(channel, bot.Principal)).Should().BeTrue();

        var runId = await host.AskAsync(host.Admin, bot, "tem alguém aí?", channel);
        await host.WorkAsync();

        await StatusAsync(host.Admin, bot, runId, BotRunStates.Completed);
        (await host.SaidByAsync(bot)).Should().ContainSingle().Which.ConversationId.Value.Should().Be(channel);
    }

    [Fact]
    public async Task A_bot_published_before_it_could_join_answers_in_its_private_channel_too()
    {
        var channel = await host.CreateChannelAsync("Private");
        var bot = await host.PublishBotAsync(new BotDraftBody { ChannelIds = [channel], AllowDms = false });
        await using (var db = host.Db())
        {
            await db.ChannelMembers.IgnoreQueryFilters()
                .Where(x => x.ChannelId == new ChannelId(channel) && x.UserId == bot.Principal).ExecuteDeleteAsync();
        }

        (await OfferedAsync(channel)).Should().Contain(bot.Id);
        var runId = await host.AskAsync(host.Admin, bot, "tem alguém aí?", channel);
        await host.WorkAsync();
        await StatusAsync(host.Admin, bot, runId, BotRunStates.Completed);
    }

    [Fact]
    public async Task Someone_who_removes_the_bot_from_a_channel_is_respected_until_it_is_published_again()
    {
        var channel = await host.CreateChannelAsync("Private");
        var bot = await host.PublishBotAsync(new BotDraftBody { ChannelIds = [channel], AllowDms = false });
        await host.OkAsync(host.Admin, HttpMethod.Delete, $"{Channels}/{channel}/members/{bot.Principal.Value}");

        (await OfferedAsync(channel)).Should().NotContain(bot.Id);
        var refused = await host.PostRunAsync(host.Admin, bot.Id, "ainda está aí?", channel);
        refused.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await refused.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.ReplyDenied);

        bot = await host.PublishAgainAsync(bot);
        (await IsMemberAsync(channel, bot.Principal)).Should().BeTrue();
        (await OfferedAsync(channel)).Should().Contain(bot.Id);

        await host.PublishAgainAsync(bot, bot.Draft with { ChannelIds = [BotRuntimeHost.Geral] });
        (await IsMemberAsync(channel, bot.Principal)).Should().BeFalse("the new version no longer answers there");
    }

    [Fact]
    public async Task While_the_runtime_is_off_a_published_bot_joins_nothing()
    {
        var channel = await host.CreateChannelAsync("Private");
        host.Options.Enabled = false;
        var bot = await host.PublishBotAsync(new BotDraftBody { ChannelIds = [channel], AllowDms = false });
        (await IsMemberAsync(channel, bot.Principal)).Should().BeFalse("it answers nowhere, so nobody should see it among the members");

        host.Options.Enabled = true;
        var runId = await host.AskAsync(host.Admin, bot, "e agora?", channel);
        await host.WorkAsync();
        await StatusAsync(host.Admin, bot, runId, BotRunStates.Completed);
        (await IsMemberAsync(channel, bot.Principal)).Should().BeTrue();
    }

    [Fact]
    public async Task A_bot_someone_removed_is_back_even_when_it_was_published_with_the_runtime_off()
    {
        var channel = await host.CreateChannelAsync("Private");
        var bot = await host.PublishBotAsync(new BotDraftBody { ChannelIds = [channel], AllowDms = false });
        await host.OkAsync(host.Admin, HttpMethod.Delete, $"{Channels}/{channel}/members/{bot.Principal.Value}");
        host.Options.Enabled = false;
        await host.PublishAgainAsync(bot);
        host.Options.Enabled = true;

        (await OfferedAsync(channel)).Should().Contain(bot.Id);
        var runId = await host.AskAsync(host.Admin, bot, "voltou?", channel);
        await host.WorkAsync();
        await StatusAsync(host.Admin, bot, runId, BotRunStates.Completed);
    }

    [Fact]
    public async Task In_a_channel_of_topics_the_question_needs_one_and_the_answer_stays_in_it()
    {
        var channel = await host.CreateChannelAsync("Public", "Topics");
        var topic = await host.CreateTopicAsync(channel);
        var bot = await host.PublishBotAsync(new BotDraftBody { ChannelIds = [channel] });
        (await OfferedAsync(channel)).Should().Contain(bot.Id);

        var refused = await host.PostRunAsync(host.Alice, bot.Id, "pergunta solta", channel);
        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await refused.Content.ReadAsStringAsync()).Should().Contain(BotRuntimeErrors.TopicRequired);

        var line = $"linha do assunto {Guid.NewGuid():N}";
        await host.WriteAsync(host.Alice, $"topics/{topic}", line);
        var runId = await host.AskAsync(host.Alice, bot, "resuma este assunto", channel, topic);
        await host.WorkAsync();

        await StatusAsync(host.Alice, bot, runId, BotRunStates.Completed);
        host.Model.LastPrompt.Should().Contain(line);
        (await host.SaidByAsync(bot)).Should().ContainSingle().Which.ConversationId.Value.Should().Be(topic);

        var read = (await host.OkAsync(host.Alice, HttpMethod.Get, $"/api/v1/topics/{topic}/messages")).AsArray();
        read.Select(message => message!["authorIsBot"]!.GetValue<bool>()).Should()
            .Equal([false, true], "whoever reads the topic has to see which line a bot wrote");
    }

    [Fact]
    public async Task The_model_cannot_call_people()
    {
        host.Model.Answers($"Fale com {MentionTokens.UserBodyToken(SeedData.BobUserId)}, ou com {MentionTokens.HereBodyToken}.");
        var bot = await host.PublishBotAsync();
        await host.AskAsync(host.Alice, bot, "quem cuida disso?");
        await host.WorkAsync();

        var said = (await host.SaidByAsync(bot)).Should().ContainSingle().Subject;
        MentionTokens.ParseBody(said.Body).Select(x => x.UserId).Should()
            .Equal([SeedData.AliceUserId], "the only name in it is the one of who asked, and the bot wrote it");
        said.Body.Should().EndWith("Fale com @usuário, ou com @aqui.");
    }

    [Fact]
    public async Task A_mention_is_answered_in_reply_to_it()
    {
        host.Model.Answers("São 30 dias.");
        var bot = await host.PublishBotAsync();
        var question = await host.MentionAsync(host.Alice, bot, "quantos dias de férias eu tenho?");
        await host.DeliverAsync();
        await host.DeliverAsync();
        await host.WorkAsync();

        var said = (await host.SaidByAsync(bot)).Should().ContainSingle().Subject;
        said.ReplyToMessageId!.Value.Value.Should().Be(question);
        said.Body.Should().Be("São 30 dias.", "the question is right above it");
        host.Model.LastPrompt.Should().Contain("<question>quantos dias de férias eu tenho?</question>")
            .And.NotContain("<conversation>", "in a channel the bot gets only what was said to it");
        var run = (await host.RunsAsync(bot)).Should().ContainSingle().Subject;
        (run.Trigger, run.ActorUserId, run.TriggerMessageId).Should().Be((BotRuntimeTriggers.Mention, SeedData.AliceUserId, (Guid?)question));
    }

    [Fact]
    public async Task Calling_the_bot_in_reply_to_a_message_shows_it_that_message()
    {
        var bot = await host.PublishBotAsync();
        var line = $"o prazo mudou {Guid.NewGuid():N}";
        var target = await host.WriteAsync(host.Bob, $"channels/{BotRuntimeHost.Geral}", line);
        await host.WriteAsync(host.Alice, $"channels/{BotRuntimeHost.Geral}", MentionTokens.UserBodyToken(bot.Principal), replyTo: target);
        await host.DeliverAsync();
        await host.WorkAsync();

        host.Model.LastPrompt.Should().Contain($"someone: {line}").And.Contain($"<question>@{bot.Draft.Name}</question>");
    }

    [Fact]
    public async Task A_mention_inside_a_thread_or_a_topic_is_answered_there()
    {
        var channel = await host.CreateChannelAsync("Public", "Topics");
        var topic = await host.CreateTopicAsync(channel);
        var bot = await host.PublishBotAsync(new BotDraftBody { ChannelIds = [channel, BotRuntimeHost.Geral] });
        var thread = await host.OpenThreadAsync(
            host.Alice, BotRuntimeHost.Geral, await host.WriteAsync(host.Alice, $"channels/{BotRuntimeHost.Geral}", "abre a conversa"));

        await host.MentionAsync(host.Alice, bot, "na conversa?", $"threads/{thread}");
        await host.MentionAsync(host.Alice, bot, "no tópico?", $"topics/{topic}");
        await host.DeliverAsync();
        await host.WorkAsync();

        var said = await host.SaidByAsync(bot);
        said.Select(x => x.ConversationId.Value).Should().BeEquivalentTo([thread, topic]);
        said.Single(x => x.ConversationId.Value == topic).Body
            .Should().StartWith($"> <@{SeedData.AliceUserId.Value}> no tópico?", "a topic has no replies, so the answer quotes the question");
    }

    [Fact]
    public async Task Everything_written_to_the_bot_in_a_direct_conversation_is_a_question()
    {
        var bot = await host.PublishBotAsync(new BotDraftBody { ChannelIds = [], AllowDms = true });
        var direct = await host.OpenDirectAsync(host.Alice, bot.Principal);
        host.Model.Answers("Oi, Alice.");
        await host.WriteAsync(host.Alice, $"channels/{direct}", "olá");
        await host.DeliverAsync();
        await host.WorkAsync();
        await host.WriteAsync(host.Alice, $"channels/{direct}", "e o que eu disse antes?");
        await host.DeliverAsync();
        await host.WorkAsync();

        (await host.SaidByAsync(bot)).Should().HaveCount(2).And.OnlyContain(x => x.ConversationId.Value == direct);
        host.Model.LastPrompt.Should().Contain("asker: olá").And.Contain("you: Oi, Alice.")
            .And.Contain("<question>e o que eu disse antes?</question>");

        await host.DeliverAsync();
        await host.WorkAsync();
        host.Model.Calls.Should().Be(2, "what the bot writes is never a question for it");
    }

    [Fact]
    public async Task Only_a_person_calling_the_bot_by_name_is_a_question()
    {
        var bot = await host.PublishBotAsync();
        var elsewhere = await host.PublishBotAsync(new BotDraftBody { ChannelIds = [await host.CreateChannelAsync("Public")], AllowDms = false });
        await host.WriteAsync(host.Admin, $"channels/{BotRuntimeHost.Geral}", "<@channel> bom dia");
        await host.WriteAsync(host.Alice, $"channels/{BotRuntimeHost.Geral}", $"o {bot.Draft.Name} é bom, @{bot.Draft.Name}");
        await host.MentionAsync(host.Alice, elsewhere, "você não responde neste canal");
        var question = await host.MentionAsync(host.Alice, bot, "esta é a única pergunta");
        await host.OkAsync(host.Alice, HttpMethod.Post, $"/api/v1/workspaces/{BotRuntimeHost.Workspace}/messages/{question}/forward",
            new { targetChannelId = BotRuntimeHost.Geral, targetChannelIds = new[] { BotRuntimeHost.Geral }, idempotencyKey = $"fw-{Guid.NewGuid():N}" });
        await host.DeliverAsync();

        (await host.RunsAsync(bot)).Should().ContainSingle().Which.TriggerMessageId.Should().Be(question);
        (await host.RunsAsync(elsewhere)).Should().BeEmpty();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Deleting_or_moving_the_question_cancels_it(bool moves)
    {
        var bot = await host.PublishBotAsync();
        var question = await host.MentionAsync(host.Alice, bot, "esquece");
        await host.DeliverAsync();
        var path = $"/api/v1/channels/{BotRuntimeHost.Geral}/messages/{question}";
        if (moves)
        {
            await host.OkAsync(host.Admin, HttpMethod.Post, $"{path}/move",
                new { idempotencyKey = $"mv-{Guid.NewGuid():N}", targetChannelId = await host.CreateChannelAsync("Private"), leaveTombstone = true, scope = "message" });
        }
        else
        {
            await host.OkAsync(host.Alice, HttpMethod.Delete, path);
        }

        await host.WorkAsync();

        (await host.RunsAsync(bot)).Should().ContainSingle().Which.Status.Should().Be(BotRunStates.Cancelled);
        host.Model.Calls.Should().Be(0);
        (await host.SaidByAsync(bot)).Should().BeEmpty();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Whoever_gave_up_on_the_question_hears_no_more_of_it(bool deletes)
    {
        host.Options.MaxAttempts = 1;
        var bot = await host.PublishBotAsync();
        var question = await host.MentionAsync(host.Alice, bot, "deixa pra lá");
        await host.DeliverAsync();
        host.Model.Reply = async _ =>
        {
            // The person gives up while the last attempt is failing.
            if (deletes)
            {
                await host.OkAsync(host.Alice, HttpMethod.Delete, $"/api/v1/channels/{BotRuntimeHost.Geral}/messages/{question}");
            }
            else
            {
                await host.CancelAsync(host.Alice, bot, (await host.RunsAsync(bot)).Single().Id);
            }

            throw new HttpRequestException("provider down");
        };
        await host.WorkAsync();

        (await host.SaidByAsync(bot)).Should().BeEmpty();
        (await host.RunsAsync(bot)).Should().ContainSingle().Which.Status.Should().Be(deletes ? BotRunStates.Failed : BotRunStates.Cancelled);
    }

    [Fact]
    public async Task A_question_written_in_the_conversation_always_gets_a_word_back()
    {
        host.Options.MaxActiveRunsPerUser = 1;
        host.Options.MaxAttempts = 1;
        host.Model.Reply = _ => throw new HttpRequestException("provider down");
        var bot = await host.PublishBotAsync();
        var first = await host.MentionAsync(host.Alice, bot, "primeira");
        var second = await host.MentionAsync(host.Alice, bot, "segunda");
        await host.MentionAsync(host.Alice, bot, "terceira");
        await host.DeliverAsync();
        await host.WorkAsync();
        await host.WorkAsync();

        var said = await host.SaidByAsync(bot);
        said.Should().HaveCount(2, "one notice of being busy is enough");
        said.Single(x => x.ReplyToMessageId!.Value.Value == first).Body.Should().Be(BotMessageCopy.Failure(null, BotRuntimeErrors.ProviderUnavailable));
        said.Single(x => x.ReplyToMessageId!.Value.Value == second).Body.Should().Be(BotMessageCopy.Failure(null, BotRuntimeErrors.Concurrency));
    }

    private async Task<Guid[]> OfferedAsync(Guid channel)
    {
        var url = $"/api/v1/workspaces/{BotRuntimeHost.Workspace}/ai/bots?channelId={channel}";
        return (await host.OkAsync(host.Admin, HttpMethod.Get, url)).AsArray().Select(x => x!["id"]!.GetValue<Guid>()).ToArray();
    }

    private async Task<bool> IsMemberAsync(Guid channel, UserId user)
    {
        await using var db = host.Db();
        return await db.ChannelMembers.IgnoreQueryFilters()
            .AnyAsync(x => x.ChannelId == new ChannelId(channel) && x.UserId == user && x.LeftAt == null);
    }

    private async Task StatusAsync(HttpClient who, PublishedBot bot, Guid runId, string status)
    {
        var state = await host.StateAsync(who, bot, runId);
        state["status"]!.GetValue<string>().Should().Be(status, state.ToJsonString());
    }
}
