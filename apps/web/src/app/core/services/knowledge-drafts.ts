import { Injectable, effect, inject } from '@angular/core';
import { TenantContext } from '../tenant/tenant-context';

/** What someone wrote over a version of a page and did not save. `null`: a field they left alone. */
export interface KnowledgeDraft {
  version: number;
  title: string | null;
  body: string | null;
}

/** A draft whose page moved on. It waits beside the new version until the person uses or discards it. */
export interface KeptDraft extends KnowledgeDraft {
  id: string;
}

export interface PageText {
  id: string;
  version: number;
  title: string;
  body: string;
}

const DRAFT = 'vc.kb.draft.';
const KEPT = 'vc.kb.kept.';
/** A page edited together, as this person has it, while the server does not have all they wrote. */
const SHARED = 'vc.kb.shared.';
/** Keys from when the text had no owner (BUG-055). Nobody can tell whose it is, so nobody gets to see it. */
const OWNERLESS = 'vc.knowledge.';

/** What the page does not have yet. The server trims a title and refuses a blank one: neither is a change. */
export function unsavedPart<T extends KnowledgeDraft>(draft: T, page: Omit<KnowledgeDraft, 'version'>): T | null {
  const title = draft.title?.trim() && draft.title.trim() !== page.title?.trim() ? draft.title : null;
  const body = draft.body === page.body ? null : draft.body;
  return title === null && body === null ? null : { ...draft, title, body };
}

/**
 * Knowledge text not saved yet, in this browser only. The key carries the person: on a shared computer nobody
 * sees the text of another account, and logout erases it. It does not carry the tenant, which a real login does
 * not bring in the token: a page id belongs to one tenant, and the text only shows once the server opened that page.
 */
@Injectable({ providedIn: 'root' })
export class KnowledgeDrafts {
  private readonly tenant = inject(TenantContext);
  /**
   * What is not in the browser: what was written after logout, and what it refused, full or blocked. Safe until the tab
   * closes. What it refused is tried again with each thing written, which may have left room for it.
   */
  private readonly unstored = new Map<string, string>();
  /** The shared texts this tab has, on screen or still on their way to the server: see `identity`. */
  private readonly live = new Set<string>();
  /**
   * Whose text is on screen. A session that expires leaves nobody signed in, and one started on another tab
   * leaves someone else; what is in the fields is still the first person's until the screen starts over.
   */
  private owner: string | null = null;
  private loggedOut = false;

  constructor() {
    this.removeKeys((key) => key.startsWith(OWNERLESS));
    // Known from the start: logout after the session expired still finds whose text to erase.
    effect(() => {
      this.owner ??= this.tenant.userId();
    });
  }

  /** Someone else signed in on another tab, and this one goes on as them. */
  changedHands(): boolean {
    const signedIn = this.tenant.userId();
    return signedIn !== null && this.owner !== null && signedIn !== this.owner;
  }

  /** What was on screen is gone. From now on it is of the person signed in, whoever left before. */
  enter(): void {
    this.owner = this.tenant.userId() ?? this.owner;
    this.loggedOut = false;
  }

  /** Whose text of which page: another one from the moment someone else signs in. */
  identity(pageId: string): string {
    return `${this.tenant.userId() ?? this.owner}|${pageId}`;
  }

  setLive(identity: string, live: boolean): void {
    if (live) this.live.add(identity);
    else this.live.delete(identity);
  }

  /** The page is edited together in this tab: what is written on it does not go through the plain field. */
  isShared(pageId: string): boolean {
    return this.live.has(this.identity(pageId));
  }

  draft(pageId: string): KnowledgeDraft | null {
    const draft = this.read(DRAFT, pageId);
    return isDraft(draft) ? draft : null;
  }

  setDraft(pageId: string, draft: KnowledgeDraft | null): void {
    this.write(DRAFT, pageId, draft && (draft.title !== null || draft.body !== null) ? draft : null);
  }

  /** Oldest first. */
  kept(pageId: string): KeptDraft[] {
    const kept = this.read(KEPT, pageId);
    return Array.isArray(kept) ? kept.filter((item): item is KeptDraft => isDraft(item) && 'id' in item) : [];
  }

  /** The same text is never there twice, and a blank one is nothing to offer. */
  keep(pageId: string, draft: KnowledgeDraft & { id?: string }): void {
    const { version, title } = draft;
    const body = draft.body?.trim() ? draft.body : null;
    if (title === null && body === null) return;
    const kept = this.kept(pageId);
    const id = kept.find((item) => sameText(item, { title, body }))?.id ?? draft.id ?? crypto.randomUUID();
    this.setKept(pageId, [...kept.filter((item) => item.id !== id), { id, version, title, body }]);
  }

  /** `chosen` goes to the fields. Text it covers there, unless it is the same, waits in its place. */
  keepCovered(pageId: string, chosen: KnowledgeDraft, fields: KnowledgeDraft | null): void {
    if (!fields) return;
    this.keep(pageId, {
      version: fields.version,
      title: chosen.title === null || chosen.title === fields.title ? null : fields.title,
      body: chosen.body === null || chosen.body === fields.body ? null : fields.body,
    });
  }

  dropKept(pageId: string, id: string): void {
    this.setKept(pageId, this.kept(pageId).filter((item) => item.id !== id));
  }

  /**
   * The text of this note went to the fields, and now the draft has it. If not, the page at hand says the same: that
   * page may be an old one, and the text nowhere else. The note stays.
   */
  dropUsed(pageId: string, note: KeptDraft): void {
    const draft = this.draft(pageId) ?? { title: null, body: null };
    if (!unsavedPart(note, draft)) this.dropKept(pageId, note.id);
  }

