import { Component, input, output } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { MentionAutocompleteItem } from '../../../shared/markdown/mention-tokens';
import { Avatar } from '../../../shared/ui/avatar/avatar';

@Component({
  selector: 'vc-mention-autocomplete',
  standalone: true,
  imports: [Avatar],
  template: `
    @if (open() && items().length) {
      <ul class="mention-menu" role="listbox" [attr.aria-label]="ui.mentionsHeading">
        @for (item of items(); track trackItem(item); let index = $index) {
          <li class="mention-menu__row">
            @if (item.kind === 'user' && item.userId) {
              <button type="button" class="mention-menu__profile" [attr.aria-label]="ui.profileView" (mousedown)="onOpen($event, item)" (click)="onOpen($event, item)">
                <vc-avatar [name]="item.displayName" [authPath]="item.avatarUrl" [size]="20" />
              </button>
            }
            <button
              type="button"
              role="option"
              [attr.aria-selected]="index === activeIndex()"
              [class.is-active]="index === activeIndex()"
              (mousedown)="onPick($event, item)"
              (click)="onPick($event, item)"
            >
              <span class="mention-menu__name">{{ item.displayName }}</span>
              @if (item.subtitle) {
                <span class="mention-menu__subtitle">{{ item.subtitle }}</span>
              }
            </button>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .mention-menu {
      list-style: none;
      margin: 0;
      padding: 0.25rem;
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-md);
      background: var(--vc-surface-elevated);
      box-shadow: var(--vc-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.12));
      max-height: 14rem;
      overflow: auto;
    }
    .mention-menu__row { display: flex; align-items: center; gap: 0.25rem; }
    .mention-menu__profile { width: auto; flex: 0 0 auto; padding: 0.2rem; }
    .mention-menu button {
      width: 100%;
      display: grid;
      gap: var(--vc-space-1);
      text-align: left;
      border: 0;
      background: transparent;
      color: var(--vc-ink);
      border-radius: var(--vc-radius-sm);
      padding: var(--vc-space-2) var(--vc-space-2);
      cursor: pointer;
      font: inherit;
    }
    .mention-menu button.is-active,
    .mention-menu button:hover,
    .mention-menu button:focus-visible {
      background: color-mix(in srgb, var(--vc-brand) 14%, transparent);
    }
    .mention-menu__name {
      font-weight: 600;
    }
    .mention-menu__subtitle {
      font-size: 0.75rem;
      color: var(--vc-ink-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class MentionAutocomplete {
  readonly ui = ui;
  readonly open = input(false);
  readonly items = input<MentionAutocompleteItem[]>([]);
  readonly activeIndex = input(0);
  readonly select = output<MentionAutocompleteItem>();
  readonly openProfile = output<MentionAutocompleteItem>();

  trackItem(item: MentionAutocompleteItem): string {
    return item.kind === 'user' ? `user-${item.userId}` : item.kind;
  }

  onPick(event: Event, item: MentionAutocompleteItem): void {
    event.preventDefault();
    event.stopPropagation();
    this.select.emit(item);
  }

  onOpen(event: Event, item: MentionAutocompleteItem): void {
    event.preventDefault();
    event.stopPropagation();
    this.openProfile.emit(item);
  }
}
