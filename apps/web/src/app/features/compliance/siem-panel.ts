import { Component, OnInit, inject, signal } from '@angular/core';
import { SiemApiService, SiemDestinationView } from '../../core/api/siem-api.service';
import { DirectoryApiService } from '../../core/api/directory-api.service';
import { translateErrorCode, ui } from '../../core/i18n/strings';

import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Input as VcInput } from '../../shared/ui/input/input';
import { Select } from '../../shared/ui/select/select';

@Component({
  selector: 'vc-siem-panel',
  standalone: true,
  imports: [Button, EmptyState, Select, VcInput],
  template: `
    <div class="siem" data-testid="siem-panel">
      @if (loading()) {
        <p role="status">{{ ui.complianceLoading }}</p>
      } @else if (disabled()) {
        <vc-empty-state [title]="ui.siemDisabled" [inline]="true" data-testid="siem-disabled" />
      } @else if (denied()) {
        <vc-empty-state [title]="ui.complianceDenied" [inline]="true" />
      } @else {
        @if (notice()) {
          <p class="siem__nota" role="status">{{ notice() }}</p>
        }
        @if (secret()) {
          <!-- Um segredo que so aparece uma vez merece destaque, nao mais um
               paragrafo igual aos outros. -->
          <p class="siem__segredo" role="status" data-testid="siem-secret">
            <span>{{ ui.siemSecretOnce }}</span>
            <code>{{ secret() }}</code>
          </p>
        }
        @if (error()) {
          <p class="siem__erro" role="alert">{{ error() }}</p>
        }

        <section class="compliance__bloco">
          <h2>{{ ui.siemTitle }}</h2>
          @if (rows().length) {
            <ul class="compliance__lista">
              @for (row of rows(); track row.id) {
                <li class="siem__destino" [attr.data-testid]="'siem-' + row.id">
                  <div class="compliance__linha">
                    <span class="compliance__nome">{{ row.name }}</span>
                    <span class="compliance__meta">{{ row.transport }}</span>
                    <span class="compliance__estado">{{ row.circuit }}</span>
                  </div>
                  <p class="compliance__meta">
                    {{ ui.siemLag }}: {{ row.lagSeconds }} · {{ ui.siemHealth }}: {{ row.lastSuccessAt ?? ui.siemEmpty }}
                  </p>
                  <p class="siem__mascara">{{ row.secretMask }}</p>
                  <!-- Quatro botoes de formulario por destino afogavam a
                       lista de destinos: sao acoes de linha. -->
                  <div class="siem__acoes">
                    <button type="button" class="vc-row-action" (click)="test(row)">{{ ui.siemTest }}</button>
                    <button type="button" class="vc-row-action" (click)="backfill(row)">{{ ui.siemBackfill }}</button>
                    <button type="button" class="vc-row-action" (click)="rotate(row)">{{ ui.siemRotate }}</button>
                    <button type="button" class="vc-row-action vc-row-action--danger" (click)="revoke(row)">{{ ui.siemRevoke }}</button>
                  </div>
                </li>
              }
            </ul>
          } @else {
            <vc-empty-state [title]="ui.siemEmpty" [inline]="true" />
          }
        </section>

        <section class="compliance__bloco">
          <h2>{{ ui.siemCreate }}</h2>
          <form class="compliance__form" (submit)="create($event)">
            <vc-input
              [label]="ui.siemDestination"
              testId="siem-name"
              [value]="name()"
              (valueChange)="name.set($event)"
            />
            <vc-input
              type="url"
              [label]="ui.siemUrl"
              testId="siem-url"
              [value]="url()"
              (valueChange)="url.set($event)"
            />
            <vc-select
              [label]="ui.siemTransport"
              testId="siem-transport"
              [value]="transport()"
              (valueChange)="transport.set($event)"
              [options]="opcoesTransporte"
            />
            <vc-button type="submit">{{ ui.siemCreate }}</vc-button>
          </form>
        </section>
      }
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .siem { display: grid; gap: var(--vc-space-4); min-width: 0; }
    .siem__nota, .siem__erro, .siem__mascara { margin: 0; font-size: var(--vc-text-sm); }
    .siem__nota { color: var(--vc-ink-muted); }
    .siem__erro { color: var(--vc-danger); }
    .siem__segredo {
      display: grid;
      gap: var(--vc-space-1);
      margin: 0;
      padding: var(--vc-space-3);
      border: 1px solid var(--vc-brand);
      border-radius: var(--vc-radius-md);
      font-size: var(--vc-text-sm);
    }
    .siem__segredo code { font-family: var(--vc-font-mono); overflow-wrap: anywhere; }
    .siem__destino {
      display: grid;
      gap: var(--vc-space-1);
      padding: var(--vc-space-2) 0;
      border-bottom: 1px solid var(--vc-border-subtle);
      min-width: 0;
    }
    .siem__destino:last-child { border-bottom: 0; }
    .siem__destino p { margin: 0; }
    .siem__mascara { font-family: var(--vc-font-mono); color: var(--vc-ink-muted); overflow-wrap: anywhere; }
    .siem__acoes { display: flex; flex-wrap: wrap; gap: var(--vc-space-1); }
  `,
})
export class SiemPanel implements OnInit {
  private readonly siem = inject(SiemApiService);
  private readonly directory = inject(DirectoryApiService);
  protected readonly ui = ui;
  protected readonly loading = signal(true);
  protected readonly disabled = signal(false);
  protected readonly denied = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly secret = signal('');
  protected readonly rows = signal<SiemDestinationView[]>([]);
  protected readonly name = signal('');
  protected readonly url = signal('');
  protected readonly transport = signal('webhook-json');
  protected readonly opcoesTransporte = [
    { value: 'webhook-json', label: ui.siemWebhook },
    { value: 'syslog-cef', label: ui.siemCef },
  ];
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

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set('');
    this.secret.set('');
    try {
      const row = await this.siem.create(this.workspaceId, this.name(), this.url(), this.transport());
      this.secret.set(row.secret ?? '');
      this.notice.set(ui.siemSaved);
      await this.load();
    } catch (err) {
      this.error.set(this.message(err));
    }
  }

  protected async test(row: SiemDestinationView): Promise<void> {
    await this.run(() => this.siem.test(this.workspaceId, row.id));
  }

  protected async backfill(row: SiemDestinationView): Promise<void> {
    await this.run(() => this.siem.backfill(this.workspaceId, row.id));
  }

  protected async rotate(row: SiemDestinationView): Promise<void> {
    this.secret.set('');
    try {
      const updated = await this.siem.rotate(this.workspaceId, row.id);
      this.secret.set(updated.secret ?? '');
      this.notice.set(ui.siemSaved);
      await this.load();
    } catch (err) {
      this.error.set(this.message(err));
    }
  }

  protected async revoke(row: SiemDestinationView): Promise<void> {
    await this.run(() => this.siem.revoke(this.workspaceId, row.id));
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    this.error.set('');
    try {
      await action();
      this.notice.set(ui.siemSaved);
      await this.load();
    } catch (err) {
      this.error.set(this.message(err));
    }
  }

  private async load(): Promise<void> {
    try {
      this.rows.set(await this.siem.list(this.workspaceId));
      this.disabled.set(false);
      this.denied.set(false);
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 404) {
        this.disabled.set(true);
        return;
      }
      this.denied.set(true);
    }
  }

  private message(err: unknown): string {
    const raw = err instanceof Error ? err.message : '';
    const code = raw.match(/"error"\s*:\s*"([^"]+)"/)?.[1];
    return translateErrorCode(code) || ui.siemError;
  }

}
