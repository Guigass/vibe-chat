using VibeChat.BuildingBlocks;
using VibeChat.SharedKernel;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace VibeChat.Messaging;

public sealed class Message : AggregateRoot
{
    public MessageId Id { get; set; }
    public TenantId TenantId { get; set; }
    public ChannelId ConversationId { get; set; }
    public long Sequence { get; set; }
    public UserId AuthorId { get; set; }
    public string Body { get; set; } = string.Empty;
    public MessageId? ReplyToMessageId { get; set; }
    public MessageId? ForwardedFromMessageId { get; set; }
    public ChannelId? ForwardedFromChannelId { get; set; }
    public MessageId? MovedFromMessageId { get; set; }
    public ChannelId? MovedFromChannelId { get; set; }
    public MessageId? MovedToMessageId { get; set; }
    public ChannelId? MovedToChannelId { get; set; }
    public Guid? ThreadId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? EditedAt { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public UserId? DeletedBy { get; set; }

    public bool IsDeleted => DeletedAt is not null;

    /// <summary>
    /// Deleted, or moved to another channel. The row left behind is only a notice: files, link preview and
    /// earlier versions are not this channel's to show any more (ADR-018, ADR-029). Read it from here and
    /// not from <see cref="Body"/>, which the author can still edit.
    /// </summary>
    public bool ContentGone => DeletedAt is not null || MovedToMessageId is not null;
}

/// <summary>
/// Sub-conversation anchored on a parent channel message. Replies use ConversationId = Thread.Id for seq.
/// </summary>
public sealed class MessageThread : AggregateRoot
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public ChannelId ChannelId { get; set; }
    public MessageId ParentMessageId { get; set; }
    public UserId CreatedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class Reaction
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public MessageId MessageId { get; set; }
    public UserId UserId { get; set; }
    public string Emoji { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class PinnedMessage
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public ChannelId ChannelId { get; set; }
    public MessageId MessageId { get; set; }
    public UserId PinnedByUserId { get; set; }
    public DateTimeOffset PinnedAt { get; set; }
}

public static class PinPolicies
{
    public const int MaxPinnedPerChannel = 20;
}

/// <summary>Personal bookmark (B-093); not shared with the channel.</summary>
public sealed class SavedMessage
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public UserId UserId { get; set; }
    public MessageId MessageId { get; set; }
    public ChannelId ChannelId { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public static class SavedMessagePolicies
{
    public const int MaxNoteLength = 280;
    public const int DefaultPageSize = 30;
    public const int MaxPageSize = 100;
}

/// <summary>How a thread subscription (B-102) came to exist.</summary>
public enum ThreadSubscriptionSource
{
    Manual = 0,
    Author = 1,
    Reply = 2,
    Mention = 3
}

/// <summary>
/// Per-user "follow thread" relationship (B-102). Unread count is derived at read time from
/// <see cref="ConversationSequence"/> (current thread seq) minus <see cref="LastReadSeq"/> —
/// cheap and incremental, never an aggregation over messages.
/// </summary>
public sealed class ThreadSubscription
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public UserId UserId { get; set; }
    public Guid ThreadId { get; set; }
    public ChannelId ChannelId { get; set; }
    public ThreadSubscriptionSource Source { get; set; }
    public long LastReadSeq { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public static class ThreadSubscriptionPolicies
{
    public const int DefaultPageSize = 30;
    public const int MaxPageSize = 100;
}

/// <summary>Channel poll (B-096). Primary key is the host message id.</summary>
public sealed class Poll
{
    public MessageId MessageId { get; set; }
    public TenantId TenantId { get; set; }
    public ChannelId ChannelId { get; set; }
    public UserId CreatedByUserId { get; set; }
    public string Question { get; set; } = string.Empty;
    public bool AllowMultiple { get; set; }
    public bool Anonymous { get; set; }
    public DateTimeOffset? ClosesAt { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
}

public sealed class PollOption
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public MessageId PollId { get; set; }
    public string Text { get; set; } = string.Empty;
    public int Position { get; set; }
}

public sealed class PollVote
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public MessageId PollId { get; set; }
    public Guid OptionId { get; set; }
    public UserId UserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public static class PollPolicies
{
    public const int MinOptions = 2;
    public const int MaxOptions = 10;
    public const int MaxQuestionLength = 500;
    public const int MaxOptionLength = 100;

    public static string Normalize(string? value) => value?.Trim() ?? string.Empty;

    public static bool IsValidQuestion(string question) =>
        question.Length is >= 1 and <= MaxQuestionLength;

    public static bool IsValidOption(string text) =>
        text.Length is >= 1 and <= MaxOptionLength;

    public static bool IsValidOptionCount(int count) =>
        count is >= MinOptions and <= MaxOptions;
}

public sealed class PollClosedException : InvalidOperationException
{
    public PollClosedException() : base("PollClosed") { }
}

public sealed class PollNotFoundException : InvalidOperationException
{
    public PollNotFoundException() : base("PollNotFound") { }
}

/// <summary>
/// Announcement attached to a channel message (B-112). The message and seq stay the source of truth.
/// Acknowledgement is a read confirmation, not a legal signature.
/// </summary>
public sealed class Announcement
{
    public MessageId MessageId { get; set; }
    public TenantId TenantId { get; set; }
    public ChannelId ChannelId { get; set; }
    public UserId CreatedByUserId { get; set; }
    public bool RequiresAcknowledgement { get; set; }
    public DateTimeOffset? AcknowledgeBy { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class AnnouncementAcknowledgement
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public MessageId MessageId { get; set; }
    public ChannelId ChannelId { get; set; }
    public UserId UserId { get; set; }
    public DateTimeOffset AcknowledgedAt { get; set; }
}

public static class AnnouncementPolicies
{
    public const int MaxReportPageSize = 50;
    public const int DefaultReportPageSize = 30;
    public const int MaxPendingItems = 50;
    public const int BodyPreviewLength = 140;

    public static bool IsOpen(DateTimeOffset? closedAt, DateTimeOffset? acknowledgeBy, DateTimeOffset now) =>
        closedAt is null && (acknowledgeBy is null || acknowledgeBy > now);

    public static void ValidateRequest(bool requiresAcknowledgement, DateTimeOffset? acknowledgeBy, bool announcementChannel, DateTimeOffset now)
    {
        if ((requiresAcknowledgement || acknowledgeBy is not null) && !announcementChannel)
        {
            throw new ArgumentException("InvalidAnnouncementChannel");
        }

        if (acknowledgeBy is not null && !requiresAcknowledgement)
        {
            throw new ArgumentException("AcknowledgementDeadlineRequiresFlag");
        }

        if (acknowledgeBy is not null && acknowledgeBy <= now)
        {
            throw new ArgumentException("InvalidAcknowledgeBy");
        }
    }
}

public static class AnnouncementEvents
{
    public const string Published = "announcement.published";
    public const string Acknowledged = "announcement.acknowledged";
}

public sealed class AnnouncementClosedException : InvalidOperationException
{
    public AnnouncementClosedException() : base("AnnouncementClosed") { }
}

public sealed class AnnouncementNotFoundException : InvalidOperationException
{
    public AnnouncementNotFoundException() : base("AnnouncementNotFound") { }
}

public sealed class AnnouncementAcknowledgementNotRequiredException : InvalidOperationException
{
    public AnnouncementAcknowledgementNotRequiredException() : base("AnnouncementAcknowledgementNotRequired") { }
}

public static class SystemEventTokens
{
    public const string PinPrefix = "<system:pin:";
    public const string UnpinPrefix = "<system:unpin:";
    public const string MemberAddPrefix = "<system:member-add:";
    public const string MemberRemovePrefix = "<system:member-remove:";
    public const string MemberLeavePrefix = "<system:member-leave:";

    public static string PinBody(MessageId messageId) => $"{PinPrefix}{messageId.Value}>";

    public static string UnpinBody(MessageId messageId) => $"{UnpinPrefix}{messageId.Value}>";

    public static string MemberAddBody(Guid userId) => $"{MemberAddPrefix}{userId:D}>";

    public static string MemberRemoveBody(Guid userId) => $"{MemberRemovePrefix}{userId:D}>";

    public static string MemberLeaveBody(Guid userId) => $"{MemberLeavePrefix}{userId:D}>";

    public static bool TryParse(string body, out bool pinned, out Guid targetMessageId)
    {
        pinned = false;
        targetMessageId = Guid.Empty;
        if (string.IsNullOrEmpty(body))
        {
            return false;
        }

        if (body.StartsWith(PinPrefix, StringComparison.Ordinal) && body.EndsWith('>'))
        {
            var raw = body[PinPrefix.Length..^1];
            if (Guid.TryParse(raw, out targetMessageId) && targetMessageId != Guid.Empty)
            {
                pinned = true;
                return true;
            }
        }

        if (body.StartsWith(UnpinPrefix, StringComparison.Ordinal) && body.EndsWith('>'))
        {
            var raw = body[UnpinPrefix.Length..^1];
            if (Guid.TryParse(raw, out targetMessageId) && targetMessageId != Guid.Empty)
            {
                pinned = false;
                return true;
            }
        }

        return false;
    }
}

public enum MentionKind
{
    User = 0,
    Here = 1,
    Channel = 2
}

public sealed class MessageMention
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public MessageId MessageId { get; set; }
    public ChannelId ChannelId { get; set; }
    public UserId? MentionedUserId { get; set; }
    public MentionKind Kind { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class MentionAllForbiddenException : UnauthorizedAccessException
{
    public MentionAllForbiddenException() : base("MentionAllForbidden") { }
}

public static partial class MentionTokens
{
    public const string HereBodyToken = "<@here>";
    public const string ChannelBodyToken = "<@channel>";

    public static string UserBodyToken(UserId userId) => $"<@{userId.Value}>";

    public sealed record ParsedToken(MentionKind Kind, UserId? UserId, string BodyToken);

    public static IReadOnlyList<ParsedToken> ParseBody(string body)
    {
        if (string.IsNullOrEmpty(body))
        {
            return [];
        }

        var tokens = new List<ParsedToken>();
        foreach (Match match in UserTokenRegex().Matches(body))
        {
            var raw = match.Groups[1].Value;
            if (string.Equals(raw, "here", StringComparison.OrdinalIgnoreCase))
            {
                tokens.Add(new ParsedToken(MentionKind.Here, null, HereBodyToken));
                continue;
            }

            if (string.Equals(raw, "channel", StringComparison.OrdinalIgnoreCase))
            {
                tokens.Add(new ParsedToken(MentionKind.Channel, null, ChannelBodyToken));
                continue;
            }

            if (Guid.TryParse(raw, out var userId) && userId != Guid.Empty)
            {
                tokens.Add(new ParsedToken(MentionKind.User, new UserId(userId), UserBodyToken(new UserId(userId))));
            }
        }

        return tokens;
    }

    public static string FormatPlainText(string body, IReadOnlyDictionary<UserId, string>? displayNames = null)
    {
        if (string.IsNullOrEmpty(body))
        {
            return string.Empty;
        }

        return UserTokenRegex().Replace(body, match =>
        {
            var raw = match.Groups[1].Value;
            if (string.Equals(raw, "here", StringComparison.OrdinalIgnoreCase))
            {
                return "@aqui";
            }

            if (string.Equals(raw, "channel", StringComparison.OrdinalIgnoreCase))
            {
                return "@canal";
            }

            if (Guid.TryParse(raw, out var userId)
                && displayNames is not null
                && displayNames.TryGetValue(new UserId(userId), out var name)
                && !string.IsNullOrWhiteSpace(name))
            {
                return "@" + name.Trim();
            }

            return "@usuário";
        });
    }

    [GeneratedRegex(@"<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|here|channel)>", RegexOptions.CultureInvariant)]
    private static partial Regex UserTokenRegex();
}

/// <summary>
/// Validates Unicode emoji sequences for reactions (B-083). Accepts ZWJ chains, modifiers and flags.
/// </summary>
public static class EmojiValidator
{
    public const int MaxCodePoints = 8;

    public static bool IsValid(string? emoji)
    {
        if (string.IsNullOrWhiteSpace(emoji))
        {
            return false;
        }

        var value = emoji.Trim();
        if (value.Length == 0)
        {
            return false;
        }

        var runes = value.EnumerateRunes().ToArray();
        if (runes.Length == 0 || runes.Length > MaxCodePoints)
        {
            return false;
        }

        var hasEmoji = false;
        foreach (var rune in runes)
        {
            if (IsJoinerOrModifier(rune))
            {
                continue;
            }

            if (IsRegionalIndicator(rune))
            {
                hasEmoji = true;
                continue;
            }

            if (IsEmojiRune(rune))
            {
                hasEmoji = true;
                continue;
            }

            return false;
        }

        return hasEmoji;
    }

    private static bool IsJoinerOrModifier(Rune rune) =>
        rune.Value is 0x200D or 0xFE0F or 0xFE0E or 0x20E3
        || rune.Value is >= 0x1F3FB and <= 0x1F3FF;

    private static bool IsRegionalIndicator(Rune rune) =>
        rune.Value is >= 0x1F1E6 and <= 0x1F1FF;

    private static bool IsEmojiRune(Rune rune)
    {
        var category = Rune.GetUnicodeCategory(rune);
        if (category is UnicodeCategory.UppercaseLetter
            or UnicodeCategory.LowercaseLetter
            or UnicodeCategory.TitlecaseLetter
            or UnicodeCategory.ModifierLetter
            or UnicodeCategory.OtherLetter
            or UnicodeCategory.DecimalDigitNumber
            or UnicodeCategory.LetterNumber
            or UnicodeCategory.OtherNumber
            or UnicodeCategory.SpaceSeparator
            or UnicodeCategory.LineSeparator
            or UnicodeCategory.ParagraphSeparator
            or UnicodeCategory.DashPunctuation
            or UnicodeCategory.OpenPunctuation
            or UnicodeCategory.ClosePunctuation
            or UnicodeCategory.InitialQuotePunctuation
            or UnicodeCategory.FinalQuotePunctuation
            or UnicodeCategory.ConnectorPunctuation
            or UnicodeCategory.OtherPunctuation
            or UnicodeCategory.MathSymbol
            or UnicodeCategory.CurrencySymbol)
        {
            return false;
        }

        var value = rune.Value;
        return category is UnicodeCategory.OtherSymbol or UnicodeCategory.ModifierSymbol
            || value is >= 0x1F000 and <= 0x1FAFF
            or >= 0x2600 and <= 0x27BF
            or >= 0x2300 and <= 0x23FF;
    }
}

public sealed class ReadCursor
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public ChannelId ChannelId { get; set; }
    public UserId UserId { get; set; }
    public long LastReadSequence { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class ConversationSequence
{
    public TenantId TenantId { get; set; }
    public ChannelId ConversationId { get; set; }
    public long LastSequence { get; set; }
}

public sealed class IdempotencyEntry
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public string Key { get; set; } = string.Empty;
    public string RequestHash { get; set; } = string.Empty;
    public string ResultJson { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// Tenant-level soft-delete purge policy (B-047 / ADR-018).
/// Hard-delete only runs when process flag MessageRetention:Enabled=true AND this row is Enabled.
/// </summary>
public sealed class MessageRetentionSettings
{
    public const int DefaultRetentionDays = 90;
    public const int MinRetentionDays = 1;
    public const int MaxRetentionDays = 3650;

    public TenantId TenantId { get; set; }
    public bool Enabled { get; set; }
    public int RetentionDays { get; set; } = DefaultRetentionDays;
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed record MessageCreatedEvent(
    TenantId TenantId,
    ChannelId ChannelId,
    MessageId MessageId,
    long Sequence,
    UserId AuthorId,
    DateTimeOffset CreatedAt) : IntegrationEvent(TenantId);

public sealed record MessageMovedEvent(
    TenantId TenantId,
    ChannelId ChannelId,
    MessageId MessageId,
    long Sequence,
    DateTimeOffset MovedAt) : IntegrationEvent(TenantId);

public sealed record MessageEditedEvent(
    TenantId TenantId,
    ChannelId ChannelId,
    MessageId MessageId,
    long Sequence,
    DateTimeOffset EditedAt) : IntegrationEvent(TenantId);

public sealed record MessageDeletedEvent(
    TenantId TenantId,
    ChannelId ChannelId,
    MessageId MessageId,
    long Sequence,
    DateTimeOffset DeletedAt) : IntegrationEvent(TenantId);

public sealed record ReactionChangedEvent(
    TenantId TenantId,
    ChannelId ChannelId,
    MessageId MessageId,
    UserId UserId,
    string Emoji,
    bool Added) : IntegrationEvent(TenantId);

public sealed record PinChangedEvent(
    TenantId TenantId,
    ChannelId ChannelId,
    MessageId MessageId,
    UserId ByUserId,
    bool Pinned) : IntegrationEvent(TenantId);

public sealed record PollChangedEvent(
    TenantId TenantId,
    ChannelId ChannelId,
    MessageId PollId) : IntegrationEvent(TenantId);

public sealed record CreatePollCommand(
    TenantId TenantId,
    UserId UserId,
    ChannelId ChannelId,
    MessageId MessageId,
    string IdempotencyKey,
    string Question,
    IReadOnlyList<string> Options,
    bool AllowMultiple,
    bool Anonymous,
    DateTimeOffset? ClosesAt);

public sealed record CastPollVoteCommand(
    TenantId TenantId,
    UserId UserId,
    MessageId PollId,
    IReadOnlyList<Guid> OptionIds);

public interface IPollWriter
{
    Task<MessageSendResult> CreateAsync(CreatePollCommand command, CancellationToken cancellationToken);
    Task VoteAsync(CastPollVoteCommand command, CancellationToken cancellationToken);
    Task UnvoteAsync(TenantId tenantId, UserId userId, MessageId pollId, CancellationToken cancellationToken);
    Task CloseAsync(TenantId tenantId, UserId userId, MessageId pollId, bool asAdmin, CancellationToken cancellationToken);
}

/// <summary>
/// Source of <c>seq</c>. Both calls lock the conversation until the open transaction ends, so whatever is
/// slow, or can still refuse the message, belongs before them (BUG-037).
/// </summary>
public interface IConversationSequenceStore
{
    /// <summary>Next number of the conversation. It is only spent when the caller saves the message.</summary>
    Task<long> NextAsync(TenantId tenantId, ChannelId conversationId, CancellationToken cancellationToken);

    /// <summary>
    /// Locks several conversations at once, always in the same order. Call it before <see cref="NextAsync"/>
    /// when one transaction writes to more than one: locking one by one can deadlock with another writer.
    /// </summary>
    Task LockAsync(TenantId tenantId, IReadOnlyCollection<ChannelId> conversationIds, CancellationToken cancellationToken);
}

public interface IMessageWriter
{
    Task<MessageSendResult> SendAsync(SendMessageCommand command, CancellationToken cancellationToken);
    Task<ForwardMessageResult> ForwardAsync(ForwardMessageCommand command, CancellationToken cancellationToken);
}

public sealed record SendMessageCommand(
    TenantId TenantId,
    UserId UserId,
    ChannelId ChannelId,
    MessageId MessageId,
    string IdempotencyKey,
    string Body,
    MessageId? ReplyToMessageId,
    Guid? ThreadId,
    IReadOnlyList<Guid>? AttachmentIds = null,
    bool AuthorIsBot = false,
    bool RequiresAcknowledgement = false,
    DateTimeOffset? AcknowledgeBy = null,
    Guid? TopicId = null,
    MessagePluginCard? PluginCard = null);

public sealed record MessagePluginCard(string PluginId, string PluginName, DateTimeOffset ExpiresAt, string[] Actions);

public sealed record MessageSendResult(MessageId MessageId, long Sequence, DateTimeOffset CreatedAt, bool Idempotent);

public sealed record ForwardMessageCommand(
    TenantId TenantId,
    UserId UserId,
    WorkspaceId WorkspaceId,
    MessageId SourceMessageId,
    string IdempotencyKey,
    IReadOnlyList<ChannelId> TargetChannelIds,
    string? Comment);

public sealed record ForwardedMessageResult(
    MessageId MessageId,
    ChannelId ChannelId,
    long Sequence,
    DateTimeOffset CreatedAt);

public sealed record ForwardMessageResult(
    IReadOnlyList<ForwardedMessageResult> Messages,
    bool Idempotent);

public static class MessageForwardPolicies
{
    public const int MaxTargets = 5;
}

public static class MessageIdempotency
{
    /// <summary>
    /// The key of a forward counts for whoever sent it: the answer carries the forwarded text, and someone else could arrive
    /// with the same key (BUG-054). As a hash it also fits the column whatever the client sends.
    /// </summary>
    public static string ForwardKey(UserId userId, string idempotencyKey) =>
        "fwd:" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{userId.Value:N}:{idempotencyKey}")));

    public static string ComputeRequestHash(SendMessageCommand command)
    {
        var attachmentPart = command.AttachmentIds is { Count: > 0 }
            ? string.Join(',', command.AttachmentIds.OrderBy(x => x))
            : string.Empty;
        var ackBy = command.AcknowledgeBy?.UtcTicks.ToString(CultureInfo.InvariantCulture) ?? string.Empty;
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
            $"{command.MessageId}:{command.ChannelId}:{command.Body}:{command.ReplyToMessageId}:{command.ThreadId}:{attachmentPart}:{command.RequiresAcknowledgement}:{ackBy}")));
    }

    public static string ComputeForwardRequestHash(ForwardMessageCommand command)
    {
        var targets = string.Join(',', command.TargetChannelIds.Select(x => x.Value).OrderBy(x => x));
        var comment = MessageBodyPolicies.Normalize(command.Comment);
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
            $"{command.SourceMessageId}:{command.WorkspaceId}:{targets}:{comment}")));
    }
}

public static class MessageBodyPolicies
{
    public const int MaxLength = 8000;

    /// <summary>UTF-16 code units — matches JavaScript String.length and PostgreSQL varchar(n).</summary>
    public static int MeasureLength(string? body) => body?.Length ?? 0;

    public static string Normalize(string? body) => body?.Trim() ?? string.Empty;

    public static bool IsWithinLimit(string? body) => MeasureLength(body) <= MaxLength;

    public static bool IsEmpty(string? body) => string.IsNullOrWhiteSpace(body);

    public static object TooLongPayload() => new
    {
        error = "MessageBodyTooLong",
        message = "Message exceeds the 8000-character limit.",
        maxLength = MaxLength
    };
}

public enum LinkPreviewStatus
{
    Pending = 0,
    Ready = 1,
    Failed = 2,
    Blocked = 3
}

/// <summary>Cached Open Graph / oEmbed metadata for a URL within one tenant (B-091).</summary>
public sealed class LinkPreview
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public string UrlHash { get; set; } = string.Empty;
    public string Url { get; set; } = string.Empty;
    public string? Title { get; set; }
    public string? Description { get; set; }
    public string? SiteName { get; set; }
    public string? ImageKey { get; set; }
    public string? ImageContentType { get; set; }
    public DateTimeOffset FetchedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public LinkPreviewStatus Status { get; set; }
}

/// <summary>Junction message ↔ link preview; soft-removed when author dismisses the card.</summary>
public sealed class MessageLinkPreview
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public MessageId MessageId { get; set; }
    public ChannelId ChannelId { get; set; }
    public Guid LinkPreviewId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? RemovedAt { get; set; }
}

