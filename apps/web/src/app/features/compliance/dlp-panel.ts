import { Component, OnInit, inject, signal } from '@angular/core';
import { DlpApiService, DlpMetricsView } from '../../core/api/dlp-api.service';
import { DirectoryApiService } from '../../core/api/directory-api.service';
import { translateErrorCode, ui } from '../../core/i18n/strings';

import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Input as VcInput } from '../../shared/ui/input/input';
import { Select } from '../../shared/ui/select/select';

@Component({
  selector: 'vc-dlp-panel',
  standalone: true,
  imports: [Button, EmptyState, Select, VcInput],
  template: `
    <div class="dlp" data-testid="dlp-panel">
      @if (loading()) {
        <p role="status">{{ ui.complianceLoading }}</p>
      } @else if (disabled()) {
        <vc-empty-state [title]="ui.dlpDisabled" [inline]="true" data-testid="dlp-disabled" />
      } @else if (denied()) {
        <vc-empty-state [title]="ui.complianceDenied" [inline]="true" />
      } @else {
        @if (notice()) {
          <p class="dlp__nota" role="status">{{ notice() }}</p>
        }
        @if (error()) {
          <p class="dlp__erro" role="alert">{{ error() }}</p>
        }

        <section class="compliance__bloco">
          <h2>{{ ui.dlpTitle }}</h2>
          <!-- Em que modo esta, quantas mensagens passaram por ele e o botao
               que o troca: tres paragrafos soltos, antes. O modo e um estado,
               e um estado le-se de relance. -->
          <div class="dlp__modo">
            <span class="compliance__estado">{{ simulation() ? ui.dlpSimulation : ui.dlpEnforce }}</span>
            <span class="compliance__meta" data-testid="dlp-metrics">
              {{ ui.dlpMetrics }}: {{ metrics().simulated }}/{{ metrics().total }}
            </span>
            <button type="button" class="vc-row-action" data-testid="dlp-mode" (click)="toggle()">
              {{ simulation() ? ui.dlpEnforce : ui.dlpSimulation }}
            </button>
          </div>
          <p class="dlp__lead">{{ ui.dlpReview }}</p>
        </section>

        <section class="compliance__bloco">
          <h2>{{ ui.dlpBadge }}</h2>
          <form class="compliance__form" (submit)="assign($event)">
            <vc-input
              [label]="ui.dlpChannel"
              testId="dlp-channel"
              [value]="channelId()"
              (valueChange)="channelId.set($event)"
            />
            <vc-select
              [label]="ui.dlpBadge"
              testId="dlp-label-key"
              [value]="labelKey()"
              (valueChange)="labelKey.set($event)"
              [options]="opcoesEtiquetas"
            />
            <vc-button type="submit">{{ ui.dlpAssign }}</vc-button>
          </form>
        </section>
      }
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .dlp { display: grid; gap: var(--vc-space-4); min-width: 0; }
    .dlp__nota, .dlp__erro, .dlp__lead { margin: 0; font-size: var(--vc-text-sm); }
    .dlp__nota, .dlp__lead { color: var(--vc-ink-muted); }
    .dlp__erro { color: var(--vc-danger); }
    .dlp__modo { display: flex; flex-wrap: wrap; align-items: center; gap: var(--vc-space-2); }
  `,
})
export class DlpPanel implements OnInit {
  private readonly dlp = inject(DlpApiService);
  private readonly directory = inject(DirectoryApiService);
  protected readonly ui = ui;
  protected readonly loading = signal(true);
  protected readonly disabled = signal(false);
  protected readonly denied = signal(false);
  protected readonly simulation = signal(true);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly metrics = signal<DlpMetricsView>({ total: 0, simulated: 0, blocked: 0 });
  protected readonly channelId = signal('');
  protected readonly opcoesEtiquetas = [
    { value: 'public', label: ui.dlpPublic },
    { value: 'internal', label: ui.dlpInternal },
    { value: 'confidential', label: ui.dlpConfidential },
    { value: 'restricted', label: ui.dlpRestricted },
  ];
  protected readonly labelKey = signal('internal');
  private workspaceId = '';

  async ngOnInit(): Promise<void> {
    try {
      const workspaces = await this.directory.getWorkspaces();
      const workspace = workspaces[0];
      if (!workspace) {
        this.denied.set(true);
        return;
      }
      this.workspaceId = workspace.id;
      await this.load();
    } catch {
      this.denied.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  async toggle(): Promise<void> {
    await this.run(async () => {
      const next = await this.dlp.setPolicy(this.workspaceId, !this.simulation());
      this.simulation.set(next.simulation);
      this.notice.set(ui.dlpSaved);
    });
  }

  async assign(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.channelId()) {
      return;
    }
    await this.run(async () => {
      await this.dlp.assign(this.workspaceId, 'channel', this.channelId(), this.labelKey());
      this.notice.set(ui.dlpSaved);
    });
  }

  protected text(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  private async load(): Promise<void> {
    try {
      const policy = await this.dlp.policy(this.workspaceId);
      this.simulation.set(policy.simulation);
      this.metrics.set(await this.dlp.metrics(this.workspaceId));
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 404) {
        this.disabled.set(true);
        return;
      }
      if (status === 403) {
        this.denied.set(true);
        return;
      }
      this.error.set(ui.complianceError);
    }
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.error.set('');
    try {
      await action();
      this.metrics.set(await this.dlp.metrics(this.workspaceId));
    } catch (error) {
      const raw = error instanceof Error ? error.message : '';
      const code = raw.match(/"error"\s*:\s*"([^"]+)"/)?.[1];
      this.error.set(translateErrorCode(code) || ui.complianceError);
    }
  }
}
