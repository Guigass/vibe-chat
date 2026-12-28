import '@angular/compiler';
import { Injector } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { MOVED_BODY } from '../../shared/messaging/message-history';
import { ChatMessage, ChatThread } from '../../shared/models/chat.models';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';
import { ChannelStore } from './channel.store';
import { ChatHubService } from './chat-hub.service';
import { ThreadStore } from './thread.store';

function message(id: string, patch: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id,
    conversationId: 't1',
    channelId: 'c1',
    authorUserId: 'u-alice',
    authorName: 'Alice',
    body: 'contrato',
    createdAt: '2026-08-10T12:00:00.000Z',
    status: 'persisted',
    mine: true,
    seq: 1,
    ...patch,
  };
}

describe('ThreadStore after a reconnection', () => {
  it('closes the bar of a reply, or of the parent, that left while it was down (BUG-054)', async () => {
    const thread = (parent: ChatMessage) => ({ id: 't1', channelId: 'c1', parentMessage: parent }) as ChatThread;
    const api = {
      getThread: vi.fn().mockResolvedValue(thread(message('parent'))),
      getThreadMessages: vi.fn().mockResolvedValue([message('reply')]),
    };
    const store = Injector.create({
      providers: [
        ThreadStore,
        { provide: ApiService, useValue: api },
        { provide: AuthService, useValue: { profile: () => ({ id: 'u-alice' }), isOfflineDemo: () => false } },
        { provide: ChannelStore, useValue: { isDemo: () => false, activeChannel: () => ({ id: 'c1' }) } },
        { provide: ChatHubService, useValue: new Proxy({}, { get: () => () => () => undefined }) },
      ],
    }).get(ThreadStore);
    await store.openById('t1');

    store.setReplyTarget(message('reply'));
    await store.gapFillActive();
    expect(store.replyTarget()?.id).toBe('reply');

    api.getThreadMessages.mockResolvedValue([message('reply', { body: MOVED_BODY })]);
    await store.gapFillActive();
    expect(store.replyTarget()).toBeNull();

    store.setReplyTarget(message('parent'));
    api.getThread.mockResolvedValue(thread(message('parent', { deletedAt: '2026-08-10T12:05:00.000Z' })));
    await store.gapFillActive();
    expect(store.replyTarget()).toBeNull();
  });
});
