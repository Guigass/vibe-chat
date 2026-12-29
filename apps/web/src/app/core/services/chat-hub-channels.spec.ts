import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HubChannelMembership } from './chat-hub-channels';

const hubError = (detail = '') =>
  new Error(`An unexpected error occurred invoking 'JoinChannel' on the server.${detail}`);
const QUOTA_SPENT = hubError(' HubException: Rate limit exceeded.');
const NO_ACCESS = hubError(' HubException: Not authorized for channel.');
const SERVER_ERROR = hubError();
const FIRST_RETRY_MS = 1_200;
const LONGEST_RETRY_MS = 12_000;

describe('HubChannelMembership (BUG-042)', () => {
  let asked: string[];
  let refusals: Map<string, Error>;
  let connected: boolean;
  let slowAnswer: Promise<void> | undefined;
  let onRecovered: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let membership: HubChannelMembership;

  /** The channels asked for since the last call. */
  const takeAsked = () => asked.splice(0);

  beforeEach(() => {
    vi.useFakeTimers();
    asked = [];
    refusals = new Map();
    connected = true;
    slowAnswer = undefined;
    onRecovered = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    membership = new HubChannelMembership({
      invoke: async (channelId) => {
        asked.push(channelId);
        await slowAnswer;
        const refusal = refusals.get(channelId);
        if (refusal) throw refusal;
      },
      canInvoke: () => connected,
      onRecovered,
    });
  });

  afterEach(() => vi.useRealTimers());

  it.each([
    { reason: 'the quota is spent', refusal: QUOTA_SPENT },
    { reason: 'the server fails', refusal: SERVER_ERROR },
  ])('asks again on its own when $reason, and tells when the channel gets in', async ({ refusal }) => {
    refusals.set('b', refusal);
    await membership.joinMany(['a', 'b']);
    expect(takeAsked()).toEqual(['a', 'b']);

    await vi.advanceTimersByTimeAsync(LONGEST_RETRY_MS);
    expect(new Set(takeAsked())).toEqual(new Set(['b']));
    expect(onRecovered).not.toHaveBeenCalled();

    refusals.clear();
    await vi.advanceTimersByTimeAsync(LONGEST_RETRY_MS);
    expect(takeAsked()).toEqual(['b']);
    expect(onRecovered).toHaveBeenCalledTimes(1);
  });

  it('does not insist on a channel without access', async () => {
    refusals.set('private', NO_ACCESS);
    await membership.joinMany(['private']);
    takeAsked();

    await vi.advanceTimersByTimeAsync(LONGEST_RETRY_MS);
    await membership.joinMany(['private']);
    expect(takeAsked()).toEqual([]);
  });

  it('asks every time a channel is opened: the API removes people without telling', async () => {
    await membership.join('private');
    refusals.set('private', NO_ACCESS);
    await membership.join('private');
    refusals.clear();
    await membership.join('private');
    expect(takeAsked()).toEqual(['private', 'private', 'private']);
  });

  it('opening a channel waits for the answer that is on its way', async () => {
    let answer!: () => void;
    slowAnswer = new Promise((resolve) => (answer = resolve));
    const opened = vi.fn();
    void membership.joinMany(['a']);
    const opening = membership.join('a').then(opened);
    await vi.advanceTimersByTimeAsync(LONGEST_RETRY_MS);
    expect(opened).not.toHaveBeenCalled();

    answer();
    await opening;
    expect(takeAsked()).toEqual(['a']);
  });

  it('asks for every channel again on a new connection', async () => {
    refusals.set('b', QUOTA_SPENT);
    await membership.joinMany(['a', 'b']);
    takeAsked();
    refusals.clear();

    connected = false;
    membership.reset();
    await membership.joinMany(['c']);
    await vi.advanceTimersByTimeAsync(LONGEST_RETRY_MS);
    expect(takeAsked()).toEqual([]);

    connected = true;
    await membership.joinPending();
    expect(takeAsked()).toEqual(['a', 'b', 'c']);
  });

  it('asks again when the answer only arrives after the connection is gone', async () => {
    let answer!: () => void;
    slowAnswer = new Promise((resolve) => (answer = resolve));
    const opening = membership.join('a');
    membership.reset();
    answer();
    await opening;
    takeAsked();

    await membership.joinPending();
    expect(takeAsked()).toEqual(['a']);
  });

  it('does not let a channel that keeps failing hold the others', async () => {
    connected = false;
    await membership.joinMany(['broken', 'b', 'c']);
    connected = true;
    refusals.set('broken', SERVER_ERROR);
    await membership.joinPending();
    expect(takeAsked()).toEqual(['broken']);

    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(takeAsked()).toEqual(['b', 'c', 'broken']);
    expect(onRecovered).toHaveBeenCalledTimes(1);
  });

  it('stops asking for a channel the person left', async () => {
    refusals.set('b', QUOTA_SPENT);
    await membership.joinMany(['b']);
    takeAsked();
    membership.forget('b');
    await vi.advanceTimersByTimeAsync(LONGEST_RETRY_MS);
    expect(takeAsked()).toEqual([]);
  });
});
