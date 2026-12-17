import { Component, input, output } from '@angular/core';
import { ui } from '../../core/i18n/strings';
import { MarkdownInline } from './restricted-markdown';

@Component({
  selector: 'vc-markdown-inlines',
  standalone: true,
  imports: [MarkdownInlines],
  template: `
    @for (inline of inlines(); track $index) {
      @switch (inline.kind) {
        @case ('text') {
          {{ inline.text }}
        }
        @case ('strong') {
          <strong>
            <vc-markdown-inlines
              [inlines]="inline.children"
              [mentionLabels]="mentionLabels()"
              (mentionClick)="mentionClick.emit($event)"
            />
          </strong>
        }
        @case ('em') {
          <em>
            <vc-markdown-inlines
              [inlines]="inline.children"
              [mentionLabels]="mentionLabels()"
              (mentionClick)="mentionClick.emit($event)"
            />
          </em>
        }
        @case ('del') {
          <del>
            <vc-markdown-inlines
              [inlines]="inline.children"
              [mentionLabels]="mentionLabels()"
              (mentionClick)="mentionClick.emit($event)"
            />
          </del>
        }
        @case ('code') {
          <code>{{ inline.text }}</code>
        }
        @case ('mention') {
          @if (clickable(inline); as userId) {
            <button
              type="button"
              class="vc-md__mention"
              (click)="onMentionClick($event, userId)"
            >
              {{ labelFor(inline) }}
            </button>
          } @else {
            <span class="vc-md__mention" [class.vc-md__mention--plain]="!!inline.userId">
              {{ labelFor(inline) }}
            </span>
          }
        }
        @case ('link') {
          <a [href]="inline.href" target="_blank" rel="noopener noreferrer">{{ inline.text }}</a>
        }
        @case ('br') {
          <br />
        }
      }
    }
  `,
  styles: `
    /* strong, em, del, code e a nascem aqui dentro, e por isso o estilo deles
       tem de ser daqui: no markdown-body nunca lhes chegou. Ver a nota de
       markdown-blocks.ts. */
    /* Sem o ".vc-md " a abrir: ver a nota em markdown-blocks.ts. */
    :where(strong) {
      font-weight: 700;
    }
    :where(em) {
      font-style: italic;
    }
    :where(del) {
      text-decoration: line-through;
      color: var(--vc-ink-muted);
    }
    :where(code) {
      font-family: var(--vc-font-mono);
      font-size: 0.88em;
      background: var(--vc-surface-elevated);
      border-radius: var(--vc-radius-sm);
      padding: var(--vc-space-1) var(--vc-space-1);
    }
    :where(a) {
      color: var(--vc-brand);
      text-decoration: underline;
      text-underline-offset: 2px;
      word-break: break-all;
    }
    .vc-md__mention {
      display: inline-flex;
      align-items: center;
      margin: 0;
      padding: 0 var(--vc-space-1);
      border: 0;
      border-radius: var(--vc-radius-sm);
      background: color-mix(in srgb, var(--vc-brand) 18%, transparent);
      color: var(--vc-brand);
      font: inherit;
      font-weight: 600;
      line-height: inherit;
    }
    button.vc-md__mention {
      cursor: pointer;
    }
    button.vc-md__mention:hover,
    button.vc-md__mention:focus-visible {
      background: color-mix(in srgb, var(--vc-brand) 28%, transparent);
      outline: none;
    }
    .vc-md__mention--plain {
      background: transparent;
      color: var(--vc-ink-muted);
      font-weight: 500;
      padding: 0;
    }
  `,
})
export class MarkdownInlines {
  readonly inlines = input.required<MarkdownInline[]>();
  readonly mentionLabels = input<Record<string, string>>({});
  readonly mentionClick = output<string>();

  clickable(inline: Extract<MarkdownInline, { kind: 'mention' }>): string | null {
    const userId = inline.userId;
    if (!userId || !this.mentionLabels()[userId]) return null;
    return userId;
  }

  onMentionClick(event: Event, userId: string): void {
    event.preventDefault();
    event.stopPropagation();
    this.mentionClick.emit(userId);
  }

  labelFor(inline: Extract<MarkdownInline, { kind: 'mention' }>): string {
    if (inline.special === 'here') return ui.mentionHere;
    if (inline.special === 'channel') return ui.mentionChannel;
    const name = this.mentionLabels()[inline.userId ?? ''];
    return name ? `@${name}` : ui.mentionUser;
  }
}
