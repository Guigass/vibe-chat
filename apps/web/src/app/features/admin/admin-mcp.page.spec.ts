import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BotGuardrailApiService } from '../../core/api/bot-guardrail-api.service';
import { McpApiService, McpServerDetail } from '../../core/api/mcp-api.service';
import { ui } from '../../core/i18n/strings';
import { AdminContextService } from './admin-context.service';
import { AdminMcpPage } from './admin-mcp.page';
import { McpCallMemory } from './mcp-call-memory';

const detail: McpServerDetail = {
  id: 'server-1',
  name: 'ERP',
  endpoint: 'https://mcp.example/mcp',
  status: 'enabled',
  protocolVersion: '2025-11-25',
  lastError: null,
  transport: 'streamable-http',
  allowlist: ['mcp.example'],
  circuit: 'closed',
  authKind: 'secret-reference',
  audience: 'https://mcp.example/mcp',
  resource: 'https://mcp.example/mcp',
  tokenMask: '••••9f3a',
  tokenConfigured: true,
  tools: [{
    id: 'tool-1',
    name: 'stock',
    description: 'consulta',
    impactClass: 'write-high-impact',
    status: 'approved',
    schemaHash: 'abc',
    approvedSchemaHash: 'abc',
    previousSchemaHash: 'old',
    inputSchema: '{"type":"object"}',
    callCount: 0,
    lastCallAt: null,
    approvalRequired: true,
  }],
  grants: [],
};

