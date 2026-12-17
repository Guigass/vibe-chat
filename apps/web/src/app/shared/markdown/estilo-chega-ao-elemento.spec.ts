import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const leia = (p: string) =>
  readFileSync(resolve(process.cwd(), 'src', 'app', 'shared', 'markdown', p), 'utf8');

const body = leia('markdown-body.ts');
const blocks = leia('markdown-blocks.ts');
const inlines = leia('markdown-inlines.ts');

/** Sem comentarios: eles falam de seletores e de tags, e nao sao estilo. */
const semComentarios = (texto: string) =>
  texto.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/<!--[\s\S]*?-->/g, ' ');

/** O que está entre styles: ` e a crase que o fecha. */
function estilos(ficheiro: string): string {
  const i = ficheiro.indexOf('styles: `');
  if (i < 0) return '';
  return semComentarios(ficheiro.slice(i + 'styles: `'.length, ficheiro.indexOf('`,', i)));
}

/** As tags HTML que o template deste componente escreve. */
function desenha(ficheiro: string): Set<string> {
  const i = ficheiro.indexOf('template: `');
  const tpl = semComentarios(ficheiro.slice(i, ficheiro.indexOf('`,', i)));
  return new Set([...tpl.matchAll(/<([a-z][a-z0-9]*)\b/g)].map((m) => m[1]));
}

describe('o estilo chega ao elemento que ele pinta', () => {
  it('nenhum componente do markdown estiliza tag que nao desenha', () => {
    // Era isto, e durou desde sempre: o markdown-body tinha as regras de p,
    // blockquote, ul, code e do bloco de codigo, e nao desenha nenhum deles.
    // O Angular poe o atributo do componente em todos os seletores, por isso
    // nenhuma chegava: todo markdown de toda mensagem saia sem estilo.
    const pecas = [
      ['markdown-body', body],
      ['markdown-blocks', blocks],
      ['markdown-inlines', inlines],
    ] as const;
    const TAGS = ['p', 'pre', 'code', 'blockquote', 'ul', 'ol', 'li', 'strong', 'em', 'del', 'a'];
    for (const [nome, ficheiro] of pecas) {
      const css = estilos(ficheiro);
      const proprias = desenha(ficheiro);
      for (const tag of TAGS) {
        // So a parte do seletor, e nunca precedido de digito ou ponto:
        // "0.88em" e uma unidade, nao a tag <em>.
        const seletores = css.replace(/\{[^}]*\}/g, '{}');
        const alveja = new RegExp(`(^|[\\s,(:])${tag}(?=[\\s,){:]|$)`, 'm').test(seletores);
        if (alveja) {
          expect(proprias.has(tag), `${nome} estiliza <${tag}> sem o desenhar`).toBe(true);
        }
      }
    }
  });

  it('as classes do bloco de codigo vivem com o bloco de codigo', () => {
    for (const classe of ['vc-md__code-block', 'vc-md__code-header', 'vc-md__code-copy']) {
      expect(estilos(blocks), `${classe} saiu do blocks`).toContain(`.${classe}`);
      expect(estilos(body), `${classe} voltou para o body`).not.toContain(`.${classe}`);
    }
  });

  it('o seletor nao se pendura no .vc-md, que e de outro componente', () => {
    // .vc-md :where(p) vira .vc-md[attr-deste] :where(p[attr-deste]), e a
    // div .vc-md leva o atributo do markdown-body: a regra nao bate nunca.
    for (const [nome, ficheiro] of [['blocks', blocks], ['inlines', inlines]] as const) {
      expect(estilos(ficheiro), `${nome} voltou a pendurar-se no ancestral`)
        .not.toContain('.vc-md :where(');
      expect(estilos(ficheiro), `${nome}: ha regras :where() para pintar`)
        .toContain(':where(');
    }
  });

  it('a lista do markdown diz qual e o seu marcador', () => {
    // list-style-type herda-se, e a lista de mensagens em volta poe-no a none.
    expect(estilos(blocks)).toMatch(/:where\(ul\)\s*\{[^}]*list-style:\s*disc/);
    expect(estilos(blocks)).toMatch(/:where\(ol\)\s*\{[^}]*list-style:\s*decimal/);
  });

  it('o <pre> nao engole a indentacao do ficheiro', () => {
    // O Angular preserva espaco dentro de <pre>: partir a linha por
    // legibilidade mete a indentacao deste ficheiro dentro do bloco.
    const tpl = semComentarios(blocks);
    const i = tpl.indexOf('<pre>');
    const linha = tpl.slice(i, tpl.indexOf('</pre>', i));
    expect(linha, 'o <pre> voltou a ser escrito em varias linhas').not.toContain('\n');
  });
});
