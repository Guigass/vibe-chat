import { Component, inject, output } from '@angular/core';
import { PushNotificationService } from '../../../core/services/push-notification.service';
import { Button } from '../button/button';
import { ui } from '../../../core/i18n/strings';

@Component({
  selector: 'vc-in-app-notice',
  standalone: true,
  imports: [Button],
  template: `
    @if (push.notice(); as notice) {
      <div class="vc-notice" role="status" data-testid="in-app-notice">
        <button type="button" class="vc-notice__body" (click)="open.emit()">
          <strong>{{ notice.title }}</strong>
          <span>{{ notice.body }}</span>
        </button>
        <vc-button type="button" variant="ghost" (click)="push.dismissNotice()">{{ ui.close }}</vc-button>
      </div>
    }
  `,
  styles: `
    .vc-notice {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: var(--vc-space-2) 0.75rem;
      border-bottom: 1px solid var(--vc-border);
      background: var(--vc-surface-elevated);
    }
    .vc-notice__body {
      flex: 1;
      display: grid;
      gap: var(--vc-space-1);
      border: 0;
      background: transparent;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }
    .vc-notice__body span {
      color: var(--vc-ink-muted);
      font-size: 0.82rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class InAppNoticeBanner {
  readonly ui = ui;
  readonly push = inject(PushNotificationService);
  readonly open = output<void>();
}
