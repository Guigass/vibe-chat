import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(process.cwd(), 'src', 'app');
const drawer = readFileSync(
  resolve(raiz, 'features', 'chat', 'member-profile', 'member-profile-drawer.ts'),
  'utf8',
);
const contexto = readFileSync(resolve(raiz, 'layout', 'shell-context.ts'), 'utf8');
const dialogos = readFileSync(resolve(raiz, 'layout', 'shell-dialogs.ts'), 'utf8');
const semComentarios = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/<!--[\s\S]*?-->/g, ' ');

describe('o perfil', () => {
  it('nao escurece o app para mostrar um nome', () => {
    // Medido na tela: um scrim de 1440x900 sobre a conversa, a barra lateral
    // e o cabecalho -- a janela inteira -- enquanto o painel mostrava o nome
    // e o cargo de alguem. A conversa ficava apagada por tras.
    const corpo = semComentarios(drawer);
    expect(corpo, 'o veu voltou').not.toContain('profile-drawer__backdrop');
    expect(corpo, 'nao e modal: o resto do app continua a existir').not.toContain('aria-modal');
    expect(corpo, 'sem modal nao ha trap de foco').not.toContain('cdkTrapFocus');
  });

  it('vive na faixa de contexto, com os outros paineis', () => {
    expect(contexto, 'o perfil nao entrou na faixa').toContain('<vc-member-profile-drawer />');
    expect(contexto).toContain('perfil.openUserId()');
    expect(dialogos, 'continua entre os dialogos').not.toContain('MemberProfileDrawer');
    // e preenche a faixa em vez de se prender a janela
    const host = drawer.match(/:host \{[^}]*\}/s)?.[0] ?? '';
    expect(host, 'position:fixed prende-o a janela e tapa a conversa').not.toContain('fixed');
    expect(host).toContain('display: flex');
  });

  it('nao repete em palavras a foto que ja mostra', () => {
    // O avatar de 64px esta no topo do painel; "Nenhum arquivo escolhido" ao
    // lado nao acrescenta nada.
    expect(drawer).toMatch(/\[hideName\]="true"/);
    expect(drawer).toMatch(/\[chooseLabel\]=/);
  });
});
