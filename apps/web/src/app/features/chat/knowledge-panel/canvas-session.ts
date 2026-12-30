import { Injectable, inject, signal } from '@angular/core';
import type { YTextEvent } from 'yjs';
import { ui } from '../../../core/i18n/strings';
import { CanvasApiService, CanvasPeer, CanvasSnapshot, CanvasState } from '../../../core/api/canvas-api.service';
import { errorText } from '../../../core/api/error-code';
import { BodyNote, SharedNotes } from '../../../core/services/shared-notes';
import { redraw } from './canvas-doc';
import { SharedLink, SharedScreen, SharedText } from './shared-text';

export type CanvasLink = 'online' | 'offline' | 'reconnecting';

const PULL_EVERY = 4_000;
/** A request that hangs would hold the ones after it for good: past this it failed, and the text goes again. */
const TIME_LIMIT = 15_000;
/** Some keyboards leave a word half made for as long as the person rests. The others are not held that long. */
const COMPOSING = 5_000;

/** The page edited together that is on screen. */
@Injectable({ providedIn: 'root' })
export class CanvasSession implements SharedScreen {
  private readonly api = inject(CanvasApiService);
  private shared: SharedText | null = null;
  /** The ones the person left. Those alive are still delivering what was written. */
  private left = new Set<SharedText>();
  private timer = 0;
  private cursor = 0;
  private workspace = '';
  private page = '';
  private generation = 0;
  /** The field where the text is written, while it is on screen. */
  field: HTMLTextAreaElement | null = null;
  /** When the keyboard last touched a letter still being made in the field. 0: there is none. */
  private composedAt = 0;

  readonly active = signal(false);
  readonly status = signal<CanvasLink>('online');
  readonly body = signal('');
  readonly peers = signal<CanvasPeer[]>([]);
  readonly snapshots = signal<CanvasSnapshot[]>([]);
  readonly error = signal<string | null>(null);

  /** The page on screen may open again with a newer version: its text goes on, with the notes of that version. */
  async open(workspaceId: string, pageId: string, notes: SharedNotes): Promise<void> {
    if (this.shared?.notes.id === notes.id) {
      this.shared.notes = notes;
      return;
    }
    this.close();
    this.workspace = workspaceId;
    this.page = pageId;
    const back = [...this.left].find((text) => text.alive && text.notes.id === notes.id);
    if (back) {
      back.notes = notes;
      this.show(back, back.body);
      return this.pull();
    }
    const { generation } = this;
    const link = this.link();
    // Without an answer the page stays in the plain field.
    const state = await link.read().catch(() => null);
    if (generation !== this.generation) return;
    notes.recover(state?.body ?? null);
    if (state) this.begin(link, notes, state);
  }

  close(): void {
    const { shared } = this;
    this.generation++;
    window.clearInterval(this.timer);
    this.shared = null;
    this.active.set(false);
    this.peers.set([]);
    this.snapshots.set([]);
    if (shared) {
      this.left = new Set([...this.left, shared].filter((text) => text.alive));
      shared.leave();
    }
  }

  edit(next: string): void {
    if (!this.shared) return;
    this.shared.edit(next);
    this.body.set(next);
  }

  /** The text of a note takes the place of the shared one, for everyone. `undo` takes it out. */
  put(note: BodyNote): void {
    this.shared?.put(note);
  }

  undo(): void {
    this.shared?.undo();
  }

  setCursor(cursor: number): void {
    this.cursor = cursor;
  }

  /** The keyboard is in the middle of a letter, or done with it. */
  compose(going: boolean): void {
    this.composedAt = going ? Date.now() : 0;
  }

  async snapshot(): Promise<void> {
    const { shared } = this;
    if (!shared) return;
    const saved = await this.api.snapshot(this.workspace, this.page);
    if (this.shared !== shared) return;
    this.snapshots.update((items) => [saved, ...items.filter((item) => item.id !== saved.id)]);
  }

  async restore(snapshotId: string): Promise<void> {
    const { shared } = this;
    if (!shared) return;
    const result = await this.api.restore(this.workspace, this.page, snapshotId);
    shared.replace({
      wireVersion: 1,
      epoch: result.epoch,
      seq: result.seq,
      compactedThroughSeq: result.seq,
      stateBase64: result.stateBase64,
      body: result.body,
      peers: this.peers(),
      snapshots: this.snapshots(),
    });
  }

  /** The field changes in the same instant as the text: a key in between would erase what just came in. */
  draw(text: string, change: YTextEvent['delta']): void {
    if (this.field) redraw(this.field, change, text);
    this.body.set(text);
  }

  composing(): boolean {
    return Date.now() - this.composedAt < COMPOSING;
  }

  delivered(error: unknown): void {
    this.status.set(error === null ? 'online' : offlineOr('reconnecting'));
    this.error.set(error === null ? null : errorText(error, ui.canvasSaveError));
  }

  replaced(state: CanvasState): void {
    if (this.shared) this.begin(this.link(), this.shared.notes, state);
  }

  private begin(link: SharedLink, notes: SharedNotes, state: CanvasState): void {
    this.peers.set(state.peers);
    this.snapshots.set(state.snapshots);
    // Not always what the document says: a version of the page restored outside co-editing only changes the body.
    this.show(new SharedText(link, notes, state), state.body);
  }

  private show(shared: SharedText, body: string): void {
    this.shared = shared;
    shared.screen = this;
    if (this.field) this.field.value = body;
    this.body.set(body);
    this.status.set('online');
    this.error.set(null);
    this.active.set(true);
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => void this.pull(), PULL_EVERY);
  }

  private async pull(): Promise<void> {
    const { shared } = this;
    if (!shared) return;
    try {
      const state = await shared.pull();
      // Left meanwhile, or replaced: what came is not about what is on screen.
      if (this.shared !== shared) return;
      this.peers.set(state.peers);
      this.snapshots.set(state.snapshots);
      this.status.set('online');
    } catch {
      if (this.shared === shared) this.status.set(offlineOr('reconnecting'));
      return;
    }
    // Where this person is only matters to the others: failing, it does not hold the text.
    void this.api.presence(this.workspace, this.page, this.cursor).catch(() => undefined);
    await shared.deliver();
  }

  private link(): SharedLink {
    const { api, workspace, page } = this;
    return {
      read: () => api.open(workspace, page, AbortSignal.timeout(TIME_LIMIT)),
      publish: (update) => api.publish(workspace, page, update, AbortSignal.timeout(TIME_LIMIT)),
    };
  }
}

function offlineOr(link: CanvasLink): CanvasLink {
  return navigator.onLine ? link : 'offline';
}
