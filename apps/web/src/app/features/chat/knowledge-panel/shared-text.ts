import * as Y from 'yjs';
import { CanvasPublish, CanvasState, CanvasWrite } from '../../../core/api/canvas-api.service';
import { errorCode } from '../../../core/api/error-code';
import { BodyNote, SharedNotes } from '../../../core/services/shared-notes';
import { applyString, base64ToBytes, bytesToBase64, canvasTextName, replaceText } from './canvas-doc';
import { Change, difference } from './text-changes';

/** Who changed the text. */
const TYPED = 'typed';
const PUT = 'put';
const REMOTE = 'remote';
/** How often it goes again at once while the server is busy with the others. After that, the next pull does it. */
const TRIES = 3;

/** The way to the server and back, for one page. */
export interface SharedLink {
  read(): Promise<CanvasState>;
  publish(update: CanvasPublish): Promise<CanvasWrite>;
}

/** Where the text shows. Nowhere, once the person leaves the page. */
export interface SharedScreen {
  /** The text changed, and not by a key in the field. */
  draw(text: string, change: Y.YTextEvent['delta']): void;
  /** An accent or an ideogram is half made in the field: a change there now would break it, or double it. */
  composing(): boolean;
  /** The server has what was sent, or `error` tells why not. */
  delivered(error: unknown): void;
  /** Someone put an older version in the place of this text. */
  replaced(state: CanvasState): void;
}

/** The text of a note, put in the place of the whole page. */
interface Put {
  note: BodyNote;
  /** What `undo` takes out. None if the page already said the same before anything was written on it. */
  step: Y.UndoManager['undoStack'][number] | undefined;
  /** Takes away the note of what this person had on the page and the server did not. */
  uncover: () => void;
  /** What its note was last told. */
  there: boolean | null;
}

/**
 * A page edited together, as one person has it. What they write is delivered one update at a time, and goes on
 * after they leave the page; until the server has it all, the browser keeps a copy.
 */
export class SharedText {
  private readonly doc = new Y.Doc();
  private readonly text = this.doc.getText(canvasTextName);
  // By default it only follows edits without an origin, and these have one: undo did nothing (BUG-058).
  private readonly undoManager = new Y.UndoManager(this.text, { trackedOrigins: new Set([TYPED, PUT]) });
  /** What the server has of this document. An update carries the rest, whatever it is. */
  private known: Uint8Array = new Uint8Array();
  private seq = -1;
  /** This person changed something that is not on its way yet. */
  private unsent = false;
  private onItsWay = false;
  private delivering = false;
  private typing = false;
  private puts: Put[] = [];
  readonly epoch: number;
  screen: SharedScreen | null = null;
  alive = true;

  constructor(
    private readonly link: SharedLink,
    public notes: SharedNotes,
    state: CanvasState,
  ) {
    this.epoch = state.epoch;
    this.receive(state);
    this.text.observe((event, { origin }) => {
      if (origin !== TYPED) this.screen?.draw(this.body, event.delta);
    });
    this.doc.on('update', (_: Uint8Array, origin: unknown) => {
      if (origin !== REMOTE) this.changed();
    });
    notes.setLive(true);
  }

  get body(): string {
    return this.text.toString();
  }

  /** The field says `next` now. */
  edit(next: string): void {
    if (next === this.body) return;
    const change = difference(this.body, next);
    // One "Desfazer" takes back a word, or what was erased, and not all that was written without a pause.
    if (change.inserted ? startsWord(this.body, change) : this.typing) this.undoManager.stopCapturing();
    this.typing = change.inserted !== '';
    this.doc.transact(() => applyString(this.text, next), TYPED);
  }

  /** The text of a note takes the place of the whole page. The note goes once the server has it there. */
  put(note: BodyNote): void {
    // What it covers and the server may not have waits in a note of its own.
    const uncover = this.pending() ? this.notes.aside(this.body) : () => undefined;
    // A step of its own: undone alone, without what was typed right before or after.
    this.undoManager.stopCapturing();
    this.doc.transact(() => replaceText(this.text, note.body), PUT);
    this.undoManager.stopCapturing();
    this.puts.push({ note, step: this.undoManager.undoStack.at(-1), uncover, there: null });
    this.settle();
  }

  undo(): void {
    this.undoManager.undo();
    this.settle();
  }

