import { Injectable, inject, signal } from '@angular/core';
import { translateErrorCode, ui } from '../i18n/strings';
import { errorCode } from '../api/error-code';
import {
  KnowledgeApiService,
  KnowledgeCollection,
  KnowledgePage,
  KnowledgePageSummary,
  KnowledgeVersion,
} from '../api/knowledge-api.service';
import { ChannelStore } from './channel.store';
import { KeptDraft, KnowledgeDraft, KnowledgeDrafts, unsavedPart } from './knowledge-drafts';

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

  async selectPage(id: string): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const request = ++this.pageRequest;
    const place = this.isOpen(id) ? 'page' : this.selectedCollectionIdSignal() ? 'pages' : 'top';
    this.errorSignal.set(null);
    try {
      const page = await this.api.getPage(workspaceId, id);
      // A slower answer never opens over what the person chose next.
      if (request !== this.pageRequest) return;
      this.leave();
      this.show(page);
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
    const workspaceId = this.workspaceId();
    if (!workspaceId) return false;
    const scopeId = scope === 'channel' ? this.channels.activeChannelId() : null;
    if (scope === 'channel' && !scopeId) {
      this.errorSignal.set({ place: 'collections', text: ui.knowledgeSaveError });
      return false;
    }
    this.savingSignal.set(true);
    this.errorSignal.set(null);
    try {
      const created = await this.api.createCollection(workspaceId, {
        idempotencyKey: crypto.randomUUID(),
        title,
        scope,
        scopeId,
      });
      await this.reload();
      await this.selectCollection(created.id);
      return true;
    } catch (error) {
      this.fail('collections', error, ui.knowledgeSaveError);
      return false;
    } finally {
      this.savingSignal.set(false);
    }
  }

  async createPage(title: string): Promise<boolean> {
    const workspaceId = this.workspaceId();
    const collectionId = this.selectedCollectionIdSignal();
    if (!workspaceId || !collectionId) return false;
    this.savingSignal.set(true);
    this.errorSignal.set(null);
    try {
      const page = await this.api.createPage(workspaceId, {
        idempotencyKey: crypto.randomUUID(),
        collectionId,
        title,
        body: '',
      });
      await this.selectCollection(collectionId);
      await this.selectPage(page.id);
      return true;
    } catch (error) {
      this.fail('pages', error, ui.knowledgeSaveError);
      return false;
    } finally {
      this.savingSignal.set(false);
    }
  }

  workspace(): string | null {
    return this.workspaceId();
  }

  /** `sharedBody` is the text of the co-editing session, when it is open. */
  async save(sharedBody?: string): Promise<void> {
    const workspaceId = this.workspaceId();
    const page = this.pageSignal();
    if (!workspaceId || !page) return;
    const sent = this.fields();
    this.savingSignal.set(true);
    this.errorSignal.set(null);
    this.conflictSignal.set(false);
    try {
      const updated = await this.api.updatePage(workspaceId, page.id, {
        version: page.version,
        title: sent.title,
        body: sharedBody ?? sent.body,
      });
      // On a page edited together the server takes the title only, and answers with the shared text.
      const bodyRefused = sent.body !== page.body && sent.body !== updated.body;
      const open = this.pageSignal();
      // Opened again meanwhile, the page may already be newer than this answer.
      if (open?.id === page.id && open.version < updated.version) {
        // A body it did not take, and what was typed since the click, are still there to save.
        this.drafts.afterSave(updated, { ...sent, body: bodyRefused ? null : sent.body }, this.fields());
        this.show(updated);
      }
      await this.loadHistory(workspaceId, page.id);
      if (bodyRefused) this.tell(page, ui.knowledgeBodyNotSaved);
    } catch (error) {
      this.failOn(page, error);
    } finally {
      this.savingSignal.set(false);
    }
  }

  async reloadPage(): Promise<void> {
    const page = this.pageSignal();
    if (page) await this.selectPage(page.id);
  }

  /**
   * Puts back only what the person wrote: a field they left alone stays as the other person saved it. Unsaved
   * text it would cover takes its place in the notes. In co-editing the body goes through `share`, and only
   * leaves the notes once it got there.
   */
  async useMine(id: string, share?: (body: string, onUndo: () => void) => Promise<boolean>): Promise<void> {
    const page = this.pageSignal();
    const mine = this.mineSignal().find((item) => item.id === id);
    if (!page || !mine) return;
    const { title, body } = mine;
    this.drafts.keepCovered(page.id, mine, this.unsaved(page));
    if (title !== null) this.titleSignal.set(title);
    if (body !== null && !share) this.bodySignal.set(body);
    this.rememberDraft();
    const undone = () => this.keepBody(page, body, mine.version);
    if (body === null || !share || (await share(body, undone))) this.discardMine(id, page);
  }

  discardMine(id: string, page = this.pageSignal()): void {
    if (!page) return;
    this.drafts.dropKept(page.id, id);
    this.showNotes(page);
  }

  /** A body that has no other place now: co-editing took over the field, or closed before the server had it. */
  keepBody(page: KnowledgePage, body: string | null, version = page.version): void {
    this.drafts.keep(page.id, { version, title: null, body });
    this.showNotes(page);
  }

  /** Co-editing opened and its text rules: what was written in the plain field, if anything, waits in a note. */
  setBodyAside(): boolean {
    const page = this.pageSignal();
    const body = page && this.unsaved(page)?.body;
    if (!page || typeof body !== 'string') return false;
    this.keepBody(page, body);
    this.bodySignal.set(page.body);
    this.rememberDraft();
    return true;
  }

  async restore(version: number): Promise<void> {
    const workspaceId = this.workspaceId();
    const page = this.pageSignal();
    if (!workspaceId || !page) return;
    this.savingSignal.set(true);
    this.errorSignal.set(null);
    try {
      await this.api.restore(workspaceId, page.id, page.version, version);
      if (this.isOpen(page.id)) await this.selectPage(page.id);
    } catch (error) {
      this.failOn(page, error);
    } finally {
      this.savingSignal.set(false);
    }
  }

  async removePage(): Promise<void> {
    const workspaceId = this.workspaceId();
    const page = this.pageSignal();
    const collectionId = this.selectedCollectionIdSignal();
    if (!workspaceId || !page || !collectionId) return;
    this.savingSignal.set(true);
    this.errorSignal.set(null);
    try {
      await this.api.removePage(workspaceId, page.id);
      await this.selectCollection(collectionId);
      this.drafts.forgetPage(page.id);
    } catch (error) {
      this.failOn(page, error);
    } finally {
      this.savingSignal.set(false);
    }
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

  private workspaceId(): string | null {
    if (this.channels.isDemo()) return null;
    return this.channels.activeWorkspace()?.id ?? null;
  }

  private isOpen(pageId: string): boolean {
    return this.pageSignal()?.id === pageId;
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
  private show(page: KnowledgePage): void {
    const { draft, kept } = this.drafts.open(page);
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
    if (errorCode(error) === 'KnowledgeVersionConflict' && this.isOpen(page.id)) {
      // One notice only: the panel draws the conflict block, not the error too.
      this.conflictSignal.set(true);
    } else {
      this.tell(page, this.message(error, ui.knowledgeSaveError));
    }
  }

  /** If the person already left the page, the message names it; what they wrote there waits as a draft. */
  private tell(page: KnowledgePage, text: string): void {
    this.errorSignal.set(
      this.isOpen(page.id) ? { place: 'page', text } : { place: 'top', text: `${page.title}: ${text}` },
    );
  }

  private fail(place: KnowledgeErrorPlace, error: unknown, fallback: string): void {
    this.errorSignal.set({ place, text: this.message(error, fallback) });
  }

  private message(error: unknown, fallback: string): string {
    return translateErrorCode(errorCode(error) ?? '') || fallback;
  }
}
