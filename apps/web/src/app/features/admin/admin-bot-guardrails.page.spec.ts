import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiBotApiService } from '../../core/api/ai-bot-api.service';
import { BotGuardrailApiService, BotPolicyDocument } from '../../core/api/bot-guardrail-api.service';
import { fillTemplate, ui } from '../../core/i18n/strings';
import { AdminContextService } from './admin-context.service';
import { AdminBotGuardrailsPage } from './admin-bot-guardrails.page';
import { toDocument, toForm } from './bot-policy-form';
import { McpCallMemory } from './mcp-call-memory';

describe('Admin bot guardrails (B-160)', () => {
  let fixture: ComponentFixture<AdminBotGuardrailsPage>;
  const api = {
    policy: vi.fn(),
    approvals: vi.fn(),
    findings: vi.fn(),
    simulate: vi.fn(),
    publish: vi.fn(),
    rollback: vi.fn(),
    kill: vi.fn(),
    decide: vi.fn(),
  };

  /** As respostas simuladas chegam todas antes do proximo timer. */
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  const host = () => fixture.nativeElement as HTMLElement;
  const publishButton = () => host().querySelector<HTMLButtonElement>('[data-testid="bot-guardrails-publish"]')!;
  const view = (partial: object = {}) => ({
    botId: '', currentVersion: 0, document: null, inherited: null, operatorStopped: false, versions: [], kills: [], ...partial,
  });
  const allowing = (tools: string): BotPolicyDocument => {
    const form = toForm(null);
    form.rules.tools.allow = tools;
    return toDocument(form);
  };
  const refusal = (error: string, status: number) => Object.assign(new Error(JSON.stringify({ error })), { status });

  beforeEach(async () => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.policy.mockResolvedValue(view());
    api.approvals.mockResolvedValue({
      items: [{ id: 'a1', botId: 'b1', toolName: 'stock', impact: 'write_reversible', channelId: null, arguments: { sku: 'A1' }, status: 'pending', expiresAt: '2026-12-19T12:00:00Z', serverName: 'ERP producao', requesterName: 'Bob' }],
    });
    api.findings.mockResolvedValue({ items: [] });
    api.simulate.mockResolvedValue({ current: { outcome: 'deny', reasonCode: 'NoPolicy' }, draft: { outcome: 'allow', reasonCode: 'Allowed' }, changed: ['tools'] });

    await TestBed.configureTestingModule({
      imports: [AdminBotGuardrailsPage],
      providers: [
        provideRouter([]),
        { provide: BotGuardrailApiService, useValue: api },
        { provide: AiBotApiService, useValue: { list: vi.fn().mockResolvedValue([]) } },
        { provide: AdminContextService, useValue: { ensureReady: vi.fn(), workspace: () => ({ id: 'ws-1' }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminBotGuardrailsPage);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
  });

  it('only publishes a draft that was simulated, and a change asks again', async () => {
    expect(publishButton().disabled).toBe(true);
    await fixture.componentInstance.simulate();
    fixture.detectChanges();
    expect(publishButton().disabled).toBe(false);
    fixture.componentInstance.setRule('tools', 'allow', 'stock');
    fixture.detectChanges();
    expect(publishButton().disabled).toBe(true);
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('shows tool and arguments before approving', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('stock');
    expect(text).toContain('{"sku":"A1"}');
    expect(text).toContain('ERP producao');
    expect(text).toContain('Bob');
    expect(text).toContain(ui.botGuardPending);
  });

  it('shows the policy a bot inherits and starts its draft from it', async () => {
    api.policy.mockResolvedValue(view({ botId: 'b1', inherited: { version: 3, document: allowing('stock') } }));
    await fixture.componentInstance.selectBot('b1');
    fixture.detectChanges();
    expect(host().querySelector('[data-testid="bot-guardrails-version"]')?.textContent)
      .toContain(fillTemplate(ui.botGuardInherited, { version: 3 }));
    expect(toDocument(fixture.componentInstance.form()).tools.allow).toEqual(['stock']);
  });

  it('never leaves the policy of one scope publishable to another', async () => {
    api.policy.mockResolvedValue(view({ currentVersion: 1, document: allowing('stock') }));
    await fixture.componentInstance.reload();
    await fixture.componentInstance.simulate();

    api.policy.mockRejectedValue(new Error('offline'));
    await fixture.componentInstance.selectBot('b1');
    await fixture.componentInstance.publish();
    fixture.detectChanges();
    expect(publishButton()).toBeNull();
    expect(host().textContent).toContain(ui.botGuardError);
    expect(host().textContent).toContain(ui.retry);
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('ignores the late answer of a scope that is no longer selected', async () => {
    const answers = new Map<string, (value: object) => void>();
    api.policy.mockImplementation((_: string, botId: string) => new Promise((resolve) => answers.set(botId, resolve)));
    const first = fixture.componentInstance.selectBot('b1');
    const second = fixture.componentInstance.selectBot('b2');
    answers.get('b2')!(view({ botId: 'b2', currentVersion: 2, document: allowing('price') }));
    answers.get('b1')!(view({ botId: 'b1', currentVersion: 1, document: allowing('stock') }));
    await Promise.all([first, second]);
    expect(fixture.componentInstance.policy()?.botId).toBe('b2');
    expect(toDocument(fixture.componentInstance.form()).tools.allow).toEqual(['price']);
  });

  it.each([
    ['the workspace', { kills: ['workspace'] }, ui.botGuardStoppedWorkspace],
    ['the operator', { operatorStopped: true }, ui.botGuardStoppedOperator],
    ['the bot itself', { kills: ['bot:b1'] }, ui.botGuardStoppedBot],
  ])('says that %s was stopped when a bot is selected', async (_, partial, text) => {
    expect(host().querySelector('[data-testid="bot-guardrails-stopped"]')).toBeNull();
    api.policy.mockResolvedValue(view({ botId: 'b1', ...partial }));
    await fixture.componentInstance.selectBot('b1');
    fixture.detectChanges();
    expect(host().querySelector('[data-testid="bot-guardrails-stopped"]')?.textContent).toContain(text);
  });

  it('marks the wrong field, moves the focus to it and sends nothing', async () => {
    fixture.componentInstance.setLimit('dailyBudgetUsd', '1.500');
    fixture.detectChanges();
    expect(host().textContent).not.toContain(ui.botGuardInvalidBudget);
    await fixture.componentInstance.simulate();
    fixture.detectChanges();
    expect(host().textContent).toContain(ui.botGuardInvalidBudget);
    expect(document.activeElement?.id).toBe('guard-dailyBudgetUsd');
    expect(api.simulate).not.toHaveBeenCalled();
  });

  it('keeps the edit when someone published first, and offers to discard it', async () => {
    fixture.componentInstance.setRule('tools', 'allow', 'mine');
    await fixture.componentInstance.simulate();
    api.publish.mockRejectedValue(refusal('BotPolicyVersionConflict', 409));
    await fixture.componentInstance.publish();
    fixture.detectChanges();
    expect(fixture.componentInstance.form().rules.tools.allow).toBe('mine');
    expect(host().querySelector('form [role="alert"]')?.textContent).toContain(ui.botGuardConflict);

    api.policy.mockResolvedValue(view({ currentVersion: 1, document: allowing('theirs') }));
    [...host().querySelectorAll('button')].find((button) => button.textContent?.includes(ui.botGuardDiscardReload))!.click();
    await settle();
    expect(fixture.componentInstance.form().rules.tools.allow).toBe('theirs');
    expect(fixture.componentInstance.actionError()).toBeNull();
  });

  it('explains a decision that came too late and refreshes the list', async () => {
    api.decide.mockRejectedValue(refusal('BotApprovalNotPending', 409));
    api.approvals.mockResolvedValue({ items: [] });
    await fixture.componentInstance.decide('a1', true);
    fixture.detectChanges();
    expect(host().textContent).toContain(ui.botGuardDecideTaken);
    expect(host().textContent).toContain(ui.botGuardNoApprovals);
  });

  it('leads back to the call that waits for an approval', () => {
    expect(host().querySelector('[data-testid="bot-guardrails-back"]')).toBeNull();
    TestBed.inject(McpCallMemory).waiting.set({
      workspaceId: 'ws-1', serverId: 's1', toolId: 't1', toolName: 'stock', botId: 'b1', channelId: '',
      classification: 'internal', argumentsText: '{}', approval: { id: 'a1', signature: 'x' },
    });
    fixture.detectChanges();
    expect(host().querySelector('[data-testid="bot-guardrails-back"]')?.getAttribute('href')).toBe('/admin/mcp');
  });

  it('explains a denial and keeps its code', () => {
    expect(fixture.componentInstance.decisionText({ outcome: 'deny', reasonCode: 'NoPolicy' })).toContain(ui.botGuardReasonNoPolicy);
    expect(fixture.componentInstance.changedText(['tools', 'approvalTtlSeconds'])).toBe(`${ui.botGuardTools}, ${ui.botGuardApprovalTtl}`);
  });

  it('says next to the button what was stopped, and which version is active after a restore', async () => {
    const text = (id: string) => host().querySelector(`[data-testid="${id}"]`)?.textContent ?? '';
    api.policy.mockResolvedValue(view({ currentVersion: 2, document: allowing('stock'), versions: [{ version: 2 }, { version: 1 }] }));
    await fixture.componentInstance.loadPolicy();
    fixture.detectChanges();
    expect(text('bot-guardrails-kill-state')).toBe('');
    expect(text('bot-guardrails-active')).toContain('2');

    api.kill.mockResolvedValue({ kills: ['workspace'] });
    await fixture.componentInstance.toggleKill();
    api.rollback.mockResolvedValue(view({ currentVersion: 1, document: allowing('stock'), versions: [{ version: 2 }, { version: 1 }], kills: ['workspace'] }));
    await fixture.componentInstance.rollback(1);
    fixture.detectChanges();
    expect(text('bot-guardrails-kill-state')).toContain(ui.botGuardStoppedWorkspace);
    expect(text('bot-guardrails-active')).toContain('1');
  });

  it('keeps the keyboard near the answer when the pressed button goes away', async () => {
    const press = async (button: HTMLButtonElement) => {
      button.focus();
      button.click();
      await settle();
      fixture.detectChanges();
      await settle();
    };
    api.decide.mockResolvedValue({ status: 'approved' });
    api.approvals.mockResolvedValue({ items: [] });
    await press(host().querySelector('[data-testid="bot-guardrails-approve"]')!);
    expect(document.activeElement?.id).toBe('approvals');

    await fixture.componentInstance.simulate();
    fixture.detectChanges();
    api.publish.mockResolvedValue(view({ currentVersion: 1, document: allowing('stock') }));
    await press(publishButton());
    expect(document.activeElement?.id).toBe('guard-published');

    await fixture.componentInstance.simulate();
    fixture.detectChanges();
    api.publish.mockRejectedValue(refusal('BotPolicyVersionConflict', 409));
    await press(publishButton());
    expect(document.activeElement).toBe(publishButton());
    await press([...host().querySelectorAll('button')].find((button) => button.textContent?.includes(ui.botGuardDiscardReload))!);
    expect(document.activeElement?.id).toBe('guard-version');
  });
});
