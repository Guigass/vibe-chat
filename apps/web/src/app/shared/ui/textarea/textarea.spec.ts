import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Textarea } from './textarea';

function monta(props: Record<string, unknown>) {
  const fixture = TestBed.createComponent(Textarea);
  for (const [k, v] of Object.entries(props)) fixture.componentRef.setInput(k, v);
  fixture.detectChanges();
  const raiz: HTMLElement = fixture.nativeElement;
  return { raiz, campo: raiz.querySelector('textarea')! };
}

describe('o foco que o dialogo entrega a um campo de varias linhas', () => {
  /* O mesmo que o vc-input ja prometia. Sem isto o painel de perguntas a um bot
     abria com o foco no x de fechar, que vem antes do campo. */
  it('poe o marcador no campo, e nao no elemento a volta dele', () => {
    const { raiz, campo } = monta({ label: 'Pergunta', focusInitial: true });
    expect(campo.hasAttribute('cdkFocusInitial')).toBe(true);
    expect(raiz.hasAttribute('cdkFocusInitial')).toBe(false);
  });

  it('nao marca nada quando ninguem pediu', () => {
    expect(monta({ label: 'Pergunta' }).campo.hasAttribute('cdkFocusInitial')).toBe(false);
  });
});
