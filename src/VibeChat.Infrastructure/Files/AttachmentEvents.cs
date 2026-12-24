using System.Text.Json;
using VibeChat.BuildingBlocks;
using VibeChat.Files;

namespace VibeChat.Infrastructure;

/// <summary>What the outbox carries about the files of a message that is sent, forwarded or moved.</summary>
internal static class AttachmentEvents
{
    /// <summary>
    /// The <c>attachments</c> of MessageCreated and MessageMoved. The thumbnail is not here:
    /// <see cref="OutboxProcessor"/> reads it when it publishes.
    /// </summary>
    public static object[] Describe(IEnumerable<Attachment> attachments) =>
        [.. attachments.Select(x => new
        {
            id = x.Id,
            fileName = x.FileName,
            contentType = x.ContentType,
            sizeBytes = x.SizeBytes,
            kind = x.Kind.ToString(),
            durationMs = x.DurationMs,
            waveform = x.Waveform,
            status = x.Status.ToString(),
            scanStatus = x.ScanStatus?.ToString()
        })];

    /// <summary>
    /// The job of the original updates only the original (BUG-034, BUG-035). A copy made while the
    /// thumbnail is Pending needs its own job, or it stays Pending forever.
    /// </summary>
    public static void RequestThumbnails(IOutboxWriter outbox, IEnumerable<Attachment> copies)
    {
        foreach (var copy in copies.Where(x => x.ThumbnailStatus == ThumbnailStatus.Pending))
        {
            outbox.Add(new OutboxMessage
            {
                TenantId = copy.TenantId,
                Type = "files.attachment.ready",
                Payload = JsonSerializer.Serialize(new
                {
                    tenantId = copy.TenantId.Value,
                    channelId = copy.ChannelId.Value,
                    attachmentId = copy.Id,
                    fileName = copy.FileName,
                    contentType = copy.ContentType,
                    sizeBytes = copy.SizeBytes,
                    readyAt = copy.ReadyAt,
                    thumbnailStatus = copy.ThumbnailStatus.ToString()
                })
            });
        }
    }
}
