import { DatePipe } from '@angular/common';
import { Component, effect, inject, input, signal, viewChild } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { Button } from '../../../shared/ui/button/button';
import { Modal } from '../../../shared/ui/modal/modal';
import { Textarea } from '../../../shared/ui/textarea/textarea';
import { CanvasSession } from './canvas-session';

@Component({
  selector: 'vc-canvas-editor',
  standalone: true,
  imports: [Button, DatePipe, Modal, Textarea],
  template: `
    <section class="canvas" [attr.aria-label]="ui.canvasEditor" data-testid="canvas-editor">
      <!-- O estado da ligacao e quem esta a editar sao uma linha de servico,
           nao dois paragrafos de texto corrido: quem olha quer saber num
           relance se esta online e com quem, e seguir para o texto. -->
      <p class="canvas__estado">
        <span class="canvas__ponto" [class.canvas__ponto--fora]="session.status() !== 'online'" aria-hidden="true"></span>
        <span data-testid="canvas-status">{{ statusLabel() }}</span>
        <span class="canvas__quem">{{ ui.canvasPeers }}: <span data-testid="canvas-peers">{{ peerLine() }}</span></span>
      </p>

      @if (session.error(); as error) {
        <p class="canvas__erro" role="alert">{{ error }}</p>
      }

      <vc-textarea
        [label]="ui.canvasEditor"
        testId="canvas-body"
        [rows]="8"
        [readonly]="!canEdit()"
        [value]="session.body()"
        (valueChange)="onBody($event)"
        (caretMove)="onCaret($event)"
        (compositionupdate)="session.compose(true)"
        (compositionend)="session.compose(false)"
      />

      @if (canEdit()) {
        <div class="canvas__acoes">
          <vc-button variant="ghost" size="sm" testId="canvas-undo" (click)="session.undo()">
            {{ ui.canvasUndo }}
          </vc-button>
          <vc-button size="sm" testId="canvas-snapshot" (click)="saveSnapshot()">
            {{ ui.canvasSnapshot }}
          </vc-button>
        </div>
      }

      <h3>{{ ui.canvasHistory }}</h3>
      <ul class="canvas__versoes">
        @for (item of session.snapshots(); track item.id) {
          <li class="canvas__versao">
            <!-- date:'short', como as outras onze datas do app. Em cru,
                 isto lia-se 2026-12-16T17:01:04.88821+00:00. -->
            <span>{{ item.createdAt | date: 'short' }}</span>
            @if (canManage()) {
              <!-- Uma acao dentro de uma linha de lista, nao um botao de
                   formulario: cinco botoes de 40px numa lista de versoes
                   afogariam as proprias versoes. -->
              <button type="button" class="vc-row-action" (click)="pedirRestauro(item.id)">
                {{ ui.canvasRestore }}
              </button>
            }
          </li>
        } @empty {
          <li class="canvas__vazio">{{ ui.canvasHistoryEmpty }}</li>
        }
      </ul>
    </section>

    <!-- window.confirm punha um dialogo do navegador por cima do produto:
         tipografia do sistema operativo, botoes em ingles e nenhuma relacao
         com a pagina. O aviso e o mesmo; a caixa e a do app. -->
    <vc-modal
      [open]="aConfirmar() !== null"
      [title]="ui.canvasRestore"
      [closeLabel]="ui.close"
      (openChange)="aoFecharConfirmacao($event)"
    >
      <p class="canvas__aviso">{{ ui.canvasRestoreConfirm }}</p>
      <div class="canvas__acoes">
        <vc-button variant="ghost" size="sm" (click)="aConfirmar.set(null)">{{ ui.cancel }}</vc-button>
        <vc-button size="sm" testId="canvas-restore-confirm" (click)="confirmarRestauro()">
          {{ ui.canvasRestoreAction }}
        </vc-button>
      </div>
    </vc-modal>
  `,
  styles: `
    /* Nao ha aqui nenhuma regra que vista campo e botao ao mesmo tempo: o
       campo e a peca vc-textarea, o botao e a peca vc-button, e a acao de
       linha e a .vc-row-action global. Antes deste ficheiro ser reescrito,
       uma regra so dava a mesma borda e o mesmo raio aos dois. */
    .canvas { display: grid; gap: var(--vc-space-3); min-width: 0; }
    .canvas p, .canvas h3 { margin: 0; }
    .canvas h3 { font-size: var(--vc-text-sm); }

    .canvas__estado {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--vc-space-2);
      font-size: var(--vc-text-xs);
      color: var(--vc-ink-muted);
    }
    .canvas__ponto {
      inline-size: var(--vc-space-2);
      block-size: var(--vc-space-2);
      border-radius: var(--vc-radius-full);
      background: var(--vc-success, var(--vc-brand));
    }
    .canvas__ponto--fora { background: var(--vc-ink-muted); }
    .canvas__quem { margin-inline-start: auto; }

    .canvas__erro { font-size: var(--vc-text-sm); color: var(--vc-danger); }
    .canvas__aviso { margin: 0 0 var(--vc-space-4); font-size: var(--vc-text-sm); }

    .canvas__acoes { display: flex; gap: var(--vc-space-2); }

    .canvas__versoes {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--vc-space-1);
    }
    .canvas__versao {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--vc-space-2);
      min-height: var(--vc-density-row);
      font-size: var(--vc-text-sm);
    }
    .canvas__vazio { font-size: var(--vc-text-sm); color: var(--vc-ink-muted); }
  `,
})
export class CanvasEditor {
  readonly ui = ui;
  readonly session = inject(CanvasSession);
  readonly canEdit = input(false);
  readonly canManage = input(false);
  /* O id a restaurar enquanto a confirmacao esta aberta; null fecha-a. */
  readonly aConfirmar = signal<string | null>(null);
  private readonly area = viewChild.required(Textarea);

  constructor() {
    // O que os outros escrevem entra direto no campo: o cursor de quem digita fica onde esta.
    effect(() => {
      this.session.field = this.area().nativeElement();
    });
  }

  statusLabel(): string {
    switch (this.session.status()) {
      case 'offline':
        return ui.canvasStatusOffline;
      case 'reconnecting':
        return ui.canvasStatusReconnecting;
      default:
        return ui.canvasStatusOnline;
    }
  }

  peerLine(): string {
    const labels = this.session.peers().map((peer) => peer.label);
    return labels.length === 0 ? ui.canvasPeersEmpty : labels.join(', ');
  }

  onBody(valor: string): void {
    this.session.edit(valor);
  }

  onCaret(posicao: number): void {
    this.session.setCursor(posicao);
  }

  saveSnapshot(): void {
    void this.session.snapshot();
  }

  pedirRestauro(snapshotId: string): void {
    this.aConfirmar.set(snapshotId);
  }

  aoFecharConfirmacao(aberto: boolean): void {
    if (!aberto) {
      this.aConfirmar.set(null);
    }
  }

  confirmarRestauro(): void {
    const id = this.aConfirmar();
    if (!id) {
      return;
    }
    this.aConfirmar.set(null);
    void this.session.restore(id);
  }
}
