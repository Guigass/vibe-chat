import { ChatMessage, MessageAttachment } from '../../shared/models/chat.models';

type Thumbnail = Pick<MessageAttachment, 'thumbnailStatus' | 'width' | 'height' | 'pageCount'>;
type Scan = Pick<MessageAttachment, 'status' | 'scanStatus' | 'scanReason'>;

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

export function withScan(attachment: MessageAttachment, scan: Scan): MessageAttachment {
  return {
    ...attachment,
    status: scan.status,
    scanStatus: scan.scanStatus,
    scanReason: scan.scanReason ?? null,
  };
}

/**
 * Thumbnails and scan results this client already heard about (BUG-034, BUG-040).
 *
 * AttachmentThumbnailReady and AttachmentScanCompleted go out once and have no
 * order against the messages that carry the attachment: they can arrive before
 * MessageCreated, or before an HTTP response that was read while the result was
 * pending. Whatever is known here completes the copies that arrive without it.
 */
export class KnownAttachments {
  private readonly thumbnails = new Map<string, Thumbnail>();
  private readonly scans = new Map<string, Scan>();

  rememberThumbnail(attachmentId: string, thumbnail: Thumbnail): void {
    remember(this.thumbnails, attachmentId, thumbnail);
  }

  rememberScan(attachmentId: string, scan: Scan): void {
    remember(this.scans, attachmentId, scan);
  }

  complete(message: ChatMessage): ChatMessage {
    let changed = false;
    const attachments = message.attachments?.map((attachment) => {
      const completed = this.completeThumbnail(this.completeScan(attachment));
      changed ||= completed !== attachment;
      return completed;
    });
    return changed ? { ...message, attachments } : message;
  }

  private completeThumbnail(attachment: MessageAttachment): MessageAttachment {
    if (attachment.thumbnailStatus === 'Ready' || attachment.thumbnailStatus === 'Failed') {
      this.rememberThumbnail(attachment.id, attachment);
      return attachment;
    }
    const thumbnail = this.thumbnails.get(attachment.id.toLowerCase());
    return thumbnail ? withThumbnail(attachment, thumbnail) : attachment;
  }

  private completeScan(attachment: MessageAttachment): MessageAttachment {
    if (attachment.scanStatus !== 'PendingScan') return attachment;
    const scan = this.scans.get(attachment.id.toLowerCase());
    return scan ? withScan(attachment, scan) : attachment;
  }
}

function remember<T>(known: Map<string, T>, attachmentId: string, result: T): void {
  const key = attachmentId.toLowerCase();
  known.delete(key);
  known.set(key, result);
  if (known.size > MAX_KNOWN) {
    known.delete(known.keys().next().value!);
  }
}
