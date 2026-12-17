import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join, relative } from 'node:path';

const raiz = resolve(process.cwd(), 'src', 'app');
const peca = readFileSync(resolve(raiz, 'shared', 'ui', 'checkbox', 'checkbox.ts'), 'utf8');

function todos(dir: string, achados: string[] = []): string[] {
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) todos(p, achados);
    else if (/\.(html|ts)$/.test(nome) && !nome.endsWith('.spec.ts')) achados.push(p);
  }
  return achados;
}

describe('a caixa de marcar', () => {
  it('nenhuma tela desenha a caixa do sistema', () => {
    // Medido na tela de Configuracoes: dez <input type="checkbox"> a vista de
    // uma vez, 16x16, com a forma do SO, ao lado de campos e botoes do
    // produto. Vinte e cinco arquivos faziam assim.
    const crus = todos(raiz)
      .filter((p) => !p.includes(join('checkbox', 'checkbox.ts')))
      .filter((p) => readFileSync(p, 'utf8').includes('type="checkbox"'))
      .map((p) => p.replace(raiz, 'app'));
    expect(crus, 'voltou a haver caixa do sistema a vista').toEqual([]);
  });

  it('deixa o input no formulario, so nao o desenha', () => {
    // O submit le o valor pelo FormData, que so ve inputs que estao no DOM:
    // display:none tirava-os do formulario e as Configuracoes salvariam tudo
    // desligado.
    expect(peca).toContain('type="checkbox"');
    expect(peca).toMatch(/\[attr\.name\]="name\(\) \|\| null"/);
    expect(peca).toMatch(/\[attr\.form\]="formId\(\) \|\| null"/);
    const estilo = peca.match(/\.vc-check__input \{[^}]*\}/s)?.[0] ?? '';
    expect(estilo, 'display:none tira o campo do FormData').not.toContain('display: none');
    expect(estilo).toContain('position: absolute');
  });

  it('o anel de foco e o da caixa, nao o do campo de 1px', () => {
    expect(peca).toMatch(/\.vc-check__input:focus-visible \+ \.vc-check__box \{[^}]*outline:/s);
  });

  it('a linha inteira e area de clique', () => {
    const linha = peca.match(/\n    \.vc-check \{[^}]*\}/s)?.[0] ?? '';
    expect(linha).toContain('cursor: pointer');
    expect(linha, 'uma caixa de 18px e um alvo pequeno demais')
      .toMatch(/min-block-size: var\(--vc-density-row\)/);
  });

  it('nao leva o mesmo atributo escrito duas vezes', () => {
    // A migracao dos 54 checkbox crus foi por script, e o script acrescentava
    // [checked]="true" ao ver a palavra "checked" -- inclusive a que estava
    // DENTRO de um [checked]="expr" que ja la morava. Ficaram 26 elementos
    // com o atributo duas vezes, e o Angular fica com o ultimo: TODAS as
    // caixas apareceriam marcadas. O build passou, a suite passou, e a tela
    // mentia. Nenhum dos dois olhava para isto.
    const raiz = resolve(process.cwd(), 'src');
    const repetidos: string[] = [];
    const visita = (dir: string) => {
      for (const entrada of readdirSync(dir, { withFileTypes: true })) {
        const caminho = join(dir, entrada.name);
        if (entrada.isDirectory()) {
          visita(caminho);
          continue;
        }
        if (!/\.(html|ts)$/.test(entrada.name) || entrada.name.endsWith('.spec.ts')) continue;
        const fonte = readFileSync(caminho, 'utf8');
        for (const m of fonte.matchAll(/<vc-checkbox\b[^>]*?\/>/gs)) {
          for (const attr of ['[checked]', '[label]', '[disabled]', '(changed)', '[value]', '[hint]']) {
            const quantos = fonte === '' ? 0 : m[0].split(attr + '=').length - 1;
            if (quantos > 1) {
              repetidos.push(`${relative(raiz, caminho)}: ${attr} x${quantos}`);
            }
          }
        }
      }
    };
    visita(raiz);
    expect(repetidos).toEqual([]);
  });

  /* O input esteve escondido num quadrado de 1px com clip-path. Recebia o
     clique pelo label, mas o ponteiro nunca lhe acertava: no centro desse 1px
     esta o proprio label. Quem aponta mal, e qualquer ferramenta que clique no
     controle real, ficava de fora. Agora ele cobre o rotulo inteiro -- que ja
     era a area de clique -- e some-se com opacity em vez de clip. */
  it('a caixa real cobre a area de clique, em vez de encolher a 1px', () => {
    const estilo = peca.slice(peca.indexOf('.vc-check__input {'));
    const regra = estilo.slice(0, estilo.indexOf('}'));

    expect(regra).toContain('inset: 0');
    expect(regra).toContain('opacity: 0');
    expect(regra).not.toContain('clip-path');
    expect(regra).not.toContain('1px');

    // E o label ancora-o, senao o inset: 0 sobe ate a pagina.
    const caixa = peca.slice(peca.indexOf('.vc-check {'));
    expect(caixa.slice(0, caixa.indexOf('}'))).toContain('position: relative');
  });
});
