import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/* O que todo dialogo deste app promete a quem usa teclado: o foco entra nele,
 * nao escapa por tras, e Esc o devolve de onde veio. Tres deles nao cumpriam
 * — o de tarefa nem sequer prendia o foco — e cada um tinha descoberto isso
 * por conta propria, ou nao tinha. */
const raiz = join(import.meta.dirname, '../../../../../..');
const ler = (p: string) => readFileSync(join(raiz, 'apps/web/src/app', p), 'utf8');

/* O perfil esteve aqui, e saiu: deixou de ser dialogo. Punha um veu de
   1440x900 sobre a app inteira para mostrar o nome e o cargo de alguem, e
   agora abre na faixa de contexto, ao lado da conversa, como a Caixa de
   entrada e os Salvos. Quem nao e modal nao prende o foco: prender o Tab num
   painel que nao tapa nada seria pior que nao o prender. */
const DIALOGOS = [
  'features/ai/ask-bot-button.ts',
  'features/chat/command-palette/command-palette.ts',
  'features/chat/commitment-dialog/commitment-dialog.ts',
  'features/chat/forward-dialog/forward-dialog.ts',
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

/* O contrato acima e de comportamento: foco, Esc, nome. Este e de aparencia,
 * e nasceu da mesma descoberta: cada dialogo escolhia o quanto escurecer a
 * tela (35%, 40%, 45%, 55%), em que camada ficar (overlay, modal, skip) e
 * quanto respirar. O componente vc-modal, que existia para evitar isso,
 * estava sem estilo nenhum e so a pagina de design system o usava. */
/* Nem todo item da lista acima e um modal: a pergunta a um bot, o huddle, a busca
 * semantica e o seletor de emoji sao popovers presos a um botao, e e certo que tenham
 * camada e sombra mais leves. O que separa os dois e escurecer a tela, e e
 * por isso que o filtro abaixo pergunta pelo escurecimento. */
const MODAIS = DIALOGOS.filter((d) => ler(d).includes('var(--vc-scrim'));

describe('a aparencia de um dialogo', () => {
  it('nao deixa cada um escolher o quanto escurecer a tela', () => {
    const proprios = DIALOGOS.filter((d) =>
      /background:\s*color-mix\(in srgb, var\(--vc-ink\) \d+%, transparent\)/.test(ler(d)),
    );
    expect(proprios).toEqual([]);

    // A sombra tem token proprio e tres deles nao o usavam: um a escrevia a
    // mao, dois pediam --vc-shadow-md, que e outra sombra.
    const sombras = MODAIS.filter((d) => /box-shadow:[^;]*--vc-shadow-md/.test(ler(d)));
    expect(sombras).toEqual([]);
  });

  it('tem nome para as duas intencoes de escurecimento', () => {
    const tokens = readFileSync(join(raiz, 'apps/web/src/styles/_tokens.scss'), 'utf8');
    // O normal, e o forte de quando o conteudo e visual e o resto tem de sumir.
    expect(tokens).toContain('--vc-scrim:');
    expect(tokens).toContain('--vc-scrim-strong:');
  });

  it('poe todos eles na mesma camada', () => {
    // Um estava em skip, acima ate dos avisos; dois em overlay, abaixo dos
    // irmaos. Com quatro camadas para a mesma coisa, qual cobre qual quando
    // dois abrem junto era sorte.
    const fora = MODAIS.filter((d) =>
      /z-index:\s*(calc\()?var\(--vc-z-(overlay|skip|toast)\)/.test(ler(d)),
    );
    expect(fora).toEqual([]);
  });

  it('da estilo ao componente que existe para nao reescrever a caixa', () => {
    const modal = ler('shared/ui/modal/modal.ts');
    // .vc-modal__backdrop e .vc-modal estavam escritas no HTML e definidas em
    // lugar nenhum: a peca compartilhada era uma casca.
    expect(modal).toContain('vc-dialog__backdrop');
    expect(modal).toContain('class="vc-dialog"');

    const global = readFileSync(join(raiz, 'apps/web/src/styles.scss'), 'utf8');
    expect(global).toContain('.vc-dialog__backdrop {');
    expect(global).toContain('.vc-dialog {');
  });

  it('nao chama a si mesmo de painel nem fecha escrito', () => {
    const editor = ler('features/chat/user-status/user-status-editor.ts');
    expect(editor).not.toContain('ui.closePanel');
    expect(editor).toContain('vc-icon-button');
  });
});

describe('a barra de rolagem', () => {
  it('e a mesma no app inteiro', () => {
    // Era a do sistema em todo lugar menos num textarea: grossa e clara sobre
    // o tema escuro, puxando a atencao de listas que sao o proprio conteudo.
    const global = readFileSync(join(raiz, 'apps/web/src/styles.scss'), 'utf8');
    expect(global).toContain('scrollbar-width: thin;');
    expect(global).toContain('scrollbar-color:');
  });
});

describe('um dialogo nao e um painel', () => {
  it('nao se chama de painel ao fechar', () => {
    // Tres deles fechavam com a palavra "Fechar painel" escrita no
    // cabecalho — nome errado e padrao diferente dos paineis de verdade, que
    // fecham no x. A string ui.closePanel segue certa nos paineis.
    const dialogos = [
      'features/chat/task-dialog/task-dialog.ts',
      'features/chat/commitment-dialog/commitment-dialog.ts',
      'features/chat/member-profile/member-profile-drawer.ts',
      'features/chat/user-status/user-status-editor.ts',
    ];
    const errados = dialogos.filter((d) => ler(d).includes('ui.closePanel'));
    expect(errados).toEqual([]);
  });

  it('chama de Cancelar o botao que cancela', () => {
    // No rodape de um formulario, ao lado de Criar, o botao e Cancelar.
    for (const d of [
      'features/chat/task-dialog/task-dialog.ts',
      'features/chat/commitment-dialog/commitment-dialog.ts',
    ]) {
      expect(ler(d), d).toContain('ui.cancel');
    }
  });
});

describe('o campo obrigatorio', () => {
  it('se diz obrigatorio onde o HTML ja exigia', () => {
    // required no input existia nestes dois, sem marca nenhuma na tela: um
    // campo que precisa ser preenchido era igual a um que pode ser pulado.
    for (const d of [
      'features/chat/task-dialog/task-dialog.ts',
      'features/chat/commitment-dialog/commitment-dialog.ts',
    ]) {
      const fonte = ler(d);
      expect(fonte, d).toContain('[required]="true"');
      expect(fonte, d).toContain('<vc-input');
    }
  });
});
