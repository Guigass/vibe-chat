import { Component, inject, output } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { replyPreviewText } from '../../../core/services/message-sync';
import { ChannelStore } from '../../../core/services/channel.store';
import { MessageStore } from '../../../core/services/message.store';
import { formatMentionPreview } from '../../../shared/markdown/mention-tokens';

@Component({
  selector: 'vc-composer-context-bar',
  standalone: true,
  templateUrl: './composer-context-bar.html',
  styleUrl: './composer-context-bar.scss',
})
export class ComposerContextBar {
  readonly messages = inject(MessageStore);
  private readonly channels = inject(ChannelStore);
  readonly ui = ui;
  readonly cancelEdit = output<void>();

  citePreview(body: string): string {
    return formatMentionPreview(replyPreviewText(body), this.channels.mentionLabels());
  }

  requestCancelEdit(): void {
    this.cancelEdit.emit();
  }
}
