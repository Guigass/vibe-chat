import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(process.cwd(), 'src', 'app', 'layout');
const leia = (n: string) => readFileSync(resolve(raiz, n), 'utf8').replace(/\r\n/g, '\n');

describe('o cabecalho da conversa', () => {
  it('nao parte em duas linhas quando um painel de contexto abre', () => {
    // Medido: com a Caixa de entrada aberta a conversa fica com 788px, e as
    // bases do titulo (12rem), da busca (22rem) e das acoes (245px) somavam
    // 789. As acoes caiam para uma segunda linha POR 1px, e a barra passava
    // de 76px para 97px de altura.
    const busca = leia('shell-search.scss');
    const base = busca.match(/flex: 0 1 min\((\d+)rem/)?.[1];
    expect(base, 'a busca perdeu o flex-basis').toBeDefined();
    expect(
      Number(base),
      'a 22rem as bases nao cabem num cabecalho de 788px',
    ).toBeLessThanOrEqual(18);

    // E quem cede e a busca, nao o titulo: baixar a base do titulo espremia
    // o nome do canal a 135px e partia "4 membros" em duas linhas -- medido
    // na tela antes de se desfazer.
    const shell = leia('shell.page.scss');
    const titulo = shell.match(/\.shell__title \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(titulo).toContain('flex: 1 1 12rem');
  });
});
