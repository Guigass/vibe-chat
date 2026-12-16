import { Component, inject } from '@angular/core';
import { FollowedThreadsStore } from '../../../core/services/followed-threads.store';
import { FollowedThreadItem } from '../../../shared/models/chat.models';
import { IconButton, Badge } from '../../../shared/ui';
import { ui } from '../../../core/i18n/strings';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';

@Component({
  selector: 'vc-followed-threads-panel',
  standalone: true,
  imports: [IconButton, Badge, EmptyState],
  template: `
    <section class="followed-threads-panel" [attr.aria-label]="ui.channelFollowedThreads">
      <header class="vc-panel__head">
        <h2>{{ ui.channelFollowedThreads }}</h2>
        <vc-icon-button [label]="ui.closePanel" (click)="followed.closePanel()">
          <span aria-hidden="true">×</span>
        </vc-icon-button>
      </header>

      @if (followed.loading()) {
        <p class="followed-threads-panel__status">{{ ui.loading }}</p>
      } @else if (followed.error()) {
        <p class="followed-threads-panel__status" role="alert">{{ followed.error() }}</p>
      } @else if (!followed.items().length) {
        <vc-empty-state
          [title]="ui.threadFollowEmpty"
          [description]="ui.threadFollowEmptyHint"
        />
      } @else {
        <ul class="followed-threads-panel__list">
          @for (item of followed.items(); track item.threadId) {
            <li class="followed-threads-panel__item">
              <div class="followed-threads-panel__meta">
                <strong>{{ formatOrigin(item) }}</strong>
                <span>{{ item.rootPreview }}</span>
              </div>
              @if (item.unreadCount > 0) {
                <vc-badge tone="accent">{{ item.unreadCount }}</vc-badge>
              }
              <div class="followed-threads-panel__actions">
                <button type="button" class="vc-row-action" (click)="followed.jumpToThread(item)">{{ ui.threadFollowJump }}</button>
                <button type="button" class="vc-row-action" (click)="followed.unfollow(item.threadId)">{{ ui.threadFollowUnfollow }}</button>
              </div>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .followed-threads-panel {
      display: flex;
      flex-direction: column;
      gap: var(--vc-space-3);
      height: 100%;
      min-height: 0;
      padding: var(--vc-space-4);
    }



    .followed-threads-panel__status {
      margin: 0;
      color: var(--vc-text-muted);
      font-size: var(--vc-text-sm);
    }

    .followed-threads-panel__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--vc-space-2);
      flex: 1 1 auto;
      min-height: 0;
      overflow: auto;
    }

    .followed-threads-panel__item {
      border-bottom: 1px solid var(--vc-border-subtle);
      padding-bottom: var(--vc-space-2);
      display: flex;
      flex-direction: column;
      gap: var(--vc-space-2);
    }

    .followed-threads-panel__meta {
      display: flex;
      flex-direction: column;
      gap: var(--vc-space-1);
      font-size: var(--vc-text-sm);
    }

    .followed-threads-panel__meta span {
      color: var(--vc-text-muted);
    }

    .followed-threads-panel__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--vc-space-2);
    }

    /* Aqui vivia uma copia local do botao de linha -- borda, raio, fundo
       proprio -- repetida nos tres paineis. Os botoes ja levavam a classe
       .vc-row-action, que o app inteiro usa; a regra local ganhava-lhe por
       especificidade e dava-lhes borda onde o resto do app nao tem. */
  `,
})
export class FollowedThreadsPanel {
  readonly ui = ui;
  readonly followed = inject(FollowedThreadsStore);

  formatOrigin(item: FollowedThreadItem): string {
    const raw = (item.channelName ?? '').trim();
    const isDirect = item.channelType === 'Direct' || raw === 'DM';
    if (isDirect) {
      return raw && raw !== 'DM' ? (raw.startsWith('@') ? raw : `@${raw}`) : '@DM';
    }
    if (!raw) return '#';
    return raw.startsWith('#') || raw.startsWith('@') ? raw : `#${raw}`;
  }
}
