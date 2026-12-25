import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BotRun, BotRuntimeApiService } from '../api/bot-runtime-api.service';
import { BotRunStore } from './bot-run.store';

const run = (patch: Partial<BotRun> = {}): BotRun => ({
  id: 'run-1',
  botId: 'bot-1',
  status: 'queued',
  error: null,
  acted: false,
  cancelRequested: false,
  tools: [],
  ...patch,
});
const refused = (status: number, code: string) =>
  Object.assign(new Error(JSON.stringify({ error: code })), { status });

describe('BotRunStore', () => {
  const getRun = vi.fn();
  const cancelRun = vi.fn();
  let store: BotRunStore;

  beforeEach(() => {
    vi.useFakeTimers();
    getRun.mockReset().mockResolvedValue(run({ status: 'running' }));
    cancelRun.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: BotRuntimeApiService, useValue: { getRun, cancelRun } }],
    });
    store = TestBed.inject(BotRunStore);
  });

  afterEach(() => vi.useRealTimers());

  const ask = (patch: Partial<BotRun> = {}, conversation = 'ch-1') =>
    store.follow(conversation, { workspaceId: 'ws-1', text: 'oi', run: run(patch) });
  const status = (conversation = 'ch-1') => store.of(conversation)?.run.status;

  it('reads the state until the bot is done, and then never again', async () => {
    getRun
      .mockResolvedValueOnce(run({ status: 'running' }))
      .mockResolvedValueOnce(run({ status: 'waiting_approval' }))
      .mockResolvedValue(run({ status: 'completed' }));
    ask();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(getRun).toHaveBeenCalledWith('ws-1', 'bot-1', 'run-1');
    expect(status()).toBe('running');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(status()).toBe('waiting_approval');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(status()).toBe('completed');
    await vi.advanceTimersByTimeAsync(600_000);
    expect(getRun).toHaveBeenCalledTimes(3);
  });

  it('asks less often while nothing changes, and still notices the end within ten seconds', async () => {
    getRun.mockResolvedValue(run({ status: 'waiting_approval' }));
    ask({ status: 'waiting_approval' });
    await vi.advanceTimersByTimeAsync(3_600_000);
    const inOneHour = getRun.mock.calls.length;
    expect(inOneHour).toBeLessThan(400);
    getRun.mockResolvedValue(run({ status: 'completed' }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(status()).toBe('completed');
  });

  it('does not take a dropped connection for a failed question', async () => {
    getRun.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(run({ status: 'completed' }));
    ask();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(status()).toBe('queued');
    await vi.advanceTimersByTimeAsync(3_000);
    expect(status()).toBe('completed');
  });

  it('gives up on a question that no longer exists, and says why', async () => {
    getRun.mockRejectedValue(refused(404, 'BotRuntimeNotFound'));
    ask();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getRun).toHaveBeenCalledTimes(1);
    expect(store.of('ch-1')?.run).toMatchObject({ status: 'failed', error: 'BotRuntimeNotFound' });
  });

  it('keeps following a question told to stop until it really stops', async () => {
    cancelRun.mockResolvedValue(run({ status: 'running', cancelRequested: true }));
    ask({ status: 'running' });
    await store.cancel('ch-1');
    expect(store.of('ch-1')?.run).toMatchObject({ status: 'running', cancelRequested: true });

    // A state read before the cancel arrives after it.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(store.of('ch-1')?.run).toMatchObject({ status: 'running', cancelRequested: true });

    getRun.mockResolvedValue(run({ status: 'cancelled' }));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(status()).toBe('cancelled');
  });

  it('shows how a question ended when the cancel arrives too late', async () => {
    cancelRun.mockRejectedValue(refused(409, 'BotRuntimeAlreadyFinished'));
    getRun.mockResolvedValue(run({ status: 'completed' }));
    ask({ status: 'running' });
    await store.cancel('ch-1');
    expect(status()).toBe('completed');
  });

  it('tells whoever cancels that the request did not get through', async () => {
    cancelRun.mockRejectedValue(new TypeError('Failed to fetch'));
    ask({ status: 'running' });
    await expect(store.cancel('ch-1')).rejects.toThrow('Failed to fetch');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(getRun).toHaveBeenCalled();
  });

  it('ignores a late state of a question that ended, was replaced or was forgotten', async () => {
    let late!: (value: BotRun) => void;
    const slow = () => getRun.mockReturnValueOnce(new Promise<BotRun>((resolve) => (late = resolve)));

    slow();
    ask({ status: 'running' });
    await vi.advanceTimersByTimeAsync(2_000);
    cancelRun.mockResolvedValue(run({ status: 'cancelled' }));
    await store.cancel('ch-1');
    late(run({ status: 'running' }));
    await vi.advanceTimersByTimeAsync(0);
    expect(status()).toBe('cancelled');

    slow();
    ask({ status: 'running' });
    await vi.advanceTimersByTimeAsync(2_000);
    ask({ id: 'run-2', status: 'queued' });
    late(run({ status: 'completed' }));
    await vi.advanceTimersByTimeAsync(0);
    expect(store.of('ch-1')?.run).toMatchObject({ id: 'run-2', status: 'queued' });

    store.forget('ch-1');
    getRun.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getRun).not.toHaveBeenCalled();
    expect(store.of('ch-1')).toBeNull();
  });

  it('keeps one question per conversation, each with its own state', async () => {
    getRun.mockImplementation(async (_workspace, _bot, id: string) =>
      run({ id, status: id === 'run-1' ? 'completed' : 'running' }),
    );
    ask();
    ask({ id: 'run-2' }, 'topic-1');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(status('ch-1')).toBe('completed');
    expect(status('topic-1')).toBe('running');
    expect(store.of('ch-2')).toBeNull();
    expect(store.of(null)).toBeNull();
  });
});
