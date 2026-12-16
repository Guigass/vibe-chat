import { Component, input } from '@angular/core';

@Component({
  selector: 'vc-button',
  standalone: true,
  template: `
    <button
      class="vc-btn"
      [class.vc-btn--primary]="variant() === 'primary'"
      [class.vc-btn--ghost]="variant() === 'ghost'"
      [class.vc-btn--subtle]="variant() === 'subtle'"
      [class.vc-btn--block]="block()"
      [class.vc-btn--sm]="size() === 'sm'"
      [disabled]="disabled() || loading()"
      [attr.type]="type()"
      [attr.data-testid]="testId() || null"
    >
      @if (loading()) {
        <span class="vc-btn__spinner" aria-hidden="true"></span>
      }
      <ng-content />
    </button>
  `,
  styles: `
    .vc-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--vc-space-2);
      /* Mesma altura do campo, para os dois casarem lado a lado. */
      min-height: var(--vc-control-height);
      height: var(--vc-control-height);
      padding: 0 var(--vc-space-4);
      border-radius: var(--vc-radius-md);
      border: 1px solid transparent;
      color: var(--vc-ink);
      cursor: pointer;
      font-weight: 600;
      letter-spacing: -0.01em;
      transition:
        background var(--vc-dur-fast) var(--vc-ease-out),
        border-color var(--vc-dur-fast) var(--vc-ease-out),
        color var(--vc-dur-fast) var(--vc-ease-out),
        transform var(--vc-dur-fast) var(--vc-ease-out);
    }

    /* Depois do bloco acima, nao antes: as duas regras tem a mesma
       especificidade, e quem vence e a ultima. */
    .vc-btn--sm {
      min-height: var(--vc-control-height-sm);
      height: var(--vc-control-height-sm);
      padding: 0 var(--vc-space-3);
      font-size: var(--vc-text-sm);
    }
    .vc-btn:hover:not(:disabled) {
      transform: translateY(-1px);
    }
    .vc-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
      transform: none;
    }
    .vc-btn--primary {
      background: var(--vc-brand);
      color: var(--vc-on-brand);
    }
    .vc-btn--primary:hover:not(:disabled) {
      background: var(--vc-brand-hover);
    }
    .vc-btn--ghost {
      background: transparent;
      border-color: var(--vc-border);
      color: var(--vc-ink);
    }
    .vc-btn--subtle {
      background: var(--vc-brand-soft);
      color: var(--vc-brand-ink);
    }
    .vc-btn--block {
      width: 100%;
    }
    .vc-btn__spinner {
      width: 0.9rem;
      height: 0.9rem;
      border-radius: 50%;
      border: 2px solid currentColor;
      border-right-color: transparent;
      animation: vc-spin 0.7s linear infinite;
    }
    @keyframes vc-spin {
      to {
        transform: rotate(360deg);
      }
    }
  `,
})
export class Button {
  /* As outras quatro pecas ja tinham: sem ele, um data-testid escrito no
     <vc-button> fica no host, e o <button> que o teste procura nao o tem. */
  readonly testId = input('');
  /* 'sm' para a barra compacta, onde o botao fica ao lado de campos e selects
     que tambem sao 'sm'; 'md', o padrao, para um formulario. */
  readonly size = input<'md' | 'sm'>('md');
  readonly variant = input<'primary' | 'ghost' | 'subtle'>('primary');
  readonly type = input<'button' | 'submit'>('button');
  readonly disabled = input(false);
  readonly loading = input(false);
  readonly block = input(false);
}
