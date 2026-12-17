import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const layoutDir = dirname(fileURLToPath(import.meta.url));
const scss = readFileSync(join(layoutDir, 'shell.page.scss'), 'utf8');
const html = readFileSync(join(layoutDir, 'shell.page.html'), 'utf8');
const uiDir = join(layoutDir, '..', 'shared', 'ui');
const tokens = readFileSync(join(layoutDir, '..', '..', 'styles', '_tokens.scss'), 'utf8');
const channelItem = readFileSync(join(uiDir, 'channel-item', 'channel-item.ts'), 'utf8');
/* O estilo saiu do `styles:` para o .scss ao lado. */
const sidebarNav =
  readFileSync(join(uiDir, 'sidebar-nav', 'sidebar-nav.ts'), 'utf8') +
  readFileSync(join(uiDir, 'sidebar-nav', 'sidebar-nav.scss'), 'utf8');
const chatDir = join(layoutDir, '..', 'features', 'chat', 'channel-list');
const shortcuts = readFileSync(join(chatDir, 'nav-shortcuts.ts'), 'utf8');
const channelList = readFileSync(join(chatDir, 'channel-list.ts'), 'utf8');

describe('rail do shell', () => {
  it('abre a rail com o espaco, e nao com o nome do produto', () => {
    const brandStart = html.indexOf('class="shell__brand"');
    const brandEnd = html.indexOf('class="shell__brand-actions"');
    const brand = html.slice(brandStart, brandEnd);
    expect(brandStart).toBeGreaterThan(-1);
    // O branding do tenant preenche estes tres; sem eles a rail mostraria
    // sempre "VibeChat", mesmo num espaco com marca propria.
    expect(brand).toContain('data-vc-brand-logo');
    expect(brand).toContain('data-vc-brand-mark');
    expect(brand).toContain('data-vc-brand-name');
    expect(brand).toContain('activeWorkspace()?.name');
  });

  it('mantem o select nativo como o controle real do seletor de espaco', () => {
    const spaceStart = html.indexOf('class="shell__space"');
    const spaceEnd = html.indexOf('class="shell__brand-actions"');
    const space = html.slice(spaceStart, spaceEnd);
    // O bloco visivel e so leitura: quem tem foco, teclado e nome acessivel
    // e o <select>. Trocar por uma div com (click) tira os tres de uma vez.
    expect(space).toMatch(/<select[\s\S]*aria-label/);
    expect(space).toContain('onWorkspaceChange($event)');
    expect(scss).toMatch(/\.shell__space:focus-within\s*\{[^}]*outline:/);
  });

  it('veste o topo da rail com a tinta do tema escuro sobre a marca', () => {
    // O preenchimento e escuro nos dois temas: sem isto o nome do espaco sai
    // em tinta escura sobre fundo escuro quando data-theme e claro.
    expect(html).toMatch(/class="shell__brand"\s+data-surface="dark"/);
    expect(scss).toMatch(/\.shell__brand\s*\{[^}]*background:\s*var\(--vc-surface-brand\)/);
  });

  it('alinha a marca e o cabecalho na mesma altura', () => {
    // Ancorado no inicio da linha: .shell--nav-compact .shell__brand vem antes
    // no arquivo e casaria primeiro.
    const brand = scss.match(/^\.shell__brand\s*\{([^}]+)\}/m)?.[1] ?? '';
    const header = scss.match(/^\.shell__header\s*\{([^}]+)\}/m)?.[1] ?? '';
    expect(brand).toMatch(/min-height:\s*var\(--vc-topbar\)/);
    expect(header).toMatch(/min-height:\s*var\(--vc-topbar\)/);
  });

  it('da uma linha a cada ferramenta da rail', () => {
    // Sete ferramentas com subtitulo ocupavam mais altura que os canais.
    expect(shortcuts).not.toContain('channel-list__saved-hint');
    expect(shortcuts).not.toContain('channel-list__saved-copy');
    const tooltips = shortcuts.match(/\[vcTooltip\]="navCompact\(\) \? [\w.]+ : [\w.]+"/g) ?? [];
    // O subtitulo virou tooltip: a informacao continua la, fora da altura.
    expect(tooltips.length).toBe(7);
  });

  it('poe as conversas antes das ferramentas', () => {
    const nav = channelList.indexOf('<vc-sidebar-nav');
    const tools = channelList.indexOf('<vc-nav-shortcuts');
    expect(nav).toBeGreaterThan(-1);
    expect(tools).toBeGreaterThan(-1);
    // Invertido, sete ferramentas empurram o primeiro canal para fora da
    // primeira vista: a navegacao secundaria passa na frente do conteudo.
    expect(tools).toBeGreaterThan(nav);
    // Abaixo das conversas elas precisam de rotulo, ou leem como mais canais.
    expect(shortcuts).toContain('ui.navTools');
  });

  it('le a navegacao a 14px, e nao aos 16 da pagina', () => {
    // Um nome de canal e um rotulo para varrer, nao texto corrido. Aos 16px a
    // linha vai a 44px e a rail parece inflada.
    for (const css of [channelItem, sidebarNav, shortcuts]) {
      expect(css).toMatch(/font-size:\s*var\(--vc-text-sm\)/);
    }
    expect(tokens).toMatch(/--vc-density-row:\s*2\.125rem/);
  });

  it('nao poe cartao em volta das linhas da rail', () => {
    // Sete caixas com borda faziam a rail ler como painel, nao como navegacao.
    const tool = shortcuts.match(/\.channel-list__saved \{([^}]+)\}/)?.[1] ?? '';
    expect(tool).toMatch(/border:\s*0/);
    expect(tool).toMatch(/background:\s*transparent/);
    // O canal ativo e uma aba: a barra corre a altura toda, colada na borda.
    expect(channelItem).toMatch(/box-shadow:\s*inset 3px 0 0 var\(--vc-accent\)/);
  });

  it('chama a lista de Conversas quando nao ha escolha de espaco', () => {
    // Cinco rotulos onde o desenho tem um. O nome do espaco so informa quando
    // ha mais de um espaco; abaixo disso e ruido sobre uma lista unica.
    expect(sidebarNav).toContain('showSpaceLabels()');
    expect(sidebarNav).toContain('ui.navConversations');
    expect(sidebarNav).toMatch(/filteredGroups\(\)\.filter\(\(group\) => group\.space\)\.length > 1/);
  });

  it('guarda o diretorio de pessoas ate ser pedido', () => {
    // Em repouso a rail e Conversas e Ferramentas, como o desenho. As pessoas
    // vem pelo filtro ou pelo botao de compor, nunca abertas por cima delas.
    expect(sidebarNav).toMatch(/peopleOpen\(\)[\s\S]{0,80}filteredContactSections\(\)\.length/);
    // Os dois caminhos de diretorio, o com secoes e o de lista simples.
    expect(sidebarNav).toMatch(/\(compact\(\) \|\| peopleOpen\(\)\) && filteredMembers\(\)\.length/);
    expect(sidebarNav).toMatch(/peopleOpen = computed\([\s\S]{0,160}hasFilter\(\)[\s\S]{0,80}pickerOpen\(\)/);
  });

  it('poe o iniciar conversa ao lado do filtro', () => {
    const filtro = sidebarNav.indexOf('vc-sidebar-nav__filter');
    const compor = sidebarNav.indexOf('vc-sidebar-nav__compose');
    expect(compor).toBeGreaterThan(filtro);
    // So aparece quando ha alguem para escolher: o picker vive dentro da secao
    // de membros, e sem ela o botao abriria o nada.
    expect(sidebarNav).toContain('canStartConversation()');
  });
});
