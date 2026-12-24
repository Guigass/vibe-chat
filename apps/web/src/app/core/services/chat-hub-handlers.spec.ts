import { HubConnection } from '@microsoft/signalr';
import { describe, expect, it } from 'vitest';
import { ChatMessage } from '../../shared/models/chat.models';
import { bindChatHubHandlers, ChatHubHandlerSets } from './chat-hub-handlers';

describe('chat hub handlers', () => {
  it('hands over a moved message with its files (BUG-035)', () => {
    const emit = new Map<string, (payload: unknown) => void>();
    const heard: ChatMessage[] = [];
    bindChatHubHandlers(
      { on: (name: string, listener: (payload: unknown) => void) => emit.set(name, listener) } as unknown as HubConnection,
      {
        profileId: () => 'u-bob',
        messageHandlers: new Set([(message: ChatMessage) => heard.push(message)]),
      } as unknown as ChatHubHandlerSets,
    );
    const file = {
      id: 'a-copy',
      fileName: 'contrato.pdf',
      contentType: 'application/pdf',
      sizeBytes: 1024,
      status: 'Ready',
      thumbnailStatus: 'Ready',
      width: 595,
      height: 842,
      pageCount: 2,
    };

    emit.get('MessageMoved')!({
      messageId: 'm-copy',
      channelId: 'c-destination',
      authorId: 'u-alice',
      authorName: 'Alice',
      body: 'segue o contrato',
      sequence: 7,
      movedFromMessageId: 'm-original',
      movedFromChannelId: 'c-origin',
      attachments: [file],
    });

    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({
      id: 'm-copy',
      channelId: 'c-destination',
      movedFromMessageId: 'm-original',
      attachments: [file],
    });
  });
});
