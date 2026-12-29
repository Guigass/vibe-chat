import { signal } from '@angular/core';
import { ui } from '../../../core/i18n/strings';

type Send = (threadId: string, messageId: string, idempotencyKey: string) => Promise<void>;

/** Sends a reply to the channel of the thread and says how it went. */
export class ThreadShare {
  readonly notice = signal<string | null>(null);
  private readonly keys = new Map<string, string>();

  constructor(private readonly send: Send) {}

  /** The key lasts until the send works: trying again after a lost answer must not post twice. */
  async share(threadId: string, messageId: string): Promise<void> {
    const key = this.keys.get(messageId) ?? `share-${crypto.randomUUID()}`;
    this.keys.set(messageId, key);
    try {
      await this.send(threadId, messageId, key);
      this.keys.delete(messageId);
      this.notice.set(ui.threadSharedToChannel);
    } catch {
      this.notice.set(ui.threadShareError);
    }
    setTimeout(() => this.notice.set(null), 4000);
  }
}
