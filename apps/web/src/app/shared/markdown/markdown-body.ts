import { Component, computed, HostListener, input, output } from '@angular/core';
import { MarkdownDocument, parseRestrictedMarkdown } from './restricted-markdown';
import { MarkdownBlocks } from './markdown-blocks';

@Component({
  selector: 'vc-markdown-body',
  standalone: true,
  imports: [MarkdownBlocks],
  template: `
    <div class="vc-md" (copy)="onCopy($event)">
      <vc-markdown-blocks
        [blocks]="document().blocks"
        [mentionLabels]="mentionLabels()"
        (mentionClick)="mentionClick.emit($event)"
      />
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .vc-md :where(p) {
      margin: 0;
      white-space: pre-wrap;
      line-height: 1.45;
      word-break: break-word;
    }
    .vc-md :where(p + p, p + .vc-md__code-block, .vc-md__code-block + p, blockquote, ul, ol) {
      margin-top: var(--vc-space-2);
    }
    .vc-md :where(strong) {
      font-weight: 700;
    }
    .vc-md :where(em) {
      font-style: italic;
    }
    .vc-md :where(del) {
      text-decoration: line-through;
      color: var(--vc-ink-muted);
    }
    .vc-md :where(code) {
      font-family: var(--vc-font-mono);
      font-size: 0.88em;
      background: var(--vc-surface-elevated);
      border-radius: var(--vc-radius-sm);
      padding: var(--vc-space-1) var(--vc-space-1);
    }
    .vc-md :where(a) {
      color: var(--vc-brand);
      text-decoration: underline;
      text-underline-offset: 2px;
      word-break: break-all;
    }
    .vc-md :where(blockquote) {
      margin: 0;
      padding-left: var(--vc-space-3);
      border-left: 3px solid var(--vc-border);
      color: var(--vc-ink-muted);
    }
    .vc-md :where(ul, ol) {
      margin: 0;
      padding-left: var(--vc-space-4);
    }
    .vc-md__code-block {
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-sm);
      background: var(--vc-surface-elevated);
      overflow: hidden;
    }
    .vc-md__code-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
      padding: 0.25rem var(--vc-space-2);
      border-bottom: 1px solid var(--vc-border);
      font-size: 0.72rem;
      color: var(--vc-ink-subtle);
    }
    .vc-md__code-copy {
      border: 0;
      background: transparent;
      color: var(--vc-brand);
      font: inherit;
      cursor: pointer;
      padding: 0;
    }
    .vc-md__code-block pre {
      margin: 0;
      padding: var(--vc-space-2) var(--vc-space-3);
      overflow-x: auto;
    }
    .vc-md__code-block code {
      display: block;
      background: transparent;
      padding: 0;
      font-family: var(--vc-font-mono);
      font-size: 0.82rem;
      line-height: 1.45;
      white-space: pre;
    }
    .sql-kw,
    .js-kw {
      color: color-mix(in srgb, var(--vc-brand) 78%, var(--vc-ink));
      font-weight: 600;
    }
    .json-str {
      color: color-mix(in srgb, var(--vc-success) 70%, var(--vc-ink));
    }
    .json-lit {
      color: color-mix(in srgb, var(--vc-brand) 60%, var(--vc-ink));
    }
    .json-num {
      color: color-mix(in srgb, var(--vc-warning) 70%, var(--vc-ink));
    }
  `,
})
export class MarkdownBody {
  readonly source = input.required<string>();
  readonly mentionLabels = input<Record<string, string>>({});
  readonly mentionClick = output<string>();
  readonly document = computed<MarkdownDocument>(() => parseRestrictedMarkdown(this.source()));

  @HostListener('copy', ['$event'])
  onCopy(event: ClipboardEvent): void {
    event.preventDefault();
    void navigator.clipboard.writeText(this.source());
  }
}
