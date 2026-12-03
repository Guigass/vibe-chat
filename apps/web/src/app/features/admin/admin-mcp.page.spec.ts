import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { McpApiService, McpServerDetail } from '../../core/api/mcp-api.service';
import { ui } from '../../core/i18n/strings';
import { AdminContextService } from './admin-context.service';
import { AdminMcpPage } from './admin-mcp.page';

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

  beforeEach(async () => {
    list.mockReset();
    get.mockReset();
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
        {
          provide: AdminContextService,
          useValue: {
            ensureReady: vi.fn().mockResolvedValue(undefined),
            workspace: () => ({ id: 'ws-1' }),
          },
        },
        {
          provide: McpApiService,
          useValue: { list, get, create: vi.fn(), discover: vi.fn(), setEnabled: vi.fn(), rotate: vi.fn(), revoke: vi.fn(), approve: vi.fn(), grant: vi.fn(), call: vi.fn() },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminMcpPage);
    await fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
  });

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
});
