import { KeptDraft, KnowledgeDraft, KnowledgeDrafts, PageText } from './knowledge-drafts';

/** A note that has a body, and not only a title. */
export type BodyNote = KeptDraft & { body: string };

/**
 * What one person writes on a page edited together and has no other place: the server does not have it yet, or
 * it left the page. From the moment someone else signs in on this tab, nothing more is written here: what the
 * browser has is still of who wrote it.
 */
export class SharedNotes {
  /** The person and the page. */
  readonly id: string;

  constructor(
    private readonly drafts: KnowledgeDrafts,
    private readonly page: PageText,
    private readonly changed: () => void,
  ) {
    this.id = drafts.identity(page.id);
  }

  /** The person who wrote is still the one signed in: an update goes out in the name of whoever is. */
  current(): boolean {
    return this.drafts.identity(this.page.id) === this.id;
  }

  /**
   * Before a text comes on screen: what an earlier one left without delivering waits in a note. The server has
   * `body` now, or nobody knows what. The page at hand does not tell: it may be the one of hours ago.
   */
  recover(body: string | null): void {
    this.update(() => this.drafts.recover(this.page.id, { title: null, body }));
  }

  setLive(live: boolean): void {
    this.drafts.setLive(this.id, live);
  }

  /** The browser has the text until the server has it all. Then, `null`. */
  store(body: string | null): void {
    if (this.current()) this.drafts.setShared(this.page.id, body === null ? null : this.draft(body));
  }

  /** This text loses its place on the page, and waits in a note. The answer takes the note away. */
  aside(body: string): () => void {
    if (this.drafts.kept(this.page.id).some((note) => note.body === body)) return () => undefined;
    const id = crypto.randomUUID();
    this.update(() => this.drafts.keep(this.page.id, { id, ...this.draft(body) }));
    return () => this.update(() => this.drafts.dropKept(this.page.id, id));
  }

  /** The text of this note is on the page: it has nothing left to offer. */
  there(note: BodyNote): void {
    this.update(() => this.drafts.dropKept(this.page.id, note.id));
  }

  /** It is not there any more, undone or with another one in its place. The title went to its own field. */
  back(note: BodyNote): void {
    if (this.drafts.kept(this.page.id).some(({ id }) => id === note.id)) return;
    this.update(() => this.drafts.keep(this.page.id, { ...note, title: null }));
  }

  private draft(body: string): KnowledgeDraft {
    return { version: this.page.version, title: null, body };
  }

  private update(change: () => void): void {
    if (!this.current()) return;
    change();
    this.changed();
  }
}
