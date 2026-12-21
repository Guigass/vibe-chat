import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import {
  BotApprovalView,
  BotFinding,
  BotGuardrailApiService,
  BotPolicyDocument,
  BotPolicyView,
  BotSimulation,
} from '../../core/api/bot-guardrail-api.service';
import { AiBotApiService, AiBotSummary } from '../../core/api/ai-bot-api.service';
import { ui } from '../../core/i18n/strings';
import { AdminContextService } from './admin-context.service';
import { AdminAreaId } from './admin-permissions';
import { EmptyState } from '../../shared/ui';
import { Input as VcInput } from '../../shared/ui/input/input';
import { Select } from '../../shared/ui/select/select';
import { Checkbox } from '../../shared/ui/checkbox/checkbox';

type RuleKey = 'providers' | 'models' | 'sources' | 'tools' | 'destinations' | 'dataClasses';
type LimitKey = keyof BotPolicyDocument['limits'];

/** Valores separados por virgula: e o que o administrador escreve. */
export interface PolicyForm {
  rules: Record<RuleKey, { allow: string; deny: string }>;
  limits: Record<LimitKey, string>;
  requireCitations: boolean;
  approvalTtlSeconds: string;
}

const RULE_KEYS: readonly RuleKey[] = ['providers', 'models', 'sources', 'tools', 'destinations', 'dataClasses'];

const DEFAULT_LIMITS: Record<LimitKey, string> = {
  maxPromptTokens: '4000',
  maxContextTokens: '8000',
  maxTurns: '6',
  maxToolCalls: '4',
  maxDepth: '2',
  maxDurationMs: '30000',
  maxConcurrentRuns: '2',
  dailyBudgetUsd: '1',
};

export function toForm(document: BotPolicyDocument | null): PolicyForm {
  const rules = {} as PolicyForm['rules'];
  for (const key of RULE_KEYS) {
    rules[key] = { allow: document?.[key].allow.join(', ') ?? '', deny: document?.[key].deny.join(', ') ?? '' };
  }
  const limits = { ...DEFAULT_LIMITS };
  if (document) {
    for (const key of Object.keys(limits) as LimitKey[]) limits[key] = String(document.limits[key]);
  }
  return {
    rules,
    limits,
    requireCitations: document?.requireCitations ?? true,
    approvalTtlSeconds: String(document?.approvalTtlSeconds ?? 300),
  };
}

export function toDocument(form: PolicyForm): BotPolicyDocument {
  const list = (text: string) => text.split(',').map((item) => item.trim()).filter((item) => item.length > 0);
  const set = (key: RuleKey) => ({ allow: list(form.rules[key].allow), deny: list(form.rules[key].deny) });
  const limits = {} as BotPolicyDocument['limits'];
  for (const key of Object.keys(DEFAULT_LIMITS) as LimitKey[]) limits[key] = Number(form.limits[key]) || 0;
  return {
    providers: set('providers'),
    models: set('models'),
    sources: set('sources'),
    tools: set('tools'),
    destinations: set('destinations'),
    dataClasses: set('dataClasses'),
    limits,
    requireCitations: form.requireCitations,
    approvalTtlSeconds: Number(form.approvalTtlSeconds) || 0,
  };
}

@Component({
  selector: 'vc-admin-bot-guardrails',
  standalone: true,
  imports: [Checkbox, DatePipe, EmptyState, Select, VcInput],
  templateUrl: './admin-bot-guardrails.page.html',
  styleUrl: './admin-shared.scss',
})
export class AdminBotGuardrailsPage implements OnInit {
  readonly areaId: AdminAreaId = 'botGuardrails';
  readonly ui = ui;
  readonly ruleKeys = RULE_KEYS;
  readonly limitKeys = Object.keys(DEFAULT_LIMITS) as LimitKey[];

  private readonly api = inject(BotGuardrailApiService);
  private readonly botsApi = inject(AiBotApiService);
  readonly ctx = inject(AdminContextService);