describe('Admin MCP servers (B-158)', () => {
  let fixture: ComponentFixture<AdminMcpPage>;
  const list = vi.fn();
  const get = vi.fn();
  const call = vi.fn();
  const approve = vi.fn();
  const discover = vi.fn();
  const approvals = vi.fn();

  beforeEach(async () => {
    [list, get, call, approve, discover, approvals].forEach((mock) => mock.mockReset());
    approvals.mockResolvedValue({ items: [] });
    list.mockResolvedValue([{
      id: 'server-1',
      name: 'ERP',
      endpoint: 'https://mcp.example/mcp',
      status: 'enabled',
      protocolVersion: '2025-11-25',
      lastError: null,
    }]);
    get.mockResolvedValue(detail);

    await TestBed.configureTestingModule({
      imports: [AdminMcpPage],
      providers: [
        provideRouter([]),
        {
          provide: AdminContextService,
          useValue: {
            ensureReady: vi.fn().mockResolvedValue(undefined),
            workspace: () => ({ id: 'ws-1' }),
            canAccessArea: () => true,
          },
        },
        {
          provide: McpApiService,
          useValue: { list, get, create: vi.fn(), discover, setEnabled: vi.fn(), rotate: vi.fn(), revoke: vi.fn(), approve, grant: vi.fn(), call },
        },
        { provide: BotGuardrailApiService, useValue: { approvals } },
      ],
    }).compileComponents();
    await openPage();
  });

  /** Voltar de outra tela cria a pagina de novo: so os servicos de raiz continuam. */
  const openPage = async () => {
    fixture = TestBed.createComponent(AdminMcpPage);
    fixture.detectChanges();
    // As respostas simuladas chegam todas antes do proximo timer.
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };

  it('lists a server and shows the human approval hold', async () => {
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain('ERP');
    await fixture.componentInstance.open('server-1');
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="mcp-tool-stock"]')?.textContent).toContain(ui.mcpApprovalRequired);
    expect(host.textContent).toContain('••••9f3a');
    expect(host.textContent).not.toContain('mcp-live-token');
  });

  it('explains when MCP is switched off', async () => {
    list.mockRejectedValue(Object.assign(new Error('{"error":"McpDisabled"}'), { status: 404 }));
    await fixture.componentInstance.reload();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="mcp-disabled"]')?.textContent)
      .toContain(ui.mcpDisabled);
  });

  it('shows the empty state', async () => {
    list.mockResolvedValue([]);
    await fixture.componentInstance.reload();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="mcp-empty"]')?.textContent)
      .toContain(ui.mcpEmpty);
  });

  const callStock = async () => {
    await fixture.componentInstance.open('server-1');
    fixture.componentInstance.botId.set('bot-1');
    await fixture.componentInstance.call(detail.tools[0]);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="mcp-call"]')?.textContent ?? '';
  };
  const refusal = (body: object, status = 403) => Object.assign(new Error(JSON.stringify(body)), { status });
  const REQUEST = '11111111-1111-1111-1111-111111111111';
  const needsApproval = (approvalStatus = 'pending') =>
    refusal({ error: 'McpApprovalRequired', approvalRequired: true, approvalRequestId: REQUEST, approvalStatus, expiresAt: '2026-12-24T18:00:00Z' });
  const tool = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="mcp-tool-stock"]')!;

  it('shows the reason of a policy denial instead of asking for approval (B-160)', async () => {
    call.mockRejectedValue(refusal({ error: 'NoPolicy', approvalRequired: false }));
    const text = await callStock();
    expect(text).toContain('NoPolicy');
    expect(text).not.toContain(ui.mcpApprovalRequired);
  });

  it('drops a rejected approval so the next call asks again (B-160)', async () => {
    call.mockRejectedValueOnce(needsApproval());
    call.mockRejectedValue(refusal({ error: 'BotApprovalRejected', approvalRequired: true }));
    await callStock();
    await callStock();
    await callStock();
    expect(call.mock.calls[1][1]).toHaveProperty('approvalId');
    expect(call.mock.calls[2][1]).not.toHaveProperty('approvalId');
  });

  it('keeps the id while the request still waits, and never lends it to another call (B-160)', async () => {
    call.mockRejectedValueOnce(needsApproval());
    call.mockRejectedValue(refusal({ error: 'BotApprovalNotPending', approvalRequired: true }));
    await callStock();
    expect(await callStock()).toContain(ui.mcpApprovalWaiting);
    await callStock();
    expect(call.mock.calls[2][1]).toHaveProperty('approvalId', REQUEST);

    fixture.componentInstance.argumentsText.set('{"sku":"B2"}');
    await callStock();
    expect(call.mock.calls[3][1]).not.toHaveProperty('approvalId');
  });

  it('runs at once a call that was already approved (B-160)', async () => {
    call.mockRejectedValueOnce(needsApproval('approved'));
    call.mockResolvedValue({ status: 'ok', text: 'pedido criado' });
    expect(await callStock()).toContain('pedido criado');
    expect(call).toHaveBeenCalledTimes(2);
    expect(call.mock.calls[1][1]).toHaveProperty('approvalId', REQUEST);
    expect(call.mock.calls[1][2]).not.toBe(call.mock.calls[0][2]);
  });

  it('keeps the call for whoever leaves to approve it, and runs it on return (B-160)', async () => {
    call.mockRejectedValueOnce(needsApproval());
    fixture.componentInstance.argumentsText.set('{"sku":"A1"}');
    fixture.componentInstance.classification.set('confidential');
    expect(await callStock()).toContain(ui.mcpApprovalNext);
    expect(tool().querySelector('a')?.getAttribute('href')).toBe('/admin/bot-guardrails#approvals');

    fixture.destroy();
    approvals.mockResolvedValue({ items: [{ id: REQUEST, status: 'approved' }] });
    await openPage();
    expect(tool().textContent).toContain(ui.mcpApprovalReady);
    expect(fixture.componentInstance.argumentsText()).toBe('{"sku":"A1"}');

    call.mockResolvedValue({ status: 'ok', text: 'pedido criado' });
    await fixture.componentInstance.call(detail.tools[0]);
    fixture.detectChanges();
    expect(tool().textContent).toContain('pedido criado');
    expect(call.mock.calls[1][1]).toEqual({ ...call.mock.calls[0][1], approvalId: REQUEST });
    expect(TestBed.inject(McpCallMemory).waiting()).toBeNull();
  });

  it('says on return that the request was refused, and the next call opens another (B-160)', async () => {
    call.mockRejectedValue(needsApproval());
    await callStock();
    fixture.destroy();
    approvals.mockResolvedValue({ items: [{ id: REQUEST, status: 'denied' }] });
    await openPage();
    expect(tool().textContent).toContain(ui.mcpApprovalRejected);
    await fixture.componentInstance.call(detail.tools[0]);
    expect(call.mock.calls[1][1]).not.toHaveProperty('approvalId');
  });

  it('points at the field to fix instead of calling (B-160)', async () => {
    await fixture.componentInstance.open('server-1');
    fixture.componentInstance.argumentsText.set('[1]');
    await fixture.componentInstance.call(detail.tools[0]);
    fixture.detectChanges();
    expect(tool().textContent).toContain(ui.mcpBotRequired);
    expect(tool().textContent).toContain(ui.mcpArgumentsInvalid);
    expect(call).not.toHaveBeenCalled();
  });

  it('shows a failure beside the tool, never as a failure to save the server (B-160)', async () => {
    call.mockRejectedValue(Object.assign(new Error('Bad gateway'), { status: 502 }));
    await callStock();
    expect(tool().textContent).toContain(ui.mcpCallFailed);
    approve.mockRejectedValue(refusal({ error: 'McpInvalidImpact' }, 400));
    await fixture.componentInstance.approve(detail.tools[0]);
    fixture.detectChanges();
    expect(tool().querySelector('[role="alert"]')?.textContent).toContain(ui.botGuardError);
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(ui.mcpError);
  });

  it('answers a failed server action beside its buttons, with the reason (B-160)', async () => {
    await fixture.componentInstance.open('server-1');
    discover.mockRejectedValue(refusal({ error: 'McpTimeout' }, 429));
    await fixture.componentInstance.discover();
    fixture.detectChanges();
    const alert = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="mcp-detail"] [role="alert"]')!;
    expect(alert.textContent).toContain(ui.mcpReasonUnreachable);
    expect(alert.previousElementSibling?.textContent).toContain(ui.mcpDiscover);
  });

  it('ignores a second click while the call runs (B-160)', async () => {
    let answer = (_: object): void => undefined;
    call.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await fixture.componentInstance.open('server-1');
    fixture.componentInstance.botId.set('bot-1');
    const first = fixture.componentInstance.call(detail.tools[0]);
    await fixture.componentInstance.call(detail.tools[0]);
    answer({ status: 'ok', text: 'uma vez' });
    await first;
    expect(call).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.callResult()?.text).toBe('uma vez');
  });

  it('approves a tool again with the class it already has, unless another one is chosen (B-160)', async () => {
    approve.mockResolvedValue(detail);
    await fixture.componentInstance.open('server-1');
    fixture.detectChanges();
    const tool = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="mcp-tool-stock"]')!;
    const select = tool.querySelector('select')!;
    expect(select.value).toBe('write-high-impact');
    expect(tool.textContent).toContain(ui.mcpImpactWriteHigh);

    await fixture.componentInstance.approve(detail.tools[0]);
    expect(approve.mock.lastCall?.slice(0, 4)).toEqual(['ws-1', 'server-1', 'tool-1', 'write-high-impact']);

    select.value = 'external-communication';
    select.dispatchEvent(new Event('change'));
    await fixture.componentInstance.approve(detail.tools[0]);
    expect(approve.mock.lastCall?.[3]).toBe('external-communication');
  });
});
