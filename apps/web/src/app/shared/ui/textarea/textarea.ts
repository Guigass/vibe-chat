import {
  Component,
  computed,
  effect,
  ElementRef,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';

import { ui } from '../../../core/i18n/strings';

const TEXTAREA_MAX_HEIGHT_PX = 192; // ~12rem

let proximoId = 0;

@Component({
  selector: 'vc-textarea',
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
      <textarea
        #control
        class="vc-field__control"
        [attr.cdkFocusInitial]="focusInitial() ? '' : null"
        [attr.rows]="rows()"
        [attr.id]="id()"
        [attr.placeholder]="placeholder()"
        [attr.aria-label]="rotuloInvisivel()"
        [attr.aria-describedby]="descrito()"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-errormessage]="error() ? id() + '-erro' : null"
        [attr.required]="required() ? '' : null"
        [attr.name]="name() || null"
        [attr.form]="formId() || null"
        [attr.maxlength]="maxlength() || null"
        [attr.data-testid]="testId() || null"
        [attr.readonly]="readonly() ? '' : null"
        [disabled]="disabled()"
        [value]="value()"
        (input)="onInput($event)"
        (keyup)="onCaret($event)"
        (click)="onCaret($event)"
      ></textarea>
      @if (hint() && !error()) {
        <p class="vc-field__hint" [attr.id]="id() + '-ajuda'">{{ hint() }}</p>
      }
      @if (error()) {
        <p class="vc-field__error" [attr.id]="id() + '-erro'" role="alert">{{ error() }}</p>
      }
    </div>
  `,
  /* Como o campo se monta esta em .vc-field, no styles.scss, igual para os
     tres. Aqui so o que e do textarea: ele cresce com o texto, entao a barra
     de rolagem so aparece quando ele ja chegou ao teto. */
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .vc-field__control {
      /* A alca de arrastar e util num textarea escrito a mao, e por isso a
         peca global a mantem — mas este cresce sozinho com o texto, e ali ela
         briga: o proximo caractere digitado desfaz o que o usuario arrastou. */
      resize: none;
      overflow-y: auto;
      transition: height var(--vc-dur-fast) var(--vc-ease-out);
    }
  `,
})
export class Textarea {
  private readonly controlRef = viewChild<ElementRef<HTMLTextAreaElement>>('control');

  readonly ui = ui;
  readonly value = model('');
  readonly label = input('');
  readonly placeholder = input('');
  readonly disabled = input(false);
  readonly controlId = input('');
  /* O mesmo do vc-input: o CDK foca quem tem o atributo, e o host nao e campo. */
  readonly focusInitial = input(false);
  readonly ariaLabel = input('');
  readonly hint = input('');
  readonly error = input('');
  readonly required = input(false);
  readonly name = input('');
  /* Os formularios do admin sao nao-controlados: o campo fica fora do <form>
     e se liga a ele por este atributo, e o submit le tudo com FormData. Sem
     repassa-lo, migrar um campo de la significa perde-lo no envio. */
  readonly formId = input('');
  /* O campo cresce com o que se escreve, e por isso nascia com uma linha so.
     Mas o corpo de uma pagina de conhecimento, ou de um documento, comeca
     vazio e ja e para ser escrito: abrir com um risco de uma linha nao diz
     isso. Quem pede mais linhas, pede a altura inicial. */
  readonly rows = input(1);
  readonly maxlength = input<number | null>(null);
  /* Nao e o mesmo que disabled: um campo desligado nao recebe foco nem deixa
     selecionar o que la esta. Um texto que se le — a pagina partilhada de
     quem nao tem permissao de escrita — e para copiar, nao para ignorar. */
  readonly readonly = input(false);
  readonly testId = input('');
  /* NAO declarar aqui um output chamado keydown (nem com o nome de outro
     evento do DOM que borbulha). O Angular, ao ver (keydown) no
     <vc-textarea>, liga-se ao output E deixa o listener do DOM no host: o
     evento nasce no <textarea>, sobe ate ao host, e o mesmo handler corre
     duas vezes. Foi assim que a paleta de comandos passou a saltar os
     resultados de dois em dois -- metade deles deixou de ter como ser
     alcancada pelo teclado. O evento ja chega a quem o liga, sozinho,
     porque borbulha; o output nao acrescentava nada e so o duplicava. */
  readonly textInput = output<Event>();
  /* Onde esta o cursor, para quem precisa de o mostrar aos outros. Emite em
     tudo o que o move: escrever, navegar com as setas, clicar. */
  readonly caretMove = output<number>();

  private readonly proprio = `vc-area-${proximoId++}`;
  readonly id = computed(() => this.controlId() || this.proprio);
  readonly rotuloInvisivel = computed(
    () => this.ariaLabel() || (this.label() ? null : this.placeholder() || null),
  );
  readonly descrito = computed(() => {
    const partes: string[] = [];
    if (this.hint() && !this.error()) partes.push(`${this.id()}-ajuda`);
    if (this.error()) partes.push(`${this.id()}-erro`);
    return partes.length ? partes.join(' ') : null;
  });

  constructor() {
    effect(() => {
      this.value();
      queueMicrotask(() => this.autosize(this.nativeElement()));
    });
  }

  nativeElement(): HTMLTextAreaElement | null {
    return this.controlRef()?.nativeElement ?? null;
  }

  onInput(event: Event): void {
    const el = event.target as HTMLTextAreaElement;
    this.value.set(el.value);
    this.autosize(el);
    this.caretMove.emit(el.selectionStart ?? 0);
    this.textInput.emit(event);
  }

  onCaret(event: Event): void {
    const el = event.target as HTMLTextAreaElement;
    this.caretMove.emit(el.selectionStart ?? 0);
  }

  private autosize(el: HTMLTextAreaElement | null): void {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, TEXTAREA_MAX_HEIGHT_PX)}px`;
  }
}
