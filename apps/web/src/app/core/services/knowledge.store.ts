import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { ui } from '../i18n/strings';
import { errorCode, errorText } from '../api/error-code';
import {
  KnowledgeApiService,
  KnowledgeCollection,
  KnowledgePage,
  KnowledgePageSummary,
  KnowledgeVersion,
} from '../api/knowledge-api.service';
import { ChannelStore } from './channel.store';
import { KeptDraft, KnowledgeDraft, KnowledgeDrafts, unsavedPart } from './knowledge-drafts';
import { BodyNote, SharedNotes } from './shared-notes';

/** The block of the panel an error belongs to, so it shows next to what was clicked. */
export type KnowledgeErrorPlace = 'top' | 'collections' | 'pages' | 'page';

@Injectable({ providedIn: 'root' })
export class KnowledgeStore {
  private readonly api = inject(KnowledgeApiService);
  private readonly channels = inject(ChannelStore);
  private readonly drafts = inject(KnowledgeDrafts);
  private pageRequest = 0;

  private readonly panelOpenSignal = signal(false);
  private readonly loadingSignal = signal(false);
  private readonly savingSignal = signal(false);
  private readonly errorSignal = signal<{ place: KnowledgeErrorPlace; text: string } | null>(null);
  private readonly conflictSignal = signal(false);
  private readonly draftLocalSignal = signal(false);
  private readonly canEditSignal = signal(false);
  private readonly canManageSignal = signal(false);
  private readonly collectionsSignal = signal<KnowledgeCollection[]>([]);
  private readonly pagesSignal = signal<KnowledgePageSummary[]>([]);
  private readonly resultsSignal = signal<KnowledgePageSummary[] | null>(null);
  private readonly selectedCollectionIdSignal = signal<string | null>(null);
  private readonly pageSignal = signal<KnowledgePage | null>(null);
  private readonly historySignal = signal<KnowledgeVersion[]>([]);
  private readonly titleSignal = signal('');
  private readonly bodySignal = signal('');
  private readonly mineSignal = signal<KeptDraft[]>([]);

  readonly panelOpen = this.panelOpenSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly saving = this.savingSignal.asReadonly();
  readonly error = this.errorSignal.asReadonly();
  readonly conflict = this.conflictSignal.asReadonly();
  readonly draftLocal = this.draftLocalSignal.asReadonly();
  readonly canEdit = this.canEditSignal.asReadonly();
  readonly canManage = this.canManageSignal.asReadonly();
  readonly collections = this.collectionsSignal.asReadonly();
  readonly pages = this.pagesSignal.asReadonly();
  readonly results = this.resultsSignal.asReadonly();
  readonly selectedCollectionId = this.selectedCollectionIdSignal.asReadonly();
  readonly page = this.pageSignal.asReadonly();
  readonly history = this.historySignal.asReadonly();
  readonly title = this.titleSignal.asReadonly();
  readonly body = this.bodySignal.asReadonly();
  /** Texts the person wrote over other versions; each one waits until they use or discard it. */
  readonly mine = this.mineSignal.asReadonly();

  constructor() {
    effect(() => {
      if (this.drafts.changedHands()) untracked(() => this.startOver());
    });
  }

  workspaceId(): string | null {
    if (this.channels.isDemo()) return null;
    return this.channels.activeWorkspace()?.id ?? null;
  }

  openPanel(): void {
    this.panelOpenSignal.set(true);
    void this.reload();
  }

  closePanel(): void {
    this.panelOpenSignal.set(false);
  }

