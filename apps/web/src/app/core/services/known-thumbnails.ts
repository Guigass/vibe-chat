import { ChatMessage, MessageAttachment } from '../../shared/models/chat.models';

type Thumbnail = Pick<MessageAttachment, 'thumbnailStatus' | 'width' | 'height' | 'pageCount'>;

const MAX_KNOWN = 500;

export function withThumbnail(attachment: MessageAttachment, thumbnail: Thumbnail): MessageAttachment {
  return {
    ...attachment,
    thumbnailStatus: thumbnail.thumbnailStatus,
    width: thumbnail.width ?? attachment.width,
    height: thumbnail.height ?? attachment.height,
    pageCount: thumbnail.pageCount ?? attachment.pageCount,
  };
}

/**
 * Thumbnails this client already heard about (BUG-034).
 *
 * AttachmentThumbnailReady goes out once and has no order against the messages
 * that carry the attachment: it can arrive before MessageCreated, or before an
 * HTTP response that was read while the thumbnail was Pending. Whatever is
 * known here completes the copies that arrive without a result.
 */
export class KnownThumbnails {
  private readonly known = new Map<string, Thumbnail>();

  remember(attachmentId: string, thumbnail: Thumbnail): void {
    const key = attachmentId.toLowerCase();
    this.known.delete(key);
    this.known.set(key, thumbnail);
    if (this.known.size > MAX_KNOWN) {
      this.known.delete(this.known.keys().next().value!);
    }
  }

  complete(message: ChatMessage): ChatMessage {
    let changed = false;
    const attachments = message.attachments?.map((attachment) => {
      if (attachment.thumbnailStatus === 'Ready' || attachment.thumbnailStatus === 'Failed') {
        this.remember(attachment.id, attachment);
        return attachment;
      }
      const thumbnail = this.known.get(attachment.id.toLowerCase());
      if (!thumbnail) return attachment;
      changed = true;
      return withThumbnail(attachment, thumbnail);
    });
    return changed ? { ...message, attachments } : message;
  }
}
