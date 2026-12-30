import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowledgeApiService, KnowledgePage, KnowledgeVersion } from '../api/knowledge-api.service';
import { ui } from '../i18n/strings';
import { TenantContext } from '../tenant/tenant-context';
import { ChannelStore } from './channel.store';
import { KnowledgeDrafts } from './knowledge-drafts';
import { KnowledgeStore } from './knowledge.store';
import { BodyNote } from './shared-notes';

// BUG-050: a version conflict must never cost the person the text they wrote.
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
const refused = (status: number, code: string) =>
  Object.assign(new Error(JSON.stringify({ error: code })), { status });
const conflict = () => refused(409, 'KnowledgeVersionConflict');
/** An answer that only arrives when the test says so. */
const late = <T>() => {
  let answer!: (value: T) => void;
  let refuse!: (error: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => {
    answer = resolve;
    refuse = reject;
  });
  return { promise, answer, refuse };
};

describe('KnowledgeStore (BUG-050)', () => {
  const api = {
    getPage: vi.fn(),
    updatePage: vi.fn(),
    history: vi.fn(),
    restore: vi.fn(),
    removePage: vi.fn(),
    listCollections: vi.fn(),
    listPages: vi.fn(),
    createCollection: vi.fn(),
    createPage: vi.fn(),
    search: vi.fn(),
  };
  let store: KnowledgeStore;

  const enter = (userId = 'bob') => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: KnowledgeApiService, useValue: api },
        {
          provide: ChannelStore,
          useValue: { isDemo: () => false, activeWorkspace: () => ({ id: 'ws' }), activeChannelId: () => null },
        },
      ],
    });
    TestBed.inject(TenantContext).setContext({ userId });
    store = TestBed.inject(KnowledgeStore);
  };

  beforeEach(() => {
    localStorage.clear();
    for (const call of Object.values(api)) call.mockReset();
    api.getPage.mockResolvedValue(page());
    api.updatePage.mockRejectedValue(conflict());
    api.history.mockResolvedValue([]);
    api.listCollections.mockResolvedValue({ items: [], canEdit: true, canManage: true });
    api.listPages.mockResolvedValue([]);
    enter();
  });

  const openAndWrite = async (text: string) => {
    await store.selectPage('p1');
    store.setBody(text);
  };
  /** The other person saved: this is the page from now on. */
  const theySaved = (patch: Partial<KnowledgePage>) => api.getPage.mockResolvedValue(page(patch));
  const kept = () => store.mine().map(({ version, title, body }) => ({ version, title, body }));

  describe('conflict', () => {
    it('shows one notice and leaves the text in the editor', async () => {
      await openAndWrite('meu texto');
      await store.save();
      expect(store.conflict()).toBe(true);
      expect(store.error()).toBeNull();
      expect(store.body()).toBe('meu texto');
    });

    it('reload brings the new version, and my text waits beside it until I use it', async () => {
      await openAndWrite('meu texto');
      await store.save();
      theySaved({ version: 3, body: 'texto da outra pessoa' });
      await store.reloadPage();
      expect(store.conflict()).toBe(false);
      expect(store.body()).toBe('texto da outra pessoa');
      expect(kept()).toEqual([{ version: 2, title: null, body: 'meu texto' }]);
      store.useMine(store.mine()[0].id);
      expect(store.body()).toBe('meu texto');
      expect(kept()).toEqual([]);
      expect(store.draftLocal()).toBe(true);
    });

    it('a second conflict does not erase the text kept from the first', async () => {
      await openAndWrite('primeiro');
      theySaved({ version: 3, body: 'dela' });
      await store.reloadPage();
      store.setBody('dela + segundo');
      theySaved({ version: 4, body: 'dela de novo' });
      await store.reloadPage();
      expect(kept().map((item) => item.body)).toEqual(['primeiro', 'dela + segundo']);
    });

    it('using a kept text puts what was in the editor in its place, never away', async () => {
      await openAndWrite('primeiro');
      theySaved({ version: 3, body: 'dela' });
      await store.reloadPage();
      store.setBody('dela + juntado a mao');
      store.useMine(store.mine()[0].id);
      expect(store.body()).toBe('primeiro');
      expect(kept()).toEqual([{ version: 3, title: null, body: 'dela + juntado a mao' }]);
      store.useMine(store.mine()[0].id);
      expect(store.body()).toBe('dela + juntado a mao');
      expect(kept()).toEqual([{ version: 3, title: null, body: 'primeiro' }]);
    });

    it('using a kept text that is already in the editor does not leave a second copy waiting', async () => {
      await openAndWrite('meu texto');
      theySaved({ version: 3, body: 'dela' });
      await store.reloadPage();
      store.setBody('meu texto');
      store.useMine(store.mine()[0].id);
      expect([store.body(), kept()]).toEqual(['meu texto', []]);

      store.setTitle('Titulo de antes');
      theySaved({ version: 4, body: 'dela de novo' });
      await store.reloadPage();
      store.setBody('meu texto');
      store.setTitle('Titulo de agora');
      store.useMine(store.mine()[0].id);
      expect([store.title(), store.body()]).toEqual(['Titulo de antes', 'meu texto']);
      expect(kept()).toEqual([{ version: 4, title: 'Titulo de agora', body: null }]);
    });

    it('using a kept text that the page at hand has does not end it: that page may be an old one', async () => {
      await store.selectPage('p1');
      const note = { id: 'n1', version: 1, title: null, body: 'texto base' };
      store.sharedNotes(store.page()!, vi.fn()).back(note);
      store.useMine('n1');
      expect([store.body(), store.draftLocal(), kept()]).toEqual([
        'texto base',
        false,
        [{ version: 1, title: null, body: 'texto base' }],
      ]);
      // The page of now does not have it.
      theySaved({ version: 3, body: 'dela' });
      await store.reloadPage();
      expect([store.body(), kept()]).toEqual(['dela', [{ version: 1, title: null, body: 'texto base' }]]);
      store.useMine('n1');
      expect([store.body(), store.draftLocal(), kept()]).toEqual([
        'texto base',
        true,
        [],
      ]);
    });

    it('using a kept text leaves in its field what it does not cover', async () => {
      await openAndWrite('meu texto');
      theySaved({ version: 3, body: 'dela' });
      await store.reloadPage();
      store.setTitle('Titulo de agora');
      store.useMine(store.mine()[0].id);
      expect([store.title(), store.body()]).toEqual(['Titulo de agora', 'meu texto']);
      expect(kept()).toEqual([]);

      theySaved({ version: 4, title: 'Titulo de agora', body: 'dela de novo' });
      await store.reloadPage();
      store.discardMine(store.mine()[0].id);
      store.setTitle('Titulo meu');
      theySaved({ version: 5, title: 'Titulo dela', body: 'dela de novo' });
      await store.reloadPage();
      store.setBody('texto de agora');
      store.useMine(store.mine()[0].id);
      expect([store.title(), store.body()]).toEqual(['Titulo meu', 'texto de agora']);
      expect(kept()).toEqual([]);
    });

    it('using my body leaves the title the other person gave', async () => {
      await openAndWrite('meu texto');
      theySaved({ version: 3, title: 'Titulo dela' });
      await store.reloadPage();
      store.useMine(store.mine()[0].id);
      expect([store.title(), store.body()]).toEqual(['Titulo dela', 'meu texto']);
    });

    it('using my title leaves the body the other person wrote', async () => {
      await store.selectPage('p1');
      store.setTitle('Titulo meu');
      theySaved({ version: 3, body: 'uma hora de trabalho dela' });
      await store.reloadPage();
      expect(kept()).toEqual([{ version: 2, title: 'Titulo meu', body: null }]);
      store.useMine(store.mine()[0].id);
      expect([store.title(), store.body()]).toEqual(['Titulo meu', 'uma hora de trabalho dela']);
    });

    it('writing and undoing leaves nothing behind', async () => {
      await openAndWrite('texto basex');
      store.setBody('texto base');
      expect(store.draftLocal()).toBe(false);
      theySaved({ version: 3, body: 'dela' });
      await store.reloadPage();
      expect(kept()).toEqual([]);
      expect(store.body()).toBe('dela');
    });

    it('without network, reload keeps the notice, the button to try again and the text', async () => {
      await openAndWrite('meu texto');
      await store.save();
      api.getPage.mockRejectedValue(new TypeError('Failed to fetch'));
      await store.reloadPage();
      expect(store.conflict()).toBe(true);
      expect(store.error()).toEqual({ place: 'page', text: ui.knowledgeLoadError });
      expect(store.body()).toBe('meu texto');
    });

    it.each([
      ['reloading', () => store.reloadPage()],
      ['going to another page', () => store.selectPage('p2')],
      ['going to another collection', () => store.selectCollection('c2')],
    ])('%s counts what is in the editor even if another tab cleared the stored copy', async (_, leave) => {
      await openAndWrite('meu texto');
      localStorage.clear();
      theySaved({ version: 3, body: 'salvo na outra aba' });
      await leave();
      await store.selectPage('p1');
      expect(kept().map((item) => item.body)).toEqual(['meu texto']);
    });

    it('saving again shows the notice again', async () => {
      await openAndWrite('meu texto');
      await store.save();
      const answer = late<KnowledgePage>();
      api.updatePage.mockReturnValue(answer.promise);
      const saving = store.save();
      expect(store.conflict()).toBe(false);
      answer.refuse(conflict());
      await saving;
      expect(store.conflict()).toBe(true);
    });
  });

  describe('what was not saved', () => {
    it('is still there after a browser reload, over the same version or another', async () => {
      await openAndWrite('meu texto');
      enter();
      await store.selectPage('p1');
      expect(store.body()).toBe('meu texto');
      expect(store.draftLocal()).toBe(true);
      theySaved({ version: 3, body: 'dela' });
      enter();
      await store.selectPage('p1');
      expect(store.body()).toBe('dela');
      expect(kept().map((item) => item.body)).toEqual(['meu texto']);
    });

    it('never reaches another person in the same browser (BUG-055)', async () => {
      await openAndWrite('segredo do bob');
      enter('alice');
      await store.selectPage('p1');
      expect(store.body()).toBe('texto base');
      expect(store.draftLocal()).toBe(false);
      theySaved({ version: 3 });
      await store.reloadPage();
      expect(kept()).toEqual([]);
    });

    it('is not taken for the text of who signs in on another tab: the panel closes, and starts over (BUG-055)', async () => {
      const lists = () => [store.collections(), store.pages(), store.results()].map((list) => list?.length ?? null);
      api.listCollections.mockResolvedValue({ items: [{ id: 'c1' }], canEdit: true, canManage: true });
      api.listPages.mockResolvedValue([{ id: 'p1' }]);
      api.search.mockResolvedValue([{ id: 'p1' }]);
      store.openPanel();
      await store.selectCollection('c1');
      await store.search('guia');
      await openAndWrite('primeiro');
      theySaved({ version: 3, body: 'dela' });
      await store.reloadPage();
      store.setBody('segredo do bob');
      const answer = late<KnowledgePage>();
      api.getPage.mockReturnValueOnce(answer.promise);
      const clicked = store.selectPage('p2');
      expect([lists(), kept().length]).toEqual([[1, 1, 1], 1]);
      const stored = { ...localStorage };

      TestBed.inject(TenantContext).setContext({ userId: 'alice' });
      TestBed.tick();
      expect([store.page(), store.selectedCollectionId(), lists(), kept()]).toEqual([null, null, [0, 0, null], []]);
      // What was typed in the panel for a new page, or in the search, goes with it.
      expect(store.panelOpen()).toBe(false);
      // Neither does the page someone else asked for.
      answer.answer(page({ id: 'p2' }));
      await clicked;
      expect(store.page()).toBeNull();
      expect({ ...localStorage }).toEqual(stored);

      await store.selectPage('p1');
      expect([store.body(), store.draftLocal(), kept()]).toEqual(['dela', false, []]);
      store.setBody('texto da alice');
      expect(JSON.parse(localStorage.getItem('vc.kb.draft.alice|p1')!).body).toBe('texto da alice');
    });

    it('stays on screen when the session expires, and when the same person signs in again', async () => {
      await openAndWrite('meu texto');
      for (const userId of [null, 'bob']) {
        TestBed.inject(TenantContext).setContext({ userId });
        TestBed.tick();
        expect([store.page()?.id, store.body()]).toEqual(['p1', 'meu texto']);
      }
    });

    it('is still offered after a conflict when logout did not get to leave the app', async () => {
      await store.selectPage('p1');
      TestBed.inject(KnowledgeDrafts).logout();
      store.setBody('escrito depois');
      theySaved({ version: 3, body: 'dela' });
      await store.reloadPage();
      expect(kept().map((item) => item.body)).toEqual(['escrito depois']);
    });

    it('only goes when I discard it', async () => {
      await openAndWrite('meu texto');
      theySaved({ version: 3, body: 'dela' });
      await store.reloadPage();
      store.discardMine(store.mine()[0].id);
      expect(kept()).toEqual([]);
      await store.selectPage('p1');
      expect(kept()).toEqual([]);
    });

    it('survives restoring a version, and a conflict there is a single notice', async () => {
      await openAndWrite('meu texto');
      api.restore.mockResolvedValue(page({ version: 3, body: 'versao antiga' }));
      theySaved({ version: 3, body: 'versao antiga' });
      await store.restore(1);
      expect(store.body()).toBe('versao antiga');
      expect(kept().map((item) => item.body)).toEqual(['meu texto']);
      api.restore.mockRejectedValue(conflict());
      await store.restore(1);
      expect(store.conflict()).toBe(true);
      expect(store.error()).toBeNull();
    });
  });

  it('goes with the page when it is deleted', async () => {
    await store.selectCollection('c1');
    await openAndWrite('primeiro');
    theySaved({ version: 3, body: 'dela' });
    await store.reloadPage();
    store.setBody('segundo');
    expect(Object.keys(localStorage)).toHaveLength(2);
    await store.removePage();
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it('a deletion answered late leaves the person on the page opened meanwhile', async () => {
    api.listPages.mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]);
    await store.selectCollection('c1');
    await openAndWrite('meu texto');
    const answer = late<void>();
    api.removePage.mockReturnValue(answer.promise);
    const removing = store.removePage();
    api.getPage.mockResolvedValue(page({ id: 'p2', title: 'Outra' }));
    await store.selectPage('p2');
    answer.answer();
    await removing;
    expect([store.page()?.id, store.pages().map(({ id }) => id)]).toEqual(['p2', ['p2']]);
    expect(Object.keys(localStorage)).toEqual([]);
  });

  describe('saving', () => {
    it('leaves nothing behind once the page has the text', async () => {
      await openAndWrite('meu texto');
      api.updatePage.mockResolvedValue(page({ version: 3, body: 'meu texto' }));
      await store.save();
      expect(store.page()?.version).toBe(3);
      expect(store.draftLocal()).toBe(false);
      expect(Object.keys(localStorage)).toEqual([]);
    });

    it('keeps what was typed while it was on its way (BUG-056)', async () => {
      const answer = late<KnowledgePage>();
      api.updatePage.mockReturnValue(answer.promise);
      await openAndWrite('parte um');
      const saving = store.save();
      expect(store.saving()).toBe(true);
      store.setBody('parte um e parte dois');
      store.setTitle('Guia novo');
      answer.answer(page({ version: 3, body: 'parte um' }));
      await saving;
      expect(store.saving()).toBe(false);
      expect([store.title(), store.body()]).toEqual(['Guia novo', 'parte um e parte dois']);
      expect(store.draftLocal()).toBe(true);
      // The next save goes over the new version: no conflict with oneself.
      const typed = { title: 'Guia novo', body: 'parte um e parte dois' };
      api.updatePage.mockResolvedValue(page({ version: 4, ...typed }));
      await store.save();
      expect(api.updatePage.mock.lastCall?.[2]).toEqual({ version: 3, ...typed });
    });

    it('also when it puts the text back as it was', async () => {
      const answer = late<KnowledgePage>();
      api.updatePage.mockReturnValue(answer.promise);
      await openAndWrite('meu texto');
      const saving = store.save();
      store.setBody('texto base');
      answer.answer(page({ version: 3, body: 'meu texto' }));
      await saving;
      expect([store.page()?.version, store.body(), store.draftLocal()]).toEqual([3, 'texto base', true]);
    });

    it('does not pull the person back to a page they left, nor lose what they typed there', async () => {
      const answer = late<KnowledgePage>();
      api.updatePage.mockReturnValue(answer.promise);
      await openAndWrite('parte um');
      const saving = store.save();
      store.setBody('parte um e parte dois');
      api.getPage.mockResolvedValue(page({ id: 'p2', title: 'Outra', body: 'outra pagina' }));
      await store.selectPage('p2');
      answer.answer(page({ version: 3, body: 'parte um' }));
      await saving;
      expect([store.page()?.id, store.body()]).toEqual(['p2', 'outra pagina']);
      theySaved({ version: 3, body: 'parte um' });
      await store.selectPage('p1');
      expect(store.body()).toBe('parte um');
      expect(kept()).toEqual([{ version: 2, title: null, body: 'parte um e parte dois' }]);
    });

    it('leaves alone what is written on another page, also with the first still edited together', async () => {
      const answer = late<KnowledgePage>();
      api.updatePage.mockReturnValue(answer.promise);
      await store.selectPage('p1');
      store.setTitle('Titulo meu');
      const drafts = TestBed.inject(KnowledgeDrafts);
      drafts.setLive(drafts.identity('p1'), true);
      const saving = store.save(true);
      api.getPage.mockResolvedValue(page({ id: 'p2', title: 'Outra', body: 'outra pagina' }));
      await store.selectPage('p2');
      store.setBody('escrito na outra');
      answer.answer(page({ version: 3, title: 'Titulo meu' }));
      await saving;
      expect([store.page()?.id, store.body(), kept()]).toEqual(['p2', 'escrito na outra', []]);
    });

    it('what it saves after the person left the page does not wait there as not saved', async () => {
      const answer = late<KnowledgePage>();
      api.updatePage.mockReturnValue(answer.promise);
      await openAndWrite('meu texto');
      // The server trims it.
      store.setTitle('Titulo meu ');
      const saving = store.save();
      api.getPage.mockResolvedValue(page({ id: 'p2', title: 'Outra' }));
      await store.selectPage('p2');
      answer.answer(page({ version: 3, title: 'Titulo meu', body: 'meu texto' }));
      await saving;
      expect(Object.keys(localStorage)).toEqual([]);
      theySaved({ version: 4, title: 'Titulo dela', body: 'meu texto, e o dela' });
      await store.selectPage('p1');
      expect([store.title(), store.body(), kept()]).toEqual(['Titulo dela', 'meu texto, e o dela', []]);
    });

    it('nor does the text of the others, on a page opened again before the answer', async () => {
      const answer = late<KnowledgePage>();
      api.updatePage.mockReturnValue(answer.promise);
      await store.selectPage('p1');
      store.setTitle('Titulo meu');
      const saving = store.save(true);
      // They write together: the text changes, and the version does not.
      theySaved({ body: 'dela. texto base' });
      await store.selectCollection('c1');
      await store.selectPage('p1');
      expect([store.title(), store.body()]).toEqual(['Titulo meu', 'dela. texto base']);
      answer.answer(page({ version: 3, title: 'Titulo meu', body: 'dela, mais. dela. texto base' }));
      await saving;
      expect([store.title(), store.body()]).toEqual(['Titulo meu', 'dela, mais. dela. texto base']);
      expect([store.page()?.version, store.draftLocal(), kept()]).toEqual([3, false, []]);
    });

    it('a late answer does not bring back an older page than the one now open', async () => {
      const answer = late<KnowledgePage>();
      api.updatePage.mockReturnValue(answer.promise);
      await openAndWrite('meu texto');
      const saving = store.save();
      api.getPage.mockResolvedValue(page({ id: 'p2', title: 'Outra' }));
      await store.selectPage('p2');
      theySaved({ version: 4, body: 'dela, depois do meu' });
      await store.selectPage('p1');
      expect(kept()).toHaveLength(1);
      store.setTitle('Titulo meu');
      answer.answer(page({ version: 3, body: 'meu texto' }));
      await saving;
      expect([store.page()?.version, store.body()]).toEqual([4, 'dela, depois do meu']);
      // It was saved, and she wrote over it since. What came after is over her version.
      expect([kept(), store.title()]).toEqual([[], 'Titulo meu']);
      await store.reloadPage();
      expect([store.title(), store.draftLocal()]).toEqual(['Titulo meu', true]);
    });

    it('a late conflict names the page it is about, and does not mark the one now open', async () => {
      const answer = late<KnowledgePage>();
      api.updatePage.mockReturnValue(answer.promise);
      await openAndWrite('meu texto');
      const saving = store.save();
      api.getPage.mockResolvedValue(page({ id: 'p2', title: 'Outra' }));
      await store.selectPage('p2');
      answer.refuse(conflict());
      await saving;
      expect(store.conflict()).toBe(false);
      expect(store.error()).toEqual({ place: 'top', text: `Guia: ${ui.knowledgeConflict}` });
    });

    it('says so, and keeps the text, when a page edited together ignores it (BUG-057)', async () => {
      await store.selectPage('p1');
      store.setTitle('Titulo meu');
      store.setBody('escrito no campo simples');
      api.updatePage.mockResolvedValue(page({ version: 3, title: 'Titulo meu', body: 'texto do grupo' }));
      await store.save();
      expect(store.error()).toEqual({ place: 'page', text: ui.knowledgeBodyNotSaved });
      expect([store.title(), store.body()]).toEqual(['Titulo meu', 'escrito no campo simples']);
      // An error in the history does not take the place of this one.
      api.history.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      await store.save();
      expect(store.error()?.text).toBe(ui.knowledgeBodyNotSaved);
      expect(store.draftLocal()).toBe(true);
      // Co-editing opened after all: its text rules, and mine waits beside it.
      store.setBodyAside();
      expect(store.body()).toBe('texto do grupo');
      expect(kept()).toEqual([{ version: 3, title: null, body: 'escrito no campo simples' }]);
    });

    it('keeps the text also when co-editing opens in the same instant as the answer', async () => {
      const answer = late<KnowledgePage>();
      api.updatePage.mockReturnValue(answer.promise);
      await openAndWrite('escrito no campo simples');
      const saving = store.save();
      store.setTitle('Titulo meu');
      // The panel did not see it yet.
      const drafts = TestBed.inject(KnowledgeDrafts);
      drafts.setLive(drafts.identity('p1'), true);
      answer.answer(page({ version: 3, body: 'texto do grupo' }));
      await saving;
      expect([store.title(), store.body()]).toEqual(['Titulo meu', 'texto do grupo']);
      expect(kept()).toEqual([{ version: 2, title: null, body: 'escrito no campo simples' }]);
    });

    it('leaves the title in its field when co-editing takes the place of the body', async () => {
      await store.selectPage('p1');
      store.setTitle('Titulo meu');
      store.setBody('escrito no campo simples');
      expect(store.setBodyAside()).toBe(true);
      expect([store.title(), store.body()]).toEqual(['Titulo meu', 'texto base']);
      expect(kept()).toEqual([{ version: 2, title: null, body: 'escrito no campo simples' }]);
      expect(store.setBodyAside()).toBe(false);
    });

    it('and the body stays in the browser, which may have no room for both places', async () => {
      await openAndWrite('escrito no campo simples');
      const { setItem } = Storage.prototype;
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
        if (Object.keys(this).some((other) => other !== key)) throw new DOMException('cheio', 'QuotaExceededError');
        setItem.call(this, key, value);
      });
      store.setBodyAside();
      vi.restoreAllMocks();
      // The tab closes.
      enter();
      expect(TestBed.inject(KnowledgeDrafts).kept('p1')).toMatchObject([{ body: 'escrito no campo simples' }]);
    });

    it('does not say so to who only renamed a page the others went on writing', async () => {
      await store.selectPage('p1');
      store.setTitle('Titulo meu');
      api.updatePage.mockResolvedValue(page({ version: 3, title: 'Titulo meu', body: 'mais novo do grupo' }));
      await store.save();
      expect(store.error()).toBeNull();
      expect(store.body()).toBe('mais novo do grupo');
      expect(store.draftLocal()).toBe(false);
    });

    it('with co-editing open, the shared text is not mine to compare', async () => {
      await store.selectPage('p1');
      store.setTitle('Titulo meu');
      api.updatePage.mockResolvedValue(page({ version: 3, title: 'Titulo meu', body: 'mais novo do grupo' }));
      await store.save(true);
      expect(store.error()).toBeNull();
      expect(store.body()).toBe('mais novo do grupo');
      expect(store.draftLocal()).toBe(false);
    });
  });

  describe('a page edited together', () => {
    it('gets versions by itself: saving there is only a conflict when someone gave it another title', async () => {
      let now = page();
      api.getPage.mockImplementation(async () => now);
      api.updatePage.mockImplementation(async (_workspace: string, _id: string, sent: KnowledgePage) => {
        if (sent.version !== now.version) throw conflict();
        return (now = { ...now, title: sent.title, body: sent.body, version: now.version + 1 });
      });
      await store.selectPage('p1');
      store.setTitle('Titulo meu');
      // The server takes the body too once co-editing is switched off there: it goes back as it is now.
      now = page({ version: 5, body: 'mais novo do grupo' });
      await store.save(true);
      expect([store.conflict(), store.error(), store.page()?.version]).toEqual([false, null, 6]);
      expect([now.title, now.body]).toEqual(['Titulo meu', 'mais novo do grupo']);
      now = page({ version: 7, title: 'Titulo dela' });
      store.setTitle('Titulo meu, melhor');
      await store.save(true);
      expect([store.conflict(), now.title, store.title()]).toEqual([true, 'Titulo dela', 'Titulo meu, melhor']);
    });

    it('does not send the title of who left once the page tells that someone else signed in (BUG-055)', async () => {
      await store.selectPage('p1');
      store.setTitle('Titulo do bob');
      api.getPage.mockImplementationOnce(async () => {
        TestBed.inject(TenantContext).setContext({ userId: 'alice' });
        return page();
      });
      await store.save(true);
      expect(api.updatePage).not.toHaveBeenCalled();
      expect(store.saving()).toBe(false);
    });

    it('does not lose a note to an answer from before "Desfazer" got there', async () => {
      await store.selectPage('p1');
      const drafts = TestBed.inject(KnowledgeDrafts);
      const live = drafts.identity('p1');
      drafts.setLive(live, true);
      const answer = late<KnowledgePage>();
      api.getPage.mockReturnValueOnce(answer.promise);
      const opening = store.selectPage('p1');
      drafts.keep('p1', { version: 1, title: null, body: 'meu texto' });
      drafts.setLive(live, false);
      answer.answer(page({ body: 'meu texto' }));
      await opening;
      expect(kept()).toEqual([{ version: 1, title: null, body: 'meu texto' }]);
      // Nor to the one of a title saved there.
      api.updatePage.mockResolvedValue(page({ version: 3, body: 'meu texto' }));
      await store.save(true);
      expect([store.page()?.version, kept()]).toEqual([3, [{ version: 1, title: null, body: 'meu texto' }]]);
    });
  });

  describe('using a kept text in co-editing', () => {
    /** Bob has a note with a title and a body, and co-editing is open. */
    const withNote = async () => {
      await store.selectPage('p1');
      store.setTitle('Titulo meu');
      store.setBody('meu texto');
      theySaved({ version: 3, body: 'texto do grupo' });
      await store.reloadPage();
      expect(kept()).toHaveLength(1);
    };

    it('hands the note over, and leaves its title as a draft', async () => {
      await withNote();
      const share = vi.fn<(note: BodyNote) => void>();
      const { id } = store.mine()[0];
      store.useMine(id, share);
      const mine = { id, version: 2, title: 'Titulo meu', body: 'meu texto' };
      expect(share).toHaveBeenCalledExactlyOnceWith(mine);
      expect([store.title(), store.body(), store.draftLocal()]).toEqual(['Titulo meu', 'texto do grupo', true]);
      // Trying again does not make a second one out of the title already in the field.
      store.useMine(id, share);
      expect(kept()).toHaveLength(1);

      // Whoever has the shared text tells when the note goes, and if it comes back.
      const changed = vi.fn();
      const notes = store.sharedNotes(store.page()!, changed);
      notes.there(mine);
      expect([kept(), changed.mock.calls.length]).toEqual([[], 1]);
      notes.back(mine);
      notes.back(mine);
      expect(kept()).toEqual([{ version: 2, title: null, body: 'meu texto' }]);
      expect(changed).toHaveBeenCalledTimes(2);
    });

    it('has nothing to hand over when only the title was not saved', async () => {
      await store.selectPage('p1');
      store.setTitle('Titulo meu');
      theySaved({ version: 3, body: 'texto do grupo' });
      await store.reloadPage();
      const share = vi.fn();
      store.useMine(store.mine()[0].id, share);
      expect(share).not.toHaveBeenCalled();
      expect([store.title(), kept()]).toEqual(['Titulo meu', []]);
    });
  });

  describe('where an error shows', () => {
    it('next to what was clicked', async () => {
      const failure = new TypeError('Failed to fetch');
      api.createCollection.mockRejectedValue(failure);
      expect(await store.createCollection('Nova', 'workspace')).toBe(false);
      expect(store.error()).toEqual({ place: 'collections', text: ui.knowledgeSaveError });
      expect(await store.createCollection('Do canal', 'channel')).toBe(false);
      expect(store.error()?.place).toBe('collections');

      await store.selectCollection('c1');
      expect(store.error()).toBeNull();
      api.createPage.mockRejectedValue(failure);
      expect(await store.createPage('Nova')).toBe(false);
      expect(store.error()).toEqual({ place: 'pages', text: ui.knowledgeSaveError });

      await openAndWrite('meu texto');
      api.updatePage.mockRejectedValue(failure);
      await store.save();
      expect(store.error()).toEqual({ place: 'page', text: ui.knowledgeSaveError });
      // Trying again takes it away.
      api.updatePage.mockResolvedValue(page({ version: 3, body: 'meu texto' }));
      await store.save();
      expect(store.error()).toBeNull();

      api.getPage.mockRejectedValue(failure);
      await store.selectPage('p2');
      expect(store.error()).toEqual({ place: 'pages', text: ui.knowledgeLoadError });

      api.search.mockRejectedValue(failure);
      await store.search('guia');
      expect(store.error()).toEqual({ place: 'top', text: ui.knowledgeLoadError });
    });

    it('tells when a collection or a page was created', async () => {
      api.createCollection.mockResolvedValue({ id: 'c1' });
      expect(await store.createCollection('Nova', 'workspace')).toBe(true);
      api.createPage.mockResolvedValue(page());
      expect(await store.createPage('Guia')).toBe(true);
      expect(store.page()?.id).toBe('p1');
    });
  });

  it('a slower page never opens over the one chosen next', async () => {
    const slow = late<KnowledgePage>();
    api.getPage.mockReturnValueOnce(slow.promise);
    const first = store.selectPage('p1');
    api.getPage.mockResolvedValue(page({ id: 'p2', title: 'Outra' }));
    await store.selectPage('p2');
    slow.answer(page());
    await first;
    expect(store.page()?.id).toBe('p2');

    api.getPage.mockReturnValueOnce(late<KnowledgePage>().promise);
    const pending = late<KnowledgePage>();
    api.getPage.mockReturnValueOnce(pending.promise);
    void store.selectPage('p1');
    const third = store.selectPage('p1');
    await store.selectCollection('c2');
    pending.answer(page());
    await third;
    expect(store.page()).toBeNull();
  });

  it('opens the page chosen also to who went on writing on the one before, and that waits there', async () => {
    await store.selectPage('p1');
    const answer = late<KnowledgePage>();
    api.getPage.mockReturnValueOnce(answer.promise);
    const choosing = store.selectPage('p2');
    store.setBody('texto base, e mais');
    answer.answer(page({ id: 'p2', title: 'Outra', body: 'outra pagina' }));
    await choosing;
    expect([store.page()?.id, store.body(), kept()]).toEqual(['p2', 'outra pagina', []]);
    await store.selectPage('p1');
    expect([store.page()?.id, store.body(), store.draftLocal()]).toEqual(['p1', 'texto base, e mais', true]);
  });

  it('a page read again does not take the place of what was written on it since', async () => {
    await store.selectPage('p1');
    const dela = page({ version: 3, title: 'Guia dela', body: 'texto dela' });
    for (const [write, now] of [
      [() => store.setBody('texto base, e meu'), dela],
      // The field cleared, to write another title there.
      [() => store.setTitle(''), dela],
      [() => store.setTitle('G'), dela],
      [() => store.setTitle(''), page()],
      [() => store.setTitle('Guia, e meu'), dela],
    ] as const) {
      const answer = late<KnowledgePage>();
      api.getPage.mockReturnValueOnce(answer.promise);
      const reading = store.reloadPage();
      write();
      const written = [store.title(), store.body()];
      answer.answer(now);
      await reading;
      expect([store.page()?.version, store.title(), store.body(), kept()]).toEqual([2, ...written, []]);
    }
    // Asked for with it there already, it waits beside the page of now.
    theySaved({ version: 3, body: 'texto dela' });
    await store.reloadPage();
    expect([store.page()?.version, store.body()]).toEqual([3, 'texto dela']);
    expect(kept()).toEqual([{ version: 2, title: 'Guia, e meu', body: 'texto base, e meu' }]);
  });

  it.each([[[0, 1]], [[1, 0]]])('read twice, it stays in its newest version, with the answers in the order %j', async (order) => {
    await store.selectPage('p1');
    const answers = [late<KnowledgePage>(), late<KnowledgePage>()];
    for (const { promise } of answers) api.getPage.mockReturnValueOnce(promise);
    const readings = [store.reloadPage(), store.reloadPage()];
    for (const which of order) {
      answers[which].answer([page(), page({ version: 3, body: 'texto dela' })][which]);
      await readings[which];
    }
    expect([store.page()?.version, store.body()]).toEqual([3, 'texto dela']);
  });

  it('nor of a version saved since, nor of another page on its way', async () => {
    await openAndWrite('meu texto');
    const old = late<KnowledgePage>();
    api.getPage.mockReturnValueOnce(old.promise);
    const reading = store.reloadPage();
    api.updatePage.mockResolvedValue(page({ version: 3, body: 'meu texto' }));
    await store.save();
    old.answer(page());
    await reading;
    expect([store.page()?.version, store.body()]).toEqual([3, 'meu texto']);

    const [chosen, again] = [late<KnowledgePage>(), late<KnowledgePage>()];
    api.getPage.mockReturnValueOnce(chosen.promise).mockReturnValueOnce(again.promise);
    const choosing = store.selectPage('p2');
    const readingAgain = store.reloadPage();
    // The other one says the same, and is still another one.
    chosen.answer(page({ id: 'p2', version: 3, body: 'meu texto' }));
    await choosing;
    again.answer(page({ version: 3 }));
    await readingAgain;
    expect(store.page()?.id).toBe('p2');
  });

  it('nothing of a page the person left shows on the one now open', async () => {
    const second = page({ id: 'p2', title: 'Outra' });
    const slow = late<KnowledgePage>();
    api.getPage.mockReturnValueOnce(slow.promise);
    const failing = store.selectPage('p1');
    api.getPage.mockResolvedValue(second);
    await store.selectPage('p2');
    slow.refuse(new TypeError('Failed to fetch'));
    await failing;
    expect(store.error()).toBeNull();

    const versions = late<KnowledgeVersion[]>();
    api.history.mockReturnValueOnce(versions.promise);
    api.getPage.mockResolvedValueOnce(page());
    const opening = store.selectPage('p1');
    await vi.waitFor(() => expect(store.page()?.id).toBe('p1'));
    api.history.mockResolvedValue([{ version: 7 }]);
    await store.selectPage('p2');
    versions.answer([{ version: 1 }] as KnowledgeVersion[]);
    await opening;
    expect(store.history()).toEqual([{ version: 7 }]);

    api.getPage.mockResolvedValueOnce(page());
    await store.selectPage('p1');
    const restored = late<KnowledgePage>();
    api.restore.mockReturnValue(restored.promise);
    const restoring = store.restore(1);
    await store.selectPage('p2');
    api.getPage.mockResolvedValue(page({ version: 3 }));
    restored.answer(page({ version: 3 }));
    await restoring;
    expect(store.page()?.id).toBe('p2');
  });
});
