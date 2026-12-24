import { formatDate } from '@angular/common';
import { Component, inject, LOCALE_ID, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BotGuardrailApiService } from '../../core/api/bot-guardrail-api.service';
import {
  McpApiService, McpCallRefusal, McpCallRequest, McpCallResult, McpDraft, McpServerDetail, McpServerSummary, McpToolView,
} from '../../core/api/mcp-api.service';
import { fillTemplate, ui } from '../../core/i18n/strings';
import { AdminContextService } from './admin-context.service';
import { AdminAreaId } from './admin-permissions';
import { errorBody, reasonText } from './bot-guard-reasons';
import { goTo, InView } from './in-view';
import { McpCallMemory } from './mcp-call-memory';
import { EmptyState } from '../../shared/ui';
/* Caminhos diretos: o barril shared/ui fecha ciclo com o incident-banner. */
import { Button } from '../../shared/ui/button/button';
import { Modal } from '../../shared/ui/modal/modal';
import { Input as VcInput } from '../../shared/ui/input/input';
import { Select } from '../../shared/ui/select/select';
import { Textarea } from '../../shared/ui/textarea/textarea';

/** O que a tela mostra de uma chamada, na tool em que ela foi feita. */
interface CallOutcome extends McpCallResult {
  toolId: string;
  /** Ha um pedido de aprovacao aberto para esta chamada. */
  waiting?: boolean;
  approved?: boolean;
  expiresAt?: string;
}

/** Um pedido nestes estados ja nao vale: a proxima chamada abre outro. */
const CLOSED_REQUEST = new Map([
  ['denied', 'BotApprovalRejected'],
  ['expired', 'BotApprovalExpired'],
  ['consumed', 'BotApprovalConsumed'],
]);

