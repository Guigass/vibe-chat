import { Component, inject } from '@angular/core';
import { PushNotificationService } from '../../../core/services/push-notification.service';
import { Button } from '../button/button';
import { ui } from '../../../core/i18n/strings';

@Component({
  selector: 'vc-push-opt-in-banner',
  standalone: true,
  imports: [Button],
  template: `
    @if (push.bannerOpen()) {
      <div class="vc-push" role="status" data-testid="push-opt-in">
        <span class="vc-push__text">{{ ui.bannerPushAsk }}</span>
        <div class="vc-push__actions">
          <vc-button type="button" variant="ghost" (click)="push.dismissBanner()">{{ ui.bannerNotNow }}</vc-button>
          <vc-button
            type="button"
            variant="primary"
            [loading]="push.busy()"
            [disabled]="push.busy()"
            (click)="push.enablePush()"
          >
            {{ ui.bannerEnable }}
          </vc-button>
        </div>
      </div>
    } @else if (push.permissionDenied()) {
      <div class="vc-push" role="status" data-testid="push-denied">
        <span class="vc-push__text">
          {{ ui.bannerPushBlocked }}
        </span>
        <vc-button type="button" variant="ghost" (click)="push.permissionDenied.set(false)">{{ ui.close }}</vc-button>
      </div>
    }
  `,
  styles: `
    .vc-push {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      padding: var(--vc-space-2) 0.75rem;
      background: color-mix(in srgb, var(--vc-brand) 14%, var(--vc-surface-elevated));
      color: var(--vc-ink);
      font-size: 0.85rem;
      font-weight: 500;
      border-bottom: 1px solid var(--vc-border);
    }

    .vc-push__actions {
      display: flex;
      gap: var(--vc-space-2);
    }

    .vc-push ::ng-deep .vc-btn {
      min-height: 2rem;
      padding: var(--vc-space-1) var(--vc-space-3);
      font-size: 0.82rem;
    }
  `,
})
export class PushOptInBanner {
  readonly ui = ui;
  readonly push = inject(PushNotificationService);
}
