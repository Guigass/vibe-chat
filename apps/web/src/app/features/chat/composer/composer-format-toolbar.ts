import { Component, output } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { IconButton } from '../../../shared/ui';
import { ComposerFormatKind } from './composer-format';

@Component({
  selector: 'vc-composer-format-toolbar',
  standalone: true,
  imports: [IconButton],
  templateUrl: './composer-format-toolbar.html',
  styleUrl: './composer-format-toolbar.scss',
})
export class ComposerFormatToolbar {
  readonly ui = ui;
  readonly format = output<ComposerFormatKind>();

  applyFormat(kind: ComposerFormatKind): void {
    this.format.emit(kind);
  }
}
