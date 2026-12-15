import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = join(import.meta.dirname, '../../../../../../..');

function leia(rel: string): string {
  return readFileSync(join(RAIZ, rel), 'utf8');
}

/** Os paineis da terceira coluna, que a pessoa troca com um clique. */
const PAINEIS = [
  'channel-members-panel',
  'commitment-panel',
  'followed-threads-panel',
  'form-panel',
  'inbox-panel',
  'knowledge-panel',
  'pins-panel',
  'saved-panel',
  'schedule-panel',
  'task-panel',
  'thread-panel',
];

describe('o vazio de um painel', () => {
  it('fala pelo mesmo componente em todos os paineis da coluna', () => {
    // Antes disso, a mesma coluna dizia "nao tem nada" em tres tamanhos de
    // fonte e duas cores, conforme o painel aberto — e quem nao punha classe
    // herdava a cor do texto normal, dando a um aviso de ausencia o peso de uma
    // mensagem de verdade.
    const semComponente: string[] = [];
    for (const painel of PAINEIS) {
      const texto = leia(`apps/web/src/app/features/chat/${painel}/${painel}.ts`);
      if (!/ui\.[A-Za-z]*(Empty|None)/.test(texto)) continue;
      if (!texto.includes('vc-empty-state')) semComponente.push(painel);
    }
    expect(semComponente).toEqual([]);
  });

  it('nao volta a desenhar o vazio como paragrafo solto', () => {
    const soltos: string[] = [];
    const base = join(RAIZ, 'apps/web/src/app/features/chat');
    for (const dir of readdirSync(base, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      let texto: string;
      try {
        texto = leia(`apps/web/src/app/features/chat/${dir.name}/${dir.name}.ts`);
      } catch {
        continue;
      }
      // Um <p> ou <li> cujo conteudo inteiro e a string de vazio: e disso que
      // o componente existe para cuidar.
      for (const [trecho] of texto.matchAll(/<(p|li)>\{\{ ui\.[A-Za-z]*(Empty|None)[^}]*\}\}<\/(p|li)>/g)) {
        soltos.push(`${dir.name}: ${trecho}`);
      }
    }
    expect(soltos).toEqual([]);
  });

  it('anuncia a lista que esvazia na frente da pessoa', () => {
    // O painel pode ficar vazio enquanto ela olha: mudou o filtro, a ultima
    // tarefa saiu. Sem role=status a lista some em silencio no leitor de tela.
    const fonte = leia('apps/web/src/app/shared/ui/empty-state/empty-state.ts');
    expect(fonte).toContain("'status'");
    expect(fonte).toMatch(/\[attr\.role\]="role\(\)"/);
  });

  it('diz o vazio do admin com o mesmo peso do app', () => {
    const admin = leia('apps/web/src/app/features/admin/admin-shared.scss');
    const bloco = admin.slice(admin.indexOf('.admin-empty {'));
    expect(bloco).toMatch(/font-size:\s*var\(--vc-text-sm\)/);
    expect(bloco).toMatch(/color:\s*var\(--vc-ink-muted\)/);
  });
});
