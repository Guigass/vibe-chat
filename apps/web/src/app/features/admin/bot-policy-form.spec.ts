import { describe, expect, it } from 'vitest';
import { ui } from '../../core/i18n/strings';
import { formErrors, toDocument, toForm } from './bot-policy-form';

describe('Bot policy form (B-160)', () => {
  it('turns comma separated values into rule lists', () => {
    const form = toForm(null);
    form.rules.tools.allow = ' stock , , price ';
    expect(toDocument(form).tools.allow).toEqual(['stock', 'price']);
    expect(toDocument(form).requireCitations).toBe(true);
  });

  it('gives back the document it was filled with', () => {
    const form = toForm(null);
    form.rules.destinations.deny = 'example.org, example.net';
    form.limits.dailyBudgetUsd = '0,25';
    form.requireCitations = false;
    const document = toDocument(form);
    expect(document.limits.dailyBudgetUsd).toBe(0.25);
    expect(toDocument(toForm(document))).toEqual(document);
    expect(formErrors(toForm(document)).size).toBe(0);
  });

  it.each([['1,5', 1.5], ['1.5', 1.5], ['0,50', 0.5], ['0', 0], ['0,125', 0.125], ['1500', 1500]])('reads the budget %s', (text, value) => {
    const form = toForm(null);
    form.limits.dailyBudgetUsd = text;
    expect(formErrors(form).size).toBe(0);
    expect(toDocument(form).limits.dailyBudgetUsd).toBe(value);
  });

  it.each(['', 'abc', '1,5 USD', '-1', '1.500', '1,500', '1.500,00'])('refuses the budget "%s" instead of sending zero', (text) => {
    const form = toForm(null);
    form.limits.dailyBudgetUsd = text;
    expect([...formErrors(form)]).toEqual([['dailyBudgetUsd', ui.botGuardInvalidBudget]]);
    expect(toDocument(form).limits.dailyBudgetUsd).toBeNaN();
  });

  it('lists every wrong field, in the order of the screen', () => {
    const form = toForm(null);
    form.approvalTtlSeconds = '29';
    form.limits.maxTurns = '4,5';
    form.limits.maxPromptTokens = '2147483648';
    form.rules.tools.allow = '*';
    form.rules.models.deny = Array.from({ length: 101 }, (_, n) => `m${n}`).join(',');
    expect([...formErrors(form)]).toEqual([
      ['models-deny', ui.botGuardInvalidList],
      ['tools-allow', ui.botGuardInvalidWildcard],
      ['maxPromptTokens', ui.botGuardInvalidInteger],
      ['maxTurns', ui.botGuardInvalidInteger],
      ['approvalTtlSeconds', ui.botGuardInvalidTtl],
    ]);
  });

  it('accepts denying every tool', () => {
    const form = toForm(null);
    form.rules.tools.deny = '*';
    expect(formErrors(form).size).toBe(0);
  });
});
