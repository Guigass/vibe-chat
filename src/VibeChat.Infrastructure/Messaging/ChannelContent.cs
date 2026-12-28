using VibeChat.Files;
using VibeChat.Messaging;

namespace VibeChat.Infrastructure.Messaging;

/// <summary>
/// What someone in the channel can still open, for queries. Same rule as <see cref="Message.ContentGone"/>.
/// Audit, export, backup, retention and quarantine read the tables directly: they have to keep seeing the original.
/// </summary>
public static class ChannelContent
{
    public static IQueryable<Message> WithContent(this IQueryable<Message> messages) =>
        messages.Where(x => x.DeletedAt == null && x.MovedToMessageId == null);

    /// <summary>Files not sent yet, plus the ones on a message that still has its content.</summary>
    public static IQueryable<Attachment> OpenToMembers(this IQueryable<Attachment> attachments, VibeChatDbContext db) =>
        attachments.Where(x => x.MessageId == null || db.Messages.WithContent().Any(m => m.Id == x.MessageId));
}
