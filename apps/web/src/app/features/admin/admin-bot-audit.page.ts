import { Component, inject, OnInit, signal } from '@angular/core';
import { BotAuditApiService, BotAuditMetrics, BotAuditRunDetail, BotAuditRunSummary } from '../../core/api/bot-audit-api.service';
import { ui } from '../../core/i18n/strings';
import { AdminContextService } from './admin-context.service';
import { AdminAreaId } from './admin-permissions';
import { EmptyState } from '../../shared/ui';

@Component({
  selector: 'vc-admin-bot-audit',
  standalone: true,
  imports: [EmptyState],
  templateUrl: './admin-bot-audit.page.html',
  styleUrl: './admin-shared.scss',
})
export class AdminBotAuditPage implements OnInit {
  readonly areaId: AdminAreaId = 'botAudit';
  readonly ui = ui;

  private readonly api = inject(BotAuditApiService);
  readonly ctx = inject(AdminContextService);

  readonly loading = signal(true);
  readonly disabled = signal(false);
  readonly denied = signal(false);
  readonly loadError = signal(false);
  readonly actionError = signal('');
  readonly reported = signal(false);
  readonly metrics = signal<BotAuditMetrics | null>(null);
  readonly runs = signal<BotAuditRunSummary[]>([]);
  readonly selected = signal<BotAuditRunDetail | null>(null);

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    await this.ctx.ensureReady();
    const workspaceId = this.ctx.workspace()?.id;
    this.loading.set(true);
    this.disabled.set(false);
    this.denied.set(false);
    this.loadError.set(false);
    this.selected.set(null);
    if (!workspaceId) {
      this.loading.set(false);
      this.denied.set(true);
      return;
    }

    try {
      const [metrics, page] = await Promise.all([this.api.metrics(workspaceId), this.api.list(workspaceId)]);
      this.metrics.set(metrics);
      this.runs.set(page.items);
    } catch (error) {
      this.fail(error, true);
    } finally {
      this.loading.set(false);
    }
  }

  async open(runId: string): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    if (!workspaceId) return;
    this.actionError.set('');
    this.reported.set(false);
    try {
      this.selected.set(await this.api.get(workspaceId, runId));
    } catch (error) {
      this.fail(error, false);
    }
  }

  close(): void {
    this.selected.set(null);
    this.reported.set(false);
  }

  async report(): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    const current = this.selected();
    if (!workspaceId || !current) return;
    this.actionError.set('');
    try {
      await this.api.report(workspaceId, current.id, 'unsafe', crypto.randomUUID());
      this.reported.set(true);
    } catch (error) {
      this.fail(error, false);
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'completed':
      case 'approved':
        return ui.botAuditStatusCompleted;
      case 'failed':
      case 'error':
        return ui.botAuditStatusFailed;
      case 'cancelled':
        return ui.botAuditStatusCancelled;
      case 'started':
      case 'requested':
        return ui.botAuditStatusStarted;
      case 'denied':
        return ui.botAuditStatusDenied;
      default:
        return ui.botAuditStatusOther;
    }
  }

  private fail(error: unknown, loading: boolean): void {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('BotAuditDisabled')) {
      this.disabled.set(true);
      return;
    }
    if (message.includes('403') || (error as { status?: number }).status === 403) {
      if (loading) this.denied.set(true);
      else this.actionError.set(ui.botAuditDenied);
      return;
    }
    if (loading) this.loadError.set(true);
    else this.actionError.set(ui.botAuditError);
  }
}