  /** Brings in what the others wrote. */
  async pull(): Promise<CanvasState> {
    const { seq } = this;
    const state = await this.link.read();
    if (state.epoch !== this.epoch || state.seq < seq) this.replace(state);
    else this.receive(state);
    return state;
  }

  /** One update at a time: its answer says what the server has, and the next one carries what was written since. */
  async deliver(): Promise<void> {
    if (this.delivering) return;
    this.delivering = true;
    let tries = 0;
    while (this.alive && this.unsent && this.notes.current()) {
      try {
        await this.send();
      } catch (error) {
        const busy = ['CanvasEpochMismatch', 'CanvasResync'].includes(errorCode(error) ?? '');
        if (!busy) this.screen?.delivered(error);
        // Busy with the others: over what they wrote, it goes again. Any other failure waits for the next pull.
        if (!busy || ++tries > TRIES) break;
        await this.pull().catch(() => undefined);
      }
    }
    this.delivering = false;
    if (this.alive && !this.screen) this.end();
  }

  /** The person leaves the page. What they wrote goes on; if it does not get there, the browser has the copy. */
  leave(): void {
    this.screen = null;
    void this.deliver();
  }

  /** Another version took the place of this text. What did not get there, and is not in it, waits in a note. */
  replace(state: CanvasState): void {
    // Over by now: the copy in the browser is of the text that came after it.
    if (!this.alive) return;
    const { screen, body } = this;
    if (this.pending() && body !== state.body) this.notes.aside(body);
    this.notes.store(null);
    this.end();
    screen?.replaced(state);
  }

  private end(): void {
    this.alive = false;
    this.screen = null;
    this.notes.setLive(false);
    this.doc.destroy();
  }

  /** Something written here may not be on the server yet. */
  private pending(): boolean {
    return this.unsent || this.onItsWay;
  }

  private changed(): void {
    this.unsent = true;
    this.notes.store(this.body);
    void this.deliver();
  }

  private async send(): Promise<void> {
    this.unsent = false;
    this.onItsWay = true;
    try {
      const answer = await this.link.publish({
        wireVersion: 1,
        idempotencyKey: crypto.randomUUID(),
        epoch: this.epoch,
        updateBase64: bytesToBase64(this.missing()),
      });
      if (!this.alive) return;
      this.receive(answer);
    } catch (error) {
      this.unsent = true;
      throw error;
    } finally {
      this.onItsWay = false;
    }
    if (!this.unsent) this.notes.store(null);
    this.settle();
    this.screen?.delivered(null);
  }

  /**
   * What the server does not have. Text already taken back does not go along: the undo holds on to it here, and
   * a paste too big for one update would go in all the ones after it.
   */
  private missing(): Uint8Array {
    const clean = new Y.Doc();
    Y.applyUpdate(clean, Y.encodeStateAsUpdate(this.doc));
    return Y.encodeStateAsUpdate(clean, this.known);
  }

  /**
   * What the others wrote joins this document. A new one in its place would lose the undo and what this person
   * typed since (BUG-058, BUG-059).
   */
  private receive(state: Pick<CanvasState, 'seq' | 'stateBase64'>): void {
    // Answers cross on the way: a newer one already brought all this one has. The next one always does.
    if (state.seq <= this.seq || this.screen?.composing()) return;
    const update = base64ToBytes(state.stateBase64);
    this.known = Y.encodeStateVectorFromUpdate(update);
    this.seq = state.seq;
    Y.applyUpdate(this.doc, update, REMOTE);
  }

  /** A note is only away while its text is the one on the page: undone, or with another put over it, it is back. */
  private settle(): void {
    const { undoStack } = this.undoManager;
    this.puts = this.puts.filter((put) => {
      if (!put.step || undoStack.includes(put.step)) return true;
      put.uncover();
      this.notes.back(put.note);
      return false;
    });
    const last = this.puts.at(-1)?.step;
    for (const put of this.puts) {
      const there = put.step === last;
      if (put.there === there || (there && this.pending())) continue;
      put.there = there;
      if (there) this.notes.there(put.note);
      else this.notes.back(put.note);
    }
  }
}

/** Not the rest of a letter that takes several keys: those change what is already there. */
function startsWord(text: string, { index, removed, inserted }: Change): boolean {
  const between = /[\s\p{P}]/u;
  return !removed && between.test(text[index - 1] ?? '') && !between.test(inserted[0]);
}
