import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { TopicApiService, TopicItem } from '../../../core/api/topic-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ChannelStore } from '../../../core/services/channel.store';
import { ChatHubService } from '../../../core/services/chat-hub.service';
import { MessageStore } from '../../../core/services/message.store';
import { TopicStore } from '../../../core/services/topic.store';
import { userMentionToken } from '../../../shared/markdown/mention-tokens';
import { TopicBoard } from './topic-board';

const topic = (id: string, title: string): TopicItem => ({
  id,
  channelId: 'ch-1',
  title,
  slug: id,
  state: 'Open',
  tags: [],
  participantNames: [],
  following: false,
  unreadCount: 0,
  lastActivityAt: '2026-12-25T00:00:00Z',
  canPost: true,
});

const alice = '44444444-4444-4444-4444-444444444444';
const channel = signal<{ id: string; layout: string }>({ id: 'ch-1', layout: 'Topics' });

type Line = { id: string; authorName: string; body: string; authorIsBot?: boolean };

async function board(messages: Line[] = []) {
  let arrive: (message: object) => void = () => undefined;
  const openDirectMessage = vi.fn().mockResolvedValue({ id: 'dm-1' });
  const loadChannel = vi.fn().mockResolvedValue(undefined);
  await TestBed.configureTestingModule({
    imports: [TopicBoard],
    providers: [
      {
        provide: TopicApiService,
        useValue: {
          list: vi.fn().mockResolvedValue({ items: [topic('t-1', 'Férias')], canManage: false }),
          messages: vi.fn().mockResolvedValue(messages),
        },
      },
      {
        provide: ChannelStore,
        useValue: {
          activeChannel: channel,
          activeChannelId: () => channel().id,
          mentionLabels: () => ({ [alice]: 'Alice' }),
          openDirectMessage,
        },
      },
      { provide: MessageStore, useValue: { loadChannel } },
      { provide: AuthService, useValue: { profile: () => ({ id: 'u-bob' }) } },
      {
        provide: ChatHubService,
        useValue: {
          onMessage: (handler: typeof arrive) => {
            arrive = handler;
            return () => undefined;
          },
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(TopicBoard);
  await fixture.whenStable();
  return { fixture, openDirectMessage, loadChannel, arrive: (message: object) => arrive(message) };
}

describe('TopicBoard', () => {
  it('shows a message the way every other conversation does, and a mention opens that person', async () => {
    const { fixture, openDirectMessage, loadChannel } = await board([
      { id: 'm-1', authorName: 'Assistente RH', body: `> ${userMentionToken(alice)} Quantos dias?\n\nSão **30 dias**.` },
    ]);
    await fixture.componentInstance.open(topic('t-1', 'Férias'));
    await fixture.whenStable();
    fixture.detectChanges();

    const body = fixture.nativeElement.querySelector('.topic-board__corpo') as HTMLElement;
    expect(body.textContent).not.toMatch(/<@|\*\*|>/);
    expect(body.querySelector('strong')?.textContent?.trim()).toBe('30 dias');
    const mention = body.querySelector('blockquote button.vc-md__mention') as HTMLButtonElement;
    expect(mention.textContent?.trim()).toBe('@Alice');
    mention.click();
    await fixture.whenStable();
    expect(openDirectMessage).toHaveBeenCalledWith(alice);
    expect(loadChannel).toHaveBeenCalledWith('dm-1');
  });

  it('says which lines a bot wrote, already there or arriving now', async () => {
    const { fixture, arrive } = await board([
      { id: 'm-1', authorName: 'Bob', body: 'Quantos dias?', authorIsBot: false },
      { id: 'm-2', authorName: 'Marina', body: 'São 30.', authorIsBot: true },
    ]);
    await fixture.componentInstance.open(topic('t-1', 'Férias'));
    arrive({ id: 'm-3', conversationId: 't-1', channelId: 'ch-1', authorName: 'Marina', body: 'Mais alguma coisa?', authorIsBot: true });
    await fixture.whenStable();
    fixture.detectChanges();

    const authors = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.topic-board__autor')];
    expect(authors.map((author) => author.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Bob', 'Marina Bot', 'Marina Bot']);
  });

  it('tells the rest of the page which topic is on screen, and that none is after leaving it', async () => {
    const { fixture } = await board();
    const store = TestBed.inject(TopicStore);
    expect(store.open()).toBeNull();

    await fixture.componentInstance.open(topic('t-1', 'Férias'));
    await fixture.whenStable();
    expect(store.open()).toMatchObject({ id: 't-1', title: 'Férias' });

    fixture.componentInstance.back();
    await fixture.whenStable();
    expect(store.open()).toBeNull();

    await fixture.componentInstance.open(topic('t-1', 'Férias'));
    await fixture.whenStable();
    fixture.destroy();
    expect(store.open()).toBeNull();
  });
});
