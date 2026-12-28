import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../../core/api/api.service';
import { ChatHubService } from '../../../core/services/chat-hub.service';
import { DraftStoreService } from '../../../core/services/draft-store.service';
import { FollowedThreadsStore } from '../../../core/services/followed-threads.store';
import { MessageStore } from '../../../core/services/message.store';
import { ScheduleStore } from '../../../core/services/schedule.store';
import { ThreadStore } from '../../../core/services/thread.store';
import { UserStatusStore } from '../../../core/services/user-status.store';
import type { ChatMessage, ChatThread } from '../../../shared/models/chat.models';
import { ThreadPanel } from './thread-panel';

describe('ThreadPanel', () => {
  it('gives the draft back once when the reply being edited leaves the channel (BUG-054)', async () => {
    const active = signal<ChatThread | null>({ id: 't1', channelId: 'c1', replyCount: 1 } as ChatThread);
    const editingMessage = signal<ChatMessage | null>(null);
    const close = () => editingMessage.set(null);
    TestBed.configureTestingModule({
      imports: [ThreadPanel],
      providers: [
        {
          provide: ThreadStore,
          useValue: {
            active,
            editingMessage,
            loading: () => false,
            sending: () => false,
            sortedMessages: () => [],
            clearEdit: close,
            clearReplyTarget: () => undefined,
          },
        },
        {
          provide: DraftStoreService,
          useValue: { get: vi.fn().mockResolvedValue({ body: 'rascunho' }), scheduleSave: vi.fn(), saveNow: vi.fn() },
        },
        ...[ApiService, ChatHubService, FollowedThreadsStore, MessageStore, ScheduleStore, UserStatusStore].map(
          (provide) => ({ provide, useValue: {} }),
        ),
      ],
    });
    TestBed.overrideComponent(ThreadPanel, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(ThreadPanel);
    const panel = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    expect(panel.draft()).toBe('rascunho');

    editingMessage.set({ id: 'reply', body: 'contrato' } as ChatMessage);
    fixture.detectChanges();
    expect(panel.draft()).toBe('contrato');

    close();
    fixture.detectChanges();
    expect(panel.draft()).toBe('rascunho');

    panel.draft.set('rascunho que segue');
    panel.cancelEdit();
    expect(panel.draft()).toBe('rascunho que segue');
  });
});
