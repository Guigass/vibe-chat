import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BotAuditApiService, BotAuditRunDetail } from '../../core/api/bot-audit-api.service';
import { ui } from '../../core/i18n/strings';
import { AdminContextService } from './admin-context.service';
import { AdminBotAuditPage } from './admin-bot-audit.page';

const detail: BotAuditRunDetail = {
  id: 'run-1',
  botId: 'bot-1',
  botVersion: 2,
  status: 'completed',
  stopReason: 'completed',
  correlationId: 'corr-1',
  estimatedCostUsd: 0.02,
  latencyMs: 40,
  omitted: ['chain_of_thought', 'prompt'],
  createdAt: '2026-12-07T12:00:00Z',
  provider: 'mock',
  modelId: 'mock',
  promptSha256: 'abc',
  transcriptStored: true,
  tools: [{
    id: 'tool-1',
    toolName: 'stock',
    status: 'completed',
    effect: 'completed',
    correlationId: 'corr-1',
    causationId: 'cause-1',
  }],
  approvals: [],
  policyDenyCount: 1,
};

describe('Admin bot audit (B-159)', () => {
  let fixture: ComponentFixture<AdminBotAuditPage>;
  const metrics = vi.fn();
  const list = vi.fn();
  const get = vi.fn();
  const report = vi.fn();

  beforeEach(async () => {
    metrics.mockReset();
    list.mockReset();
    get.mockReset();
    report.mockReset();
    metrics.mockResolvedValue({
      runs: 1, success: 1, errors: 0, p95LatencyMs: 40, estimatedCostUsd: 0.02,
      promptTokens: 12, completionTokens: 4, toolDenies: 0, approvals: 1, citations: 1,
      retrievalDenied: 0, indexLagSeconds: 0, staleVectors: 0, deletePropagations: 0, policyDenies: 1,
    });
    list.mockResolvedValue({ items: [detail], nextCursor: null });
    get.mockResolvedValue(detail);
    report.mockResolvedValue({ id: 'report-1', reasonCode: 'unsafe' });

    await TestBed.configureTestingModule({
      imports: [AdminBotAuditPage],
      providers: [
        {
          provide: AdminContextService,
          useValue: {
            ensureReady: vi.fn().mockResolvedValue(undefined),
            workspace: () => ({ id: 'ws-1' }),
          },
        },
        { provide: BotAuditApiService, useValue: { metrics, list, get, report } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminBotAuditPage);
    await fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
  });

  it('shows volume and opens a redacted run', async () => {
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="bot-audit-runs"]')?.textContent).toContain('1');
    await fixture.componentInstance.open('run-1');
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="bot-audit-omitted"]')?.textContent).toContain(ui.botAuditOmitted);
    expect(host.textContent).toContain('stock');
    expect(host.textContent).not.toContain('sk-live');
  });

  it('explains when audit is switched off', async () => {
    metrics.mockRejectedValue(Object.assign(new Error('{"error":"BotAuditDisabled"}'), { status: 404 }));
    await fixture.componentInstance.reload();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="bot-audit-disabled"]')?.textContent)
      .toContain(ui.botAuditDisabled);
  });

  it('shows the empty state', async () => {
    metrics.mockResolvedValue({
      runs: 0, success: 0, errors: 0, p95LatencyMs: 0, estimatedCostUsd: 0,
      promptTokens: 0, completionTokens: 0, toolDenies: 0, approvals: 0, citations: 0,
      retrievalDenied: 0, indexLagSeconds: 0, staleVectors: 0, deletePropagations: 0, policyDenies: 0,
    });
    list.mockResolvedValue({ items: [], nextCursor: null });
    await fixture.componentInstance.reload();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="bot-audit-empty"]')?.textContent)
      .toContain(ui.botAuditEmpty);
  });
});
