import { Injectable, inject, signal } from '@angular/core';
import * as Y from 'yjs';
import { translateErrorCode, ui } from '../../../core/i18n/strings';
import { CanvasApiService, CanvasPeer, CanvasSnapshot, CanvasState } from '../../../core/api/canvas-api.service';
import { errorCode } from '../../../core/api/error-code';
import { applyString, base64ToBytes, bytesToBase64, canvasTextName } from './canvas-doc';

export type CanvasLink = 'online' | 'offline' | 'reconnecting';

@Injectable({ providedIn: 'root' })
export class CanvasSession {
  private readonly api = inject(CanvasApiService);
  private doc: Y.Doc | null = null;
  private undoManager: Y.UndoManager | null = null;
  private timer = 0;
  /** What the server has of this document. An update carries the rest, whatever it is. */
  private known: Uint8Array = new Uint8Array();
  /** This person changed something that is not on its way yet. */
  private unsent = false;
  /** The document with an update on its way. */
  private sending: Y.Doc | null = null;
  /** Who waits for the server to have all that is written here. */
  private readonly waiting = new Set<(delivered: boolean) => void>();
  private leaveBehind: (text: string) => void = () => undefined;
  private epoch = 0;
  private seq = 0;
  private cursor = 0;
  private workspace = '';
  private page = '';
  private opening: Promise<void> | null = null;
  private generation = 0;

  readonly active = signal(false);
  readonly status = signal<CanvasLink>('online');
  readonly body = signal('');
  readonly peers = signal<CanvasPeer[]>([]);
  readonly snapshots = signal<CanvasSnapshot[]>([]);
  readonly error = signal<string | null>(null);
  private committedBody = '';

  constructor() {
    // The tab closes or reloads, maybe before the server has it all. The document stays: the browser may bring
    // this page back.
    window.addEventListener('pagehide', () => {
      if (this.pending()) {
        this.leaveBehind(this.text());
      }
    });
  }

  committed(): string {
    return this.committedBody;
  }

  /**
   * `leaveBehind` gets the text when this person's part of it did not reach the server, and will not: the page
   * closed first, or someone restored an older one.
   */
  async open(workspaceId: string, pageId: string, leaveBehind: (text: string) => void): Promise<void> {
    if (this.workspace === workspaceId && this.page === pageId && (this.active() || this.opening)) {
      this.leaveBehind = leaveBehind;
      return this.opening ?? Promise.resolve();
    }
    this.discard();
    const generation = ++this.generation;
    this.workspace = workspaceId;
    this.page = pageId;
    this.leaveBehind = leaveBehind;
    this.opening = this.load(generation);
    try {
      await this.opening;
    } finally {
      if (this.opening && generation === this.generation) {
        this.opening = null;
      }
    }
  }

  close(): void {
    this.generation++;
    this.discard();
    this.workspace = '';
    this.page = '';
  }

  private discard(): void {
    this.dropDocument();
    this.active.set(false);
  }

  private dropDocument(): void {
    this.stop();
    if (this.unsent) {
      this.leaveBehind(this.text());
    }
    this.unsent = false;
    this.settle(false);
    this.doc?.destroy();
    this.doc = null;
    this.undoManager = null;
  }

  /** Something written here may not be on the server yet. */
  private pending(): boolean {
    return this.unsent || (this.doc !== null && this.sending === this.doc);
  }

  private settle(delivered: boolean): void {
    this.waiting.forEach((done) => done(delivered));
    this.waiting.clear();
  }

  private text(): string {
    return this.doc?.getText(canvasTextName).toString() ?? '';
  }

  edit(next: string): void {
    const doc = this.doc;
    if (!doc) {
      return;
    }
    doc.transact(() => applyString(doc.getText(canvasTextName), next), 'local');
    this.body.set(this.text());
  }

  /**
   * Puts a whole text in the place of the shared one. True once the server has it. False if it did not get
   * there: undone first, or left behind. Once there, `onUndo` tells that `undo` took it out.
   */
  put(next: string, onUndo: () => void): Promise<boolean> {
    return new Promise((done) => {
      if (!this.doc || !this.undoManager) {
        done(false);
        return;
      }
      this.waiting.add(done);
      // A step of its own: undone alone, without what was typed right before or after.
      this.undoManager.stopCapturing();
      this.edit(next);
      this.undoManager.stopCapturing();
      const undone = () => (this.waiting.delete(done) ? done(false) : onUndo());
      this.undoManager.undoStack.at(-1)?.meta.set('undone', undone);
      if (!this.pending()) {
        this.settle(true);
      }
    });
  }

  undo(): void {
    const undone = this.undoManager?.undo();
    this.body.set(this.text());
    undone?.meta.get('undone')?.();
  }

  setCursor(cursor: number): void {
    this.cursor = cursor;
  }

  async snapshot(): Promise<void> {
    if (!this.page) {
      return;
    }
    const saved = await this.api.snapshot(this.workspace, this.page);
    this.snapshots.update((items) => [saved, ...items.filter((item) => item.id !== saved.id)]);
  }

