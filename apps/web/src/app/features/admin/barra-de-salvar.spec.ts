import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const scss = readFileSync(
  resolve(process.cwd(), 'src', 'app', 'features', 'admin', 'admin-settings.page.scss'),
  'utf8',
).replace(/\r\n/g, '\n');

const regra = scss.match(/\.settings__footer \{[\s\S]*?\n\}/)?.[0] ?? '';

describe('a barra de salvar das Configuracoes', () => {
  it('sela o fundo da janela, em vez de parar 16px antes', () => {
    // Medido: quem rola na pagina do admin tem 16px de padding em baixo, e um
    // sticky ancorado em bottom:0 parava nesses 16px. Por baixo da barra
    // passava conteudo nitido, fora do blur, e o botao de salvar lia-se como
    // um cartao solto com coisas a escapar debaixo dele.
    expect(regra, 'a regra do rodape desapareceu').not.toBe('');
    expect(regra).toContain('position: sticky');
    expect(
      regra,
      'ancorada em zero, a barra para no padding de quem rola',
    ).not.toMatch(/\n\s*bottom:\s*0\s*;/);
    expect(regra).toMatch(/bottom:\s*calc\(var\(--vc-space-4\) \* -1\)/);
  });

  it('da ao botao o mesmo respiro em cima e em baixo', () => {
    // Tinha padding-top e nenhum padding-bottom: 16px de folga por cima do
    // botao e zero por baixo, encostado ao fim da tela.
    expect(regra).toMatch(/padding-top:\s*var\(--vc-space-4\)/);
    expect(regra).toMatch(/padding-bottom:\s*var\(--vc-space-4\)/);
  });
});
