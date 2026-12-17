import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ts = readFileSync(
  resolve(process.cwd(), 'src', 'app', 'layout', 'shell-search.ts'),
  'utf8',
);

describe('reabrir a busca', () => {
  it('seleciona o termo que la estava', () => {
    // Visto na tela: com "mensagem" no campo, o atalho punha o cursor no fim,
    // e escrever "a" dava "mensagema". Quem reabre e escreve quer outra
    // procura; quem quer continuar a antiga usa as setas ou um clique.
    const corpo = ts.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
    const focar = corpo.match(/const focar = \(\) => \{[\s\S]*?\};/)?.[0] ?? corpo;
    expect(focar, 'o atalho voltou a deixar o cursor no fim').toContain('.select()');
    expect(focar, 'select() num campo vazio nao faz mal, mas o guard diz a intencao')
      .toMatch(/if \(campo\?\.value\)/);
  });
});