  /**
   * The page has `saved` in this version, also if the others changed it again since: it does not wait any more. A
   * draft that says something else stays over the version it had: it may be of another tab.
   */
  dropSaved(page: PageText, saved: Omit<KnowledgeDraft, 'version'>): void {
    const draft = this.draft(page.id);
    if (draft && draft.version < page.version) this.setDraft(page.id, unsavedPart(draft, saved));
    this.recover(page.id, saved);
  }

  /** The page has `saved` now. Whatever else was written by then goes on as a draft over the new version. */
  afterSave(page: PageText, saved: Omit<KnowledgeDraft, 'version'>, written: Omit<KnowledgeDraft, 'version'>): void {
    const body = this.isShared(page.id) ? null : written.body;
    const unsaved = unsavedPart({ version: page.version, title: written.title, body }, saved);
    // Without one, a draft still there is of another tab, and not of this one to erase.
    if (unsaved) this.setDraft(page.id, unsaved);
  }

  setShared(pageId: string, draft: KnowledgeDraft | null): void {
    this.write(SHARED, pageId, draft);
  }

  /**
   * The notes of a page, of which the server has `now`. If the tab closed, or left the page, before it had all of
   * a shared text, that is one more.
   */
  recover(pageId: string, now: Omit<KnowledgeDraft, 'version'>): KeptDraft[] {
    if (!this.isShared(pageId)) {
      const left = this.read(SHARED, pageId);
      this.setShared(pageId, null);
      if (isDraft(left)) this.keep(pageId, left);
    }
    const kept = this.kept(pageId).flatMap((item) => unsavedPart(item, now) ?? []);
    this.setKept(pageId, kept);
    return kept;
  }

  /**
   * A page came on screen: text over this version goes back to the fields, text over another one is kept.
   * `together`: it was already edited together here when it was asked for.
   */
  open(page: PageText, together = false): { draft: KnowledgeDraft | null; kept: KeptDraft[] } {
    // The shared text goes on by itself, and may be newer than this answer: only the title compares.
    const now = together || this.isShared(page.id) ? { title: page.title, body: null } : page;
    const written = this.draft(page.id);
    const unsaved = written && unsavedPart(written, now);
    const draft = unsaved?.version === page.version ? unsaved : null;
    this.setDraft(page.id, draft);
    if (unsaved && !draft) this.keep(page.id, unsaved);
    return { draft, kept: this.recover(page.id, now) };
  }

  /**
   * A page leaves the screen with this in its fields. Another tab may have changed the stored copy meanwhile:
   * if it is gone, this one takes its place; if it is another text, both stay.
   */
  leave(pageId: string, written: KnowledgeDraft | null): void {
    if (!written) return;
    const stored = this.draft(pageId);
    if (!stored) this.setDraft(pageId, written);
    else if (!sameText(stored, written)) this.keep(pageId, written);
  }

  forgetPage(pageId: string): void {
    this.setDraft(pageId, null);
    this.setKept(pageId, []);
    this.setShared(pageId, null);
  }

  /** Logout: on a shared computer nothing stays behind, and an answer still on its way does not write it back. */
  logout(): void {
    const person = this.tenant.userId() ?? this.owner;
    this.loggedOut = true;
    this.removeKeys((key) => isOf(person, key));
  }

  private setKept(pageId: string, kept: KeptDraft[]): void {
    this.write(KEPT, pageId, kept.length ? kept : null);
  }

  private key(prefix: string, pageId: string): string | null {
    this.owner ??= this.tenant.userId();
    return this.owner && !this.changedHands() ? `${prefix}${this.owner}|${pageId}` : null;
  }

  private read(prefix: string, pageId: string): unknown {
    const key = this.key(prefix, pageId);
    if (!key) return null;
    try {
      return JSON.parse(this.unstored.get(key) ?? localStorage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  }

  private write(prefix: string, pageId: string, value: object | null): void {
    const key = this.key(prefix, pageId);
    if (!key) return;
    this.store(key, JSON.stringify(value));
    for (const [waiting, text] of [...this.unstored]) {
      if (isOf(this.owner, waiting)) this.store(waiting, text);
    }
  }

  private store(key: string, text: string): void {
    this.unstored.delete(key);
    try {
      if (text === 'null') localStorage.removeItem(key);
      else if (this.loggedOut) this.unstored.set(key, text);
      else localStorage.setItem(key, text);
    } catch {
      this.unstored.set(key, text);
    }
  }

  private removeKeys(matches: (key: string) => boolean): void {
    for (const key of [...this.unstored.keys()].filter(matches)) this.unstored.delete(key);
    try {
      const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
      for (const key of keys) if (key && matches(key)) localStorage.removeItem(key);
    } catch {
      // Storage blocked by the browser: nothing was ever written there.
    }
  }
}

/** The key of something this person wrote. */
function isOf(person: string | null, key: string): boolean {
  return [DRAFT, KEPT, SHARED].some((prefix) => key.startsWith(`${prefix}${person}|`));
}

function sameText(one: Omit<KnowledgeDraft, 'version'>, other: Omit<KnowledgeDraft, 'version'>): boolean {
  return one.title === other.title && one.body === other.body;
}

function isDraft(value: unknown): value is KnowledgeDraft {
  const draft = value as KnowledgeDraft | null;
  const field = (text: unknown) => text === null || typeof text === 'string';
  return typeof draft?.version === 'number' && field(draft.title) && field(draft.body);
}
