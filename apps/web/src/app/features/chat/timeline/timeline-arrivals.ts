import { ChatMessage } from '../../../shared/models/chat.models';

/**
 * Tells what just came in at the end of a conversation. The last row cannot
 * answer that: a message without a sequence (on its way, or failed) stays there
 * while others land above it (BUG-036). Older pages, edits and the server
 * confirming a message already on screen are not arrivals.
 */
export class TimelineArrivals {
  private count = 0;
  private lastSeq = 0;
  /** On screen, still without a sequence. */
  private waiting = new Set<string>();

  get empty(): boolean {
    return this.count === 0;
  }

  /** Another conversation: what it already shows did not just arrive. */
  open(list: readonly ChatMessage[]): void {
    this.lastSeq = 0;
    this.waiting.clear();
    this.take(list);
  }

  /** What came in since the last call. */
  take(list: readonly ChatMessage[]): ChatMessage[] {
    if (!list.length) this.lastSeq = 0;
    const arrivals =
      list.length > this.count
        ? list.filter((m) => !this.waiting.has(keyOf(m)) && (!m.seq || m.seq > this.lastSeq))
        : [];
    this.count = list.length;
    this.lastSeq = list.reduce((max, m) => Math.max(max, m.seq ?? 0), this.lastSeq);
    this.waiting = new Set(list.filter((m) => !m.seq).map(keyOf));
    return arrivals;
  }
}

/** The confirmation may bring another id; the one the client chose stays. */
function keyOf(message: ChatMessage): string {
  return message.clientMessageId ?? message.id;
}
