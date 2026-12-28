import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ui } from '../../../core/i18n/strings';
import { ThreadShare } from './thread-share';

describe('ThreadShare', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('repeats the key after a failure and uses another one after it works', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(undefined);
    const sharing = new ThreadShare(send);

    await sharing.share('t1', 'reply');
    expect(sharing.notice()).toBe(ui.threadShareError);
    await sharing.share('t1', 'reply');
    expect(sharing.notice()).toBe(ui.threadSharedToChannel);
    await sharing.share('t1', 'reply');

    const [lost, repeated, again] = send.mock.calls.map(([, , key]) => key);
    expect(repeated).toBe(lost);
    expect(again).not.toBe(lost);
    vi.runAllTimers();
    expect(sharing.notice()).toBeNull();
  });

  it('does not lend the key of one reply to another', async () => {
    const send = vi.fn().mockRejectedValue(new Error('timeout'));
    const sharing = new ThreadShare(send);
    await sharing.share('t1', 'reply');
    await sharing.share('t1', 'other');
    expect(send.mock.calls[1][2]).not.toBe(send.mock.calls[0][2]);
  });
});
