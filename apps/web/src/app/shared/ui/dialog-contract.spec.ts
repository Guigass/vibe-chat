import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/* O que todo dialogo deste app promete a quem usa teclado: o foco entra nele,
 * nao escapa por tras, e Esc o devolve de onde veio. Tres deles nao cumpriam
 * — o de tarefa nem sequer prendia o foco — e cada um tinha descoberto isso
 * por conta propria, ou nao tinha. */
const raiz = join(import.meta.dirname, '../../../../../..');
const ler = (p: string) => readFileSync(join(raiz, 'apps/web/src/app', p), 'utf8');

const DIALOGOS = [
  'features/chat/command-palette/command-palette.ts',
  'features/chat/commitment-dialog/commitment-dialog.ts',
  'features/chat/forward-dialog/forward-dialog.ts',
  'features/chat/member-profile/member-profile-drawer.ts',
  'features/chat/task-dialog/task-dialog.ts',
  'features/chat/user-status/user-status-editor.ts',
  'layout/huddle-control.ts',
  'layout/semantic-search-panel.ts',
  'shared/ui/emoji-picker/emoji-picker.ts',
  'shared/ui/image-lightbox/image-lightbox.ts',
  'shared/ui/message-history/message-history-dialog.ts',
];

describe('o contrato de um dialogo', () => {
  it('prende o foco em todos eles', () => {
    const sem = DIALOGOS.filter((d) => !ler(d).includes('cdkTrapFocus'));
    // Sem isto o Tab sai do dialogo e vai mexer no que esta atras, que o
    // usuario nem consegue ver.
    expect(sem).toEqual([]);
  });

  it('fecha com Esc em todos eles', () => {
    const sem = DIALOGOS.filter((d) => {
      const fonte = ler(d);
      return !/keydown\.escape|keydown:escape|'Escape'|"Escape"/.test(fonte);
    });
    expect(sem).toEqual([]);
  });

  it('se anuncia como modal quando prende o foco', () => {
    // Prender o foco e dizer "so eu existo agora": o leitor de tela precisa
    // ouvir o mesmo, ou continua lendo a pagina de tras.
    const sem = DIALOGOS.filter((d) => {
      const fonte = ler(d);
      return fonte.includes('cdkTrapFocus') && !fonte.includes('aria-modal');
    });
    expect(sem).toEqual([]);
  });

  it('da um nome a cada um', () => {
    const sem = DIALOGOS.filter((d) => {
      const fonte = ler(d);
      return !/aria-labelledby|aria-label/.test(fonte);
    });
    expect(sem).toEqual([]);
  });
});
