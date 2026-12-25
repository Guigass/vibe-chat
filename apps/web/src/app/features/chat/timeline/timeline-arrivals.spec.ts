import { describe, expect, it } from 'vitest';
import { ChatMessage } from '../../../shared/models/chat.models';
import { TimelineArrivals } from './timeline-arrivals';

function msg(id: string, extra: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id,
    conversationId: 'c1',
    channelId: 'c1',
    authorUserId: 'u1',
    authorName: 'Alice',
    body: id,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'persisted',
    mine: false,
    ...extra,
  };
}

const persisted = (seq: number) => msg(`seq-${seq}`, { seq });
const sending = (id: string) => msg(id, { clientMessageId: id, status: 'sending', mine: true });

function opened(...list: ChatMessage[]): {
  arrivals: TimelineArrivals;
  ids: (...next: ChatMessage[]) => string[];
} {
  const arrivals = new TimelineArrivals();
  arrivals.open(list);
  return { arrivals, ids: (...next) => arrivals.take(next).map((m) => m.id) };
}

describe('TimelineArrivals (BUG-036)', () => {
  it('reports a message being sent once, not again when the server confirms it', () => {
    const { ids } = opened(persisted(1));
    expect(ids(persisted(1), sending('mine'))).toEqual(['mine']);
    expect(ids(persisted(1), { ...sending('mine'), id: 'server-id', seq: 2 })).toEqual([]);
    expect(
      ids(persisted(1), { ...sending('mine'), id: 'server-id', seq: 2 }, persisted(3)),
    ).toEqual(['seq-3']);
  });

  it('reports only what others sent while mine is on its way or failed at the end', () => {
    const { ids } = opened(persisted(1), sending('mine'));
    expect(ids(persisted(1), persisted(2), sending('mine'))).toEqual(['seq-2']);
    const failed = { ...sending('mine'), status: 'failed' as const, failedAfterSeq: 2 };
    expect(ids(persisted(1), persisted(2), failed)).toEqual([]);
    expect(ids(persisted(1), persisted(2), failed, persisted(3))).toEqual(['seq-3']);
  });

  it('leaves out older pages, edits and a page that only replaces rows', () => {
    const { ids } = opened(persisted(5), persisted(6));
    expect(ids(persisted(3), persisted(4), persisted(5), persisted(6))).toEqual([]);
    expect(
      ids(persisted(3), persisted(4), persisted(5), { ...persisted(6), body: 'edited' }),
    ).toEqual([]);
    expect(ids(persisted(4), persisted(5), persisted(6), persisted(7))).toEqual([]);
  });

  it('reports everything when an empty conversation fills up', () => {
    const { arrivals, ids } = opened();
    expect(arrivals.empty).toBe(true);
    expect(ids(persisted(1), persisted(2))).toEqual(['seq-1', 'seq-2']);
    expect(arrivals.empty).toBe(false);
    expect(ids()).toEqual([]);
    expect(ids(persisted(1), persisted(2))).toEqual(['seq-1', 'seq-2']);
  });

  it('starts over for another conversation', () => {
    const { arrivals, ids } = opened(persisted(40), sending('mine'));
    arrivals.open([persisted(3)]);
    expect(ids(persisted(3), persisted(4))).toEqual(['seq-4']);
  });
});
