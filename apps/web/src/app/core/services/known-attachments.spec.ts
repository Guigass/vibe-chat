import '@angular/compiler';
import { Injector } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';
import { ChatMessage, MessageAttachment } from '../../shared/models/chat.models';
import { ChannelStore } from './channel.store';
import { ChatHubService } from './chat-hub.service';
import { mapMessageCreated } from './chat-hub-payload';
import { AttachmentScanCompletedEvent, AttachmentThumbnailReadyEvent } from './chat-hub.types';
import { MessageStore } from './message.store';
import { ThreadStore } from './thread.store';

const channelId = '11111111-1111-1111-1111-111111111111';
const threadId = '22222222-2222-2222-2222-222222222222';
const messageId = '33333333-3333-3333-3333-333333333333';
const attachmentId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const pdf = {
  id: attachmentId,
  fileName: 'contrato.pdf',
  contentType: 'application/pdf',
  sizeBytes: 1024,
  status: 'Ready',
};
const pending = { ...pdf, thumbnailStatus: 'Pending', width: null, height: null, pageCount: null };
const thumbnail = { thumbnailStatus: 'Ready', width: 595, height: 842, pageCount: 1 };
const verifying = { ...pdf, status: 'PendingUpload', scanStatus: 'PendingScan', scanReason: null };
const clean = { status: 'Ready', scanStatus: 'Clean', scanReason: null };
const blocked = { status: 'PendingUpload', scanStatus: 'Quarantined', scanReason: 'Eicar' };

function row(attachment: MessageAttachment, partial: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: messageId,
    conversationId: channelId,
    channelId,
    authorUserId: 'u-alice',
    authorName: 'Alice',
    body: 'segue o contrato',
    createdAt: '2026-12-24T12:00:00.000Z',
    seq: 1,
    status: 'persisted',
    mine: false,
    attachments: [attachment],
    ...partial,
  };
}

