import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = join(import.meta.dirname, '../../../../..');
/* Esta suite le os mesmos arquivos dezenas de vezes — 78 chamadas a leia() e
   tres varreduras do projeto inteiro — e cada it() refazia tudo. Com o projeto
   crescendo, tres testes passaram dos 5s de limite e a suite comecou a falhar
   por tempo, nao por defeito. Lido uma vez, guardado. */
/* Uma varredura so, da qual sai tudo o resto: o disco e lido uma vez por
   corrida, e nao tres vezes mais 78 leituras avulsas. Montado em Docker a
   partir do Windows, o I/O de muitos ficheiros pequenos custa, e os testes
   que varrem o projeto ja tinham chegado aos 5s de limite. */
const TUDO = (() => {
  const mapa = new Map<string, string>();
  const pilha = ['apps/web/src'];
  while (pilha.length) {
    const dir = pilha.pop()!;
    for (const entrada of readdirSync(join(RAIZ, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entrada.name}`;
      if (entrada.isDirectory()) pilha.push(rel);
      else if (/\.(ts|html|scss|css)$/.test(entrada.name)) {
        mapa.set(rel, readFileSync(join(RAIZ, rel), 'utf8'));
      }
    }
  }
  return mapa;
})();

/* Um componente pode trazer o estilo num `styles:` ou numa folha ao lado, e
   para quem procura uma regra isso e o mesmo componente: quando o .ts tem um
   .scss com o seu nome, os dois vem juntos. */
const cacheArquivos = new Map<string, string>();
const leia = (rel: string) => {
  const guardado = cacheArquivos.get(rel);
  if (guardado !== undefined) return guardado;
  let texto = TUDO.get(rel) ?? readFileSync(join(RAIZ, rel), 'utf8');
  if (rel.endsWith('.ts')) {
    const folha = TUDO.get(rel.replace(/\.ts$/, '.scss'));
    if (folha !== undefined) texto += '\n' + folha;
  }
  cacheArquivos.set(rel, texto);
  return texto;
};

/* Um teste que procura um valor proibido no CSS encontra-o no comentario que
   explica por que ele foi embora, e falha contando uma mentira. Aconteceu
   quatro vezes nesta refatoracao. */
const semComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/* Como semComentarios, mas deixa um rasto onde estava um comentario que
   comeca por "nao-peca:". Esse rasto fica colado ao seletor da regra
   seguinte, e e assim que os testes abaixo sabem que ela e deliberada: um
   segmento de radiogroup, um chip removivel — desenhos que a peca nao cobre
   e que fingir cobrir pioraria. O comentario diz porque; o teste so o le. */
const semComentariosMarcando = (css: string) =>
  css.replace(/\/\*([\s\S]*?)\*\//g, (_, dentro: string) =>
    /nao-peca:/.test(dentro) ? ' NAOPECA ' : '',
  );

/* Os ficheiros que trazem template: .html, e os .ts que escrevem um. */
let varreduraTemplates: { rel: string; texto: string }[] | null = null;
function todosOsTemplates() {
  varreduraTemplates ??= [...TUDO]
    .filter(([rel]) => rel.startsWith('apps/web/src/app/'))
    .filter(([rel]) => /\.(html|ts)$/.test(rel) && !rel.endsWith('.spec.ts'))
    .map(([rel, texto]) => ({ rel, texto }));
  return varreduraTemplates;
}

let varreduraFeita: { rel: string; texto: string }[] | null = null;

function todosOsEstilos(): { rel: string; texto: string }[] {
  varreduraFeita ??= [...TUDO]
    .filter(([rel]) => /\.(ts|scss|css)$/.test(rel) && !rel.endsWith('.spec.ts'))
    .map(([rel, texto]) => ({ rel, texto }));
  return varreduraFeita;
}

describe('o que se desenha por cima', () => {
  it('nao posiciona um host que nao desenha', () => {
    // display: contents apaga a caixa do elemento, e com ela position, inset e
    // z-index. O painel de perfil declarava os tres e abria ATRAS das
    // mensagens, com o fundo escuro sem escurecer nada: quem se posiciona sao
    // os filhos, e e neles que a camada tem de estar.
    const errados: string[] = [];
    for (const { rel, texto } of todosOsEstilos()) {
      for (const [regra] of texto.matchAll(/:host\s*\{[^}]*\}/g)) {
        if (!/display:\s*contents/.test(regra)) continue;
        if (/\b(position|inset|z-index)\s*:/.test(regra)) errados.push(rel);
      }
    }
    expect(errados).toEqual([]);
  });
});

describe('o anel de foco', () => {
  it('e um so', () => {
    // Havia dois ao mesmo tempo: o outline global, com !important e portanto
    // impossivel de desligar, e um box-shadow --vc-focus-ring por cima. Dois
    // aneis concentricos de cores diferentes em cada elemento focado.
    const comHalo = todosOsEstilos().filter(({ texto }) => texto.includes('--vc-focus-ring'));
    expect(comHalo.map((a) => a.rel)).toEqual([]);
  });

  it('existe, e vem do lugar de sempre', () => {
    const global = leia('apps/web/src/styles.scss');
    expect(global).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid/);
  });
});

describe('a caixa de um checkbox', () => {
  it('nao e esticada pela regra de alvo', () => {
    // O alvo de um checkbox e o rotulo, nao a caixinha: forcar 24px nela so a
    // inchava a 1,7 vez a altura do texto, sem ganhar area clicavel nenhuma.
    const global = leia('apps/web/src/styles.scss');
    const regra = global.match(/button,\s*input:not\(\[type='hidden'\]\)[^{]*\{[^}]*min-height:\s*24px[^}]*\}/s);
    expect(regra, 'a regra de alvo minimo sumiu').toBeTruthy();
    expect(regra![0]).toContain("not([type='checkbox'])");
    expect(regra![0]).toContain("not([type='radio'])");
  });

  it('acompanha o texto, e o rotulo e que garante o alvo', () => {
    const global = leia('apps/web/src/styles.scss');
    expect(global).toMatch(/input\[type='checkbox'\][^{]*\{[^}]*inline-size:\s*var\(--vc-space-4\)/s);
    expect(global).toMatch(/label:has\(>\s*input\[type='checkbox'\]\)[^{]*\{[^}]*min-height:\s*var\(--vc-space-6\)/s);
  });
});

describe('as gavetas do composer', () => {
  it('abrem uma de cada vez', () => {
    // Dava para deixar o seletor de emoji e o menu de mais acoes abertos ao
    // mesmo tempo, empilhados no mesmo canto, um por cima do outro.
    const coordenador = leia('apps/web/src/app/features/chat/composer/composer-drawers.ts');
    expect(coordenador).toContain('ComposerDrawers');

    const emoji = leia('apps/web/src/app/features/chat/composer/composer-emoji-button.ts');
    expect(emoji).toContain("drawers.alternar('emoji')");
    expect(emoji, 'o seletor tem de obedecer ao coordenador, nao a um signal proprio')
      .not.toMatch(/readonly open = signal\(/);

    const composer = leia('apps/web/src/app/features/chat/composer/composer.ts');
    expect(composer).toContain("drawers.abrir('mais')");
    expect(composer).toContain("drawers.abrir('agenda')");
  });

  it('deixam a barra de formatacao em paz', () => {
    // Ela empurra o layout em vez de flutuar, e e uma preferencia que a pessoa
    // deixa ligada: fecha-la ao abrir um emoji seria desfazer uma escolha.
    const coordenador = leia('apps/web/src/app/features/chat/composer/composer-drawers.ts');
    expect(coordenador).not.toContain("'formato'");
  });
});

describe('um formulario do admin', () => {
  it('tem largura de leitura', () => {
    const global = leia('apps/web/src/styles.scss');
    expect(global).toMatch(/\.admin-shell__content input[^{]*\{[^}]*max-width:\s*40rem/s);
  });
});

describe('o que ocupa o topo de todas as telas', () => {
  it('avisa de um incidente, mas nao oferece declarar um', () => {
    // Declarar um incidente acontece quase nunca, e mesmo assim o botao vinha
    // numa faixa de 1128x34 atravessando o topo, acima do cabecalho do canal,
    // para todo admin, o tempo todo. A acao mora com as outras do canal.
    const banner = leia('apps/web/src/app/features/chat/incident-banner/incident-banner.ts');
    expect(banner).toContain('permiteDeclarar');
    expect(banner).toMatch(/@else if \(canManage\(\) && permiteDeclarar\(\)\)/);

    const topo = leia('apps/web/src/app/shared/ui/update-banner/update-banner.ts');
    expect(topo).toContain('<vc-incident-banner />');
    expect(topo, 'o topo nao pede a declaracao').not.toContain('permiteDeclarar');

    const detalhes = leia(
      'apps/web/src/app/features/chat/channel-members-panel/channel-members-panel.ts',
    );
    expect(detalhes).toContain('[permiteDeclarar]="true"');
  });
});

describe('a barra de uma conversa', () => {
  it('poe nome, tipo e estado na mesma linha', () => {
    // Em coluna, a barra de uma conversa privada chegava a 127px: "@Bob",
    // "Mensagem direta", "Ver perfil" e "Offline" um debaixo do outro.
    const shell = leia('apps/web/src/app/layout/shell.page.scss');
    const regra = shell.match(/\.shell__title \{[^}]*\}/s);
    expect(regra).toBeTruthy();
    expect(regra![0]).not.toContain('flex-direction: column');
    expect(regra![0]).toContain('flex-wrap: wrap');
  });
});

describe('a acao primaria da rail', () => {
  it('nao se parece com um botao do campo ao lado', () => {
    const rail = leia('apps/web/src/app/shared/ui/sidebar-nav/sidebar-nav.ts');
    const regra = rail.match(/\.vc-sidebar-nav__compose \{[^}]*\}/s);
    expect(regra).toBeTruthy();
    expect(regra![0]).toContain('var(--vc-brand)');
  });
});

describe('o rodape da barra lateral', () => {
  it('guarda a navegacao secundaria num menu, nao empilhada', () => {
    // Eram 216px de 900 — um quarto da coluna, permanente, para cinco links
    // que quase nunca se usam, e que no modo compacto viravam cinco letras
    // soltas. Apps com rail poem o avatar no fim e o resto num menu que abre
    // dali. Ficou em 64px.
    const html = leia('apps/web/src/app/layout/shell.page.html');
    expect(html).toContain('[cdkMenuTriggerFor]="menuDaConta"');
    expect(html, 'os links sairam da coluna').not.toContain('shell__sidebar-links');
    expect(html, 'e as iniciais soltas do modo compacto com eles').not.toContain(
      'shell__link-mark',
    );

    const scss = leia('apps/web/src/app/layout/shell.page.scss');
    expect(scss).not.toContain('shell__sidebar-links');
    expect(scss).not.toContain('shell__link-mark');
  });

  it('abre so o menu, nao o menu e o editor de status juntos', () => {
    // O gatilho tinha herdado o (click) que abre o editor de status, entao um
    // clique no avatar abria as duas coisas sobrepostas.
    const html = leia('apps/web/src/app/layout/shell.page.html');
    const gatilho = html.slice(html.indexOf('class="shell__status"') - 240, html.indexOf('class="shell__status"') + 240);
    expect(gatilho).not.toContain('(click)="openStatusEditor()"');
    // o editor continua alcancavel, como item do menu
    expect(html).toContain('cdkMenuItem data-testid="user-status-open"');
  });
});

describe('o menu do app', () => {
  it('e um so, compartilhado, e nao um por tela', () => {
    const global = leia('apps/web/src/styles.scss');
    expect(global).toContain('.vc-menu {');
    expect(global).toContain('.vc-menu a,');
  });
});

describe('a hierarquia das Configuracoes', () => {
  it('vem do estilo compartilhado, sem copia que o vença na cascata', () => {
    // As classes estavam escritas no HTML mas o estilo delas morava em tres
    // lugares: content-audit-panel.scss, um <style> no proprio template, e
    // nenhum em admin-shared.scss. O <style> vinha por ultimo e vencia, e com
    // ele secao e bloco ficavam a dois pixels um do outro (16,8 e 14,72).
    const compartilhado = leia('apps/web/src/app/features/admin/admin-shared.scss');
    expect(compartilhado).toContain('.settings__section-title {');
    expect(compartilhado).toContain('.settings__block-title {');

    const template = leia('apps/web/src/app/features/admin/admin-settings.page.html');
    const estilo = template.slice(template.indexOf('<style>'));
    for (const copia of [
      '.settings__section {',
      '.settings__section-title {',
      '.settings__block-title {',
    ]) {
      expect(estilo, `${copia} nao volta para o <style>`).not.toContain(copia);
    }

    const painel = leia('apps/web/src/app/features/admin/content-audit-panel.scss');
    expect(painel).not.toContain('.settings__section-title {');
  });

  it('nao tem dois botoes Salvar com o mesmo nome na mesma tela', () => {
    // O painel de auditoria dizia "Salvar configuracoes", igual ao botao fixo
    // no rodape, que fica sempre na tela e salva outra coisa.
    const painel = leia('apps/web/src/app/features/admin/content-audit-panel.html');
    expect(painel).toContain('ui.adminContentAuditSave');
    expect(painel).not.toContain('ui.adminSaveSettings');
  });
});

const PAINEIS = [
  'inbox-panel',
  'saved-panel',
  'followed-threads-panel',
  'commitment-panel',
  'task-panel',
  'form-panel',
  'knowledge-panel',
];

describe('os paineis da terceira coluna', () => {
  it('usam o mesmo cabecalho, nao um por painel', () => {
    // Eram sete cabecalhos escritos a mao — tres com classe propria, quatro
    // com <header> nu — e as mesmas quatro linhas de flex copiadas em todos.
    // So que o da caixa de entrada esquecia o font-size do h2 e vinha com
    // 16px onde os outros tinham 14, e o de conhecimento fechava em 34 onde
    // os outros tinham 36: tres alturas e duas fontes para a mesma peca.
    const global = leia('apps/web/src/styles.scss');
    expect(global).toContain('.vc-panel__head {');
    expect(global).toContain('.vc-panel__head h2 {');

    for (const painel of PAINEIS) {
      const fonte = leia(`apps/web/src/app/features/chat/${painel}/${painel}.ts`);
      expect(fonte, `${painel} usa o cabecalho comum`).toContain(
        '<header class="vc-panel__head">',
      );
      expect(fonte, `${painel} nao redefine o cabecalho`).not.toMatch(
        /\.[a-z-]+ header \{|\.[a-z-]+__header \{/,
      );
    }
  });

  it('fecham todos do mesmo jeito', () => {
    // O de conhecimento fechava numa palavra, com rotulo proprio, enquanto os
    // outros seis fechavam no "x".
    const conhecimento = leia(
      'apps/web/src/app/features/chat/knowledge-panel/knowledge-panel.ts',
    );
    expect(conhecimento).toContain('<vc-icon-button [label]="ui.closePanel"');
  });
});

describe('a barra do composer', () => {
  it('tem o emoji na mesma peca dos outros botoes', () => {
    // Era o unico escrito como <button> cru, pedindo uma classe definida no
    // componente ao lado — que o Angular nao traz para dentro dele. Media
    // 27px no meio de botoes de 36.
    const emoji = leia(
      'apps/web/src/app/features/chat/composer/composer-emoji-button.ts',
    );
    expect(emoji).toContain('<vc-icon-button');
    expect(emoji).not.toContain('class="composer__icon-btn"');
  });

  it('nao afunda o Enviar entre os icones', () => {
    // So a regra do botao: o 1.85rem que fica e o do campo de texto, que e a
    // altura minima de uma caixa que cresce com o que se digita.
    const scss = leia('apps/web/src/app/features/chat/composer/composer.scss');
    const regra = scss.match(/\.composer__actions ::ng-deep \.vc-btn \{[^}]*\}/s);
    expect(regra).toBeTruthy();
    expect(regra![0]).toContain('min-height: var(--vc-control-height-sm)');
  });
});

describe('a altura de um controle', () => {
  it('manda, em vez de so observar', () => {
    // --vc-control-height existia e estava aplicado em quase todo lugar — como
    // min-height. So que a conta de cada lugar ja passava dele: entrelinha 24
    // + padding 16 + bordas 2 davam 42, e o minimo de 40 nunca entrava em
    // acao. O token era decorativo, e quem decidia a altura era o padding.
    const botao = leia('apps/web/src/app/shared/ui/button/button.ts');
    expect(botao).toContain('height: var(--vc-control-height);');

    // A altura do campo saiu do input.ts e foi para .vc-field, no styles.scss,
    // quando as tres copias da classe viraram uma: la ela vale de uma vez para
    // o vc-input, o vc-textarea e o vc-select.
    const campo = leia('apps/web/src/styles.scss');
    const regra = campo.match(/^\.vc-field__control \{[^}]*\}/ms);
    expect(regra).toBeTruthy();
    expect(regra![0]).toContain('height: var(--vc-control-height);');

    const admin = leia('apps/web/src/app/features/admin/admin-shared.scss');
    const botaoAdmin = admin.match(/\.admin-btn \{[^}]*\}/s);
    expect(botaoAdmin).toBeTruthy();
    expect(botaoAdmin![0]).toContain('height: var(--vc-control-height)');
  });

  it('tem nome tambem na versao densa', () => {
    const tokens = leia('apps/web/src/styles/_tokens.scss');
    expect(tokens).toContain('--vc-control-height-sm');
  });

  it('nao e redefinida solta no template do admin', () => {
    /* Tres passadas sobre o mesmo sitio. Primeiro os campos de
       .settings__field so tinham padding, sem altura, num <style> dentro do
       template: fechavam em 42px ao lado de botoes de 40. Depois a regra
       mudou-se para o SCSS compartilhado, com a altura. Agora os 26 campos
       desta pagina sao vc-input, e a altura vem da peca — o SCSS fica so com
       a largura por tipo, que e decisao desta pagina e de mais nenhuma. */
    const template = leia('apps/web/src/app/features/admin/admin-settings.page.html');
    /* Os unicos <input> que restam sao as 21 caixas de marcar, que o
       .vc-choice e o .settings__check vestem — a peca vc-input e para campos
       que guardam um valor escrito, nao para uma escolha. */
    const crus = [...template.matchAll(/<input\b[\s\S]{0,200}?>/g)].map((m) => m[0]);
    expect(crus.filter((tag) => !tag.includes("type=\"checkbox\""))).toEqual([]);
    expect((template.match(/<vc-input\b/g) ?? []).length).toBeGreaterThan(20);

    const compartilhado = leia('apps/web/src/app/features/admin/admin-shared.scss');
    const semComentario = semComentarios(compartilhado);
    expect(semComentario).not.toContain('.settings__field input,');
    expect(semComentario).toContain('max-inline-size: 9rem');
  });

  it('nao e a mesma coisa que a altura de uma linha de lista', () => {
    // O "Novo channel" e uma linha da lista acima dele, e o token dessa altura
    // ja existia: sem ele fechava em 29px entre linhas de 34.
    const rail = leia('apps/web/src/app/shared/ui/sidebar-nav/sidebar-nav.ts');
    const regra = rail.match(/\.vc-sidebar-nav__create-toggle \{[^}]*\}/s);
    expect(regra).toBeTruthy();
    expect(regra![0]).toContain('var(--vc-density-row)');
  });
});

describe('uma opcao', () => {
  it('tem um lugar so que diz como ela e', () => {
    // Havia duas: uma regra anonima com label:has(...) e a peca .vc-choice.
    // Um :has leva a especificidade do que esta dentro dele, entao a anonima
    // vencia, e marcar a classe no HTML nao mudava nada na tela.
    const global = leia('apps/web/src/styles.scss');
    // Ancorado no comeco da linha, senao casa com a propria mencao a
    // .vc-choice dentro do comentario la de cima. [\s\S] e nao \n porque os
    // arquivos deste repo estao em CRLF.
    const regra = global.match(/^\.vc-choice,[\s\S]*?\}/m);
    expect(regra).toBeTruthy();
    expect(regra![0]).toContain("label:has(> input[type='checkbox'])");
    expect(regra![0]).toContain('grid-template-columns: auto 1fr;');
  });

  it('poe o controle ao lado do nome, nao em cima', () => {
    // Com uma coluna so, uma opcao virava tres coisas soltas: a bolinha numa
    // linha, o nome embaixo, a explicacao embaixo dela.
    const onboarding = leia('apps/web/src/app/features/admin/admin-onboarding.page.scss');
    const regra = onboarding.match(/\.admin-choice label \{[^}]*\}/s);
    expect(regra).toBeTruthy();
    expect(regra![0]).not.toContain('display: grid');
  });

  it('alinha a explicacao ao nome, nao ao controle', () => {
    const global = leia('apps/web/src/styles.scss');
    expect(global).toContain('grid-column: 2;');
  });
});

describe('um erro de formulario', () => {
  it('e pintado de erro em todo lugar', () => {
    // Em tres banners a regra __error so dava margem, e a mensagem saia na
    // cor do texto em volta.
    for (const arquivo of [
      'apps/web/src/app/layout/bridge-banner.ts',
      'apps/web/src/app/layout/e2ee-banner.ts',
      'apps/web/src/app/layout/federation-banner.ts',
    ]) {
      const fonte = leia(arquivo);
      const nome = arquivo.split('/').pop()!.replace('-banner.ts', '');
      expect(fonte, arquivo).toContain(`.${nome === 'e2ee' ? 'e2ee' : nome}__error { color: var(--vc-danger); }`);
    }
  });

  it('nao e mais apagado que o texto em volta', () => {
    const appearance = leia('apps/web/src/app/features/chat/appearance-panel/appearance-panel.ts');
    const regra = appearance.match(/\.appearance__error \{[^}]*\}/s);
    expect(regra).toBeTruthy();
    expect(regra![0]).not.toContain('--vc-ink-muted');
  });
});

describe('a pagina de Configuracoes do admin', () => {
  const html = leia('apps/web/src/app/features/admin/admin-settings.page.html');

  it('nao escreve rotulo de campo direto no template', () => {
    // Dez rotulos — Provider, Host, From, URL, Batch, Subject, Timeout (ms),
    // STARTTLS e a base URL do OpenRouter — estavam em texto cru: a pagina
    // nao traduzia. AGENTS.md: texto visivel so via i18n.
    const crus = [...html.matchAll(/<span>([^{<][^<]*)<\/span>/g)].map((m) => m[1].trim());
    expect(crus).toEqual([]);
  });

  it('declara o type de cada campo, porque e dele que vem a largura', () => {
    // O CSS le o atributo, nao a propriedade: um <input> sem type e "text"
    // para o DOM e nada para input[type='text'], entao escapava da regra de
    // largura e esticava pela coluna inteira.
    const semTipo = [...html.matchAll(/<input\b[^>]*>/gs)].filter(
      (m) => !m[0].includes('type='),
    );
    expect(semTipo.map((m) => m[0].replace(/\s+/g, ' ').slice(0, 60))).toEqual([]);
  });

  it('da ao campo a largura do que ele guarda', () => {
    const scss = leia('apps/web/src/app/features/admin/admin-shared.scss');
    // Sem zerar o min-width da regra base, nenhum max-width encolhe o campo:
    // em CSS o minimo vence o maximo.
    /* O seletor ganhou o vc-input a frente quando os campos passaram a peca:
       sem ele, a regra casaria qualquer .settings__field, inclusive uma que
       nao seja campo. O :has continua a olhar o <input> la dentro, que leva
       o type como atributo. */
    const numero = scss.match(/vc-input\.settings__field:has\(input\[type='number'\]\) \{[^}]*\}/s);
    expect(numero).toBeTruthy();
    expect(numero![0]).toContain('min-inline-size: 0');
    expect(numero![0]).toContain('max-inline-size: 9rem');
    /* O campo longo deixou de depender de uma classe no <input>, que ja nao
       escrevemos: e uma classe no host, e por isso nao empata mais com
       :has(input[type='text']) — por isso o :not() ao lado. */
    expect(scss).toContain('vc-input.settings__field--longo');
    expect(scss).toContain(":has(input[type='text']):not(.settings__field--longo)");
  });

  it('tem uma definicao so para a opcao', () => {
    // Eram tres copias de .settings__check, e a do painel de auditoria usava
    // align-items: flex-start: as duas opcoes dele saiam com a caixa colada no
    // topo, 2,8px acima do texto, entre 29 opcoes centradas.
    /* A regra desta pagina mudou-se do <style> do template para o SCSS
       proprio da pagina, com as outras 169 linhas que viviam ali. */
    for (const arquivo of [
      'apps/web/src/app/features/admin/admin-settings.page.scss',
      'apps/web/src/app/features/admin/content-audit-panel.scss',
    ]) {
      const regra = leia(arquivo).match(/\.settings__check \{[^}]*\}/s);
      expect(regra, arquivo).toBeTruthy();
      // Sem os comentarios: eles citam o que foi tirado, e o teste casaria
      // com a propria explicacao.
      const decls = semComentarios(regra![0]);
      expect(decls, arquivo).not.toContain('align-items');
      expect(decls, arquivo).not.toContain('display:');
      // O label se esticava pela coluna: um clique no vazio alternava a opcao.
      expect(regra![0], arquivo).toContain('inline-size: fit-content');
      expect(regra![0], arquivo).toContain('cursor: pointer');
    }
  });
});

describe('o campo, um so para os tres', () => {
  const COMPONENTES = [
    'apps/web/src/app/shared/ui/input/input.ts',
    'apps/web/src/app/shared/ui/textarea/textarea.ts',
    'apps/web/src/app/shared/ui/select/select.ts',
  ];

  it('nao redefine a aparencia dentro de cada componente', () => {
    // .vc-field era tres classes de mesmo nome, uma por componente, com
    // valores diferentes: rotulo em 0.85rem num e 0.875rem noutro, fundo em
    // --vc-composer-bg num e --vc-surface-elevated noutro, altura em 2.75rem
    // num e --vc-control-height noutro. Lado a lado nao casavam.
    for (const arquivo of COMPONENTES) {
      const estilos = leia(arquivo).match(/styles: `[\s\S]*?\n  `/);
      expect(estilos, arquivo).toBeTruthy();
      const decls = semComentarios(estilos![0]);
      for (const propriedade of ['background:', 'border:', 'border-radius:', 'font-size:']) {
        expect(decls, `${arquivo} / ${propriedade}`).not.toContain(propriedade);
      }
    }
  });

  it('da aos tres o mesmo rotulo ligado, ajuda, erro e obrigatorio', () => {
    for (const arquivo of COMPONENTES) {
      const fonte = leia(arquivo);
      // O rotulo envolvia o controle e repetia o texto em aria-label: quem usa
      // leitor de tela ouvia so o aria-label, e clicar no rotulo era sorte.
      expect(fonte, arquivo).toContain('[attr.for]="id()"');
      expect(fonte, arquivo).toContain('[attr.aria-describedby]="descrito()"');
      expect(fonte, arquivo).toContain(`[attr.aria-invalid]="error() ? 'true' : null"`);
      expect(fonte, arquivo).toContain('vc-field__required');
      expect(fonte, arquivo).toContain('role="alert"');
    }
  });

  it('mostra os tres na vitrine', () => {
    // O vc-select vivia so na vitrine e o vc-textarea nao aparecia nela: foi
    // por isso que a divergencia entre os tres passou despercebida.
    const vitrine = leia('apps/web/src/app/features/dev/design-system.page.html');
    for (const tag of ['<vc-input', '<vc-select', '<vc-textarea']) {
      expect(vitrine, tag).toContain(tag);
    }
  });
});

describe('o campo do admin e o campo do app', () => {
  it('usam o fundo que o design system reserva a controles', () => {
    // O documento ja dizia: --vc-surface-elevated e "paineis e cartoes",
    // --vc-surface-sunken e "fundo de controle". Os componentes usavam
    // elevated e o admin usava --vc-surface: o campo levantava no app e
    // afundava no admin, e nenhum dos dois seguia o documento.
    const global = leia('apps/web/src/styles.scss');
    const controle = global.match(/^\.vc-field__control \{[^}]*\}/ms);
    expect(controle).toBeTruthy();
    expect(controle![0]).toContain('background: var(--vc-surface-sunken)');

    // O admin ja nao tem bloco nenhum a dizer isto: os seus campos sao as
    // pecas, e o fundo vem de .vc-field__control, acima. A pergunta "o admin
    // usa o fundo certo?" deixou de existir com a regra que a fazia.
    expect(leia('apps/web/src/app/features/admin/admin-shared.scss')).not.toMatch(
      /\.admin-(?:filters__field|form) (?:input|select|textarea)[^{]*\{/,
    );
  });

  it('falam com a mesma voz no rotulo', () => {
    // 0.78rem e peso 600 no admin, 0.875rem e peso 500 no app: menor e mais
    // pesado de um lado, no mesmo produto.
    const arquivos = [
      'apps/web/src/app/features/admin/admin-shared.scss',
      'apps/web/src/app/features/admin/admin-plugin-registry.scss',
      'apps/web/src/app/features/admin/admin-settings.page.html',
      'apps/web/src/app/features/admin/admin-members.page.html',
    ];
    for (const arquivo of arquivos) {
      const fonte = leia(arquivo);
      for (const regra of fonte.matchAll(/[^{}]*(?:__field|invite__field|registry__field)[^{}]*span[^{}]*\{([^}]*)\}/g)) {
        expect(regra[1], arquivo).not.toContain('0.78rem');
        expect(regra[1], arquivo).not.toContain('font-weight: 600');
      }
    }
  });

  it('repassa o form, para o campo migrado continuar sendo enviado', () => {
    // Os formularios do admin sao nao-controlados: o campo fica fora do
    // <form> e se liga a ele por este atributo. Sem repassa-lo, migrar um
    // campo de la o tira silenciosamente do envio.
    for (const arquivo of [
      'apps/web/src/app/shared/ui/input/input.ts',
      'apps/web/src/app/shared/ui/textarea/textarea.ts',
      'apps/web/src/app/shared/ui/select/select.ts',
    ]) {
      expect(leia(arquivo), arquivo).toContain('[attr.form]="formId() || null"');
    }
  });
});

describe('o cartao de conta no rodape do menu', () => {
  it('tem o corpo do seu proprio canto, e nao o da pagina', () => {
    // 51px num canto onde um item de canal tem 34: o nome herdava o corpo da
    // pagina (16px com entrelinha 1.5 = 24) e o status somava 19.
    const css = leia('apps/web/src/app/layout/shell.page.scss');
    const nome = css.slice(css.indexOf('.shell__status-name {'));
    expect(nome.slice(0, nome.indexOf('}'))).toContain('var(--vc-text-sm)');

    // 0.8rem nao e tamanho desta escala: ficava entre o xs e o sm. O bloco a
    // olhar e o do rodape sozinho: enquanto ele partilhava seletor com o
    // .shell__peer-status da barra da conversa, o xs valia aqui e nao valia
    // la -- juntos, so dava para ter razao num dos dois.
    const linha = css.slice(css.indexOf('\n.shell__status-line {'));
    const corpo = semComentarios(linha.slice(0, linha.indexOf('}')));
    expect(corpo).toContain('var(--vc-text-xs)');
    expect(corpo).not.toContain('0.8rem');
  });

  it('os seus espacos vem da escala', () => {
    const css = leia('apps/web/src/app/layout/shell.page.scss');
    const regra = css.slice(css.indexOf('.shell__status {'));
    const corpo = semComentarios(regra.slice(0, regra.indexOf('}')));
    expect(corpo).not.toMatch(/gap: 0\.5rem|min-height: 2\.5rem|padding: 0\.25rem/);
  });
});

describe('a fila de botoes do composer', () => {
  it('o clipe de anexar tem o tamanho dos vizinhos', () => {
    // 27px entre cinco vizinhos de 36, escritos em rem solto: o clipe e um
    // botao de icone como os outros, e so ele tinha tamanho proprio.
    const css = leia('apps/web/src/app/features/chat/composer/composer.scss');
    const regra = css.slice(css.indexOf('.composer__attach {'));
    const corpo = regra.slice(0, regra.indexOf('}'));
    expect(corpo).toContain('var(--vc-control-height-sm)');
    expect(corpo).not.toContain('1.7rem');
  });

  it('o botao de icone vem do token, e nao do numero', () => {
    // --vc-control-height-sm e exatamente 2.25rem, e o numero estava escrito
    // quatro vezes: livre para se separar do token sem ninguem notar.
    const peca = leia('apps/web/src/app/shared/ui/icon-button/icon-button.ts');
    const regra = peca.slice(peca.indexOf('.vc-icon-btn {'));
    expect(regra.slice(0, regra.indexOf('}'))).not.toContain('2.25rem');
  });
});

describe('o veu atras de um dialogo', () => {
  it('escurece, em vez de clarear', () => {
    // --vc-scrim era --vc-ink a 40%, e --vc-ink e a cor do TEXTO: escura no
    // tema claro, clara no escuro. No escuro o veu virava um lencol quase
    // branco sobre o app inteiro — em dez dialogos.
    const tokens = leia('apps/web/src/styles/_tokens.scss');
    const linha = tokens.split('\n').find((l) => l.includes('--vc-scrim:')) ?? '';
    expect(linha).not.toContain('--vc-ink');
    expect(linha).toMatch(/rgb\(\s*2 12 14/);
  });
});

describe('o campo de arquivo', () => {
  it('nao sobra nenhum type=file cru fora do composer', () => {
    // O controle que o navegador desenha para type=file e do sistema
    // operacional: outra fonte, outro botao, e "Nenhum arquivo escolhido" no
    // idioma do SO. Estava em sete telas. O composer e a excecao de verdade:
    // la o input cobre o icone de anexo, invisivel por opacity.
    const pastas = [
      'apps/web/src/app/features/admin',
      'apps/web/src/app/features/chat',
      'apps/web/src/app/shared/ui',
    ];
    const crus: string[] = [];
    for (const pasta of pastas) {
      for (const arq of readdirSync(join(RAIZ, pasta), { recursive: true }) as string[]) {
        const nome = String(arq);
        if (!/\.(ts|html)$/.test(nome) || nome.includes('spec')) continue;
        if (nome.includes('composer') || nome.includes('file-input')) continue;
        if (/type="file"|type='file'/.test(leia(join(pasta, nome)))) crus.push(nome);
      }
    }
    expect(crus).toEqual([]);
  });

  it('usa a peca de botao, e nao uma copia das suas classes', () => {
    // .vc-btn vive encapsulado no componente de botao: vestida a mao num
    // <label>, a classe nao pega, e o resultado foi um rotulo sem fundo nem
    // borda, com 24px no lugar de 40.
    const peca = leia('apps/web/src/app/shared/ui/file-input/file-input.ts');
    expect(peca).toContain('<vc-button');
    expect(peca).not.toContain('class="vc-btn');
  });
});

describe('a barra superior do canal', () => {
  it('tudo nela tem a mesma altura', () => {
    // Tres alturas na mesma linha — 27, 36 e 40 — e tres topos. O botao do
    // huddle nao declarava altura: 27px eram o texto mais um padding de
    // 0.25rem, que nao e token de nada.
    const huddle = leia('apps/web/src/app/layout/huddle-control.ts');
    // Os botoes de dentro da sessao sairam deste seletor: sao vc-button.
    // Ficam o gatilho e o fechar, que sao mesmo desta barra.
    const regra = huddle.slice(huddle.indexOf('.huddle__toggle, .huddle__close'));
    expect(regra.slice(0, regra.indexOf('}'))).toMatch(
      /height:\s*var\(--vc-control-height-sm\)/,
    );
    expect(regra.slice(0, regra.indexOf('}'))).not.toContain('0.25rem');

    // E a busca usa a altura da barra, nao a de um formulario.
    const shell = leia('apps/web/src/app/layout/shell-search.html');
    const busca = shell.slice(shell.indexOf('controlId="vc-search"'));
    expect(busca.slice(0, busca.indexOf('/>'))).toContain('size="sm"');
  });

  it('a altura compacta vem depois da padrao, ou nao vale', () => {
    // As duas regras tem a mesma especificidade: posta antes, a compacta era
    // aplicada no elemento e ignorada na tela — a classe aparecia no HTML sem
    // mudar coisa nenhuma.
    const global = leia('apps/web/src/styles.scss');
    expect(global.indexOf('.vc-field__control--sm {')).toBeGreaterThan(
      global.indexOf('.vc-field__control {'),
    );
    const campo = leia('apps/web/src/app/shared/ui/input/input.ts');
    expect(campo).toContain(`[class.vc-field__control--sm]="size() === 'sm'"`);
  });
});

describe('o painel de incidente', () => {
  const fonte = leia('apps/web/src/app/features/chat/incident-banner/incident-banner.ts');

  it('usa os botoes e os campos do sistema, em vez dos seus', () => {
    // O painel refazia o botao a mao: 2rem de altura, que nao e nenhuma das
    // duas do sistema, borda e fundo proprios, e um fallback para
    // --vc-radius-sm, que existe. Os campos nem isso: input e select herdavam
    // so a fonte e a cor, e saiam como caixas cruas do navegador.
    expect(fonte).not.toMatch(/<button[\s>]/);
    expect(fonte).not.toMatch(/<input[\s>]/);
    expect(fonte).not.toMatch(/<select[\s>]/);
    expect(fonte).toContain('<vc-button');
    expect(fonte).toContain('<vc-input');
    expect(fonte).toContain('<vc-select');

    // E o estilo deixou de redefinir o que a peca ja traz.
    const estilo = fonte.slice(fonte.indexOf('styles: `'));
    expect(estilo).not.toMatch(/^\s*button \{/m);
    expect(estilo).not.toContain('min-height: 2rem');
    expect(estilo).not.toContain('--vc-radius-sm, 0.4rem');
  });

  it('o teste ainda alcanca o campo, e nao o embrulho', () => {
    // data-testid no host de uma peca para no embrulho, e o fill() do E2E nao
    // acha nada editavel: os tres campos passam o seu adiante com testId.
    for (const alvo of ['incident-title', 'incident-severity-input', 'incident-note']) {
      expect(fonte, alvo).toContain(`testId="${alvo}"`);
      expect(fonte, alvo).not.toContain(`data-testid="${alvo}"`);
    }
    const campo = leia('apps/web/src/app/shared/ui/input/input.ts');
    expect(campo).toContain('[attr.data-testid]="testId() || null"');
  });

  it('os passos e a linha do tempo nao saem colados', () => {
    // Spans nus num <li>, e span e inline: o nome do passo, o seu estado e o
    // aviso de falha viravam uma palavra so — o mesmo defeito do Diagnostico.
    expect(fonte).toContain('class="incident__step"');
    expect(fonte).toContain('class="incident__event"');
    expect(fonte).not.toMatch(/<span>\{\{ stepLabel/);
    expect(fonte).not.toMatch(/<span>\{\{ item\.kind/);
    // Um passo que falhou nao le igual a um que correu.
    expect(fonte).toMatch(/\.incident__failed \{[^}]*--vc-danger/s);
  });
});

describe('uma caixa de marcar nao e um campo de texto', () => {
  const PASTA = 'apps/web/src/app/features/admin';
  const admin = leia(`${PASTA}/admin-shared.scss`);

  it('as regras de campo do admin deixam o checkbox em paz', () => {
    // Dar altura de controle a "input" pega o checkbox junto: a caixa saia com
    // 16px de largura por 40 de altura, esticada, com borda e fundo de campo
    // em volta. Eram quatro formas de caixa em 24 paginas — 16x16, 16x40,
    // 18x18 — conforme a regra que alcancava cada uma.
    for (const regra of ['.admin-filters__field input', '.admin-form input']) {
      for (const linha of admin.split('\n')) {
        if (!linha.trimStart().startsWith(regra)) continue;
        expect(linha, regra).toContain(":not([type='checkbox'])");
        expect(linha, regra).toContain(":not([type='radio'])");
      }
    }

    // E o registro de plugins nao redefine o tamanho por conta.
    const registro = leia(`${PASTA}/admin-plugin-registry.scss`);
    const grant = registro.slice(registro.indexOf('.registry__grant input {'));
    expect(grant.slice(0, grant.indexOf('}'))).not.toMatch(/width|height/);
  });

  it('a saude do workspace se le linha a linha', () => {
    // Tres <span> sem classe num <li>, e span e inline: o nome, o resultado e
    // a explicacao saiam colados — "email.configuredIgnoradoDesligado por
    // configuracao" —, na tela que se abre quando algo esta errado.
    const html = leia(`${PASTA}/admin-diagnostics.page.html`);
    expect(html).toContain('<ul class="diag__checks">');
    expect(html).toContain('[attr.data-status]="check.status"');
    expect(html).not.toMatch(/<span>\{\{ check\.code \}\}<\/span>/);

    // Um resultado que pede acao nao le igual a um que nao pede.
    expect(admin).toMatch(/\.diag__check\[data-status='Fail'\] \.diag__status \{[^}]*--vc-danger/);
    expect(admin).toMatch(/\.diag__check\[data-status='Warn'\] \.diag__status \{[^}]*--vc-warning/);
  });
});

describe('a navegacao do admin', () => {
  const PASTA = 'apps/web/src/app/features/admin';

  it('cada destino mora numa secao', () => {
    // Vinte e tres destinos numa lista corrida: ninguem varre vinte e tres
    // rotulos, le-se do primeiro ao que se procura. E a ordem era de chegada —
    // os cinco de IA no fim, Marca entre Desenvolvedores e Armazenamento.
    const perms = leia(`${PASTA}/admin-permissions.ts`);
    // So a lista de destinos: a dos grupos tem a mesma forma, e e logo acima.
    const lista = perms.slice(
      perms.indexOf('export const ADMIN_NAV:'),
      perms.indexOf('export function hasAdminDashboard'),
    );
    const itens = lista.match(/\{ id: '[^']+', label: [^}]*\}/g) ?? [];
    expect(itens.length).toBe(24);
    for (const item of itens) {
      expect(item).toMatch(/group: '(workspace|security|ai|integrations|system)'/);
    }

    const html = leia(`${PASTA}/admin-shell.page.html`);
    expect(html).toContain('admin-shell__nav-group-label');
    expect(html).toContain('role="group"');
    expect(html).toContain('[attr.aria-labelledby]="\'admin-nav-\' + grupo.id"');
  });

  it('a marca e o caminho de volta nao rolam com a lista', () => {
    // Com a lista passando da tela, rolar ate o fim levava embora o unico
    // caminho de volta ao chat.
    const scss = leia(`${PASTA}/admin-shell.page.scss`);
    const barra = scss.slice(scss.indexOf('.admin-shell__sidebar {'), scss.indexOf('.admin-shell__masthead'));
    expect(barra).toMatch(/overflow:\s*hidden/);

    const nav = scss.slice(scss.indexOf('.admin-shell__nav {'), scss.indexOf('.admin-shell__nav-group {'));
    expect(nav).toMatch(/overflow-y:\s*auto/);

    const html = leia(`${PASTA}/admin-shell.page.html`);
    const antesDaNav = html.slice(0, html.indexOf('<nav'));
    expect(antesDaNav).toContain('admin-shell__masthead');
    expect(antesDaNav).toContain('admin-shell__back');
  });

  it('o prompt do bot se le na tela em que ele e aprovado', () => {
    // O texto que diz o que o bot vai fazer vinha sem rotulo, em .admin-note —
    // a cor que o admin usa para "nao ha nada aqui" — e com as quebras de
    // linha achatadas num paragrafo so.
    const html = leia(`${PASTA}/admin-ai-bots.page.html`);
    const revisao = html.slice(html.indexOf('ai-bot-step-review'));
    expect(revisao).toContain('<pre class="admin-review__prompt">{{ draft().systemPrompt }}</pre>');
    expect(revisao).not.toMatch(/admin-note[^>]*>\{\{ draft\(\)\.systemPrompt/);

    const admin = leia(`${PASTA}/admin-shared.scss`);
    const bloco = admin.slice(admin.indexOf('.admin-review__prompt {'));
    expect(bloco).toMatch(/white-space:\s*pre-wrap/);
    expect(bloco).toMatch(/color:\s*var\(--vc-ink\)/);
  });
});

describe('o admin nao cresce sem limite', () => {
  const admin = leia('apps/web/src/app/features/admin/admin-shared.scss');
  const PASTA = 'apps/web/src/app/features/admin';
  const paginas = readdirSync(join(RAIZ, PASTA)).filter((n) => n.endsWith('.html'));

  it('a tabela de uma lista rola dentro de si, com o cabecalho grudado', () => {
    // O Registro de auditoria carrega 80 eventos e tinha 3242px: quatro telas,
    // com os filtros fora de alcance de quem lia a ultima linha. O thead ja se
    // declarava sticky e nunca grudou — sem um contentor que role na vertical
    // nao ha do que grudar.
    /* As regras mudaram-se para _controls.scss, com .vc-table no mesmo
       seletor: uma tabela so no produto inteiro. */
    const controles = semComentarios(leia('apps/web/src/styles/_controls.scss'));
    const rolagem = controles.slice(controles.indexOf('.admin-table-wrap--scroll {'));
    expect(rolagem).toMatch(/overflow-y:\s*auto/);
    expect(rolagem).toMatch(/max-block-size:\s*var\(--vc-table-max-height/);
    expect(controles.slice(controles.indexOf('.admin-table thead {'))).toMatch(/position:\s*sticky/);

    // Toda tabela do admin cresce com os dados do tenant, nao so a auditoria.
    for (const nome of paginas) {
      expect(leia(`${PASTA}/${nome}`), nome).not.toContain('class="admin-table-wrap"');
    }
  });

  it('o portal de desenvolvedores cabe em pedacos', () => {
    // Nove assuntos, do primeiro passo ao changelog, numa rolagem de 1903px.
    const html = leia(`${PASTA}/admin-developer.page.html`);
    expect(html).toContain('<vc-tabs');
    expect(html.match(/role="tabpanel"/g)?.length).toBe(4);
    // Escondido com [hidden], o que a pessoa digitou no explorador sobrevive a
    // uma ida a aba ao lado; com @if, o campo sai do DOM e leva o texto junto.
    expect(html).not.toMatch(/@if \(aba\(\)/);
    expect(html.match(/\[hidden\]="aba\(\) !==/g)?.length).toBe(4);
  });

  it('nenhum cabecalho do admin pula um nivel', () => {
    // O vazio de pagina inteira nasceu h3, para viver dentro de um painel que
    // ja tem o seu h2. Sozinho embaixo do h1 da pagina, pulava um nivel: SCIM,
    // Quarentena e Skills de bots iam de h1 para h3 sem nada no meio.
    const comp = leia('apps/web/src/app/shared/ui/empty-state/empty-state.ts');
    expect(comp).toMatch(/readonly level = input<2 \| 3>\(3\)/);
    expect(comp).toContain('<h2>{{ title() }}</h2>');

    for (const nome of paginas) {
      const fonte = leia(`${PASTA}/${nome}`);
      // Tanto a tag que se fecha sozinha quanto a que embrulha um link.
      for (const tag of fonte.match(/<vc-empty-state[\s\S]*?(?:\/>|>)/g) ?? []) {
        // Inline nao e cabecalho nenhum: e uma nota no lugar da lista.
        if (tag.includes('[inline]')) continue;
        expect(tag, nome).toContain('[level]="2"');
      }
      expect(fonte, nome).not.toContain('<h3 class="admin-section"');
    }
  });
});

describe('o admin, por dentro', () => {
  const paginas = [
    'admin-ai-bots.page.html', 'admin-ai-knowledge.page.html', 'admin-ai-skills.page.html',
    'admin-bot-audit.page.html', 'admin-branding.page.html', 'admin-capacity.page.html',
    'admin-chat-backup.page.html', 'admin-connectors.page.html', 'admin-developer.page.html',
    'admin-mcp.page.html', 'admin-members.page.html', 'admin-plugin-registry.html',
    'admin-plugins.page.html', 'admin-quarantine.page.html', 'admin-scim.page.html',
    'admin-settings.page.html', 'admin-storage.page.html', 'admin-import.page.html',
  ];
  const leiaPagina = (nome: string) => leia(`apps/web/src/app/features/admin/${nome}`);

  it('nao repete no aria-label o rotulo que ja esta na tela', () => {
    // Um label que envolve o campo ja o nomeia. Com o mesmo texto tambem no
    // aria-label, o leitor de tela anuncia o nome duas vezes seguidas. Eram
    // dezesseis campos assim.
    for (const nome of paginas) {
      const fonte = leiaPagina(nome);
      for (const bloco of fonte.matchAll(
        /<label[^>]*>\s*(?:<span>)?\s*\{\{\s*(ui\.\w+)[^}]*\}\}[\s\S]{0,400}?<(?:input|select|textarea)\b([^>]*)>/g,
      )) {
        const [, rotulo, atributos] = bloco;
        expect(atributos, `${nome}: ${rotulo}`).not.toContain(`aria-label]="${rotulo}"`);
      }
    }
  });

  it('nao tem campo nenhum por vestir', () => {
    // A aparencia do .admin-form valia so para o textarea, e a dos filtros so
    // para input e select: nove campos e cinco textarea apareciam como caixas
    // cruas do navegador no meio de campos vestidos. Esse era o defeito
    // enquanto a aparencia morava num seletor; morando na peca, o que ha a
    // guardar e que nao sobrou campo cru -- nenhum seletor pode esquecer-se
    // de um campo que nao existe.
    // A pasta toda, nao a lista acima: um template novo com um campo cru
    // tem de fazer este teste falhar sem ninguem se lembrar de o inscrever.
    const todas = readdirSync(join(RAIZ, 'apps/web/src/app/features/admin')).filter((n) =>
      n.endsWith('.html'),
    );
    const crus: string[] = [];
    for (const nome of todas) {
      const fonte = leiaPagina(nome);
      for (const m of fonte.matchAll(/<(input|select|textarea)\b[\s\S]{0,260}?>/g)) {
        if (m[1] === 'input' && /type="(checkbox|radio)"/.test(m[0])) continue;
        crus.push(`${nome}: ${m[0].split('\n')[0].slice(0, 46)}`);
      }
    }
    expect(crus).toEqual([]);
  });

  it('nao deixa um botao esticar pela coluna', () => {
    // Num grid de uma coluna o botao ia ate a borda: 992px para "Re-encriptar
    // para versao ativa". A largura vem do rotulo.
    const admin = leia('apps/web/src/app/features/admin/admin-shared.scss');
    const botao = admin.match(/^\.admin-btn \{[^}]*\}/ms);
    expect(botao).toBeTruthy();
    expect(botao![0]).toContain('justify-self: start');
  });

  it('diz o vazio com o componente, nao com um paragrafo solto', () => {
    // Catorze paginas anunciavam "desligado nesta instalacao" num <p> cinza
    // encostado no canto. O vc-empty-state ja existia, usado em catorze
    // arquivos do chat e em nenhum do admin.
    for (const nome of paginas) {
      const fonte = leiaPagina(nome);
      for (const bloco of fonte.matchAll(/@else if \((?:disabled|denied)\(\)\) \{\s*\n\s*([^\n]+)/g)) {
        expect(bloco[1], nome).not.toContain('<p class="admin-empty"');
      }
    }
  });

  it('separa as Configuracoes em abas sem tirar campo do envio', () => {
    // Eram 56 campos numa rolagem de 4991px. As secoes somem com [hidden]:
    // com @if sairiam do DOM, e um campo fora do DOM nao entra no FormData —
    // salvar uma aba apagaria o que estivesse nas outras.
    const pagina = leiaPagina('admin-settings.page.html');
    expect(pagina).toContain('<vc-tabs');
    const paineis = [...pagina.matchAll(/<section class="settings__section"([^>]*)>/g)];
    expect(paineis.length).toBeGreaterThanOrEqual(5);
    for (const [, atributos] of paineis) {
      expect(atributos).toContain('[hidden]="aba() !==');
      expect(atributos).toContain('role="tabpanel"');
    }
    expect(pagina).not.toMatch(/@if \(aba\(\)/);
  });
});

describe('as sete ferramentas da barra lateral', () => {
  const PAINEIS = [
    'features/chat/inbox-panel/inbox-panel.ts',
    'features/chat/saved-panel/saved-panel.ts',
    'features/chat/followed-threads-panel/followed-threads-panel.ts',
    'features/chat/commitment-panel/commitment-panel.ts',
    'features/chat/task-panel/task-panel.ts',
    'features/chat/form-panel/form-panel.ts',
    'features/chat/knowledge-panel/knowledge-panel.ts',
  ].map((rel) => `apps/web/src/app/${rel}`);

  /* So o bloco styles: do componente. Lido inteiro, o arquivo traz o template
     junto, e um <li> com <button> dentro conta como "regra" que veste os dois. */
  const soOsEstilos = (rel: string) => {
    const fonte = leia(rel);
    const i = fonte.indexOf('styles: `');
    return i < 0 ? '' : semComentarios(fonte.slice(i));
  };

  it('nao veste um campo e um botao com a mesma regra', () => {
    // A doenca que os sete tinham em comum: uma regra que listava
    // input/select/textarea E button junta, dando a todos a mesma borda, o
    // mesmo raio e a mesma altura. O resultado era um select de 32px com cara
    // de botao pequeno, e um botao "Nova colecao" com cara de campo vazio.
    const culpados: string[] = [];
    for (const rel of PAINEIS) {
      const css = soOsEstilos(rel);
      for (const seletor of css.match(/^[^{}]+\{/gm) ?? []) {
        const temCampo = /\b(input|select|textarea)\b/.test(seletor);
        const temBotao = /\bbutton\b/.test(seletor);
        if (temCampo && temBotao) culpados.push(`${rel}: ${seletor.trim()}`);
      }
    }
    expect(culpados).toEqual([]);
  });

  it('usa o select do sistema nos filtros, e nao a tag crua', () => {
    // Os sete filtros destes painéis eram <select> solto com aria-label.
    const crus: string[] = [];
    for (const rel of PAINEIS) {
      const fonte = leia(rel);
      const template = fonte.slice(fonte.indexOf('template: `'), fonte.indexOf('styles: `'));
      if (/<select[\s>]/.test(template)) crus.push(rel);
    }
    expect(crus).toEqual([]);
  });

  it('nao escreve uma altura de controle fora da escala', () => {
    // 26, 28, 32 e 34px apareciam nestes painéis, cada um escrito a mao.
    const fora: string[] = [];
    for (const rel of PAINEIS) {
      const css = soOsEstilos(rel);
      for (const linha of css.split('\n')) {
        if (!/(?:^|[^-])\b(?:min-)?(?:height|block-size)\s*:/.test(linha)) continue;
        /* O que se procura e um numero de pixels escrito a mao. Uma altura
           relativa ao pai, ou o token, nao sao disso. */
        if (/var\(--vc-|%|auto|inherit|fit-content|\b0\b/.test(linha)) continue;
        fora.push(`${rel}: ${linha.trim()}`);
      }
    }
    expect(fora).toEqual([]);
  });
});

describe('a acao que mora numa linha de lista', () => {
  it('e uma peca do sistema, e nao um botao de cada painel', () => {
    // .vc-row-action nasceu porque cinco painéis tinham cada um a sua versao
    // do botao "Marcar lido" / "Abrir origem" / "Remover".
    const css = semComentarios(leia('apps/web/src/styles.scss'));
    expect(css).toMatch(/\.vc-row-action \{/);
    expect(css).toMatch(/\.vc-row-action--danger:hover/);
  });

  it('tem alvo de clique de uma linha de densidade', () => {
    const css = semComentarios(leia('apps/web/src/styles.scss'));
    const regra = css.slice(css.indexOf('.vc-row-action {'));
    expect(regra.slice(0, regra.indexOf('}'))).toContain('min-height: var(--vc-density-row)');
  });
});

describe('a variante compacta', () => {
  it('existe nas tres pecas de formulario, e sempre depois da regra base', () => {
    // A mesma especificidade: posta antes, a altura compacta era aplicada e
    // ignorada, e a classe aparecia no elemento sem mudar nada.
    for (const [rel, classe] of [
      ['apps/web/src/styles.scss', '.vc-field__control--sm'],
      ['apps/web/src/app/shared/ui/button/button.ts', '.vc-btn--sm'],
    ] as const) {
      const css = semComentarios(leia(rel));
      const base = css.indexOf(classe.replace('--sm', '') + ' {');
      const compacta = css.indexOf(classe + ' {');
      expect(compacta).toBeGreaterThan(-1);
      expect(compacta).toBeGreaterThan(base);
    }
  });

  it('e a que o campo, o select e o botao aceitam', () => {
    for (const peca of ['input/input', 'select/select', 'button/button']) {
      const fonte = leia(`apps/web/src/app/shared/ui/${peca}.ts`);
      expect(fonte).toContain("readonly size = input<'md' | 'sm'>('md');");
    }
  });
});

describe('as alturas de controle do app inteiro', () => {
  it('nao reescrevem a mao um valor que ja e token', () => {
    // 2.5rem e exatamente --vc-control-height; 2.25rem e --vc-control-height-sm.
    // Escritos a mao, ficam livres para se separar da escala no dia em que
    // alguem a mude e nao pense naquele arquivo. Eram quinze lugares.
    const culpados: string[] = [];
    for (const { rel, texto } of todosOsEstilos()) {
      for (const linha of semComentarios(texto).split('\n')) {
        const m = /(?:^|[^-\w])(?:min-|max-)?(?:height|block-size)\s*:\s*(2\.5rem|2\.25rem)\s*;/.exec(linha);
        if (m) culpados.push(`${rel}: ${linha.trim()}`);
      }
    }
    expect(culpados).toEqual([]);
  });
});

describe('a tabela', () => {
  it('tem uma definicao so, com as duas classes no mesmo seletor', () => {
    // .vc-table e .admin-table eram duas definicoes quase iguais da mesma
    // coisa, e so a do admin tinha thead pegajoso, zebra e realce.
    const admin = semComentarios(leia('apps/web/src/app/features/admin/admin-shared.scss'));
    expect(admin).not.toMatch(/^\.admin-table\b/m);
    const controles = semComentarios(leia('apps/web/src/styles/_controls.scss'));
    for (const regra of ['thead', 'tbody tr:hover', 'tbody tr:nth-child(even)']) {
      expect(controles).toContain(`.vc-table ${regra}`);
      expect(controles).toContain(`.admin-table ${regra}`);
    }
  });
});

describe('a lingua em que o app e escrito', () => {
  const fonte = leia('apps/web/src/app/core/i18n/strings.ts');
  const textos = [...fonte.matchAll(/\w+:\s*\$localize`:@@([\w.]+):([^`]*)`/g)].map((m) => ({
    chave: m[1],
    texto: m[2],
  }));

  it('nao mistura ingles no meio de uma frase em portugues', () => {
    // "Novo channel" ficou meses na barra lateral. Nos outros nove locales
    // estava certo: a lingua-fonte e a que ninguem revê.
    const remendos = /\b(channel|channels|new|delete|cancel|save|settings|search|loading|error|preview)\b/i;
    const portugues = /[áàâãéêíóôõúç]|\b(o|a|os|as|um|uma|de|do|da|no|na|para|com|que)\b/i;
    const misturados = textos
      .filter(({ chave }) => !chave.startsWith('admin.preview'))
      .filter(({ texto }) => remendos.test(texto) && portugues.test(texto))
      .map(({ chave, texto }) => `${chave}: ${texto}`);
    expect(misturados).toEqual([]);
  });

  it('chama a mesma coisa pelo mesmo nome', () => {
    // Sete chaves diziam "Prévia" e quatro diziam "preview".
    const comPreview = textos.filter(({ texto }) => /\bpreview\b/i.test(texto));
    // So o admin fala de ambiente de preview, que e outra coisa.
    expect(comPreview.map(({ chave }) => chave).filter((c) => !c.startsWith('admin.'))).toEqual([]);
  });
});

describe('os blocos de um painel', () => {
  const PAINEIS = [
    'apps/web/src/app/features/chat/knowledge-panel/knowledge-panel.ts',
    'apps/web/src/app/features/chat/form-panel/form-panel.ts',
  ];

  it('anunciam-se todos, ou nenhum', () => {
    // Um bloco de conteudo ganha uma moldura. Com titulo, a moldura diz
    // "isto e uma parte"; sem ele, diz so "isto esta dentro de uma caixa",
    // e a coluna passa a ter duas gramaticas. No painel de Conhecimento,
    // seis blocos tinham h3 e o setimo — o editor da pagina — nao tinha.
    const semTitulo: string[] = [];
    for (const rel of PAINEIS) {
      // Tambem os de template: um <!-- --> entre a <section> e o <h3> nao
      // e conteudo, e sem o tirar o teste acusava o proprio comentario que
      // explica a correcao.
      const fonte = semComentarios(leia(rel)).replace(/<!--[\s\S]*?-->/g, '');
      // Cada abertura de bloco, e o que vem logo a seguir.
      for (const m of fonte.matchAll(/<(section|fieldset) class="[a-z-]+__bloco"[^>]*>\s*([^]{0,120})/g)) {
        const depois = m[2];
        if (!/<h[1-6]>|<legend>/.test(depois)) {
          semTitulo.push(`${rel.split('/').pop()}: ${depois.trim().slice(0, 60)}`);
        }
      }
    }
    expect(semTitulo).toEqual([]);
  });
});

describe('as datas que o produto mostra', () => {
  it('nunca saem em cru para a tela', () => {
    // No painel de Conhecimento, a lista de versoes lia-se
    // "2026-12-16T17:01:04.88821+00:00". As outras onze datas do app ja
    // passavam por date:'short' ou por formatLocaleDate; esta nao.
    const CAMPOS = /\b(createdAt|updatedAt|expiresAt|lastUsedAt|occurredAt|startedAt|revokedAt|publishedAt)\b/;
    const cruas: string[] = [];
    for (const { rel, texto } of todosOsTemplates()) {
      for (const m of semComentarios(texto).matchAll(/\{\{([^}]*)\}\}/g)) {
        const dentro = m[1];
        if (!CAMPOS.test(dentro)) continue;
        // Formatado por pipe, ou por uma funcao que o componente chama.
        if (/\|\s*date|format|Label|\(/.test(dentro)) continue;
        cruas.push(`${rel.split('/').pop()}: {{${dentro.trim()}}}`);
      }
    }
    expect(cruas).toEqual([]);
  });
});

describe('as confirmacoes que o produto pede', () => {
  it('nao sao caixas do sistema operativo', () => {
    // window.confirm desenha uma caixa do navegador: tipografia do sistema,
    // botoes na lingua do sistema, nenhuma relacao com a pagina por baixo.
    // O app ja tinha vc-modal, e so a pagina de design-system o usava.
    const usos: string[] = [];
    for (const { rel, texto } of todosOsTemplates()) {
      const limpo = semComentarios(texto).replace(/<!--[\s\S]*?-->/g, '');
      if (/\bwindow\.(confirm|alert|prompt)\s*\(/.test(limpo)) {
        usos.push(rel.split('/').pop() ?? rel);
      }
    }
    expect(usos).toEqual([]);
  });
});

describe('a doenca comum, no app inteiro', () => {
  /* O teste de cima cobria os sete paineis da barra lateral — os unicos
     lugares onde eu ja tinha visto isto. A pagina de compliance tinha a
     mesma coisa, com outras propriedades, e passou meses ali:

       button, input, select, textarea { font: inherit; max-width: 100%; }
       input, select, textarea, button { min-height: var(--vc-control-height); }

     Agora a varredura e do app todo. */

  /* O que caracteriza a doenca: vestir os dois com a mesma aparencia ou a
     mesma altura fixa. font: inherit, min-width de alvo e o estado disabled
     sao resets legitimos, e vivem no global de proposito. */
  const APARENCIA = /(^|;)\s*(border|border-radius|background|padding|height|min-height|block-size)\s*:/;
  const CAMPO = /(^|[\s,>])(input|textarea|select)([\s,:[]|$)/;
  const BOTAO = /(^|[\s,>])button([\s,:[]|$)/;

  it('nao existe fora dos resets globais', () => {
    const doentes: string[] = [];
    for (const { rel, texto } of todosOsEstilos()) {
      /* styles.scss e onde um reset de elemento deve morar: e o unico
         ficheiro sem encapsulamento, e por isso o unico que alcanca os
         componentes filhos em vez de os deixar nus. */
      if (rel.endsWith('src/styles.scss')) continue;
      const limpo = semComentarios(texto);
      for (const m of limpo.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
        const sel = m[1].replace(/\s+/g, ' ').trim();
        const corpo = m[2];
        if (sel.startsWith('@') || sel.length > 240 || !corpo.trim()) continue;
        if (CAMPO.test(sel) && BOTAO.test(sel) && APARENCIA.test(corpo)) {
          doentes.push(`${rel.split('/').pop()}: ${sel.slice(0, 70)}`);
        }
      }
    }
    expect(doentes).toEqual([]);
  });
});

describe('o estilo que mora num template', () => {
  it('nao existe: um <style> ali vale para o app inteiro', () => {
    /* Quatro templates do admin traziam um bloco <style> no fim — 375 linhas
       ao todo. Um <style> dentro de um template HTML nao e encapsulado: o
       Angular deixa-o ir para o documento, e .stat, .meta, .health e
       .settings__block passavam a valer em todo o lado, nao na pagina que as
       escreveu. E o oposto exato do problema do compliance, onde regras
       encapsuladas nao alcancavam quem precisava delas.

       O estilo de um componente vive no seu styles:/styleUrl, onde o
       encapsulamento o prende a quem o escreveu. */
    const culpados = todosOsTemplates()
      .filter(({ rel }) => rel.endsWith('.html'))
      .filter(({ texto }) => /<style[\s>]/.test(texto))
      .map(({ rel }) => rel.split('/').pop());
    expect(culpados).toEqual([]);
  });
});

describe('o controle refeito a mao', () => {
  /* A peca (vc-button, vc-input, vc-select, vc-textarea) ja da altura,
     borda, raio e fundo. Uma regra que apanha `input`, `textarea`, `select`
     ou `button` como ELEMENTO e lhes da borda E fundo E uma altura ou raio
     esta a refazer a peca inteira num canto -- e a ganhar-lhe por
     especificidade, como a copia de .vc-row-action que vivia em tres
     paineis e lhes punha borda onde o resto do app nao tem.

     Isto nao apanha `.menu button { padding; }`: uma linha de menu que e um
     <button> nao e um botao de acao, e desenha-se como linha.

     A lista abaixo chegou a ter vinte e um nomes e esta vazia. Ficou assim
     por engano nenhum: cada entrada saiu com a sua migracao, e a ultima --
     admin-shared.scss, cerca de quarenta campos em doze templates -- saiu
     com esta. Vazia ela vale mais do que valia cheia: qualquer regra nova
     que refaca uma peca faz este teste falhar, sem ter onde se inscrever.
     Quem precisar mesmo de um desenho que a peca nao cobre marca-o no
     proprio codigo com um comentario `nao-peca:` que diga porque -- e a
     justificacao fica ao lado do que ela justifica, nao numa lista aqui. */
  const POR_MIGRAR: string[] = [];

  it('nao aparece num ficheiro fora da lista por migrar', () => {
    const ALVO = /(^|[\s>+~])(input|textarea|select|button)(\s*[:[]|\s*$)/;
    /* `border: 0` e `border: none` zeram a borda: sao o contrario de a dar,
       e uma regra que o faz nao esta a refazer a peca. Sem isto a varredura
       apanhava menus de linhas, que nao tem borda nenhuma. */
    const tem = (corpo: string, prop: string) => {
      const m = new RegExp(`(^|;)\\s*${prop}\\s*:([^;]*)`).exec(corpo);
      if (!m) return false;
      if (prop === 'border' && /^\s*(0\w*|none)\s*$/.test(m[2])) return false;
      return true;
    };
    const achados = new Set<string>();
    for (const { rel, texto } of todosOsEstilos()) {
      if (rel.endsWith('src/styles.scss') || rel.includes('/shared/ui/')) continue;
      const limpo = semComentariosMarcando(texto);
      for (const m of limpo.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
        const corpo = m[2];
        if (m[1].includes('NAOPECA')) continue;
        if (!(tem(corpo, 'border') && tem(corpo, 'background'))) continue;
        if (!(tem(corpo, 'border-radius') || tem(corpo, 'min-height') || tem(corpo, 'height'))) continue;
        if (m[1].split(',').some((parte) => ALVO.test(parte.trim()))) {
          achados.add(rel.split('/').pop()!);
          break;
        }
      }
    }
    const novos = [...achados].filter((f) => !POR_MIGRAR.includes(f)).sort();
    expect(novos).toEqual([]);
  });

  it('a lista por migrar nao tem nomes a mais', () => {
    // Migrado um ficheiro, o seu nome sai daqui: a lista nao guarda mortos.
    const ALVO = /(^|[\s>+~])(input|textarea|select|button)(\s*[:[]|\s*$)/;
    /* `border: 0` e `border: none` zeram a borda: sao o contrario de a dar,
       e uma regra que o faz nao esta a refazer a peca. Sem isto a varredura
       apanhava menus de linhas, que nao tem borda nenhuma. */
    const tem = (corpo: string, prop: string) => {
      const m = new RegExp(`(^|;)\\s*${prop}\\s*:([^;]*)`).exec(corpo);
      if (!m) return false;
      if (prop === 'border' && /^\s*(0\w*|none)\s*$/.test(m[2])) return false;
      return true;
    };
    const achados = new Set<string>();
    for (const { rel, texto } of todosOsEstilos()) {
      if (rel.endsWith('src/styles.scss') || rel.includes('/shared/ui/')) continue;
      const limpo = semComentariosMarcando(texto);
      for (const m of limpo.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
        const corpo = m[2];
        if (m[1].includes('NAOPECA')) continue;
        if (!(tem(corpo, 'border') && tem(corpo, 'background'))) continue;
        if (!(tem(corpo, 'border-radius') || tem(corpo, 'min-height') || tem(corpo, 'height'))) continue;
        if (m[1].split(',').some((parte) => ALVO.test(parte.trim()))) {
          achados.add(rel.split('/').pop()!);
          break;
        }
      }
    }
    expect(POR_MIGRAR.filter((f) => !achados.has(f))).toEqual([]);
  });
});

describe('o Escape que nao tinha nada para fechar', () => {
  it('deixa o foco onde esta, a nao ser que seja um campo de texto', () => {
    const shell = leia('apps/web/src/app/layout/shell.page.ts');
    const bloco = shell.slice(shell.indexOf("if (event.key === 'Escape'"));
    const ateAoFim = bloco.slice(0, bloco.indexOf('const shortcut ='));

    // O blur existe -- e o Escape que larga um campo de texto, que e o que
    // faz quem esta a escrever e desiste.
    expect(ateAoFim).toContain('blur?.()');

    // Mas so la: chegar ao fim da cadeia quer dizer que nenhum painel estava
    // aberto, e largar o foco de um botao manda-o para o <body>. Quem navega
    // pelo teclado perde o lugar e recomeca a tabulacao do topo da pagina.
    const antesDoBlur = ateAoFim.slice(0, ateAoFim.indexOf('blur?.()'));
    const guarda = antesDoBlur.lastIndexOf('if (isEditableTarget(');
    expect(guarda, 'o blur do Escape precisa da guarda de campo de texto').toBeGreaterThan(-1);
    // E a guarda tem de ser a ultima chave aberta antes dele, nao uma de outro ramo.
    expect(antesDoBlur.slice(guarda)).not.toContain('}');
  });
});
