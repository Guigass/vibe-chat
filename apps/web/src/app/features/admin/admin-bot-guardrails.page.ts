import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  BotApprovalView,
  BotFinding,
  BotGateDecisionView,
  BotGuardrailApiService,
  BotPolicyView,
  BotSimulation,
} from '../../core/api/bot-guardrail-api.service';
import { AiBotApiService, AiBotSummary } from '../../core/api/ai-bot-api.service';
import { fillTemplate, ui } from '../../core/i18n/strings';
import { AdminContextService } from './admin-context.service';
import { AdminAreaId } from './admin-permissions';
import { errorBody, reasonText } from './bot-guard-reasons';
import { changedLabel, formErrors, LIMIT_LABELS, LimitKey, PolicyForm, RULE_LABELS, RuleKey, toDocument, toForm } from './bot-policy-form';
import { goTo, InView, keepFocus } from './in-view';
import { McpCallMemory } from './mcp-call-memory';
import { EmptyState } from '../../shared/ui';
import { Input as VcInput } from '../../shared/ui/input/input';
import { Select } from '../../shared/ui/select/select';
import { Checkbox } from '../../shared/ui/checkbox/checkbox';

/** Onde a acao foi feita: a pagina tem varias telas de altura, e o erro aparece ao lado do botao. */
type Area = 'scope' | 'form' | 'kill' | 'versions' | 'approvals';

@Component({
  selector: 'vc-admin-bot-guardrails',
  standalone: true,
  imports: [Checkbox, DatePipe, EmptyState, InView, RouterLink, Select, VcInput],
  templateUrl: './admin-bot-guardrails.page.html',
  styleUrl: './admin-shared.scss',
})
export class AdminBotGuardrailsPage implements OnInit {
  readonly areaId: AdminAreaId = 'botGuardrails';
  readonly ui = ui;
  readonly ruleLabels = RULE_LABELS;
  readonly ruleKeys = Object.keys(RULE_LABELS) as RuleKey[];
  readonly limitLabels = LIMIT_LABELS;
  readonly limitKeys = Object.keys(LIMIT_LABELS) as LimitKey[];
  readonly reasonText = reasonText;

  private readonly api = inject(BotGuardrailApiService);
  private readonly botsApi = inject(AiBotApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly memory = inject(McpCallMemory);
  readonly ctx = inject(AdminContextService);

  readonly loading = signal(true);
  readonly disabled = signal(false);
  readonly denied = signal(false);
  readonly loadError = signal(false);
  readonly actionError = signal<{ at: Area; text: string; conflict: boolean } | null>(null);
  readonly busy = signal<ReadonlySet<Area>>(new Set());
  readonly published = signal(false);
  readonly bots = signal<AiBotSummary[]>([]);
  readonly botId = signal('');
  /** Vazia enquanto a politica do escopo escolhido nao chega. */
  readonly policy = signal<BotPolicyView | null>(null);
  readonly form = signal<PolicyForm>(toForm(null));
  readonly errors = computed(() => formErrors(this.form()));
  readonly touched = signal<ReadonlySet<string>>(new Set());
  readonly tool = signal('');
  readonly destination = signal('');
  readonly impact = signal('read');
  readonly dataClass = signal('internal');
  readonly simulation = signal<BotSimulation | null>(null);
  readonly approvals = signal<BotApprovalView[]>([]);
  readonly findings = signal<BotFinding[]>([]);

  /** A chamada de Servidores MCP que espera por uma decisao daqui. */
  readonly waiting = computed(() => {
    const call = this.memory.waiting();
    return call && call.workspaceId === this.ctx.workspace()?.id ? call : null;
  });

  readonly scopeNote = computed(() => {
    const policy = this.policy();
    if (policy?.currentVersion) return `${ui.botGuardVersion} ${policy.currentVersion}`;
    return policy?.inherited ? fillTemplate(ui.botGuardInherited, { version: policy.inherited.version }) : ui.botGuardNoneYet;
  });

  /** A interrupcao mais larga que alcanca este escopo: num bot, a do workspace nao se via. */
  readonly stopped = computed(() => {
    const policy = this.policy();
    if (policy?.operatorStopped) return ui.botGuardStoppedOperator;
    if (policy?.kills.includes('workspace')) return ui.botGuardStoppedWorkspace;
    return this.killed() ? ui.botGuardStoppedBot : '';
  });

  /** Muda a cada edicao: uma simulacao que chega depois ja nao fala deste rascunho. */
  private edits = 0;

  async ngOnInit(): Promise<void> {
    await this.reload();
    // Quem vem de uma chamada em espera quer a lista, que fica abaixo do formulario inteiro.
    if (this.route.snapshot.fragment === 'approvals') goTo('approvals');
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
      const [policy, approvals, findings] = await Promise.all([
        this.api.policy(workspaceId, this.botId()),
        this.api.approvals(workspaceId),
        this.api.findings(workspaceId),
      ]);
      this.apply(policy);
      this.approvals.set(approvals.items);
      this.findings.set(findings.items);
    } catch (error) {
      if (errorBody(error).error === 'BotGuardrailsDisabled') this.disabled.set(true);
      else if ((error as { status?: number }).status === 403) this.denied.set(true);
      else this.loadError.set(true);
      this.loading.set(false);
      return;
    }

    // O catalogo de bots tem flag propria: sem ele resta a politica padrao.
    try {
      this.bots.set(await this.botsApi.list(workspaceId));
    } catch {
      this.bots.set([]);
    }
    this.loading.set(false);
  }

