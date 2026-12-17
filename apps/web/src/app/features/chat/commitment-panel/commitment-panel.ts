import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { CommitmentStore } from '../../../core/services/commitment.store';
import { IconButton } from '../../../shared/ui';
import { CommitmentKind } from '../../../core/api/commitment-api.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Select } from '../../../shared/ui/select/select';

@Component({
  selector: 'vc-commitment-panel',
  standalone: true,
  imports: [IconButton, DatePipe, EmptyState, Select],
  template: `
    <section class="commitment-panel" [attr.aria-label]="ui.commitmentPanel" data-testid="commitment-panel">
      <header class="vc-panel__head">
        <h2>{{ ui.commitmentPanel }}</h2>
        <vc-icon-button [label]="ui.closePanel" (click)="commitments.closePanel()">
          <span aria-hidden="true">×</span>
        </vc-icon-button>
      </header>
      <p class="commitment-panel__hint">{{ ui.commitmentCommentsHint }}</p>
      <div class="commitment-panel__filters" role="group" [attr.aria-label]="ui.commitmentPanel">
        <vc-select
          size="sm"
          [ariaLabel]="ui.commitmentFilterAll"
          [value]="commitments.kindFilter()"
          (valueChange)="onKind($event)"
        >
          <option value="all">{{ ui.commitmentFilterAll }}</option>
          <option value="decision">{{ ui.commitmentFilterDecisions }}</option>
          <option value="action_item">{{ ui.commitmentFilterActions }}</option>
        </vc-select>
        <vc-select
          size="sm"
          [ariaLabel]="ui.commitmentFilterOpen"
          [value]="commitments.stateFilter()"
          (valueChange)="onState($event)"
        >
          <option value="open">{{ ui.commitmentFilterOpen }}</option>
          <option value="closed">{{ ui.commitmentFilterClosed }}</option>
          <option value="all">{{ ui.commitmentFilterAll }}</option>
        </vc-select>
        <vc-select
          size="sm"
          [ariaLabel]="ui.commitmentFilterWorkspace"
          [value]="commitments.scopeFilter()"
          (valueChange)="onScope($event)"
        >
          <option value="workspace">{{ ui.commitmentFilterWorkspace }}</option>
          <option value="channel">{{ ui.commitmentFilterChannel }}</option>
          <option value="mine">{{ ui.commitmentFilterMine }}</option>
        </vc-select>
      </div>
      @if (commitments.loading()) {
        <p>{{ ui.loading }}</p>
      } @else if (commitments.error()) {
        <p role="alert">{{ commitments.error() }}</p>
      } @else if (!commitments.items().length) {
        <vc-empty-state [title]="ui.commitmentEmpty" [inline]="true" />
      } @else {
        <ul>
          @for (item of commitments.items(); track item.id) {
            <li>
              <button type="button" (click)="commitments.select(item.id)">
                <strong>{{ item.title }}</strong>
                <span>{{ item.kind === 'decision' ? ui.commitmentFilterDecisions : ui.commitmentFilterActions }}</span>
                @if (item.ownerName) {
                  <span>{{ item.ownerName }}</span>
                }
                @if (item.dueAt) {
                  <span>{{ item.dueAt | date: 'short' }}</span>
                }
              </button>
              @if (commitments.selectedId() === item.id) {
                <div class="commitment-panel__detail">
                  @if (item.description) {
                    <p>{{ item.description }}</p>
                  }
                  @if (item.sourceRedacted) {
                    <p>{{ ui.commitmentSourceRemoved }}</p>
                  } @else {
                    <button type="button" (click)="commitments.openOrigin(item)">{{ ui.commitmentOpenOrigin }}</button>
                  }
                  @if (item.state === 'open') {
                    <button type="button" (click)="commitments.closeItem(item.id)">{{ ui.commitmentCloseItem }}</button>
                  } @else {
                    <button type="button" (click)="commitments.reopenItem(item.id)">{{ ui.commitmentReopenItem }}</button>
                  }
                  <h3>{{ ui.commitmentHistory }}</h3>
                  <ul>
                    @for (change of commitments.history(); track change.at + change.action) {
                      <li>{{ change.actorName || '—' }} · {{ actionLabel(change.action) }}</li>
                    }
                  </ul>
                </div>
              }
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .commitment-panel {
      display: flex;
      flex-direction: column;
      gap: var(--vc-space-3);
      height: 100%;
      min-height: 0;
      padding: var(--vc-space-4);
      overflow: auto;
    }
    .commitment-panel h2,
    .commitment-panel h3,
    .commitment-panel p { margin: 0; }
    .commitment-panel h2 { font-size: var(--vc-text-sm); }
    .commitment-panel__hint { color: var(--vc-ink-muted); font-size: var(--vc-text-sm); }
    /* Tres filtros em flex ficavam com 123px, 139px e 138px -- cada select
       do tamanho do seu rotulo mais comprido -- e o terceiro quebrava para a
       linha de baixo com uma largura que nao batia com nenhum dos de cima.
       Numa grelha de colunas iguais eles alinham, e a fila enche. */
    .commitment-panel__filters {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr));
      gap: var(--vc-space-2);
    }
    /* Vestia select E button juntos: os tres filtros saiam com 32px, a
       altura de um botao pequeno, e nao a de um campo. */
    .commitment-panel ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--vc-space-2); }
    /* A linha inteira do item e clicavel. Vinha com a borda e o fundo de um
       campo, herdados da regra acima: uma lista de decisoes parecia uma lista
       de caixas de texto. */
    .commitment-panel li > button {
      display: grid;
      gap: var(--vc-space-1);
      width: 100%;
      padding: var(--vc-space-2);
      border: 0;
      border-radius: var(--vc-radius-row);
      background: transparent;
      color: var(--vc-ink);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }

    .commitment-panel li > button:hover {
      background: color-mix(in srgb, var(--vc-brand) 10%, transparent);
    }
    .commitment-panel__detail { display: grid; gap: var(--vc-space-2); padding: var(--vc-space-2) 0; }
  `,
})
export class CommitmentPanel {
  readonly ui = ui;
  readonly commitments = inject(CommitmentStore);

  onKind(value: string): void {
    this.commitments.setKind(value === 'decision' || value === 'action_item' ? value as CommitmentKind : 'all');
  }

  onState(value: string): void {
    this.commitments.setState(value === 'open' || value === 'closed' ? value : 'all');
  }

  onScope(value: string): void {
    this.commitments.setScope(value === 'channel' || value === 'mine' ? value : 'workspace');
  }

  actionLabel(action: string): string {
    switch (action) {
      case 'created':
        return ui.commitmentActionCreated;
      case 'updated':
        return ui.commitmentActionUpdated;
      case 'closed':
        return ui.commitmentActionClosed;
      case 'reopened':
        return ui.commitmentActionReopened;
      default:
        return ui.commitmentHistory;
    }
  }
}
