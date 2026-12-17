import { Component, computed, input, output } from '@angular/core';
import { Input as VcInput } from '../input/input';

/**
 * Escolher uma cor: a amostra e o hex, juntos.
 *
 * A tela da Marca pedia duas cores em dois campos de texto vazios, sem
 * amostra e sem seletor -- pedir um hex de seis digitos a alguem e pedir-lhe
 * que imagine a cor. Aqui a amostra MOSTRA a cor em uso e, tocada, abre o
 * seletor do
 * sistema; o campo ao lado continua a aceitar o hex escrito a mao, que e
 * como se cola uma cor vinda de outro lado.
 *
 * O fallback nao e uma copia da cor da marca escrita a mao: le-se o token do
 * documento, para a amostra de um campo vazio mostrar o que esta mesmo em
 * uso e nao uma copia que diverge na proxima vez que o tema mudar.
 */
@Component({
  selector: 'vc-color-input',
  standalone: true,
  imports: [VcInput],
  template: `
    <div class="vc-color">
      @if (label()) {
        <label class="vc-field__label" [attr.for]="hexId()">{{ label() }}</label>
      }
      <div class="vc-color__row">
        <input
          class="vc-color__swatch"
          type="color"
          [attr.aria-label]="swatchLabel() || label()"
          [attr.data-testid]="testId() ? testId() + '-swatch' : null"
          [attr.value]="amostra()"
          [disabled]="disabled()"
          (input)="aoTrocar($event)"
        />
        <vc-input
          class="vc-color__hex"
          [controlId]="hexId()"
          [maxlength]="7"
          [value]="value()"
          [placeholder]="amostra() ?? ''"
          [disabled]="disabled()"
          [testId]="testId()"
          (input)="aoTrocar($event)"
        />
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }

    .vc-color {
      display: flex;
      flex-direction: column;
      gap: var(--vc-space-1);
      min-inline-size: 0;
    }

    .vc-color__row {
      display: flex;
      gap: var(--vc-space-2);
      align-items: center;
    }

    /* O browser poe borda e padding proprios na amostra, e ambos saem para
       ela ficar da altura dos outros controlos. */
    .vc-color__swatch {
      flex: 0 0 auto;
      inline-size: var(--vc-control-height);
      block-size: var(--vc-control-height);
      padding: 0;
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-md);
      background: none;
      cursor: pointer;
    }

    .vc-color__swatch:disabled {
      cursor: not-allowed;
      opacity: 0.55;
    }

    .vc-color__swatch:focus-visible {
      outline: 2px solid var(--vc-brand);
      outline-offset: 2px;
    }

    .vc-color__swatch::-webkit-color-swatch-wrapper {
      padding: 2px;
    }

    .vc-color__swatch::-webkit-color-swatch,
    .vc-color__swatch::-moz-color-swatch {
      border: 0;
      border-radius: var(--vc-radius-sm);
    }

    /* O min-inline-size: 0 que aqui estava e o truque normal para deixar um
       filho de flex encolher -- so que este campo mostra um hex, e encolher
       abaixo de um hex e nao mostrar nada de util. Medido na pagina de Marca:
       69px de largura para um valor que precisa de 96, e o que se lia eram os
       quatro primeiros caracteres e meio. Seis rem sao esses 96px, que sete
       digitos pedem com o padding e a borda do campo; daqui para cima ele
       cresce com o espaco que tiver, daqui para baixo nao passa. */
    .vc-color__hex {
      flex: 1 1 auto;
      min-inline-size: 6rem;
    }
  `,
})
export class ColorInput {
  readonly label = input('');
  readonly swatchLabel = input('');
  readonly value = input('');
  /** Token a mostrar na amostra quando o campo esta vazio, ex. `--vc-brand`. */
  readonly fallbackToken = input('--vc-brand');
  readonly disabled = input(false);
  readonly controlId = input('');
  readonly testId = input('');

  readonly changed = output<string>();

  readonly hexId = computed(() => this.controlId() || `vc-cor-${this.label().replace(/\W+/g, '-')}`);

  /* null deixa o browser usar o seu proprio padrao, em vez de um hex escrito
     aqui a mao: so se chega aqui quando nem o campo nem o token dao uma cor. */
  readonly amostra = computed(() => hex(this.value()) ?? tokenHex(this.fallbackToken()));

  aoTrocar(event: Event): void {
    this.changed.emit((event.target as HTMLInputElement).value);
  }
}

/** `#rrggbb` ou nada: e o unico formato que o seletor de cor aceita. */
function hex(valor: string): string | null {
  const v = valor.trim();
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v : null;
}

function tokenHex(nome: string): string | null {
  if (typeof document === 'undefined') return null;
  return hex(getComputedStyle(document.documentElement).getPropertyValue(nome));
}
