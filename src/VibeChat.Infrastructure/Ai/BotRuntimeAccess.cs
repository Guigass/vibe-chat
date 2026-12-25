using Microsoft.EntityFrameworkCore;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.Conversations;
using VibeChat.SharedKernel;

namespace VibeChat.Infrastructure.Ai;

/// <summary>Where a run happens: the channel and, inside it, the conversation the bot reads and answers.</summary>
public sealed record BotRunPlace(Channel Channel, ChannelId ConversationId, MessageId? ThreadParentId);

public sealed record BotAccessResult(string? Error, BotRunPlace? Place);

/// <summary>
/// The only place that answers: may this person ask this bot here, and can the bot answer here?
/// It is asked when the question arrives, before each pass and right before the answer is published,
/// so nobody pays a model for an answer that could never be posted.
/// </summary>
public sealed class BotRuntimeAccess(
    VibeChatDbContext db,
    IChannelMembershipReader channels,
    IPermissionChecker permissions,
    IClock clock)
{
    public async Task<BotAccessResult> CheckAsync(
        AiBotDefinition bot,
        int versionNumber,
        UserId actor,
        ChannelId channelId,
        Guid? topicId,
        Guid? threadId,
        CancellationToken ct)
    {
        var channel = await db.Channels.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == channelId && x.WorkspaceId == bot.WorkspaceId, ct);
        if (channel is null
            || actor == bot.PrincipalUserId
            || !await channels.CanAccessAsync(bot.TenantId, channelId, actor, ct)
            || !await permissions.HasPermissionAsync(bot.TenantId, actor, Permissions.Message.Send, ct))
        {
            return Refuse(BotRuntimeErrors.ChannelDenied);
        }

        if (channel.Type == ChannelType.ConfidentialE2ee)
        {
            return Refuse(BotRuntimeErrors.Confidential);
        }

        var scoped = await db.AiBotChannelScopes.AsNoTracking()
            .AnyAsync(x => x.BotId == bot.Id && x.VersionNumber == versionNumber && x.ChannelId == channel.Id, ct);
        if (!scoped && !await InDirectMessageAsync(bot, versionNumber, channel, ct))
        {
            return Refuse(BotRuntimeErrors.ChannelDenied);
        }

        return await MaySpeakAsync(bot, channel, scoped, ct)
            ? await ConversationAsync(bot, channel, topicId, threadId, ct)
            : Refuse(BotRuntimeErrors.ReplyDenied);
    }

    /// <summary>
    /// Whether the panel should offer this bot in a channel. A missing topic is not a refusal: the person still has to open one.
    /// </summary>
    public async Task<bool> MayAskAsync(AiBotDefinition bot, UserId actor, ChannelId channelId, CancellationToken ct) =>
        bot.ActiveVersionNumber is { } version
        && (await CheckAsync(bot, version, actor, channelId, null, null, ct)).Error is null or BotRuntimeErrors.TopicRequired;

    /// <summary>
    /// Publishing a bot puts it in the private channels of its scope. One published before the runtime existed was never put
    /// there, so it joins when it first answers. Someone who removed it is respected: only a new publish brings it back.
    /// </summary>
    public Task JoinAsync(TenantId tenantId, ChannelId channelId, UserId principal, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            INSERT INTO conversations.channel_members ("Id", "TenantId", "ChannelId", "UserId", "JoinedAt", "JoinedSeq")
            SELECT {Guid.NewGuid()}, "TenantId", "Id", {principal.Value}, {clock.UtcNow}, 0
            FROM conversations.channels
            WHERE "TenantId" = {tenantId.Value} AND "Id" = {channelId.Value} AND "Type" = {nameof(ChannelType.Private)}
            ON CONFLICT ("ChannelId", "UserId") DO NOTHING
            """,
            ct);

    /// <summary>Same rule the message writer applies to the bot: membership in a private channel, permission in an announcement one.</summary>
    private async Task<bool> MaySpeakAsync(AiBotDefinition bot, Channel channel, bool scoped, CancellationToken ct)
    {
        if (scoped && channel.Type == ChannelType.Private)
        {
            return !await db.ChannelMembers.IgnoreQueryFilters().AsNoTracking().AnyAsync(
                x => x.TenantId == bot.TenantId && x.ChannelId == channel.Id && x.UserId == bot.PrincipalUserId && x.LeftAt != null, ct);
        }

        return await channels.CanAccessAsync(bot.TenantId, channel.Id, bot.PrincipalUserId, ct)
            && (channel.Type != ChannelType.Announcement
                || await permissions.HasPermissionAsync(bot.TenantId, bot.PrincipalUserId, Permissions.Announcement.Publish, ct));
    }

    private async Task<BotAccessResult> ConversationAsync(
        AiBotDefinition bot, Channel channel, Guid? topicId, Guid? threadId, CancellationToken ct)
    {
        if (threadId is { } thread)
        {
            var row = await db.MessageThreads.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == thread && x.ChannelId == channel.Id, ct);
            return row is null || topicId is not null
                ? Refuse(BotRuntimeErrors.Invalid)
                : new BotAccessResult(null, new BotRunPlace(channel, new ChannelId(row.Id), row.ParentMessageId));
        }

        if (channel.Layout != ChannelLayout.Topics)
        {
            return topicId is null
                ? new BotAccessResult(null, new BotRunPlace(channel, channel.Id, null))
                : Refuse(BotRuntimeErrors.Invalid);
        }

        if (topicId is null)
        {
            return Refuse(BotRuntimeErrors.TopicRequired);
        }

        var topic = await db.ChannelTopics.AsNoTracking().FirstOrDefaultAsync(x => x.Id == topicId && x.ChannelId == channel.Id, ct);
        if (topic is null)
        {
            return Refuse(BotRuntimeErrors.Invalid);
        }

        return topic.State == TopicState.Closed
            && !await permissions.HasPermissionAsync(bot.TenantId, bot.PrincipalUserId, Permissions.Conversation.TopicManage, ct)
                ? Refuse(BotRuntimeErrors.ReplyDenied)
                : new BotAccessResult(null, new BotRunPlace(channel, new ChannelId(topic.Id), null));
    }

    /// <summary>A bot that takes direct messages answers in the ones it is part of, never in someone else's.</summary>
    private async Task<bool> InDirectMessageAsync(AiBotDefinition bot, int versionNumber, Channel channel, CancellationToken ct) =>
        (channel.Type == ChannelType.Direct || channel.Type.IsGroupDirect())
        && await db.AiBotVersions.AsNoTracking()
            .AnyAsync(x => x.BotId == bot.Id && x.VersionNumber == versionNumber && x.AllowDms, ct)
        && await db.ChannelMembers.AsNoTracking()
            .AnyAsync(x => x.ChannelId == channel.Id && x.UserId == bot.PrincipalUserId && x.LeftAt == null, ct);

    private static BotAccessResult Refuse(string error) => new(error, null);
}
