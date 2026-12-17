import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve(process.cwd(), 'src', 'app', 'features', 'admin');
const leia = (f: string) => readFileSync(resolve(dir, f), 'utf8');
const html = leia('admin-branding.page.html');
const ts = leia('admin-branding.page.ts');
const scss = leia('admin-branding.page.scss');
const semComentarios = (t: string) =>
  t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/<!--[\s\S]*?-->/g, ' ');

describe('a tela da Marca', () => {
  it('nao poe o botao de salvar numa barra de filtros', () => {
    // Medido na tela: o Salvar tinha 80x40 em y=302, a mesma linha e a mesma
    // altura dos tres campos de texto, porque o formulario usava a classe da
    // barra de filtros -- uma fila horizontal de campos. Lia-se como mais um
    // campo da fila.
    expect(semComentarios(html), 'o formulario da marca voltou a admin-filters')
      .not.toContain('admin-filters');
    expect(html).toMatch(/class="brand-block__actions"/);
  });

  it('deixa escolher a cor, e nao so escrever o hex', () => {
    // Eram dois campos de texto vazios numa tela de marca: nem amostra, nem
    // seletor. A peca traz a amostra, que abre o seletor do sistema.
    expect(html, 'sem seletor de cor numa tela de cores').toContain('<vc-color-input');
    const peca = readFileSync(
      resolve(process.cwd(), 'src', 'app', 'shared', 'ui', 'color-input', 'color-input.ts'),
      'utf8',
    );
    expect(peca).toContain('type="color"');
    // e a amostra mostra o token em uso quando o campo esta vazio, nao um hex
    // copiado a mao que diverge quando a paleta muda
    expect(html).toMatch(/\[fallbackToken\]="campo\.token"/);
    expect(ts).toMatch(/token: '--vc-(brand|accent)'/);
    expect(peca).toContain('getPropertyValue');
  });

  it('mostra o arquivo que esta la', () => {
    // A API sempre devolveu logoLightUrl / logoDarkUrl / faviconUrl; a tela
    // nunca mostrava nenhuma, e quem salvava um logo nao via qual ficou.
    for (const campo of ['logoLightUrl', 'logoDarkUrl', 'faviconUrl']) {
      expect(ts, `${campo} continua sem chegar a tela`).toContain(campo);
    }
    expect(html).toMatch(/<img[^>]*\[src\]="asset\.url"/);
  });

  it('busca a imagem com a sessao, e nao direto na <img>', () => {
    // /api/v1/branding/assets/<kind> pede sessao. Uma <img> nao manda
    // cabecalho: medido na tela, naturalWidth=0 e o fetch da mesma URL
    // responde 401 -- o browser desenhava o icone de imagem partida.
    expect(ts).toContain('fetchAsset');
    expect(ts).toContain('createObjectURL');
    expect(ts, 'sem revoke, cada troca de logo deixa um blob preso')
      .toContain('revokeObjectURL');
  });

  it('oferece remover o que foi carregado', () => {
    // clear(kind) existia no .ts e o template nunca o chamava.
    expect(ts).toContain('async clear(');
    expect(html, 'a API remove, a tela nao oferecia').toMatch(/\(click\)="clear\(asset\.kind\)"/);
  });

  it('responde onde se clicou', () => {
    // Medido: "Marca salva." nascia 364px abaixo do botao Salvar, tres blocos
    // mais abaixo. Agora a mensagem sabe de que bloco veio.
    expect(ts).toMatch(/origem = signal<'form' \| 'assets'>/);
    expect(html.match(/origem\(\) === 'form'/g)?.length).toBe(2);
    expect(html.match(/origem\(\) === 'assets'/g)?.length).toBe(2);
  });

  it('separa os blocos em vez de empilhar tudo numa seccao', () => {
    expect(html.match(/class="brand-block"/g)?.length, 'os dois blocos voltaram a um')
      .toBeGreaterThanOrEqual(2);
    expect(scss).toContain('.brand-block__title');
  });
});
