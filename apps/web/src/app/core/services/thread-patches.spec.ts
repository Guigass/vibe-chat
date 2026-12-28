import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { MOVED_BODY } from '../../shared/messaging/message-history';
import { ChatMessage, ChatThread } from '../../shared/models/chat.models';
import { applyThreadDelete, applyThreadEdit, closeBarsOfGone, ThreadPatchState } from './thread-patches';

const editedAt = '2026-01-02T00:00:00.000Z';
const gone = { attachments: [], linkPreview: null, pluginCard: null };

function full(id: string): ChatMessage {
  return {
    id,
    conversationId: 't1',
    channelId: 'c1',
    threadId: 't1',
    authorUserId: 'u1',
    authorName: 'Alice',
    body: 'contrato',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'persisted',
    mine: false,
    attachments: [{ id: `a-${id}`, fileName: 'contrato.pdf', contentType: 'application/pdf', sizeBytes: 9 }],
    linkPreview: { id: 'lp1', url: 'https://example.com', title: 'Example', hasImage: true, status: 'Ready' },
    pluginCard: { pluginId: 'p1', pluginName: 'Plugin', expiresAt: editedAt, actions: ['ok'] },
  };
}

function open(): ThreadPatchState {
  const thread: ChatThread = {
    id: 't1',
    channelId: 'c1',
    parentMessageId: 'parent',
    parentMessage: full('parent'),
  } as ChatThread;
  return {
    messages: signal([full('reply')]),
    active: signal<ChatThread | null>(thread),
    editing: signal<ChatMessage | null>(null),
    replyTarget: signal<ChatMessage | null>(null),
    profileId: () => 'u1',
  };
}

describe('thread-patches', () => {
  it('takes the file, the preview and the card away when a reply or the parent is moved (BUG-054)', () => {
    const state = open();
    applyThreadEdit(state, { id: 'REPLY', channelId: 'c1', body: MOVED_BODY, editedAt, seq: 7 });
    expect(state.messages()[0]).toMatchObject({ body: MOVED_BODY, seq: 7, ...gone });
    expect(state.active()?.parentMessage?.attachments).toHaveLength(1);

    applyThreadEdit(state, { id: 'parent', channelId: 'c1', body: MOVED_BODY, editedAt });
    expect(state.active()?.parentMessage).toMatchObject({ body: MOVED_BODY, ...gone });
  });

  it('takes them away when a reply or the parent is deleted (BUG-054)', () => {
    const state = open();
    applyThreadDelete(state, 'reply');
    applyThreadDelete(state, 'parent');
    expect(state.messages()[0]).toMatchObject({ body: '', ...gone });
    expect(state.messages()[0].deletedAt).toBeTruthy();
    expect(state.active()?.parentMessage).toMatchObject({ body: '', ...gone });
    expect(state.active()?.parentMessage?.deletedAt).toBeTruthy();
  });

  it('closes the bars and changes the quotes that repeat a message moved or deleted (BUG-054)', () => {
    const quoting = { messageId: 'reply', authorName: 'Alice', preview: 'contrato', deleted: false };
    const leave = {
      move: (state: ThreadPatchState) =>
        applyThreadEdit(state, { id: 'REPLY', channelId: 'c1', body: MOVED_BODY, editedAt }),
      remove: (state: ThreadPatchState) => applyThreadDelete(state, 'REPLY'),
    };
    for (const [how, preview] of [['move', MOVED_BODY], ['remove', '']] as const) {
      const state = open();
      state.messages.update((list) => [...list, { ...full('answer'), replyTo: quoting }]);
      state.editing.set(full('reply'));
      state.replyTarget.set(full('reply'));

      leave[how](state);

      expect(state.editing(), how).toBeNull();
      expect(state.replyTarget(), how).toBeNull();
      expect(state.messages()[1].replyTo?.preview, how).toBe(preview);
    }
  });

  it('closes them too when the message is read again and is no longer there (BUG-054)', () => {
    for (const left of [{ body: MOVED_BODY }, { deletedAt: editedAt }]) {
      const state = open();
      state.editing.set(full('reply'));
      state.replyTarget.set(full('answer'));
      closeBarsOfGone(state, [full('reply'), { ...full('answer'), ...left }]);
      expect(state.editing()?.id).toBe('reply');
      expect(state.replyTarget()).toBeNull();
    }
  });

  it('leaves the bar of a reply to the notice itself open', () => {
    const state = open();
    const notice = { ...full('reply'), body: MOVED_BODY };
    state.replyTarget.set(notice);
    closeBarsOfGone(state, [notice]);
    expect(state.replyTarget()?.id).toBe('reply');
  });

  it('keeps the bars of the other messages, and all of them on an ordinary edit', () => {
    const state = open();
    state.editing.set(full('reply'));
    state.replyTarget.set(full('answer'));
    applyThreadEdit(state, { id: 'reply', channelId: 'c1', body: 'contrato novo', editedAt });
    applyThreadEdit(state, { id: 'parent', channelId: 'c1', body: MOVED_BODY, editedAt });
    applyThreadDelete(state, 'parent');
    expect(state.editing()?.id).toBe('reply');
    expect(state.replyTarget()?.id).toBe('answer');
  });

  it('keeps them on an ordinary edit', () => {
    const state = open();
    applyThreadEdit(state, { id: 'reply', channelId: 'c1', body: 'contrato novo', editedAt });
    applyThreadEdit(state, { id: 'parent', channelId: 'c1', body: 'contrato novo', editedAt });
    for (const message of [state.messages()[0], state.active()?.parentMessage]) {
      expect(message?.body).toBe('contrato novo');
      expect(message?.editedAt).toBe(editedAt);
      expect(message?.attachments).toHaveLength(1);
      expect(message?.linkPreview?.id).toBe('lp1');
      expect(message?.pluginCard?.pluginId).toBe('p1');
    }
  });
});
