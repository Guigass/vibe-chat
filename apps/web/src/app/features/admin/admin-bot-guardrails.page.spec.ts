import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiBotApiService } from '../../core/api/ai-bot-api.service';
import { BotGuardrailApiService } from '../../core/api/bot-guardrail-api.service';
import { ui } from '../../core/i18n/strings';
import { AdminContextService } from './admin-context.service';
import { AdminBotGuardrailsPage, toDocument, toForm } from './admin-bot-guardrails.page';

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

  const publishButton = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="bot-guardrails-publish"]')!;

  beforeEach(async () => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.policy.mockResolvedValue({ botId: '', currentVersion: 0, document: null, versions: [], kills: [] });
    api.approvals.mockResolvedValue({
      items: [{ id: 'a1', botId: 'b1', toolName: 'stock', impact: 'write_reversible', channelId: null, arguments: { sku: 'A1' }, status: 'pending', expiresAt: '2026-12-19T12:00:00Z', serverName: 'ERP producao', requesterName: 'Bob' }],
    });
    api.findings.mockResolvedValue({ items: [] });
    api.simulate.mockResolvedValue({ current: { outcome: 'deny', reasonCode: 'NoPolicy' }, draft: { outcome: 'allow', reasonCode: 'Allowed' }, changed: ['tools'] });

    await TestBed.configureTestingModule({
      imports: [AdminBotGuardrailsPage],
      providers: [
        { provide: BotGuardrailApiService, useValue: api },
        { provide: AiBotApiService, useValue: { list: vi.fn().mockResolvedValue([]) } },
        { provide: AdminContextService, useValue: { ensureReady: vi.fn(), workspace: () => ({ id: 'ws-1' }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminBotGuardrailsPage);
    await fixture.componentInstance.ngOnInit();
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

  it('turns comma separated values into rule lists', () => {
    const form = toForm(null);
    form.rules.tools.allow = ' stock , , price ';
    expect(toDocument(form).tools.allow).toEqual(['stock', 'price']);
    expect(toDocument(form).requireCitations).toBe(true);
  });
});