  async restore(snapshotId: string): Promise<void> {
    const doc = this.doc;
    if (!doc) {
      return;
    }
    const result = await this.api.restore(this.workspace, this.page, snapshotId);
    // Another page is open by now, or a pull already brought the restored text.
    if (this.doc !== doc) {
      return;
    }
    this.replace({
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

  private async load(generation: number): Promise<void> {
    try {
      const state = await this.api.open(this.workspace, this.page);
      if (generation !== this.generation) {
        return;
      }
      this.replace(state);
      this.active.set(true);
      this.status.set('online');
      this.error.set(null);
    } catch (error) {
      if (generation !== this.generation) {
        return;
      }
      this.active.set(false);
      const code = errorCode(error);
      if (code !== 'CanvasRealtimeDisabled' && code !== 'KnowledgeDisabled') {
        this.error.set(translateErrorCode(code ?? '') || ui.canvasSaveError);
      }
    }
  }

  /** Another text took the place of this one: the page just opened, or someone restored an older version. */
  private replace(state: CanvasState): void {
    this.dropDocument();
    const doc = new Y.Doc();
    this.doc = doc;
    doc.on('update', (_: Uint8Array, origin: unknown) => {
      if (origin !== 'remote') {
        this.unsent = true;
        void this.flush();
      }
    });
    this.epoch = state.epoch;
    this.merge(doc, state);
    // Not always what the document says: a version of the page restored outside co-editing only changes the body.
    this.body.set(state.body);
    // By default it only follows edits without an origin, and `edit` marks its own: undo did nothing (BUG-058).
    this.undoManager = new Y.UndoManager(doc.getText(canvasTextName), { trackedOrigins: new Set(['local']) });
    this.peers.set(state.peers);
    this.snapshots.set(state.snapshots);
    this.start();
  }

  /**
   * What the others wrote joins this document. A new one in its place would lose the undo and what this person
   * typed since (BUG-058, BUG-059).
   */
  private merge(doc: Y.Doc, state: { stateBase64: string; seq: number; body: string }): void {
    const update = base64ToBytes(state.stateBase64);
    Y.applyUpdate(doc, update, 'remote');
    this.known = Y.encodeStateVectorFromUpdate(update);
    this.seq = state.seq;
    this.committedBody = state.body;
    this.body.set(this.text());
  }

  private start(): void {
    this.timer = window.setInterval(() => void this.pull(), 4000);
  }

  private stop(): void {
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = 0;
    }
  }

  private async pull(): Promise<void> {
    const { doc, seq } = this;
    if (!doc) {
      return;
    }
    try {
      const state = await this.api.open(this.workspace, this.page);
      // It left before another page opened, or before a restore: it is not about what is on screen.
      if (this.doc !== doc) {
        return;
      }
      this.peers.set(state.peers);
      this.snapshots.set(state.snapshots);
      if (state.epoch !== this.epoch || state.seq < seq) {
        this.replace(state);
      } else if (state.seq > this.seq) {
        this.merge(doc, state);
      }
      await this.api.presence(this.workspace, this.page, this.cursor);
      this.status.set('online');
      await this.flush();
    } catch {
      this.status.set(navigator.onLine ? 'reconnecting' : 'offline');
    }
  }

  /** One update at a time: its answer says what the server has, and the next one carries what was typed since. */
  private async flush(): Promise<void> {
    const doc = this.doc;
    if (!doc || this.sending === doc) {
      return;
    }
    this.sending = doc;
    let more = true;
    while (more && this.unsent && this.doc === doc) {
      more = await this.send(doc);
    }
    if (this.sending === doc) {
      this.sending = null;
    }
  }

  /** False to stop: the next pull tries again, with whatever was typed or undone by then. */
  private async send(doc: Y.Doc): Promise<boolean> {
    const { leaveBehind } = this;
    const text = this.text();
    this.unsent = false;
    try {
      const result = await this.api.publish(this.workspace, this.page, {
        wireVersion: 1,
        idempotencyKey: crypto.randomUUID(),
        epoch: this.epoch,
        updateBase64: bytesToBase64(Y.encodeStateAsUpdate(doc, this.known)),
      });
      if (this.doc !== doc) {
        return false;
      }
      this.merge(doc, result);
      if (!this.unsent) {
        this.settle(true);
      }
      this.status.set('online');
      this.error.set(null);
      return true;
    } catch (error) {
      if (this.doc !== doc) {
        leaveBehind(text);
        return false;
      }
      this.unsent = true;
      const code = errorCode(error);
      if (code === 'CanvasEpochMismatch' || code === 'CanvasResync') {
        await this.pull();
        return false;
      }
      this.status.set(navigator.onLine ? 'reconnecting' : 'offline');
      this.error.set(translateErrorCode(code ?? '') || ui.canvasSaveError);
      return false;
    }
  }
}
