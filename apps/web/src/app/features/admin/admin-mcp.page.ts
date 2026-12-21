import { Component, inject, OnInit, signal } from '@angular/core';
import { McpApiService, McpCallResult, McpDraft, McpServerDetail, McpServerSummary, McpToolView } from '../../core/api/mcp-api.service';
import { ui } from '../../core/i18n/strings';
import { AdminContextService } from './admin-context.service';
import { AdminAreaId } from './admin-permissions';
import { EmptyState } from '../../shared/ui';
/* Caminhos diretos: o barril shared/ui fecha ciclo com o incident-banner. */
import { Button } from '../../shared/ui/button/button';
import { Modal } from '../../shared/ui/modal/modal';
import { Input as VcInput } from '../../shared/ui/input/input';
import { Select } from '../../shared/ui/select/select';
import { Textarea } from '../../shared/ui/textarea/textarea';

/** O corpo do erro e JSON: o booleano e o reason code saem dele, nunca de busca no texto. */
function callError(error: unknown): { error: string; approvalRequired?: boolean; approvalRequestId?: string } {
  const message = error instanceof Error ? error.message : '';
  try {
    const body = JSON.parse(message) as { error?: string; approvalRequired?: boolean; approvalRequestId?: string };
    return { ...body, error: body.error ?? message };
  } catch {
    return { error: message };
  }
}

@Component({
  selector: 'vc-admin-mcp',
  standalone: true,
  imports: [Button, EmptyState, Modal, Select, Textarea, VcInput],
  templateUrl: './admin-mcp.page.html',
  styleUrl: './admin-shared.scss',
})
export class AdminMcpPage implements OnInit {
  readonly areaId: AdminAreaId = 'mcp';
  readonly ui = ui;
  readonly impacts = ['read', 'write-reversible', 'write-high-impact', 'external-communication'] as const;
  readonly classifications = ['public', 'internal', 'confidential', 'restricted'];
  /* "write-high-impact" num menu nao e uma escolha: e o identificador que o
     servidor guarda. O valor fica, o rotulo e que se le. */
  readonly opcoesImpacto = [
    { value: 'read', label: ui.mcpImpactRead },
    { value: 'write-reversible', label: ui.mcpImpactWriteReversible },
    { value: 'write-high-impact', label: ui.mcpImpactWriteHigh },
    { value: 'external-communication', label: ui.mcpImpactExternal },
  ];
  readonly opcoesClassificacao = [
    { value: 'public', label: ui.dlpPublic },
    { value: 'internal', label: ui.dlpInternal },
    { value: 'confidential', label: ui.dlpConfidential },
    { value: 'restricted', label: ui.dlpRestricted },
  ];

  private readonly api = inject(McpApiService);
  readonly ctx = inject(AdminContextService);

  readonly loading = signal(true);
  readonly disabled = signal(false);
  readonly denied = signal(false);
  readonly loadError = signal(false);
  readonly actionError = signal('');
  /* Aberta enquanto a revogacao espera confirmacao. */
  readonly aRevogar = signal(false);
  readonly saved = signal(false);
  readonly servers = signal<McpServerSummary[]>([]);
  readonly selected = signal<McpServerDetail | null>(null);
  readonly draft = signal<McpDraft>(emptyDraft());
  readonly impact = signal('read');
  readonly botId = signal('');
  readonly channelId = signal('');
  readonly classification = signal('internal');
  readonly argumentsText = signal('{}');
  readonly callResult = signal<McpCallResult | null>(null);

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    await this.ctx.ensureReady();
    const workspaceId = this.ctx.workspace()?.id;
    this.loading.set(true);
    this.disabled.set(false);
    this.denied.set(false);
    this.loadError.set(false);
    if (!workspaceId) {
      this.loading.set(false);
      this.denied.set(true);
      return;
    }

