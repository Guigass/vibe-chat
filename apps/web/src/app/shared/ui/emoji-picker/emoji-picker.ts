import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  CdkConnectedOverlay,
  CdkOverlayOrigin,
  Overlay,
  type ConnectedPosition,
} from '@angular/cdk/overlay';
import { ScrollingModule } from '@angular/cdk/scrolling';
import { A11yModule } from '@angular/cdk/a11y';
import {
  categoryLabel,
  loadEmojiCatalog,
  readRecentEmojis,
  rememberRecentEmoji,
  searchEmojis,
  type EmojiCatalog,
  type EmojiCategory,
  type EmojiLocale,
} from '../../emoji/emoji-data';
import { fillTemplate, ui } from '../../../core/i18n/strings';

@Component({
  selector: 'vc-emoji-picker',
  standalone: true,
  imports: [A11yModule, ScrollingModule, CdkConnectedOverlay, CdkOverlayOrigin],
  template: `
    <span class="emoji-picker__origin" cdkOverlayOrigin #origin="cdkOverlayOrigin"></span>
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="8"
      [cdkConnectedOverlayScrollStrategy]="scrollStrategy"
      [cdkConnectedOverlayHasBackdrop]="true"
      [cdkConnectedOverlayBackdropClass]="'cdk-overlay-transparent-backdrop'"
      (backdropClick)="closed.emit()"
      (detach)="onDetach()"
    >
      <div
        class="emoji-picker"
        role="dialog"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
        aria-modal="true"
        [attr.aria-label]="ui.emojiPickerTitle"
        (keydown)="onPanelKeydown($event)"
      >
        <div class="emoji-picker__search">
          <input
            #searchInput
            cdkFocusInitial
            type="search"
            [value]="query()"
            (input)="onSearchInput($event)"
            [placeholder]="ui.emojiSearchPh"
            [attr.aria-label]="ui.emojiSearchAria"
          />
        </div>

        @if (query().trim()) {
          <div class="emoji-picker__section">
            <p class="emoji-picker__heading">{{ ui.emojiResults }}</p>
            <cdk-virtual-scroll-viewport itemSize="36" class="emoji-picker__viewport">
              <div class="emoji-picker__grid">
                @for (emoji of searchResults(); track emoji) {
                  <button
                    type="button"
                    class="emoji-picker__emoji"
                    [class.is-active]="emoji === activeEmoji()"
                    [attr.aria-label]="fillTemplate(ui.emojiInsert, { emoji })"
                    (click)="pick(emoji)"
                  >
                    {{ emoji }}
                  </button>
                }
              </div>
            </cdk-virtual-scroll-viewport>
          </div>
        } @else {
          <div class="emoji-picker__tabs" role="group" [attr.aria-label]="ui.emojiCategories">
            @if (recentEmojis().length) {
              <button
                type="button"

                [attr.aria-pressed]="activeCategoryId() === 'recent'"
                [class.is-active]="activeCategoryId() === 'recent'"
                (click)="activeCategoryId.set('recent')"
              >
                {{ ui.emojiRecent }}
              </button>
            }
            @for (category of categories(); track category.id) {
              <button
                type="button"

                [attr.aria-pressed]="activeCategoryId() === category.id"
                [class.is-active]="activeCategoryId() === category.id"
                (click)="activeCategoryId.set(category.id)"
              >
                {{ labelFor(category) }}
              </button>
            }
          </div>

          <div class="emoji-picker__section">
            <p class="emoji-picker__heading">{{ activeHeading() }}</p>
            <cdk-virtual-scroll-viewport itemSize="36" class="emoji-picker__viewport">
              <div class="emoji-picker__grid">
                @for (emoji of visibleEmojis(); track emoji) {
                  <button
                    type="button"
                    class="emoji-picker__emoji"
                    [class.is-active]="emoji === activeEmoji()"
                    [attr.aria-label]="fillTemplate(ui.emojiInsert, { emoji })"
                    (click)="pick(emoji)"
                  >
                    {{ emoji }}
                  </button>
                }
              </div>
            </cdk-virtual-scroll-viewport>
          </div>
        }
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      display: block;
      pointer-events: none;
    }
    .emoji-picker__origin {
      display: block;
      width: 100%;
      height: 100%;
    }
    .emoji-picker {
      width: min(20rem, 92vw);
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-md);
      background: var(--vc-surface-elevated);
      box-shadow: var(--vc-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.12));
      padding: var(--vc-space-2);
      display: grid;
      gap: var(--vc-space-2);
    }
    .emoji-picker__search input {
      width: 100%;
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-sm);
      background: var(--vc-surface);
      color: var(--vc-ink);
      font: inherit;
      font-size: 0.82rem;
      padding: var(--vc-space-2) var(--vc-space-2);
    }
    .emoji-picker__tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem;
    }
    .emoji-picker__tabs button {
      border: 0;
      background: transparent;
      color: var(--vc-ink-muted);
      font: inherit;
      font-size: 0.72rem;
      padding: 0.25rem var(--vc-space-2);
      border-radius: var(--vc-radius-sm);
      cursor: pointer;
    }
    .emoji-picker__tabs button.is-active,
    .emoji-picker__tabs button:hover,
    .emoji-picker__tabs button:focus-visible {
      background: color-mix(in srgb, var(--vc-brand) 14%, transparent);
      color: var(--vc-ink);
    }
    .emoji-picker__heading {
      margin: 0 0 0.25rem;
      font-size: 0.72rem;
      color: var(--vc-ink-subtle);
    }
    .emoji-picker__viewport {
      height: 11rem;
      width: 100%;
    }
    .emoji-picker__grid {
      display: grid;
      grid-template-columns: repeat(8, minmax(0, 1fr));
      gap: var(--vc-space-1);
      padding-bottom: 0.25rem;
    }
    .emoji-picker__emoji {
      border: 0;
      background: transparent;
      font-size: 1.15rem;
      line-height: 1;
      width: 2rem;
      height: 2rem;
      border-radius: var(--vc-radius-sm);
      cursor: pointer;
    }
    .emoji-picker__emoji:hover,
    .emoji-picker__emoji:focus-visible,
    .emoji-picker__emoji.is-active {
      background: color-mix(in srgb, var(--vc-brand) 14%, transparent);
    }
  `,
})
export class EmojiPicker {
  readonly ui = ui;
  readonly fillTemplate = fillTemplate;
  private readonly overlay = inject(Overlay);
  readonly scrollStrategy = this.overlay.scrollStrategies.reposition();

