using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.Conversations;
using VibeChat.Messaging;
using VibeChat.SharedKernel;

namespace VibeChat.Infrastructure.Ai;

/// <summary>
/// Turns a message into a question: a mention of a bot, or anything written in a direct conversation with one. Runs with the
/// outbox row, after real time, so sending a message never waits for it. The question is recorded in a transaction of its own:
/// what goes wrong here never touches the row.
/// </summary>
public sealed class BotRuntimeIntake(VibeChatDbContext db, IServiceScopeFactory scopes, IOptions<BotRuntimeOptions> options)
{
    /// <summary>In a direct conversation the lines before are the subject. In a channel the bot gets only what was said to it.</summary>
    private const int DirectContextMessages = 10;

    public async Task TryAcceptAsync(JsonObject payload, CancellationToken ct)
    {
        // Only a person's own words are a question. A forward, an import and what another bot writes say nothing about a person asking.
        if (!options.Value.Enabled
            || payload.Deserialize<Written>(BotRuntimePolicies.JsonOptions) is not { AuthorIsBot: false, E2ee: not true } message)
        {
            return;
        }

        foreach (var called in await CalledAsync(message, ct))
        {
            var request = new BotRunRequest(
                message.ChannelId,
                QuestionFor(called.Bot, message.Body ?? string.Empty),
                called.Direct ? Math.Min(DirectContextMessages, options.Value.MaxContextMessages) : 0,
                called.Direct ? BotRuntimeTriggers.Dm : BotRuntimeTriggers.Mention,
                message.MessageId,
                message.ThreadId is null && message.ConversationId != message.ChannelId ? message.ConversationId : null,
                message.ThreadId);
            await using var scope = scopes.CreateAsyncScope();

            // A refusal is not an error here: the bot does not answer in this conversation, or this message was already accepted.
            await scope.ServiceProvider.GetRequiredService<BotRuntimeService>()
                .CreateAsync(called.Workspace, new UserId(message.AuthorId), called.Bot.Id, request, message.MessageId.ToString("N"), ct);
        }
    }

    private async Task<IReadOnlyList<Called>> CalledAsync(Written message, CancellationToken ct)
    {
        var told = message.MentionedUserIds ?? [];
        var mentioned = MentionTokens.ParseBody(message.Body ?? string.Empty)
            .Where(x => x.UserId is { } id && told.Contains(id.Value))
            .Select(x => x.UserId!.Value)
            .Distinct()
            .ToArray();
        var channelId = new ChannelId(message.ChannelId);
        var rows = await (
            from bot in db.AiBotDefinitions.AsNoTracking()
            join workspace in db.Workspaces.AsNoTracking() on bot.WorkspaceId equals workspace.Id
            join channel in db.Channels.AsNoTracking() on bot.WorkspaceId equals channel.WorkspaceId
            where channel.Id == channelId && bot.Status == AiBotStatus.Published
            let direct = channel.Type == ChannelType.Direct
                && db.ChannelMembers.Any(x => x.ChannelId == channelId && x.UserId == bot.PrincipalUserId)
            where direct || mentioned.Contains(bot.PrincipalUserId)
            select new { bot, workspace, direct }).ToListAsync(ct);
        return rows.Select(x => new Called(x.bot, x.workspace, x.direct)).ToArray();
    }

    private string QuestionFor(AiBotDefinition bot, string body)
    {
        var text = body.Replace(MentionTokens.UserBodyToken(bot.PrincipalUserId), string.Empty, StringComparison.OrdinalIgnoreCase);
        var question = BotRuntimePolicies.Clip(text, options.Value.MaxQuestionChars);

        // Only the name, usually in reply to a message: the message it points at goes along as context.
        return question.Length > 0 ? question : $"@{bot.Name}";
    }

    private sealed record Written(
        Guid ChannelId,
        Guid ConversationId,
        Guid? ThreadId,
        Guid MessageId,
        Guid AuthorId,
        bool? AuthorIsBot,
        bool? E2ee,
        string? Body,
        Guid[]? MentionedUserIds);

    private sealed record Called(AiBotDefinition Bot, VibeChat.Tenancy.Workspace Workspace, bool Direct);
}
