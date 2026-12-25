using Microsoft.EntityFrameworkCore;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.Messaging;
using VibeChat.SharedKernel;

namespace VibeChat.Infrastructure.Ai;

/// <summary>What the bot says, written as the bot through the same writer people use (idempotency, sequence, outbox).</summary>
public sealed class BotRuntimeMessenger(VibeChatDbContext db, ITenantContext tenant, BotRuntimeAccess access, IMessageWriter messages)
{
    public async Task AnswerAsync(
        BotConversationRun run, UserId principal, string answer, IReadOnlyList<BotCitation> cited, CancellationToken ct)
    {
        // A question asked in the panel, or answered inside a topic (which has no replies), is not next to the answer: quote it.
        var quoted = run.Trigger == BotRuntimeTriggers.Ask || ReplyTo(run) is null;
        var question = quoted
            ? MentionTokens.FormatPlainText(run.Question, await NamesAsync(run.Question, ct))
            : null;

        // The model cannot call people: a mention it writes, or one inside a title or a tool name, is only text.
        var body = BotMessageCopy.Answer(
            await LocaleAsync(run, ct),
            MentionTokens.FormatPlainText(answer),
            cited.Select(x => x with { Title = MentionTokens.FormatPlainText(x.Title) }).ToArray(),
            run.ToolsUsed.Select(x => MentionTokens.FormatPlainText(x)).ToArray(),
            quoted ? MentionTokens.UserBodyToken(run.ActorUserId) : null,
            question);
        await SendAsync(run, principal, run.ResultMessageId ?? run.Id, BotRuntimePolicies.MessageKey(run.Id), body, ct);
    }

    /// <summary>A short word from the bot about a question written in the conversation: it waits for approval, or there is no answer.</summary>
    public async Task NoticeAsync(BotConversationRun run, UserId principal, string kind, Func<string?, string> text, CancellationToken ct)
    {
        var (id, key) = BotRuntimePolicies.NoticeKey(run.Id, kind);
        var body = text(await LocaleAsync(run, ct));
        if (ReplyTo(run) is null)
        {
            body = $"{BotMessageCopy.Quote(MentionTokens.UserBodyToken(run.ActorUserId), MentionTokens.FormatPlainText(run.Question))}\n\n{body}";
        }

        await SendAsync(run, principal, id, key, body, ct);
    }

    private async Task SendAsync(BotConversationRun run, UserId principal, Guid messageId, string key, string body, CancellationToken ct)
    {
        await access.JoinAsync(run.TenantId, run.ChannelId, principal, ct);
        var previous = tenant.UserId;
        try
        {
            await messages.SendAsync(
                new SendMessageCommand(
                    run.TenantId,
                    principal,
                    run.ChannelId,
                    new MessageId(messageId),
                    key,
                    body,
                    ReplyTo(run),
                    run.ThreadId,
                    null,
                    AuthorIsBot: true,
                    TopicId: run.TopicId),
                ct);
        }
        finally
        {
            tenant.SetTenant(run.TenantId);
            tenant.SetUser(previous);
        }
    }

    private static MessageId? ReplyTo(BotConversationRun run) =>
        run.TopicId is null && run.TriggerMessageId is { } trigger ? new MessageId(trigger) : null;

    private async Task<string?> LocaleAsync(BotConversationRun run, CancellationToken ct) =>
        await db.UserProfiles.AsNoTracking().Where(x => x.Id == run.ActorUserId).Select(x => x.Locale).FirstOrDefaultAsync(ct);

    private async Task<Dictionary<UserId, string>> NamesAsync(string text, CancellationToken ct)
    {
        var ids = MentionTokens.ParseBody(text).Where(x => x.UserId is not null).Select(x => x.UserId!.Value).Distinct().ToArray();
        return ids.Length == 0
            ? []
            : await db.UserProfiles.AsNoTracking().Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.DisplayName, ct);
    }
}
