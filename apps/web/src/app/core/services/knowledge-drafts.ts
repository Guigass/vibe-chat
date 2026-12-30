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

interface PageText {
  id: string;
  version: number;
  title: string;
  body: string;
}

const DRAFT = 'vc.kb.draft.';
const KEPT = 'vc.kb.kept.';
/** Keys from when the text had no owner (BUG-055). Nobody can tell whose it is, so nobody gets to see it. */
const OWNERLESS = 'vc.knowledge.';

/** What the page does not have yet. The server trims a title and refuses a blank one: neither is a change. */
export function unsavedPart<T extends KnowledgeDraft>(draft: T, page: Pick<PageText, 'title' | 'body'>): T | null {
  const title = draft.title?.trim() && draft.title.trim() !== page.title ? draft.title : null;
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
  /** What is not in the browser, because it refused (full or blocked) or after logout: safe until the tab closes. */
  private readonly unstored = new Map<string, string>();
  /**
   * Whose text is on screen: the person signed in when the page opened. A session that expires leaves nobody,
   * and one started on another tab leaves someone else; what is in the fields is still the first person's.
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
  keep(pageId: string, draft: KnowledgeDraft): void {
    const { version, title } = draft;
    const body = draft.body?.trim() ? draft.body : null;
    if (title === null && body === null) return;
    const kept = this.kept(pageId);
    const id = kept.find((item) => sameText(item, { title, body }))?.id ?? crypto.randomUUID();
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

  /** The page has `saved` now. Whatever else is in the fields by then goes on as a draft over the new version. */
  afterSave(page: PageText, saved: Omit<KnowledgeDraft, 'version'>, fields: { title: string; body: string }): void {
    this.setDraft(page.id, {
      version: page.version,
      title: fields.title === saved.title ? null : fields.title,
      body: fields.body === saved.body ? null : fields.body,
    });
  }

  /** A page came on screen: text over this version goes back to the fields, text over another one is kept. */
  open(page: PageText): { draft: KnowledgeDraft | null; kept: KeptDraft[] } {
    this.owner = this.tenant.userId() ?? this.owner;
    const written = this.draft(page.id);
    const unsaved = written && unsavedPart(written, page);
    const draft = unsaved?.version === page.version ? unsaved : null;
    // Kept first, removed after: nothing is ever in neither place.
    if (unsaved && !draft) this.keep(page.id, unsaved);
    this.setDraft(page.id, draft);
    const kept = this.kept(page.id).flatMap((item) => unsavedPart(item, page) ?? []);
    this.setKept(page.id, kept);
    return { draft, kept };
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
  }

  /** Logout: on a shared computer nothing stays behind, and an answer still on its way does not write it back. */
  logout(): void {
    const person = this.tenant.userId() ?? this.owner;
    this.loggedOut = true;
    this.removeKeys((key) => [DRAFT, KEPT].some((prefix) => key.startsWith(`${prefix}${person}|`)));
  }

  private setKept(pageId: string, kept: KeptDraft[]): void {
    this.write(KEPT, pageId, kept.length ? kept : null);
  }

  private key(prefix: string, pageId: string): string | null {
    const signedIn = this.tenant.userId();
    this.owner ??= signedIn;
    return this.owner && (signedIn ?? this.owner) === this.owner ? `${prefix}${this.owner}|${pageId}` : null;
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
    this.unstored.delete(key);
    try {
      if (!value) localStorage.removeItem(key);
      else if (this.loggedOut) this.unstored.set(key, JSON.stringify(value));
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      this.unstored.set(key, JSON.stringify(value));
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

function sameText(one: Omit<KnowledgeDraft, 'version'>, other: Omit<KnowledgeDraft, 'version'>): boolean {
  return one.title === other.title && one.body === other.body;
}

function isDraft(value: unknown): value is KnowledgeDraft {
  const draft = value as KnowledgeDraft | null;
  const field = (text: unknown) => text === null || typeof text === 'string';
  return typeof draft?.version === 'number' && field(draft.title) && field(draft.body);
}
