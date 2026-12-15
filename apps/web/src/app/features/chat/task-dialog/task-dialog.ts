import { A11yModule } from '@angular/cdk/a11y';
import { Component, effect, inject, signal } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { TaskStore } from '../../../core/services/task.store';
import { ChannelStore } from '../../../core/services/channel.store';
import { MessageStore } from '../../../core/services/message.store';
import { TaskPriority, TaskVisibility } from '../../../core/api/task-api.service';
import { IconButton, Input, Select, Textarea } from '../../../shared/ui';

@Component({
  selector: 'vc-task-dialog',
  standalone: true,
  imports: [A11yModule, IconButton, Input, Select, Textarea],
  template: `
    @if (tasks.draft(); as draft) {
      <div class="task-dialog__backdrop" (click)="tasks.cancelDraft()"></div>
      <form
        class="task-dialog"
        role="dialog"
        aria-modal="true"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
        [attr.aria-labelledby]="titleId"
        data-testid="task-dialog"
        (submit)="onSubmit($event)"
        (keydown.escape)="$event.stopPropagation(); tasks.cancelDraft()"
      >
        <header>
          <h2 [id]="titleId">{{ ui.taskDialogTitle }}</h2>
          <!-- Chamava a si mesmo de "painel" e fechava escrito, enquanto os
               paineis de verdade fecham no x. -->
          <vc-icon-button [label]="ui.close" (click)="tasks.cancelDraft()">
            <span aria-hidden="true">&times;</span>
          </vc-icon-button>
        </header>
        @if (!draft.messageId) {
          <vc-select
            [label]="ui.taskOriginLabel"
            testId="task-origin"
            [value]="messageId()"
            (valueChange)="messageId.set($event)"
          >
            <option value="">{{ ui.taskOriginEmpty }}</option>
            @for (message of origins(); track message.id) {
              <option [value]="message.id">{{ message.label }}</option>
            }
          </vc-select>
        }
        <vc-input
          [label]="ui.taskTitleLabel"
          [required]="true"
          testId="task-title"
          [value]="title()"
          (valueChange)="title.set($event)"
        />
        <vc-textarea
          [label]="ui.taskDescriptionLabel"
          [value]="description()"
          (valueChange)="description.set($event)"
        />
        <!-- O vc-select ainda nao cobre multipla escolha, que guarda uma lista
             e nao um valor. Ate cobrir, o campo usa a mesma peca .vc-field a
             mao: sem ela ficava com outro fundo e outro raio, o unico diferente
             no meio dos seis migrados. -->
        <div class="vc-field">
          <label class="vc-field__label" for="task-assignees">
            {{ ui.taskAssigneesLabel }}
          </label>
          <select
            id="task-assignees"
            class="vc-field__control"
            multiple
            (change)="onAssignees($event)"
          >
            @for (member of channels.members(); track member.userId) {
              <option [value]="member.userId">{{ member.displayName }}</option>
            }
          </select>
        </div>
        <vc-select
          [label]="ui.taskPriorityLabel"
          [value]="priority()"
          (valueChange)="setPriority($event)"
        >
          <option value="low">{{ ui.taskPriorityLow }}</option>
          <option value="normal">{{ ui.taskPriorityNormal }}</option>
          <option value="high">{{ ui.taskPriorityHigh }}</option>
          <option value="urgent">{{ ui.taskPriorityUrgent }}</option>
        </vc-select>
        <vc-input
          [label]="ui.taskDueLabel"
          type="datetime-local"
          [value]="dueAt()"
          (valueChange)="dueAt.set($event)"
        />
        <vc-textarea
          [label]="ui.taskChecklistLabel"
          [hint]="ui.taskChecklistHint"
          [value]="checklist()"
          (valueChange)="checklist.set($event)"
        />
        <vc-select
          [label]="ui.taskVisibilityLabel"
          [value]="visibility()"
          (valueChange)="setVisibility($event)"
        >
          <option value="channel">{{ ui.taskVisibilityChannel }}</option>
          <option value="restricted">{{ ui.taskVisibilityRestricted }}</option>
        </vc-select>
        @if (tasks.saveError()) {
          <p role="alert">{{ tasks.saveError() }}</p>
        }
        <div class="task-dialog__actions">
          <!-- No rodape de um formulario este botao e Cancelar, nao Fechar. -->
          <button type="button" (click)="tasks.cancelDraft()">{{ ui.cancel }}</button>
          <button type="submit" [disabled]="tasks.saving()">{{ ui.taskCreate }}</button>
        </div>
      </form>
    }
  `,
  styles: `
    .task-dialog__backdrop {
      position: fixed;
      inset: 0;
      background: var(--vc-scrim);
      z-index: var(--vc-z-modal);
    }
    .task-dialog {
      position: fixed;
      z-index: calc(var(--vc-z-modal) + 1);
      top: 12vh;
      left: 50%;
      transform: translateX(-50%);
      width: min(28rem, calc(100vw - 2rem));
      max-height: min(80vh, 40rem);
      overflow: auto;
      display: grid;
      gap: var(--vc-space-3);
      padding: var(--vc-space-4);
      background: var(--vc-surface-elevated);
      color: var(--vc-ink);
      border: 1px solid var(--vc-line);
      border-radius: var(--vc-radius-md);
    }
    .task-dialog header,
    .task-dialog__actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--vc-space-2);
    }
    .task-dialog h2 { margin: 0; font-size: var(--vc-text-sm); }
    /* Estas regras vestiam os campos escritos a mao deste dialogo. Agora os
       campos sao vc-input, vc-select e vc-textarea, que o seletor deste
       componente nao alcanca — entao ela so pegava o ultimo campo a mao e o
       deixava com outro fundo e outro raio, o unico diferente entre os sete.
       Como o campo se veste esta em .vc-field, no styles.scss. */
    .task-dialog button {
      font: inherit;
      color: var(--vc-ink);
      background: transparent;
      border: 1px solid var(--vc-line);
      border-radius: var(--vc-radius-sm);
      padding: var(--vc-space-1) var(--vc-space-3);
    }
    .task-dialog button[type='submit'] {
      background: var(--vc-brand);
      color: var(--vc-on-brand);
      border-color: transparent;
    }
  `,
})
export class TaskDialog {
  readonly ui = ui;
  readonly titleId = 'task-dialog-title';
  readonly tasks = inject(TaskStore);
  readonly channels = inject(ChannelStore);
  private readonly messages = inject(MessageStore);
  readonly title = signal('');
  readonly description = signal('');
  readonly priority = signal<TaskPriority>('normal');
  readonly assigneeUserIds = signal<string[]>([]);
  readonly dueAt = signal('');
  readonly checklist = signal('');
  readonly visibility = signal<TaskVisibility>('channel');
  readonly messageId = signal('');

