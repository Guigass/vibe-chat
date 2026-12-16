import { Component, inject } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { OfflineSyncService } from '../../../core/offline/offline-sync.service';

/* Dados offline sao um ajuste deste aparelho, nao um aviso: moram aqui, junto
 * das outras preferencias, e nao numa faixa fixa no alto de toda tela. */
@Component({
  selector: 'vc-offline-control',
  standalone: true,
  template: `
    @if (offline.ready()) {
      <fieldset class="offline-control">
        <legend>{{ ui.offlineEnable }}</legend>
        <p class="offline-control__hint">
          {{ offline.cryptoMissing() ? ui.offlineCrypto : ui.offlineThisDeviceHint }}
        </p>
        <button
          type="button"
          class="offline-control__action"
          [class.offline-control__action--danger]="offline.enabled()"
          data-testid="offline-data-toggle"
          (click)="toggle()"
        >
          {{ offline.confirmingClear()
            ? ui.offlineConfirmDisable
            : offline.enabled()
              ? ui.offlineDisable
              : ui.offlineTurnOn }}
        </button>
      </fieldset>
    }
  `,
  styles: `
    .offline-control {
      margin: 0;
      padding: var(--vc-space-3);
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-md);
    }
    .offline-control legend {
      padding: 0 var(--vc-space-1);
      font-size: var(--vc-text-sm);
      font-weight: 600;
    }
    .offline-control__hint {
      margin: 0 0 var(--vc-space-2);
      color: var(--vc-ink-muted);
      font-size: var(--vc-text-sm);
      line-height: 1.45;
    }
    .offline-control__action {
      min-height: var(--vc-control-height-sm);
      padding: var(--vc-space-1) 0.75rem;
      border: 1px solid var(--vc-border-control);
      border-radius: var(--vc-radius-sm);
      background: transparent;
      color: var(--vc-ink);
      font: inherit;
      font-size: 0.85rem;
      cursor: pointer;
    }
    /* Apagar o cache local e irreversivel: com os dados ligados, o botao diz
       isso pela cor, e nao so pelo texto. */
    .offline-control__action--danger {
      border-color: color-mix(in srgb, var(--vc-danger) 45%, var(--vc-border-control));
      color: var(--vc-danger);
    }
    .offline-control__action:hover {
      background: color-mix(in srgb, var(--vc-brand) 10%, transparent);
    }
  `,
})
export class OfflineControl {
  readonly ui = ui;
  readonly offline = inject(OfflineSyncService);

  toggle(): void {
    if (!this.offline.enabled()) {
      void this.offline.enable();
      return;
    }
    if (!this.offline.confirmingClear()) {
      this.offline.askClear();
      return;
    }
    void this.offline.clear();
  }
}
