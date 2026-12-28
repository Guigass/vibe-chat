import '@angular/compiler';
import { Injector } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';
import { ChannelStore } from './channel.store';
import { ChatHubService } from './chat-hub.service';
import { MessageStore } from './message.store';
import { ThreadStore } from './thread.store';
import { MOVED_BODY } from '../../shared/messaging/message-history';
import type { ChatMessage } from '../../shared/models/chat.models';

type Heard = (event: Record<string, unknown>) => void;

function msg(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: 'm1',
    conversationId: 'ch1',
    channelId: 'ch1',
    authorUserId: 'u1',
    authorName: 'Alice',
    body: 'hello',
    createdAt: new Date().toISOString(),
    status: 'persisted',
    mine: true,
    ...overrides,
  };
}

describe('MessageStore edit mode (B-173)', () => {
  const heard: Record<'message' | 'edited' | 'deleted', Heard> = {
    message: () => undefined,
    edited: () => undefined,
    deleted: () => undefined,
  };
  const listen = (event: keyof typeof heard) => (handler: Heard) => {
    heard[event] = handler;
    return () => undefined;
  };
  const forgetPendingAnnouncement = vi.fn();

  function setup(): MessageStore {
    const injector = Injector.create({
      providers: [
        MessageStore,
        {
          provide: ApiService,
          useValue: {
            editMessage: vi.fn(),
            getMessages: vi.fn(),
            sendMessage: vi.fn(),
          },
        },
        {
          provide: ChatHubService,
          useValue: {
            onMessage: listen('message'),
            onMessageEdited: listen('edited'),
            onMessageDeleted: listen('deleted'),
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
          provide: AuthService,
          useValue: {
            profile: () => ({ id: 'u1', name: 'Alice' }),
            isOfflineDemo: () => false,
          },
        },
        {
          provide: ChannelStore,
          useValue: {
            activeChannelId: () => 'ch1',
            activeChannel: () => ({ id: 'ch1', name: 'geral' }),
            isDemo: () => true,
            forgetPendingAnnouncement,
          },
        },
        {
          provide: ThreadStore,
          useValue: {
            gapFillActive: vi.fn(),
            applyLinkPreviewCleared: vi.fn(),
          },
        },
      ],
    });
    return injector.get(MessageStore);
  }

  it('startEdit sets editingMessage and clears reply', () => {
    const store = setup();
    store.setReplyTarget(msg({ id: 'reply', mine: false }));
    expect(store.replyTarget()?.id).toBe('reply');

    store.startEdit(msg({ id: 'edit-me' }));
    expect(store.editingMessage()?.id).toBe('edit-me');
    expect(store.replyTarget()).toBeNull();
  });

  it('setReplyTarget clears editingMessage', () => {
    const store = setup();
    store.startEdit(msg({ id: 'edit-me' }));
    store.setReplyTarget(msg({ id: 'reply', mine: false }));
    expect(store.editingMessage()).toBeNull();
    expect(store.replyTarget()?.id).toBe('reply');
  });

  it('rejects startEdit for non-own or non-persisted messages', () => {
    const store = setup();
    store.startEdit(msg({ mine: false }));
    expect(store.editingMessage()).toBeNull();

    store.startEdit(msg({ status: 'sending' }));
    expect(store.editingMessage()).toBeNull();

    store.startEdit(msg({ deletedAt: new Date().toISOString() }));
    expect(store.editingMessage()).toBeNull();
  });

  describe('message that leaves the channel (BUG-054)', () => {
    const moved = { id: 'M1', channelId: 'ch1', body: MOVED_BODY, editedAt: '2026-01-02T00:00:00.000Z' };
    const deleted = { id: 'M1', channelId: 'ch1', deletedAt: '2026-01-02T00:00:00.000Z' };

    it('closes the bar that repeats it', () => {
      for (const [event, payload] of [['edited', moved], ['deleted', deleted]] as const) {
        const store = setup();
        store.startEdit(msg());
        heard[event](payload);
        expect(store.editingMessage(), event).toBeNull();

        store.setReplyTarget(msg());
        heard[event](payload);
        expect(store.replyTarget(), event).toBeNull();
      }
    });

    it('leaves the bar alone on an ordinary edit and on another message', () => {
      const store = setup();
      store.startEdit(msg());
      heard.edited({ ...moved, body: 'corrigido' });
      heard.edited({ ...moved, id: 'other' });
      heard.deleted({ ...deleted, id: 'other' });
      expect(store.editingMessage()?.id).toBe('m1');
    });

    it('takes a deleted announcement out of the ones waiting for confirmation', () => {
      setup();
      heard.deleted(deleted);
      expect(forgetPendingAnnouncement).toHaveBeenCalledWith('M1');
    });

    it('does not open the notice for editing, from the menu or with the up arrow', () => {
      const store = setup();
      heard.message({ ...msg({ id: 'first', seq: 1 }) });
      heard.message({ ...msg({ id: 'M1', seq: 2 }) });
      expect(store.lastOwnPersistedMessage()?.id).toBe('M1');

      heard.edited(moved);

      expect(store.lastOwnPersistedMessage()?.id).toBe('first');
      store.startEdit(msg({ body: MOVED_BODY }));
      expect(store.editingMessage()).toBeNull();
    });
  });
});