/// <summary>Per-tenant kill switch for link preview (admin). Env <c>LinkPreview:Enabled</c> is the process gate.</summary>
public sealed class TenantLinkPreviewSettings
{
    public TenantId TenantId { get; set; }
    public bool Enabled { get; set; } = true;
    public DateTimeOffset UpdatedAt { get; set; }
}

public static class LinkPreviewPolicies
{
    public const int CacheTtlDays = 7;
    public const int MaxRedirects = 3;
    public const int DefaultTimeoutMs = 8000;
    /// <summary>HTML cap — YouTube and similar place OG tags past 512 KB.</summary>
    public const int MaxHtmlBodyBytes = 1536 * 1024;
    /// <summary>Thumbnail download cap (SSRF budget).</summary>
    public const int MaxImageBodyBytes = 512 * 1024;
    public const int MaxTitleLength = 240;
    public const int MaxDescriptionLength = 480;
    public const int MaxSiteNameLength = 120;
    public const string UserAgent = "VibeChat-LinkPreview/1.0";

    private static readonly Regex HttpUrlRegex = new(
        @"https?://[^\s<>""')\]]+",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.Compiled);

    public static string? ExtractFirstUrl(string? body)
    {
        if (string.IsNullOrWhiteSpace(body))
        {
            return null;
        }

        var match = HttpUrlRegex.Match(body);
        if (!match.Success)
        {
            return null;
        }

        return NormalizeUrl(match.Value.TrimEnd('.', ',', ';', '!', '?', ')', ']'));
    }

