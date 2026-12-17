import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Input as VcInput } from '../../shared/ui/input/input';
import { Select } from '../../shared/ui/select/select';
import {
  DelegatedAdminApiService,
  DelegatedAlert,
  DelegatedAssignment,
  DelegatedUsageRow,
} from '../../core/api/delegated-admin-api.service';
import { DirectoryApiService } from '../../core/api/directory-api.service';
import { translateErrorCode, ui } from '../../core/i18n/strings';
import { Space, WorkspaceMember } from '../../shared/models/chat.models';
import { Checkbox } from '../../shared/ui';

@Component({
  selector: 'vc-delegated-admin-panel',
  standalone: true,
  imports: [Button, Checkbox, EmptyState, Select, VcInput],
  template: `
    <div class="delegado" data-testid="delegated-admin-panel">
      @if (loading()) {
        <p role="status">{{ ui.complianceLoading }}</p>
      } @else if (disabled()) {
        <vc-empty-state [title]="ui.delegatedAdminDisabled" [inline]="true" data-testid="delegated-admin-disabled" />
      } @else if (denied()) {
        <vc-empty-state [title]="ui.complianceDenied" [inline]="true" />
      } @else {
        @if (notice()) {
          <p class="delegado__nota" role="status">{{ notice() }}</p>
        }
        @if (error()) {
          <p class="delegado__erro" role="alert">{{ error() }}</p>
        }

        @if (canGrant()) {
          <section class="compliance__bloco">
            <!-- O bloco do formulario chama-se pela acao, e o da lista pelo
                 assunto: com o mesmo titulo nos dois, "Administracao
                 delegada" aparecia duas vezes seguidas na mesma coluna. -->
            <h2>{{ ui.delegatedAdminGrant }}</h2>
            <p class="delegado__lead" role="note">{{ ui.delegatedAdminLead }}</p>
            <p class="delegado__meta">{{ ui.delegatedAdminScopes }} {{ areas().join(', ') }}</p>
            <form class="compliance__form" (submit)="grant($event)">
              <vc-select
                [label]="ui.complianceGrantUser"
                testId="delegated-admin-user"
                [value]="granteeId()"
                (valueChange)="granteeId.set($event)"
                [options]="opcoesMembros()"
              />
              <vc-select
                [label]="ui.delegatedAdminScope"
                testId="delegated-admin-scope"
                [value]="scope()"
                (valueChange)="scope.set($event)"
                [options]="opcoesEscopos()"
              />
              @if (scope() === 'space') {
                <vc-select
                  [label]="ui.delegatedAdminSpace"
                  testId="delegated-admin-space"
                  [value]="spaceId()"
                  (valueChange)="spaceId.set($event)"
                  [options]="opcoesEspacos()"
                />
              }
              <vc-input
                [label]="ui.delegatedAdminReason"
                testId="delegated-admin-reason"
                [value]="reason()"
                (valueChange)="reason.set($event)"
              />
              <!-- O break-glass e uma excecao deliberada, nao mais um campo:
                   fica como escolha, com o nome ao lado da caixa. -->
              <vc-checkbox
                [checked]="breakGlass()"
                (changed)="breakGlass.set(checked($event))"
                [label]="ui.delegatedAdminBreakGlass"
              />
              <vc-button type="submit" testId="delegated-admin-grant">{{ ui.delegatedAdminGrant }}</vc-button>
            </form>
          </section>
        }

        <section class="compliance__bloco">
          <h2>{{ ui.delegatedAdminTitle }}</h2>
          @if (assignments().length) {
            <ul class="compliance__lista">
              @for (row of assignments(); track row.id) {
                <li class="compliance__linha">
                  <span class="compliance__nome">{{ nomeDe(row.granteeId) }}</span>
                  <span class="compliance__meta">{{ row.scope }}</span>
                  <button type="button" class="vc-row-action vc-row-action--danger" (click)="revoke(row.id)">
                    {{ ui.delegatedAdminRevoke }}
                  </button>
                </li>
              }
            </ul>
          } @else {
            <vc-empty-state [title]="ui.delegatedAdminEmpty" [inline]="true" />
          }
        </section>

        <section class="compliance__bloco">
          <h2>{{ ui.delegatedAdminUsage }}</h2>
          @if (usage().length) {
            <!-- Eram quatro dados por linha ligados por pontos medios:
                 "users · 0 · Estavel · Nenhuma acao". Agora o recurso le-se
                 de um lado, o numero e a tendencia do outro. -->
            <ul class="compliance__lista">
              @for (row of usage(); track row.resource) {
                <li class="compliance__linha">
                  <span class="compliance__nome">{{ row.resource }}</span>
                  <span class="delegado__quota">{{ row.used }}</span>
                  <span class="compliance__meta">{{ trendLabel(row.trend) }}</span>
                  <span class="compliance__meta">{{ actionLabel(row.action) }}</span>
                </li>
              }
            </ul>
          } @else {
            <vc-empty-state [title]="ui.delegatedAdminEmpty" [inline]="true" />
          }
        </section>

        <section class="compliance__bloco">
          <h2>{{ ui.delegatedAdminAlerts }}</h2>
          @if (alerts().length) {
            <ul class="compliance__lista">
              @for (row of alerts(); track row.id) {
                <li class="compliance__linha">
                  <span class="compliance__nome">{{ row.resource }}</span>
                  <span class="compliance__meta">{{ row.kind }}</span>
                </li>
              }
            </ul>
          } @else {
            <!-- "Alertas" com nada por baixo lia-se como se a lista tivesse
                 falhado a carregar. -->
            <vc-empty-state [title]="ui.delegatedAdminEmpty" [inline]="true" />
          }
        </section>
      }
    </div>
  `,
  /* Os blocos (.compliance__bloco, .compliance__lista, .compliance__linha)
     vem de styles.scss: sao a mesma moldura em toda a area de compliance, e
     escreve-las aqui de novo era como os quatro paineis chegaram ao estado em
     que estavam — cada um com a sua versao, ou com nenhuma. */
  styles: `
    :host { display: block; min-width: 0; }
    .delegado { display: grid; gap: var(--vc-space-4); min-width: 0; }
    .delegado__lead, .delegado__meta, .delegado__nota, .delegado__erro { margin: 0; }
    .delegado__lead { font-size: var(--vc-text-sm); }
    .delegado__meta { font-size: var(--vc-text-xs); color: var(--vc-ink-muted); overflow-wrap: anywhere; }
    .delegado__erro { font-size: var(--vc-text-sm); color: var(--vc-danger); }
    .delegado__nota { font-size: var(--vc-text-sm); color: var(--vc-ink-muted); }
    .delegado__quota { font-variant-numeric: tabular-nums; font-size: var(--vc-text-sm); }
  `,
})
export class DelegatedAdminPanel implements OnInit {
  private readonly admin = inject(DelegatedAdminApiService);
  private readonly directory = inject(DirectoryApiService);
  protected readonly ui = ui;
  protected readonly loading = signal(true);
  protected readonly disabled = signal(false);
  protected readonly denied = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly areas = signal<string[]>([]);
  protected readonly canGrant = signal(false);
  protected readonly scopes = signal<string[]>([]);
  protected readonly members = signal<WorkspaceMember[]>([]);
  protected readonly spaces = signal<Space[]>([]);
  protected readonly assignments = signal<DelegatedAssignment[]>([]);
  protected readonly usage = signal<DelegatedUsageRow[]>([]);
  protected readonly alerts = signal<DelegatedAlert[]>([]);
  protected readonly granteeId = signal('');
  protected readonly scope = signal('workspace');
  protected readonly spaceId = signal('');
  protected readonly reason = signal('');
  protected readonly breakGlass = signal(false);
  private workspaceId = '';

