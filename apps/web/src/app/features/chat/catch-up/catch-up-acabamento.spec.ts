import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const aqui = resolve(process.cwd(), 'src', 'app', 'features', 'chat', 'catch-up');
/* O estilo saiu do `styles:` para o .scss ao lado: a pagina, para estes
   testes, e o componente mais a folha que o veste. */
const pagina =
  readFileSync(resolve(aqui, 'catch-up.page.ts'), 'utf8') +
  readFileSync(resolve(aqui, 'catch-up.page.scss'), 'utf8');
const strings = readFileSync(resolve(process.cwd(), 'src', 'app', 'core', 'i18n', 'strings.ts'), 'utf8');
const estilo = readFileSync(resolve(aqui, 'catch-up.page.scss'), 'utf8');

describe('o acabamento do Recuperar o dia', () => {
  it('poe o fundo na janela, nao numa tira de 44rem', () => {
    // Medido numa tela de 1440: a coluna de 44rem levava o --vc-surface e o
    // resto da janela ficava com o fundo do body, mais escuro. A pagina
    // aparecia como uma tira de papel no meio de um vazio.
    const host = estilo.match(/:host \{[^}]*\}/s)?.[0] ?? '';
    expect(host, 'sem :host, o fundo volta para a coluna').toContain('background');
    expect(host).toContain('100dvh');
    const coluna = estilo.match(/\n\.catch \{[^}]*\}/s)?.[0] ?? '';
    expect(coluna, 'a coluna voltou a pintar o fundo').not.toContain('background');
    expect(coluna, 'a coluna so limita a medida do texto').toContain('max-width');
  });

  it('nao deixa o navegador desenhar o triangulo do details', () => {
    // display: list-item e o que poe o triangulo nativo -- de forma diferente
    // em cada navegador, sem seguir a cor do tema.
    expect(estilo).toContain('list-style: none');
    expect(estilo).toContain('::-webkit-details-marker');
    expect(pagina, 'sem seta propria o controlo fica sem sinal de aberto').toContain('catch__chevron');
    expect(estilo).toMatch(/\[open\] \.catch__chevron \{\s*transform: rotate/);
  });

  it('da ao voltar o alvo de um controlo, e uma seta', () => {
    const voltar = estilo.match(/\.catch__back \{[^}]*\}/s)?.[0] ?? '';
    expect(voltar, 'era um texto cinzento solto do tamanho de uma legenda').toContain('min-block-size');
    expect(pagina).toMatch(/class="catch__back"[\s\S]{0,200}<svg/);
  });

  it('fala a lingua do produto, nao a da implementacao', () => {
    // "A lista abaixo e deterministica" estava em dez idiomas, e no estado
    // vazio nao havia lista abaixo nenhuma.
    const chaves = strings.match(/catchUpAi(Off|Failed):[^\n]*/g) ?? [];
    expect(chaves.length).toBe(2);
    for (const linha of chaves) {
      expect(linha.toLowerCase(), `palavra de engenheiro em: ${linha}`).not.toContain('determin');
    }
  });
});