    public static string? NormalizeUrl(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }

        if (!Uri.TryCreate(raw.Trim(), UriKind.Absolute, out var uri))
        {
            return null;
        }

        if (uri.Scheme is not ("http" or "https"))
        {
            return null;
        }

        if (string.IsNullOrWhiteSpace(uri.Host))
        {
            return null;
        }

        var builder = new UriBuilder(uri)
        {
            Fragment = string.Empty
        };
        return builder.Uri.AbsoluteUri;
    }

    public static string ComputeUrlHash(string normalizedUrl)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(normalizedUrl));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    public static string BuildImageKey(TenantId tenantId, Guid previewId) =>
        $"tenants/{tenantId.Value:N}/link-previews/{previewId:N}/image";

    public static string Truncate(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return string.Empty;
        }

        var trimmed = value.Trim();
        return trimmed.Length <= max ? trimmed : trimmed[..max];
    }

    public static bool IsBlockedIp(System.Net.IPAddress address)
    {
        if (System.Net.IPAddress.IsLoopback(address))
        {
            return true;
        }

        if (address.IsIPv6LinkLocal || address.IsIPv6SiteLocal || address.IsIPv6UniqueLocal || address.IsIPv6Teredo)
        {
            return true;
        }

        if (address.IsIPv4MappedToIPv6)
        {
            return IsBlockedIp(address.MapToIPv4());
        }

        if (address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork)
        {
            return false;
        }

        var bytes = address.GetAddressBytes();
        if (bytes[0] == 0 || bytes[0] == 10 || bytes[0] == 127)
        {
            return true;
        }

        if (bytes[0] == 100 && bytes[1] >= 64 && bytes[1] <= 127)
        {
            return true;
        }

        if (bytes[0] == 169 && bytes[1] == 254)
        {
            return true;
        }

        if (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31)
        {
            return true;
        }

        if (bytes[0] == 192 && bytes[1] == 168)
        {
            return true;
        }

        if (bytes[0] == 192 && bytes[1] == 0 && bytes[2] == 2)
        {
            return true;
        }

        if (bytes[0] >= 224)
        {
            return true;
        }

        return false;
    }

    public static bool TryParseHostAsIp(string host, out System.Net.IPAddress address) =>
        System.Net.IPAddress.TryParse(host, out address!);
}

