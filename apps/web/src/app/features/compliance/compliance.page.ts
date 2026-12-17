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
  templateUrl: './compliance.page.html',
  styleUrl: './compliance.page.scss',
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
