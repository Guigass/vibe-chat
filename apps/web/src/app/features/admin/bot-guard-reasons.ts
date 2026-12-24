import { ui } from '../../core/i18n/strings';

/* Os codigos que uma chamada de tool, uma simulacao ou uma negativa recente
   podem trazer. O codigo continua ao lado da frase: e ele que se procura no
   runbook e no log. */

/** Fora das listas da politica: o nome do campo diz onde corrigir. */
const OUTSIDE_POLICY = new Map([
  ['ProviderDenied', ui.botGuardProviders],
  ['ModelDenied', ui.botGuardModels],
  ['SourceDenied', ui.botGuardSources],
  ['ToolDenied', ui.botGuardTools],
  ['DestinationDenied', ui.botGuardDestinations],
  ['DataClassDenied', ui.botGuardDataClasses],
]);

const OVER_LIMIT = new Map([
  ['PromptTokenLimit', ui.botGuardMaxPromptTokens],
  ['ContextTokenLimit', ui.botGuardMaxContextTokens],
  ['TurnLimit', ui.botGuardMaxTurns],
  ['ToolCallLimit', ui.botGuardMaxToolCalls],
  ['DepthLimit', ui.botGuardMaxDepth],
  ['DurationLimit', ui.botGuardMaxDuration],
  ['ConcurrencyLimit', ui.botGuardMaxConcurrent],
  ['BudgetExceeded', ui.botGuardDailyBudget],
]);

const REASONS = new Map([
  ['NoPolicy', ui.botGuardReasonNoPolicy],
  ['Killed', ui.botGuardReasonKilled],
  ['AiDisabledByPolicyPack', ui.botGuardReasonAiOff],
  ['UntrustedInstructions', ui.botGuardReasonUntrusted],
  ['CitationRequired', ui.botGuardReasonCitation],
  ['DlpBlocked', ui.botGuardReasonDlp],
  ['EvaluatorUnavailable', ui.botGuardReasonUnavailable],
  ['BotApprovalNotPending', ui.mcpApprovalWaiting],
  ['BotApprovalRejected', ui.mcpApprovalRejected],
  ['BotApprovalConsumed', ui.mcpApprovalConsumed],
  ['BotApprovalExpired', ui.mcpApprovalExpired],
  ['BotApprovalMismatch', ui.mcpApprovalMismatch],
  ['BotApprovalOutOfScope', ui.mcpApprovalOutOfScope],
  ['McpToolNotGranted', ui.mcpReasonNotGranted],
  ['McpToolNotApproved', ui.mcpReasonNotApproved],
  ['McpSchemaDrift', ui.mcpReasonSchemaDrift],
  ['McpServerDisabled', ui.mcpReasonServerOff],
  ['McpServerRevoked', ui.mcpReasonServerOff],
  ['McpWriteDisabled', ui.mcpReasonWritesOff],
  ['McpHighImpactDenied', ui.mcpHighImpactHold],
  ['McpExternalCommunicationDenied', ui.mcpHighImpactHold],
  ['McpInvalidArguments', ui.mcpReasonArguments],
  ['McpCallQuotaExceeded', ui.mcpReasonQuota],
  ['CircuitOpen', ui.mcpReasonPaused],
  ['McpTimeout', ui.mcpReasonUnreachable],
  ['McpCallFailed', ui.mcpReasonUnreachable],
  ['TokenRejected', ui.mcpReasonToken],
  ['TokenRevoked', ui.mcpReasonToken],
  ['McpInvalidResult', ui.mcpReasonToolError],
  ['McpResultTooLarge', ui.mcpReasonResultWithheld],
  ['McpResultQuarantined', ui.mcpReasonResultWithheld],
]);

/** A frase de um codigo, ou vazio quando ele nao esta aqui: quem chama tem a frase geral da sua tela. */
export function reasonText(code: string): string {
  const field = OUTSIDE_POLICY.get(code);
  if (field) return `${ui.botGuardReasonOutside} ${field}`;
  const limit = OVER_LIMIT.get(code);
  if (limit) return `${ui.botGuardReasonLimit} ${limit}`;
  return REASONS.get(code) ?? '';
}

/** O corpo de um erro da API e JSON: o codigo sai dele, nunca de busca no texto. */
export function errorBody<T extends { error?: string }>(error: unknown): Partial<T> {
  try {
    const body: unknown = JSON.parse(error instanceof Error ? error.message : '');
    return body !== null && typeof body === 'object' ? (body as Partial<T>) : {};
  } catch {
    return {};
  }
}
