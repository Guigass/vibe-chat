import { Component, ElementRef, computed, input, model, output, viewChild } from '@angular/core';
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
  /* O <vc-input> nao e um campo: e um elemento a volta de um. Quem lhe chama
     focus() -- e o cdkFocusInitial do CDK chama, ao abrir um dialogo -- nao
     move foco nenhum, e o trap cai no primeiro focavel que houver, que no
     "Encaminhar mensagem" era o x de fechar. Com tabindex -1 o host aceita
     foco por codigo e passa-o adiante, e o cdkFocusInitial volta a querer
     dizer o que diz. O -1 mantem-no fora da ordem de tabulacao: quem percorre
     o formulario com Tab continua a cair so no campo. */
  host: { tabindex: '-1', '(focus)': 'nativeElement()?.focus()' },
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
        #control
        class="vc-field__control"
        [class.vc-field__control--sm]="size() === 'sm'"
        [attr.id]="id()"
        [attr.type]="type()"
        [attr.placeholder]="placeholder()"
        [attr.aria-label]="rotuloInvisivel()"
        [attr.aria-describedby]="descrito()"
        [attr.role]="listboxId() ? 'combobox' : null"
        [attr.aria-autocomplete]="listboxId() ? 'list' : null"
        [attr.aria-controls]="listboxId() || null"
        [attr.aria-expanded]="listboxId() ? (expanded() ? 'true' : 'false') : null"
        [attr.aria-activedescendant]="activeOptionId() || null"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-errormessage]="error() ? id() + '-erro' : null"
        [attr.required]="required() ? '' : null"
        [attr.name]="name() || null"
        [attr.form]="formId() || null"
        [attr.autocomplete]="autocomplete() || null"
        [attr.maxlength]="maxlength() || null"
        [attr.min]="min() || null"
        [attr.max]="max() || null"
        [attr.data-testid]="testId() || null"
        [disabled]="disabled()"
        [value]="value()"
        (input)="value.set($any($event.target).value)"
        (change)="changed.emit($any($event.target).value)"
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
  /* Como o campo se monta — rotulo, controle, ajuda, erro, a marca de
     obrigatorio — esta em .vc-field, no styles.scss, e vale igual para o
     vc-textarea e o vc-select. Aqui nao sobra nada de aparencia. */
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
  `,
})
export class Input {
  private readonly controlRef = viewChild<ElementRef<HTMLInputElement>>('control');

  readonly ui = ui;

  /* Texto nos dois sentidos: o que um <input> devolve e sempre string, e
     tipar a entrada como string | number obrigaria cada consumidor que
     escuta valueChange a aceitar numeros que nunca chegam. Quem guarda um
     numero converte na passagem — min e max, que sao so atributo, aceitam
     os dois. */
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
  /* Os formularios do admin sao nao-controlados: o campo fica fora do <form>
     e se liga a ele por este atributo, e o submit le tudo com FormData. Sem
     repassa-lo, migrar um campo de la significa perde-lo no envio. */
  readonly formId = input('');
  /* 'sm' para o campo que divide uma barra de ferramentas com botoes de
     icone, que sao mais baixos; 'md', o padrao, para um formulario. */
  readonly size = input<'md' | 'sm'>('md');
  readonly autocomplete = input('');
  readonly maxlength = input<number | null>(null);
  readonly min = input<string | number>('');
  /* A peca tinha min e nao max, e treze campos do admin ficaram crus por
     causa disso: a porta de SMTP vai ate 65535, o tamanho de ficheiro ate um
     tecto que o proprio servidor da. Sem max, o navegador aceita qualquer
     numero e so o servidor recusa, depois de a pessoa gravar. */
  readonly max = input<string | number>('');
  readonly testId = input('');
  /* NAO declarar aqui um output chamado keydown (nem com o nome de outro
     evento do DOM que borbulha). O Angular, ao ver (keydown) no
     <vc-input>, liga-se ao output E deixa o listener do DOM no host: o
     evento nasce no <input>, sobe ate ao host, e o mesmo handler corre
     duas vezes. Foi assim que a paleta de comandos passou a saltar os
     resultados de dois em dois -- metade deles deixou de ter como ser
     alcancada pelo teclado. O evento ja chega a quem o liga, sozinho,
     porque borbulha; o output nao acrescentava nada e so o duplicava. */
  /* Um campo que filtra uma lista de resultados nao e um campo de texto para
     quem le a tela: e um combobox, e sem o dizer a lista existe no ecra e nao
     existe para o teclado. Sao cinco atributos que andam sempre juntos e que
     ninguem escreve a mao sem esquecer um; dando-lhe o id da lista, a peca
     poe os cinco. O activeOptionId e o que diz qual linha esta marcada --
     o foco fica no campo, onde a pessoa continua a escrever. */
  readonly listboxId = input('');
  readonly activeOptionId = input('');
  readonly expanded = input(false);
  /* O change do campo nativo dispara ao sair dele, ja com o valor novo: e o
     evento de quem so quer gravar uma vez, e nao a cada tecla. O valueChange
     nao serve (dispara a cada tecla) e o blurred nao traz valor. Sem este,
     quem precisava dele ficava com um <input> nu. */
  readonly changed = output<string>();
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

  nativeElement(): HTMLInputElement | null {
    return this.controlRef()?.nativeElement ?? null;
  }
}
