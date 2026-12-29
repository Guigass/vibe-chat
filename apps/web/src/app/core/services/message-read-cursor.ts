interface ReadMark {
  channelId: string;
  seq: number;
}

function furthest(mark: ReadMark | null, channelId: string, seq: number): ReadMark {
  return { channelId, seq: mark?.channelId === channelId ? Math.max(mark.seq, seq) : seq };
}

/** Debounced read-cursor persistence (B-094). Same 1s coalesce as the store used to own. */
export class ReadCursorScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: ReadMark | null = null;
  /** Shown while the window had no focus: read only when the person is back. */
  private unfocused: ReadMark | null = null;

  constructor(private readonly persist: (channelId: string, seq: number) => Promise<void>) {}

  schedule(channelId: string, seq: number, allow: boolean): void {
    if (!allow) return;
    if (!channelId || seq <= 0) return;
    if (typeof document !== 'undefined' && !document.hasFocus()) {
      this.unfocused = furthest(this.unfocused, channelId, seq);
      return;
    }

    this.pending = furthest(this.pending, channelId, seq);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const next = this.pending;
      this.pending = null;
      this.timer = null;
      if (next) void this.persist(next.channelId, next.seq);
    }, 1000);
  }

  /** The window has the focus again. */
  resume(): void {
    const shown = this.unfocused;
    this.unfocused = null;
    if (shown) this.schedule(shown.channelId, shown.seq, true);
  }

  cancelPending(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pending = null;
  }

  flushPending(): void {
    const pending = this.pending;
    if (!pending) return;
    this.cancelPending();
    void this.persist(pending.channelId, pending.seq);
  }
}
