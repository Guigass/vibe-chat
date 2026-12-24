import { describe, expect, it } from 'vitest';
import { ui } from '../../core/i18n/strings';
import { errorBody, reasonText } from './bot-guard-reasons';

describe('Bot guardrail reasons (B-160)', () => {
  it('names the policy field that refused', () => {
    expect(reasonText('ToolDenied')).toBe(`${ui.botGuardReasonOutside} ${ui.botGuardTools}`);
    expect(reasonText('BudgetExceeded')).toBe(`${ui.botGuardReasonLimit} ${ui.botGuardDailyBudget}`);
  });

  it('has a sentence for the states of an approval', () => {
    expect(reasonText('BotApprovalNotPending')).toBe(ui.mcpApprovalWaiting);
    expect(reasonText('BotApprovalExpired')).toBe(ui.mcpApprovalExpired);
  });

  it('leaves an unknown code to the screen', () => {
    expect(reasonText('SomethingNew')).toBe('');
  });

  it('reads the code only from a JSON body', () => {
    expect(errorBody(new Error('{"error":"NoPolicy"}')).error).toBe('NoPolicy');
    expect(errorBody(new Error('Bad gateway: McpDisabled'))).toEqual({});
    expect(errorBody(new Error('null'))).toEqual({});
    expect(errorBody('offline')).toEqual({});
  });
});
