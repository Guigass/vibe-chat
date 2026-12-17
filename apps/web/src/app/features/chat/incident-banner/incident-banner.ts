import { Component, effect, inject, signal, input} from '@angular/core';
import { IncidentApiService, IncidentDetail, IncidentSeverity } from '../../../core/api/incident-api.service';
import { translateErrorCode, ui } from '../../../core/i18n/strings';
import { ChannelStore } from '../../../core/services/channel.store';
/* Caminho direto, e nao o barril shared/ui: o barril exporta o update-banner,
   que importa este componente, e o ciclo deixava o Shell sem definicao em
   tempo de teste ("Cannot read properties of undefined (reading 'cmp')"). */
import { Button } from '../../../shared/ui/button/button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Input } from '../../../shared/ui/input/input';
import { Select } from '../../../shared/ui/select/select';

@Component({
  selector: 'vc-incident-banner',
  standalone: true,
  imports: [Button, EmptyState, Input, Select],
  template: `
    <!-- Este banner nasce em dois sitios: no aviso do topo e dentro do
         painel de membros, que e onde se declara um incidente. Quando ha
         um incidente aberto, os dois caiam neste ramo e desenhavam o mesmo
         cartao duas vezes, com dois pares de botoes de mitigar e resolver
         no mesmo ecra. Agora cada um tem o seu papel: o topo avisa e
         conduz o incidente, o painel so abre um novo. -->
    @if (incident(); as room) {
      @if (!permiteDeclarar()) {
      <section class="incident" [attr.data-severity]="room.severity" data-testid="incident-banner" [attr.aria-label]="ui.incidentBanner">
        <div class="incident__row">
          <p>
            <strong>{{ room.title }}</strong>
            <span data-testid="incident-severity">{{ severityLabel(room.severity) }}</span>
            <span data-testid="incident-status">{{ statusLabel(room.status) }}</span>
          </p>
          <div class="incident__actions">
            @if (room.status === 'declared') {
              <vc-button type="button" testId="incident-mitigate" (click)="transition('mitigating')">{{ ui.incidentMitigate }}</vc-button>
            }
            @if (room.status === 'mitigating' && !confirming()) {
              <vc-button type="button" testId="incident-resolve" (click)="confirming.set(true)">{{ ui.incidentResolve }}</vc-button>
            }
            @if (confirming()) {
              <vc-button type="button" testId="incident-resolve-confirm" (click)="transition('resolved')">{{ ui.incidentResolveConfirm }}</vc-button>
            }
            <vc-button variant="ghost" type="button" testId="incident-command" [attr.aria-expanded]="open()" (click)="open.set(!open())">{{ ui.incidentCommand }}</vc-button>
          </div>
        </div>
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
        @if (open()) {
          <div class="incident__panel" data-testid="incident-panel">
            <h2>{{ ui.incidentSteps }}</h2>
            <!-- Os spans vinham nus, e span e inline: o nome do passo, o seu
                 estado e o aviso de falha saiam colados numa palavra so. -->
            <ul class="incident__list">
              @for (step of room.steps; track step.id) {
                <li class="incident__step">
                  <span class="incident__step-name">{{ stepLabel(step.code) }}</span>
                  <span class="incident__meta">{{ step.status }}</span>
                  @if (room.status !== 'resolved') {
                    <vc-button variant="subtle" type="button" (click)="run(step.id)">{{ ui.incidentRunStep }}</vc-button>
                  }
                  @if (step.errorCode) {
                    <span class="incident__failed" role="status">{{ ui.incidentAutomationFailed }}</span>
                  }
                </li>
              }
            </ul>
            <h2>{{ ui.incidentTimeline }}</h2>
            @if (room.timeline.length === 0) {
              <vc-empty-state [title]="ui.incidentEmptyTimeline" [inline]="true" />
            } @else {
              <ul class="incident__list">
                @for (item of room.timeline; track item.id) {
                  <li class="incident__event">
                    <span class="incident__meta">{{ item.kind }}</span>
                    <span class="incident__meta">{{ item.sourceId }}</span>
                    @if (item.note) {
                      <span class="incident__note">{{ item.note }}</span>
                    }
                  </li>
                }
              </ul>
            }
            @if (room.status !== 'resolved') {
              <form (submit)="postUpdate($event)">
                <vc-input
                  [label]="ui.incidentUpdateLabel"
                  testId="incident-note"
                  [value]="note()"
                  (valueChange)="note.set($event)"
                />
                <vc-button type="submit" testId="incident-update">{{ ui.incidentUpdate }}</vc-button>
              </form>
            }
            @if (room.canExport) {
              <vc-button variant="ghost" type="button" testId="incident-export" (click)="exportPostmortem()">{{ ui.incidentExport }}</vc-button>
              @if (exported()) {
                <p role="status" data-testid="incident-exported">{{ ui.incidentExport }}</p>
              }
            }
          </div>
        }
      </section>
      }
    } @else if (canManage() && permiteDeclarar()) {
      <section class="incident incident--declare" [attr.aria-label]="ui.incidentDeclare">
        <vc-button type="button" testId="incident-declare" (click)="declaring.set(!declaring())">{{ ui.incidentDeclare }}</vc-button>
        @if (declaring()) {
          <form (submit)="create($event)">
            <vc-input
              [label]="ui.incidentTitleLabel"
              testId="incident-title"
              [value]="title()"
              [required]="true"
              (valueChange)="title.set($event)"
            />
            <vc-select
              [label]="ui.incidentSeverity"
              testId="incident-severity-input"
              [value]="severity()"
              (change)="severity.set(severityOf($event))"
            >
              <option value="sev1">{{ ui.incidentSev1 }}</option>
              <option value="sev2">{{ ui.incidentSev2 }}</option>
              <option value="sev3">{{ ui.incidentSev3 }}</option>
              <option value="sev4">{{ ui.incidentSev4 }}</option>
            </vc-select>
            <vc-button type="submit" testId="incident-create">{{ ui.incidentCreate }}</vc-button>
          </form>
        }
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
      </section>
    }
  `,
  styles: `
    .incident {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: var(--vc-space-2) var(--vc-space-4);
      border-bottom: 1px solid var(--vc-border);
      background: color-mix(in srgb, var(--vc-warning) 12%, var(--vc-surface-elevated));
      color: var(--vc-ink);
    }

    .incident[data-severity='sev1'] {
      background: color-mix(in srgb, var(--vc-danger) 14%, var(--vc-surface-elevated));
    }

    .incident--declare {
      background: var(--vc-surface);
    }

    .incident__row, .incident__actions, form {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }

    .incident__row {
      justify-content: space-between;
    }

    /* Havia aqui um botao inteiro refeito a mao: 2rem de altura, que nao e
       nenhuma das duas do sistema, borda e fundo proprios, e um fallback para
       --vc-radius-sm, que existe. Os nove botoes deste painel usam a peca. */

    .incident__panel {
      display: flex;
      flex-direction: column;
      gap: var(--vc-space-2);
    }

    h2 {
      margin: 0;
      font-size: var(--vc-text-sm);
    }

    .incident__list {
      display: grid;
      gap: var(--vc-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .incident__step,
    .incident__event {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--vc-space-1) var(--vc-space-3);
    }

    .incident__step-name {
      font-weight: 500;
    }

    .incident__meta {
      color: var(--vc-ink-muted);
      font-size: var(--vc-text-sm);
    }

    /* Um passo que falhou nao le igual a um que correu. */
    .incident__failed {
      color: var(--vc-danger);
      font-size: var(--vc-text-sm);
    }

    .incident__note {
      flex-basis: 100%;
      font-size: var(--vc-text-sm);
    }
  `,
})
export class IncidentBanner {
  /**
   * Oferecer o botao de declarar, ou so avisar de um incidente ativo.
   *
   * No topo da tela esta faixa so avisa. Declarar um incidente acontece quase
   * nunca, e mesmo assim o botao ocupava uma faixa de 1128x34 atravessando o
   * topo de todas as telas, para todo admin, o tempo todo — do lado do aviso
   * urgente que a faixa existe para dar. A acao mora onde moram as outras
   * acoes do canal, nos detalhes.
   */
  readonly permiteDeclarar = input(false);

