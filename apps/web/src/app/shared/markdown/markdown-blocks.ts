import { Component, input, output, signal } from '@angular/core';
/* Onde o estilo do markdown passou a viver, e porque.
 *
 * Estas regras estavam todas no markdown-body, que nao desenha nenhum destes
 * elementos: desenha a <div class="vc-md"> e mete o markdown-blocks la dentro.
 * Estilo de componente no Angular e Emulated -- cada regra leva o atributo do
 * seu componente no ultimo seletor -- por isso nenhuma delas alcancava um <p>,
 * um <blockquote>, um <li> ou o bloco de codigo, que nascem noutro componente.
 *
 * Medido na tela: paragrafos com margem 0, citacao com border-left 0, lista
 * com padding-left 0, codigo inline sem fundo, bloco de codigo sem borda nem
 * raio, cabecalho em display:block em vez de flex, e os tokens do realce com a
 * cor do texto normal. Todo markdown de toda mensagem, desde sempre.
 *
 * O .vc-md continua a abrir cada seletor: e so um ancestral, e o atributo vai
 * no elemento final, que agora e deste componente. */
import { ui } from '../../core/i18n/strings';
import { highlightCode, MarkdownBlock } from './restricted-markdown';
import { MarkdownInlines } from './markdown-inlines';

@Component({
  selector: 'vc-markdown-blocks',
  standalone: true,
  imports: [MarkdownBlocks, MarkdownInlines],
  template: `
    @for (block of blocks(); track $index) {
      @switch (block.kind) {
        @case ('paragraph') {
          <p>
            <vc-markdown-inlines
              [inlines]="block.inlines"
              [mentionLabels]="mentionLabels()"
              (mentionClick)="mentionClick.emit($event)"
            />
          </p>
        }
        @case ('code') {
          <div class="vc-md__code-block">
            <div class="vc-md__code-header">
              @if (block.language) {
                <span class="vc-md__code-lang">{{ block.language }}</span>
              }
              <button type="button" class="vc-md__code-copy" (click)="copyCode(block.text)">
                @if (falhou() === block.text) {
                  {{ ui.codeCopyFailed }}
                } @else {
                  {{ copied() === block.text ? ui.codeCopied : ui.codeCopy }}
                }
              </button>
            </div>
            <!-- Tudo numa linha de proposito. O Angular remove espaco entre
                 elementos, menos dentro de <pre>, onde o preserva -- e com
                 razao, porque ali o espaco e conteudo. O resultado era que a
                 indentacao deste ficheiro entrava no bloco: cinquenta e um
                 espacos a abrir, e cada token numa linha propria. Um
                 "const x = 1;" saia em duas linhas, empurrado para a direita.
                 Partir isto de novo por legibilidade parte o que se le na
                 tela. -->
            <!-- prettier-ignore -->
            <pre><code>@for (token of tokensFor(block); track $index) {@if (token.className) {<span [class]="token.className">{{ token.text }}</span>} @else {{{ token.text }}}}</code></pre>
          </div>
        }
        @case ('quote') {
          <blockquote>
            <vc-markdown-blocks
              [blocks]="block.blocks"
              [mentionLabels]="mentionLabels()"
              (mentionClick)="mentionClick.emit($event)"
            />
          </blockquote>
        }
        @case ('ul') {
          <ul>
            @for (item of block.items; track $index) {
              <li>
                <vc-markdown-blocks
                  [blocks]="item"
                  [mentionLabels]="mentionLabels()"
                  (mentionClick)="mentionClick.emit($event)"
                />
              </li>
            }
          </ul>
        }
        @case ('ol') {
          <ol>
            @for (item of block.items; track $index) {
              <li>
                <vc-markdown-blocks
                  [blocks]="item"
                  [mentionLabels]="mentionLabels()"
                  (mentionClick)="mentionClick.emit($event)"
                />
              </li>
            }
          </ol>
        }
      }
    }
  `,
  styles: `
    /* Sem o ".vc-md " a abrir, de proposito. O Angular poe o atributo do
       componente em TODOS os seletores, nao so no ultimo: ".vc-md :where(p)"
       vira ".vc-md[_ngcontent-blocks] :where(p[_ngcontent-blocks])", e o
       .vc-md e a div do markdown-body, que leva outro atributo. A regra
       nunca batia. Aqui dentro o ancestral nao faz falta: a encapsulacao ja
       prende isto ao markdown, e so ao markdown. */
    :where(p) {
      margin: 0;
      white-space: pre-wrap;
      line-height: 1.45;
      word-break: break-word;
    }
    :where(p + p, p + .vc-md__code-block, .vc-md__code-block + p, blockquote, ul, ol) {
      margin-top: var(--vc-space-2);
    }
    :where(code) {
      font-family: var(--vc-font-mono);
      font-size: 0.88em;
      background: var(--vc-surface-elevated);
      border-radius: var(--vc-radius-sm);
      padding: var(--vc-space-1) var(--vc-space-1);
    }
    :where(blockquote) {
      margin: 0;
      padding-left: var(--vc-space-3);
      border-left: 3px solid var(--vc-border);
      color: var(--vc-ink-muted);
    }
    :where(ul, ol) {
      margin: 0;
      padding-left: var(--vc-space-4);
    }
    /* list-style-type herda-se, e a lista de mensagens que envolve isto poe-no
       a none -- os itens de uma lista de markdown nunca tiveram marcador, com
       ou sem a regra acima. Dizer qual e corta a heranca. */
    :where(ul) {
      list-style: disc;
    }
    :where(ol) {
      list-style: decimal;
    }
    :where(li) {
      list-style: inherit;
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
export class MarkdownBlocks {
  readonly blocks = input.required<MarkdownBlock[]>();
  readonly mentionLabels = input<Record<string, string>>({});
  readonly mentionClick = output<string>();
  protected readonly ui = ui;
  readonly copied = signal<string | null>(null);
  /* Copiar pode falhar: sem TLS, sem permissao, ou num navegador que exige
     gesto do utilizador. Sem isto a excecao escapava do await, o "Copiado"
     nunca chegava, e quem carregasse via o botao ficar como estava, sem saber
     que nao tinha nada na area de transferencia. */
  readonly falhou = signal<string | null>(null);
  private volta: ReturnType<typeof setTimeout> | null = null;

  tokensFor(block: Extract<MarkdownBlock, { kind: 'code' }>) {
    return highlightCode(block.language, block.text);
  }

  async copyCode(text: string): Promise<void> {
    if (this.volta !== null) clearTimeout(this.volta);
    try {
      await navigator.clipboard.writeText(text);
      this.falhou.set(null);
      this.copied.set(text);
    } catch {
      this.copied.set(null);
      this.falhou.set(text);
    }
    /* O rotulo volta ao convite: sem isto o botao de um bloco ficava a dizer
       "Copiado" para sempre, e deixava de se poder copiar outra vez com a
       certeza de que a copia era a de agora. */
    this.volta = setTimeout(() => {
      this.copied.set(null);
      this.falhou.set(null);
    }, 2500);
  }
}
