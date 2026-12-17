import { Component, computed, input, output } from '@angular/core';
import { ui } from '../../../core/i18n/strings';

/**
 * Uma caixa de marcar que e deste produto.
 *
 * O `<input type="checkbox">` cru desenha a caixa do sistema operacional:
 * 13x13 reais, com a forma e o visto do SO. O `accent-color` pinta-a da cor
 * da marca e e so isso -- a forma, o raio, a borda e a area de toque
 * continuam a ser as do Windows ou do macOS, ao lado de campos e botoes que
 * sao do VibeChat. Vinte e cinco arquivos faziam assim; so a tela de
 * Configuracoes tinha vinte e um, dez deles a vista de uma vez.
 *
 * Aqui o input continua no DOM, com o seu `name` e o seu `form`, porque e
 * dele que o FormData do submit le o valor; o que ele nao faz e desenhar-se.
 * A caixa a vista e um `<span>`, e o rotulo inteiro e a area de clique.
 */
let proximoId = 0;

@Component({
  selector: 'vc-checkbox',
  standalone: true,
  template: `
    <label class="vc-check" [class.vc-check--disabled]="disabled()" [attr.for]="id()">
      <input
        class="vc-check__input"
        type="checkbox"
        [attr.id]="id()"
        [attr.name]="name() || null"
        [attr.form]="formId() || null"
        [attr.value]="value() || null"
        [attr.data-testid]="testId() || null"
        [attr.aria-label]="ariaLabel() || null"
        [attr.aria-describedby]="hint() ? id() + '-ajuda' : null"
        [checked]="checked()"
        [disabled]="disabled()"
        (change)="aoTrocar($event)"
      />
      <!-- aria-hidden porque quem anuncia o estado e o input, nao o desenho -->
      <span class="vc-check__box" aria-hidden="true">
        <svg class="vc-check__tick" viewBox="0 0 16 16" focusable="false">
          <path d="M3.5 8.5l3 3 6-6" />
        </svg>
      </span>
      <span class="vc-check__text">
        <!-- O rotulo costuma ser texto; alguns trazem um <code> com o nome do
             evento, e esses projetam-se. -->
        <span class="vc-check__label">@if (label()) { {{ label() }} } @else { <ng-content /> }</span>
        @if (hint()) {
          <span class="vc-check__hint" [attr.id]="id() + '-ajuda'">{{ hint() }}</span>
        }
      </span>
    </label>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }

    .vc-check {
      display: flex;
      align-items: flex-start;
      gap: var(--vc-space-2);
      min-block-size: var(--vc-density-row);
      padding-block: var(--vc-space-1);
      cursor: pointer;
      /* ancora o input, que fica por cima desta area inteira */
      position: relative;
    }

    .vc-check--disabled {
      cursor: not-allowed;
      opacity: 0.55;
    }

    /* O input fica, porque o FormData le dele; e nao se ve, porque quem se ve
       e a caixa ao lado. display:none tirava-o do formulario. */
    /* O input esteve escondido num quadrado de 1px com clip-path, o truque
       classico de "visually hidden". Ele continuava a receber o clique pelo
       label, mas nada mais: o ponteiro nunca lhe acertava, e nem o teclado de
       quem aponta mal nem uma ferramenta que clique no controle real o
       alcancavam -- o que esta por cima do centro desse 1px e o proprio
       label. Em vez de o encolher, poe-se por cima: ocupa o rotulo todo, que
       ja era a area de clique, e some-se com opacity em vez de clip. O
       desenho continua a ser o do span ao lado, que os seletores `+` abaixo
       pintam a partir do :checked e do :focus-visible deste input. */
    .vc-check__input {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      margin: 0;
      padding: 0;
      border: 0;
      opacity: 0;
      cursor: inherit;
    }

    .vc-check__box {
      flex: 0 0 auto;
      display: grid;
      place-items: center;
      inline-size: 1.125rem;
      block-size: 1.125rem;
      margin-block-start: 1px;
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-sm);
      background: var(--vc-surface-elevated);
      transition:
        background var(--vc-dur-fast) var(--vc-ease-out),
        border-color var(--vc-dur-fast) var(--vc-ease-out);
    }

    .vc-check__tick {
      inline-size: 0.875rem;
      block-size: 0.875rem;
      fill: none;
      stroke: var(--vc-on-brand);
      stroke-width: 2.25;
      stroke-linecap: round;
      stroke-linejoin: round;
      /* o visto desenha-se de uma vez quando a caixa enche */
      opacity: 0;
      transform: scale(0.7);
      transition:
        opacity var(--vc-dur-fast) var(--vc-ease-out),
        transform var(--vc-dur-fast) var(--vc-ease-out);
    }

    .vc-check:hover .vc-check__box {
      border-color: var(--vc-brand);
    }

    .vc-check__input:checked + .vc-check__box {
      border-color: var(--vc-brand);
      background: var(--vc-brand);
    }

    .vc-check__input:checked + .vc-check__box .vc-check__tick {
      opacity: 1;
      transform: scale(1);
    }

    /* O anel e da caixa, nao do input escondido: um anel a volta de um
       elemento de 1px nao se ve. */
    .vc-check__input:focus-visible + .vc-check__box {
      outline: 2px solid var(--vc-brand);
      outline-offset: 2px;
    }

    .vc-check__text {
      display: flex;
      flex-direction: column;
      gap: var(--vc-space-1);
      min-inline-size: 0;
    }

    .vc-check__label {
      color: var(--vc-text);
      line-height: 1.35;
    }

    .vc-check__label code {
      padding: 1px var(--vc-space-1);
      border-radius: var(--vc-radius-sm);
      background: var(--vc-surface-elevated);
      font-family: var(--vc-font-mono);
      font-size: 0.86em;
    }

    .vc-check__hint {
      color: var(--vc-ink-muted);
      font-size: var(--vc-text-sm);
      line-height: 1.35;
    }

    @media (prefers-reduced-motion: reduce) {
      .vc-check__box,
      .vc-check__tick {
        transition: none;
      }
    }
  `,
})
export class Checkbox {
  readonly ui = ui;

  readonly label = input('');
  /* Para a celula de tabela, onde o nome da coluna ja diz o que a caixa faz e
     repeti-lo em cada linha so engrossa a tabela. */
  readonly ariaLabel = input('');
  readonly hint = input('');
  readonly checked = input(false);
  readonly disabled = input(false);
  readonly name = input('');
  readonly formId = input('');
  readonly value = input('');
  readonly controlId = input('');
  readonly testId = input('');

  /* Sai o Event, e nao o booleano: os chamadores leem
     `$event.target.checked` ou nem leem nada -- o form le pelo name. */
  readonly changed = output<Event>();

  private readonly proprio = `vc-check-${proximoId++}`;

  readonly id = computed(() => this.controlId() || this.proprio);

  aoTrocar(event: Event): void {
    this.changed.emit(event);
  }
}
