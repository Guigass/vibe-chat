import '@angular/compiler';
import { Injector } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';
import { ChannelStore } from './channel.store';
import { ChatHubService } from './chat-hub.service';
import { MessageStore } from './message.store';
import { ThreadStore } from './thread.store';

const ignored = () => () => undefined;

describe('Unread counters after a time without real time (BUG-042)', () => {
  let missed: Array<{ channelId: string; unreadCount: number }>;
  let channels: ChannelStore;
  let messages: MessageStore;
  let reconnect: () => void;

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
            onMessage: ignored,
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
      { channelId: 'geral', unreadCount: 2 },
      { channelId: 'outro', unreadCount: 3 },
    ];
  });

  it('counts what the other channels missed, not what is being read on screen', async () => {
    reconnect();
    await vi.waitFor(() => expect(counters('outro')).toEqual([3, 1, 1]));
    expect(counters('geral')).toEqual([0, undefined, 1]);
  });

  it('also counts the channel on screen while the reader is back in the history', async () => {
    messages.setViewingLatest(false);
    reconnect();
    await vi.waitFor(() => expect(counters('geral')).toEqual([2, 1, 1]));
  });
});