  readonly open = input(false);
  readonly locale = input<'pt' | 'en' | 'pt-BR'>('pt');
  readonly select = output<string>();
  readonly closed = output<void>();

  readonly query = signal('');
  readonly catalog = signal<EmojiCatalog | null>(null);
  readonly activeCategoryId = signal('smileys');
  readonly activeEmoji = signal<string | null>(null);
  readonly recentEmojis = signal<string[]>(readRecentEmojis());

  readonly positions: ConnectedPosition[] = [
    {
      originX: 'start',
      originY: 'top',
      overlayX: 'start',
      overlayY: 'bottom',
      offsetY: -6,
    },
    {
      originX: 'start',
      originY: 'bottom',
      overlayX: 'start',
      overlayY: 'top',
      offsetY: 6,
    },
    {
      originX: 'end',
      originY: 'top',
      overlayX: 'end',
      overlayY: 'bottom',
      offsetY: -6,
    },
    {
      originX: 'end',
      originY: 'bottom',
      overlayX: 'end',
      overlayY: 'top',
      offsetY: 6,
    },
  ];

  readonly categories = computed(() => this.catalog()?.categories ?? []);
  readonly searchResults = computed(() => {
    const catalog = this.catalog();
    if (!catalog) return [];
    return searchEmojis(catalog, this.query(), this.catalogLocale());
  });
  readonly visibleEmojis = computed(() => {
    if (this.activeCategoryId() === 'recent') {
      return this.recentEmojis();
    }
    const category = this.categories().find((item) => item.id === this.activeCategoryId());
    return category?.emojis ?? [];
  });
  readonly activeHeading = computed(() => {
    if (this.activeCategoryId() === 'recent') {
      return ui.emojiRecentlyUsed;
    }
    const category = this.categories().find((item) => item.id === this.activeCategoryId());
    return category ? categoryLabel(category, this.catalogLocale()) : '';
  });

  constructor() {
    void loadEmojiCatalog().then((catalog) => {
      this.catalog.set(catalog);
      if (this.recentEmojis().length) {
        this.activeCategoryId.set('recent');
      } else if (catalog.categories[0]) {
        this.activeCategoryId.set(catalog.categories[0].id);
      }
    });

    effect(() => {
      if (!this.open()) {
        this.query.set('');
        this.activeEmoji.set(null);
        return;
      }
    });
  }

  onDetach(): void {
    if (this.open()) {
      this.closed.emit();
    }
  }

  labelFor(category: EmojiCategory): string {
    return categoryLabel(category, this.catalogLocale());
  }

  private catalogLocale(): EmojiLocale {
    return this.locale() === 'en' ? 'en' : 'pt';
  }

  onSearchInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.activeEmoji.set(null);
  }

  pick(emoji: string): void {
    rememberRecentEmoji(emoji);
    this.recentEmojis.set(readRecentEmojis());
    this.select.emit(emoji);
    this.closed.emit();
  }

  onPanelKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closed.emit();
      return;
    }

    const panel = event.currentTarget as HTMLElement;
    const target = event.target as HTMLElement;
    const buttons = Array.from(panel.querySelectorAll<HTMLButtonElement>('.emoji-picker__emoji'));
    const index = buttons.indexOf(target as HTMLButtonElement);
    if (target instanceof HTMLInputElement) {
      // Preserve native caret movement and editing in the search input.
      if (event.key === 'ArrowDown' && buttons.length) {
        event.preventDefault();
        buttons[0].focus();
      }
      return;
    }
    if (index < 0) return;
    const delta: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 8, ArrowUp: -8 };
    if (!(event.key in delta)) return; // Enter/Space activate the actual focused button.
    event.preventDefault();
    const next = Math.max(0, Math.min(buttons.length - 1, index + delta[event.key]));
    buttons[next].focus();
  }
}