  readonly loading = signal(true);
  readonly disabled = signal(false);
  readonly denied = signal(false);
  readonly loadError = signal(false);
  readonly actionError = signal('');
  readonly published = signal(false);
  readonly bots = signal<AiBotSummary[]>([]);
  readonly botId = signal('');
  readonly policy = signal<BotPolicyView | null>(null);
  readonly form = signal<PolicyForm>(toForm(null));
  readonly tool = signal('');
  readonly destination = signal('');
  readonly impact = signal('read');
  readonly dataClass = signal('internal');
  readonly simulation = signal<BotSimulation | null>(null);
  readonly approvals = signal<BotApprovalView[]>([]);
  readonly findings = signal<BotFinding[]>([]);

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
      const [policy, approvals, findings] = await Promise.all([
        this.api.policy(workspaceId, this.botId()),
        this.api.approvals(workspaceId),
        this.api.findings(workspaceId),
      ]);
      this.apply(policy);
      this.approvals.set(approvals.items);
      this.findings.set(findings.items);
    } catch (error) {
      this.fail(error, true);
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
    await this.run(async (workspaceId) => this.apply(await this.api.policy(workspaceId, botId)));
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
    this.simulation.set(null);
  }

  async simulate(): Promise<void> {
    await this.run(async (workspaceId) => {
      this.simulation.set(await this.api.simulate(workspaceId, this.botId(), toDocument(this.form()), {
        gate: 'pre_tool',
        botId: this.botId() || '00000000-0000-0000-0000-000000000000',
        toolName: this.tool().trim(),
        impact: this.impact(),
        destination: this.destination().trim(),
        dataClass: this.dataClass(),
      }));
    });
  }

  /** Publicar exige ter visto a simulacao deste rascunho. */
  async publish(): Promise<void> {
    if (!this.simulation()) return;
    await this.run(async (workspaceId) => {
      this.apply(await this.api.publish(workspaceId, this.botId(), toDocument(this.form()), this.policy()?.currentVersion ?? 0, crypto.randomUUID()));
      this.published.set(true);
    });
  }

  async rollback(version: number): Promise<void> {
    await this.run(async (workspaceId) => this.apply(await this.api.rollback(workspaceId, this.botId(), version, crypto.randomUUID())));
  }

  killed(): boolean {
    const target = this.botId() ? `bot:${this.botId().replaceAll('-', '')}` : 'workspace';
    return this.policy()?.kills.includes(target) ?? false;
  }

  async toggleKill(): Promise<void> {
    const botId = this.botId();
    const active = !this.killed();
    await this.run(async (workspaceId) => {
      const result = await this.api.kill(
        workspaceId,
        botId ? { kind: 'bot', botId, active } : { kind: 'workspace', active },
        crypto.randomUUID(),
      );
      this.policy.update((policy) => (policy ? { ...policy, kills: result.kills } : policy));
    });
  }

  async decide(approvalId: string, approve: boolean): Promise<void> {
    await this.run(async (workspaceId) => {
      await this.api.decide(workspaceId, approvalId, approve, crypto.randomUUID());
      this.approvals.set((await this.api.approvals(workspaceId)).items);
    });
  }

  ruleLabel(key: RuleKey): string {
    switch (key) {
      case 'providers': return ui.botGuardProviders;
      case 'models': return ui.botGuardModels;
      case 'sources': return ui.botGuardSources;
      case 'tools': return ui.botGuardTools;
      case 'destinations': return ui.botGuardDestinations;
      default: return ui.botGuardDataClasses;
    }
  }

  limitLabel(key: LimitKey): string {
    switch (key) {
      case 'maxPromptTokens': return ui.botGuardMaxPromptTokens;
      case 'maxContextTokens': return ui.botGuardMaxContextTokens;
      case 'maxTurns': return ui.botGuardMaxTurns;
      case 'maxToolCalls': return ui.botGuardMaxToolCalls;
      case 'maxDepth': return ui.botGuardMaxDepth;
      case 'maxDurationMs': return ui.botGuardMaxDuration;
      case 'maxConcurrentRuns': return ui.botGuardMaxConcurrent;
      default: return ui.botGuardDailyBudget;
    }
  }

  outcomeLabel(outcome: string): string {
    switch (outcome) {
      case 'allow': return ui.botGuardAllowed;
      case 'require_approval': return ui.botGuardNeedsApproval;
      default: return ui.botGuardDenied;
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
    this.form.set(toForm(policy.document));
    this.simulation.set(null);
    this.published.set(false);
  }

  private dirty(): void {
    this.simulation.set(null);
    this.published.set(false);
  }

  private async run(action: (workspaceId: string) => Promise<void>): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    if (!workspaceId) return;
    this.actionError.set('');
    try {
      await action(workspaceId);
    } catch (error) {
      this.fail(error, false);
    }
  }

  private fail(error: unknown, loading: boolean): void {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('BotGuardrailsDisabled')) {
      this.disabled.set(true);
      return;
    }
    if ((error as { status?: number }).status === 403) {
      if (loading) this.denied.set(true);
      else this.actionError.set(ui.botGuardForbidden);
      return;
    }
    if (loading) this.loadError.set(true);
    else this.actionError.set(message.includes('VersionConflict') ? ui.botGuardConflict : ui.botGuardError);
  }
}
