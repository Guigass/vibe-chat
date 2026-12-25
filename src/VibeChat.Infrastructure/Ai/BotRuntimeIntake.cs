using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.Conversations;
using VibeChat.Messaging;
using VibeChat.SharedKernel;

namespace VibeChat.Infrastructure.Ai;

/// <summary>
/// Turns a message into a question: a mention of a bot, or anything written in a direct conversation with one. Two steps of the
/// outbox, so sending a message never waits for it and a failure never loses the question. The row of the message leaves one more
/// row per bot it calls, saved together with it; each of those becomes a run, and is tried again until it does.
/// </summary>
public sealed class BotRuntimeIntake(VibeChatDbContext db, BotRuntimeService runs, IOptions<BotRuntimeOptions> options)
{
    /// <summary>Internal to the outbox: only ids, never the text, and nobody outside is told of it.</summary>
    public const string QuestionEvent = "ai.bot.question";

    /// <summary>In a direct conversation the lines before are the subject. In a channel the bot gets only what was said to it.</summary>
    private const int DirectContextMessages = 10;

    /// <summary>Adds what the message asks, for the caller to save with the row it comes from.</summary>
    public async Task EnqueueAsync(OutboxMessage delivered, JsonObject payload, CancellationToken ct)
    {
        // Only a person's own words are a question. A forward, an import and what another bot writes say nothing about a person asking.
        if (!options.Value.Enabled
            || payload.Deserialize<Written>(BotRuntimePolicies.JsonOptions) is not { AuthorIsBot: false, E2ee: not true } message)
        {
            return;
        }

        foreach (var (botId, direct) in await CalledAsync(message, ct))
        {
            var asked = new Asked(
                botId, message.ChannelId, message.ConversationId, message.ThreadId, message.MessageId, message.AuthorId, direct);
            db.OutboxMessages.Add(new OutboxMessage
            {
                TenantId = delivered.TenantId,
                Type = QuestionEvent,
                OccurredAt = delivered.OccurredAt,
                Payload = JsonSerializer.Serialize(asked, BotRuntimePolicies.JsonOptions)
            });
        }
    }

    /// <summary>
    /// Adds the run of one question, for the caller to save with the row it comes from. A refusal is not an error here: the bot does
    /// not answer in this conversation, the message was already accepted, or it is gone.
    /// </summary>
    public async Task AcceptAsync(string payload, CancellationToken ct)
    {
        var asked = JsonSerializer.Deserialize<Asked>(payload, BotRuntimePolicies.JsonOptions)
            ?? throw new InvalidOperationException("Invalid bot question payload");
        var called = await (
            from bot in db.AiBotDefinitions.AsNoTracking()
            join workspace in db.Workspaces.AsNoTracking() on bot.WorkspaceId equals workspace.Id
            where bot.Id == asked.BotId
            select new { bot, workspace }).FirstOrDefaultAsync(ct);
        var body = await db.Messages.AsNoTracking()
            .Where(x => x.Id == new MessageId(asked.MessageId) && x.DeletedAt == null)
            .Select(x => x.Body)
            .FirstOrDefaultAsync(ct);
        if (called is null || body is null)
        {
            return;
        }

        var request = new BotRunRequest(
            asked.ChannelId,
            QuestionFor(called.bot, body),
            asked.Direct ? Math.Min(DirectContextMessages, options.Value.MaxContextMessages) : 0,
            asked.Direct ? BotRuntimeTriggers.Dm : BotRuntimeTriggers.Mention,
            asked.MessageId,
            asked.ThreadId is null && asked.ConversationId != asked.ChannelId ? asked.ConversationId : null,
            asked.ThreadId);
        await runs.AcceptAsync(called.workspace, new UserId(asked.AuthorId), asked.BotId, request, asked.MessageId.ToString("N"), ct);
    }

    private async Task<IReadOnlyList<(Guid BotId, bool Direct)>> CalledAsync(Written message, CancellationToken ct)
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
            join channel in db.Channels.AsNoTracking() on bot.WorkspaceId equals channel.WorkspaceId
            where channel.Id == channelId && bot.Status == AiBotStatus.Published
            let direct = channel.Type == ChannelType.Direct
                && db.ChannelMembers.Any(x => x.ChannelId == channelId && x.UserId == bot.PrincipalUserId)
            where direct || mentioned.Contains(bot.PrincipalUserId)
            select new { bot.Id, direct }).ToListAsync(ct);
        return rows.Select(x => (x.Id, x.direct)).ToArray();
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

    private sealed record Asked(
        Guid BotId, Guid ChannelId, Guid ConversationId, Guid? ThreadId, Guid MessageId, Guid AuthorId, bool Direct);
}
