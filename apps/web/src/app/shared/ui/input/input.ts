import { Component, computed, input, model, output } from '@angular/core';
import { ui } from '../../../core/i18n/strings';

/**
 * Um campo com tudo o que um campo precisa: rotulo, ajuda, erro e a marca de
 * obrigatorio — e, sobretudo, a ligacao entre eles.
 *
 * Antes daqui o componente so tinha rotulo, e por isso 53 arquivos escreviam o
 * proprio `<label>` para poder mostrar uma ajuda ou um erro ao lado. O preco
 * disso nao aparece na tela: no app inteiro havia **um** `aria-describedby` e
 * **nenhum** `aria-invalid`. A ajuda estava escrita na tela e nao chegava a
 * quem usa leitor de tela; um campo invalido nao se anunciava invalido.
 *
 * Essas ligacoes sao o tipo de coisa que ninguem faz a mao em 53 lugares, e
 * que um componente faz de graca uma vez.
 */
let proximoId = 0;

@Component({
  selector: 'vc-input',
  standalone: true,
  template: `
    <div class="vc-field">
      @if (label()) {
        <label class="vc-field__label" [attr.for]="id()">
          {{ label() }}
          @if (required()) {
            <span class="vc-field__required" aria-hidden="true">*</span>
            <span class="vc-sr-only">{{ ui.fieldRequired }}</span>
          }
        </label>
      }
      <input
        class="vc-field__control"
        [attr.id]="id()"
        [attr.type]="type()"
        [attr.placeholder]="placeholder()"
        [attr.aria-label]="rotuloInvisivel()"
        [attr.aria-describedby]="descrito()"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-errormessage]="error() ? id() + '-erro' : null"
        [attr.required]="required() ? '' : null"
        [attr.name]="name() || null"
        [attr.autocomplete]="autocomplete() || null"
        [attr.maxlength]="maxlength() || null"
        [attr.min]="min() || null"
        [attr.data-testid]="testId() || null"
        [disabled]="disabled()"
        [value]="value()"
        (input)="value.set($any($event.target).value)"
        (focus)="focused.emit()"
        (blur)="blurred.emit()"
      />
      @if (hint() && !error()) {
        <p class="vc-field__hint" [attr.id]="id() + '-ajuda'">{{ hint() }}</p>
      }
      @if (error()) {
        <p class="vc-field__error" [attr.id]="id() + '-erro'" role="alert">{{ error() }}</p>
      }
    </div>
  `,
  styles: `
    .vc-field {
      display: grid;
      gap: var(--vc-space-1);
      width: 100%;
    }
    .vc-field__label {
      font-size: var(--vc-text-sm);
      color: var(--vc-ink-muted);
      font-weight: 500;
    }
    /* A unica marca de obrigatorio do app: antes daqui nao havia nenhuma, e um
       campo que o usuario precisa preencher era igual a um que ele pode
       pular. A estrela e decorativa; quem le com leitor ouve a palavra. */
    .vc-field__required {
      margin-inline-start: 0.125rem;
      color: var(--vc-danger);
    }
    .vc-field__control {
      width: 100%;
      /* height, nao min-height: com min-height a conta de cada lugar vencia o
         token — entrelinha 24 + padding 16 + bordas 2 davam 42, e baixar so a
         entrelinha dava 38. A caixa fecha na altura pedida, e o que estiver
         dentro se acomoda nela. */
      height: var(--vc-control-height);
      line-height: 1.25;
      padding: var(--vc-space-2) var(--vc-space-3);
      border-radius: var(--vc-radius-md);
      border: 1px solid var(--vc-border);
      background: var(--vc-surface-elevated);
      color: var(--vc-ink);
    }
    .vc-field__control::placeholder {
      color: var(--vc-ink-subtle);
    }
    /* Um campo invalido tambem se mostra invalido, nao so se anuncia. */
    .vc-field__control[aria-invalid='true'] {
      border-color: var(--vc-danger);
    }
    .vc-field__hint {
      margin: 0;
      font-size: var(--vc-text-sm);
      color: var(--vc-ink-muted);
    }
    .vc-field__error {
      margin: 0;
      font-size: var(--vc-text-sm);
      color: var(--vc-danger);
    }
  `,
})
export class Input {
  readonly ui = ui;

  readonly value = model('');
  readonly label = input('');
  readonly placeholder = input('');
  readonly type = input('text');
  readonly disabled = input(false);
  readonly controlId = input('');
  readonly ariaLabel = input('');
  /** Texto de apoio sob o campo. Some quando ha erro: dois textos embaixo do
   *  mesmo campo competem, e o erro e o que importa naquele momento. */
  readonly hint = input('');
  /** A mensagem de erro. Estando presente, o campo se anuncia invalido. */
  readonly error = input('');
  readonly required = input(false);
  /* O que os campos deste app de fato usam, contados um a um: name em 48,
     data-testid em 23, autocomplete em 17, maxlength em 8 e min em 4. Sem
     eles aqui, migrar um formulario significa perder um teste ou o
     preenchimento automatico do navegador, e ninguem migra. */
  readonly name = input('');
  readonly autocomplete = input('');
  readonly maxlength = input<number | null>(null);
  readonly min = input('');
  readonly testId = input('');
  readonly focused = output<void>();
  readonly blurred = output<void>();

  private readonly proprio = `vc-campo-${proximoId++}`;

  /** O id e necessario para ligar rotulo, ajuda e erro ao campo, entao ha
   *  sempre um, venha de fora ou daqui. */
  readonly id = computed(() => this.controlId() || this.proprio);

  /** Sem rotulo visivel o campo precisa de um nome por atributo; com rotulo,
   *  um aria-label so atrapalharia, porque venceria o texto que esta na tela. */
  readonly rotuloInvisivel = computed(
    () => this.ariaLabel() || (this.label() ? null : this.placeholder() || null),
  );

  /** O que descreve este campo, na ordem em que faz sentido ouvir. */
  readonly descrito = computed(() => {
    const partes: string[] = [];
    if (this.hint() && !this.error()) partes.push(`${this.id()}-ajuda`);
    if (this.error()) partes.push(`${this.id()}-erro`);
    return partes.length ? partes.join(' ') : null;
  });
}
