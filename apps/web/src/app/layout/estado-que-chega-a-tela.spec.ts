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

  it('mostra o aviso de quando o salto da busca nao chega a mensagem', () => {
    const html = readFileSync(join(RAIZ, 'apps/web/src/app/layout/shell.page.html'), 'utf8');
    const ts = readFileSync(join(RAIZ, 'apps/web/src/app/layout/shell.page.ts'), 'utf8');
    expect(html).toContain('searchJumpNotice()');
    expect(html).toContain('search-jump-notice');
    // E some sozinho: preso na tela, passaria a falar da conversa errada
    // assim que a pessoa mudasse de canal pela lista, que nao passa por aqui.
    expect(ts).toMatch(/jumpNoticeTimer[\s\S]{0,400}setTimeout/);
    expect(ts).toContain('avisarSalto(ui.searchJumpRemoved)');
    expect(ts).toContain('avisarSalto(ui.searchJumpMissing)');
  });
});
