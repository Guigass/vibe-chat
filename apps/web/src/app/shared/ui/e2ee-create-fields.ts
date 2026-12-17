import { Component, output } from '@angular/core';
import { ui } from '../../core/i18n/strings';
import { Checkbox } from '../../shared/ui';

@Component({
  imports: [Checkbox],
  selector: 'vc-e2ee-create-fields',
  standalone: true,
  template: `
    <p class="note">{{ ui.e2eeCapabilityBody }}</p>
    <vc-checkbox
      testId="e2ee-ack"
      (changed)="onChange($event)"
      [label]="ui.e2eeAcknowledge"
    />
  `,
  styles: `
    .note {
      display: flex;
      gap: var(--vc-space-2);
      align-items: flex-start;
      margin: 0;
      color: var(--vc-ink-muted);
      font-size: 0.82rem;
      line-height: 1.4;
    }
  `,
})
export class E2eeCreateFields {
  readonly ui = ui;
  readonly acknowledged = output<boolean>();

  onChange(event: Event): void {
    this.acknowledged.emit((event.target as HTMLInputElement).checked);
  }
}
