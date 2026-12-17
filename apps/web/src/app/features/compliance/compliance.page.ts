import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Input as VcInput } from '../../shared/ui/input/input';
import { Select } from '../../shared/ui/select/select';
import { TabItem, Tabs } from '../../shared/ui/tabs/tabs';
import { ComplianceApiService, ComplianceGrant, CustodyEvent, DiscoveryCase, DiscoveryExport, LegalHold } from '../../core/api/compliance-api.service';
import { DlpPanel } from './dlp-panel';
import { SiemPanel } from './siem-panel';
import { PolicyPackPanel } from './policy-pack-panel';
import { DelegatedAdminPanel } from './delegated-admin-panel';
import { DirectoryApiService } from '../../core/api/directory-api.service';
import { ui, translateErrorCode } from '../../core/i18n/strings';
import { Workspace, WorkspaceMember } from '../../shared/models/chat.models';
import { Checkbox } from '../../shared/ui';

@Component({
  selector: 'vc-compliance-page',
  standalone: true,
  imports: [Button, Checkbox, DelegatedAdminPanel, DlpPanel, EmptyState, PolicyPackPanel, RouterLink, Select, SiemPanel, Tabs, VcInput],
  template: `
    <main class="compliance" data-testid="compliance-page">
      <header class="compliance__bar">
        <a class="compliance__back" routerLink="/app">{{ ui.complianceBack }}</a>
        <h1>{{ ui.complianceTitle }}</h1>
      </header>
      <p class="compliance__lead">{{ ui.complianceLead }}</p>
      <p class="compliance__warn" role="note">{{ ui.complianceWarning }}</p>

      @if (loading()) {
        <p role="status">{{ ui.complianceLoading }}</p>
      } @else if (disabled()) {
        <vc-empty-state [level]="2" [title]="ui.complianceDisabled" data-testid="compliance-disabled" />
      } @else if (denied()) {
        <vc-empty-state [level]="2" [title]="ui.complianceDenied" data-testid="compliance-denied" />
      } @else {
        @if (error()) {
          <p class="compliance__erro" role="alert">{{ error() }}</p>
        }

        <!-- Seis assuntos que nada tem a ver uns com os outros viviam
             empilhados na mesma coluna: quem vinha pedir um hold rolava por
             DLP, SIEM e policy packs antes de chegar la. Agora e um de cada
             vez, e a aba diz onde se esta. -->
        <vc-tabs [tabs]="abas()" [(active)]="aba" [attr.aria-label]="ui.complianceTitle" />

        @switch (aba()) {
          @case ('hold') {
            <section class="compliance__bloco">
              <h2>{{ ui.complianceHoldTitle }}</h2>
              <form class="compliance__form" (submit)="requestHold($event)">
                <vc-select
                  [label]="ui.complianceScope"
                  testId="compliance-scope"
                  [value]="scope()"
                  (valueChange)="scope.set($event)"
                  [options]="opcoesEscopo()"
                />
                @if (scope() !== 'workspace' && scope() !== 'interval') {
                  <vc-input
                    [label]="ui.complianceScope"
                    testId="compliance-scope-id"
                    [value]="scopeId()"
                    (valueChange)="scopeId.set($event)"
                  />
                }
                @if (scope() === 'interval') {
                  <div class="compliance__par">
                    <vc-input
                      type="datetime-local"
                      [label]="ui.complianceScopeInterval"
                      [value]="intervalStart()"
                      (valueChange)="intervalStart.set($event)"
                    />
                    <vc-input
                      type="datetime-local"
                      [label]="ui.complianceExpiry"
                      [value]="intervalEnd()"
                      (valueChange)="intervalEnd.set($event)"
                    />
                  </div>
                }
                <vc-input
                  [label]="ui.complianceReason"
                  testId="compliance-reason"
                  [value]="reason()"
                  (valueChange)="reason.set($event)"
                />
                <vc-input
                  type="datetime-local"
                  [label]="ui.complianceExpiry"
                  [value]="expiresAt()"
                  (valueChange)="expiresAt.set($event)"
                />
                <!-- As duas confirmacoes sao a parte seria deste formulario:
                     ficam juntas, logo acima do botao que elas destravam. -->
                <vc-checkbox
                  [checked]="true"
                  testId="compliance-confirm"
                  (changed)="confirmed.set(checked($event))"
                  [label]="ui.complianceConfirmPreserve"
                />
                <vc-checkbox
                  [checked]="true"
                  testId="compliance-ack"
                  (changed)="acknowledged.set(checked($event))"
                  [label]="ui.complianceConfirmAudit"
                />
                <vc-button type="submit" [disabled]="!confirmed() || !acknowledged()">
                  {{ ui.complianceRequest }}
                </vc-button>
              </form>
            </section>

            <section class="compliance__bloco">
              <h2>{{ ui.complianceHoldsTitle }}</h2>
              @if (holds().length) {
                <ul class="compliance__lista">
                  @for (item of holds(); track item.id) {
                    <li class="compliance__linha">
                      <!-- Eram tres dados numa frase so, separados por
                           pontos medios: estado, escopo e motivo a correr
                           como texto. Agora cada um tem o seu lugar. -->
                      <span class="compliance__estado">{{ rotuloEstado(item.status) }}</span>
                      <span class="compliance__nome">{{ item.reason }}</span>
                      <span class="compliance__meta">{{ item.scopeKind }}</span>
                      @if (item.status === 'requested') {
                        <button type="button" class="vc-row-action" (click)="approve(item.id)">{{ ui.complianceApprove }}</button>
                      }
                      @if (item.status === 'active') {
                        <button type="button" class="vc-row-action" (click)="release(item.id)">{{ ui.complianceRelease }}</button>
                      }
                      @if (item.status === 'release_requested') {
                        <button type="button" class="vc-row-action" (click)="approveRelease(item.id)">{{ ui.complianceReleaseApprove }}</button>
                      }
                    </li>
                  }
                </ul>
              } @else {
                <vc-empty-state [title]="ui.complianceEmpty" [inline]="true" />
              }
            </section>

            <section class="compliance__bloco">
              <h2>{{ ui.complianceHistory }}</h2>
              @if (history().length) {
                <ul class="compliance__lista">
                  @for (event of history(); track event.id) {
                    <li class="compliance__linha">
                      <span class="compliance__nome">{{ event.action }}</span>
                      <span class="compliance__meta compliance__hash">{{ event.payloadHash }}</span>
                    </li>
                  }
                </ul>
              } @else {
                <vc-empty-state [title]="ui.complianceEmpty" [inline]="true" />
              }
            </section>
          }

          @case ('discovery') {
            <section class="compliance__bloco">
              <h2>{{ ui.complianceCaseTitle }}</h2>
              <form class="compliance__form" (submit)="createCase($event)">
                <vc-input
                  [label]="ui.complianceCaseName"
                  testId="compliance-case-title"
                  [value]="caseTitle()"
                  (valueChange)="caseTitle.set($event)"
                />
                <vc-input
                  [label]="ui.complianceReason"
                  [value]="caseReason()"
                  (valueChange)="caseReason.set($event)"
                />
                <!-- O botao dizia "Caso de eDiscovery", o mesmo texto do
                     titulo da seccao: lia-se como um rotulo, nao como acao. -->
                <vc-button type="submit">{{ ui.complianceCaseCreate }}</vc-button>
              </form>
            </section>

            <section class="compliance__bloco">
              <h2>{{ ui.complianceCasesTitle }}</h2>
              @if (cases().length) {
                <ul class="compliance__lista">
                  @for (item of cases(); track item.id) {
                    <li class="compliance__linha">
                      <span class="compliance__nome">{{ item.title }}</span>
                      <button type="button" class="vc-row-action" (click)="exportCase(item.id)">{{ ui.complianceExport }}</button>
                    </li>
                  }
                </ul>
              } @else {
                <vc-empty-state [title]="ui.complianceEmpty" [inline]="true" />
              }
              @if (exported(); as result) {
                <p class="compliance__meta" data-testid="compliance-export">
                  {{ ui.complianceProgress }} {{ result.progress }} · {{ ui.complianceChecksum }} {{ result.checksum }}
                </p>
              }
            </section>
          }

          @case ('classification') { <vc-dlp-panel /> }
          @case ('audit') { <vc-siem-panel /> }
          @case ('policy') { <vc-policy-pack-panel /> }

          @case ('delegation') {
            <vc-delegated-admin-panel />
            @if (canGrant()) {
              <section class="compliance__bloco">
                <h2>{{ ui.complianceGrantTitle }}</h2>
                <form class="compliance__form" (submit)="grant($event)">
                  <vc-select
                    [label]="ui.complianceGrantUser"
                    testId="compliance-grant-user"
                    [value]="userId()"
                    (valueChange)="userId.set($event)"
                    [options]="opcoesMembros()"
                  />
                  <!-- Cinco radios soltos nao diziam que eram uma escolha so.
                       O fieldset dá-lhes um nome comum. -->
                  <fieldset class="compliance__escolhas">
                    <legend>{{ ui.complianceGrantTitle }}</legend>
                    @for (op of capacidades(); track op.value) {
                      <label class="vc-choice">
                        <input
                          type="radio"
                          name="capability"
                          [value]="op.value"
                          [checked]="capability() === op.value"
                          (change)="capability.set(op.value)"
                        />
                        <span>{{ op.label }}</span>
                      </label>
                    }
                  </fieldset>
                  <vc-button type="submit" testId="compliance-grant">{{ ui.complianceGrantSave }}</vc-button>
                </form>
              </section>

              <section class="compliance__bloco">
                <h2>{{ ui.complianceGrantsTitle }}</h2>
                @if (grants().length) {
                  <ul class="compliance__lista">
                    @for (row of grants(); track row.id) {
                      <li class="compliance__linha">
                        <span class="compliance__nome">{{ nomeDe(row.userId) }}</span>
                        <span class="compliance__meta">{{ rotuloCapacidade(row.capability) }}</span>
                      </li>
                    }
                  </ul>
                } @else {
                  <vc-empty-state [title]="ui.complianceEmpty" [inline]="true" />
                }
              </section>
            }
          }
        }
      }
    </main>
  `,
  styles: `
    /* Nao ha aqui nenhuma regra que vista campo e botao de uma vez. As que
       havia — \`button, input, select, textarea { … }\` e a sua irma com
       min-height — eram por seletor de elemento, encapsuladas no componente,
       e por isso vestiam os campos desta pagina e deixavam nus os dos quatro
       paineis filhos: na mesma tela havia selects de 24px ao lado de 40. */
    :host { display: block; min-height: 100dvh; background: var(--vc-bg-atmosphere); }
    .compliance {
      width: min(100%, 46rem);
      margin: 0 auto;
      padding: var(--vc-space-6) var(--vc-space-4) var(--vc-space-8);
      min-width: 0;
      color: var(--vc-ink);
      font-family: var(--vc-font-body);
      display: grid;
      gap: var(--vc-space-4);
    }
    .compliance__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--vc-space-3);
    }
    .compliance__bar h1 { margin: 0; font-size: var(--vc-text-2xl); }
    .compliance__back { font-size: var(--vc-text-sm); color: var(--vc-ink-muted); }
    .compliance__lead { margin: 0; color: var(--vc-ink-muted); }
    .compliance__lead, .compliance__warn { overflow-wrap: anywhere; }
    .compliance__warn {
      margin: 0;
      padding: var(--vc-space-3);
      border: 1px solid var(--vc-danger);
      border-radius: var(--vc-radius-md);
      font-size: var(--vc-text-sm);
    }
    .compliance__erro { margin: 0; color: var(--vc-danger); font-size: var(--vc-text-sm); }

    /* .compliance__bloco e companhia vivem em styles.scss, e nao aqui: os
       quatro paineis filhos desta pagina usam a mesma moldura, e um estilo
       encapsulado nao os alcanca. Foi assim que eles acabaram nus. */
    @media (max-width: 520px) {
      .compliance__par { grid-template-columns: 1fr; }
    }
  `,
})
export class CompliancePage implements OnInit {
  private readonly compliance = inject(ComplianceApiService);
  private readonly directory = inject(DirectoryApiService);
  protected readonly ui = ui;
  protected readonly loading = signal(true);
  protected readonly disabled = signal(false);
  protected readonly denied = signal(false);
  protected readonly error = signal('');
  protected readonly canGrant = signal(false);
  protected readonly hold = signal(false);
  protected readonly discovery = signal(false);
  protected readonly members = signal<WorkspaceMember[]>([]);
  protected readonly grants = signal<ComplianceGrant[]>([]);
  protected readonly holds = signal<LegalHold[]>([]);
  protected readonly history = signal<CustodyEvent[]>([]);
  protected readonly cases = signal<DiscoveryCase[]>([]);
  protected readonly exported = signal<DiscoveryExport | null>(null);
  protected readonly userId = signal('');
  protected readonly capability = signal<'hold' | 'discovery' | 'dlp' | 'audit.export' | 'policy'>('hold');
  protected readonly scope = signal('workspace');
  protected readonly scopeId = signal('');
  protected readonly intervalStart = signal('');
  protected readonly intervalEnd = signal('');
  protected readonly reason = signal('');
  protected readonly expiresAt = signal('');
  protected readonly confirmed = signal(false);
  protected readonly acknowledged = signal(false);
  protected readonly caseTitle = signal('');
  protected readonly caseReason = signal('');
  private workspaceId = '';