describe('attachment results over realtime (BUG-034, BUG-040)', () => {
  let messages: MessageStore;
  let threads: ThreadStore;
  let profileId: string;
  let emitMessage: (attachment: object, partial?: object) => void;
  let emitThumbnail: (result: typeof thumbnail) => void;
  let emitScan: (result: typeof clean | typeof blocked) => void;
  const api = {
    getMessages: vi.fn(),
    sendMessage: vi.fn(),
    getThread: vi.fn(),
    getThreadMessages: vi.fn(),
    upsertReadCursor: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    profileId = 'u-bob';
    api.getMessages.mockResolvedValue({ messages: [], hasMoreBefore: false, hasMoreAfter: false });
    api.getThreadMessages.mockResolvedValue([]);
    api.getThread.mockResolvedValue({ id: threadId, channelId, parentMessageId: 'm-parent' });

    const onMessage = new Set<(message: ChatMessage) => void>();
    const onThumbnail = new Set<(event: AttachmentThumbnailReadyEvent) => void>();
    const onScan = new Set<(event: AttachmentScanCompletedEvent) => void>();
    const silent = () => () => undefined;
    // Same order as ChatHubService: every store hears each event.
    emitMessage = (attachment, partial = {}) => {
      const payload = {
        messageId,
        channelId,
        conversationId: channelId,
        authorId: 'u-alice',
        authorName: 'Alice',
        body: 'segue o contrato',
        sequence: 1,
        attachments: [attachment as typeof pdf],
        ...partial,
      };
      for (const handler of onMessage) handler(mapMessageCreated(payload, profileId)!);
    };
    emitThumbnail = (result) => {
      for (const handler of onThumbnail) handler({ attachmentId, channelId, ...result });
    };
    emitScan = (result) => {
      for (const handler of onScan) handler({ attachmentId, channelId, ...result });
    };

    const injector = Injector.create({
      providers: [
        MessageStore,
        ThreadStore,
        { provide: ApiService, useValue: api },
        {
          provide: AuthService,
          useValue: {
            isOfflineDemo: () => false,
            profile: () => ({ id: profileId, name: 'Eu' }),
          },
        },
        {
          provide: ChatHubService,
          useValue: {
            joinChannel: async () => undefined,
            onMessage: (handler: (message: ChatMessage) => void) => onMessage.add(handler),
            onAttachmentThumbnailReady: (handler: (event: AttachmentThumbnailReadyEvent) => void) =>
              onThumbnail.add(handler),
            onMessageEdited: silent,
            onMessageDeleted: silent,
            onReactionChanged: silent,
            onAttachmentScanCompleted: (handler: (event: AttachmentScanCompletedEvent) => void) =>
              onScan.add(handler),
            onLinkPreviewReady: silent,
            onPollChanged: silent,
            onAnnouncementAcknowledged: silent,
            onReconnected: silent,
          },
        },
        {
          provide: ChannelStore,
          useValue: {
            isDemo: () => false,
            activeChannelId: () => channelId,
            activeChannel: () => ({ id: channelId, workspaceId: 'ws', name: 'geral', unreadCount: 0 }),
            bumpUnread: vi.fn(),
            bumpMention: vi.fn(),
            syncChannelUnread: vi.fn(),
          },
        },
      ],
    });
    messages = injector.get(MessageStore);
    threads = injector.get(ThreadStore);
  });

  const inChannel = () => messages.forActiveChannel()[0]?.attachments?.[0];
  const inThread = () => threads.sortedMessages()[0]?.attachments?.[0];

  describe.each([
    { name: 'thumbnail', waiting: pending, result: thumbnail, emit: () => emitThumbnail(thumbnail) },
    { name: 'clean scan', waiting: verifying, result: clean, emit: () => emitScan(clean) },
    { name: 'quarantine', waiting: verifying, result: blocked, emit: () => emitScan(blocked) },
  ])('$name', ({ waiting, result, emit }) => {
    describe.each([
      { place: 'channel', reply: {}, shown: inChannel },
      { place: 'thread', reply: { threadId, conversationId: threadId }, shown: inThread },
    ])('$place', ({ reply, shown }) => {
      beforeEach(() => threads.openById(threadId));

      it('waits for the result when the message arrives first', () => {
        emitMessage(waiting, reply);
        expect(shown()).toMatchObject(waiting);

        emit();
        expect(shown()).toMatchObject(result);
      });

      it('keeps the result that arrives before the message', () => {
        emit();
        emitMessage(waiting, reply);
        expect(shown()).toMatchObject(result);
      });

      it('shows the result that comes inside the message', () => {
        emitMessage({ ...pdf, ...result }, reply);
        expect(shown()).toMatchObject(result);
      });
    });

    it('does not go back with a history page read before the result', async () => {
      emitMessage(waiting);
      emit();
      api.getMessages.mockResolvedValue({
        messages: [row(waiting)],
        hasMoreBefore: false,
        hasMoreAfter: false,
      });

      await messages.loadChannel(channelId);

      expect(inChannel()).toMatchObject(result);
    });

    it('completes the parent message when the result arrives while the thread opens', async () => {
      api.getThreadMessages.mockImplementation(async () => {
        emit();
        return [];
      });
      api.getThread.mockResolvedValue({
        id: threadId,
        channelId,
        parentMessageId: messageId,
        parentMessage: row(waiting),
      });

      await threads.openById(threadId);

      expect(threads.active()?.parentMessage?.attachments?.[0]).toMatchObject(result);
    });
  });

  it('keeps the page count of the author when the echo of the message does not bring it', async () => {
    profileId = 'u-alice';
    api.sendMessage.mockImplementation(async ({ clientMessageId }: { clientMessageId: string }) =>
      row({ ...pdf, ...thumbnail }, { clientMessageId, mine: true }),
    );

    await messages.send('segue o contrato', [attachmentId]);
    emitMessage(pdf);

    expect(messages.forActiveChannel()).toHaveLength(1);
    expect(inChannel()).toMatchObject(thumbnail);
  });
});
