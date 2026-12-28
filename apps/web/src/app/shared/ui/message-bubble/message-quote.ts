import { Component, input, output } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { formatMentionPreview } from '../../markdown/mention-tokens';
import { MOVED_BODY } from '../../messaging/message-history';
import { ChatMessage } from '../../models/chat.models';

@Component({
  selector: 'vc-message-quote',
  standalone: true,
  templateUrl: './message-quote.html',
  styleUrl: './message-quote.scss',
})
export class MessageQuote {
  readonly message = input.required<ChatMessage>();
  readonly mentionLabels = input<Record<string, string>>({});
  readonly quoteClick = output<string>();
  readonly ui = ui;

  previewText(preview: string): string {
    return preview === MOVED_BODY ? ui.historyMoved : formatMentionPreview(preview, this.mentionLabels());
  }
}
