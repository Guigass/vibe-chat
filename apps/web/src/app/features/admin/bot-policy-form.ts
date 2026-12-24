import { BotPolicyDocument } from '../../core/api/bot-guardrail-api.service';
import { ui } from '../../core/i18n/strings';

export type RuleKey = 'providers' | 'models' | 'sources' | 'tools' | 'destinations' | 'dataClasses';
export type LimitKey = keyof BotPolicyDocument['limits'];

/** Valores separados por virgula: e o que o administrador escreve. */
export interface PolicyForm {
  rules: Record<RuleKey, { allow: string; deny: string }>;
  limits: Record<LimitKey, string>;
  requireCitations: boolean;
  approvalTtlSeconds: string;
}

/* A ordem destas duas listas e a ordem dos campos na tela. */
export const RULE_LABELS: Record<RuleKey, string> = {
  providers: ui.botGuardProviders,
  models: ui.botGuardModels,
  sources: ui.botGuardSources,
  tools: ui.botGuardTools,
  destinations: ui.botGuardDestinations,
  dataClasses: ui.botGuardDataClasses,
};

export const LIMIT_LABELS: Record<LimitKey, string> = {
  maxPromptTokens: ui.botGuardMaxPromptTokens,
  maxContextTokens: ui.botGuardMaxContextTokens,
  maxTurns: ui.botGuardMaxTurns,
  maxToolCalls: ui.botGuardMaxToolCalls,
  maxDepth: ui.botGuardMaxDepth,
  maxDurationMs: ui.botGuardMaxDuration,
  maxConcurrentRuns: ui.botGuardMaxConcurrent,
  dailyBudgetUsd: ui.botGuardDailyBudget,
};

const RULE_KEYS = Object.keys(RULE_LABELS) as RuleKey[];
const LIMIT_KEYS = Object.keys(LIMIT_LABELS) as LimitKey[];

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

/* Os mesmos tetos de BotPolicyRules: o servidor recusa a politica inteira sem
   dizer qual campo passou. */
const MAX_INT = 2147483647;
const MAX_ITEMS = 100;
const MAX_ITEM_LENGTH = 200;

export function toForm(document: BotPolicyDocument | null): PolicyForm {
  const rules = {} as PolicyForm['rules'];
  for (const key of RULE_KEYS) {
    rules[key] = { allow: document?.[key].allow.join(', ') ?? '', deny: document?.[key].deny.join(', ') ?? '' };
  }
  const limits = { ...DEFAULT_LIMITS };
  if (document) {
    for (const key of LIMIT_KEYS) limits[key] = String(document.limits[key]);
  }
  return {
    rules,
    limits,
    requireCitations: document?.requireCitations ?? true,
    approvalTtlSeconds: String(document?.approvalTtlSeconds ?? 300),
  };
}

/** Pede um formulario sem erros. Um numero ilegivel vira NaN, que vai como null e o servidor recusa: nunca zero. */
export function toDocument(form: PolicyForm): BotPolicyDocument {
  const set = (key: RuleKey) => ({ allow: list(form.rules[key].allow), deny: list(form.rules[key].deny) });
  const limits = {} as BotPolicyDocument['limits'];
  for (const key of LIMIT_KEYS) limits[key] = limitValue(key, form.limits[key]);
  return {
    providers: set('providers'),
    models: set('models'),
    sources: set('sources'),
    tools: set('tools'),
    destinations: set('destinations'),
    dataClasses: set('dataClasses'),
    limits,
    requireCitations: form.requireCitations,
    approvalTtlSeconds: integer(form.approvalTtlSeconds),
  };
}

/** O nome que a simulacao da a um campo alterado, no rotulo da tela. */
export function changedLabel(field: string): string {
  switch (field) {
    case 'limits': return ui.botGuardLimits;
    case 'requireCitations': return ui.botGuardRequireCitations;
    case 'approvalTtlSeconds': return ui.botGuardApprovalTtl;
    default: return RULE_KEYS.includes(field as RuleKey) ? RULE_LABELS[field as RuleKey] : field;
  }
}

/** Por campo, e na ordem da tela: o primeiro e o que recebe o foco. A chave e o final do id do campo. */
export function formErrors(form: PolicyForm): Map<string, string> {
  const errors = new Map<string, string>();
  for (const key of RULE_KEYS) {
    for (const side of ['allow', 'deny'] as const) {
      const items = list(form.rules[key][side]);
      if (key === 'tools' && side === 'allow' && items.includes('*')) {
        errors.set(`${key}-${side}`, ui.botGuardInvalidWildcard);
      } else if (items.length > MAX_ITEMS || items.some((item) => item.length > MAX_ITEM_LENGTH)) {
        errors.set(`${key}-${side}`, ui.botGuardInvalidList);
      }
    }
  }
  for (const key of LIMIT_KEYS) {
    if (Number.isNaN(limitValue(key, form.limits[key]))) {
      errors.set(key, key === 'dailyBudgetUsd' ? ui.botGuardInvalidBudget : ui.botGuardInvalidInteger);
    }
  }
  const ttl = integer(form.approvalTtlSeconds);
  if (!(ttl >= 30 && ttl <= 3600)) errors.set('approvalTtlSeconds', ui.botGuardInvalidTtl);
  return errors;
}

function list(text: string): string[] {
  return text.split(',').map((item) => item.trim()).filter((item) => item.length > 0);
}

function limitValue(key: LimitKey, text: string): number {
  return key === 'dailyBudgetUsd' ? decimal(text) : integer(text);
}

function integer(text: string): number {
  const value = text.trim();
  return /^\d+$/.test(value) && Number(value) <= MAX_INT ? Number(value) : NaN;
}

/** Virgula ou ponto como decimal. "1.500" tanto pode ser mil e quinhentos como um e meio: recusa em vez de escolher. */
function decimal(text: string): number {
  const value = text.trim();
  if (!/^\d{1,9}([.,]\d+)?$/.test(value) || /^[1-9]\d{0,2}[.,]\d{3}$/.test(value)) return NaN;
  return Number(value.replace(',', '.'));
}
