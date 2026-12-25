using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.Conversations;
using VibeChat.Messaging;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

/// <summary>What a run may read: knowledge passages, the conversation up to the question and the version's skills.</summary>
public sealed class BotRuntimeSources(
    VibeChatDbContext db, BotKnowledgeService knowledge, IOptions<BotKnowledgeOptions> options, ILogger<BotRuntimeSources> logger)
{
    /// <summary>Only what the version was published with and is still granted: a source given to the draft is not for people yet.</summary>
    public async Task<IReadOnlyList<BotPassage>> RetrieveAsync(
        Workspace workspace, BotConversationRun run, AiBotVersion version, CancellationToken ct)
    {
        if (!options.Value.Enabled || version.KnowledgeGrantIds.Length == 0)
        {
            return [];
        }

        try
        {
            var query = BotRuntimePolicies.Clip(MentionTokens.FormatPlainText(run.Question), BotKnowledgePolicies.MaxQueryLength);
            var result = await knowledge.RetrieveAsync(workspace, run.BotId, query, version.KnowledgeGrantIds, ct);
            if (result.Error is not null || result.Body is null)
            {
                return [];
            }

            var json = JsonSerializer.SerializeToElement(result.Body);
            if (!json.TryGetProperty("citations", out var items) || items.ValueKind != JsonValueKind.Array)
            {
                return [];
            }

            var ids = items.EnumerateArray().Select(x => x.GetProperty("sourceId").GetGuid()).Distinct().ToArray();
            var titles = await db.BotKnowledgeSources.AsNoTracking()
                .Where(x => ids.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => x.Name, ct);
            return items.EnumerateArray()
                .Select((item, i) => new BotPassage(
                    new BotCitation(
                        item.GetProperty("sourceId").GetGuid(),
                        item.GetProperty("version").GetInt32(),
                        item.GetProperty("chunkId").GetGuid(),
                        titles.GetValueOrDefault(item.GetProperty("sourceId").GetGuid(), string.Empty),
                        i + 1),
                    item.GetProperty("excerpt").GetString() ?? string.Empty))
                .ToArray();
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Index trouble degrades to an answer without sources, never to a broken chat.
            logger.LogWarning("Bot run {RunId} retrieval unavailable: {Type}", run.Id, ex.GetType().Name);
            if (db.Database.CurrentTransaction is { } transaction)
            {
                await transaction.RollbackAsync(CancellationToken.None);
            }

            db.ChangeTracker.Clear();
            return [];
        }
    }

    /// <summary>
    /// The lines the asker shared, oldest first, never past the question and never what the asker cannot see.
    /// Nobody is named: the model learns only which lines are its own, the asker's or someone else's.
    /// </summary>
    public async Task<IReadOnlyList<string>> ConversationAsync(
        BotConversationRun run, AiBotDefinition bot, BotRunPlace place, CancellationToken ct)
    {
        var rows = new List<Line>();
        if (run.ContextMessages > 0)
        {
            var floor = await FloorAsync(run, place, ct);
            rows.AddRange((await db.Messages.AsNoTracking()
                .Where(x => x.ConversationId == place.ConversationId && x.DeletedAt == null
                    && x.Sequence > floor && x.Sequence <= run.ContextUntilSeq)
                .OrderByDescending(x => x.Sequence)
                .Take(run.ContextMessages)
                .Select(x => new Line(x.Id, x.AuthorId, x.Body))
                .ToListAsync(ct)).AsEnumerable().Reverse());
        }

        if (await RepliedToAsync(run, place, ct) is { } quoted && rows.All(x => x.Id != quoted.Id))
        {
            rows.Add(quoted);
        }

        return rows
            .Where(x => !string.IsNullOrWhiteSpace(x.Body))
            .Select(x => $"{Speaker(x.AuthorId, run, bot)}: {BotPrompts.OneLine(MentionTokens.FormatPlainText(x.Body))}")
            .ToArray();
    }

    public async Task<IReadOnlyList<string>> SkillsAsync(AiBotVersion version, CancellationToken ct)
    {
        if (version.SkillVersionIds.Length == 0)
        {
            return [];
        }

        var rows = await db.AiSkillVersions.AsNoTracking()
            .Where(x => version.SkillVersionIds.Contains(x.Id))
            .Select(x => new { x.Id, x.Instructions })
            .ToDictionaryAsync(x => x.Id, x => x.Instructions, ct);
        return version.SkillVersionIds.Select(id => rows.GetValueOrDefault(id, string.Empty)).ToArray();
    }

    /// <summary>Same rule as the message list: only a group direct message hides what came before the person joined.</summary>
    private async Task<long> FloorAsync(BotConversationRun run, BotRunPlace place, CancellationToken ct) =>
        place.Channel.Type == ChannelType.GroupDm && place.ConversationId == place.Channel.Id
            ? await db.ChannelMembers.AsNoTracking()
                .Where(x => x.ChannelId == place.Channel.Id && x.UserId == run.ActorUserId && x.LeftAt == null)
                .Select(x => (long?)x.JoinedSeq)
                .FirstOrDefaultAsync(ct) ?? long.MaxValue
            : 0;

    /// <summary>Replying to a message while calling the bot is how a person points at it.</summary>
    private async Task<Line?> RepliedToAsync(BotConversationRun run, BotRunPlace place, CancellationToken ct)
    {
        if (run.TriggerMessageId is not { } trigger)
        {
            return null;
        }

        var target = await db.Messages.AsNoTracking()
            .Where(x => x.Id == new MessageId(trigger))
            .Select(x => x.ReplyToMessageId)
            .FirstOrDefaultAsync(ct);
        if (target is not { } id)
        {
            return null;
        }

        var floor = await FloorAsync(run, place, ct);
        return await db.Messages.AsNoTracking()
            .Where(x => x.Id == id && x.DeletedAt == null
                && ((x.ConversationId == place.ConversationId && x.Sequence > floor) || x.Id == place.ThreadParentId))
            .Select(x => new Line(x.Id, x.AuthorId, x.Body))
            .FirstOrDefaultAsync(ct);
    }

    private static string Speaker(UserId author, BotConversationRun run, AiBotDefinition bot) =>
        author == bot.PrincipalUserId ? "you" : author == run.ActorUserId ? "asker" : "someone";

    private sealed record Line(MessageId Id, UserId AuthorId, string Body);
}
