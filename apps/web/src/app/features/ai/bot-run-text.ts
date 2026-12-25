import { BotRunStatus } from '../../core/api/bot-runtime-api.service';
import { ui } from '../../core/i18n/strings';

export function botRunStatusText(status: BotRunStatus, error: string | null): string {
  switch (status) {
    case 'queued':
      // A queued run that carries an error is waiting for another attempt, not for a first one.
      return error ? ui.askBotStatusRetrying : ui.askBotStatusQueued;
    case 'running':
      return ui.askBotStatusRunning;
    case 'waiting_approval':
      return ui.askBotStatusWaiting;
    case 'completed':
      return ui.askBotStatusCompleted;
    case 'cancelled':
      return ui.askBotStatusCancelled;
    case 'expired':
      return ui.askBotStatusExpired;
    default:
      return ui.askBotStatusFailed;
  }
}

export function botRunErrorText(code: string | null): string {
  switch (code) {
    case 'BotRuntimeConcurrency':
      return ui.askBotErrorBusy;
    case 'BotRuntimeNotInvocable':
    case 'BotRuntimeChannelDenied':
    case 'BotRuntimeConfidentialChannel':
    case 'BotRuntimeDisabled':
    case 'BotRuntimeNotFound':
      return ui.askBotErrorUnavailable;
    case 'BotRuntimeProviderUnavailable':
      return ui.askBotErrorProvider;
    case 'BotRuntimePolicyDenied':
      return ui.askBotErrorPolicy;
    case 'BotRuntimeAccessRevoked':
    case 'BotRuntimeReplyDenied':
      return ui.askBotErrorAccess;
    case 'BotRuntimeApprovalDenied':
    case 'BotRuntimeApprovalExpired':
      return ui.askBotErrorApproval;
    case 'BotRuntimeLoop':
    case 'BotRuntimeBudget':
    case 'BotRuntimeTimeout':
      return ui.askBotErrorLimit;
    default:
      return ui.askBotErrorGeneric;
  }
}