  constructor() {
    effect(() => {
      if (!this.tasks.draft()) return;
      this.title.set('');
      this.description.set('');
      this.priority.set('normal');
      this.assigneeUserIds.set([]);
      this.dueAt.set('');
      this.checklist.set('');
      this.visibility.set('channel');
      this.messageId.set(this.tasks.draft()?.messageId ?? '');
    });
  }

  origins(): { id: string; label: string }[] {
    const channelId = this.tasks.draft()?.channelId;
    if (!channelId) return [];
    return this.messages.messages()
      .filter((message) => message.channelId === channelId && !message.deletedAt && !message.body.startsWith('<system:'))
      .slice(-8)
      .reverse()
      .map((message) => ({
        id: message.id,
        label: message.body.replace(/\s+/g, ' ').slice(0, 80),
      }));
  }


  onAssignees(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.assigneeUserIds.set(Array.from(select.selectedOptions).map((option) => option.value));
  }

  setPriority(value: string): void {
    this.priority.set(value === 'low' || value === 'high' || value === 'urgent' ? value : 'normal');
  }

  setVisibility(value: string): void {
    this.visibility.set(value === 'restricted' ? 'restricted' : 'channel');
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    const draft = this.tasks.draft();
    const messageId = draft?.messageId || this.messageId();
    if (!this.title().trim() || !messageId) return;
    await this.tasks.submit({
      messageId,
      title: this.title(),
      description: this.description(),
      priority: this.priority(),
      assigneeUserIds: this.assigneeUserIds(),
      dueAt: this.dueAt(),
      visibility: this.visibility(),
      checklistText: this.checklist(),
    });
  }
}