  readonly ui = ui;
  private readonly api = inject(IncidentApiService);
  private readonly channels = inject(ChannelStore);
  readonly incident = signal<IncidentDetail | null>(null);
  readonly canManage = signal(false);
  readonly declaring = signal(false);
  readonly confirming = signal(false);
  readonly open = signal(false);
  readonly exported = signal(false);
  readonly title = signal('');
  readonly note = signal('');
  readonly severity = signal<IncidentSeverity>('sev3');
  readonly error = signal<string | null>(null);
  private createKey = crypto.randomUUID();
  private updateKey = crypto.randomUUID();

  constructor() {
    effect(() => {
      const workspaceId = this.channels.activeWorkspace()?.id;
      const channelId = this.channels.activeChannelId();
      if (!workspaceId || !channelId || this.channels.isDemo()) {
        this.incident.set(null);
        this.canManage.set(false);
        return;
      }
      void this.load(workspaceId, channelId);
    });
  }

  async create(event: Event): Promise<void> {
    event.preventDefault();
    const workspaceId = this.channels.activeWorkspace()?.id;
    const title = this.title().trim();
    if (!workspaceId || !title) return;
    this.error.set(null);
    try {
      const created = await this.api.create(workspaceId, {
        idempotencyKey: this.createKey,
        templateKey: 'default',
        title,
        severity: this.severity(),
      });
      this.createKey = crypto.randomUUID();
      this.declaring.set(false);
      this.title.set('');
      this.incident.set(created);
      await this.channels.selectWorkspace(workspaceId);
      this.channels.selectChannel(created.channelId);
    } catch (err) {
      this.error.set(message(err));
    }
  }

