import { Component, computed, inject, output, signal } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { LocaleService } from '../../../core/i18n/locale.service';
import { EmojiPicker } from '../../../shared/ui/emoji-picker/emoji-picker';
import { ComposerMentions } from './composer-mentions';
import { ComposerSlashSession } from './composer-slash-session';

/* O emoji morava na regua de formatacao. Agora que a regua abre sob demanda,
 * ele precisa de casa propria: inserir um emoji e algo que se faz sempre, nao
 * algo que se faz ao formatar. */
@Component({
  selector: 'vc-composer-emoji-button',
  standalone: true,
  imports: [EmojiPicker],
  template: `
    <div class="composer__emoji">
      <button
        type="button"
        class="composer__icon-btn"
        data-testid="composer-emoji"
        [attr.aria-label]="ui.composerInsertEmoji"
        aria-haspopup="dialog"
        [attr.aria-expanded]="open()"
        (click)="toggle($event)"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M22 11v1a10 10 0 1 1-9-10" />
          <path d="M8 14s1.5 2 4 2 4-2 4-2" />
          <line x1="9" x2="9.01" y1="9" y2="9" />
          <line x1="15" x2="15.01" y1="9" y2="9" />
          <path d="M16 5h6" />
          <path d="M19 2v6" />
        </svg>
      </button>
      <vc-emoji-picker
        [open]="open()"
        [locale]="emojiLocale()"
        (select)="insert($event)"
        (closed)="open.set(false)"
      />
    </div>
  `,
  styleUrl: './composer-format-toolbar.scss',
})
export class ComposerEmojiButton {
  private readonly locales = inject(LocaleService);
  private readonly mentions = inject(ComposerMentions);
  private readonly slashSession = inject(ComposerSlashSession);
  readonly ui = ui;
  readonly open = signal(false);
  readonly emojiLocale = computed(() => (this.locales.locale() === 'en' ? 'en' : 'pt'));
  readonly emoji = output<string>();

  toggle(event: Event): void {
    event.stopPropagation();
    this.open.update((value) => !value);
    this.mentions.close();
    this.slashSession.close();
  }

  insert(value: string): void {
    this.open.set(false);
    this.emoji.emit(value);
  }
}
