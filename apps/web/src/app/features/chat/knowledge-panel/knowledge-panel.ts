import {
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { fillTemplate, ui } from '../../../core/i18n/strings';
import { KnowledgeErrorPlace, KnowledgeStore } from '../../../core/services/knowledge.store';
import { InView, keepFocus } from '../../admin/in-view';
import { CanvasEditor } from './canvas-editor';
import { CanvasSession } from './canvas-session';
import { sameCaret } from './text-changes';
import { Button } from '../../../shared/ui/button/button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { IconButton } from '../../../shared/ui';
import { Input } from '../../../shared/ui/input/input';
import { Select } from '../../../shared/ui/select/select';
import { Textarea } from '../../../shared/ui/textarea/textarea';

@Component({
  selector: 'vc-knowledge-panel',
  standalone: true,
  imports: [CanvasEditor, Button, EmptyState, IconButton, InView, Input, Select, Textarea],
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

      <!-- O erro sai uma vez so, no bloco onde a pessoa clicou, e se traz para
           a vista. No topo, so o que nao e de bloco nenhum. -->
      @if (errorAt('top'); as error) {
        <p class="knowledge__alert" role="alert" data-testid="knowledge-alert" vcInView>{{ error }}</p>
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
        @if (errorAt('collections'); as error) {
          <p class="knowledge__alert" role="alert" data-testid="knowledge-alert" vcInView>{{ error }}</p>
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
          @if (errorAt('pages'); as error) {
            <p class="knowledge__alert" role="alert" data-testid="knowledge-alert" vcInView>{{ error }}</p>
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
          <form #editor class="knowledge__form" (submit)="save($event)">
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
            <!-- O que a pessoa escreveu e ainda nao salvou: uma caixa por texto, a mais nova por
                 ultimo, ate ela escolher. O longo rola la dentro, para os botoes ficarem a vista. -->
            @for (mine of knowledge.mine(); track mine.id) {
              <div
                #note
                vcInView
                class="knowledge__minha"
                role="group"
                tabindex="-1"
                [attr.aria-label]="mineLabel(mine.version)"
                data-testid="knowledge-mine"
              >
                <p class="knowledge__nota">{{ mineLabel(mine.version) }}</p>
                @if (mine.title; as title) {
                  <p>{{ ui.knowledgeTitleLabel }}: {{ title }}</p>
                }
                @if (mine.body; as body) {
                  <pre class="knowledge__previa" tabindex="0">{{ body }}</pre>
                }
                <div class="knowledge__acoes">
                  @if (knowledge.canEdit()) {
                    <vc-button variant="subtle" size="sm" testId="knowledge-use-mine" (click)="useMine(mine.id)">
                      {{ ui.knowledgeUseMine }}
                    </vc-button>
                  }
                  <vc-button variant="ghost" size="sm" testId="knowledge-discard-mine" (click)="discardMine(mine.id)">
                    {{ ui.knowledgeDiscardMine }}
                  </vc-button>
                </div>
              </div>
            }
            @if (errorAt('page'); as error) {
              <p class="knowledge__alert" role="alert" data-testid="knowledge-alert" vcInView>{{ error }}</p>
            }
            @if (knowledge.conflict()) {
              <div class="knowledge__alert" role="alert" data-testid="knowledge-conflict" vcInView>
                <p>{{ ui.knowledgeConflict }}</p>
                <vc-button variant="ghost" testId="knowledge-reload" (click)="reloadPage()">
                  {{ ui.knowledgeReload }}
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

  private readonly editor = viewChild<ElementRef<HTMLElement>>('editor');
  private readonly notes = viewChildren<ElementRef<HTMLElement>>('note');
  /** Save, or the first field for someone who cannot save. */
  private readonly afterChoice = () => {
    const form = this.editor()?.nativeElement;
    return form && (submitOf(form) ?? form.querySelector<HTMLElement>('input'));
  };
  private readonly newestNote = () => this.notes().at(-1)?.nativeElement;
  /** Where the body is written, alone or together. */
  private readonly bodyField = (caret?: number) => {
    const field = this.editor()?.nativeElement.querySelector('textarea');
    if (caret !== undefined) field?.setSelectionRange(caret, caret);
    return field;
  };
  /** In co-editing a note comes and goes by itself, maybe with the button that has the focus. */
  private readonly notesChanged = () => {
    const focused = document.activeElement;
    if (this.notes().some((note) => note.nativeElement.contains(focused))) keepFocus(this.afterChoice);
  };

  constructor() {
    // The shell takes the panel away when it closes, and its effects go with it.
    inject(DestroyRef).onDestroy(() => this.canvas.close());
    // Back on screen, maybe hours later, it shows the page of now.
    void this.knowledge.reloadPage();
    effect(() => {
      const page = this.knowledge.page();
      const workspaceId = this.knowledge.workspaceId();
      if (!this.knowledge.panelOpen() || !page || !workspaceId) {
        this.canvas.close();
        return;
      }
      untracked(() => {
        void this.canvas.open(workspaceId, page.id, this.knowledge.sharedNotes(page, this.notesChanged));
      });
    });
    // Co-editing takes the place of the plain field. Text not saved there waits in a note.
    effect(() => {
      if (!this.knowledge.page() || !this.canvas.active()) return;
      untracked(() => {
        const plain = this.bodyField();
        const caret = plain ? sameCaret(plain.value, plain.selectionStart, this.canvas.body()) : 0;
        if (this.knowledge.setBodyAside()) keepFocus(this.newestNote);
        // It takes the focus with it when it goes: the next keys would write nothing.
        else if (plain === document.activeElement) keepFocus(() => this.bodyField(caret));
      });
    });
  }

  errorAt(place: KnowledgeErrorPlace): string | null {
    const error = this.knowledge.error();
    return error?.place === place ? error.text : null;
  }

  mineLabel(version: number): string {
    return fillTemplate(ui.knowledgeMine, { version });
  }

  onSearch(texto: string): void {
    void this.knowledge.search(texto);
  }

  async createCollection(event: Event): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLElement;
    const title = this.collectionTitle().trim();
    if (title && (await this.knowledge.createCollection(title, this.scope()))) this.collectionTitle.set('');
    keepFocus(() => submitOf(form));
  }

  async createPage(event: Event): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLElement;
    const title = this.pageTitle().trim();
    if (title && (await this.knowledge.createPage(title))) this.pageTitle.set('');
    keepFocus(() => submitOf(form));
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    await this.knowledge.save(this.canvas.active());
    keepFocus(this.afterChoice);
  }

  async reloadPage(): Promise<void> {
    await this.knowledge.reloadPage();
    keepFocus(() => this.newestNote() ?? this.afterChoice());
  }

  useMine(id: string): void {
    // In co-editing the text is everyone's: mine goes in as one edit, and "Desfazer" brings it back to the notes.
    this.knowledge.useMine(id, this.canvas.active() ? (note) => this.canvas.put(note) : undefined);
    keepFocus(this.afterChoice);
  }

  discardMine(id: string): void {
    this.knowledge.discardMine(id);
    keepFocus(this.afterChoice);
  }
}

function submitOf(form: HTMLElement): HTMLElement | null {
  return form.querySelector<HTMLElement>('button[type="submit"]');
}