  /* Qual assunto esta aberto. Comeca no primeiro que a pessoa pode ver: um
     responsavel de DLP que abrisse a pagina em "Legal hold" veria so a
     negacao de uma coisa que nao veio fazer. */
  protected readonly aba = signal('');

  protected readonly abas = computed<TabItem[]>(() => {
    const lista: TabItem[] = [];
    if (this.hold()) lista.push({ id: 'hold', label: ui.complianceTabHold });
    if (this.discovery()) lista.push({ id: 'discovery', label: ui.complianceTabDiscovery });
    /* Estes quatro mostram a propria negacao quando falta permissao, e por
       isso aparecem sempre: e la que a pessoa descobre que precisa pedir. */
    lista.push({ id: 'classification', label: ui.complianceTabClassification });
    lista.push({ id: 'audit', label: ui.complianceTabAudit });
    lista.push({ id: 'policy', label: ui.policyPackTitle });
    lista.push({ id: 'delegation', label: ui.complianceTabDelegation });
    return lista;
  });

  protected readonly opcoesEscopo = computed(() => [
    { value: 'workspace', label: ui.complianceScopeWorkspace },
    { value: 'user', label: ui.complianceScopeUser },
    { value: 'channel', label: ui.complianceScopeChannel },
    { value: 'conversation', label: ui.complianceScopeConversation },
    { value: 'interval', label: ui.complianceScopeInterval },
  ]);

