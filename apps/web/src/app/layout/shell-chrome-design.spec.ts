import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/* O que o shell mostra em repouso e o que ele cobra de quem so quer conversar.
 * Estes casos guardam as duas trocas que baratearam esse repouso. */
const raiz = join(import.meta.dirname, '../../../../..');
const ler = (p: string) => readFileSync(join(raiz, 'apps/web/src/app', p), 'utf8');

describe('o shell em repouso', () => {
  it('nao poe o ajuste de dados offline numa faixa fixa no alto', () => {
    const banner = ler('shared/ui/offline-banner/offline-banner.ts');
    // A faixa existia so para hospedar um ajuste, e com os dados ligados o seu
    // rotulo virava uma acao destrutiva ao alcance de qualquer toque.
    expect(banner).not.toContain('offline-toggle');
    expect(banner).not.toContain('offline-data-toggle');
    // Os avisos e a fila sao estado, e continuam onde se veem.
    expect(banner).toContain('offline-banner');
    expect(banner).toContain('offline-queue');
  });

  it('poe os dados offline entre as outras preferencias', () => {
    const control = ler('shared/ui/offline-control/offline-control.ts');
    const painel = ler(
      'features/chat/notification-preferences-panel/notification-preferences-panel.ts',
    );
    expect(painel).toContain('<vc-offline-control />');
    expect(painel).toContain('OfflineControl');
    expect(control).toContain('offline-data-toggle');
    // Apagar o cache local nao volta atras: o botao diz isso pela cor tambem.
    expect(control).toContain('offline-control__action--danger');
    expect(control).toContain('offline.enabled()');
  });

  it('recolhe a busca onde a linha e cara, e so ali', () => {
    const scss = ler('layout/shell-search.scss');
    const html = ler('layout/shell-search.html');
    expect(html).toContain('data-testid="search-open"');
    // Na tela larga a lupa nao existe: o campo se acha sem precisar procurar.
    const base = scss.slice(scss.indexOf('.shell__search-open {'));
    expect(base.slice(0, base.indexOf('}'))).toContain('display: none');
    // E a troca so vale dentro da media query estreita.
    const estreita = scss.slice(scss.indexOf('@media (max-width: 960px)'));
    expect(estreita).toContain('.shell__search:not(.is-expanded) ~ .shell__search-open');
    expect(estreita).toContain('.shell__search:not(.is-expanded) {');
  });

  it('da a busca recolhida o mesmo alvo de toque dos outros botoes', () => {
    const html = ler('layout/shell-search.html');
    // Reusa o botao do design system em vez de reestilizar um do zero: e dele
    // que vem o alvo de toque, e com ele a lupa fica igual aos vizinhos.
    expect(html).toContain('<vc-icon-button');
    const lupa = html.slice(html.indexOf('data-testid="search-open"'));
    expect(lupa.slice(0, lupa.indexOf('>'))).toContain('[label]="ui.searchOpenNarrow"');
    expect(lupa.slice(0, lupa.indexOf('>'))).toContain('(click)="expandSearch()"');
  });

  it('fecha a terceira coluna num lugar so, para nenhum botao ficar morto', () => {
    const ts = ler('layout/shell.page.ts');
    const ctx = ler('layout/shell-context.ts');
    // shell-context escolhe UM painel por uma cadeia de @else if: com outro
    // aberto mais acima, abrir o de baixo nao mostra nada.
    expect(ctx).toContain('@else if (prefs.panelOpen())');
    const fechar = ts.slice(ts.indexOf('private closeContextPanels(): void {'));
    const corpo = fechar.slice(0, fechar.indexOf('\n  }'));
    // Todos os paineis da cadeia, inclusive os quatro que os abridores antigos
    // nao conheciam — foi assim que Configuracoes parou de responder.
    for (const p of [
      'threads.close()',
      'pins.closePanel()',
      'saved.closePanel()',
      'inbox.closePanel()',
      'followedThreads.closePanel()',
      'notificationPrefs.closePanel()',
      'commitments.closePanel()',
      'tasks.closePanel()',
      'forms.closePanel()',
      'knowledge.closePanel()',
      'membersOpen.set(false)',
    ]) {
      expect(corpo).toContain(p);
    }
    // E os abridores passam por ele, em vez de repetir a lista.
    expect(ts).toContain('const aberto = this.notificationPrefs.panelOpen();');
    expect(ts).toContain('const aberto = this.membersOpen();');
  });

  it('devolve a busca ao repouso quando nao ha o que mostrar', () => {
    const ts = ler('layout/shell-search.ts');
    expect(ts).toContain('collapseSearchIfEmpty');
    // Um campo aberto e vazio ocupa a linha a toa, que era o problema de origem.
    const metodo = ts.slice(ts.indexOf('collapseSearchIfEmpty(): void'));
    expect(metodo.slice(0, metodo.indexOf('\n  }'))).toContain('searchChips().length');
  });
});
