import { Component, effect, inject, signal } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { KnowledgeStore } from '../../../core/services/knowledge.store';
import { CanvasEditor } from './canvas-editor';
import { CanvasSession } from './canvas-session';
import { Button } from '../../../shared/ui/button/button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { IconButton } from '../../../shared/ui';
import { Input } from '../../../shared/ui/input/input';
import { Select } from '../../../shared/ui/select/select';
import { Textarea } from '../../../shared/ui/textarea/textarea';

@Component({
  selector: 'vc-knowledge-panel',
  standalone: true,
  imports: [CanvasEditor, Button, EmptyState, IconButton, Input, Select, Textarea],
  template: `
    <section class="knowledge-panel" [attr.aria-label]="ui.knowledgePanel" data-testid="knowledge-panel">
      <header class="vc-panel__head">
        <h2>{{ ui.knowledgePanel }}</h2>
        <!-- Os outros seis paineis da coluna fecham no "x"; so este fechava
             numa palavra, com rotulo proprio. -->
        <vc-icon-button [label]="ui.closePanel" (click)="knowledge.closePanel()">
          <span aria-hidden="true">×</span>
        </vc-icon-button>
      </header>

      @if (knowledge.error(); as error) {
        <p class="knowledge__alert" role="alert">{{ error }}</p>
      }
      @if (knowledge.conflict()) {
        <div class="knowledge__alert" role="alert" data-testid="knowledge-conflict">
          <p>{{ ui.knowledgeConflict }}</p>
          <vc-button variant="ghost" type="button" (click)="knowledge.reloadPage()">
            {{ ui.knowledgeReload }}
          </vc-button>
        </div>
      }

      <vc-input
        type="search"
        [ariaLabel]="ui.knowledgeSearch"
        [placeholder]="ui.knowledgeSearch"
        testId="knowledge-search"
        (valueChange)="onSearch($event)"
      />

      <!-- Onze assuntos desciam numa coluna so, sem titulo nem moldura: a
           busca, o formulario de colecao, a lista de colecoes, os resultados,
           o formulario de pagina, a lista de paginas, o editor, a previa, as
           referencias, o historico e o apagar. Cada um no seu bloco, agora. -->
      <section class="knowledge__bloco">
        <h3>{{ ui.knowledgeCollections }}</h3>
        @if (knowledge.canEdit()) {
          <form class="knowledge__form" (submit)="createCollection($event)">
            <vc-input
              [label]="ui.knowledgeCollectionTitle"
              testId="knowledge-collection-title"
              [required]="true"
              [value]="collectionTitle()"
              (valueChange)="collectionTitle.set($event)"
            />
            <vc-select
              [label]="ui.knowledgeScope"
              testId="knowledge-scope"
              [value]="scope()"
              (valueChange)="scope.set($any($event))"
            >
              <option value="workspace">{{ ui.knowledgeScopeWorkspace }}</option>
              <option value="channel">{{ ui.knowledgeScopeChannel }}</option>
            </vc-select>
            <vc-button
              type="submit"
              testId="knowledge-create-collection"
              [disabled]="knowledge.saving()"
            >{{ ui.knowledgeCreateCollection }}</vc-button>
          </form>
        }
        <!-- Sem colecao nenhuma a lista nao entra: uma <ul> vazia nao mostra
             nada e mesmo assim o leitor de tela anuncia "lista, 0 itens". -->
        @if (knowledge.collections().length) {
          <ul class="knowledge__lista">
            @for (collection of knowledge.collections(); track collection.id) {
              <li [class.knowledge__filho]="collection.parentId">
                <button
                  type="button"
                  class="knowledge__item"
                  [class.is-on]="collection.id === knowledge.selectedCollectionId()"
                  (click)="knowledge.selectCollection(collection.id)"
                >{{ collection.title }}</button>
              </li>
            }
          </ul>
        } @else {
          <vc-empty-state [title]="ui.knowledgeCollectionsEmpty" [inline]="true" />
        }
      </section>

      @if (knowledge.results(); as results) {
        <section class="knowledge__bloco">
          <h3>{{ ui.knowledgeResults }}</h3>
          @if (results.length) {
            <ul class="knowledge__lista">
              @for (item of results; track item.id) {
                <li>
                  <button type="button" class="knowledge__item" (click)="knowledge.selectPage(item.id)">
                    {{ item.title }}
                  </button>
                </li>
              }
            </ul>
          } @else {
            <vc-empty-state [title]="ui.knowledgeEmpty" [inline]="true" />
          }
        </section>
      }

      @if (knowledge.selectedCollectionId()) {
        <section class="knowledge__bloco">
          <h3>{{ ui.knowledgePages }}</h3>
          @if (knowledge.canEdit()) {
            <form class="knowledge__form" (submit)="createPage($event)">
              <vc-input
                [label]="ui.knowledgeTitleLabel"
                testId="knowledge-page-title"
                [required]="true"
                [value]="pageTitle()"
                (valueChange)="pageTitle.set($event)"
              />
              <vc-button
                type="submit"
                testId="knowledge-create-page"
                [disabled]="knowledge.saving()"
              >{{ ui.knowledgeCreatePage }}</vc-button>
            </form>
          }
          @if (knowledge.pages().length) {
            <ul class="knowledge__lista">
              @for (item of knowledge.pages(); track item.id) {
                <li>
                  <button type="button" class="knowledge__item" (click)="knowledge.selectPage(item.id)">
                    {{ item.title }}
                  </button>
                </li>
              }
            </ul>
          } @else {
            <vc-empty-state [title]="ui.knowledgeEmpty" [inline]="true" />
          }
        </section>
      }

      @if (knowledge.page(); as page) {
        <section class="knowledge__bloco">
          <!-- O unico bloco sem h3 era este. Os outros seis anunciam-se —
               COLECOES, PAGINAS, PREVIA — e a moldura mudava de sentido a
               meio da coluna: ora a seguir a um titulo, ora a nada. -->
          <h3>{{ ui.knowledgeEdit }}</h3>
          <form class="knowledge__form" (submit)="save($event)">
            @if (knowledge.draftLocal()) {
              <p class="knowledge__nota">{{ ui.knowledgeDraft }}</p>
            }
            <vc-input
              [label]="ui.knowledgeTitleLabel"
              testId="knowledge-edit-title"
              [value]="knowledge.title()"
              (valueChange)="knowledge.setTitle($event)"
            />
            @if (canvas.active()) {
              <vc-canvas-editor [canEdit]="knowledge.canEdit()" [canManage]="knowledge.canManage()" />
            } @else {
              <vc-textarea
                [label]="ui.knowledgeBodyLabel"
                testId="knowledge-body"
                [rows]="8"
                [value]="knowledge.body()"
                (valueChange)="knowledge.setBody($event)"
              />
            }
            @if (knowledge.canEdit()) {
              <vc-button type="submit" testId="knowledge-save" [disabled]="knowledge.saving()">
                {{ ui.knowledgeSave }}
              </vc-button>
            }
          </form>
        </section>

        <section class="knowledge__bloco">
          <h3>{{ ui.knowledgePreview }}</h3>
          <pre class="knowledge__previa" data-testid="knowledge-preview">{{ knowledge.body() }}</pre>
        </section>

        @if (page.references.length) {
          <section class="knowledge__bloco">
            <h3>{{ ui.knowledgeReferences }}</h3>
            <ul class="knowledge__lista">
              @for (ref of page.references; track ref.kind + ref.targetId) {
                <li class="knowledge__linha">
                  {{ ref.state === 'visible' ? (ref.label || ref.kind) : ui.knowledgeRedacted }}
                </li>
              }
            </ul>
          </section>
        }

        <section class="knowledge__bloco">
          <h3>{{ ui.knowledgeHistory }}</h3>
          <ul class="knowledge__lista">
            @for (version of knowledge.history(); track version.version) {
              <li class="knowledge__versao">
                <span>v{{ version.version }}</span>
                @if (knowledge.canManage() && version.version !== page.version) {
                  <vc-button variant="subtle" type="button" (click)="knowledge.restore(version.version)">
                    {{ ui.knowledgeRestore }}
                  </vc-button>
                }
              </li>
            }
          </ul>
        </section>

        @if (knowledge.canManage()) {
          <!-- Apagar e o fim da coluna, separado do que se faz todo dia. -->
          <div class="knowledge__perigo">
            <vc-button variant="ghost" type="button" testId="knowledge-delete" (click)="knowledge.removePage()">
              {{ ui.knowledgeDelete }}
            </vc-button>
          </div>
        }
      }
    </section>
  `,
  styles: `
    .knowledge-panel {
      display: grid;
      gap: var(--vc-space-4);
      align-content: start;
      padding: var(--vc-space-3);
      min-width: 0;
    }

    .knowledge-panel h2, .knowledge-panel h3, .knowledge-panel p { margin: 0; }
    .knowledge-panel h2 { font-size: var(--vc-text-sm); }

    .knowledge__bloco {
      display: grid;
      gap: var(--vc-space-3);
      min-width: 0;
    }

    /* O titulo de cada bloco: menor que o do painel, e so ele diz o que vem
       abaixo. As listas desciam sem nome nenhum. */
    .knowledge__bloco h3 {
      color: var(--vc-ink-subtle);
      font-size: var(--vc-text-xs);
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }

    .knowledge__form {
      display: grid;
      gap: var(--vc-space-3);
      justify-items: stretch;
    }

    .knowledge__lista {
      display: grid;
      gap: var(--vc-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
      min-width: 0;
    }

    /* Um item de lista e um item de lista. A regra antiga vestia input,
       select, textarea E button com a mesma borda e o mesmo raio, entao um
       botao da lista — e o "Nova colecao" — sai'a com a cara de um campo
       vazio. */
    .knowledge__item {
      display: block;
      width: 100%;
      min-height: var(--vc-density-row);
      padding: var(--vc-space-1) var(--vc-space-2);
      border: 0;
      border-radius: var(--vc-radius-row);
      background: transparent;
      color: var(--vc-ink);
      font: inherit;
      text-align: left;
      cursor: pointer;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .knowledge__item:hover {
      background: color-mix(in srgb, var(--vc-brand) 10%, transparent);
    }

    .knowledge__item.is-on {
      background: color-mix(in srgb, var(--vc-brand) 16%, transparent);
      font-weight: 600;
    }

    .knowledge__filho { padding-inline-start: var(--vc-space-3); }

    .knowledge__linha {
      padding: var(--vc-space-1) var(--vc-space-2);
      color: var(--vc-ink-muted);
      font-size: var(--vc-text-sm);
    }

    .knowledge__versao {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--vc-space-2);
      padding-block: var(--vc-space-1);
      color: var(--vc-ink-muted);
      font-size: var(--vc-text-sm);
    }

    .knowledge__alert {
      display: grid;
      gap: var(--vc-space-2);
      justify-items: start;
      padding: var(--vc-space-3);
      border: 1px solid var(--vc-danger);
      border-radius: var(--vc-radius-md);
      color: var(--vc-ink);
      font-size: var(--vc-text-sm);
    }

    .knowledge__nota {
      color: var(--vc-ink-muted);
      font-size: var(--vc-text-xs);
    }

    .knowledge__previa {
      margin: 0;
      padding: var(--vc-space-3);
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-md);
      background: var(--vc-surface-sunken);
      color: var(--vc-ink-muted);
      font: inherit;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .knowledge__perigo {
      padding-block-start: var(--vc-space-3);
      border-block-start: 1px solid var(--vc-border);
      justify-items: start;
      display: grid;
    }
  `,
})
export class KnowledgePanel {
  readonly ui = ui;
  readonly knowledge = inject(KnowledgeStore);
  readonly canvas = inject(CanvasSession);
  readonly collectionTitle = signal('');
  readonly pageTitle = signal('');
  readonly scope = signal<'workspace' | 'channel'>('workspace');

  constructor() {
    effect(() => {
      const page = this.knowledge.page();
      const workspaceId = this.knowledge.workspace();
      if (!this.knowledge.panelOpen() || !page || !workspaceId) {
        this.canvas.close();
        return;
      }
      void this.canvas.open(workspaceId, page.id);
    });
  }

  inputValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  selectValue(event: Event): 'workspace' | 'channel' {
    return (event.target as HTMLSelectElement).value === 'channel' ? 'channel' : 'workspace';
  }

  onSearch(texto: string): void {
    void this.knowledge.search(texto);
  }

  createCollection(event: Event): void {
    event.preventDefault();
    const title = this.collectionTitle().trim();
    if (!title) return;
    void this.knowledge.createCollection(title, this.scope()).then(() => this.collectionTitle.set(''));
  }

  createPage(event: Event): void {
    event.preventDefault();
    const title = this.pageTitle().trim();
    if (!title) return;
    void this.knowledge.createPage(title).then(() => this.pageTitle.set(''));
  }

  save(event: Event): void {
    event.preventDefault();
    if (this.canvas.active()) {
      void this.knowledge.save(this.canvas.committed());
      return;
    }
    void this.knowledge.save();
  }
}
