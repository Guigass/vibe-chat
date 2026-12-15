import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, 'composer.html'), 'utf8');
const iconButton = readFileSync(
  join(here, '..', '..', '..', 'shared', 'ui', 'icon-button', 'icon-button.ts'),
  'utf8',
);

describe('barra do composer', () => {
  it('fecha a barra em icones, sem rotulo em texto', () => {
    // O desenho abre o composer com a mensagem; "Agendar" e "Agendados e
    // lembretes" escritos pesavam mais que o campo.
    const bar = html.slice(html.indexOf('composer__actions'), html.indexOf('composer__counter'));
    expect(bar).toContain('<vc-icon-button');
    expect(bar).not.toMatch(/\{\{\s*ui\.composerScheduleList\s*\}\}/);
    expect(bar).not.toMatch(/\{\{\s*scheduler\.mode\(\) \? ui\.composerSendNow/);
  });

  it('mantem o rotulo onde ele e lido, e o estado onde ele e visto', () => {
    // Sem texto na tela, o nome da acao vive no label (aria-label + tooltip)
    // e o liga/desliga passa a contar por aria-pressed, nao pela troca do texto.
    const toggle = html.slice(html.indexOf('data-testid="schedule-toggle"'));
    const block = toggle.slice(0, toggle.indexOf('</vc-icon-button>'));
    expect(block).toContain('[label]="scheduler.mode() ? ui.composerSendNow : ui.composerSchedule"');
    expect(block).toContain('[pressed]="scheduler.mode()"');

    const list = html.slice(html.indexOf('data-testid="schedule-list"'));
    const listBlock = list.slice(0, list.indexOf('</vc-icon-button>'));
    expect(listBlock).toContain('ui.scheduleCloseList : ui.scheduleOpenList');
    expect(listBlock).toContain('[pressed]="schedule.panelOpen()"');

    expect(iconButton).toContain('[attr.aria-pressed]="pressed()"');
    expect(iconButton).toMatch(/\.vc-icon-btn--on\s*\{[^}]*background:\s*var\(--vc-accent\)/);
  });
});