  protected readonly opcoesMembros = computed(() => [
    { value: '', label: ui.complianceGrantUser },
    ...this.members().map((m) => ({ value: m.userId, label: m.displayName })),
  ]);

  protected readonly capacidades = computed(() => [
    { value: 'hold' as const, label: ui.complianceGrantHold },
    { value: 'discovery' as const, label: ui.complianceGrantDiscovery },
    { value: 'dlp' as const, label: ui.complianceGrantDlp },
    { value: 'audit.export' as const, label: ui.complianceGrantSiem },
    { value: 'policy' as const, label: ui.complianceGrantPolicy },
  ]);

  /* O id cru de quem recebeu a nomeacao nao diz nada a quem le a lista. */
  /* O backend guarda os estados em ingles, e "requested" numa pilula azul
     nao e uma palavra: e um dado cru a vazar para a tela. O mesmo para a
     capacidade, que ja tem rotulo nos radios do formulario ao lado. */
  protected rotuloEstado(status: string): string {
    switch (status) {
      case 'requested':
        return ui.complianceStatusRequested;
      case 'active':
        return ui.complianceStatusActive;
      case 'release_requested':
        return ui.complianceStatusReleaseRequested;
      case 'released':
        return ui.complianceStatusReleased;
      default:
        return status;
    }
  }

