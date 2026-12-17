import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const scss = readFileSync(
  resolve(process.cwd(), 'src', 'app', 'features', 'chat', 'composer', 'composer.scss'),
  'utf8',
);
const globais = readFileSync(resolve(process.cwd(), 'src', 'styles.scss'), 'utf8');

describe('o foco do composer', () => {
  it('desenha um anel so, e na caixa inteira', () => {
    // Medido na tela: o textarea tinha outline 2px E a caixa tinha a sua
    // sombra -- dois retangulos, um aceso dentro de outro apagado. A barra de
    // formatacao, o campo e os botoes sao um controlo so para quem escreve.
    const corpo = scss.replace(/\/\*[\s\S]*?\*\//g, ' ');
    const regra = corpo.match(/\.composer__input-wrap[^{]*:focus[^{]*\{[^}]*\}/s)?.[0] ?? '';
    expect(regra, 'o campo de dentro voltou a desenhar o seu anel').toContain('outline: none');

    // o !important nao e capricho: o :focus-visible global tambem o usa
    expect(globais).toMatch(/:focus-visible\s*\{[^}]*outline:[^;]*!important/s);
    expect(regra, 'sem !important o global ganha e o anel de dentro volta')
      .toMatch(/outline:\s*none\s*!important/);
  });

  it('o anel da caixa ve-se', () => {
    const foco = scss.match(/\.composer__shell:focus-within\s*\{[^}]*\}/s)?.[0] ?? '';
    expect(foco, 'sem regra de foco na caixa').toBeTruthy();
    expect(foco).toContain('border-color: var(--vc-brand)');
    // uma sombra de 1px a 22% nao se distingue do estado parado
    const anel = foco.match(/0 0 0 (\d+)px/);
    expect(Number(anel?.[1] ?? 0), 'o anel ficou fino demais').toBeGreaterThanOrEqual(2);
  });
});
