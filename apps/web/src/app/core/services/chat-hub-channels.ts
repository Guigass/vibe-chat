import { nextHubRetryDelayMs } from './chat-hub-reconnect';

export interface HubChannelHooks {
  /** Calls `JoinChannel`. Rejects when the API refuses it or the call fails. */
  invoke: (channelId: string) => Promise<void>;
  /** False while there is no open connection or no tenant. */
  canInvoke: () => boolean;
  /** Channels that were left out got in: what they missed has to be read again. */
  onRecovered: () => Promise<void>;
}

/** Asking again is useless without access. Any other failure passes: the hub quota, a server error. */
function isAccessDenied(error: unknown): boolean {
  return String(error).includes('Not authorized');
}

/**
 * Keeps this client in the SignalR group of every channel it wants to hear (BUG-042).
 *
 * A channel is pending until the API answers yes or no, and pending channels are asked for again
 * on their own. An answer only holds while the connection that got it is open.
 */
export class HubChannelMembership {
  private readonly wanted = new Set<string>();
  /** One set per connection: an answer that arrives after `reset` goes to the old one. */
  private answered = new Set<string>();
  private readonly asking = new Map<string, Promise<boolean>>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;

  constructor(private readonly hooks: HubChannelHooks) {}

  /**
   * Someone is opening this channel, so ask even after a yes: when a person leaves or is removed,
   * the API takes the connection out of the group and does not tell the client.
   */
  async join(channelId: string): Promise<void> {
    this.wanted.add(channelId);
    if (this.hooks.canInvoke() && !(await this.ask(channelId))) this.scheduleRetry();
  }

  /** Asks for the given channels that are still pending. */
  async joinMany(channelIds: readonly string[]): Promise<void> {
    await Promise.all(channelIds.filter((id) => !this.answered.has(id)).map((id) => this.join(id)));
  }

  /**
   * Asks for every pending channel, one at a time, and stops at the first one the API cannot
   * answer now. True when at least one got its answer.
   */
  async joinPending(): Promise<boolean> {
    this.cancelRetry();
    let progressed = false;
    for (const channelId of [...this.wanted]) {
      if (this.answered.has(channelId) || !this.wanted.has(channelId)) continue;
      if (!this.hooks.canInvoke()) return progressed;
      if (!(await this.ask(channelId))) {
        // To the end of the line: a channel that keeps failing must not hold the others.
        if (this.wanted.delete(channelId)) this.wanted.add(channelId);
        this.scheduleRetry();
        return progressed;
      }
      progressed = true;
    }
    this.retries = 0;
    return progressed;
  }

  forget(channelId: string): void {
    this.wanted.delete(channelId);
    this.answered.delete(channelId);
  }

  /** The connection is gone, and its groups went with it. */
  reset(): void {
    this.cancelRetry();
    this.retries = 0;
    this.answered = new Set();
  }

  /** Two callers share one call. False when the API could not answer now. */
  private ask(channelId: string): Promise<boolean> {
    const ongoing = this.asking.get(channelId);
    if (ongoing) return ongoing;
    const asked = this.invoke(channelId);
    this.asking.set(channelId, asked);
    return asked;
  }

  private async invoke(channelId: string): Promise<boolean> {
    const { answered } = this;
    let hasAnswer = true;
    try {
      await this.hooks.invoke(channelId);
    } catch (error) {
      hasAnswer = isAccessDenied(error);
    }
    this.asking.delete(channelId);
    if (hasAnswer && this.wanted.has(channelId)) answered.add(channelId);
    else answered.delete(channelId);
    return hasAnswer;
  }

  private scheduleRetry(): void {
    if (this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.retry();
    }, nextHubRetryDelayMs(this.retries++));
  }

  private cancelRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private async retry(): Promise<void> {
    if (await this.joinPending()) await this.hooks.onRecovered();
  }
}
