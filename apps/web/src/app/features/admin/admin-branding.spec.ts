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
    // asset.src e o que esta carregado, e o logo padrao do VibeChat so
    // quando nao ha nada carregado -- ver "mostra o logo padrao" abaixo.
    expect(html).toMatch(/<img[^>]*\[src\]="asset\.src"/);
    expect(ts, 'o que esta carregado tem de ganhar ao padrao').toMatch(/a\.url \?\?/);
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

  /* "Está bem bobo, estranho, infantil" -- e estava. Medido na tela: a palavra
     "Marca" escrita duas vezes, uma no <h1> do shell e outra num <h2> logo
     por baixo; os dois campos de hex com 69px para um valor que precisa de 96,
     a ler-se "#3FA(" e "#4FB/"; e ZERO imagens numa pagina que e sobre logos
     -- a pre-visualizacao era o nome do produto escrito a cor da marca com a
     legenda "E assim que a marca aparece para a equipe", que era precisamente
     o que ela nao mostrava, e as tres molduras diziam "Usando o padrao" sem
     mostrar padrao nenhum. */
  it('nao escreve o nome da tela duas vezes', () => {
    expect(semComentarios(html), 'o <h1> do shell do admin ja diz "Marca"')
      .not.toMatch(/<h2>\s*\{\{\s*ui\.adminNavBranding/);
  });

  it('mostra o logo padrao, em vez de so dizer que o usa', () => {
    // Os ficheiros sao os de apps/web/public, os mesmos que o resto do
    // produto desenha -- nao um desenho feito so para esta tela.
    expect(ts).toContain('/assets/images/logo/logo-black.png');
    expect(ts).toContain('/assets/images/logo/logo-white.png');
    expect(html).toContain('[src]="asset.src"');
    // E a moldura tem de caber nos dois: a imagem e a legenda por baixo.
    expect(scss, 'altura fixa cortava a legenda em 2px').not.toMatch(/\.brand-asset__frame[^}]*[^-]block-size: 6rem/s);
    expect(scss).toMatch(/\.brand-asset__frame[^}]*min-block-size/s);
  });

  it('a pre-visualizacao mostra onde as cores caem, nos dois temas', () => {
    expect(ts, 'um tema so nao justifica os dois logos acima').toMatch(/id: 'light'[\s\S]*id: 'dark'/);
    expect(html).toContain('brand-preview__themes');
    // A marca pinta o item ativo; o destaque pinta o ponto de estado.
    expect(scss).toMatch(/\.brand-preview__row--active \{[^}]*background: var\(--vc-brand\)/s);
    expect(scss).toMatch(/\.brand-preview__dot \{[^}]*background: var\(--vc-accent\)/s);
  });

  it('o campo do hex nao encolhe abaixo de um hex', () => {
    const peca = readFileSync(
      resolve(process.cwd(), 'src', 'app', 'shared', 'ui', 'color-input', 'color-input.ts'),
      'utf8',
    );
    const regra = peca.match(/\.vc-color__hex \{[^}]*\}/s)?.[0] ?? '';
    expect(regra, 'min-inline-size: 0 deixava "#3FA8B0" sair como "#3FA("')
      .not.toMatch(/min-inline-size: 0/);
    expect(regra).toMatch(/min-inline-size: 6rem/);
    // E a grelha tem de dar essa largura: tres campos numa fila so nao davam.
    expect(scss).toContain('.brand-grid__name');
  });
});
