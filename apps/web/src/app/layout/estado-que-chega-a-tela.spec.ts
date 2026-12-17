import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

/* Um sinal que se escreve e nao se le em lado nenhum nao e codigo a mais:
 * e uma decisao que o app toma e nao conta a ninguem. O aviso de salto da
 * busca passou por aqui -- tres ramos a calcula-lo, nove linguas a traduzi-lo,
 * e nenhum template a mostra-lo: quem clicava num resultado cuja mensagem
 * fora apagada mudava de canal e ficava a olhar para a conversa errada, sem
 * uma palavra. Nao havia como ver isso correndo o app; so contando leitores. */
const RAIZ = join(import.meta.dirname, '../../../../..');

function arquivos(dir: string, achados: string[] = []): string[] {
  for (const entrada of readdirSync(join(RAIZ, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entrada.name}`;
    if (entrada.isDirectory()) arquivos(rel, achados);
    else if (entrada.name.endsWith('.ts') && !entrada.name.endsWith('.spec.ts')) achados.push(rel);
  }
  return achados;
}

/** O template do componente: o .html ao lado, ou o literal do decorador. */
function template(rel: string, fonte: string): string {
  let texto = '';
  const url = /templateUrl:\s*['"]\.\/([\w.-]+)['"]/.exec(fonte);
  if (url) {
    try {
      texto += readFileSync(join(RAIZ, dirname(rel), url[1]), 'utf8');
    } catch {
      /* componente sem o html ao lado: fica so o que houver inline */
    }
  }
  const inline = /template:\s*`([\s\S]*?)`,\n/.exec(fonte);
  if (inline) texto += inline[1];
  return texto;
}

/** O .scss ao lado, quando o componente o tem. */
function estilo(rel: string): string {
  const fonte = readFileSync(join(RAIZ, rel), 'utf8');
  const url = /styleUrls?:\s*\[?\s*['"]\.\/([\w.-]+)['"]/.exec(fonte);
  if (!url) return '';
  try {
    return readFileSync(join(RAIZ, dirname(rel), url[1]), 'utf8');
  } catch {
    return '';
  }
}

describe('o estado que o app guarda', () => {
  it('nao tem sinal que so se escreve', () => {
    const mudos: string[] = [];
    for (const rel of arquivos('apps/web/src/app')) {
      if (rel.includes('/shared/ui/')) continue; // as pecas expoem sinais a quem as usa
      const fonte = readFileSync(join(RAIZ, rel), 'utf8');
      const tpl = template(rel, fonte);
      if (!tpl) continue;
      for (const m of fonte.matchAll(/^\s*(?:readonly |protected )?(\w+)\s*=\s*signal[<(]/gm)) {
        const nome = m[1];
        if (new RegExp(`\\b${nome}\\s*\\(`).test(tpl)) continue; // lido no template
        if (new RegExp(`this\\.${nome}\\s*\\(\\s*\\)`).test(fonte)) continue; // lido na classe
        if (new RegExp(`this\\.${nome}\\.asReadonly\\(`).test(fonte)) continue; // exposto a fora
        if (!new RegExp(`this\\.${nome}\\.(?:set|update)\\(`).test(fonte)) continue; // nem escrito
        mudos.push(`${rel.split('/').pop()}: ${nome}`);
      }
    }
    expect(mudos).toEqual([]);
  });

  /* Um estado que so se ve pela cor nao chega a quem le a tela por voz, nem
   * a quem nao separa um verde de um amarelo. O ponto de presenca era isso
   * em tres sitios, com aria-hidden por cima -- e as palavras que lhe
   * faltavam ja estavam escritas e traduzidas nas nove linguas. */
  it('nao tem ponto de presenca mudo', () => {
    const mudos: string[] = [];
    for (const rel of arquivos('apps/web/src/app')) {
      const fonte = readFileSync(join(RAIZ, rel), 'utf8');
      const tudo = template(rel, fonte) + fonte + estilo(rel);
      // Um ponto de presenca e o elemento cujo estilo o pinta por
      // data-status='online' / 'away'; data-status sozinho e generico demais,
      // e tambem veste diagnosticos, pontes e federacao.
      if (!/data-status=['"](?:online|away)['"]/.test(tudo)) continue;
      const pontos = [...tudo.matchAll(/<(\w[\w-]*)\b([^>]*\[attr\.data-status\][^>]*)>/g)];
      if (!pontos.length) continue;
      // A pergunta nao e se o ponto tem aria-hidden -- onde o botao em volta
      // ja tem aria-label, o leitor ignora o interior de qualquer modo, e o
      // unico caminho e o proprio rotulo. A pergunta e se a palavra chega.
      if (/presenceLabel\(/.test(fonte)) continue;
      mudos.push(`${rel.split('/').pop()}: ${pontos.length} ponto(s) sem palavra`);
    }
    expect(mudos).toEqual([]);
    // E chega pelos dois caminhos: texto no ponto onde nao ha rotulo em
    // volta, rotulo do botao onde ha.
    const item = readFileSync(
      join(RAIZ, 'apps/web/src/app/shared/ui/channel-item/channel-item.ts'),
      'utf8',
    );
    expect(item).toContain('vc-sr-only');
    expect(item).toContain('presenceLabel(presenca)');
    const nav = readFileSync(
      join(RAIZ, 'apps/web/src/app/shared/ui/sidebar-nav/sidebar-nav.ts'),
      'utf8',
    );
    expect(nav).toContain('presenceLabel(this.presenceOf(member.userId))');
  });

  it('mostra o aviso de quando o salto da busca nao chega a mensagem', () => {
    const html = readFileSync(join(RAIZ, 'apps/web/src/app/layout/shell.page.html'), 'utf8');
    const ts = readFileSync(join(RAIZ, 'apps/web/src/app/layout/shell.page.ts'), 'utf8');
    const busca = readFileSync(join(RAIZ, 'apps/web/src/app/layout/shell-search.ts'), 'utf8');
    expect(html).toContain('searchJumpNotice()');
    expect(html).toContain('search-jump-notice');
    // A busca e um componente: quem sabe do salto e ela, quem mostra e o shell.
    expect(html).toContain('(jumpNotice)="avisarSalto($event)"');
    // E some sozinho: preso na tela, passaria a falar da conversa errada
    // assim que a pessoa mudasse de canal pela lista, que nao passa por aqui.
    expect(ts).toMatch(/jumpNoticeTimer[\s\S]{0,400}setTimeout/);
    expect(busca).toContain('jumpNotice.emit(ui.searchJumpRemoved)');
    expect(busca).toContain('jumpNotice.emit(ui.searchJumpMissing)');
  });
});
