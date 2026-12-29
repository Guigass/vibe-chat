import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HubChannelMembership, isHubRateLimited, nextJoinRetryDelayMs } from './chat-hub-channels';

const rateLimit = () => new Error("An unexpected error occurred invoking 'JoinChannel': Rate limit exceeded.");

function setup(refuse: Set<string>) {
  const accepted: string[] = [];
  const onRecovered = vi.fn();
  const membership = new HubChannelMembership({
    invoke: async (id) => {
      if (refuse.has(id)) throw rateLimit();
      accepted.push(id);
    },
    canInvoke: () => true,
    onRecovered,
    retryDelayMs: () => 1000,
  });
  return { membership, accepted, onRecovered };
}

describe('HubChannelMembership (BUG-042)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('recognises the hub quota refusal', () => {
    expect(isHubRateLimited(rateLimit())).toBe(true);
    expect(isHubRateLimited(new Error('Forbidden'))).toBe(false);
    expect(nextJoinRetryDelayMs(0)).toBe(5000);
    expect(nextJoinRetryDelayMs(50)).toBe(30_000);
  });

  it('does not count a refused channel as joined and retries it when the quota renews', async () => {
    const refuse = new Set(['b']);
    const { membership, accepted, onRecovered } = setup(refuse);

    await membership.joinMany(['a', 'b']);
    expect(membership.isConfirmed('a')).toBe(true);
    expect(membership.isConfirmed('b')).toBe(false);
    expect(membership.isWanted('b')).toBe(true);

    // Still refused: stays pending and keeps retrying.
    await vi.advanceTimersByTimeAsync(1000);
    expect(membership.isConfirmed('b')).toBe(false);
    expect(onRecovered).not.toHaveBeenCalled();

    refuse.clear();
    await vi.advanceTimersByTimeAsync(1000);
    expect(membership.isConfirmed('b')).toBe(true);
    expect(accepted).toContain('b');
    expect(onRecovered).toHaveBeenCalledTimes(1);
  });

  it('asks again for a refused channel on the next joinMany', async () => {
    const refuse = new Set(['b']);
    const { membership, accepted } = setup(refuse);
    await membership.joinMany(['b']);
    refuse.clear();
    await membership.joinMany(['b']);
    expect(accepted).toEqual(['b']);
  });

  it('rejoins every wanted channel after reconnect and retries the refused ones', async () => {
    const refuse = new Set<string>();
    const { membership, accepted, onRecovered } = setup(refuse);
    await membership.joinMany(['a', 'b', 'c']);
    accepted.length = 0;

    refuse.add('b');
    await membership.rejoinAll();
    expect(accepted).toEqual(['a']);
    expect(membership.isConfirmed('a')).toBe(true);
    expect(membership.isConfirmed('c')).toBe(false);

    refuse.clear();
    await vi.advanceTimersByTimeAsync(1000);
    expect(accepted).toEqual(['a', 'b', 'c']);
    expect(onRecovered).toHaveBeenCalledTimes(1);
  });

  it('stops retrying a channel that was forgotten', async () => {
    const refuse = new Set(['b']);
    const { membership, accepted } = setup(refuse);
    await membership.joinMany(['b']);
    expect(membership.forget('b')).toBe(false);
    refuse.clear();
    await vi.advanceTimersByTimeAsync(5000);
    expect(accepted).toEqual([]);
  });

  it('rethrows refusals that are not the quota', async () => {
    const membership = new HubChannelMembership({
      invoke: async () => {
        throw new Error('Forbidden');
      },
      canInvoke: () => true,
      onRecovered: () => undefined,
    });
    await expect(membership.join('a')).rejects.toThrow('Forbidden');
  });
});
