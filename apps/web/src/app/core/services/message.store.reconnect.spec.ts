import '@angular/compiler';
import { Injector } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';
import type { ChatMessage } from '../../shared/models/chat.models';
import { ChannelStore } from './channel.store';
import { ChatHubService } from './chat-hub.service';
import { MessageStore } from './message.store';
import { ThreadStore } from './thread.store';

const ignored = () => () => undefined;

describe('Unread counters after a time without real time (BUG-042)', () => {
  let missed: Array<{ channelId: string; unreadCount: number; lastReadSeq: number }>;
  let channels: ChannelStore;
  let messages: MessageStore;
  let reconnect: () => void;
  let receive: (message: ChatMessage) => void;

  const counters = (id: string) => {
    const channel = channels.channels().find((item) => item.id === id);
    return [channel?.unreadCount, channel?.mentionCount, channel?.pendingAnnouncementCount];
  };

  beforeEach(async () => {
    missed = [];
    const injector = Injector.create({
      providers: [
        ChannelStore,
        MessageStore,
        { provide: ThreadStore, useValue: { gapFillActive: vi.fn() } },
        {
          provide: AuthService,
          useValue: { isOfflineDemo: () => false, profile: () => ({ id: 'u-alice', name: 'Alice' }) },
        },
        {
          provide: ApiService,
          useValue: {
            getWorkspaces: async () => [{ id: 'ws', name: 'VibeChat', role: 'Member' }],
            getSpaces: async () => [],
            getChannels: async () =>
              ['geral', 'outro'].map((id) => ({ id, workspaceId: 'ws', name: id, unreadCount: 0 })),
            getMembers: async () => [],
            getPresence: async () => ({}),
            getGroupedContacts: async () => [],
            getMessagingPolicy: async () => ({}),
            getMessages: async () => ({ messages: [], hasMoreBefore: false, hasMoreAfter: false }),
            getPendingAnnouncements: async () => [],
            getWorkspaceChannelUnreads: async () =>
              missed.map((row) => ({ ...row, mentionCount: 1, pendingAnnouncementCount: 1 })),
          },
        },
        {
          provide: ChatHubService,
          useValue: {
            joinChannels: async () => undefined,
            onMessage: (handler: typeof receive) => {
              receive = handler;
              return () => undefined;
            },
            onMessageEdited: ignored,
            onMessageDeleted: ignored,
            onReactionChanged: ignored,
            onAttachmentThumbnailReady: ignored,
            onAttachmentScanCompleted: ignored,
            onLinkPreviewReady: ignored,
            onPollChanged: ignored,
            onAnnouncementAcknowledged: ignored,
            onReadCursorChanged: ignored,
            onReconnected: (handler: () => void) => {
              reconnect = handler;
              return () => undefined;
            },
          },
        },
      ],
    });
    channels = injector.get(ChannelStore);
    messages = injector.get(MessageStore);
    await channels.load();
    expect(channels.activeChannelId()).toBe('geral');
    missed = [
      { channelId: 'geral', unreadCount: 2, lastReadSeq: 5 },
      { channelId: 'outro', unreadCount: 3, lastReadSeq: 7 },
    ];
  });

  it('counts what the other channels missed, not what is being read on screen', async () => {
    reconnect();
    await vi.waitFor(() => expect(counters('outro')).toEqual([3, 1, 1]));
    expect(counters('geral')).toEqual([0, undefined, 1]);
  });

  it('counts the channel the person left before the answer arrived, not the one they opened', async () => {
    reconnect();
    channels.selectChannel('outro');
    await vi.waitFor(() => expect(counters('geral')).toEqual([2, 1, 1]));
    expect(counters('outro')).toEqual([0, undefined, 1]);
  });

  it('also counts the channel on screen while the reader is back in the history', async () => {
    messages.setViewingLatest(false);
    reconnect();
    await vi.waitFor(() => expect(counters('geral')).toEqual([2, 1, 1]));
  });

  describe('when a message arrives after the answer', () => {
    const arrives = (channelId: string, seq: number, more: Partial<ChatMessage> = {}) =>
      receive({
        id: `${channelId}-${seq}`,
        conversationId: channelId,
        channelId,
        authorUserId: 'u-bob',
        authorName: 'Bob',
        body: 'oi',
        createdAt: '2026-12-29T12:00:00.000Z',
        status: 'persisted',
        mine: false,
        seq,
        ...more,
      });

    beforeEach(async () => {
      reconnect();
      await vi.waitFor(() => expect(counters('outro')).toEqual([3, 1, 1]));
    });

    it('does not count again the ones the API has already counted', () => {
      arrives('outro', 9);
      arrives('outro', 10, { mentionsMe: true });
      expect(counters('outro')).toEqual([3, 1, 1]);

      arrives('outro', 11);
      arrives('outro', 12, { mentionsMe: true });
      expect(counters('outro')).toEqual([5, 2, 1]);
    });

    it('counts the ones of a topic, which has its own sequence', () => {
      arrives('outro', 1, { conversationId: 'topico' });
      expect(counters('outro')).toEqual([4, 1, 1]);
    });

    it('counts the ones of the channel that was on screen, whose counters did not change', () => {
      channels.selectChannel('outro');
      arrives('geral', 7);
      expect(counters('geral')).toEqual([1, undefined, 1]);
    });
  });
});
