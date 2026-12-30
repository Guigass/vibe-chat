import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowledgeApiService, KnowledgePage } from '../../../core/api/knowledge-api.service';
import { fillTemplate, ui } from '../../../core/i18n/strings';
import { ChannelStore } from '../../../core/services/channel.store';
import { KnowledgeStore } from '../../../core/services/knowledge.store';
import { SharedNotes } from '../../../core/services/shared-notes';
import { TenantContext } from '../../../core/tenant/tenant-context';
import { CanvasSession } from './canvas-session';
import { KnowledgePanel } from './knowledge-panel';

const page = (patch: Partial<KnowledgePage> = {}): KnowledgePage =>
  ({
    id: 'p1',
    collectionId: 'c1',
    title: 'Guia',
    body: 'texto base',
    version: 2,
    references: [],
    ...patch,
  }) as KnowledgePage;
const conflict = () =>
  Object.assign(new Error(JSON.stringify({ error: 'KnowledgeVersionConflict' })), { status: 409 });

describe('KnowledgePanel (BUG-050)', () => {
  const api = {
    getPage: vi.fn(),
    updatePage: vi.fn(),
    history: vi.fn(),
    listCollections: vi.fn(),
    listPages: vi.fn(),
    createCollection: vi.fn(),
    createPage: vi.fn(),
    search: vi.fn(),
  };
  const canvas = {
    active: signal(false),
    status: signal('online'),
    body: signal('texto do grupo'),
    peers: signal([]),
    snapshots: signal([]),
    error: signal(null),
    open: vi.fn(),
    close: vi.fn(),
    put: vi.fn(),
    compose: vi.fn(),
  };
  const scrolled = vi.fn();
  let fixture: ComponentFixture<KnowledgePanel>;
  let store: KnowledgeStore;

  /** The answer, the drawing and the focus each take a turn. */
  const settle = async () => {
    for (let turn = 0; turn < 4; turn++) {
      await new Promise((done) => setTimeout(done));
      fixture.detectChanges();
    }
  };
  const all = (id: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const el = (id: string) => all(id)[0];
  const click = async (id: string) => {
    el(id).focus();
    el(id).click();
    await settle();
  };
  const write = async (id: string, text: string) => {
    const field = el(id) as HTMLInputElement;
    field.value = text;
    field.dispatchEvent(new Event('input'));
    await settle();
  };
  /** Bob wrote, the other person saved first, and Bob saves over an old version. */
  const untilConflict = async (theirs: Partial<KnowledgePage> = { body: 'texto dela' }) => {
    await write('knowledge-body', 'meu texto');
    api.getPage.mockResolvedValue(page({ version: 3, ...theirs }));
    await click('knowledge-save');
  };

  beforeEach(async () => {
    localStorage.clear();
    scrolled.mockReset();
    // jsdom has no scrollIntoView: this only shows who asked for it.
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        scrolled(this.getAttribute('data-testid'));
      },
    });
    canvas.active.set(false);
    canvas.put.mockReset();
    for (const call of Object.values(api)) call.mockReset();
    api.getPage.mockResolvedValue(page());
    api.updatePage.mockImplementation(async () => {
      // A browser takes the focus from a button that is switched off; jsdom does not.
      (document.activeElement as HTMLElement).blur();
      throw conflict();
    });
    api.history.mockResolvedValue([]);
    api.listPages.mockResolvedValue([]);
    api.listCollections.mockResolvedValue({ items: [], canEdit: true, canManage: false });
    TestBed.configureTestingModule({
      imports: [KnowledgePanel],
      providers: [
        { provide: KnowledgeApiService, useValue: api },
        { provide: CanvasSession, useValue: canvas },
        {
          provide: ChannelStore,
          useValue: { isDemo: () => false, activeWorkspace: () => ({ id: 'ws' }), activeChannelId: () => null },
        },
      ],
    });
    TestBed.inject(TenantContext).setContext({ userId: 'bob' });
    store = TestBed.inject(KnowledgeStore);
    fixture = TestBed.createComponent(KnowledgePanel);
    store.openPanel();
    await settle();
    await store.selectPage('p1');
    await settle();
  });

  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('shows a conflict once, in view, and leaves the keyboard on Save', async () => {
    await untilConflict();
    expect(all('knowledge-conflict')).toHaveLength(1);
    expect(all('knowledge-alert')).toHaveLength(0);
    expect(scrolled.mock.calls).toEqual([['knowledge-conflict']]);
    expect(document.activeElement).toBe(el('knowledge-save'));
  });

  it('shows it again, in view, to who saves again', async () => {
    await untilConflict();
    scrolled.mockReset();
    let refuse!: (error: unknown) => void;
    api.updatePage.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    await click('knowledge-save');
    expect(all('knowledge-conflict')).toHaveLength(0);
    refuse(conflict());
    await settle();
    expect(all('knowledge-conflict')).toHaveLength(1);
    expect(scrolled.mock.calls).toEqual([['knowledge-conflict']]);
  });

  it('after Recarregar, my text waits in view with the version it came from, and the keyboard goes to it', async () => {
    await untilConflict();
    scrolled.mockReset();
    await click('knowledge-reload');
    expect((el('knowledge-body') as HTMLTextAreaElement).value).toBe('texto dela');
    const note = el('knowledge-mine');
    expect(note.textContent).toContain(fillTemplate(ui.knowledgeMine, { version: 2 }));
    expect(note.textContent).toContain('meu texto');
    expect(note.textContent).not.toContain(ui.knowledgeTitleLabel);
    expect(scrolled.mock.calls).toEqual([['knowledge-mine']]);
    expect(document.activeElement).toBe(note);
  });

  it('names a title that was not saved, and does not pass the page text for mine', async () => {
    await write('knowledge-edit-title', 'Titulo meu');
    api.getPage.mockResolvedValue(page({ version: 3, body: 'texto dela' }));
    await click('knowledge-save');
    await click('knowledge-reload');
    expect(el('knowledge-mine').textContent).toContain(`${ui.knowledgeTitleLabel}: Titulo meu`);
    expect(el('knowledge-mine').querySelector('pre')).toBeNull();
  });

  it('after Usar or Descartar the keyboard goes on to Save', async () => {
    await untilConflict();
    await click('knowledge-reload');
    await click('knowledge-use-mine');
    expect((el('knowledge-body') as HTMLTextAreaElement).value).toBe('meu texto');
    expect(all('knowledge-mine')).toHaveLength(0);
    expect(document.activeElement).toBe(el('knowledge-save'));

    api.getPage.mockResolvedValue(page({ version: 4, body: 'texto dela de novo' }));
    await store.reloadPage();
    await settle();
    await click('knowledge-discard-mine');
    expect(all('knowledge-mine')).toHaveLength(0);
    expect(document.activeElement).toBe(el('knowledge-save'));
  });

  it('offers someone who can no longer edit only to discard', async () => {
    await untilConflict();
    api.listCollections.mockResolvedValue({ items: [], canEdit: false, canManage: false });
    await store.reload();
    await store.reloadPage();
    await settle();
    expect(el('knowledge-mine').textContent).toContain('meu texto');
    expect(all('knowledge-use-mine')).toHaveLength(0);
    await click('knowledge-discard-mine');
    expect(all('knowledge-mine')).toHaveLength(0);
    // There is no Save to go on to.
    expect(document.activeElement).toBe(el('knowledge-edit-title'));
  });

  it('does not take the keyboard from someone who went on writing', async () => {
    await untilConflict();
    let answer!: (value: KnowledgePage) => void;
    api.getPage.mockReturnValue(new Promise((done) => (answer = done)));
    await click('knowledge-reload');
    el('knowledge-body').focus();
    answer(page({ version: 3, body: 'texto dela' }));
    await settle();
    expect(all('knowledge-mine')).toHaveLength(1);
    expect(document.activeElement).toBe(el('knowledge-body'));
  });

  describe('an error', () => {
    const failure = new TypeError('Failed to fetch');
    const shown = () => all('knowledge-alert').map((item) => item.textContent);

    it.each([
      ['collection', 'createCollection', 'knowledge-collection-title', 'knowledge-create-collection'],
      ['page', 'createPage', 'knowledge-page-title', 'knowledge-create-page'],
    ] as const)('of a new %s shows by its button, and the name stays to try again', async (_, call, name, button) => {
      const answering = (answer: () => unknown) =>
        api[call].mockImplementation(async () => {
          (document.activeElement as HTMLElement).blur();
          return answer();
        });
      await store.selectCollection('c1');
      await settle();
      answering(() => {
        throw failure;
      });
      await write(name, 'Processos');
      await click(button);
      expect(shown()).toEqual([ui.knowledgeSaveError]);
      expect(document.activeElement).toBe(el(button));
      expect(scrolled.mock.calls).toEqual([['knowledge-alert']]);
      expect(el(button).closest('.knowledge__bloco')?.contains(el('knowledge-alert'))).toBe(true);
      expect((el(name) as HTMLInputElement).value).toBe('Processos');

      answering(() => ({ id: 'p1' }));
      await click(button);
      expect(shown()).toEqual([]);
      expect((el(name) as HTMLInputElement).value).toBe('');
      expect(document.activeElement).toBe(el(button));
    });

    it('of saving shows by Save, and one of searching by the search', async () => {
      api.updatePage.mockRejectedValue(failure);
      await write('knowledge-body', 'meu texto');
      await click('knowledge-save');
      expect(shown()).toEqual([ui.knowledgeSaveError]);
      expect(el('knowledge-save').closest('form')?.contains(el('knowledge-alert'))).toBe(true);

      api.search.mockRejectedValue(failure);
      await write('knowledge-search', 'guia');
      expect(shown()).toEqual([ui.knowledgeLoadError]);
      expect(el('knowledge-alert').closest('.knowledge__bloco')).toBeNull();
      expect(scrolled.mock.calls).toEqual([['knowledge-alert'], ['knowledge-alert']]);
    });
  });

  it('when co-editing opens over text from the plain field, the text waits and Usar puts it in the shared one', async () => {
    await write('knowledge-body', 'escrito no campo simples');
    el('knowledge-body').focus();
    canvas.active.set(true);
    await settle();
    expect(el('canvas-body')).toBeTruthy();
    expect(el('knowledge-mine').textContent).toContain('escrito no campo simples');
    expect(document.activeElement).toBe(el('knowledge-mine'));
    await click('knowledge-use-mine');
    const [note] = canvas.put.mock.lastCall!;
    expect(canvas.put).toHaveBeenCalledOnce();
    expect(note).toMatchObject({ version: 2, title: null, body: 'escrito no campo simples' });
    expect(all('knowledge-mine')).toHaveLength(1);
    // The server has it.
    (canvas.open.mock.lastCall![2] as SharedNotes).there(note);
    await settle();
    expect(all('knowledge-mine')).toHaveLength(0);
    expect(document.activeElement).toBe(el('knowledge-save'));

    // Save sends the text back as the server has it now, never the one of the plain field.
    api.getPage.mockResolvedValue(page({ version: 4, body: 'texto do grupo, de agora' }));
    await click('knowledge-save');
    expect(api.updatePage.mock.lastCall?.[2]).toEqual({ version: 4, title: 'Guia', body: 'texto do grupo, de agora' });
  });

  it('what was written together and lost its place waits in a note of its page', async () => {
    const [workspaceId, pageId, notes] = canvas.open.mock.lastCall! as [string, string, SharedNotes];
    expect([workspaceId, pageId]).toEqual(['ws', 'p1']);
    notes.aside('escrito sem rede');
    await settle();
    expect(el('knowledge-mine').textContent).toContain('escrito sem rede');
    expect(el('knowledge-mine').textContent).toContain(fillTemplate(ui.knowledgeMine, { version: 2 }));

    api.getPage.mockResolvedValue(page({ id: 'p2', title: 'Outra' }));
    await store.selectPage('p2');
    await settle();
    notes.aside('mais, da pagina de antes');
    await settle();
    expect(all('knowledge-mine')).toHaveLength(0);
    api.getPage.mockResolvedValue(page());
    await store.selectPage('p1');
    await settle();
    expect(all('knowledge-mine').map((note) => note.querySelector('pre')?.textContent)).toEqual([
      'escrito sem rede',
      'mais, da pagina de antes',
    ]);
  });
});
