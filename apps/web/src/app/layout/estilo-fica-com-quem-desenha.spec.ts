import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve(process.cwd(), 'src', 'app', 'layout');
const leia = (f: string) => readFileSync(resolve(dir, f), 'utf8');
const semComentarios = (t: string) =>
  t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/\/\/[^\n]*/g, ' ');

/**
 * Cada peça do shell: o seu CSS e o que o seu template escreve.
 * O shell foi partido em componentes aos poucos, e de cada vez o estilo
 * arrisca ficar para trás no ficheiro de quem já não desenha aquilo.
 */
function pecas() {
  const fora: { nome: string; css: string; marcas: Set<string> }[] = [];
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.ts') || f.endsWith('.spec.ts')) continue;
    const ts = leia(f);
    if (!ts.includes('@Component')) continue;
    const base = f.replace(/\.ts$/, '');
    let css = '';
    const inline = ts.match(/styles:\s*`/);
    if (inline) css += ts.slice(inline.index! + inline[0].length, ts.indexOf('`,', inline.index!));
    for (const m of ts.matchAll(/styleUrls?:\s*\[?\s*'\.\/([\w.-]+)'/g)) {
      try {
        css += '\n' + leia(m[1]);
      } catch {
        /* o ficheiro pode ser partilhado e vir de outra pasta */
      }
    }
    if (!css.trim()) continue;
    let tpl = ts;
    for (const m of ts.matchAll(/templateUrl:\s*'\.\/([\w.-]+)'/g)) tpl += '\n' + leia(m[1]);
    const marcas = new Set(
      [...semComentarios(tpl).matchAll(/class="([^"]+)"|\[class\.([\w-]+)\]/g)].flatMap((m) =>
        (m[1] ?? m[2] ?? '').split(/\s+/),
      ),
    );
    fora.push({ nome: base, css: semComentarios(css), marcas });
  }
  return fora;
}

describe('o estilo fica com quem desenha', () => {
  it('nenhuma peca do shell guarda regra de classe que nao escreve', () => {
    // O .shell__context ficou no shell.page.scss quando a aside saiu para o
    // shell-context: oito regras que nao chegavam a nada. Medido na tela, o
    // painel estava em display:block, sem borda esquerda e sem fundo, colado
    // a conversa.
    const orfas: string[] = [];
    for (const { nome, css, marcas } of pecas()) {
      const seletores = css.replace(/\{[^}]*\}/g, '{}');
      for (const m of seletores.matchAll(/\.(shell__[\w-]+)/g)) {
        const classe = m[1].replace(/--.*$/, '');
        if (!marcas.has(m[1]) && !marcas.has(classe)) orfas.push(`${nome}: .${m[1]}`);
      }
    }
    expect([...new Set(orfas)], 'estilo orfao: a regra nao alcanca nada').toEqual([]);
  });

  it('a aside do contexto tem o seu estilo onde ela nasce', () => {
    const ctx = leia('shell-context.ts');
    expect(ctx).toContain('styles:');
    expect(ctx).toMatch(/\.shell__context\s*\{[\s\S]*?border-left/);
    expect(ctx).toMatch(/\.shell__context\s*\{[\s\S]*?background/);
    expect(leia('shell.page.scss'), 'as regras voltaram para o shell')
      .not.toContain('.shell__context');
  });
});
