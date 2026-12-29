/** True when the API refused a hub call because the per-user quota is spent (BUG-042). */
export function isHubRateLimited(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return message.includes('Rate limit exceeded');
}

export interface HubChannelHooks {
  /** Invokes `JoinChannel` for one channel; rejects when the API refuses. */
  invoke: (channelId: string) => Promise<void>;
  /** False while there is no connected hub or tenant. */
  canInvoke: () => boolean;
  /** Called after channels refused by the quota were finally accepted (gap-fill hook). */
  onRecovered: () => void | Promise<void>;
  /** Delay before the next retry, by consecutive refusal count. */
  retryDelayMs?: (attempt: number) => number;
}

/** 5s, 10s, 15s … capped at 30s: the API quota renews every minute. */
export function nextJoinRetryDelayMs(attempt: number): number {
  return Math.min(30_000, (Math.max(0, attempt) + 1) * 5_000);
}

/**
 * Tracks which channels the client wants (every visited channel) and which ones the
 * API actually accepted. A channel refused by the hub quota stays wanted but
 * unconfirmed, and is retried until accepted, so live delivery recovers by itself.
 */
export class HubChannelMembership {
  private readonly wanted = new Set<string>();
  private readonly confirmed = new Set<string>();
  private readonly inflight = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;

  constructor(private readonly hooks: HubChannelHooks) {}

  isWanted(channelId: string): boolean {
    return this.wanted.has(channelId);
  }

  isConfirmed(channelId: string): boolean {
    return this.confirmed.has(channelId);
  }

  /** Marks the channel wanted and joins it now when possible. Quota refusals are retried. */
  async join(channelId: string): Promise<void> {
    this.wanted.add(channelId);
    if (!this.hooks.canInvoke()) return;
    if (this.confirmed.has(channelId) || this.inflight.has(channelId)) return;
    this.inflight.add(channelId);
    try {
      await this.hooks.invoke(channelId);
      if (this.wanted.has(channelId)) this.confirmed.add(channelId);
    } catch (error) {
      if (!isHubRateLimited(error)) throw error;
      this.scheduleRetry();
    } finally {
      this.inflight.delete(channelId);
    }
  }

  /** Joins every given channel the API has not accepted yet. */
  async joinMany(channelIds: readonly string[]): Promise<void> {
    const pending = channelIds.filter((id) => !this.confirmed.has(id));
    await Promise.all(pending.map((id) => this.join(id)));
  }

  /** Stops wanting the channel; returns whether the API had accepted it. */
  forget(channelId: string): boolean {
    this.wanted.delete(channelId);
    return this.confirmed.delete(channelId);
  }

  /** The connection was (re)established: server-side groups are gone, join them all again. */
  async rejoinAll(): Promise<void> {
    this.cancelTimer();
    this.confirmed.clear();
    this.attempt = 0;
    if (!this.hooks.canInvoke()) return;
    for (const channelId of [...this.wanted]) {
      try {
        await this.hooks.invoke(channelId);
        if (this.wanted.has(channelId)) this.confirmed.add(channelId);
      } catch (error) {
        if (isHubRateLimited(error)) {
          this.scheduleRetry();
          return;
        }
        // other refusals (e.g. lost access) are not retried here
      }
    }
  }

  dispose(): void {
    this.cancelTimer();
    this.confirmed.clear();
    this.attempt = 0;
  }

  private scheduleRetry(): void {
    if (this.timer) return;
    const delay = (this.hooks.retryDelayMs ?? nextJoinRetryDelayMs)(this.attempt);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.retryPending();
    }, delay);
  }

  private cancelTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private async retryPending(): Promise<void> {
    if (!this.hooks.canInvoke()) return;
    const pending = [...this.wanted].filter((id) => !this.confirmed.has(id));
    if (pending.length === 0) return;
    for (const channelId of pending) {
      try {
        await this.hooks.invoke(channelId);
        if (this.wanted.has(channelId)) this.confirmed.add(channelId);
      } catch (error) {
        if (isHubRateLimited(error)) {
          this.attempt += 1;
          this.scheduleRetry();
          return;
        }
      }
    }
    this.attempt = 0;
    try {
      await this.hooks.onRecovered();
    } catch {
      // stores handle their own errors
    }
  }
}
