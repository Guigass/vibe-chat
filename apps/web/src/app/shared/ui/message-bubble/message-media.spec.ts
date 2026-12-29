import { describe, expect, it } from 'vitest';
import {
  formatForwardOrigin,
  formatLinkPreviewLabel,
  formatReactionAriaLabel,
  visibleLinkPreviewOf,
} from './message-media';
import { ui } from '../../../core/i18n/strings';
import { MOVED_BODY } from '../../messaging/message-history';
import type { ChatMessage } from '../../models/chat.models';

describe('message bubble text helpers', () => {
  it('formats a direct forward origin and a channel slug', () => {
    const origin = { messageId: 'm', channelId: 'c', authorName: 'Bob', createdAt: '' };
    expect(formatForwardOrigin({ ...origin, channelName: 'dm:bob', isDirect: true })).toBe('DM');
    expect(formatForwardOrigin({ ...origin, channelName: 'geral' })).toBe('#geral');
  });

  it('keeps the reaction accessible name even when a tooltip is present', () => {
    expect(formatReactionAriaLabel('👍', '')).toBe(ui.bubbleReaction.replace('%emoji%', '👍'));
    expect(formatReactionAriaLabel('👍', 'Bob')).toContain('👍');
    expect(formatReactionAriaLabel('👍', 'Bob')).toContain('Bob');
  });

  it('labels a link preview from title and site', () => {
    expect(
      formatLinkPreviewLabel({
        id: 'lp',
        url: 'https://example.com',
        title: 'Example',
        siteName: 'example.com',
        hasImage: false,
        status: 'Ready',
      }),
    ).toBe('Example — example.com');
  });

  it('shows no link preview on a moved or deleted message, even when the card arrives late (BUG-054)', () => {
    const message: ChatMessage = {
      id: 'm1',
      conversationId: 'c1',
      channelId: 'c1',
      authorUserId: 'u1',
      authorName: 'Alice',
      body: 'https://example.com',
      createdAt: '2026-01-01T00:00:00.000Z',
      status: 'persisted',
      mine: false,
      linkPreview: { id: 'lp', url: 'https://example.com', title: 'Example', hasImage: false, status: 'Ready' },
    };
    expect(visibleLinkPreviewOf(message)?.id).toBe('lp');
    expect(visibleLinkPreviewOf({ ...message, body: MOVED_BODY })).toBeNull();
    expect(visibleLinkPreviewOf({ ...message, deletedAt: '2026-01-02T00:00:00.000Z' })).toBeNull();
  });
});
