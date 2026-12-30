import { Component, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { CanvasApiService, CanvasPublish } from '../../../core/api/canvas-api.service';
import { KnowledgeApiService } from '../../../core/api/knowledge-api.service';
import { ChannelStore } from '../../../core/services/channel.store';
import { KnowledgeDrafts } from '../../../core/services/knowledge-drafts';
import { KnowledgeStore } from '../../../core/services/knowledge.store';
import { TenantContext } from '../../../core/tenant/tenant-context';
import { base64ToBytes, bytesToBase64, canvasTextName } from './canvas-doc';
import { KnowledgePanel } from './knowledge-panel';

const LATENCY = 100;
const PULL = 4000;

/** The shell takes the panel away when it closes, and draws a new one when it opens again. */
@Component({ imports: [KnowledgePanel], template: `@if (store.panelOpen()) { <vc-knowledge-panel /> }` })
class Shell {
  readonly store = inject(KnowledgeStore);
}

/** As the person has it: the real panel, store, drafts and session, over two APIs that share one server. */
describe('KnowledgePanel with a page edited together (BUG-050, BUG-055 to BUG-059)', () => {
  let doc: Y.Doc;
  let seq: number;
  let version: number;
  let title: string;
  /** Someone opened the page in co-editing: from then on the server takes the body only from there. */
  let together: boolean;
  let offline: boolean;
  /** How long a request takes to get there, and its answer to come back. */
  let ways: Record<string, [up: number, back: number]>;
  let asked: string[];
  let fixture: ComponentFixture<Shell>;
  let store: KnowledgeStore;

  const server = () => doc.getText(canvasTextName).toString();
  const theyWrite = (words: string) => {
    doc.getText(canvasTextName).insert(0, words);
    seq++;
  };
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  const request = async <T>(name: string, work: () => T): Promise<T> => {
    asked.push(name);
    const [up, back] = ways[name] ?? [0, LATENCY];
    if (offline) throw new TypeError('Failed to fetch');
    await wait(up);
    const answer = work();
    await wait(back);
    return answer;
  };
  const page = () => ({ id: 'p1', collectionId: 'c1', title, body: server(), version, references: [] });
  const shared = () => ({
    wireVersion: 1,
    epoch: 1,
    seq,
    compactedThroughSeq: 0,
    stateBase64: bytesToBase64(Y.encodeStateAsUpdate(doc)),
    body: server(),
    peers: [],
    snapshots: [],
  });
  const knowledge = {
    getPage: () => request('page', page),
    updatePage: (_workspace: string, _id: string, input: { title: string; body: string }) =>
      request('save', () => {
        version++;
        title = input.title;
        if (!together) {
          doc.getText(canvasTextName).delete(0, server().length);
          theyWrite(input.body);
        }
        return page();
      }),
    history: async () => [],
    listCollections: async () => ({ items: [], canEdit: true, canManage: true }),
    listPages: async () => [],
  };
  const canvas = {
    open: () =>
      request('canvas', () => {
        together = true;
        return shared();
      }),
    presence: async () => undefined,
    publish: (_workspace: string, _id: string, update: CanvasPublish) =>
      request('publish', () => {
        Y.applyUpdate(doc, base64ToBytes(update.updateBase64));
        seq++;
        return { ...shared(), replayed: false };
      }),
  };

  /** Time goes by, and the screen is drawn as it does. */
  const pass = async (ms: number) => {
    for (let gone = 0; gone <= ms; gone += 20) {
      await vi.advanceTimersByTimeAsync(20);
      fixture.detectChanges();
    }
  };
  const all = (id: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const el = (id: string) => all(id)[0];
  const field = () => el('canvas-body') as HTMLTextAreaElement;
  const notes = () => all('knowledge-mine').map((note) => note.querySelector('pre')?.textContent);
  const click = (id: string) => {
    el(id).focus();
    el(id).click();
  };
  const write = (id: string, text: string) => {
    const input = el(id) as HTMLTextAreaElement;
    input.value = text;
    input.dispatchEvent(new Event('input'));
  };
  const signIn = (userId: string) => TestBed.inject(TenantContext).setContext({ userId });

  /** The tab loads. Of an earlier one, nothing runs any more. */
  const enter = async (userId: string) => {
    vi.clearAllTimers();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Shell],
      providers: [
        { provide: KnowledgeApiService, useValue: knowledge },
        { provide: CanvasApiService, useValue: canvas },
        {
          provide: ChannelStore,
          useValue: { isDemo: () => false, activeWorkspace: signal({ id: 'ws' }), activeChannelId: () => null },
        },
      ],
    });
    signIn(userId);
    store = TestBed.inject(KnowledgeStore);
    store.openPanel();
    fixture = TestBed.createComponent(Shell);
    await pass(LATENCY);
  };
  const openPage = async () => {
    void store.selectPage('p1');
    await pass(3 * LATENCY);
  };
  /** "meu texto", from a conflict of before, waits beside the page. */
  const withNote = async () => {
    TestBed.inject(KnowledgeDrafts).keep('p1', { version: 1, title: null, body: 'meu texto' });
    await openPage();
    expect([field().value, notes()]).toEqual(['texto do grupo', ['meu texto']]);
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    // jsdom does not have it. What comes in view is another spec.
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: () => undefined });
    doc = new Y.Doc();
    doc.getText(canvasTextName).insert(0, 'texto do grupo');
    [seq, version, title, together, offline, ways, asked] = [1, 2, 'Guia', false, false, {}, []];
    await enter('bob');
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('what the others write is in the field at once: the caret stays, and the next key does not erase it', async () => {
    await openPage();
    field().focus();
    field().setSelectionRange(5, 5);
    theyWrite('DELA: ');
    // The answer came, and the screen was not drawn again yet.
    await vi.advanceTimersByTimeAsync(PULL + LATENCY);
    expect([field().value, field().selectionStart]).toEqual(['DELA: texto do grupo', 11]);
    field().setRangeText('!', field().selectionStart, field().selectionEnd, 'end');
    field().dispatchEvent(new Event('input'));
    await pass(PULL);
    expect(server()).toBe('DELA: texto! do grupo');
    expect([field().value, field().selectionStart]).toEqual(['DELA: texto! do grupo', 12]);
  });

  it('nothing changes in the field while the keyboard has a letter half made there', async () => {
    await openPage();
    field().dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true }));
    theyWrite('DELA: ');
    await pass(PULL);
    expect(field().value).toBe('texto do grupo');
    // One more letter, and it is done.
    field().dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true }));
    field().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    await pass(PULL);
    expect(field().value).toBe('DELA: texto do grupo');
  });

  it('Usar clicked twice without network, and Desfazer: the text is back in its note', async () => {
    await withNote();
    offline = true;
    click('knowledge-use-mine');
    await pass(LATENCY);
    click('knowledge-use-mine');
    await pass(LATENCY);
    expect([field().value, notes()]).toEqual(['meu texto', ['meu texto']]);
    click('canvas-undo');
    offline = false;
    await pass(PULL + 2 * LATENCY);
    expect([server(), field().value, notes()]).toEqual(['texto do grupo', 'texto do grupo', ['meu texto']]);
  });

  it('Salvar answered after Desfazer does not take the note that came back', async () => {
    await withNote();
    click('knowledge-use-mine');
    await pass(LATENCY);
    expect([server(), notes()]).toEqual(['meu texto', []]);
    ways['save'] = [0, 5 * LATENCY];
    click('knowledge-save');
    await pass(LATENCY);
    click('canvas-undo');
    await pass(10 * LATENCY);
    expect([server(), notes()]).toEqual(['texto do grupo', ['meu texto']]);
    // Neither does a new title.
    ways = {};
    write('knowledge-edit-title', 'Guia novo');
    click('knowledge-save');
    await pass(3 * LATENCY);
    expect([title, notes()]).toEqual(['Guia novo', ['meu texto']]);
  });

  it.each([
    ['only the text the server did not take waits in a note', [0, LATENCY], ['texto do grupo, e meu']],
    ['and not one it has', [10 * LATENCY, LATENCY], []],
  ] as const)('co-editing opens while Salvar is on its way: %s', async (_, way, waiting) => {
    ways = { canvas: [way[0], 10 * LATENCY], save: [0, 20 * LATENCY] };
    await openPage();
    write('knowledge-body', 'texto do grupo, e meu');
    click('knowledge-save');
    ways = {};
    await pass(30 * LATENCY);
    expect([field().value, notes()]).toEqual([server(), waiting]);
    expect(server()).toBe(waiting.length ? 'texto do grupo' : 'texto do grupo, e meu');
  });

  it('starts over when someone else signs in on another tab: neither has the text of the other', async () => {
    write('knowledge-collection-title', 'segredo do bob');
    write('knowledge-search', 'segredo do bob');
    await openPage();
    offline = true;
    write('canvas-body', 'segredo do bob');
    await pass(LATENCY);
    signIn('alice');
    offline = false;
    await pass(PULL);
    expect([all('knowledge-panel').length, server()]).toEqual([0, 'texto do grupo']);

    store.openPanel();
    await pass(LATENCY);
    const typed = () => ['knowledge-collection-title', 'knowledge-search'].map((id) => (el(id) as HTMLInputElement).value);
    expect([all('knowledge-edit-title').length, typed()]).toEqual([0, ['', '']]);
    await openPage();
    expect([field().value, notes()]).toEqual(['texto do grupo', []]);
    write('canvas-body', 'texto do grupo, da alice');
    await pass(LATENCY);
    expect(server()).toBe('texto do grupo, da alice');
    expect(Object.keys(localStorage)).toEqual(['vc.kb.shared.bob|p1']);

    await enter('bob');
    await openPage();
    expect([field().value, notes()]).toEqual(['texto do grupo, da alice', ['segredo do bob']]);
  });

  it('a note that goes by itself hands the keyboard on to Salvar, and does not take it from the text', async () => {
    await withNote();
    ways['publish'] = [0, 5 * LATENCY];
    click('knowledge-use-mine');
    await pass(LATENCY);
    expect(document.activeElement).toBe(el('knowledge-use-mine'));
    await pass(5 * LATENCY);
    expect(notes()).toEqual([]);
    expect(document.activeElement).toBe(el('knowledge-save'));

    for (const elsewhere of [() => field(), () => document.body]) {
      click('canvas-undo');
      await pass(6 * LATENCY);
      click('knowledge-use-mine');
      await pass(LATENCY);
      (document.activeElement as HTMLElement).blur();
      elsewhere().focus();
      await pass(5 * LATENCY);
      expect(notes()).toEqual([]);
      expect(document.activeElement).toBe(elsewhere());
    }
  });

  it('what was written without network waits beside the page for who comes back to it', async () => {
    await openPage();
    offline = true;
    write('canvas-body', 'texto do grupo, sem rede');
    await pass(LATENCY);
    void store.selectCollection('c2');
    await pass(LATENCY);
    offline = false;
    theyWrite('DELA: ');
    await openPage();
    expect([field().value, notes()]).toEqual(['DELA: texto do grupo', ['texto do grupo, sem rede']]);
  });

  it('with the panel closed, what was written gets there and nothing else is asked', async () => {
    await openPage();
    write('canvas-body', 'texto do grupo!');
    write('canvas-body', 'texto do grupo, e meu');
    store.closePanel();
    await pass(3 * LATENCY);
    expect(server()).toBe('texto do grupo, e meu');
    asked = [];
    await pass(3 * PULL);
    expect([asked, vi.getTimerCount()]).toEqual([[], 0]);
  });

  it('who is in the plain field when co-editing opens goes on in the new one; who is not stays where they are', async () => {
    ways = { canvas: [0, 10 * LATENCY] };
    for (const [id, now] of [
      ['knowledge-body', 'canvas-body'],
      ['knowledge-edit-title', 'knowledge-edit-title'],
      [null, undefined],
    ] as const) {
      await enter('bob');
      await openPage();
      (document.activeElement as HTMLElement).blur();
      if (id) {
        el(id).focus();
        (el(id) as HTMLInputElement).setSelectionRange(3, 3);
      }
      await pass(20 * LATENCY);
      expect(field().value).toBe('texto do grupo');
      const focused = document.activeElement as HTMLInputElement;
      expect([focused.dataset['testid'], focused.selectionStart]).toEqual([now, id ? 3 : undefined]);
    }
  });

  it('and at the same words, when the others wrote since the page was read', async () => {
    await openPage();
    store.closePanel();
    await pass(LATENCY);
    theyWrite('DELA: ');
    ways = { canvas: [0, 5 * LATENCY], page: [0, 10 * LATENCY] };
    store.openPanel();
    await pass(LATENCY);
    const plain = el('knowledge-body') as HTMLTextAreaElement;
    expect(plain.value).toBe('texto do grupo');
    plain.focus();
    plain.setSelectionRange(5, 5);
    await pass(15 * LATENCY);
    expect(document.activeElement).toBe(field());
    expect([field().value, field().selectionStart]).toEqual(['DELA: texto do grupo', 11]);
  });

  it('open again, the panel shows the page of now, and not the one read before', async () => {
    await openPage();
    write('canvas-body', 'texto do');
    await pass(3 * LATENCY);
    offline = true;
    click('canvas-undo');
    await pass(LATENCY);
    store.closePanel();
    await pass(LATENCY);
    offline = false;
    // Co-editing takes long to open: the plain field has the text of now meanwhile.
    ways = { canvas: [0, 10 * LATENCY] };
    store.openPanel();
    await pass(3 * LATENCY);
    expect([(el('knowledge-body') as HTMLTextAreaElement).value, notes()]).toEqual(['texto do', ['texto do grupo']]);
    await pass(20 * LATENCY);
    expect([field().value, notes(), server()]).toEqual(['texto do', ['texto do grupo'], 'texto do']);
  });
});
