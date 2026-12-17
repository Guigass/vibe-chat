import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// O CSS do componente e o do shell nao carregam sob ng test, entao as regras
// de desenho sao conferidas na fonte, como nos outros specs de layout.
const here = dirname(fileURLToPath(import.meta.url));
/* O estilo saiu do `styles:` para o .scss ao lado. */
const panel =
  readFileSync(join(here, 'channel-members-panel.ts'), 'utf8') +
  readFileSync(join(here, 'channel-members-panel.scss'), 'utf8');
const shell = readFileSync(join(here, '..', '..', '..', 'layout', 'shell.page.scss'), 'utf8');

describe('painel de detalhes do canal', () => {
  it('abre nos fixados, depois na gente', () => {
    const pins = panel.indexOf('channel-details-pins');
    const groups = panel.indexOf('presenceGroups()');
    expect(pins).toBeGreaterThan(-1);
    expect(groups).toBeGreaterThan(pins);
    // Cada bloco leva a sua contagem, como no desenho ("Fixados . 2").
    expect(panel).toContain('{{ ui.channelPinnedSection }} · {{ pins().length }}');
    expect(panel).toContain('{{ group.label }} · {{ group.members.length }}');
  });

  it('nomeia o painel pelo canal, nao pela lista de gente', () => {
    expect(panel).toContain('<h2>{{ ui.channelDetails }}</h2>');
    expect(panel).toContain('[attr.aria-label]="ui.channelDetails"');
  });

  it('da uma coluna mais estreita que a da thread', () => {
    // Nomes e trechos curtos cabem em 300px; a thread, que mostra mensagens
    // inteiras, fica com os 372px do token geral.
    expect(shell).toMatch(/\.shell:has\(vc-channel-members-panel\)\s*\{[^}]*--vc-context-width:\s*300px/);
  });

  it('mostra o estado so ate a linha ser apontada', () => {
    // As acoes entram no lugar do estado: a lista e para ler de relance.
    expect(panel).toMatch(/\.members-panel__item \.members-panel__actions\s*\{\s*display:\s*none/);
    // O mesmo gesto que traz as acoes retira o estado, para nao empilhar os dois.
    const reveal = panel.slice(panel.indexOf('.members-panel__item:hover .members-panel__actions'));
    expect(reveal.slice(0, reveal.indexOf('}'))).toContain('display: flex');
    const hide = panel.slice(panel.indexOf('.members-panel__item:hover .members-panel__state'));
    expect(hide.slice(0, hide.indexOf('}'))).toContain('display: none');
    expect(hide.slice(0, hide.indexOf('}'))).toContain('.members-panel__ring');
    // Offline e um anel vazio, nao um ponto apagado.
    expect(panel).toMatch(/\.members-panel__ring\s*\{[^}]*border:\s*1\.5px solid var\(--vc-ink-subtle\)/);
  });
});
