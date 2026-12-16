import { Component, computed, input } from '@angular/core';

/**
 * O vazio de um painel ou de uma lista.
 *
 * Sao duas coisas diferentes, e o app tem as duas: um painel que ainda nao tem
 * nada convida a primeira acao e merece o bloco inteiro; um filtro sem
 * resultado nao convida a nada — quem filtrou sabe o que fez, e so precisa
 * saber que ali nao tem. Dar o mesmo peso aos dois faz o filtro gritar.
 *
 * Antes de existir esta escolha, cada painel resolvia por conta: na mesma
 * terceira coluna conviviam tres tamanhos de fonte e duas cores para dizer "nao
 * tem nada", e os que nao tinham classe herdavam a cor do texto normal — um
 * aviso de ausencia com o peso visual de uma mensagem de verdade.
 */
@Component({
  selector: 'vc-empty-state',
  standalone: true,
  template: `
    <div class="vc-empty" [class.vc-empty--inline]="inline()" [attr.role]="role()">
      @if (inline()) {
        <p class="vc-empty__line">{{ title() }}</p>
        <!-- A descricao vivia so no ramo de baixo: quem passava as duas com
             inline perdia a dica, sem erro nenhum a dizer-lho. -->
        @if (description()) {
          <p class="vc-empty__dica">{{ description() }}</p>
        }
      } @else {
        <!-- O nivel escolhe a etiqueta do titulo, e so ela: a descricao e a
             mesma nos dois, e ficar dentro de um dos ramos a fazia sumir. -->
        @if (level() === 2) {
          <h2>{{ title() }}</h2>
        } @else {
          <h3>{{ title() }}</h3>
        }
        @if (description()) {
          <p>{{ description() }}</p>
        }
      }
      <div class="vc-empty__actions">
        <ng-content />
      </div>
    </div>
  `,
  styles: `
    .vc-empty {
      text-align: center;
      padding: var(--vc-space-8) var(--vc-space-4);
      color: var(--vc-ink-muted);
    }
    h2,
    h3 {
      margin: 0 0 var(--vc-space-2);
      font-size: var(--vc-text-lg);
      color: var(--vc-ink);
      font-family: var(--vc-font-display);
    }
    p {
      margin: 0 auto var(--vc-space-4);
      max-width: 28rem;
      line-height: 1.5;
    }
    /* Um filtro sem resultado e uma nota ao lado do que se filtrou, nao um
       convite: fica onde a lista estaria, discreto, sem ocupar a coluna. */
    .vc-empty__dica {
      margin: var(--vc-space-1) 0 0;
      font-size: var(--vc-text-xs);
    }

    .vc-empty--inline {
      text-align: start;
      padding: var(--vc-space-3) 0;
    }
    .vc-empty__line {
      margin: 0;
      font-size: var(--vc-text-sm);
    }
    .vc-empty--inline .vc-empty__actions:empty {
      display: none;
    }
  `,
})
export class EmptyState {
  readonly title = input.required<string>();
  readonly description = input<string>('');
  /** Uma nota discreta no lugar da lista, para filtro sem resultado. */
  readonly inline = input(false);
  /* Dentro de um painel que ja tem o seu h2, o vazio e um h3 — e e por isso
     que ele nasceu assim. Quando o vazio e a pagina inteira, logo abaixo do h1
     do cabecalho, h3 pula um nivel: tres paginas do admin iam de h1 para h3
     sem nada no meio. */
  readonly level = input<2 | 3>(3);
  /* Um painel que fica vazio enquanto a pessoa olha — ela mudou o filtro, ou a
   * ultima tarefa saiu da lista — tem de se anunciar, senao a lista some em
   * silencio para quem usa leitor de tela. O vazio de entrada nao: ja estava
   * assim quando o painel abriu. */
  protected readonly role = computed(() => (this.inline() ? 'status' : null));
}