    try {
      this.servers.set(await this.api.list(workspaceId));
    } catch (error) {
      this.fail(error, true);
    } finally {
      this.loading.set(false);
    }
  }

  startCreate(): void {
    this.selected.set(null);
    this.callResult.set(null);
    this.draft.set(emptyDraft());
    this.actionError.set('');
    this.saved.set(false);
  }

  patch(partial: Partial<McpDraft>): void {
    this.draft.set({ ...this.draft(), ...partial });
  }

  async open(serverId: string): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    if (!workspaceId) return;
    this.actionError.set('');
    try {
      this.selected.set(await this.api.get(workspaceId, serverId));
      this.callResult.set(null);
    } catch (error) {
      this.fail(error, false);
    }
  }

  async save(): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    if (!workspaceId) return;
    this.actionError.set('');
    try {
      this.selected.set(await this.api.create(workspaceId, this.draft(), crypto.randomUUID()));
      this.saved.set(true);
      this.draft.set(emptyDraft());
      this.servers.set(await this.api.list(workspaceId));
    } catch (error) {
      this.fail(error, false);
    }
  }

  async discover(): Promise<void> {
    await this.touch((workspaceId, serverId, key) => this.api.discover(workspaceId, serverId, key));
  }

  async setEnabled(enabled: boolean): Promise<void> {
    await this.touch((workspaceId, serverId, key) => this.api.setEnabled(workspaceId, serverId, enabled, key));
  }

  /* window.confirm punha aqui um dialogo do sistema operativo, com a sua
     tipografia e os seus botoes, por cima de uma tela de administracao. */
  pedirRevogacao(): void {
    this.aRevogar.set(true);
  }

  aoFecharRevogacao(aberto: boolean): void {
    if (!aberto) this.aRevogar.set(false);
  }

  async revoke(): Promise<void> {
    this.aRevogar.set(false);
    await this.touch((workspaceId, serverId, key) => this.api.revoke(workspaceId, serverId, key));
  }

  async approve(tool: McpToolView): Promise<void> {
    const current = this.selected();
    const workspaceId = this.ctx.workspace()?.id;
    if (!current || !workspaceId) return;
    try {
      this.selected.set(await this.api.approve(workspaceId, current.id, tool.id, this.impact(), crypto.randomUUID()));
    } catch (error) {
      this.fail(error, false);
    }
  }

  async grant(tool: McpToolView): Promise<void> {
    const current = this.selected();
    const workspaceId = this.ctx.workspace()?.id;
    if (!current || !workspaceId || !this.botId()) return;
    try {
      await this.api.grant(workspaceId, current.id, {
        botId: this.botId(),
        toolId: tool.id,
        classification: this.classification(),
        channelIds: this.channelId() ? [this.channelId()] : [],
      }, crypto.randomUUID());
      this.selected.set(await this.api.get(workspaceId, current.id));
    } catch (error) {
      this.fail(error, false);
    }
  }

  private approval: { id: string; signature: string } | null = null;

  async call(tool: McpToolView): Promise<void> {
    const current = this.selected();
    const workspaceId = this.ctx.workspace()?.id;
    if (!current || !workspaceId || !this.botId()) return;
    this.callResult.set(null);
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(this.argumentsText()) as Record<string, unknown>;
    } catch {
      this.actionError.set(ui.mcpError);
      return;
    }

    const request = {
      botId: this.botId(),
      serverId: current.id,
      toolName: tool.name,
      arguments: args,
      channelId: this.channelId(),
      classification: this.classification(),
    };
    const signature = JSON.stringify(request);
    const approvalId = this.approval?.signature === signature ? this.approval.id : undefined;

    try {
      this.callResult.set(await this.api.call(workspaceId, approvalId ? { ...request, approvalId } : request, crypto.randomUUID()));
      this.approval = null;
    } catch (error) {
      const body = callError(error);
      // B-160: a mesma chamada, depois de aprovada, leva o id da aprovacao. Recusada ou usada, o id cai.
      if (body.approvalRequestId) this.approval = { id: body.approvalRequestId, signature };
      else if (body.error !== 'BotApprovalNotPending') this.approval = null;
      this.callResult.set({
        error: body.error,
        approvalRequired: !!body.approvalRequestId || body.error === 'BotApprovalNotPending' || (body.approvalRequired === true && !body.error.startsWith('BotApproval')),
      });
      this.fail(error, false);
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'approved': return ui.mcpApproved;
      case 'blocked': return ui.mcpBlocked;
      case 'observed': return ui.mcpObserved;
      case 'enabled': return ui.mcpEnable;
      case 'disabled': return ui.mcpDisable;
      case 'revoked': return ui.mcpRevoke;
      default: return status;
    }
  }

  private async touch(action: (workspaceId: string, serverId: string, key: string) => Promise<McpServerDetail>): Promise<void> {
    const current = this.selected();
    const workspaceId = this.ctx.workspace()?.id;
    if (!current || !workspaceId) return;
    this.actionError.set('');
    try {
      this.selected.set(await action(workspaceId, current.id, crypto.randomUUID()));
      this.servers.set(await this.api.list(workspaceId));
    } catch (error) {
      this.fail(error, false);
    }
  }

  private fail(error: unknown, loading: boolean): void {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('McpDisabled')) {
      this.disabled.set(true);
      return;
    }
    if (message.includes('403') || (error as { status?: number }).status === 403) {
      if (loading) this.denied.set(true);
      else this.actionError.set(ui.mcpDenied);
      return;
    }
    if (loading) this.loadError.set(true);
    else this.actionError.set(ui.mcpError);
  }
}

function emptyDraft(): McpDraft {
  return { name: '', endpoint: '', allowlist: '', token: '', audience: '', resource: '' };
}