/** Os argumentos sao um objeto. Lista, numero ou texto o servidor trocaria por {} sem avisar. */
function argumentsOf(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

@Component({
  selector: 'vc-admin-mcp',
  standalone: true,
  imports: [Button, EmptyState, InView, Modal, RouterLink, Select, Textarea, VcInput],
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
  private readonly guardrails = inject(BotGuardrailApiService);
  private readonly memory = inject(McpCallMemory);
  private readonly locale = inject(LOCALE_ID);
  readonly ctx = inject(AdminContextService);

  readonly loading = signal(true);
  readonly disabled = signal(false);
  readonly denied = signal(false);
  readonly loadError = signal(false);
  /* `at` e onde a acao foi feita (lista, cadastro, servidor ou o id de uma tool): o erro aparece ali. */
  readonly actionError = signal<{ at: string; text: string } | null>(null);
  /* Aberta enquanto a revogacao espera confirmacao. */
  readonly aRevogar = signal(false);
  readonly saved = signal(false);
  readonly servers = signal<McpServerSummary[]>([]);
  readonly selected = signal<McpServerDetail | null>(null);
  readonly draft = signal<McpDraft>(emptyDraft());
  /* Um seletor so para todas, nascido em "Leitura", rebaixava a escrita ja aprovada
     numa nova aprovacao, e e a classe que decide se a chamada passa por uma pessoa. */
  private readonly impactChoice = signal<Record<string, string>>({});
  readonly botId = signal('');
  readonly channelId = signal('');
  readonly classification = signal('internal');
  readonly argumentsText = signal('{}');
  readonly callResult = signal<CallOutcome | null>(null);
  readonly calling = signal(false);
  readonly callFields = signal<{ toolId: string; bot: string; args: string } | null>(null);
  readonly reasonText = reasonText;

  async ngOnInit(): Promise<void> {
    await this.reload();
    await this.resumeWaiting();
  }

  errorAt(at: string): string {
    const error = this.actionError();
    return error?.at === at ? error.text : '';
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
      this.failLoading(error);
    } finally {
      this.loading.set(false);
    }
  }

  startCreate(): void {
    this.selected.set(null);
    this.callResult.set(null);
    this.draft.set(emptyDraft());
    this.actionError.set(null);
    this.saved.set(false);
  }

  patch(partial: Partial<McpDraft>): void {
    this.draft.set({ ...this.draft(), ...partial });
  }

  async open(serverId: string): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    if (!workspaceId) return;
    this.actionError.set(null);
    try {
      this.selected.set(await this.api.get(workspaceId, serverId));
      this.callResult.set(null);
    } catch (error) {
      this.fail(error, 'list');
    }
  }

  async save(): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    if (!workspaceId) return;
    this.actionError.set(null);
    try {
      this.selected.set(await this.api.create(workspaceId, this.draft(), crypto.randomUUID()));
      this.saved.set(true);
      this.draft.set(emptyDraft());
      this.servers.set(await this.api.list(workspaceId));
    } catch (error) {
      this.fail(error, 'form', ui.mcpError);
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

  /** A classe escolhida para esta tool ou, sem escolha, a que ela ja tem. */
  impactOf(tool: McpToolView): string {
    return this.impactChoice()[tool.id] ?? (tool.impactClass || 'read');
  }

  chooseImpact(tool: McpToolView, impact: string): void {
    this.impactChoice.update((choices) => ({ ...choices, [tool.id]: impact }));
  }

  impactLabel(impact: string): string {
    return this.opcoesImpacto.find(({ value }) => value === impact)?.label ?? '—';
  }

  async approve(tool: McpToolView): Promise<void> {
    const current = this.selected();
    const workspaceId = this.ctx.workspace()?.id;
    if (!current || !workspaceId) return;
    this.actionError.set(null);
    try {
      this.selected.set(await this.api.approve(workspaceId, current.id, tool.id, this.impactOf(tool), crypto.randomUUID()));
    } catch (error) {
      this.fail(error, tool.id);
    }
  }

  async grant(tool: McpToolView): Promise<void> {
    const current = this.selected();
    const workspaceId = this.ctx.workspace()?.id;
    if (!current || !workspaceId) return;
    this.actionError.set(null);
    this.callFields.set(this.botId().trim() ? null : { toolId: tool.id, bot: ui.mcpBotRequired, args: '' });
    if (this.callFields()) return;
    try {
      await this.api.grant(workspaceId, current.id, {
        botId: this.botId(),
        toolId: tool.id,
        classification: this.classification(),
        channelIds: this.channelId() ? [this.channelId()] : [],
      }, crypto.randomUUID());
      this.selected.set(await this.api.get(workspaceId, current.id));
    } catch (error) {
      this.fail(error, tool.id);
    }
  }

  async call(tool: McpToolView): Promise<void> {
    const current = this.selected();
    const workspaceId = this.ctx.workspace()?.id;
    if (!current || !workspaceId || this.calling()) return;
    this.actionError.set(null);
    this.callResult.set(null);
    const args = argumentsOf(this.argumentsText());
    if (!args || !this.botId().trim()) {
      this.callFields.set({ toolId: tool.id, bot: this.botId().trim() ? '' : ui.mcpBotRequired, args: args ? '' : ui.mcpArgumentsInvalid });
      return;
    }

    this.callFields.set(null);
    const request: McpCallRequest = {
      botId: this.botId(),
      serverId: current.id,
      toolName: tool.name,
      arguments: args,
      channelId: this.channelId(),
      classification: this.classification(),
    };
    const signature = JSON.stringify(request);
    const before = this.memory.waiting();
    const known = before?.approval.signature === signature ? before.approval : undefined;
    this.calling.set(true);
    try {
      this.callResult.set({ ...(await this.send(workspaceId, request, known?.id)), toolId: tool.id });
      if (known) this.memory.waiting.set(null);
    } catch (error) {
      const refusal = errorBody<McpCallRefusal>(error);
      if (!refusal.error || refusal.error === 'McpDisabled') {
        this.fail(error, tool.id, ui.mcpCallFailed);
        return;
      }

      // B-160: enquanto o pedido esta aberto, a mesma chamada leva o id dele. Recusado, usado ou vencido, o id cai.
      const open = refusal.approvalRequestId
        ? { id: refusal.approvalRequestId, signature, expiresAt: refusal.expiresAt }
        : refusal.error === 'BotApprovalNotPending' ? known : undefined;
      if (open) {
        this.memory.waiting.set({
          workspaceId, serverId: current.id, toolId: tool.id, toolName: tool.name, botId: this.botId(), channelId: this.channelId(),
          classification: this.classification(), argumentsText: this.argumentsText(), approval: open,
        });
      } else if (known) {
        this.memory.waiting.set(null);
      }
      this.callResult.set({
        toolId: tool.id,
        error: refusal.error,
        approvalRequired: !!refusal.approvalRequired && !refusal.error.startsWith('BotApproval'),
        waiting: !!open,
        expiresAt: open?.expiresAt,
      });
    } finally {
      this.calling.set(false);
    }
  }

  /** O pedido desta mesma chamada pode ja estar aprovado, ate por outra janela: ela segue com o id dele, uma vez so. */
  private async send(workspaceId: string, request: McpCallRequest, approvalId?: string): Promise<McpCallResult> {
    try {
      return await this.api.call(workspaceId, approvalId ? { ...request, approvalId } : request, crypto.randomUUID());
    } catch (error) {
      const refusal = errorBody<McpCallRefusal>(error);
      if (approvalId || refusal.approvalStatus !== 'approved' || !refusal.approvalRequestId) throw error;
      return this.api.call(workspaceId, { ...request, approvalId: refusal.approvalRequestId }, crypto.randomUUID());
    }
  }

  validUntil(expiresAt?: string): string {
    return expiresAt ? fillTemplate(ui.mcpApprovalValidUntil, { time: formatDate(expiresAt, 'shortTime', this.locale) }) : '';
  }

  /** De volta da tela de aprovacoes: a chamada esta como foi deixada, com o que la se decidiu. */
  private async resumeWaiting(): Promise<void> {
    const waiting = this.memory.waiting();
    if (!waiting || waiting.workspaceId !== this.ctx.workspace()?.id || this.disabled() || this.denied() || this.loadError()) return;
    // Quem nao pode ver as aprovacoes fica sem o estado: a propria chamada o dira.
    const status = await this.guardrails.approvals(waiting.workspaceId).then(
      ({ items }) => items.find((item) => item.id === waiting.approval.id)?.status ?? '',
      () => '',
    );
    await this.open(waiting.serverId);
    if (this.selected()?.id !== waiting.serverId) return;
    this.botId.set(waiting.botId);
    this.channelId.set(waiting.channelId);
    this.classification.set(waiting.classification);
    this.argumentsText.set(waiting.argumentsText);
    const closed = CLOSED_REQUEST.get(status);
    if (closed) this.memory.waiting.set(null);
    this.callResult.set({
      toolId: waiting.toolId,
      error: closed ?? 'McpApprovalRequired',
      waiting: !closed,
      approved: status === 'approved',
      expiresAt: waiting.approval.expiresAt,
    });
    goTo('mcp-call');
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
    this.actionError.set(null);
    try {
      this.selected.set(await action(workspaceId, current.id, crypto.randomUUID()));
      this.servers.set(await this.api.list(workspaceId));
    } catch (error) {
      this.fail(error, 'server');
    }
  }

  private failLoading(error: unknown): void {
    if (errorBody<McpCallRefusal>(error).error === 'McpDisabled') this.disabled.set(true);
    else if ((error as { status?: number }).status === 403) this.denied.set(true);
    else this.loadError.set(true);
  }

  private fail(error: unknown, at: string, text: string = ui.botGuardError): void {
    const code = errorBody<McpCallRefusal>(error).error ?? '';
    if (code === 'McpDisabled') {
      this.disabled.set(true);
      return;
    }
    const general = (error as { status?: number }).status === 403 ? ui.mcpDenied : text;
    this.actionError.set({ at, text: reasonText(code) || general });
  }
}

function emptyDraft(): McpDraft {
  return { name: '', endpoint: '', allowlist: '', token: '', audience: '', resource: '' };
}
