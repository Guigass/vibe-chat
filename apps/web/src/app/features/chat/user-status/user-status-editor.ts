import { A11yModule } from '@angular/cdk/a11y';
import { Component, effect, inject, output, signal } from '@angular/core';
import { translateErrorCode, ui } from '../../../core/i18n/strings';
import { UserStatusStore } from '../../../core/services/user-status.store';
import { UserStatusStateName } from '../../../shared/status/user-status';
import { IconButton, Input } from '../../../shared/ui';

const STATES: UserStatusStateName[] = ['focus', 'meeting', 'vacation', 'custom'];
import { Button } from '../../../shared/ui/button/button';

@Component({
  selector: 'vc-user-status-editor',
  standalone: true,
  imports: [A11yModule, Button, IconButton, Input],
  template: `
    <div class="status-editor__backdrop" (click)="closed.emit()"></div>
    <section
      class="status-editor"
      role="dialog"
      aria-modal="true"
      cdkTrapFocus
      [cdkTrapFocusAutoCapture]="true"
      [attr.aria-labelledby]="titleId"
      data-testid="user-status-editor"
      (keydown.escape)="$event.stopPropagation(); closed.emit()"
    >
      <header class="vc-dialog__head">
        <h2 [id]="titleId">{{ ui.statusEditorTitle }}</h2>
        <!-- Chamava a si mesmo de "painel" e fechava escrito, enquanto os
             paineis de verdade fecham no x. -->
        <vc-icon-button [label]="ui.close" (click)="closed.emit()">
          <span aria-hidden="true">&times;</span>
        </vc-icon-button>
      </header>
      <p class="status-editor__lead">{{ ui.statusEditorLead }}</p>

      <div class="status-editor__states" role="radiogroup" [attr.aria-label]="ui.statusState">
        @for (state of states; track state) {
          <button
            type="button"
            role="radio"
            [attr.aria-checked]="selected() === state"
            [class.is-active]="selected() === state"
            [attr.data-testid]="'user-status-state-' + state"
            (click)="selected.set(state)"
          >
            {{ stateLabel(state) }}
          </button>
        }
      </div>

      <vc-input
        [label]="ui.statusEmoji"
        [maxlength]="16"
        autocomplete="off"
        testId="user-status-emoji"
        [value]="emoji()"
        (valueChange)="emoji.set($event)"
      />

      <vc-input
        [label]="ui.statusText"
        [maxlength]="80"
        autocomplete="off"
        testId="user-status-text"
        [value]="text()"
        (valueChange)="text.set($event)"
      />

      <label class="status-editor__check">
        <input
          type="checkbox"
          data-testid="user-status-end-of-day"
          [checked]="clearAtEndOfDay()"
          (change)="onEndOfDay($event)"
        />
        <span>{{ ui.statusClearEndOfDay }}</span>
      </label>

      <fieldset class="status-editor__expires">
        <legend>{{ ui.statusExpires }}</legend>
        @for (option of expiryOptions; track option) {
          <label>
            <input
              type="radio"
              name="status-expiry"
              [checked]="expiry() === option"
              [disabled]="clearAtEndOfDay() && option !== 'none'"
              (change)="expiry.set(option)"
            />
            <span>{{ expiryLabel(option) }}</span>
          </label>
        }
      </fieldset>

      <p class="status-editor__preview" data-testid="user-status-preview">
        <span class="status-editor__preview-label">{{ ui.statusPreview }}</span>
        <span class="status-editor__preview-line">{{ preview() }}</span>
      </p>

      @if (store.error(); as code) {
        <p class="status-editor__error" role="alert">{{ errorText(code) }}</p>
      }
      @if (store.loading()) {
        <p role="status">{{ ui.statusLoading }}</p>
      }

      <div class="status-editor__actions">
        <vc-button size="sm" testId="user-status-save" [disabled]="store.loading()" (click)="save()">
          {{ ui.statusSave }}
        </vc-button>
        <vc-button variant="ghost" size="sm" testId="user-status-clear" [disabled]="store.loading()" (click)="askClear()">
          {{ confirmingClear() ? ui.statusConfirmClear : ui.statusClear }}
        </vc-button>
        <vc-button variant="ghost" size="sm" (click)="closed.emit()">{{ ui.statusCancel }}</vc-button>
      </div>
    </section>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: var(--vc-z-modal);
      display: grid;
      place-items: end center;
      padding: var(--vc-space-4);
    }
    .status-editor__backdrop {
      position: absolute;
      inset: 0;
      border: 0;
      background: var(--vc-scrim);
    }
    .status-editor {
      position: relative;
      width: min(28rem, calc(100vw - 2rem));
      max-height: min(90dvh, 40rem);
      overflow: auto;
      display: grid;
      gap: 0.75rem;
      padding: var(--vc-space-4);
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-md);
      background: var(--vc-surface-elevated);
      color: var(--vc-ink);
    }
    .status-editor__head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
    }
    .status-editor h2 {
      margin: 0;
      font-family: var(--vc-font-display);
      font-size: 1.15rem;
    }
    .status-editor__close,
    /* Os tres botoes de acao sairam daqui: sao vc-button, e um deles e o
       primario -- Guardar --, coisa que esta regra nao sabia dizer. Fica o
       seletor de estado, que e um radiogroup desenhado como segmentos e nao
       uma fila de botoes de acao. */
    /* nao-peca: isto e um radiogroup desenhado como segmentos -- quatro
       estados colados, um deles activo -- e nao uma fila de botoes de acao.
       O vc-button nao cobre segmento, e fingir que cobre daria quatro botoes
       soltos onde a pessoa espera um so controlo. */
    .status-editor__states button {
      border: 1px solid var(--vc-border);
      background: transparent;
      color: var(--vc-ink);
      border-radius: var(--vc-radius-sm);
      min-height: var(--vc-control-height-sm);
      padding: var(--vc-space-1) var(--vc-space-3);
      font: inherit;
      cursor: pointer;
    }
    .status-editor__lead,
    .status-editor__preview {
      margin: 0;
      color: var(--vc-ink-muted);
    }
    .status-editor__states {
      display: flex;
      flex-wrap: wrap;
      gap: var(--vc-space-2);
    }
    .status-editor__states button.is-active {
      border-color: var(--vc-brand);
      color: var(--vc-brand-ink);
      background: color-mix(in srgb, var(--vc-brand) 16%, transparent);
    }
    /* .status-editor__field saiu: a classe nao existe no template desde que
       o campo virou vc-input, e as duas regras ficaram a vestir ninguem. */
    .status-editor__check,
    .status-editor__expires label {
      display: flex;
      align-items: center;
      gap: var(--vc-space-2);
    }
    .status-editor__expires {
      border: 0;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--vc-space-1);
    }
    .status-editor__preview-line {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--vc-ink);
      font-weight: 600;
    }
    .status-editor__error {
      margin: 0;
      color: var(--vc-danger);
    }
    .status-editor__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--vc-space-2);
    }
  `,
})
export class UserStatusEditor {
  readonly ui = ui;
  readonly titleId = 'user-status-editor-title';
  readonly states = STATES;
  readonly expiryOptions = ['none', '1h', '4h'] as const;
  readonly store = inject(UserStatusStore);
  readonly closed = output<void>();

