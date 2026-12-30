import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { CanvasApiService, CanvasPublish, CanvasState } from '../../../core/api/canvas-api.service';
import { KnowledgeDrafts } from '../../../core/services/knowledge-drafts';
import { BodyNote, SharedNotes } from '../../../core/services/shared-notes';
import { TenantContext } from '../../../core/tenant/tenant-context';
import { base64ToBytes, bytesToBase64, canvasTextName } from './canvas-doc';
import { CanvasSession } from './canvas-session';

const LATENCY = 100;
const PULL = 4000;
const TIME_LIMIT = 15_000;
/** What the server takes in one update. */
const MAX_UPDATE = 48_000;
const offline = new TypeError('Failed to fetch');
const ana = { userId: 'u2', label: 'Ana', cursor: 0 };
const photo = { id: 'foto', seq: 1, epoch: 1, createdAt: '2026-12-30T12:00:00Z' };

describe('CanvasSession (BUG-058, BUG-059)', () => {
  let session: CanvasSession;
  let drafts: KnowledgeDrafts;
  let server: Record<string, { doc: Y.Doc } & Pick<CanvasState, 'epoch' | 'seq' | 'peers' | 'snapshots'>>;
  let sent: { key: string; bytes: number }[];
  let asked: { open: number; publish: number; presence: number };
  /** How long an answer takes, for what is asked from now on. */
  let slowness: number;
  /** What the next publishes answer instead of taking the update. `offline`: nothing gets there. */
  let refusal: Error | null;
  /** The next requests get nowhere, and nobody tells. */
  let hung: AbortSignal[] | null;
  let presence: () => Promise<void>;
  /** Text the server does not take, and the body of a page whose document says something else. */
  let refuses: string | null;
  let restoredBody: string | null;

  const text = (id = 'p1') => server[id].doc.getText(canvasTextName).toString();
  const both = () => [session.body(), text()];
  const state = (id: string) => ({
    wireVersion: 1,
    epoch: server[id].epoch,
    seq: server[id].seq,
    compactedThroughSeq: 0,
    stateBase64: bytesToBase64(Y.encodeStateAsUpdate(server[id].doc)),
    body: text(id),
    peers: server[id].peers,
    snapshots: server[id].snapshots,
  });
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const latency = (ms = LATENCY) => new Promise((done) => setTimeout(done, ms));
  const code = (value: string) => new Error(JSON.stringify({ error: value }));
  /** The other person writes. This browser only knows with an answer or a pull. */
  const theyInsert = (index: number, words: string) => {
    server['p1'].doc.getText(canvasTextName).insert(index, words);
    server['p1'].seq++;
  };
  const theyErase = () => {
    server['p1'].doc.getText(canvasTextName).delete(0, text().length);
    server['p1'].seq++;
  };
  const newServer = (words: string, epoch = 1) => {
    const doc = new Y.Doc();
    doc.getText(canvasTextName).insert(0, words);
    return { doc, epoch, seq: 1, peers: [], snapshots: [] };
  };
  const hang = (signal: AbortSignal) => {
    hung?.push(signal);
    return new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason));
    });
  };

  /** What waits beside the page, and what the browser has for as long as the server does not. */
  const notes = (id = 'p1') => drafts.kept(id).map((note) => note.body);
  const copy = (id = 'p1') => JSON.parse(localStorage.getItem(`vc.kb.shared.bob|${id}`) ?? '{}').body ?? null;
  /** The browser is almost full: from now on it has room for one of them, and not for two. */
  const almostFull = () => {
    const { setItem } = Storage.prototype;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (Object.keys(this).some((other) => other !== key)) throw new DOMException('cheio', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
  };

  const open = async (id: string, version = 2, body = text(id)) => {
    const page = { id, version, title: 'Guia', body };
    void session.open('ws', id, new SharedNotes(drafts, page, () => undefined));
    await pass(LATENCY);
  };
  /** Like the field: each key adds to the text now on screen. */
  const type = async (words: string, pace: number) => {
    for (const letter of words) {
      session.edit(session.body() + letter);
      await pass(pace);
    }
  };

  /** The tab loads. Of an earlier one, nothing runs any more. */
  const enter = async () => {
    vi.clearAllTimers();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CanvasApiService,
          useValue: {
            // The server reads or writes when the request gets there. The answer takes its time.
            open: async (_workspace: string, id: string, signal: AbortSignal) => {
              asked.open++;
              if (hung) return hang(signal);
              const answer = { ...state(id), body: restoredBody ?? text(id) };
              const failed = refusal === offline;
              await latency(slowness);
              if (failed) throw offline;
              return answer;
            },
            presence: () => {
              asked.presence++;
              return presence();
            },
            snapshot: async () => {
              await latency(slowness);
              return photo;
            },
            restore: async (_workspace: string, id: string) => {
              server[id] = newServer('versao restaurada', server[id].epoch + 1);
              const answer = state(id);
              await latency(slowness);
              return answer;
            },
            publish: async (_workspace: string, id: string, update: CanvasPublish, signal: AbortSignal) => {
              asked.publish++;
              if (hung) return hang(signal);
              const next = new Y.Doc();
              Y.applyUpdate(next, Y.encodeStateAsUpdate(server[id].doc));
              Y.applyUpdate(next, base64ToBytes(update.updateBase64));
              const unsafe = refuses !== null && next.getText(canvasTextName).toString().includes(refuses);
              const big = base64ToBytes(update.updateBase64).length > MAX_UPDATE;
              const refused =
                refusal ??
                (big ? code('CanvasQuotaExceeded') : null) ??
                (update.epoch === server[id].epoch ? null : code('CanvasEpochMismatch')) ??
                (unsafe ? code('UnsafeKnowledgeBody') : null);
              if (!refused) {
                sent.push({ key: update.idempotencyKey, bytes: base64ToBytes(update.updateBase64).length });
                Y.applyUpdate(server[id].doc, base64ToBytes(update.updateBase64));
                server[id].seq++;
              }
              const answer = { ...state(id), replayed: false };
              await latency(slowness);
              if (refused) throw refused;
              return answer;
            },
          },
        },
      ],
    });
    TestBed.inject(TenantContext).setContext({ userId: 'bob' });
    drafts = TestBed.inject(KnowledgeDrafts);
    session = TestBed.inject(CanvasSession);
    await open('p1');
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    // The one of jsdom goes by the real clock.
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((limit) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('late', 'TimeoutError')), limit);
      return controller.signal;
    });
    localStorage.clear();
    server = { p1: newServer('texto do grupo'), p2: newServer('outra pagina') };
    sent = [];
    asked = { open: 0, publish: 0, presence: 0 };
    slowness = LATENCY;
    refusal = null;
    hung = null;
    presence = async () => undefined;
    refuses = null;
    restoredBody = null;
    await enter();
  });

  afterEach(() => {
    session.close();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('undo', () => {
    it('takes back what this person wrote, here and on the server', async () => {
      session.edit('meu texto');
      await pass(LATENCY);
      expect(both()).toEqual(['meu texto', 'meu texto']);
      session.undo();
      await pass(LATENCY);
      expect(both()).toEqual(['texto do grupo', 'texto do grupo']);
    });

    it('leaves what another person wrote, before or after me', async () => {
      theyInsert(0, 'ANTES: ');
      session.edit('texto do grupo e meu');
      await pass(LATENCY);
      expect(both()).toEqual(['ANTES: texto do grupo e meu', 'ANTES: texto do grupo e meu']);
      theyInsert(0, 'DEPOIS, ');
      await pass(PULL + LATENCY);
      expect(session.body()).toBe('DEPOIS, ANTES: texto do grupo e meu');
      // What comes from the others does not go back as mine.
      expect(sent).toHaveLength(1);
      session.undo();
      await pass(LATENCY);
      expect(both()).toEqual(['DEPOIS, ANTES: texto do grupo', 'DEPOIS, ANTES: texto do grupo']);
    });

    it('with nothing written leaves the text of the group alone', async () => {
      session.undo();
      await pass(LATENCY);
      expect(both()).toEqual(['texto do grupo', 'texto do grupo']);
    });

    it('takes back one word, and not all that was written without a pause', async () => {
      await type(', mais tres palavras', 50);
      session.undo();
      expect(session.body()).toBe('texto do grupo, mais tres ');
      session.undo();
      expect(session.body()).toBe('texto do grupo, mais ');
      // What was erased is another step: undo brings it back, and only it.
      await type('duas', 50);
      for (const less of ['dua', 'du', 'd']) session.edit(`texto do grupo, mais ${less}`);
      session.undo();
      expect(session.body()).toBe('texto do grupo, mais duas');
      // The comma and its space are one step.
      for (let step = 0; step < 3; step++) session.undo();
      expect(session.body()).toBe('texto do grupo');
    });

    it('takes back a letter made of several keys as a whole', async () => {
      await type(' ', 50);
      for (const form of ['ㅎ', '하', '한']) {
        session.edit(`texto do grupo ${form}`);
        await pass(50);
      }
      session.undo();
      expect(session.body()).toBe('texto do grupo ');
    });
  });

  it('keeps every letter in its place when typing is faster than the answers', async () => {
    const words = ' digitado sem parar';
    await type(words, LATENCY / 3);
    await pass(2 * LATENCY);
    expect(both()).toEqual([`texto do grupo${words}`, `texto do grupo${words}`]);
    // What was typed during an answer goes together in the next update, each one with a key of its own.
    expect(sent.length).toBeLessThan(words.length / 2);
    expect(new Set(sent.map((update) => update.key)).size).toBe(sent.length);
  });

  it('typing in a word leaves in its place what someone else wrote in it meanwhile', async () => {
    // Nobody saw it here yet.
    theyInsert('tex'.length, 'DELA');
    session.edit('textos do grupo');
    await pass(LATENCY);
    expect(both()).toEqual(Array(2).fill('texDELAtos do grupo'));
  });

  it('sends only what the server does not have, however long the page is', async () => {
    const long = 'uma linha do texto do grupo\n'.repeat(500);
    session.edit(long);
    await pass(LATENCY);
    session.edit(`${long}!`);
    await pass(LATENCY);
    expect(text()).toBe(`${long}!`);
    expect(sent[0].bytes).toBeGreaterThan(long.length);
    expect(sent[1].bytes).toBeLessThan(100);
  });

  it('a pull that left before my text does not take it from the screen', async () => {
    slowness = 5 * LATENCY;
    await pass(PULL);
    slowness = LATENCY;
    session.edit('meu texto');
    await pass(LATENCY);
    session.edit('meu texto, mais novo');
    await pass(5 * LATENCY);
    expect(both()).toEqual(Array(2).fill('meu texto, mais novo'));
    session.undo();
    expect(session.body()).toBe('texto do grupo');
  });

  it('nor makes all of it go again', async () => {
    slowness = 5 * LATENCY;
    await pass(PULL);
    slowness = LATENCY;
    session.edit('uma linha do meu texto\n'.repeat(50));
    await pass(5 * LATENCY);
    session.edit(`${session.body()}!`);
    await pass(LATENCY);
    expect(sent).toHaveLength(2);
    expect(sent[1].bytes).toBeLessThan(100);
  });

  it('an answer about the page I left does not touch the one now open, nor hold it', async () => {
    slowness = 10 * LATENCY;
    session.edit('meu texto');
    slowness = LATENCY;
    await open('p2');
    session.edit('outra pagina, minha');
    await pass(LATENCY);
    const now = () => [session.body(), text('p2'), text('p1')];
    expect(now()).toEqual(['outra pagina, minha', 'outra pagina, minha', 'meu texto']);
    await pass(10 * LATENCY);
    expect(now()).toEqual(['outra pagina, minha', 'outra pagina, minha', 'meu texto']);
    expect([notes('p1'), notes('p2')]).toEqual([[], []]);
  });

  it.each([
    ['answers', null],
    ['fails', offline],
  ])('neither does a pull that left before it opened, and %s after', async (_, failure) => {
    theyInsert(0, 'DELA: ');
    server['p1'].peers = [ana];
    [slowness, refusal] = [10 * LATENCY, failure];
    await pass(PULL);
    [slowness, refusal] = [LATENCY, null];
    await open('p2');
    await pass(10 * LATENCY);
    expect([session.body(), session.peers(), session.status()]).toEqual(['outra pagina', [], 'online']);
  });

  it('a page slow to open does not come in over the next one, nor after the panel closed', async () => {
    for (const next of [() => open('p2'), async () => session.close()]) {
      session.close();
      slowness = 5 * LATENCY;
      await open('p1');
      slowness = LATENCY;
      await next();
      const now = [session.active(), session.body()];
      await pass(5 * LATENCY);
      expect([session.active(), session.body()]).toEqual(now);
    }
    expect(session.active()).toBe(false);
  });

  it('a newer version of the page on screen goes on with the same text', async () => {
    session.edit('texto do grupo, e meu');
    await pass(LATENCY);
    await open('p1', 3);
    session.undo();
    expect(session.body()).toBe('texto do grupo');
    await pass(LATENCY);
    // Someone restores: what waits in a note was written over the version of now.
    server['p1'].epoch = 2;
    session.edit('texto do grupo, corrigido');
    await pass(2 * LATENCY);
    expect(drafts.kept('p1')).toMatchObject([{ version: 3, body: 'texto do grupo, corrigido' }]);
  });

  it('starts over from what the server has when it went back in time', async () => {
    session.edit('texto do grupo, e meu');
    await pass(LATENCY);
    server['p1'] = newServer('texto do backup');
    await pass(PULL);
    expect(session.body()).toBe('texto do backup');
    session.edit('texto do backup, e mais');
    await pass(LATENCY);
    expect(text()).toBe('texto do backup, e mais');
  });

  it('shows who else is on the page, and the versions it has, only while it is open', async () => {
    const shown = () => [session.peers(), session.snapshots()];
    Object.assign(server['p1'], { peers: [ana], snapshots: [photo] });
    await pass(PULL + LATENCY);
    expect(shown()).toEqual([[ana], [photo]]);
    session.close();
    expect(shown()).toEqual([[], []]);
    await open('p1');
    expect(shown()).toEqual([[ana], [photo]]);
  });

  it('a version just kept joins the list, but not the one of a page opened meanwhile', async () => {
    void session.snapshot();
    void session.snapshot();
    await pass(LATENCY);
    expect(session.snapshots()).toEqual([photo]);
    slowness = 5 * LATENCY;
    void session.snapshot();
    slowness = LATENCY;
    await open('p2');
    await pass(5 * LATENCY);
    expect(session.snapshots()).toEqual([]);
  });

  it('tells when the server does not answer, and when it does again', async () => {
    refusal = offline;
    await pass(PULL + LATENCY);
    // And asks for nothing else meanwhile.
    expect([session.status(), asked]).toEqual(['reconnecting', { open: 2, publish: 0, presence: 0 }]);
    refusal = null;
    await pass(PULL);
    expect(session.status()).toBe('online');
  });

  it('restoring brings the older text here, and never into the page opened meanwhile', async () => {
    void session.restore('foto');
    await pass(LATENCY);
    expect([session.body(), notes()]).toEqual(['versao restaurada', []]);
    asked.open = 0;
    await pass(PULL);
    expect(asked.open).toBe(1);
    session.edit('versao restaurada, e corrigida');
    await pass(LATENCY);
    expect(text()).toBe('versao restaurada, e corrigida');
    slowness = 5 * LATENCY;
    void session.restore('foto');
    slowness = LATENCY;
    await open('p2');
    await pass(5 * LATENCY);
    expect(session.body()).toBe('outra pagina');
  });

  it('a text the server refuses does not hold what comes after it', async () => {
    refuses = '<E';
    session.edit('texto do grupo <E');
    await pass(LATENCY);
    expect([session.error() !== null, text()]).toEqual([true, 'texto do grupo']);
    session.edit('texto do grupo (E');
    await pass(LATENCY);
    expect([session.error(), ...both()]).toEqual([null, 'texto do grupo (E', 'texto do grupo (E']);
    // Nor does it show on the page opened next.
    session.edit('texto do grupo <E');
    await pass(LATENCY);
    await open('p2');
    expect([session.error(), session.status()]).toEqual([null, 'online']);
  });

  it.each([
    ['undone', () => session.undo()],
    ['erased', () => session.edit('texto do grupo')],
  ])('neither does a paste too big for one update, once it is %s', async (_, takeBack) => {
    session.edit(`texto do grupo${' colado por engano'.repeat(MAX_UPDATE / 10)}`);
    await pass(LATENCY);
    expect([session.error() !== null, text()]).toEqual([true, 'texto do grupo']);
    takeBack();
    await pass(LATENCY);
    session.edit('texto do grupo, e o meu');
    await pass(LATENCY);
    expect([session.error(), ...both()]).toEqual([null, 'texto do grupo, e o meu', 'texto do grupo, e o meu']);
  });

  it('opens with the text the page has, also when a version restored elsewhere left the document behind', async () => {
    restoredBody = 'versao antiga';
    await open('p2');
    expect(session.body()).toBe('versao antiga');
    session.edit('versao antiga, corrigida');
    await pass(LATENCY);
    expect(text('p2')).toBe('versao antiga, corrigida');
  });

  describe('what did not reach the server', () => {
    it('has a copy in the browser, from the key to the answer', async () => {
      session.edit('texto do grupo, e meu');
      expect(copy()).toBe('texto do grupo, e meu');
      await pass(LATENCY / 2);
      session.edit('texto do grupo, e meu, mais');
      await pass(LATENCY / 2);
      // The server has the first one only.
      expect([text(), copy()]).toEqual(['texto do grupo, e meu, mais', 'texto do grupo, e meu, mais']);
      await pass(LATENCY);
      expect([text(), copy(), notes()]).toEqual(['texto do grupo, e meu, mais', null, []]);
    });

    it('waits in a note after the tab closes without a word', async () => {
      refusal = offline;
      session.edit('texto do grupo, sem rede');
      await pass(LATENCY);
      refusal = null;
      await enter();
      expect([session.body(), notes(), copy()]).toEqual(['texto do grupo', ['texto do grupo, sem rede'], null]);
      // One that got there after all has nothing to say.
      session.edit('texto do grupo, a tempo');
      await enter();
      expect([session.body(), notes()]).toEqual(['texto do grupo, a tempo', ['texto do grupo, sem rede']]);
    });

    it('goes on to the server after the person leaves the page', async () => {
      session.edit('texto do grupo!');
      session.edit('texto do grupo');
      session.edit('texto do grupo, corrigido');
      await open('p2');
      await pass(LATENCY);
      expect([text('p1'), copy('p1'), notes('p1')]).toEqual(['texto do grupo, corrigido', null, []]);
      expect([session.body(), text('p2')]).toEqual(['outra pagina', 'outra pagina']);
      expect([drafts.isShared('p1'), drafts.isShared('p2')]).toEqual([false, true]);
      // And no further: nobody has that page open any more.
      const { open: before } = asked;
      theyInsert(0, 'DELA: ');
      await pass(PULL + LATENCY);
      expect(asked.open).toBe(before + 1);
    });

    it('is still on the page for who comes back before it got there', async () => {
      slowness = 5 * LATENCY;
      session.edit('texto do grupo, e meu');
      slowness = LATENCY;
      await open('p2');
      theyInsert(0, 'DELA: ');
      await open('p1', 3);
      // With what the others wrote meanwhile, and without waiting for the next pull.
      expect([session.body(), session.active(), notes()]).toEqual(['DELA: texto do grupo, e meu', true, []]);
      session.edit('DELA: texto do grupo, e meu, e mais');
      await pass(5 * LATENCY);
      expect([...both(), copy(), notes()]).toEqual([
        'DELA: texto do grupo, e meu, e mais',
        'DELA: texto do grupo, e meu, e mais',
        null,
        [],
      ]);
      server['p1'].epoch = 2;
      session.undo();
      session.undo();
      expect(session.body()).toBe('DELA: texto do grupo');
      await pass(2 * LATENCY);
      expect(drafts.kept('p1')).toMatchObject([{ version: 3, body: 'DELA: texto do grupo' }]);
    });

    it('waits in a note, beside what the others wrote, if it does not get there either', async () => {
      refusal = offline;
      session.edit('texto do grupo, sem rede');
      await open('p2');
      await pass(LATENCY);
      expect([copy('p1'), notes('p1')]).toEqual(['texto do grupo, sem rede', []]);
      // The other page did not open either: it stays in the plain field.
      expect(session.active()).toBe(false);
      refusal = null;
      theyInsert(0, 'DELA: ');
      await open('p1');
      expect([session.body(), notes(), copy()]).toEqual(['DELA: texto do grupo', ['texto do grupo, sem rede'], null]);
    });

    it('is compared with what the server has now: the page at hand may be the one of before', async () => {
      drafts.keep('p1', { version: 1, title: 'Guia novo', body: 'texto do' });
      // Erased by mistake. The server has it, and "Desfazer" does not get there.
      session.edit('texto do');
      await pass(LATENCY);
      refusal = offline;
      session.undo();
      session.close();
      await pass(LATENCY);
      expect(copy()).toBe('texto do grupo');
      refusal = null;
      await open('p1', 2, 'texto do grupo');
      expect([session.body(), copy()]).toEqual(['texto do', null]);
      // Of the older note, only the title is not there yet.
      expect(drafts.kept('p1')).toMatchObject([{ title: 'Guia novo', body: null }, { body: 'texto do grupo' }]);
    });

    it('waits in a note also when co-editing does not open, whatever the page at hand says', async () => {
      refusal = offline;
      session.edit('texto do grupo, sem rede');
      session.close();
      await pass(LATENCY);
      await open('p1', 2, 'texto do grupo, sem rede');
      expect([session.active(), copy(), notes()]).toEqual([false, null, ['texto do grupo, sem rede']]);
    });

    it('waits in a note when someone restores the shared text meanwhile', async () => {
      server['p1'].epoch = 2;
      session.edit('texto do grupo, e o meu');
      await pass(2 * LATENCY);
      expect([...both(), notes(), copy()]).toEqual([
        'texto do grupo',
        'texto do grupo',
        ['texto do grupo, e o meu'],
        null,
      ]);
    });

    it('has nothing to wait for when the version someone restored says the same', async () => {
      refusal = offline;
      session.edit('versao antiga');
      await pass(LATENCY);
      refusal = null;
      server['p1'] = newServer('versao antiga', 2);
      await pass(PULL + LATENCY);
      expect([session.body(), copy(), notes()]).toEqual(['versao antiga', null, []]);
    });

    it('stays in the browser when it goes to a note and there is no room for both', async () => {
      refusal = offline;
      session.edit('texto do grupo, sem rede');
      await pass(LATENCY);
      almostFull();
      refusal = null;
      server['p1'] = newServer('versao antiga', 2);
      await pass(PULL + LATENCY);
      expect([session.body(), notes()]).toEqual(['versao antiga', ['texto do grupo, sem rede']]);
      // The tab closes.
      await enter();
      expect(notes()).toEqual(['texto do grupo, sem rede']);
    });

    it.each([
      ['a restore', () => void session.restore('foto')],
      [
        'the text that was there',
        () => {
          session.edit('texto do grupo, e o meu');
          server['p1'] = newServer('versao restaurada', 2);
        },
      ],
    ])('keeps its copy when a late answer is about %s, and a pull brought the new one before', async (_, ask) => {
      slowness = PULL + 5 * LATENCY;
      ask();
      slowness = LATENCY;
      await pass(PULL + LATENCY);
      expect(session.body()).toBe('versao restaurada');
      refusal = offline;
      session.edit('versao restaurada, e corrigida');
      await pass(5 * LATENCY);
      expect([session.body(), copy()]).toEqual(Array(2).fill('versao restaurada, e corrigida'));
    });

    it('goes again at once when the server is busy with the others, but not without end', async () => {
      refusal = code('CanvasEpochMismatch');
      session.edit('texto do grupo, e o meu');
      await pass(LATENCY);
      theyInsert(0, 'DELA: ');
      refusal = null;
      await pass(2 * LATENCY);
      expect(both()).toEqual(['DELA: texto do grupo, e o meu', 'DELA: texto do grupo, e o meu']);

      refusal = code('CanvasResync');
      asked.publish = 0;
      session.edit('DELA: texto do grupo, e o meu, e mais');
      await pass(PULL / 2);
      expect([asked.publish, session.status(), notes()]).toEqual([4, 'online', []]);
      refusal = null;
      await pass(PULL + 2 * LATENCY);
      expect(text()).toBe('DELA: texto do grupo, e o meu, e mais');
    });

    it('goes again later when the network fails while the server was busy', async () => {
      refusal = code('CanvasEpochMismatch');
      session.edit('texto do grupo, e o meu');
      await pass(LATENCY - 1);
      refusal = offline;
      await pass(2 * LATENCY + 1);
      expect(session.status()).toBe('reconnecting');
      refusal = null;
      await pass(PULL + 2 * LATENCY);
      expect([text(), copy()]).toEqual(['texto do grupo, e o meu', null]);
    });

    it('goes again when a request hangs', async () => {
      hung = [];
      session.edit('texto do grupo, e o meu');
      const [request] = hung;
      hung = null;
      await pass(TIME_LIMIT - 1);
      expect([request.aborted, session.status(), text()]).toEqual([false, 'online', 'texto do grupo']);
      await pass(1);
      expect([request.aborted, session.status()]).toEqual([true, 'reconnecting']);
      await pass(PULL + 2 * LATENCY);
      expect([...both(), copy()]).toEqual(['texto do grupo, e o meu', 'texto do grupo, e o meu', null]);
      // One that only reads does not stay in the air either.
      hung = [];
      await pass(PULL);
      const [reading] = hung;
      hung = null;
      await pass(TIME_LIMIT);
      expect(reading.aborted).toBe(true);
    });

    it('does not wait for the others to know where this person is', async () => {
      refusal = offline;
      session.edit('texto do grupo, e o meu');
      await pass(LATENCY);
      refusal = null;
      presence = () => Promise.reject(offline);
      await pass(PULL + 2 * LATENCY);
      expect(text()).toBe('texto do grupo, e o meu');
      presence = () => new Promise(() => undefined);
      refusal = offline;
      session.edit('texto do grupo, e o meu, e mais');
      await pass(LATENCY);
      refusal = null;
      await pass(PULL + 2 * LATENCY);
      expect(text()).toBe('texto do grupo, e o meu, e mais');
    });

    it('goes on when the session expires: it is still of the same person', async () => {
      TestBed.inject(TenantContext).setContext({ userId: null });
      session.edit('texto do grupo, e o meu');
      expect(copy()).toBe('texto do grupo, e o meu');
      await pass(LATENCY);
      expect([text(), copy()]).toEqual(['texto do grupo, e o meu', null]);
    });

    it('is not sent, nor kept, in the name of who signs in on another tab (BUG-055)', async () => {
      refusal = offline;
      session.edit('segredo do bob');
      await pass(LATENCY);
      const before = { ...localStorage };
      expect(Object.keys(before)).toEqual(['vc.kb.shared.bob|p1']);
      TestBed.inject(TenantContext).setContext({ userId: 'alice' });
      refusal = null;
      asked.publish = 0;
      await pass(PULL + LATENCY);
      session.edit('segredo do bob, e mais');
      // Neither when the screen is hers, and someone restores the page.
      drafts.enter();
      session.edit('segredo do bob, e ainda mais');
      expect({ ...localStorage }).toEqual(before);
      server['p1'].epoch = 2;
      await pass(PULL + LATENCY);
      session.close();
      await pass(PULL + LATENCY);
      expect([asked.publish, text()]).toEqual([0, 'texto do grupo']);
      expect({ ...localStorage }).toEqual(before);
    });
  });

  describe('a note put in the place of the whole text', () => {
    /** A note that waits beside the page. "Usar meu texto" puts it in. */
    const note = (body: string, title: string | null = null): BodyNote => {
      drafts.keep('p1', { version: 1, title, body });
      return { ...drafts.kept('p1').at(-1)!, body };
    };

    it('only goes once the server has the text, and undo brings it back', async () => {
      session.put(note('meu texto'));
      expect([session.body(), notes()]).toEqual(['meu texto', ['meu texto']]);
      await pass(LATENCY - 1);
      expect(notes()).toEqual(['meu texto']);
      await pass(1);
      expect([text(), notes()]).toEqual(['meu texto', []]);
      session.edit('meu texto, e mais');
      session.undo();
      expect([session.body(), notes()]).toEqual(['meu texto', []]);
      session.undo();
      expect([session.body(), notes()]).toEqual(['texto do grupo', ['meu texto']]);
      await pass(2 * LATENCY);
      expect([text(), notes()]).toEqual(['texto do grupo', ['meu texto']]);
    });

    it('is there while the network is not, and put in twice is one step to undo', async () => {
      refusal = offline;
      const mine = note('meu texto', 'Guia novo');
      session.put(mine);
      await pass(LATENCY);
      session.put(mine);
      await pass(LATENCY);
      expect([session.body(), notes()]).toEqual(['meu texto', ['meu texto']]);
      session.undo();
      expect([session.body(), notes()]).toEqual(['texto do grupo', ['meu texto']]);
      refusal = null;
      await pass(PULL + 2 * LATENCY);
      expect([...both(), notes()]).toEqual(['texto do grupo', 'texto do grupo', ['meu texto']]);
      session.put(mine);
      await pass(LATENCY);
      expect([text(), notes()]).toEqual(['meu texto', []]);
    });

    it('comes back when another one takes its place, and goes again when that one is undone', async () => {
      const [first, second] = [note('primeira'), note('segunda')];
      session.put(first);
      await pass(LATENCY);
      expect(notes()).toEqual(['segunda']);
      session.put(second);
      await pass(LATENCY);
      expect([text(), notes()]).toEqual(['segunda', ['primeira']]);
      session.undo();
      await pass(LATENCY);
      expect([text(), notes()]).toEqual(['primeira', ['segunda']]);
      session.undo();
      await pass(LATENCY);
      expect([text(), notes().sort()]).toEqual(['texto do grupo', ['primeira', 'segunda']]);
    });

    it('leaves in its place what someone else writes, meanwhile or after, and so does undo', async () => {
      session.edit('Reuniao de terca.\nPauta:\n- contas\n');
      await pass(LATENCY);
      // Nobody saw it here yet.
      theyInsert(text().indexOf('- contas'), '- bolo\n');
      session.put(note('Reuniao de quarta.\nPauta:\n- contas\n- ferias\n'));
      await pass(LATENCY);
      expect(both()).toEqual(Array(2).fill('Reuniao de quarta.\nPauta:\n- bolo\n- contas\n- ferias\n'));
      theyInsert('Reuniao de quarta.'.length, ' Sala 2.');
      await pass(PULL + LATENCY);
      session.undo();
      await pass(LATENCY);
      expect(both()).toEqual(Array(2).fill('Reuniao de terca. Sala 2.\nPauta:\n- bolo\n- contas\n'));
    });

    it('is in the browser again once undone, also when there was no room for it at first', async () => {
      session.put(note('meu texto'));
      await pass(LATENCY);
      almostFull();
      session.undo();
      expect([copy(), notes()]).toEqual(['texto do grupo', ['meu texto']]);
      await pass(LATENCY);
      // The tab closes.
      await enter();
      expect([session.body(), notes()]).toEqual(['texto do grupo', ['meu texto']]);
    });

    it('goes at once when the page says the same already', () => {
      session.put(note('texto do grupo'));
      expect(notes()).toEqual([]);
    });

    it('comes back also when the others took it out, and undo has nothing left to take', async () => {
      theyErase();
      await pass(PULL + LATENCY);
      session.put(note('meu texto'));
      await pass(LATENCY);
      theyErase();
      await pass(PULL);
      expect([session.body(), notes()]).toEqual(['', []]);
      session.undo();
      expect([session.body(), notes()]).toEqual(['', ['meu texto']]);
    });

    it('leaves in a note of its own what it covers and the server does not have', async () => {
      refusal = offline;
      session.edit('texto do grupo, e um paragrafo sem rede');
      await pass(LATENCY);
      session.put(note('meu texto'));
      expect(notes()).toEqual(['meu texto', 'texto do grupo, e um paragrafo sem rede']);
      refusal = null;
      await pass(PULL + 2 * LATENCY);
      expect([text(), notes()]).toEqual(['meu texto', ['texto do grupo, e um paragrafo sem rede']]);
      // Undone, it is on the page again, and has nothing to wait for.
      session.undo();
      await pass(LATENCY);
      expect([text(), notes()]).toEqual(['texto do grupo, e um paragrafo sem rede', ['meu texto']]);
    });

    it('stays when the server refuses the text, or someone restores an older one first', async () => {
      refuses = '<E';
      session.put(note('Aperte <Enter>'));
      await pass(PULL + 2 * LATENCY);
      expect([session.error() !== null, notes()]).toEqual([true, ['Aperte <Enter>']]);
      session.undo();
      refuses = null;
      await pass(2 * LATENCY);
      expect([session.error(), text(), notes()]).toEqual([null, 'texto do grupo', ['Aperte <Enter>']]);
      server['p1'].epoch = 2;
      session.put(note('meu texto'));
      await pass(2 * LATENCY);
      expect([...both(), notes()]).toEqual(['texto do grupo', 'texto do grupo', ['Aperte <Enter>', 'meu texto']]);
    });

    it('with nobody on the page does nothing', async () => {
      const mine = note('meu texto');
      session.close();
      session.put(mine);
      session.undo();
      await pass(LATENCY);
      expect([session.active(), text(), notes()]).toEqual([false, 'texto do grupo', ['meu texto']]);
    });
  });

  describe('the field', () => {
    let field: HTMLTextAreaElement;

    beforeEach(() => {
      field = document.createElement('textarea');
      session.field = field;
      field.value = session.body();
    });

    it('gets what the others write in the same instant, and keeps the caret and the selection', async () => {
      field.setSelectionRange(6, 8);
      theyInsert(0, 'DELA: ');
      await pass(PULL + LATENCY);
      expect(field.value).toBe('DELA: texto do grupo');
      expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe('do');
      expect(field.selectionStart).toBe(12);
      session.undo();
      session.put({ id: 'n1', version: 1, title: null, body: 'meu texto' });
      expect(field.value).toBe('meu texto');
      session.undo();
      expect(field.value).toBe('DELA: texto do grupo');
      void session.restore('foto');
      await pass(LATENCY);
      expect(field.value).toBe('versao restaurada');
    });

    it('is left alone while a letter is half made in it, but not for as long as the person rests', async () => {
      session.compose(true);
      session.edit('texto do grupo ');
      theyInsert(0, 'DELA: ');
      await pass(PULL + LATENCY);
      expect(session.body()).toBe('texto do grupo ');
      session.compose(false);
      await pass(PULL);
      expect(session.body()).toBe('DELA: texto do grupo ');

      session.compose(true);
      theyInsert(0, 'E ');
      await pass(PULL);
      expect(session.body()).toBe('DELA: texto do grupo ');
      await pass(PULL);
      expect(session.body()).toBe('E DELA: texto do grupo ');
      expect(text()).toBe('E DELA: texto do grupo ');
    });
  });
});
