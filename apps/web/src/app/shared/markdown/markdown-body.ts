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
  /* Os estilos do conteudo mudaram de ficheiro, para o componente que o
     desenha: ver a nota no topo de markdown-blocks.ts. Aqui fica o que e
     mesmo deste -- a caixa. */
  styles: `
    :host {
      display: block;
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
