import { Component, inject, signal } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { FormField, FormFieldType, FormSchema } from '../../../core/api/form-api.service';
import { FormStore } from '../../../core/services/form.store';
import { ChannelStore } from '../../../core/services/channel.store';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Button } from '../../../shared/ui/button/button';
import { Input } from '../../../shared/ui/input/input';
import { Select } from '../../../shared/ui/select/select';

@Component({
  selector: 'vc-form-panel',
  standalone: true,
  imports: [IconButton, EmptyState, Button, Input, Select],
  template: `
    <section class="form-panel" [attr.aria-label]="ui.formPanel" data-testid="form-panel">
      <header class="vc-panel__head">
        <h2>{{ ui.formPanel }}</h2>
        <vc-icon-button [label]="ui.closePanel" (click)="forms.closePanel()">
          <span aria-hidden="true">×</span>
        </vc-icon-button>
      </header>
      <p class="form-panel__hint">{{ ui.formVisibilityHint }}</p>
      @if (forms.saveError()) {
        <p class="form-panel__alert" role="alert">{{ forms.saveError() }}</p>
      }
      @if (editing()) {
        <form class="form-panel__form" (submit)="save($event, true)">
          <vc-input
            [label]="ui.formTitleLabel"
            testId="form-title"
            [required]="true"
            [value]="title()"
            (valueChange)="title.set($event)"
          />

          <!-- Cada campo do formulario e um bloco com moldura: numa coluna
               corrida, os quatro controles de um campo encostavam nos do
               campo seguinte e nao se via onde um acabava. -->
          <section class="form-panel__bloco">
            <h3>{{ ui.formFields }}</h3>
            @for (field of fields(); track $index) {
              <div class="form-panel__campo">
                <vc-input
                  [label]="ui.formFieldLabel"
                  [testId]="$index === 0 ? 'form-field-label' : ''"
                  [required]="true"
                  [value]="field.label"
                  (valueChange)="patch($index, { label: $event })"
                />
                <vc-select
                  [label]="ui.formFieldType"
                  [value]="field.type"
                  (valueChange)="patch($index, { type: $any($event) })"
                >
                  <option value="text">{{ ui.formTypeText }}</option>
                  <option value="number">{{ ui.formTypeNumber }}</option>
                  <option value="choice">{{ ui.formTypeChoice }}</option>
                  <option value="date">{{ ui.formTypeDate }}</option>
                  <option value="user">{{ ui.formTypeUser }}</option>
                  <option value="attachment">{{ ui.formTypeAttachment }}</option>
                </vc-select>
                @if (field.type === 'choice') {
                  <vc-input
                    [label]="ui.formOptionsLabel"
                    [value]="field.options.join(', ')"
                    (valueChange)="patch($index, { options: split($event) })"
                  />
                }
                <label class="vc-choice">
                  <input
                    type="checkbox"
                    [checked]="field.hidden"
                    (change)="patch($index, { hidden: checkedOf($event), required: !checkedOf($event) })"
                  />
                  {{ ui.formFieldHidden }}
                </label>
                <button type="button" class="vc-row-action vc-row-action--danger" (click)="remove($index)">
                  {{ ui.formRemoveField }}
                </button>
              </div>
            }
            <vc-button size="sm" variant="ghost" type="button" (click)="add()">{{ ui.formAddField }}</vc-button>
          </section>

          <fieldset class="form-panel__bloco">
            <legend>{{ ui.formReviewers }}</legend>
            @if (!channels.members().length) {
              <!-- Sem esta linha, o bloco ficava com a legenda e mais nada:
                   18px de altura e a impressao de que algo falhou. -->
              <p class="form-panel__hint">{{ ui.formReviewersEmpty }}</p>
            }
            @for (member of channels.members(); track member.userId) {
              <label class="vc-choice">
                <input
                  type="checkbox"
                  [checked]="reviewers().includes(member.userId)"
                  (change)="toggleReviewer(member.userId, checkedOf($event))"
                  [attr.data-testid]="'form-reviewer'"
                />
                {{ member.displayName }}
              </label>
            }
          </fieldset>

          <section class="form-panel__bloco">
            <h3>{{ ui.formApprovalMode }}</h3>
            <vc-select
              [label]="ui.formApprovalMode"
              [value]="mode()"
              (valueChange)="mode.set($any($event))"
            >
              <option value="single">{{ ui.formModeSingle }}</option>
              <option value="n_of_m">{{ ui.formModeQuorum }}</option>
            </vc-select>
            @if (mode() === 'n_of_m') {
              <vc-input
                [label]="ui.formRequiredApprovals"
                type="number"
                min="1"
                [value]="required() + ''"
                (valueChange)="required.set(+$event)"
              />
            }
            <vc-select
              [label]="ui.formOnApproved"
              [value]="onApproved()"
              (valueChange)="onApproved.set($any($event))"
            >
              <option value="none">{{ ui.formOnNone }}</option>
              <option value="message">{{ ui.formOnMessage }}</option>
              <option value="task">{{ ui.formOnTask }}</option>
            </vc-select>
          </section>

          <p class="form-panel__hint">{{ ui.formPreview }}: {{ preview() }}</p>
          <div class="form-panel__actions">
            <vc-button
              size="sm"
              variant="ghost"
              type="button"
              [disabled]="forms.saving()"
              (click)="save($event, false)"
            >{{ ui.formSaveDraft }}</vc-button>
            <vc-button size="sm" type="submit" testId="form-publish" [disabled]="forms.saving()">
              {{ ui.formPublish }}
            </vc-button>
          </div>
        </form>
      } @else if (forms.selected(); as form) {
        <vc-button size="sm" variant="ghost" type="button" (click)="forms.back()">
          {{ ui.formBack }}
        </vc-button>
        <div class="form-panel__titulo">
          <h3>{{ form.title }}</h3>
          <p class="form-panel__hint">{{ statusLabel(form.status) }}</p>
        </div>
        @if (form.canSubmit && form.publishedSchema) {
          <form class="form-panel__form" (submit)="submit($event)">
            @for (field of visible(form.publishedSchema); track field.key) {
              @if (field.type === 'choice') {
                <vc-select
                  [label]="field.label"
                  [testId]="'form-answer-' + field.key"
                  (valueChange)="answer(field.key, $event)"
                >
                  <option value=""></option>
                  @for (option of field.options; track option) {
                    <option [value]="option">{{ option }}</option>
                  }
                </vc-select>
              } @else if (field.type === 'user') {
                <vc-select [label]="field.label" (valueChange)="answer(field.key, $event)">
                  <option value=""></option>
                  @for (member of channels.members(); track member.userId) {
                    <option [value]="member.userId">{{ member.displayName }}</option>
                  }
                </vc-select>
              } @else {
                <vc-input
                  [label]="field.label"
                  [testId]="'form-answer-' + field.key"
                  [type]="inputType(field.type)"
                  (valueChange)="answer(field.key, $event)"
                />
              }
            }
            <vc-button size="sm" type="submit" testId="form-submit" [disabled]="forms.saving()">
              {{ ui.formSubmit }}
            </vc-button>
          </form>
        }
        @if (forms.submissions().length) {
          <section class="form-panel__bloco">
            <h3>{{ ui.formDecisions }}</h3>
            <ul>
              @for (item of forms.submissions(); track item.id) {
                <li class="form-panel__resposta">
                  <p class="form-panel__estado">
                    {{ stateLabel(item.state) }}
                    @if (item.answersPurged) {
                      <span class="form-panel__hint">· {{ ui.formAnswersPurged }}</span>
                    }
                  </p>
                  @if (item.canDecide) {
                    <div class="form-panel__actions">
                      <button type="button" class="vc-row-action" data-testid="form-approve" (click)="forms.decide(item.id, 'approve')">
                        {{ ui.formApprove }}
                      </button>
                      <button type="button" class="vc-row-action vc-row-action--danger" (click)="forms.decide(item.id, 'reject')">
                        {{ ui.formReject }}
                      </button>
                    </div>
                  }
                  @if (item.decisions.length) {
                    <ol class="form-panel__decisoes" [attr.aria-label]="ui.formDecisions">
                      @for (decision of item.decisions; track decision.version) {
                        <li>{{ nameOf(decision.actorUserId) }} · {{ decision.decision === 'approve' ? ui.formApprove : ui.formReject }}</li>
                      }
                    </ol>
                  }
                </li>
              }
            </ul>
          </section>
        }
        @if (form.canEdit) {
          <div class="form-panel__perigo">
            <vc-button size="sm" variant="ghost" type="button" (click)="forms.archive()">
              {{ ui.formArchive }}
            </vc-button>
          </div>
        }
      } @else {
        <vc-button size="sm" type="button" testId="form-create" (click)="start()">
          {{ ui.formCreate }}
        </vc-button>
        @if (forms.loading()) {
          <p class="form-panel__hint">{{ ui.loading }}</p>
        } @else if (forms.error()) {
          <p class="form-panel__alert" role="alert">{{ forms.error() }}</p>
        } @else if (!forms.items().length) {
          <vc-empty-state [title]="ui.formEmpty" [inline]="true" />
        } @else {
          <ul class="form-panel__lista">
            @for (item of forms.items(); track item.id) {
              <li>
                <button
                  type="button"
                  class="form-panel__item"
                  [attr.data-testid]="'form-open'"
                  (click)="forms.open(item.id)"
                >{{ item.title }} · {{ statusLabel(item.status) }}</button>
              </li>
            }
          </ul>
        }
      }
    </section>
  `,
  styles: `
    .form-panel {
      display: grid;
      gap: var(--vc-space-4);
      align-content: start;
      padding: var(--vc-space-3);
      min-width: 0;
    }

    .form-panel h2, .form-panel h3, .form-panel p { margin: 0; }
    .form-panel h2 { font-size: var(--vc-text-sm); }

    .form-panel__bloco h3,
    .form-panel__bloco legend {
      padding: 0;
      color: var(--vc-ink-subtle);
      font-size: var(--vc-text-xs);
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }

    .form-panel__form {
      display: grid;
      gap: var(--vc-space-4);
      min-width: 0;
    }

    .form-panel__bloco {
      display: grid;
      gap: var(--vc-space-3);
      justify-items: start;
      margin: 0;
      padding: 0;
      border: 0;
      min-width: 0;
    }

    .form-panel__bloco > * { width: 100%; }
    .form-panel__bloco > vc-button { width: auto; }

    /* Um campo do formulario em construcao: moldura propria, porque sao
       quatro controles que pertencem um ao outro. */
    .form-panel__campo {
      display: grid;
      gap: var(--vc-space-3);
      justify-items: start;
      width: 100%;
      padding: var(--vc-space-3);
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-md);
      background: var(--vc-surface-elevated);
    }

    .form-panel__campo > vc-input,
    .form-panel__campo > vc-select { width: 100%; }

    .form-panel__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--vc-space-2);
      align-items: center;
    }

    .form-panel__hint { color: var(--vc-ink-muted); font-size: var(--vc-text-sm); }

    .form-panel__alert {
      padding: var(--vc-space-3);
      border: 1px solid var(--vc-danger);
      border-radius: var(--vc-radius-md);
      font-size: var(--vc-text-sm);
    }

    .form-panel ul, .form-panel ol { list-style: none; margin: 0; padding: 0; }
    .form-panel__lista { display: grid; gap: var(--vc-space-1); }

    /* A regra antiga vestia input, select E button com a mesma borda e o
       mesmo raio, e nenhuma altura: os botoes saiam com 26px e os campos com
       a cara deles. */
    .form-panel__item {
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
    }

    .form-panel__item:hover {
      background: color-mix(in srgb, var(--vc-brand) 10%, transparent);
    }

    .form-panel__resposta {
      display: grid;
      gap: var(--vc-space-2);
      padding-block: var(--vc-space-2);
    }

    .form-panel__resposta + .form-panel__resposta {
      border-block-start: 1px solid var(--vc-border);
    }

    .form-panel__estado { font-size: var(--vc-text-sm); }

    .form-panel__decisoes {
      display: grid;
      gap: var(--vc-space-1);
      color: var(--vc-ink-muted);
      font-size: var(--vc-text-xs);
    }

    .form-panel__titulo { display: grid; gap: var(--vc-space-1); }

    .form-panel__perigo {
      padding-block-start: var(--vc-space-3);
      border-block-start: 1px solid var(--vc-border);
    }
  `,
})
export class FormPanel {
  readonly ui = ui;
  readonly forms = inject(FormStore);
  readonly channels = inject(ChannelStore);
  readonly editing = signal(false);
  readonly title = signal('');
  readonly fields = signal<FormField[]>([field()]);
  readonly reviewers = signal<string[]>([]);
  readonly mode = signal<'single' | 'n_of_m'>('single');
  readonly required = signal(1);
  readonly onApproved = signal<'none' | 'message' | 'task'>('none');
  private readonly answers = signal<Record<string, string | number>>({});

