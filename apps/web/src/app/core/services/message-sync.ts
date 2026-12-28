import { ui } from '../i18n/strings';
import { MOVED_BODY } from '../../shared/messaging/message-history';
import { ChatMessage } from '../../shared/models/chat.models';
import { preferRicherPoll } from '../../shared/polls/poll-summary';

/** Case-insensitive GUID/string id compare (hub/API casing may differ). */
export function idsEqual(a: string | undefined | null, b: string | undefined | null): boolean {
  if (!a || !b) return false;
  return a.toLowerCase() === b.toLowerCase();
}

/** True when the message author is the signed-in user. */
export function isOwnAuthor(
  authorUserId: string | undefined | null,
  me: string | undefined | null,
): boolean {
  return idsEqual(authorUserId, me);
}

/**
 * Timeline order: sequence, then createdAt. A message has no sequence until the
 * server accepts it: on its way it goes last, where it will land, and a failed
 * one stays where it was. Never above the history (BUG-036).
 */
export function compareMessagesBySeq(a: ChatMessage, b: ChatMessage): number {
  return timelinePlace(a) - timelinePlace(b) || a.createdAt.localeCompare(b.createdAt);
}

function timelinePlace(message: ChatMessage): number {
  const seq = message.seq ?? 0;
  if (seq > 0) return seq;
  return message.failedAfterSeq === undefined
    ? Number.MAX_SAFE_INTEGER
    : message.failedAfterSeq + 0.5;
}

/** Highest persisted sequence for a channel (ignores optimistic/sending without seq). */
export function maxSeqForChannel(messages: readonly ChatMessage[], channelId: string): number {
  let max = 0;
  for (const message of messages) {
    if (message.channelId !== channelId) continue;
    const seq = message.seq ?? 0;
    if (seq > max) max = seq;
  }
  return max;
}

/** Lowest persisted sequence for a channel (ignores rows without seq). */
export function minSeqForChannel(messages: readonly ChatMessage[], channelId: string): number {
  let min = 0;
  for (const message of messages) {
    if (message.channelId !== channelId) continue;
    const seq = message.seq ?? 0;
    if (seq <= 0) continue;
    if (min === 0 || seq < min) min = seq;
  }
  return min;
}

/** True when an incoming seq skips ahead of the local contiguous tip. */
export function hasSeqGap(
  messages: readonly ChatMessage[],
  channelId: string,
  incomingSeq: number | undefined,
): boolean {
  if (incomingSeq == null || incomingSeq <= 0) return false;
  const localMax = maxSeqForChannel(messages, channelId);
  if (localMax <= 0) return false;
  return incomingSeq > localMax + 1;
}

/**
 * Match optimistic/local row to an incoming hub/HTTP message by id or clientMessageId.
 */
export function findMessageByCorrelators(
  messages: readonly ChatMessage[],
  incoming: Pick<ChatMessage, 'id' | 'clientMessageId'> & { authorUserId?: string },
): ChatMessage | undefined {
  return messages.find((m) => {
    const idMatch =
      idsEqual(m.id, incoming.id) ||
      idsEqual(m.clientMessageId, incoming.id) ||
      (!!incoming.clientMessageId &&
        (idsEqual(m.clientMessageId, incoming.clientMessageId) ||
          idsEqual(m.id, incoming.clientMessageId)));
    if (!idMatch) return false;
    if (m.authorUserId && incoming.authorUserId && !idsEqual(m.authorUserId, incoming.authorUserId)) {
      return false;
    }
    return true;
  });
}

/**
 * Upsert by id. Preserves clientMessageId / optimistic mine flags.
 * Prefer incoming body/edit/delete/reactions (history is source of truth).
 * Keys are compared case-insensitively.
 */
export function mergeMessagesById(
  current: readonly ChatMessage[],
  incoming: readonly ChatMessage[],
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const message of current) {
    byId.set(message.id.toLowerCase(), message);
  }

  for (const raw of incoming) {
    const key = raw.id.toLowerCase();
    const existing = byId.get(key);
    if (!existing) {
      byId.set(key, raw);
      continue;
    }

    byId.set(key, {
      ...existing,
      ...raw,
      id: existing.id,
      clientMessageId: existing.clientMessageId ?? raw.clientMessageId,
      // Incoming author wins; do not keep a stale mine:true from another sender.
      mine: raw.authorUserId ? raw.mine : existing.mine || raw.mine,
      status:
        raw.status === 'persisted' || existing.status === 'sending' || existing.status === 'failed'
          ? (raw.status ?? 'persisted')
          : (existing.status ?? raw.status ?? 'persisted'),
    });
  }

  return [...byId.values()];
}

