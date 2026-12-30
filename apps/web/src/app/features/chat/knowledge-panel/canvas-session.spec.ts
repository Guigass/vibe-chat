import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { CanvasApiService, CanvasPublish } from '../../../core/api/canvas-api.service';
import { base64ToBytes, bytesToBase64, canvasTextName } from './canvas-doc';
import { CanvasSession } from './canvas-session';

const LATENCY = 100;
const PULL = 4000;

describe('CanvasSession (BUG-058, BUG-059)', () => {
  let session: CanvasSession;
  let server: Record<string, { doc: Y.Doc; epoch: number; seq: number }>;
  let sent: { key: string; bytes: number }[];
  /** How long an answer takes, for what is asked from now on. */
  let slowness: number;
  /** What the next publishes answer instead of taking the update. */
  let refusal: Error | null;
  let leftBehind: string[];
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
    peers: [],
    snapshots: [],
  });
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const latency = (ms = LATENCY) => new Promise((done) => setTimeout(done, ms));
  const code = (value: string) => new Error(JSON.stringify({ error: value }));
  /** The other person writes. This browser only knows with an answer or a pull. */
  const theyInsert = (index: number, words: string) => {
    server['p1'].doc.getText(canvasTextName).insert(index, words);
    server['p1'].seq++;
  };
  const newServer = (words: string) => {
    const doc = new Y.Doc();
    doc.getText(canvasTextName).insert(0, words);
    return { doc, epoch: 1, seq: 1 };
  };

  const open = async (id: string) => {
    void session.open('ws', id, (words) => leftBehind.push(`${id}: ${words}`));
    await pass(LATENCY);
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    server = { p1: newServer('texto do grupo'), p2: newServer('outra pagina') };
    sent = [];
    slowness = LATENCY;
    refusal = null;
    leftBehind = [];
    refuses = null;
    restoredBody = null;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CanvasApiService,
          useValue: {
            // The server reads or writes when the request gets there. The answer takes its time.
            open: async (_workspace: string, id: string) => {
              const answer = { ...state(id), body: restoredBody ?? text(id) };
              await latency(slowness);
              return answer;
            },
            presence: async () => undefined,
            restore: async (_workspace: string, id: string) => {
              server[id] = { ...newServer('versao restaurada'), epoch: server[id].epoch + 1 };
              const answer = state(id);
              await latency(slowness);
              return answer;
            },
            publish: async (_workspace: string, id: string, update: CanvasPublish) => {
              const next = new Y.Doc();
              Y.applyUpdate(next, Y.encodeStateAsUpdate(server[id].doc));
              Y.applyUpdate(next, base64ToBytes(update.updateBase64));
              const unsafe = refuses !== null && next.getText(canvasTextName).toString().includes(refuses);
              const refused =
                refusal ??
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
    session = TestBed.inject(CanvasSession);
    await open('p1');
  });

  afterEach(() => {
    session.close();
    vi.useRealTimers();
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
      session.undo();
      await pass(LATENCY);
      expect(both()).toEqual(['DEPOIS, ANTES: texto do grupo', 'DEPOIS, ANTES: texto do grupo']);
    });

    it('with nothing written leaves the text of the group alone', async () => {
      session.undo();
      await pass(LATENCY);
      expect(both()).toEqual(['texto do grupo', 'texto do grupo']);
    });
  });

  it('keeps every letter in its place when typing is faster than the answers', async () => {
    const words = ' digitado sem parar';
    for (let typed = 1; typed <= words.length; typed++) {
      // Like the field: each key adds to the text now on screen.
      session.edit(session.body() + words[typed - 1]);
      await pass(LATENCY / 3);
    }
    await pass(2 * LATENCY);
    expect(both()).toEqual([`texto do grupo${words}`, `texto do grupo${words}`]);
    // What was typed during an answer goes together in the next update, each one with a key of its own.
    expect(sent.length).toBeLessThan(words.length / 2);
    expect(new Set(sent.map((update) => update.key)).size).toBe(sent.length);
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
    expect(both()).toEqual(['meu texto, mais novo', 'meu texto, mais novo']);
    session.undo();
    expect(session.body()).toBe('texto do grupo');
  });

  it('an answer about the page I left does not touch the one now open, nor hold it', async () => {
    slowness = 10 * LATENCY;
    session.edit('meu texto');
    slowness = LATENCY;
    await open('p2');
    session.edit('outra pagina, minha');
    await pass(LATENCY);
    const now = () => [session.body(), session.committed(), text('p2'), text('p1')];
    expect(now()).toEqual(['outra pagina, minha', 'outra pagina, minha', 'outra pagina, minha', 'meu texto']);
    await pass(10 * LATENCY);
    expect(now()).toEqual(['outra pagina, minha', 'outra pagina, minha', 'outra pagina, minha', 'meu texto']);
    expect(leftBehind).toEqual([]);
  });

  it('neither does a pull that left before it opened', async () => {
    theyInsert(0, 'DELA: ');
    slowness = 10 * LATENCY;
    await pass(PULL);
    slowness = LATENCY;
    await open('p2');
    await pass(10 * LATENCY);
    expect([session.body(), session.committed()]).toEqual(['outra pagina', 'outra pagina']);
  });

  it('restoring brings the older text here, and never into the page opened meanwhile', async () => {
    void session.restore('foto');
    await pass(LATENCY);
    expect(session.body()).toBe('versao restaurada');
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
    const offline = new TypeError('Failed to fetch');

    it('is handed back when the page closes', async () => {
      refusal = offline;
      session.edit('texto do grupo, sem rede');
      await pass(LATENCY);
      expect(leftBehind).toEqual([]);
      // The page is the same, but its version may be newer: the last one who opened it is who gets the text.
      void session.open('ws', 'p1', (words) => leftBehind.push(`p1, de novo: ${words}`));
      session.close();
      expect(leftBehind).toEqual(['p1, de novo: texto do grupo, sem rede']);
    });

    it('is handed back when the page closes before the answer, and only if it did not get there', async () => {
      session.edit('texto do grupo, a tempo');
      await open('p2');
      await pass(LATENCY);
      expect([text('p1'), leftBehind]).toEqual(['texto do grupo, a tempo', []]);
      refusal = offline;
      session.edit('outra pagina, sem rede');
      await open('p1');
      await pass(LATENCY);
      expect(leftBehind).toEqual(['p2: outra pagina, sem rede']);
    });

    it('is handed back when the tab reloads, before the answer or without network', async () => {
      const reload = () => window.dispatchEvent(new Event('pagehide'));
      reload();
      expect(leftBehind).toEqual([]);
      session.edit('texto do grupo, a caminho');
      reload();
      expect(leftBehind).toEqual(['p1: texto do grupo, a caminho']);
      await pass(LATENCY);
      reload();
      expect(leftBehind).toHaveLength(1);
      refusal = offline;
      session.edit('texto do grupo, sem rede');
      await pass(LATENCY);
      reload();
      expect(leftBehind[1]).toBe('p1: texto do grupo, sem rede');
    });

    it('is handed back when someone restores the shared text meanwhile', async () => {
      server['p1'].epoch = 2;
      session.edit('texto do grupo, e o meu');
      await pass(2 * LATENCY);
      expect(leftBehind).toEqual(['p1: texto do grupo, e o meu']);
      expect(both()).toEqual(['texto do grupo', 'texto do grupo']);
    });

    it('only waits for its turn when the server is busy with the others', async () => {
      refusal = code('CanvasEpochMismatch');
      session.edit('texto do grupo, e o meu');
      await pass(2 * LATENCY);
      expect(session.body()).toBe('texto do grupo, e o meu');
      refusal = null;
      await pass(PULL + 2 * LATENCY);
      expect(both()).toEqual(['texto do grupo, e o meu', 'texto do grupo, e o meu']);
      expect(leftBehind).toEqual([]);
    });
  });

  describe('a whole text put in at once', () => {
    let delivered: boolean | null;
    const undone = vi.fn();
    const put = (words: string) => {
      delivered = null;
      void session.put(words, undone).then((value) => (delivered = value));
    };

    beforeEach(() => undone.mockReset());

    it('is only delivered once the server has it', async () => {
      put('meu texto');
      expect(session.body()).toBe('meu texto');
      await pass(LATENCY - 1);
      expect(delivered).toBeNull();
      await pass(1);
      expect([delivered, text()]).toEqual([true, 'meu texto']);
      put('meu texto');
      await pass(0);
      expect(delivered).toBe(true);
    });

    it('waits for the network to come back', async () => {
      refusal = new TypeError('Failed to fetch');
      put('meu texto');
      await pass(LATENCY);
      expect([delivered, text()]).toEqual([null, 'texto do grupo']);
      // Asking again while it waits does not make it true.
      put('meu texto');
      await pass(0);
      expect(delivered).toBeNull();
      refusal = null;
      await pass(PULL + 2 * LATENCY);
      expect([delivered, text()]).toEqual([true, 'meu texto']);
    });

    it('is not delivered if it is undone before the network comes back', async () => {
      refusal = new TypeError('Failed to fetch');
      put('meu texto');
      await pass(LATENCY);
      session.undo();
      await pass(0);
      expect([delivered, undone.mock.calls.length]).toEqual([false, 0]);
      refusal = null;
      await pass(PULL + 2 * LATENCY);
      expect(both()).toEqual(['texto do grupo', 'texto do grupo']);
    });

    it('is left behind when the page closes first, or someone restores the shared text', async () => {
      refusal = code('UnsafeKnowledgeBody');
      put('Aperte <Enter>');
      await pass(PULL);
      expect([delivered, session.error() !== null]).toEqual([null, true]);
      session.close();
      await pass(0);
      expect(delivered).toBe(false);
      put('sem pagina aberta');
      await pass(0);
      expect(delivered).toBe(false);

      refusal = null;
      await open('p1');
      server['p1'].epoch = 2;
      put('meu texto');
      await pass(2 * LATENCY);
      expect([delivered, ...both()]).toEqual([false, 'texto do grupo', 'texto do grupo']);
    });

    it('tells when undo takes it out, and only then', async () => {
      session.edit('texto do grupo, antes');
      put('meu texto');
      await pass(LATENCY);
      expect(delivered).toBeNull();
      await pass(LATENCY);
      expect(delivered).toBe(true);
      session.edit('meu texto, e mais');
      session.undo();
      expect([session.body(), undone.mock.calls.length]).toEqual(['meu texto', 0]);
      session.undo();
      expect([session.body(), undone.mock.calls.length]).toEqual(['texto do grupo, antes', 1]);
    });
  });
});
