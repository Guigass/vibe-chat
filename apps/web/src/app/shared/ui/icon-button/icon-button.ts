import { Component, input } from '@angular/core';
import { VcTooltip } from '../tooltip/tooltip';

@Component({
  selector: 'vc-icon-button',
  standalone: true,
  imports: [VcTooltip],
  template: `
    <button
      class="vc-icon-btn"
      [class.vc-icon-btn--on]="pressed()"
      type="button"
      [disabled]="disabled()"
      [attr.aria-pressed]="pressed()"
      [attr.aria-expanded]="expanded()"
      [attr.aria-label]="label()"
      [attr.title]="overlayTooltip() ? null : label()"
      [vcTooltip]="overlayTooltip() ? label() : null"
      [tooltipDisabled]="!overlayTooltip()"
      position="right"
    >
      <ng-content />
    </button>
  `,
  styles: `
    /* --vc-control-height-sm e exatamente 2.25rem: o numero estava escrito
       quatro vezes aqui, livre para se separar do token num dia em que
       alguem mude a escala e nao pense neste arquivo. */
    .vc-icon-btn {
      width: var(--vc-control-height-sm);
      height: var(--vc-control-height-sm);
      min-width: var(--vc-control-height-sm);
      min-height: var(--vc-control-height-sm);
      display: inline-grid;
      place-items: center;
      border: 1px solid transparent;
      border-radius: var(--vc-radius-md);
      background: transparent;
      color: var(--vc-ink-muted);
      cursor: pointer;
      transition:
        color var(--vc-dur-fast) var(--vc-ease-out),
        background var(--vc-dur-fast) var(--vc-ease-out);
    }
    .vc-icon-btn:hover:not(:disabled) {
      color: var(--vc-ink);
      background: color-mix(in srgb, var(--vc-brand) 12%, transparent);
    }
    /* Um botao que liga e desliga algo precisa dizer em que estado esta: sem
       rotulo visivel, so a cor e o aria-pressed contam isso. */
    .vc-icon-btn--on {
      color: var(--vc-ink-on-brand);
      background: var(--vc-accent);
      border-color: var(--vc-accent);
    }
    .vc-icon-btn--on:hover:not(:disabled) {
      color: var(--vc-ink-on-brand);
      background: var(--vc-accent);
    }
    .vc-icon-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    @media (max-width: 960px) {
      .vc-icon-btn {
        width: var(--vc-touch);
        height: var(--vc-touch);
        min-width: var(--vc-touch);
        min-height: var(--vc-touch);
      }
    }
  `,
})
export class IconButton {
  readonly label = input.required<string>();
  /** Null for an ordinary button; true/false make it a toggle. */
  readonly pressed = input<boolean | null>(null);
  /** Null unless the button opens something: then a screen reader has to hear whether it is open. */
  readonly expanded = input<boolean | null>(null);
  readonly disabled = input(false);
  /** When true, show BrnTooltip instead of native title (compact rail). */
  readonly overlayTooltip = input(false);
}