  protected readonly opcoesMembros = computed(() => [
    { value: '', label: ui.complianceGrantUser },
    ...this.members().map((m) => ({ value: m.userId, label: m.displayName })),
  ]);

  protected readonly opcoesEscopos = computed(() =>
    this.scopes().map((item) => ({ value: item, label: item })),
  );

  protected readonly opcoesEspacos = computed(() =>
    this.spaces().map((space) => ({ value: space.id, label: space.name })),
  );

  /* O id cru de quem recebeu a delegacao nao diz nada a quem le a lista. */
  protected nomeDe(userId: string): string {
    return this.members().find((m) => m.userId === userId)?.displayName || userId;
  }

  async ngOnInit(): Promise<void> {
    try {
      const workspaces = await this.directory.getWorkspaces();
      const workspace = workspaces[0];
      if (!workspace) {
        this.denied.set(true);
        return;
      }
      this.workspaceId = workspace.id;
      const me = await this.admin.me(workspace.id);
      this.areas.set(me.areas);
      this.canGrant.set(me.canGrant);
      if (me.canGrant) {
        const catalog = await this.admin.catalog(workspace.id);
        this.scopes.set(catalog.scopes);
        this.scope.set(catalog.scopes[0] ?? 'workspace');
        this.members.set(await this.directory.getMembers(workspace.id));
        const spaces = await this.directory.getSpaces(workspace.id);
        this.spaces.set(spaces);
        this.spaceId.set(spaces[0]?.id ?? '');
        const list = await this.admin.assignments(workspace.id);
        this.assignments.set(list.assignments);
      }
      const usage = await this.admin.usage(workspace.id);
      this.usage.set(usage.resources);
      const alerts = await this.admin.alerts(workspace.id);
      this.alerts.set(alerts.alerts);
    } catch (error) {
      if (statusOf(error) === 404) {
        this.disabled.set(true);
        return;
      }
      this.denied.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected async grant(event: Event): Promise<void> {
    event.preventDefault();
    await this.run(async () => {
      await this.admin.grant(this.workspaceId, {
        granteeId: this.granteeId(),
        scope: this.scope(),
        spaceId: this.scope() === 'space' ? this.spaceId() : undefined,
        reason: this.reason(),
        breakGlass: this.breakGlass(),
      });
      const list = await this.admin.assignments(this.workspaceId);
      this.assignments.set(list.assignments);
      this.notice.set(ui.delegatedAdminSaved);
    });
  }

  protected async revoke(id: string): Promise<void> {
    await this.run(async () => {
      await this.admin.revoke(this.workspaceId, id);
      this.assignments.set(this.assignments().filter((row) => row.id !== id));
    });
  }

  protected trendLabel(trend: string): string {
    if (trend === 'up') {
      return ui.delegatedAdminTrendUp;
    }
    if (trend === 'down') {
      return ui.delegatedAdminTrendDown;
    }
    return ui.delegatedAdminTrendFlat;
  }

  protected actionLabel(action: string): string {
    if (action === 'warning') {
      return ui.delegatedAdminActionWarning;
    }
    if (action === 'blocked') {
      return ui.delegatedAdminActionBlocked;
    }
    return ui.delegatedAdminActionNone;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(translateErrorCode(codeOf(error)) || ui.delegatedAdminError);
    }
  }
}

function statusOf(error: unknown): number {
  return typeof error === 'object' && error !== null && 'status' in error ? Number((error as { status: number }).status) : 0;
}

function codeOf(error: unknown): string {
  if (!(error instanceof Error)) {
    return '';
  }
  try {
    const parsed = JSON.parse(error.message) as { error?: string };
    return parsed.error ?? '';
  } catch {
    return '';
  }
}
