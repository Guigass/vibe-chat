import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { ChatMessage, ChatThread } from '../../shared/models/chat.models';
import { MessageCommandDeps, sendChannelMessage } from './message-commands';
import { channelTimeline } from './message-patches';
import { compareMessagesBySeq } from './message-sync';
import { ThreadSendDeps, sendThreadMessage } from './thread-send';

function msg(body: string, seq: number, conversationId = 'c1'): ChatMessage {
  return {
    id: body,
    conversationId,
    channelId: 'c1',
    authorUserId: 'u2',
    authorName: 'Bob',
    body,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'persisted',
    mine: false,
    seq,
  };
}

const offline = () => Promise.reject(new Error('network'));
const common = {
  isDemo: () => false,
  isOfflineDemo: () => false,
  profile: () => ({ id: 'u1', name: 'Alice' }),
  replyTarget: () => null,
  setReplyTarget: () => undefined,
  setSending: () => undefined,
};

/** BUG-036: the failure stays in sight, where it happened, as the talk goes on. */
describe('a send that fails keeps its place', () => {
  it('in the channel', async () => {
    let list = [msg('before', 7)];
    const sent = await sendChannelMessage(
      {
        ...common,
        api: { sendMessage: offline },
        activeChannel: () => ({ id: 'c1' }),
        updateMessages: (fn: (current: ChatMessage[]) => ChatMessage[]) => (list = fn(list)),
      } as unknown as MessageCommandDeps,
      'failed',
    );

    expect(sent).toBe(false);
    list = [msg('after', 8), ...list];
    expect(channelTimeline(list, 'c1').map((m) => m.body)).toEqual(['before', 'failed', 'after']);
  });

  it('in the thread', async () => {
    const messages = signal([msg('before', 3, 't1')]);
    const active = signal({ id: 't1', channelId: 'c1', parentMessageId: 'p1' } as ChatThread);
    const sent = await sendThreadMessage(
      {
        ...common,
        api: { sendThreadMessage: offline },
        state: { messages, active },
      } as unknown as ThreadSendDeps,
      'failed',
    );

    expect(sent).toBe(false);
    const talk = [msg('after', 4, 't1'), ...messages()].sort(compareMessagesBySeq);
    expect(talk.map((m) => m.body)).toEqual(['before', 'failed', 'after']);
  });
});
