import { Component, inject } from '@angular/core';
import { IncidentBanner } from '../../../features/chat/incident-banner/incident-banner';
import { AppUpdateService } from '../../../core/services/app-update.service';
import { Button } from '../button/button';
import { ui } from '../../../core/i18n/strings';

@Component({
  selector: 'vc-update-banner',
  standalone: true,
  imports: [Button, IncidentBanner],
  template: `
    <vc-incident-banner />
    @if (updates.updateAvailable()) {
      <div class="vc-update" role="status">
        <span class="vc-update__text">{{ ui.bannerUpdate }}</span>
        <vc-button
          type="button"
          variant="primary"
          [loading]="updates.applying()"
          [disabled]="updates.applying()"
          (click)="onUpdate()"
        >
          {{ ui.bannerRefresh }}
        </vc-button>
      </div>
    }
  `,
  styles: `
    .vc-update {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
      padding: var(--vc-space-2) 0.75rem;
      background: color-mix(in srgb, var(--vc-brand) 14%, var(--vc-surface-elevated));
      color: var(--vc-ink);
      font-size: 0.85rem;
      font-weight: 500;
      border-bottom: 1px solid var(--vc-border);
      animation: vc-update-in 220ms var(--vc-ease-out);
    }

    .vc-update__text {
      letter-spacing: -0.01em;
    }

    .vc-update vc-button {
      flex: 0 0 auto;
    }

    .vc-update ::ng-deep .vc-btn {
      min-height: 2rem;
      padding: var(--vc-space-1) var(--vc-space-3);
      font-size: 0.82rem;
    }

    @keyframes vc-update-in {
      from {
        opacity: 0;
        transform: translateY(-0.25rem);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .vc-update {
        animation: none;
      }
    }
  `,
})
export class UpdateBanner {
  readonly ui = ui;
  readonly updates = inject(AppUpdateService);

  onUpdate(): void {
    void this.updates.applyUpdate();
  }
}
