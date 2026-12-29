import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReadCursorScheduler } from './message-read-cursor';

describe('ReadCursorScheduler', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('coalesces a higher seq for the same channel', async () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const persist = vi.fn().mockResolvedValue(undefined);
    const cursor = new ReadCursorScheduler(persist);

    cursor.schedule('c1', 4, true);
    cursor.schedule('c1', 2, true);
    cursor.schedule('c1', 9, true);
    expect(persist).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledWith('c1', 9);
  });

  it('skips scheduling when persistence is not allowed', async () => {
    vi.useFakeTimers();
    const persist = vi.fn().mockResolvedValue(undefined);
    const cursor = new ReadCursorScheduler(persist);

    cursor.schedule('c1', 4, false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(persist).not.toHaveBeenCalled();
  });

  it('counts what was shown without focus as read only when the focus is back', async () => {
    vi.useFakeTimers();
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const persist = vi.fn().mockResolvedValue(undefined);
    const cursor = new ReadCursorScheduler(persist);

    cursor.schedule('c1', 7, true);
    cursor.schedule('c1', 5, true);
    cursor.flushPending();
    await vi.advanceTimersByTimeAsync(1000);
    expect(persist).not.toHaveBeenCalled();

    hasFocus.mockReturnValue(true);
    cursor.resume();
    await vi.advanceTimersByTimeAsync(1000);
    cursor.resume();
    await vi.advanceTimersByTimeAsync(1000);
    expect(persist.mock.calls).toEqual([['c1', 7]]);
  });

  it('flushes the pending cursor immediately', () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const persist = vi.fn().mockResolvedValue(undefined);
    const cursor = new ReadCursorScheduler(persist);

    cursor.schedule('c1', 3, true);
    cursor.flushPending();
    expect(persist).toHaveBeenCalledWith('c1', 3);

    vi.advanceTimersByTime(1000);
    expect(persist).toHaveBeenCalledTimes(1);
  });
});
