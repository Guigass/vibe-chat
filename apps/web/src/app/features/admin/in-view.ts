import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';

/** As duas telas tem varias alturas: quem chega por um link cai no ponto certo, e o teclado tambem. */
export function goTo(id: string): void {
  setTimeout(() => {
    const target = document.getElementById(id);
    target?.scrollIntoView?.({ block: 'center' });
    target?.focus({ preventScroll: true });
  });
}

/**
 * O botao usado some ou se desliga com a propria resposta, e o foco caia no
 * corpo da pagina: quem usa teclado recomecava do topo. Se ele se perdeu, vai
 * para o ponto indicado, sem rolar. O ponto e um id, ou uma funcao quando so
 * a resposta diz qual e.
 */
export function keepFocus(target: string | (() => HTMLElement | null | undefined)): void {
  setTimeout(() => {
    const active = document.activeElement as HTMLButtonElement | null;
    if (!active || active === document.body || active.disabled) {
      const element = typeof target === 'string' ? document.getElementById(target) : target();
      element?.focus({ preventScroll: true });
    }
  });
}

/**
 * Uma resposta que so existe depois do clique nascia abaixo da borda quando o
 * botao era a ultima coisa visivel. Ao aparecer, ela se traz para dentro da
 * tela; se ja cabe inteira, nada se move.
 */
@Directive({ selector: '[vcInView]', standalone: true })
export class InView {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // O ?. cobre o jsdom, que nao implementa scrollIntoView.
    afterNextRender(() => host.scrollIntoView?.({ block: 'nearest' }));
  }
}