  async transition(status: 'mitigating' | 'resolved'): Promise<void> {
    const room = this.incident();
    const workspaceId = this.channels.activeWorkspace()?.id;
    if (!room || !workspaceId) return;
    this.error.set(null);
    try {
      this.incident.set(await this.api.transition(workspaceId, room.id, status));
      this.confirming.set(false);
    } catch (err) {
      this.error.set(message(err));
    }
  }

  async postUpdate(event: Event): Promise<void> {
    event.preventDefault();
    const room = this.incident();
    const workspaceId = this.channels.activeWorkspace()?.id;
    const note = this.note().trim();
    if (!room || !workspaceId || !note) return;
    this.error.set(null);
    try {
      this.incident.set(await this.api.update(workspaceId, room.id, this.updateKey, note));
      this.updateKey = crypto.randomUUID();
      this.note.set('');
    } catch (err) {
      this.error.set(message(err));
    }
  }

  async run(stepId: string): Promise<void> {
    const room = this.incident();
    const workspaceId = this.channels.activeWorkspace()?.id;
    if (!room || !workspaceId) return;
    this.error.set(null);
    try {
      this.incident.set(await this.api.runStep(workspaceId, room.id, stepId));
    } catch (err) {
      this.error.set(message(err));
    }
  }

  async exportPostmortem(): Promise<void> {
    const room = this.incident();
    const workspaceId = this.channels.activeWorkspace()?.id;
    if (!room || !workspaceId) return;
    this.error.set(null);
    try {
      await this.api.postmortem(workspaceId, room.id);
      this.exported.set(true);
    } catch (err) {
      this.error.set(message(err));
    }
  }

  severityLabel(value: string): string {
    if (value === 'sev1') return ui.incidentSev1;
    if (value === 'sev2') return ui.incidentSev2;
    if (value === 'sev4') return ui.incidentSev4;
    return ui.incidentSev3;
  }

  statusLabel(value: string): string {
    if (value === 'declared') return ui.incidentStatusDeclared;
    if (value === 'mitigating') return ui.incidentStatusMitigating;
    return ui.incidentStatusResolved;
  }

  stepLabel(code: string): string {
    if (code === 'acknowledge') return ui.incidentStepAcknowledge;
    if (code === 'mitigate') return ui.incidentStepMitigate;
    if (code === 'communicate') return ui.incidentStepCommunicate;
    return ui.incidentStepPostmortem;
  }

  valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  severityOf(event: Event): IncidentSeverity {
    return (event.target as HTMLSelectElement).value as IncidentSeverity;
  }

  private async load(workspaceId: string, channelId: string): Promise<void> {
    try {
      const current = await this.api.current(workspaceId, channelId);
      this.canManage.set(current.canManage);
      this.incident.set(current.incident);
      this.error.set(null);
      if (!current.incident) this.confirming.set(false);
    } catch (err) {
      this.incident.set(null);
      this.canManage.set(false);
      const text = err instanceof Error ? err.message : '';
      if (!text.includes('IncidentDisabled') && !text.includes('404')) {
        this.error.set(message(err));
      }
    }
  }
}

function message(error: unknown): string {
  if (!(error instanceof Error) || !error.message) return ui.incidentSaveError;
  try {
    const parsed = JSON.parse(error.message) as { error?: string };
    return parsed.error ? translateErrorCode(parsed.error) : ui.incidentSaveError;
  } catch {
    return ui.incidentSaveError;
  }
}
