import { BotRun } from '../../core/api/bot-runtime-api.service';
import { ui } from '../../core/i18n/strings';

export function botRunStatusText(run: BotRun): string {
  switch (run.status) {
    case 'queued':
      // A queued run that carries an error is waiting for another attempt, not for a first one.
      return run.error ? ui.askBotStatusRetrying : ui.askBotStatusQueued;
    case 'running':
      return run.cancelRequested ? ui.askBotStatusCancelling : ui.askBotStatusRunning;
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
    case 'BotRuntimeTopicRequired':
      return ui.askBotOpenTopic;
    case 'BotRuntimeProviderUnavailable':
      return ui.askBotErrorProvider;
    case 'BotRuntimePolicyDenied':
      return ui.askBotErrorPolicy;
    case 'BotRuntimeAccessRevoked':
      return ui.askBotErrorAccess;
    case 'BotRuntimeReplyDenied':
      return ui.askBotErrorReply;
    case 'BotRuntimeApprovalDenied':
      return ui.askBotErrorApprovalDenied;
    case 'BotRuntimeApprovalExpired':
      return ui.askBotErrorApproval;
    case 'BotRuntimeActionUnconfirmed':
      return ui.askBotErrorUnconfirmed;
    case 'BotRuntimeBudget':
      return ui.askBotErrorLimit;
    case 'BotRuntimeDailyBudget':
      return ui.askBotErrorDailyBudget;
    case 'BotRuntimeTimeout':
      return ui.askBotErrorTimeout;
    default:
      return ui.askBotErrorGeneric;
  }
}
