import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, 'composer.html'), 'utf8');
/* O menu de mais acoes, a regua e o texto da caixa foram para
   composer-more.ts; para estes testes o composer sao os dois. */
const composer =
  readFileSync(join(here, 'composer.ts'), 'utf8') +
  readFileSync(join(here, 'composer-more.ts'), 'utf8');
const shellScss = readFileSync(join(here, 'composer.scss'), 'utf8');
const toolbarScss = readFileSync(join(here, 'composer-format-toolbar.scss'), 'utf8');
const iconButton = readFileSync(
  join(here, '..', '..', '..', 'shared', 'ui', 'icon-button', 'icon-button.ts'),
  'utf8',
);

describe('barra do composer', () => {
  it('fecha a barra em icones, sem rotulo em texto', () => {
    // O desenho abre o composer com a mensagem; "Agendar" e "Agendados e
    // lembretes" escritos pesavam mais que o campo.
    const bar = html.slice(html.indexOf('composer__actions'), html.indexOf('</form>'));
    expect(bar).toContain('<vc-icon-button');
    expect(bar).not.toMatch(/\{\{\s*ui\.composerScheduleList\s*\}\}/);
    expect(bar).not.toMatch(/\{\{\s*scheduler\.mode\(\) \? ui\.composerSendNow/);
  });

  it('separa escrever, juntar a mensagem, e o resto', () => {
    // Dez icones de mesmo peso nao diziam o que se usa sempre e o que quase
    // nunca. A regua de formatacao fica atras de um botao, e as acoes raras
    // atras de um menu; entre os dois grupos, um divisor.
    const bar = html.slice(html.indexOf('composer__actions'), html.indexOf('</form>'));
    expect(bar).toContain('data-testid="format-toggle"');
    expect(bar).toContain('composer__divider');
    expect(bar).toContain('<vc-composer-emoji-button');
    expect(bar).toContain('data-testid="composer-more"');
    // A enquete e o agendamento saem da fila: no menu voltam a ter nome.
    expect(bar).not.toContain('data-testid="schedule-toggle"');
    expect(bar).not.toContain('ui.composerPoll');
    expect(composer).toMatch(/moreActions = computed/);
    expect(composer).toContain("key: 'poll'");
    expect(composer).toContain("key: 'schedule'");
    expect(composer).toContain("key: 'schedule-list'");
  });

  it('poe a regua de formatacao acima do campo, e so quando pedida', () => {
    const regua = html.indexOf('<vc-composer-format-toolbar');
    const campo = html.indexOf('composer__input-wrap');
    expect(regua).toBeGreaterThan(-1);
    expect(regua).toBeLessThan(campo);
    expect(html).toContain('@if (formatBarOpen()) {');
    // As linhas do grid seguem a ordem do DOM: com a regua opcional, um
    // grid-row fixo a jogava para debaixo do campo.
    expect(shellScss).not.toContain('grid-row');
    expect(toolbarScss).not.toContain('grid-row');
    // Quem formata, formata sempre: a regua fica onde a pessoa a deixou.
    expect(composer).toContain("'vc.composerFormatBar'");
  });

  it('mantem o rotulo onde ele e lido, e o estado onde ele e visto', () => {
    // Sem texto na tela, o nome da acao vive no label (aria-label + tooltip)
    // e o liga/desliga passa a contar por aria-pressed.
    const toggle = html.slice(html.indexOf('data-testid="format-toggle"'));
    const block = toggle.slice(0, toggle.indexOf('</vc-icon-button>'));
    expect(block).toContain('[label]="ui.composerFormatting"');
    expect(block).toContain('[pressed]="formatBarOpen()"');

    expect(html).toMatch(/\[attr\.aria-pressed\]="action\.pressed"/);
    expect(iconButton).toContain('[attr.aria-pressed]="pressed()"');
    expect(iconButton).toMatch(/\.vc-icon-btn--on\s*\{[^}]*background:\s*var\(--vc-accent\)/);
  });
});
