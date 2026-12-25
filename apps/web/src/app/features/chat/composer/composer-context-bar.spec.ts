import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ChannelStore } from '../../../core/services/channel.store';
import { MessageStore } from '../../../core/services/message.store';
import { userMentionToken } from '../../../shared/markdown/mention-tokens';
import { ComposerContextBar } from './composer-context-bar';

describe('ComposerContextBar', () => {
  it('names who the message being answered mentions', async () => {
    const alice = '44444444-4444-4444-4444-444444444444';
    await TestBed.configureTestingModule({
      imports: [ComposerContextBar],
      providers: [
        {
          provide: MessageStore,
          useValue: {
            replyTarget: () => ({ authorName: 'Assistente RH', body: `> ${userMentionToken(alice)} Quantos dias?\n\nSão 30.` }),
            editingMessage: () => null,
          },
        },
        { provide: ChannelStore, useValue: { mentionLabels: () => ({ [alice]: 'Alice' }) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ComposerContextBar);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.composer__reply-meta span')?.textContent).toBe('> @Alice Quantos dias? São 30.');
  });
});
