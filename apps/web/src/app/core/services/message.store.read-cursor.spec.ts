import '@angular/compiler';
import { Injector, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';
import { ChatMessage } from '../../shared/models/chat.models';
import { ChatHubService } from './chat-hub.service';
import { ChannelStore } from './channel.store';
import { MessageStore } from './message.store';
import { ThreadStore } from './thread.store';

describe('MessageStore read cursor (BUG-002)', () => {
  const channelId = '11111111-1111-1111-1111-111111111111';
  let upsertReadCursor: ReturnType<typeof vi.fn>;
  let getMessages: ReturnType<typeof vi.fn>;
  let messageHandler: ((message: ChatMessage) => void) | null;
  let activeChannelId: ReturnType<typeof signal<string | null>>;
  let bumpUnread: ReturnType<typeof vi.fn>;
  let syncChannelUnread: ReturnType<typeof vi.fn>;
  let store: MessageStore;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    upsertReadCursor = vi.fn().mockResolvedValue(undefined);
    syncChannelUnread = vi.fn().mockResolvedValue(undefined);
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
          seq: 7,
        },
        {
          id: 'm-2',
          conversationId: channelId,
          channelId,
          authorUserId: 'u-alice',
          authorName: 'Alice',
          body: 'oi',
          createdAt: '2026-08-10T12:01:00.000Z',
          seq: 12,
        },
      ],
      hasMoreBefore: false,
      hasMoreAfter: false,
    });
    messageHandler = null;
    activeChannelId = signal<string | null>(channelId);
    bumpUnread = vi.fn();

    const injector = Injector.create({
      providers: [
        MessageStore,
        {
          provide: ApiService,
          useValue: {
            getMessages,
            upsertReadCursor,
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
            joinChannel: vi.fn().mockResolvedValue(undefined),
            onMessage: (handler: (message: ChatMessage) => void) => {
              messageHandler = handler;
              return () => {
                messageHandler = null;
              };
            },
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
            activeChannelId: () => activeChannelId(),
            activeChannel: () => ({
              id: channelId,
              workspaceId: 'ws',
              name: 'geral',
              unreadCount: 0,
            }),
            bumpUnread,
            bumpMention: vi.fn(),
            syncChannelUnread,
            patchChannel: vi.fn(),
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
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('does not persist read cursor on loadChannel until the user reads', async () => {
    await store.loadChannel(channelId);

    expect(getMessages).toHaveBeenCalledWith(channelId, { take: 50 });
    expect(upsertReadCursor).not.toHaveBeenCalled();
  });

  it('debounces upsertReadCursor for remote messages on the active channel', async () => {
    expect(messageHandler).toBeTruthy();

    messageHandler!({
      id: 'm-remote-1',
      conversationId: channelId,
      channelId,
      authorUserId: 'u-bob',
      authorName: 'Bob',
      body: 'ping',
      createdAt: '2026-08-10T12:02:00.000Z',
      status: 'persisted',
      mine: false,
      seq: 13,
    });
    messageHandler!({
      id: 'm-remote-2',
      conversationId: channelId,
      channelId,
      authorUserId: 'u-bob',
      authorName: 'Bob',
      body: 'pong',
      createdAt: '2026-08-10T12:02:01.000Z',
      status: 'persisted',
      mine: false,
      seq: 14,
    });

    expect(upsertReadCursor).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);

    expect(upsertReadCursor).toHaveBeenCalledTimes(1);
    expect(upsertReadCursor).toHaveBeenCalledWith(channelId, 14);
    expect(syncChannelUnread).toHaveBeenCalledWith(channelId);
  });

  it('saves the cursor of what arrived without focus when the window is focused again', async () => {
    vi.mocked(document.hasFocus).mockReturnValue(false);
    messageHandler!({
      id: 'm-unfocused',
      conversationId: channelId,
      channelId,
      authorUserId: 'u-bob',
      authorName: 'Bob',
      body: 'psiu',
      createdAt: '2026-08-10T12:02:00.000Z',
      status: 'persisted',
      mine: false,
      seq: 15,
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(upsertReadCursor).not.toHaveBeenCalled();

    vi.mocked(document.hasFocus).mockReturnValue(true);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(upsertReadCursor).toHaveBeenCalledWith(channelId, 15);
  });

  it('does not call upsertReadCursor for messages on inactive channels', async () => {
    activeChannelId.set('22222222-2222-2222-2222-222222222222');
    expect(messageHandler).toBeTruthy();

    messageHandler!({
      id: 'm-other',
      conversationId: channelId,
      channelId,
      authorUserId: 'u-bob',
      authorName: 'Bob',
      body: 'outra',
      createdAt: '2026-08-10T12:03:00.000Z',
      status: 'persisted',
      mine: false,
      seq: 20,
    });

    await vi.advanceTimersByTimeAsync(1000);

    expect(upsertReadCursor).not.toHaveBeenCalled();
  });

  it('bumps unread and skips read cursor when viewer is in history', async () => {
    store.setViewingLatest(false);
    expect(messageHandler).toBeTruthy();

    messageHandler!({
      id: 'm-history',
      conversationId: channelId,
      channelId,
      authorUserId: 'u-bob',
      authorName: 'Bob',
      body: 'enquanto lia',
      createdAt: '2026-08-10T12:04:00.000Z',
      status: 'persisted',
      mine: false,
      seq: 21,
    });

    await vi.advanceTimersByTimeAsync(1000);

    expect(upsertReadCursor).not.toHaveBeenCalled();
    expect(bumpUnread).toHaveBeenCalledWith(channelId, 21);
  });

  it('persists max seq when markViewedLatest is called', async () => {
    await store.loadChannel(channelId);
    upsertReadCursor.mockClear();
    syncChannelUnread.mockClear();

    store.markViewedLatest();
    await vi.advanceTimersByTimeAsync(1000);

    expect(upsertReadCursor).toHaveBeenCalledWith(channelId, 12);
    expect(syncChannelUnread).toHaveBeenCalledWith(channelId);
  });

  it('persists immediately when markActiveChannelRead is called (B-099)', async () => {
    await store.loadChannel(channelId);
    upsertReadCursor.mockClear();
    syncChannelUnread.mockClear();

    await store.markActiveChannelRead();

    expect(upsertReadCursor).toHaveBeenCalledWith(channelId, 12);
    expect(syncChannelUnread).toHaveBeenCalledWith(channelId);
  });
});