/**
 * Reconcile a remote MessageCreated (or HTTP ack) into the local list without duplicating
 * an optimistic bubble that shares id / clientMessageId.
 */
export function upsertRemoteMessage(
  current: readonly ChatMessage[],
  incoming: ChatMessage,
): ChatMessage[] {
  const existing = findMessageByCorrelators(current, incoming);
  if (!existing) {
    return [...current, incoming];
  }

  return mergeMessagesById(current, [
    {
      ...incoming,
      id: existing.id,
      clientMessageId: existing.clientMessageId ?? incoming.clientMessageId,
      mine: incoming.authorUserId ? incoming.mine : existing.mine || incoming.mine,
      status: incoming.status ?? 'persisted',
      poll: preferRicherPoll(existing.poll, incoming.poll),
    },
  ]);
}

/** Overlap window so reconnect also refreshes recent edit/delete/reaction state. */
export function gapFillAfterSeq(localMaxSeq: number, overlap = 50): number {
  if (localMaxSeq <= 0) return 0;
  return Math.max(0, localMaxSeq - overlap);
}

/**
 * On a thread reply fan-out: locate the channel parent (by threadId and/or parentMessageId),
 * attach threadId if missing, and increment replyCount (BUG-009).
 */
export function bumpChannelParentForThreadReply(
  messages: readonly ChatMessage[],
  reply: {
    threadId: string;
    parentMessageId?: string | null;
    replyToMessageId?: string | null;
  },
): ChatMessage[] {
  const threadId = reply.threadId;
  const parentHint = reply.parentMessageId || reply.replyToMessageId || null;

  return messages.map((m) => {
    const isChannelMessage =
      !!m.channelId && (m.conversationId === m.channelId || !m.conversationId);
    if (!isChannelMessage) return m;

    const matchByThread = !!m.threadId && idsEqual(m.threadId, threadId);
    const matchByParentHint = !!parentHint && idsEqual(m.id, parentHint);
    if (!matchByThread && !matchByParentHint) return m;

    return {
      ...m,
      threadId: m.threadId ?? threadId,
      replyCount: (m.replyCount ?? 0) + 1,
    };
  });
}

/** Mark reply-quote previews as deleted when the cited message is soft-deleted. */
export function markReplyQuotesDeleted(
  messages: readonly ChatMessage[],
  deletedMessageId: string,
): ChatMessage[] {
  return messages.map((m) => {
    if (!m.replyTo || !idsEqual(m.replyTo.messageId, deletedMessageId)) return m;
    if (m.replyTo.deleted) return m;
    return {
      ...m,
      replyTo: {
        ...m.replyTo,
        preview: '',
        deleted: true,
      },
    };
  });
}

/** A reply keeps a piece of what it cites: when that is moved away, it shows the notice instead (BUG-054). */
export function markReplyQuotesMoved(
  messages: readonly ChatMessage[],
  movedMessageId: string,
): ChatMessage[] {
  return messages.map((m) =>
    m.replyTo && !m.replyTo.deleted && idsEqual(m.replyTo.messageId, movedMessageId)
      ? { ...m, replyTo: { ...m.replyTo, preview: MOVED_BODY } }
      : m,
  );
}

/** Deleted, or moved away with only the notice left behind. */
export function hasLeft(message: ChatMessage): boolean {
  return !!message.deletedAt || message.body === MOVED_BODY;
}

/** Own, saved and still in the channel. The notice of a move has the author of the message, but no text to edit. */
export function isOwnEditable(message: ChatMessage): boolean {
  return !!message.mine && message.status === 'persisted' && !hasLeft(message);
}

/** Plain-text preview for composer quote bar (max 140 chars). */
export function replyPreviewText(body: string, max = 140): string {
  if (body === MOVED_BODY) return ui.historyMoved;
  const flat = body.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1)}…`;
}
