import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/* A terceira coluna mostra um painel de cada vez, e quem o pede por ultimo tem
   de ganhar. Tres coisas quebravam isso, e nenhuma dava erro nenhum: o botao
   simplesmente nao fazia nada, que e a pior forma de falhar.

   1. Os Detalhes do canal vivem num signal do shell, nao num store. Os dez
      metodos do nav-shortcuts fecham os outros nove a mao, um por um, e
      esqueciam-se sempre deste -- nao o alcancam. Com os Detalhes abertos,
      clicar em Conhecimento, Tarefas ou Formularios na barra lateral nao
      mudava nada: a cadeia de @else if poe os Detalhes primeiro. Pior, a
      regra que la estava mandava FECHAR o Conhecimento sempre que houvesse
      "outro aberto", o contrario do que o utilizador acabara de pedir.

   2. Ao estreitar a janela, a barra lateral colapsava e o painel de contexto
      nao: num ecra de 320px ele fica com a largura toda e por cima do veu da
      barra lateral. Abria-se o menu e o que aparecia eram os Detalhes do
      canal, com a conversa escondida atras.

   3. A seccao dizia "Conversas" a quem olha e "Canais" a quem ouve a pagina.

   O shell-context e o unico sitio que ve o signal do shell e os stores todos,
   e por isso e la que a primeira se resolve. */

const leia = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf8').replace(/\r\n/g, '\n');

describe('a terceira coluna obedece a quem clicou por ultimo', () => {
  it('abrir uma ferramenta fecha os Detalhes do canal', () => {
    const fonte = leia('shell-context.ts');
    const efeito = fonte.slice(fonte.indexOf('constructor()'), fonte.indexOf('async onUnpin'));

    expect(efeito).toContain('ferramentaAberta');
    expect(efeito).toContain('this.membersClose.emit()');

    // Todos os painéis de ferramenta contam, não só a Caixa de entrada.
    for (const store of [
      'threads.open()',
      'inbox.panelOpen()',
      'saved.panelOpen()',
      'followed.panelOpen()',
      'pins.panelOpen()',
      'commitments.panelOpen()',
      'tasks.panelOpen()',
      'forms.panelOpen()',
      'prefs.panelOpen()',
      'knowledge.panelOpen()',
    ]) {
      expect(efeito, `${store} tem de contar como ferramenta aberta`).toContain(store);
    }

    // E o Conhecimento já não é fechado por haver outro painel aberto.
    expect(efeito).not.toContain('this.knowledge.closePanel()');
  });

  it('estreitar a janela fecha o painel de contexto', () => {
    const fonte = leia('shell.page.ts');
    const bind = fonte.slice(fonte.indexOf('private bindNarrowViewport'));
    const ramoEstreito = bind.slice(bind.indexOf('if (narrow) {'), bind.indexOf('} else if (wasNarrow)'));

    expect(ramoEstreito).toContain('this.closeContextPanels()');
  });
});

describe('a seccao tem um nome so', () => {
  it('o rotulo que se le e o nome que se ouve', () => {
    const fonte = leia('../shared/ui/sidebar-nav/sidebar-nav.ts');
    const bloco = fonte.slice(
      fonte.indexOf('<section class="vc-sidebar-nav__block" [attr.aria-label]'),
    );
    const cabeca = bloco.slice(0, bloco.indexOf('</section>'));

    expect(cabeca).toContain('[attr.aria-label]="ui.navConversations"');
    expect(cabeca).toContain('{{ ui.navConversations }}');
  });
});
