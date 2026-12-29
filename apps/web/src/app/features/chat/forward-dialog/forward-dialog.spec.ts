import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ChannelStore } from '../../../core/services/channel.store';
import type { Channel } from '../../../shared/models/chat.models';
import { ForwardDialog } from './forward-dialog';

const channel = (id: string) => ({ id, name: id }) as Channel;

describe('ForwardDialog', () => {
  it('keeps the key while the same request is tried again, and only then (BUG-054)', () => {
    TestBed.configureTestingModule({
      imports: [ForwardDialog],
      providers: [{ provide: ChannelStore, useValue: { channels: () => [] } }],
    });
    const dialog = TestBed.createComponent(ForwardDialog).componentInstance;
    const keys: string[] = [];
    dialog.confirm.subscribe((sent) => keys.push(sent.idempotencyKey));
    const send = () => {
      dialog.submit();
      return keys[keys.length - 1];
    };

    dialog.toggle(channel('geral'));
    dialog.toggle(channel('vendas'));
    const first = send();
    expect(first).toMatch(/^fwd-[0-9a-f-]{36}$/);
    expect(send()).toBe(first);

    dialog.toggle(channel('geral'));
    dialog.toggle(channel('geral'));
    expect(send(), 'same channels, picked in another order').toBe(first);

    dialog.comment.set('veja');
    const withComment = send();
    expect(withComment).not.toBe(first);

    dialog.reset();
    dialog.toggle(channel('geral'));
    dialog.toggle(channel('vendas'));
    expect(send(), 'the dialog opened again').not.toBe(first);
    expect(keys).toHaveLength(5);
  });
});
