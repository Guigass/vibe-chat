import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { IconButton } from './icon-button';

describe('o botao de icone que abre alguma coisa', () => {
  const botao = (props: Record<string, unknown>) => {
    const fixture = TestBed.createComponent(IconButton);
    for (const [k, v] of Object.entries(props)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('button')!;
  };

  it('diz se esta aberto ou fechado', () => {
    expect(botao({ label: 'Abrir', expanded: false }).getAttribute('aria-expanded')).toBe('false');
    expect(botao({ label: 'Abrir', expanded: true }).getAttribute('aria-expanded')).toBe('true');
  });

  it('nao diz nada quando nao abre nada', () => {
    expect(botao({ label: 'Fechar' }).hasAttribute('aria-expanded')).toBe(false);
  });
});