/// <summary>B-113 statuses shared by scheduled sends and personal reminders.</summary>
public static class ScheduleStatuses
{
    public const string Pending = "Pending";
    public const string Claimed = "Claimed";
    public const string Sent = "Sent";
    public const string Delivered = "Delivered";
    public const string Cancelled = "Cancelled";
    public const string Failed = "Failed";
    public const string MembershipRevoked = "MembershipRevoked";

    public static bool IsOpen(string? status) =>
        status is Pending or Claimed;
}

public static class ReminderTargets
{
    public const string Time = "Time";
    public const string Message = "Message";
    public const string Thread = "Thread";
}

public static class ScheduleEventTypes
{
    public const string ScheduledMessageDue = "scheduled_message.due";
    public const string ReminderDue = "reminder.due";
}

/// <summary>Personal scheduled channel send (B-113). UTC instant plus the IANA zone the author chose.</summary>
public sealed class ScheduledMessage
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public UserId AuthorId { get; set; }
    public ChannelId ChannelId { get; set; }
    public Guid? ThreadId { get; set; }
    public MessageId? ReplyToMessageId { get; set; }
    public MessageId PlannedMessageId { get; set; }
    public string Body { get; set; } = string.Empty;
    public DateTimeOffset SendAtUtc { get; set; }
    public string TimeZone { get; set; } = "UTC";
    public string Status { get; set; } = ScheduleStatuses.Pending;
    public string ClientIdempotencyKey { get; set; } = string.Empty;
    public string SendIdempotencyKey { get; set; } = string.Empty;
    public MessageId? SentMessageId { get; set; }
    public int AttemptCount { get; set; }
    public DateTimeOffset? ClaimedAt { get; set; }
    public DateTimeOffset? NextAttemptAt { get; set; }
    public string? FailureCode { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>Personal reminder (B-113). Never shared with the channel.</summary>
public sealed class Reminder
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public UserId UserId { get; set; }
    public string TargetKind { get; set; } = ReminderTargets.Time;
    public ChannelId? ChannelId { get; set; }
    public MessageId? MessageId { get; set; }
    public Guid? ThreadId { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset RemindAtUtc { get; set; }
    public string TimeZone { get; set; } = "UTC";
    public string Status { get; set; } = ScheduleStatuses.Pending;
    public string ClientIdempotencyKey { get; set; } = string.Empty;
    public int AttemptCount { get; set; }
    public DateTimeOffset? ClaimedAt { get; set; }
    public DateTimeOffset? NextAttemptAt { get; set; }
    public string? FailureCode { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public static class SchedulePolicies
{
    public const int MaxNoteLength = 280;
    public const int MaxPendingPerUser = 100;
    public const int MaxTimeZoneLength = 64;
    public const int MaxIdempotencyKeyLength = 200;
    public const int MaxAttempts = 5;
    public const int DefaultPageSize = 30;
    public const int MaxPageSize = 100;
    public static readonly TimeSpan MaxHorizon = TimeSpan.FromDays(366);
    public static readonly TimeSpan ClaimLease = TimeSpan.FromMinutes(2);

    public static TimeSpan RetryDelay(int attemptCount) =>
        TimeSpan.FromSeconds(Math.Clamp(attemptCount, 1, MaxAttempts) * 15);
}

/// <summary>
/// Converts a wall-clock local time plus an IANA zone into one UTC instant.
/// Rejects offsets, gaps and ambiguous DST times so the stored instant is unique.
/// </summary>
public static class ScheduleTime
{
    private static readonly string[] LocalFormats = ["yyyy-MM-ddTHH:mm", "yyyy-MM-ddTHH:mm:ss"];

    public static bool TryToUtc(string? localDateTime, string? timeZoneId, out DateTimeOffset utc, out string errorCode)
    {
        utc = default;
        errorCode = "InvalidScheduleTime";
        if (string.IsNullOrWhiteSpace(localDateTime) || string.IsNullOrWhiteSpace(timeZoneId))
        {
            return false;
        }

        var zoneId = timeZoneId.Trim();
        if (zoneId.Length > SchedulePolicies.MaxTimeZoneLength || !TryFindZone(zoneId, out var zone))
        {
            errorCode = "InvalidTimeZone";
            return false;
        }

        var text = localDateTime.Trim();
        if (!DateTime.TryParseExact(text, LocalFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var local))
        {
            return false;
        }

        if (zone.IsInvalidTime(local))
        {
            errorCode = "InvalidLocalTime";
            return false;
        }

        if (zone.IsAmbiguousTime(local))
        {
            errorCode = "AmbiguousLocalTime";
            return false;
        }

        utc = new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(local, zone), TimeSpan.Zero);
        return true;
    }

    public static string? ValidateHorizon(DateTimeOffset utc, DateTimeOffset nowUtc)
    {
        if (utc <= nowUtc)
        {
            return "SendAtInPast";
        }

        if (utc - nowUtc > SchedulePolicies.MaxHorizon)
        {
            return "ScheduleTooFar";
        }

        return null;
    }

    public static bool TryFindZone(string timeZoneId, out TimeZoneInfo zone)
    {
        try
        {
            zone = TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
            return true;
        }
        catch (TimeZoneNotFoundException)
        {
            zone = TimeZoneInfo.Utc;
            return false;
        }
        catch (InvalidTimeZoneException)
        {
            zone = TimeZoneInfo.Utc;
            return false;
        }
    }
}

/// <summary>Push/in-app copy for B-113. Non-English locales other than <c>en</c> fall back to pt-BR.</summary>
public static class ScheduleNoticeCopy
{
    public static (string Title, string Body) Reminder(string? locale, string? note, bool hidePreview)
    {
        var en = IsEnglish(locale);
        var title = en ? "Reminder" : "Lembrete";
        if (hidePreview)
        {
            return (title, string.Empty);
        }

        var noteText = (note ?? string.Empty).Trim();
        return (title, noteText.Length == 0 ? title : noteText);
    }

    public static (string Title, string Body) ScheduledRevoked(string? locale)
    {
        var en = IsEnglish(locale);
        return en
            ? ("Scheduled message was not sent", "You no longer have access.")
            : ("Mensagem agendada não enviada", "Você não tem mais acesso.");
    }

    public static (string Title, string Body) ScheduledFailed(string? locale)
    {
        var en = IsEnglish(locale);
        return en
            ? ("Scheduled message failed", "The send could not be completed.")
            : ("Falha no envio agendado", "Não foi possível concluir o envio.");
    }

    private static bool IsEnglish(string? locale) =>
        locale is not null && locale.StartsWith("en", StringComparison.OrdinalIgnoreCase);
}
