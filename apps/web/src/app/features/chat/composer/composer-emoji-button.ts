import { Component, computed, inject, output, signal } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { LocaleService } from '../../../core/i18n/locale.service';
import { EmojiPicker } from '../../../shared/ui/emoji-picker/emoji-picker';
import { IconButton } from '../../../shared/ui';
import { ComposerMentions } from './composer-mentions';
import { ComposerSlashSession } from './composer-slash-session';
import { ComposerDrawers } from './composer-drawers';

/* O emoji morava na regua de formatacao. Agora que a regua abre sob demanda,
 * ele precisa de casa propria: inserir um emoji e algo que se faz sempre, nao
 * algo que se faz ao formatar. */
@Component({
  selector: 'vc-composer-emoji-button',
  standalone: true,
  imports: [EmojiPicker, IconButton],
  template: `
    <div class="composer__emoji">
      <!-- Era o unico botao desta barra escrito como <button> cru: a classe
           .composer__icon-btn que ele pedia e definida no componente ao lado,
           e o Angular nao a traz para ca. Media 27px entre botoes de 36. -->
      <vc-icon-button
        data-testid="composer-emoji"
        [label]="ui.composerInsertEmoji"
        [pressed]="open()"
        aria-haspopup="dialog"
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
      </vc-icon-button>
      <vc-emoji-picker
        [open]="open()"
        [locale]="emojiLocale()"
        (select)="insert($event)"
        (closed)="close()"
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
  private readonly drawers = inject(ComposerDrawers);
  /* Quem manda e o coordenador: se outra gaveta tomou a vez, o seletor fecha
     sozinho, sem que o botao de la precise conhecer este aqui. */
  readonly open = computed(() => this.drawers.estaAbertaSinal('emoji')());
  readonly emojiLocale = computed(() => (this.locales.locale() === 'en' ? 'en' : 'pt'));
  readonly emoji = output<string>();

  toggle(event: Event): void {
    event.stopPropagation();
    // Pelo coordenador: abrir o emoji tem de fechar o menu de mais acoes, que
    // mora no mesmo canto e ficava empilhado por cima dele.
    this.drawers.alternar('emoji');
    this.mentions.close();
    this.slashSession.close();
  }

  /** O seletor pediu para fechar (Esc, clique fora). */
  close(): void {
    this.drawers.fechar('emoji');
  }

  insert(value: string): void {
    this.drawers.fechar('emoji');
    this.emoji.emit(value);
  }
}
