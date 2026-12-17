import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { PolicyControlView, PolicyPackApiService, PolicyPackCatalogItem } from '../../core/api/policy-pack-api.service';
import { DirectoryApiService } from '../../core/api/directory-api.service';
import { translateErrorCode, ui } from '../../core/i18n/strings';

import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Select } from '../../shared/ui/select/select';

@Component({
  selector: 'vc-policy-pack-panel',
  standalone: true,
  imports: [Button, EmptyState, Select],
  template: `
    <div class="packs" data-testid="policy-pack-panel">
      @if (loading()) {
        <p role="status">{{ ui.complianceLoading }}</p>
      } @else if (disabled()) {
        <vc-empty-state [title]="ui.policyPackDisabled" [inline]="true" data-testid="policy-pack-disabled" />
      } @else if (denied()) {
        <vc-empty-state [title]="ui.complianceDenied" [inline]="true" />
      } @else {
        @if (notice()) {
          <p class="packs__nota" role="status">{{ notice() }}</p>
        }
        @if (error()) {
          <p class="packs__erro" role="alert">{{ error() }}</p>
        }
        @if (drifted()) {
          <p class="packs__aviso" role="status" data-testid="policy-pack-drift">{{ ui.policyPackDrift }}</p>
        }
        @if (upgrade()) {
          <p class="packs__aviso" role="status">{{ ui.policyPackUpgrade }}</p>
        }

        <section class="compliance__bloco">
          <h2>{{ ui.policyPackTitle }}</h2>
          <p class="packs__lead" role="note">{{ ui.policyPackBaseline }}</p>
          <vc-select
            [label]="ui.policyPackPack"
            testId="policy-pack-id"
            [value]="packId()"
            (valueChange)="packId.set($event)"
            [options]="opcoesPacks()"
          />
          <!-- Quatro botoes em fila sem hierarquia: aplicar e o que muda o
               workspace, e por isso e o unico primario. -->
          <div class="packs__acoes">
            <vc-button size="sm" testId="policy-pack-apply" (click)="apply()">{{ ui.policyPackApply }}</vc-button>
            <vc-button size="sm" variant="ghost" (click)="preview()">{{ ui.policyPackPreview }}</vc-button>
            <vc-button size="sm" variant="ghost" (click)="rollback()">{{ ui.policyPackRollback }}</vc-button>
            <vc-button size="sm" variant="ghost" (click)="download()">{{ ui.policyPackExport }}</vc-button>
          </div>
        </section>

        <section class="compliance__bloco">
          <h2>{{ ui.policyPackPack }}</h2>
          @if (controls().length) {
            <ul class="compliance__lista">
              @for (control of controls(); track control.key) {
                <li class="compliance__linha">
                  <span class="compliance__nome">{{ control.key }}</span>
                  <span class="packs__valor">{{ control.value }}</span>
                  @if (control.locked) {
                    <span class="compliance__estado">{{ ui.policyPackLocked }}</span>
                  }
                </li>
              }
            </ul>
          } @else {
            <vc-empty-state [title]="ui.policyPackEmpty" [inline]="true" />
          }
        </section>
      }
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .packs { display: grid; gap: var(--vc-space-4); min-width: 0; }
    .packs__nota, .packs__erro, .packs__aviso, .packs__lead { margin: 0; font-size: var(--vc-text-sm); }
    .packs__nota, .packs__lead { color: var(--vc-ink-muted); }
    .packs__erro { color: var(--vc-danger); }
    .packs__aviso {
      padding: var(--vc-space-2) var(--vc-space-3);
      border: 1px solid var(--vc-brand);
      border-radius: var(--vc-radius-md);
    }
    .packs__acoes { display: flex; flex-wrap: wrap; gap: var(--vc-space-2); }
    .packs__valor { font-variant-numeric: tabular-nums; font-size: var(--vc-text-sm); color: var(--vc-ink-muted); }
  `,
})
export class PolicyPackPanel implements OnInit {
  private readonly packsApi = inject(PolicyPackApiService);
  private readonly directory = inject(DirectoryApiService);
  protected readonly ui = ui;
  protected readonly loading = signal(true);
  protected readonly disabled = signal(false);
  protected readonly denied = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly drifted = signal(false);
  protected readonly upgrade = signal(false);
  protected readonly packs = signal<PolicyPackCatalogItem[]>([]);
  protected readonly opcoesPacks = computed(() =>
    this.packs().map((pack) => ({ value: pack.id, label: pack.label })),
  );
  protected readonly packId = signal('');
  protected readonly controls = signal<PolicyControlView[]>([]);
  private workspaceId = '';
  private version = 1;

  async ngOnInit(): Promise<void> {
    try {
      const workspaces = await this.directory.getWorkspaces();
      const workspace = workspaces[0];
      if (!workspace) {
        this.denied.set(true);
        return;
      }
      this.workspaceId = workspace.id;
      const catalog = await this.packsApi.catalog(workspace.id);
      this.packs.set(catalog.packs);
      this.packId.set(catalog.packs[0]?.id ?? '');
      this.version = catalog.packs[0]?.version ?? 1;
      const drift = await this.packsApi.drift(workspace.id);
      this.drifted.set(drift.drifted);
      this.upgrade.set(drift.upgradeAvailable);
      if (drift.assigned) {
        this.controls.set(drift.controls);
      }
    } catch (error) {
      if (statusOf(error) === 404) {
        this.disabled.set(true);
        return;
      }
      this.denied.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected async preview(): Promise<void> {
    await this.run(async () => {
      const document = await this.packsApi.preview(this.workspaceId, this.packId(), this.versionFor());
      this.controls.set(document.controls ?? []);
    });
  }

  protected async apply(): Promise<void> {
    await this.run(async () => {
      const document = await this.packsApi.apply(this.workspaceId, this.packId(), this.versionFor());
      this.controls.set(document.controls ?? []);
      this.notice.set(ui.policyPackSaved);
      this.drifted.set(false);
    });
  }

  protected async rollback(): Promise<void> {
    await this.run(async () => {
      const document = await this.packsApi.rollback(this.workspaceId);
      this.controls.set(document.controls ?? []);
      this.notice.set(ui.policyPackSaved);
    });
  }

  protected async download(): Promise<void> {
    await this.run(async () => {
      await this.packsApi.exportPack(this.workspaceId);
      this.notice.set(ui.policyPackExport);
    });
  }

  protected text(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  private versionFor(): number {
    return this.packs().find((pack) => pack.id === this.packId())?.version ?? this.version;
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(translateErrorCode(codeOf(error)) || ui.policyPackError);
    }
  }
}

function statusOf(error: unknown): number {
  return typeof error === 'object' && error !== null && 'status' in error ? Number((error as { status: number }).status) : 0;
}

function codeOf(error: unknown): string {
  if (!(error instanceof Error)) {
    return '';
  }
  try {
    const parsed = JSON.parse(error.message) as { error?: string };
    return parsed.error ?? '';
  } catch {
    return '';
  }
}
