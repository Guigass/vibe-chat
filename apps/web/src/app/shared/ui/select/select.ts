import { Component, computed, input, model } from '@angular/core';

import { ui } from '../../../core/i18n/strings';

export interface SelectOption {
  value: string;
  label: string;
}

let proximoId = 0;

@Component({
  selector: 'vc-select',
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
      <select
        class="vc-field__control"
        [class.vc-field__control--sm]="size() === 'sm'"
        [attr.id]="id()"
        [attr.aria-label]="rotuloInvisivel()"
        [attr.aria-describedby]="descrito()"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-errormessage]="error() ? id() + '-erro' : null"
        [attr.required]="required() ? '' : null"
        [attr.name]="name() || null"
        [attr.form]="formId() || null"
        [attr.data-testid]="testId() || null"
        [disabled]="disabled()"
        [value]="value()"
        (change)="onChange($event)"
      >
        @for (option of options(); track option.value) {
          <!-- O selected aqui nao e redundante com o [value] do select acima.
               O binding do pai corre antes de este bloco existir, e um select
               a que se da um valor que ainda nao tem opcao nenhuma descarta-o
               e fica na primeira. Quem passava [options] via o valor saltar
               para a primeira da lista; a volta era um efeito a repor o valor
               depois de renderizar, escrito fora da peca por quem batia
               nisto. -->
          <option [value]="option.value" [selected]="option.value === value()">{{ option.label }}</option>
        }
        <ng-content />
      </select>
      @if (hint() && !error()) {
        <p class="vc-field__hint" [attr.id]="id() + '-ajuda'">{{ hint() }}</p>
      }
      @if (error()) {
        <p class="vc-field__error" [attr.id]="id() + '-erro'" role="alert">{{ error() }}</p>
      }
    </div>
  `,
  /* Como o campo se monta esta em .vc-field, no styles.scss, igual para os
     tres. Aqui so o que e do select: o padding do navegador abre espaco para
     a seta a direita, e sem isso o texto da opcao passa por baixo dela. */
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .vc-field__control {
      padding-inline-end: var(--vc-space-6);
    }
  `,
})
export class Select {
  readonly ui = ui;
  readonly value = model('');
  readonly label = input('');
  readonly ariaLabel = input('');
  readonly disabled = input(false);
  readonly options = input<SelectOption[]>([]);
  readonly controlId = input('');
  readonly hint = input('');
  readonly error = input('');
  readonly required = input(false);
  readonly name = input('');
  /* Os formularios do admin sao nao-controlados: o campo fica fora do <form>
     e se liga a ele por este atributo, e o submit le tudo com FormData. Sem
     repassa-lo, migrar um campo de la significa perde-lo no envio. */
  readonly formId = input('');
  /* 'sm' para o filtro que mora numa barra estreita — tres deles lado a lado
     num painel de 300px — e 'md', o padrao, para um formulario. */
  readonly size = input<'md' | 'sm'>('md');
  readonly testId = input('');

  private readonly proprio = `vc-escolha-${proximoId++}`;
  readonly id = computed(() => this.controlId() || this.proprio);
  /* Um select nao tem placeholder de onde tirar nome, entao ou ha rotulo
     visivel, ou quem monta a tela passa o aria-label. */
  readonly rotuloInvisivel = computed(() => this.ariaLabel() || null);
  readonly descrito = computed(() => {
    const partes: string[] = [];
    if (this.hint() && !this.error()) partes.push(`${this.id()}-ajuda`);
    if (this.error()) partes.push(`${this.id()}-erro`);
    return partes.length ? partes.join(' ') : null;
  });

  onChange(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLSelectElement) {
      this.value.set(target.value);
    }
  }
}