  protected rotuloCapacidade(capability: string): string {
    return this.capacidades().find((item) => item.value === capability)?.label ?? capability;
  }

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
      await this.load(workspace);
    } catch {
      this.denied.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  async grant(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.userId()) {
      return;
    }
    await this.run(async () => {
      await this.compliance.grant(this.workspaceId, this.userId(), this.capability());
      this.grants.set(await this.compliance.listGrants(this.workspaceId));
    });
  }

  async requestHold(event: Event): Promise<void> {
    event.preventDefault();
    await this.run(async () => {
      await this.compliance.requestHold(this.workspaceId, {
        scopeKind: this.scope(),
        scopeId: this.scope() === 'workspace' || this.scope() === 'interval' ? null : this.scopeId(),
        intervalStart: this.intervalStart() ? new Date(this.intervalStart()).toISOString() : null,
        intervalEnd: this.intervalEnd() ? new Date(this.intervalEnd()).toISOString() : null,
        reason: this.reason(),
        expiresAt: this.expiresAt() ? new Date(this.expiresAt()).toISOString() : null,
        confirmed: this.confirmed(),
        acknowledged: this.acknowledged(),
      });
      await this.reloadHolds();
    });
  }

  async approve(holdId: string): Promise<void> {
    await this.run(async () => {
      await this.compliance.approveHold(this.workspaceId, holdId);
      await this.reloadHolds();
    });
  }

  async release(holdId: string): Promise<void> {
    await this.run(async () => {
      await this.compliance.requestRelease(this.workspaceId, holdId, this.reason());
      await this.reloadHolds();
    });
  }

  async approveRelease(holdId: string): Promise<void> {
    await this.run(async () => {
      await this.compliance.approveRelease(this.workspaceId, holdId);
      await this.reloadHolds();
    });
  }

  async createCase(event: Event): Promise<void> {
    event.preventDefault();
    await this.run(async () => {
      await this.compliance.createCase(this.workspaceId, this.caseTitle(), this.caseReason(), this.scopeId());
      this.cases.set(await this.compliance.listCases(this.workspaceId));
    });
  }

  async exportCase(caseId: string): Promise<void> {
    await this.run(async () => {
      this.exported.set(await this.compliance.exportCase(this.workspaceId, caseId));
    });
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  private async load(workspace: Workspace): Promise<void> {
    try {
      const access = await this.compliance.access(workspace.id);
      this.canGrant.set(access.canGrant);
      this.hold.set(access.hold);
      this.discovery.set(access.discovery);
      if (!access.canGrant && !access.hold && !access.discovery) {
        this.denied.set(true);
        return;
      }
      if (access.canGrant) {
        this.members.set(await this.directory.getMembers(workspace.id));
        this.grants.set(await this.compliance.listGrants(workspace.id));
      }
      if (access.hold) {
        await this.reloadHolds();
      }
      if (access.discovery) {
        this.cases.set(await this.compliance.listCases(workspace.id));
      }
      this.aba.set(this.abas()[0]?.id ?? 'classification');
    } catch (error) {
      if (statusOf(error) === 404) {
        this.disabled.set(true);
        return;
      }
      this.denied.set(true);
    }
  }

  private async reloadHolds(): Promise<void> {
    const list = await this.compliance.listHolds(this.workspaceId);
    this.holds.set(list.holds);
    this.history.set(list.history);
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(translateErrorCode(codeOf(error)) || ui.complianceError);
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
