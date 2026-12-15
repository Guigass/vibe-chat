import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = join(import.meta.dirname, '../../../../..');
const leia = (rel: string) => readFileSync(join(RAIZ, rel), 'utf8');

function todosOsEstilos(): { rel: string; texto: string }[] {
  const achados: { rel: string; texto: string }[] = [];
  const pilha = ['apps/web/src'];
  while (pilha.length) {
    const dir = pilha.pop()!;
    for (const entrada of readdirSync(join(RAIZ, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entrada.name}`;
      if (entrada.isDirectory()) pilha.push(rel);
      else if (/\.(ts|scss|css)$/.test(entrada.name) && !entrada.name.endsWith('.spec.ts')) {
        achados.push({ rel, texto: readFileSync(join(RAIZ, rel), 'utf8') });
      }
    }
  }
  return achados;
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