  async reload(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) {
      this.collectionsSignal.set([]);
      return;
    }
    this.loadingSignal.set(true);
    this.errorSignal.set(null);
    try {
      const listed = await this.api.listCollections(workspaceId);
      this.collectionsSignal.set(listed.items);
      this.canEditSignal.set(listed.canEdit);
      this.canManageSignal.set(listed.canManage);
    } catch (error) {
      this.fail('top', error, ui.knowledgeLoadError);
    } finally {
      this.loadingSignal.set(false);
    }
  }

  async selectCollection(id: string): Promise<void> {
    this.pageRequest++;
    this.leave();
    this.selectedCollectionIdSignal.set(id);
    this.pageSignal.set(null);
    this.resultsSignal.set(null);
    this.errorSignal.set(null);
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    try {
      this.pagesSignal.set(await this.api.listPages(workspaceId, id));
    } catch (error) {
      this.fail('pages', error, ui.knowledgeLoadError);
    }
  }

  async selectPage(id: string, request = ++this.pageRequest): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const [open, before] = [this.pageSignal(), JSON.stringify(this.fields())];
    const place = open?.id === id ? 'page' : this.selectedCollectionIdSignal() ? 'pages' : 'top';
    const together = this.drafts.isShared(id);
    this.errorSignal.set(null);
    try {
      const page = await this.api.getPage(workspaceId, id);
      // A slower answer never opens over what the person chose next.
      if (request !== this.pageRequest) return;
      // Nor over the same page, newer by now or written on since: the rest of the phrase would go to another text.
      const [now, wrote] = [this.pageSignal(), before !== JSON.stringify(this.fields())];
      if (open?.id === id && (wrote || now?.id !== id || page.version < now.version)) return;
      this.leave();
      this.show(page, together);
      await this.loadHistory(workspaceId, id);
    } catch (error) {
      if (request === this.pageRequest) this.fail(place, error, ui.knowledgeLoadError);
    }
  }

  setTitle(value: string): void {
    this.titleSignal.set(value);
    this.rememberDraft();
  }

  setBody(value: string): void {
    this.bodySignal.set(value);
    this.rememberDraft();
  }

  /** False when it failed: the name typed is still needed to try again. */
  async createCollection(title: string, scope: 'workspace' | 'channel'): Promise<boolean> {
    return this.attempt('collections', async (workspaceId) => {
      const scopeId = scope === 'channel' ? this.channels.activeChannelId() : null;
      if (scope === 'channel' && !scopeId) throw new Error('no channel open');
      const idempotencyKey = crypto.randomUUID();
      const created = await this.api.createCollection(workspaceId, { idempotencyKey, title, scope, scopeId });
      await this.reload();
      await this.selectCollection(created.id);
    });
  }

  async createPage(title: string): Promise<boolean> {
    const collectionId = this.selectedCollectionIdSignal();
    if (!collectionId) return false;
    return this.attempt('pages', async (workspaceId) => {
      const idempotencyKey = crypto.randomUUID();
      const page = await this.api.createPage(workspaceId, { idempotencyKey, collectionId, title, body: '' });
      await this.selectCollection(collectionId);
      await this.selectPage(page.id);
    });
  }

  /** `together`: co-editing is open, and the body is up to it. */
  async save(together = false): Promise<void> {
    const page = this.pageSignal();
    if (!page) return;
    const [sent, person] = [this.fields(), this.drafts.identity(page.id)];
    this.conflictSignal.set(false);
    await this.attempt(page, async (workspaceId) => {
      // Edited together, a page gets versions by itself: there, only another title is a conflict.
      const now = together ? await this.api.getPage(workspaceId, page.id) : page;
      // That answer may be what tells that someone else signed in, and what is in the fields is not theirs (BUG-055).
      if (this.drafts.identity(page.id) !== person) return;
      const updated = await this.api.updatePage(workspaceId, page.id, {
        version: now.title === page.title ? now.version : page.version,
        title: sent.title,
        body: together ? now.body : sent.body,
      });
      // On a page edited together the server takes the title only, and answers with the shared text.
      const typed = sent.body !== page.body;
      const refused = typed && sent.body !== updated.body;
      const open = this.isOpen(page.id) ? this.pageSignal() : null;
      // Co-editing may have opened since the click: what was in the plain field waits in a note.
      if (open && this.drafts.isShared(page.id)) this.setBodyAside();
      this.drafts.dropSaved(updated, { title: sent.title, body: typed && !refused ? sent.body : null });
      this.showNotes(page);
      // Opened again meanwhile, the page may already be newer than this answer.
      if (open && open.version < updated.version) {
        // A body it did not take, and what was typed since the click, are still there to save.
        const written = open === page ? this.fields() : (this.unsaved(open) ?? { title: null, body: null });
        this.drafts.afterSave(updated, { ...sent, body: refused ? null : sent.body }, written);
        this.show(updated, together);
      }
      await this.loadHistory(workspaceId, page.id);
      if (refused) this.tell(page, ui.knowledgeBodyNotSaved);
    });
  }

  /** Reads the page on screen again. It does not take the place of another one the person chose, still on its way. */
  async reloadPage(): Promise<void> {
    const page = this.pageSignal();
    if (page) await this.selectPage(page.id, this.pageRequest);
  }

  /** Puts back only what the person wrote. What it covers waits in a note. In co-editing the body is up to `share`. */
  useMine(id: string, share?: (note: BodyNote) => void): void {
    const page = this.pageSignal();
    const mine = this.mineSignal().find((item) => item.id === id);
    if (!page || !mine) return;
    const { title, body } = mine;
    this.drafts.keepCovered(page.id, mine, this.unsaved(page));
    if (title !== null) this.titleSignal.set(title);
    if (body !== null && !share) this.bodySignal.set(body);
    this.rememberDraft();
    if (body !== null && share) share({ ...mine, body });
    else this.drafts.dropUsed(page.id, mine);
    this.showNotes(page);
  }

  discardMine(id: string): void {
    const page = this.pageSignal();
    if (!page) return;
    this.drafts.dropKept(page.id, id);
    this.showNotes(page);
  }

  /** What this person writes on a page edited together, until the server has it. */
  sharedNotes(page: KnowledgePage, changed: () => void): SharedNotes {
    return new SharedNotes(this.drafts, page, () => {
      this.showNotes(page);
      changed();
    });
  }

  /** Co-editing opened and its text rules: what was written in the plain field, if anything, waits in a note. */
  setBodyAside(): boolean {
    const page = this.pageSignal();
    const body = page && this.unsaved(page)?.body;
    if (!page || typeof body !== 'string') return false;
    this.bodySignal.set(page.body);
    this.rememberDraft();
    this.drafts.keep(page.id, { version: page.version, title: null, body });
    this.showNotes(page);
    return true;
  }

  async restore(version: number): Promise<void> {
    const page = this.pageSignal();
    if (!page) return;
    await this.attempt(page, async (workspaceId) => {
      await this.api.restore(workspaceId, page.id, page.version, version);
      if (this.isOpen(page.id)) await this.selectPage(page.id);
    });
  }

  async removePage(): Promise<void> {
    const page = this.pageSignal();
    const collectionId = this.selectedCollectionIdSignal();
    if (!page || !collectionId) return;
    await this.attempt(page, async (workspaceId) => {
      await this.api.removePage(workspaceId, page.id);
      // Another page may be open by now, and the person stays on it.
      if (this.isOpen(page.id)) await this.selectCollection(collectionId);
      else this.pagesSignal.update((pages) => pages.filter(({ id }) => id !== page.id));
      this.drafts.forgetPage(page.id);
    });
  }

  async search(query: string): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || query.trim().length < 2) {
      this.resultsSignal.set(null);
      return;
    }
    try {
      this.resultsSignal.set(await this.api.search(workspaceId, query.trim()));
    } catch (error) {
      this.fail('top', error, ui.knowledgeLoadError);
    }
  }

  private isOpen(pageId: string): boolean {
    return this.pageSignal()?.id === pageId;
  }

  /** Someone else signed in on another tab. The panel closes, and nothing of the first person stays in it. */
  private startOver(): void {
    this.pageRequest++;
    this.drafts.enter();
    this.selectedCollectionIdSignal.set(null);
    this.pageSignal.set(null);
    this.collectionsSignal.set([]);
    this.pagesSignal.set([]);
    this.resultsSignal.set(null);
    this.mineSignal.set([]);
    this.panelOpenSignal.set(false);
  }

  /** Does what was clicked, on a block of the panel or on a page. False when it failed. */
  private async attempt(
    at: KnowledgeErrorPlace | KnowledgePage,
    work: (workspaceId: string) => Promise<void>,
  ): Promise<boolean> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return false;
    this.savingSignal.set(true);
    this.errorSignal.set(null);
    try {
      await work(workspaceId);
      return true;
    } catch (error) {
      if (typeof at === 'string') this.fail(at, error, ui.knowledgeSaveError);
      else this.failOn(at, error);
      return false;
    } finally {
      this.savingSignal.set(false);
    }
  }

  /** The page on screen gives its place to another, or to a newer version of itself. */
  private leave(): void {
    const page = this.pageSignal();
    if (page) this.drafts.leave(page.id, this.unsaved(page));
  }

  private showNotes(page: KnowledgePage): void {
    if (this.isOpen(page.id)) this.mineSignal.set(this.drafts.kept(page.id));
  }

  /** Puts a page on screen with what the person wrote on it and did not save. */
  private show(page: KnowledgePage, together: boolean): void {
    const { draft, kept } = this.drafts.open(page, together);
    this.titleSignal.set(draft?.title ?? page.title);
    this.bodySignal.set(draft?.body ?? page.body);
    this.draftLocalSignal.set(draft !== null);
    this.mineSignal.set(kept);
    this.conflictSignal.set(false);
    // Show the editor only after title/body are set. Otherwise the empty
    // inputs emit `input`, persist a blank draft, and the next save sends
    // an empty title (InvalidTitle) instead of the loaded page.
    this.pageSignal.set(page);
  }

  private async loadHistory(workspaceId: string, pageId: string): Promise<void> {
    if (!this.isOpen(pageId)) return;
    try {
      const history = await this.api.history(workspaceId, pageId);
      if (this.isOpen(pageId)) this.historySignal.set(history);
    } catch (error) {
      if (this.isOpen(pageId)) this.fail('page', error, ui.knowledgeLoadError);
    }
  }

  private fields(): { title: string; body: string } {
    return { title: this.titleSignal(), body: this.bodySignal() };
  }

  /** What is in the fields and not on the page. */
  private unsaved(page: KnowledgePage): KnowledgeDraft | null {
    return unsavedPart({ version: page.version, ...this.fields() }, page);
  }

  private rememberDraft(): void {
    const page = this.pageSignal();
    if (!page) return;
    const draft = this.unsaved(page);
    this.drafts.setDraft(page.id, draft);
    this.draftLocalSignal.set(draft !== null);
  }

  private failOn(page: KnowledgePage, error: unknown): void {
    const conflict = errorCode(error) === 'KnowledgeVersionConflict' && this.isOpen(page.id);
    // One notice only: the panel draws the conflict block, not the error too.
    if (conflict) this.conflictSignal.set(true);
    else this.tell(page, errorText(error, ui.knowledgeSaveError));
  }

  /** If the person already left the page, the message names it; what they wrote there waits as a draft. */
  private tell(page: KnowledgePage, text: string): void {
    this.errorSignal.set(
      this.isOpen(page.id) ? { place: 'page', text } : { place: 'top', text: `${page.title}: ${text}` },
    );
  }

  private fail(place: KnowledgeErrorPlace, error: unknown, fallback: string): void {
    this.errorSignal.set({ place, text: errorText(error, fallback) });
  }
}