  async selectBot(botId: string): Promise<void> {
    this.botId.set(botId);
    await this.loadPolicy();
  }

  /** Nada do escopo anterior fica na tela: publicar gravaria a politica de um no outro. */
  async loadPolicy(): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    const botId = this.botId();
    if (!workspaceId) return;
    this.policy.set(null);
    this.actionError.set(null);
    this.dirty();
    try {
      const policy = await this.api.policy(workspaceId, botId);
      // Trocar de escopo duas vezes seguidas pode trazer a primeira resposta por ultimo.
      if (this.botId() === botId) this.apply(policy);
    } catch (error) {
      if (this.botId() === botId) this.fail(error, 'scope');
    }
  }

  /** Quem pediu para recarregar volta ao inicio do formulario, que mudou inteiro. */
  async reloadPolicy(): Promise<void> {
    await this.loadPolicy();
    goTo(this.policy() ? 'guard-version' : 'guard-retry');
  }

  setRule(key: RuleKey, side: 'allow' | 'deny', value: string): void {
    this.form.update((form) => ({ ...form, rules: { ...form.rules, [key]: { ...form.rules[key], [side]: value } } }));
    this.dirty();
  }

  setLimit(key: LimitKey, value: string): void {
    this.form.update((form) => ({ ...form, limits: { ...form.limits, [key]: value } }));
    this.dirty();
  }

  setTtl(value: string): void {
    this.form.update((form) => ({ ...form, approvalTtlSeconds: value }));
    this.dirty();
  }

  setCitations(value: boolean): void {
    this.form.update((form) => ({ ...form, requireCitations: value }));
    this.dirty();
  }

  setSimulationInput(field: 'tool' | 'destination' | 'impact' | 'dataClass', value: string): void {
    this[field].set(value);
    this.dirty();
  }

  touch(field: string): void {
    this.touched.update((fields) => new Set(fields).add(field));
  }

  fieldError(field: string): string {
    return this.touched().has(field) ? (this.errors().get(field) ?? '') : '';
  }

  async simulate(): Promise<void> {
    if (!this.valid()) return;
    const edits = this.edits;
    await this.run('form', async (workspaceId, botId) => {
      const result = await this.api.simulate(workspaceId, botId, toDocument(this.form()), {
        gate: 'pre_tool',
        botId: botId || '00000000-0000-0000-0000-000000000000',
        toolName: this.tool().trim(),
        impact: this.impact(),
        destination: this.destination().trim(),
        dataClass: this.dataClass(),
      });
      if (this.edits === edits) this.simulation.set(result);
    });
  }

  /** Publicar exige ter visto a simulacao deste rascunho. */
  async publish(): Promise<void> {
    if (!this.simulation()) return;
    await this.run('form', async (workspaceId, botId) => {
      this.apply(await this.api.publish(workspaceId, botId, toDocument(this.form()), this.policy()?.currentVersion ?? 0, crypto.randomUUID()));
      this.published.set(true);
    });
    keepFocus('guard-published');
  }

  async rollback(version: number): Promise<void> {
    await this.run('versions', async (workspaceId, botId) =>
      this.apply(await this.api.rollback(workspaceId, botId, version, crypto.randomUUID())));
    keepFocus('guard-versions');
  }

  killed(): boolean {
    const target = this.botId() ? `bot:${this.botId().replaceAll('-', '')}` : 'workspace';
    return this.policy()?.kills.includes(target) ?? false;
  }

  async toggleKill(): Promise<void> {
    const active = !this.killed();
    await this.run('kill', async (workspaceId, botId) => {
      const { kills } = await this.api.kill(
        workspaceId,
        botId ? { kind: 'bot', botId, active } : { kind: 'workspace', active },
        crypto.randomUUID(),
      );
      this.policy.update((policy) => (policy ? { ...policy, kills } : policy));
    });
  }

  async decide(approvalId: string, approve: boolean): Promise<void> {
    await this.run('approvals', async (workspaceId) => {
      const { status } = await this.api.decide(workspaceId, approvalId, approve, crypto.randomUUID());
      this.approvals.update((items) => items.map((item) => (item.id === approvalId ? { ...item, status } : item)));
    });
    // Aceita ou nao, a lista pode ter mudado por outro lado: alguem decidiu antes, ou o prazo venceu.
    const workspaceId = this.ctx.workspace()?.id;
    if (workspaceId) {
      await this.api.approvals(workspaceId).then(({ items }) => this.approvals.set(items), () => undefined);
    }
    keepFocus('approvals');
  }

  errorAt(area: Area): string {
    const error = this.actionError();
    return error?.at === area ? error.text : '';
  }

  decisionText(decision: BotGateDecisionView): string {
    switch (decision.outcome) {
      case 'allow': return ui.botGuardAllowed;
      case 'require_approval': return ui.botGuardNeedsApproval;
      default: return `${ui.botGuardDenied}. ${reasonText(decision.reasonCode)}`;
    }
  }

  changedText(fields: string[]): string {
    return fields.map(changedLabel).join(', ') || '—';
  }

  impactLabel(impact: string): string {
    switch (impact.replaceAll('-', '_')) {
      case 'read': return ui.botGuardImpactRead;
      case 'write_reversible': return ui.botGuardImpactReversible;
      case 'write_high_impact': return ui.botGuardImpactHigh;
      case 'external_communication': return ui.botGuardImpactExternal;
      default: return impact;
    }
  }

  approvalLabel(status: string): string {
    switch (status) {
      case 'pending': return ui.botGuardPending;
      case 'approved': return ui.botGuardApproved;
      case 'consumed': return ui.botGuardConsumed;
      case 'expired': return ui.botGuardExpired;
      default: return ui.botGuardDenied;
    }
  }

  botName(botId: string): string {
    return this.bots().find((bot) => bot.id === botId)?.name ?? botId;
  }

  preview(value: unknown): string {
    return JSON.stringify(value);
  }

  private apply(policy: BotPolicyView): void {
    this.policy.set(policy);
    // Sem politica propria, o rascunho parte da que vale: vazio, negaria tudo ao ser publicado.
    this.form.set(toForm(policy.document ?? policy.inherited?.document ?? null));
    this.touched.set(new Set());
    this.dirty();
  }

  private dirty(): void {
    this.edits += 1;
    this.simulation.set(null);
    this.published.set(false);
  }

  /** Com campo errado nada e enviado: todos aparecem marcados e o foco vai ao primeiro. */
  private valid(): boolean {
    const fields = [...this.errors().keys()];
    if (fields.length === 0) return true;
    this.touched.set(new Set(fields));
    document.getElementById(`guard-${fields[0]}`)?.focus();
    return false;
  }

  /** Um clique repetido na mesma area e ignorado: a recusa do segundo cobria o sucesso do primeiro. */
  private async run(at: Area, action: (workspaceId: string, botId: string) => Promise<void>): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    if (!workspaceId || this.busy().has(at)) return;
    this.busy.update((areas) => new Set(areas).add(at));
    this.actionError.set(null);
    try {
      await action(workspaceId, this.botId());
    } catch (error) {
      this.fail(error, at);
    } finally {
      this.busy.update((areas) => new Set([...areas].filter((area) => area !== at)));
    }
  }

  private fail(error: unknown, at: Area): void {
    const code = errorBody(error).error ?? '';
    if (code === 'BotGuardrailsDisabled') {
      this.disabled.set(true);
      return;
    }
    const conflict = at === 'form' && code === 'BotPolicyVersionConflict';
    this.actionError.set({ at, conflict, text: conflict ? ui.botGuardConflict : this.failureText(code, error) });
  }

  private failureText(code: string, error: unknown): string {
    switch (code) {
      case 'BotPolicyInvalid': return ui.botGuardPolicyInvalid;
      case 'BotApprovalNotPending': return ui.botGuardDecideTaken;
      case 'BotApprovalExpired': return ui.mcpApprovalExpired;
      case 'BotApprovalOutOfScope': return ui.botGuardDecideForbidden;
      default: return (error as { status?: number }).status === 403 ? ui.botGuardForbidden : ui.botGuardError;
    }
  }
}
