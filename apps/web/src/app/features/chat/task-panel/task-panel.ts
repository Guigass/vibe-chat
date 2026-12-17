import { Component, inject } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { TaskStore } from '../../../core/services/task.store';
import { TaskItem, TaskListState, TaskView } from '../../../core/api/task-api.service';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Select } from '../../../shared/ui/select/select';
import { Button } from '../../../shared/ui/button/button';
import { Checkbox } from '../../../shared/ui';

@Component({
  selector: 'vc-task-panel',
  standalone: true,
  imports: [Button, Checkbox, EmptyState, IconButton, Select],
  template: `
    <section class="task-panel" [attr.aria-label]="ui.taskPanel" data-testid="task-panel">
      <header class="vc-panel__head">
        <h2>{{ ui.taskPanel }}</h2>
        <vc-icon-button [label]="ui.closePanel" (click)="tasks.closePanel()">
          <span aria-hidden="true">×</span>
        </vc-icon-button>
      </header>
      <p class="task-panel__hint">{{ ui.taskCommentsHint }}</p>
      <div class="task-panel__filters" role="group" [attr.aria-label]="ui.taskPanel">
        <vc-select
          size="sm"
          [ariaLabel]="ui.taskFilterWorkspace"
          [value]="tasks.viewFilter()"
          (valueChange)="onView($event)"
        >
          <option value="workspace">{{ ui.taskFilterWorkspace }}</option>
          <option value="channel">{{ ui.taskFilterChannel }}</option>
          <option value="mine">{{ ui.taskFilterMine }}</option>
        </vc-select>
        <vc-select
          size="sm"
          [ariaLabel]="ui.taskFilterActive"
          [value]="tasks.stateFilter()"
          (valueChange)="onState($event)"
        >
          <option value="active">{{ ui.taskFilterActive }}</option>
          <option value="completed">{{ ui.taskFilterCompleted }}</option>
          <option value="all">{{ ui.taskFilterAll }}</option>
        </vc-select>
        <vc-button size="sm" type="button" testId="task-new" (click)="tasks.beginGlobal()">{{ ui.taskNew }}</vc-button>
      </div>
      @if (tasks.loading()) {
        <p class="task-panel__hint">{{ ui.loading }}</p>
      } @else if (tasks.error()) {
        <p role="alert">{{ tasks.error() }}</p>
      } @else if (!tasks.items().length) {
        <vc-empty-state [title]="ui.taskEmpty" [inline]="true" />
      } @else {
        <ul>
          @for (item of tasks.items(); track item.id) {
            <li>
              <p>
                <strong>{{ item.title }}</strong>
                <span>{{ priorityLabel(item) }}</span>
                <span>{{ stateLabel(item) }}</span>
                @if (item.overdue) {
                  <span data-testid="task-overdue">{{ ui.taskOverdue }}</span>
                }
              </p>
              @if (item.checklist.length) {
                <ul>
                  @for (row of item.checklist; track row.position) {
                    <li>
                      <vc-checkbox
                        [checked]="row.done"
                        (changed)="tasks.toggleChecklist(item, row.position)"
                        [label]="row.text"
                      />
                    </li>
                  }
                </ul>
              }
              <div class="task-panel__actions">
                @if (!item.sourceRedacted) {
                  <button type="button" class="vc-row-action" (click)="tasks.openOrigin(item)">{{ ui.taskOpenOrigin }}</button>
                } @else {
                  <p>{{ ui.taskSourceRemoved }}</p>
                }
                @if (item.state === 'completed') {
                  <button type="button" class="vc-row-action" (click)="tasks.reopen(item)">{{ ui.taskReopen }}</button>
                } @else {
                  <button type="button" class="vc-row-action" data-testid="task-complete" (click)="tasks.complete(item)">{{ ui.taskComplete }}</button>
                }
              </div>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .task-panel {
      display: flex;
      flex-direction: column;
      gap: var(--vc-space-3);
      min-height: 0;
      padding: var(--vc-space-3);
    }
    .task-panel h2,
    .task-panel p { margin: 0; }
    .task-panel h2 { font-size: var(--vc-text-sm); }
    .task-panel__hint { color: var(--vc-ink-muted); font-size: var(--vc-text-sm); }
    /* Tres filtros em flex ficavam com 123px, 139px e 138px -- cada select
       do tamanho do seu rotulo mais comprido -- e o terceiro quebrava para a
       linha de baixo com uma largura que nao batia com nenhum dos de cima.
       Numa grelha de colunas iguais eles alinham, e a fila enche. */
    .task-panel__filters {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr));
      gap: var(--vc-space-2);
    }

    .task-panel__actions { display: flex; flex-wrap: wrap; gap: var(--vc-space-2); }
    /* A regra que vivia aqui vestia select E button com a mesma borda e o
       mesmo raio, e dava aos filtros a altura de um botao pequeno — 32px —
       em vez da de um campo. Os filtros sao vc-select agora, as acoes de item
       usam .vc-row-action, e "Nova tarefa" e um vc-button. */
    .task-panel ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--vc-space-2); }
    .task-panel li { display: grid; gap: 0.25rem; }
    .task-panel label { display: flex; gap: 0.4rem; align-items: flex-start; font-size: var(--vc-text-sm); }
  `,
})
export class TaskPanel {
  readonly ui = ui;
  readonly tasks = inject(TaskStore);

  onView(value: string): void {
    this.tasks.setView(value === 'channel' || value === 'mine' ? value as TaskView : 'workspace');
  }

  onState(value: string): void {
    const state: TaskListState = value === 'completed' || value === 'all' ? value : 'active';
    this.tasks.setState(state);
  }

  priorityLabel(item: TaskItem): string {
    switch (item.priority) {
      case 'low':
        return ui.taskPriorityLow;
      case 'high':
        return ui.taskPriorityHigh;
      case 'urgent':
        return ui.taskPriorityUrgent;
      default:
        return ui.taskPriorityNormal;
    }
  }

  stateLabel(item: TaskItem): string {
    switch (item.state) {
      case 'in_progress':
        return ui.taskStateInProgress;
      case 'completed':
        return ui.taskStateCompleted;
      default:
        return ui.taskStateOpen;
    }
  }
}
