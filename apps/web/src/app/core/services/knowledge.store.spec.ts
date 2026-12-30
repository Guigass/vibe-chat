import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowledgeApiService, KnowledgePage } from '../api/knowledge-api.service';
import { ChannelStore } from './channel.store';
import { KnowledgeStore } from './knowledge.store';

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
const conflict = () =>
  Object.assign(new Error(JSON.stringify({ error: 'KnowledgeVersionConflict' })), { status: 409 });

describe('KnowledgeStore (BUG-050)', () => {
  const getPage = vi.fn();
  const updatePage = vi.fn();
  const history = vi.fn();
  const restore = vi.fn();
  let store: KnowledgeStore;

  beforeEach(() => {
    localStorage.clear();
    getPage.mockReset().mockResolvedValue(page());
    updatePage.mockReset().mockRejectedValue(conflict());
    history.mockReset().mockResolvedValue([]);
    restore.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: KnowledgeApiService, useValue: { getPage, updatePage, history, restore } },
        { provide: ChannelStore, useValue: { isDemo: () => false, activeWorkspace: () => ({ id: 'ws' }) } },
      ],
    });
    store = TestBed.inject(KnowledgeStore);
  });

  const openAndWrite = async (text: string) => {
    await store.selectPage('p1');
    store.setBody(text);
  };

  it('shows the conflict once and keeps the text in the editor', async () => {
    await openAndWrite('meu texto');
    await store.save();
    expect(store.conflict()).toBe(true);
    expect(store.error()).toBeNull();
    expect(store.body()).toBe('meu texto');
  });

  it('reload brings the new version and keeps my text to choose from', async () => {
    await openAndWrite('meu texto');
    await store.save();
    getPage.mockResolvedValue(page({ version: 3, body: 'texto da outra pessoa' }));
    await store.reloadPage();
    expect(store.body()).toBe('texto da outra pessoa');
    expect(store.mine()?.body).toBe('meu texto');
    store.useMine();
    expect(store.body()).toBe('meu texto');
    expect(store.mine()).toBeNull();
    expect(store.draftLocal()).toBe(true);
  });

  it('reopening a draft made over an older version keeps it too', async () => {
    await openAndWrite('meu texto');
    getPage.mockResolvedValue(page({ version: 3, body: 'texto da outra pessoa' }));
    await store.selectPage('p1');
    expect(store.body()).toBe('texto da outra pessoa');
    expect(store.mine()?.body).toBe('meu texto');
  });

  it('survives a browser reload while the choice is pending', async () => {
    await openAndWrite('meu texto');
    getPage.mockResolvedValue(page({ version: 3, body: 'texto da outra pessoa' }));
    await store.reloadPage();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: KnowledgeApiService, useValue: { getPage, updatePage, history, restore } },
        { provide: ChannelStore, useValue: { isDemo: () => false, activeWorkspace: () => ({ id: 'ws' }) } },
      ],
    });
    const fresh = TestBed.inject(KnowledgeStore);
    await fresh.selectPage('p1');
    expect(fresh.mine()?.body).toBe('meu texto');
  });

  it('only drops my text when I discard it', async () => {
    await openAndWrite('meu texto');
    getPage.mockResolvedValue(page({ version: 3, body: 'outro' }));
    await store.reloadPage();
    store.discardMine();
    expect(store.mine()).toBeNull();
    await store.selectPage('p1');
    expect(store.mine()).toBeNull();
  });

  it('restoring a version keeps unsaved text, and a restore conflict is a single notice', async () => {
    await openAndWrite('meu texto');
    restore.mockResolvedValue(page({ version: 3, body: 'versao antiga' }));
    getPage.mockResolvedValue(page({ version: 3, body: 'versao antiga' }));
    await store.restore(1);
    expect(store.mine()?.body).toBe('meu texto');
    restore.mockRejectedValue(conflict());
    await store.restore(1);
    expect(store.conflict()).toBe(true);
    expect(store.error()).toBeNull();
  });
});