  start(): void {
    this.title.set('');
    this.fields.set([field()]);
    this.reviewers.set([]);
    this.mode.set('single');
    this.required.set(1);
    this.onApproved.set('none');
    this.editing.set(true);
  }

  preview(): string {
    return this.fields().filter((item) => !item.hidden).map((item) => item.label).filter(Boolean).join(', ');
  }

  add(): void {
    this.fields.update((items) => items.length >= 20 ? items : [...items, field()]);
  }

  remove(index: number): void {
    this.fields.update((items) => items.filter((_, item) => item !== index));
  }

  patch(index: number, change: Partial<FormField>): void {
    this.fields.update((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...change } : item));
  }

  toggleReviewer(userId: string, checked: boolean): void {
    this.reviewers.update((ids) => checked ? [...new Set([...ids, userId])] : ids.filter((id) => id !== userId));
  }

  async save(event: Event, publish: boolean): Promise<void> {
    event.preventDefault();
    const schema = this.schema();
    if (!schema) return;
    const saved = await this.forms.save(schema, this.title().trim(), publish);
    if (saved) this.editing.set(false);
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    await this.forms.submit(this.answers());
    this.answers.set({});
  }

  answer(key: string, value: string): void {
    this.answers.update((current) => ({ ...current, [key]: value }));
  }

  visible(schema: FormSchema): FormField[] {
    return schema.fields.filter((field) => !field.hidden);
  }

  statusLabel(status: string): string {
    if (status === 'published') return ui.formPublished;
    if (status === 'archived') return ui.formArchived;
    return ui.formDraft;
  }

  stateLabel(state: string): string {
    if (state === 'approved') return ui.formApproved;
    if (state === 'rejected') return ui.formRejected;
    return ui.formPending;
  }

  inputType(type: FormFieldType): string {
    if (type === 'number') return 'number';
    if (type === 'date') return 'date';
    return 'text';
  }

  nameOf(userId: string): string {
    return this.channels.members().find((member) => member.userId === userId)?.displayName ?? userId;
  }

  valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  checkedOf(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  typeOf(event: Event): FormFieldType {
    return (event.target as HTMLSelectElement).value as FormFieldType;
  }

  modeOf(event: Event): 'single' | 'n_of_m' {
    return (event.target as HTMLSelectElement).value as 'single' | 'n_of_m';
  }

  resultOf(event: Event): 'none' | 'message' | 'task' {
    return (event.target as HTMLSelectElement).value as 'none' | 'message' | 'task';
  }

  numberOf(event: Event): number {
    return Number((event.target as HTMLInputElement).value) || 1;
  }

  split(value: string): string[] {
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }

  private schema(): FormSchema | null {
    const fields = this.fields()
      .map((item) => ({ ...item, key: keyOf(item.label), label: item.label.trim() }))
      .filter((item) => item.key && item.label);
    if (!this.title().trim() || !fields.length || !this.reviewers().length) return null;
    return {
      contractVersion: 'form.schema.v1',
      fields,
      approval: {
        mode: this.mode(),
        required: this.mode() === 'single' ? 1 : this.required(),
        reviewerUserIds: this.reviewers(),
      },
      onApproved: this.onApproved(),
    };
  }
}

function field(): FormField {
  return { key: 'reason', type: 'text', label: '', required: true, hidden: false, options: [] };
}

function keyOf(label: string): string {
  const slug = label.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return /^[a-z]/.test(slug) ? slug.slice(0, 40) : `f_${slug}`.slice(0, 40);
}
