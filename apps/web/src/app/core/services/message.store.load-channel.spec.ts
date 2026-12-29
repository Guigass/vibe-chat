import '@angular/compiler';
import { Injector } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';
import { ChatHubService } from './chat-hub.service';
import { ChannelStore } from './channel.store';
import { MessageStore } from './message.store';
import { ThreadStore } from './thread.store';
import { MOVED_BODY } from '../../shared/messaging/message-history';
import { ChatMessage } from '../../shared/models/chat.models';

describe('MessageStore loadChannel (OPS-E2E-B097)', () => {
  const channelId = '11111111-1111-1111-1111-111111111111';
  let getMessages: ReturnType<typeof vi.fn>;
  let joinChannel: ReturnType<typeof vi.fn>;
  let store: MessageStore;

  beforeEach(() => {
    joinChannel = vi.fn().mockResolvedValue(undefined);
    getMessages = vi.fn().mockResolvedValue({
      messages: [
        {
          id: 'm-1',
          conversationId: channelId,
          channelId,
          authorUserId: 'u-bob',
          authorName: 'Bob',
          body: 'olá',
          createdAt: '2026-08-10T12:00:00.000Z',
          seq: 1,
        },
      ],
      hasMoreBefore: false,
      hasMoreAfter: false,
    });

    const injector = Injector.create({
      providers: [
        MessageStore,
        {
          provide: ApiService,
          useValue: {
            getMessages,
            upsertReadCursor: vi.fn(),
            sendMessage: vi.fn(),
          },
        },
        {
          provide: AuthService,
          useValue: {
            isOfflineDemo: () => false,
            profile: () => ({ id: 'u-alice', name: 'Alice' }),
          },
        },
        {
          provide: ChatHubService,
          useValue: {
            joinChannel,
            onMessage: () => () => undefined,
            onMessageEdited: () => () => undefined,
            onMessageDeleted: () => () => undefined,
            onReactionChanged: () => () => undefined,
            onAttachmentThumbnailReady: () => () => undefined,
            onAttachmentScanCompleted: () => () => undefined,
            onLinkPreviewReady: () => () => undefined,
            onPollChanged: () => () => undefined,
            onAnnouncementAcknowledged: () => () => undefined,
            onReconnected: () => () => undefined,
          },
        },
        {
          provide: ChannelStore,
          useValue: {
            isDemo: () => false,
            activeChannelId: () => channelId,
            activeChannel: () => ({
              id: channelId,
              workspaceId: 'ws',
              name: 'geral',
              unreadCount: 0,
            }),
            bumpUnread: vi.fn(),
            bumpMention: vi.fn(),
            syncChannelUnread: vi.fn(),
          },
        },
        {
          provide: ThreadStore,
          useValue: {
            bumpReplyCount: vi.fn(),
            gapFillActive: vi.fn(),
            applyLinkPreviewCleared: vi.fn(),
          },
        },
      ],
    });
    store = injector.get(MessageStore);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not flash loading when the channel already has cached messages', async () => {
    await store.loadChannel(channelId);
    expect(store.loading()).toBe(false);
    expect(store.forActiveChannel()).toHaveLength(1);

    const pending = store.loadChannel(channelId);
    expect(store.loading()).toBe(false);
    await pending;

    expect(store.loading()).toBe(false);
    expect(getMessages).toHaveBeenCalledTimes(2);
  });

  it('shows loading on the first fetch of an empty channel', async () => {
    let release!: () => void;
    getMessages.mockReturnValue(
      new Promise((resolve) => {
        release = () =>
          resolve({
            messages: [],
            hasMoreBefore: false,
            hasMoreAfter: false,
          });
      }),
    );

    const pending = store.loadChannel(channelId);
    expect(store.loading()).toBe(true);
    release();
    await pending;
    expect(store.loading()).toBe(false);
  });

  it('closes the bar of a message that left while the connection was down (BUG-054)', async () => {
    const read = (patch: Partial<ChatMessage>) =>
      getMessages.mockResolvedValue({
        messages: [{ id: 'M-1', channelId, authorUserId: 'u-bob', body: 'olá', seq: 1, ...patch }],
        hasMoreBefore: false,
        hasMoreAfter: false,
      });
    for (const patch of [{ body: MOVED_BODY }, { deletedAt: '2026-08-10T12:05:00.000Z' }]) {
      read({});
      await store.loadChannel(channelId);
      store.setReplyTarget(store.forActiveChannel()[0]);

      await store.gapFillChannel(channelId);
      expect(store.replyTarget()?.id).toBe('M-1');

      read(patch);
      await store.gapFillChannel(channelId);
      expect(store.replyTarget()).toBeNull();
    }
  });

  describe('catching up a channel (BUG-042)', () => {
    const page = (seq: number) => ({
      messages: [{ id: `M-${seq}`, channelId, seq }],
      hasMoreBefore: true,
      hasMoreAfter: false,
    });
    const shown = () => store.forActiveChannel().map((message) => message.seq);

    it('reads from the last message it has', async () => {
      getMessages.mockResolvedValueOnce(page(200));
      await store.loadChannel(channelId);
      getMessages.mockResolvedValueOnce(page(201));
      await store.gapFillChannel(channelId);
      expect(getMessages).toHaveBeenLastCalledWith(channelId, { after: 150, take: 100 });
      expect(shown()).toEqual([200, 201]);
    });

    it('opens the latest page when the channel could not be loaded', async () => {
      getMessages.mockRejectedValueOnce(new Error('offline'));
      await store.loadChannel(channelId);
      expect(store.paginationForActive().loadError).toBe('retry');

      getMessages.mockResolvedValueOnce(page(200));
      await store.gapFillChannel(channelId);
      expect(getMessages).toHaveBeenLastCalledWith(channelId, { take: 50 });
      expect(shown()).toEqual([200]);
      expect(store.paginationForActive()).toMatchObject({ hasMoreBefore: true, loadError: null });
    });

    it('leaves no hole when another page gets there first', async () => {
      let answer!: (value: unknown) => void;
      getMessages.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const catchingUp = store.gapFillChannel(channelId);
      getMessages.mockResolvedValueOnce(page(60));
      await store.loadChannel(channelId);

      getMessages.mockResolvedValueOnce(page(61));
      answer(page(200));
      await catchingUp;
      expect(getMessages).toHaveBeenLastCalledWith(channelId, { after: 10, take: 100 });
      expect(shown()).toEqual([60, 61]);
    });
  });

  it('loads history when the realtime join is rejected', async () => {
    joinChannel.mockRejectedValue(new Error('Rate limit exceeded'));

    await store.loadChannel(channelId);

    expect(getMessages).toHaveBeenCalledWith(channelId, { take: 50 });
    expect(store.forActiveChannel()).toHaveLength(1);
    expect(store.paginationForActive().loadError).toBeNull();
    expect(store.loading()).toBe(false);
  });
});