  readonly selected = signal<UserStatusStateName>('focus');
  readonly emoji = signal('');
  readonly text = signal('');
  readonly clearAtEndOfDay = signal(false);
  readonly expiry = signal<(typeof this.expiryOptions)[number]>('none');
  readonly confirmingClear = signal(false);

  constructor() {
    let copied = false;
    effect(() => {
      const mine = this.store.mine();
      if (copied || !mine) return;
      copied = true;
      const status = mine.status;
      if (!status) return;
      this.selected.set(status.state);
      this.emoji.set(status.emoji);
      this.text.set(status.text);
      this.clearAtEndOfDay.set(status.clearAtEndOfDay);
    });
  }

  preview(): string {
    return `${this.emoji().trim()} ${this.text().trim()}`.trim() || this.stateLabel(this.selected());
  }

  stateLabel(state: UserStatusStateName): string {
    switch (state) {
      case 'focus':
        return ui.statusFocus;
      case 'meeting':
        return ui.statusMeeting;
      case 'vacation':
        return ui.statusVacation;
      default:
        return ui.statusCustom;
    }
  }

  expiryLabel(option: (typeof this.expiryOptions)[number]): string {
    switch (option) {
      case '1h':
        return ui.statusExpires1h;
      case '4h':
        return ui.statusExpires4h;
      default:
        return ui.statusExpiresNone;
    }
  }

  errorText(code: string): string {
    if (code === 'load' || code === 'save') return ui.statusErrorSave;
    const translated = translateErrorCode(code);
    return translated === code ? ui.statusErrorSave : translated;
  }

  readValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  onEndOfDay(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.clearAtEndOfDay.set(checked);
    if (checked) this.expiry.set('none');
  }

  async save(): Promise<void> {
    this.confirmingClear.set(false);
    const ok = await this.store.save({
      state: this.selected(),
      emoji: this.emoji().trim(),
      text: this.text().trim(),
      clearAtEndOfDay: this.clearAtEndOfDay(),
      expiresAt: this.expiresAt(),
    });
    if (ok) this.closed.emit();
  }

  async askClear(): Promise<void> {
    if (!this.confirmingClear()) {
      this.confirmingClear.set(true);
      return;
    }
    const ok = await this.store.clearMine();
    if (ok) this.closed.emit();
  }

  private expiresAt(): string | null {
    if (this.clearAtEndOfDay() || this.expiry() === 'none') return null;
    const hours = this.expiry() === '1h' ? 1 : 4;
    return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  }
}
