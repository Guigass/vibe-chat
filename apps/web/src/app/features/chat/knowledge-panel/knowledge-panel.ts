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

      <!-- Com a pagina aberta o aviso sai junto do botao Salvar, a vista de quem
           clicou; sem pagina, no topo. Nunca nos dois lugares. -->
      @if (!knowledge.page() && knowledge.error(); as error) {
        <p class="knowledge__alert" role="alert">{{ error }}</p>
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
            @if (knowledge.error(); as error) {
              <p class="knowledge__alert" role="alert" data-testid="knowledge-alert">{{ error }}</p>
            }
            @if (knowledge.conflict()) {
              <div class="knowledge__alert" role="alert" data-testid="knowledge-conflict">
                <p>{{ ui.knowledgeConflict }}</p>
                <vc-button variant="ghost" type="button" testId="knowledge-reload" (click)="knowledge.reloadPage()">
                  {{ ui.knowledgeReload }}
                </vc-button>
              </div>
            }
            @if (knowledge.mine(); as mine) {
              <div class="knowledge__nota" data-testid="knowledge-mine">
                <p>{{ ui.knowledgeMine }}</p>
                <pre class="knowledge__previa">{{ mine.body }}</pre>
                <vc-button variant="subtle" type="button" testId="knowledge-use-mine" (click)="knowledge.useMine()">
                  {{ ui.knowledgeUseMine }}
                </vc-button>
                <vc-button variant="ghost" type="button" testId="knowledge-discard-mine" (click)="knowledge.discardMine()">
                  {{ ui.knowledgeDiscardMine }}
                </vc-button>
              </div>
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
  styleUrl: './knowledge-panel.scss',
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
    // The notice sits by the Save button; bring it into view when it shows up.
    effect(() => {
      if (!this.knowledge.error() && !this.knowledge.conflict()) return;
      setTimeout(() =>
        document
          .querySelector('[data-testid="knowledge-conflict"], [data-testid="knowledge-alert"]')
          ?.scrollIntoView({ block: 'nearest' }),
      );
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
