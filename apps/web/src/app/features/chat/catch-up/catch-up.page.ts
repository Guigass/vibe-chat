import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DigestApiService, DigestSection, DigestSettings, DigestView } from '../../../core/api/digest-api.service';
import { DirectoryApiService } from '../../../core/api/directory-api.service';
import { ui } from '../../../core/i18n/strings';
import { Workspace } from '../../../shared/models/chat.models';
/* Caminho direto, nao o barril shared/ui: ele alcanca o incident-banner, que
   fecha ciclo com o shell. */
import { Button } from '../../../shared/ui/button/button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Input } from '../../../shared/ui/input/input';
import { Select } from '../../../shared/ui/select/select';
import { Checkbox } from '../../../shared/ui';

@Component({
  selector: 'vc-catch-up-page',
  standalone: true,
  imports: [Button, Checkbox, EmptyState, Input, RouterLink, Select],
  template: `
    <main class="catch" data-testid="catch-up-page">
      <header class="catch__bar">
        <a routerLink="/app" class="catch__back">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              d="M10 3.5 5.5 8 10 12.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.75"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          {{ ui.catchUpBack }}
        </a>
        <h1>{{ ui.catchUpTitle }}</h1>
        <p class="catch__lead">{{ ui.catchUpLead }}</p>
      </header>

      @if (disabled()) {
        <vc-empty-state
          [level]="2"
          [title]="ui.catchUpDisabled"
          data-testid="catch-up-disabled"
        />
      } @else {
        <!-- O resumo e a razao desta tela, entao e o que ela mostra ao abrir.
             Antes a pagina abria num formulario de agendamento — horario,
             entrega, salvar — e o resumo so aparecia depois de um clique em
             "Gerar agora", la no fim. -->
        <section class="catch__digest" aria-live="polite">
          @if (workspaces().length > 1) {
            <vc-select
              class="catch__workspace"
              [label]="ui.workspace"
              [value]="workspaceId()"
              (valueChange)="workspaceId.set($event)"
            >
              @for (workspace of workspaces(); track workspace.id) {
                <option [value]="workspace.id">{{ workspace.name }}</option>
              }
            </vc-select>
          }
          @if (loading()) {
            <p class="catch__loading" data-testid="catch-up-loading">{{ ui.catchUpLoading }}</p>
          } @else if (error()) {
            <vc-empty-state [level]="2" [title]="ui.catchUpError">
              <vc-button type="button" testId="catch-up-generate" (click)="generate()">
                {{ ui.catchUpGenerate }}
              </vc-button>
            </vc-empty-state>
          } @else if (digest(); as view) {
            @if (itemCount(view) === 0) {
              <vc-empty-state
                [level]="2"
                [title]="ui.catchUpEmpty"
                [description]="aiLabel(view)"
                data-testid="catch-up-empty"
              >
                <vc-button
                  variant="ghost"
                  type="button"
                  testId="catch-up-generate"
                  [disabled]="!workspaceId()"
                  (click)="generate()"
                >{{ ui.catchUpGenerate }}</vc-button>
              </vc-empty-state>
            } @else {
              @if (view.summary) {
                <p class="catch__summary">{{ view.summary }}</p>
              }
              <p class="catch__note" data-testid="catch-up-ai" role="status">{{ aiLabel(view) }}</p>
              @if (view.externalDeferred || view.status === 'partial') {
                <p class="catch__note">{{ ui.catchUpPartial }}</p>
              }
              @for (section of view.sections; track section.kind) {
                @if (section.items.length) {
                  <!-- Cada assunto no seu bloco, com o seu titulo e a sua
                       moldura: numa coluna corrida de paragrafos nao se ve
                       onde um acaba e o outro comeca. -->
                  <section class="catch__section">
                    <h2>{{ sectionLabel(section.kind) }}</h2>
                    <ul>
                      @for (item of section.items; track item.sourceId) {
                        <li>
                          <span class="catch__channel">{{ item.channelName }}</span>
                          <a
                            class="catch__open"
                            data-testid="catch-up-item"
                            [href]="openHref(item.channelId, item.messageId, item.sequence)"
                          >{{ ui.catchUpOpen }}</a>
                        </li>
                      }
                    </ul>
                  </section>
                }
              }
              <vc-button
                variant="ghost"
                type="button"
                class="catch__again"
                testId="catch-up-generate"
                [disabled]="!workspaceId()"
                (click)="generate()"
              >{{ ui.catchUpGenerate }}</vc-button>
            }
          } @else {
            <vc-button
              type="button"
              testId="catch-up-generate"
              [disabled]="!workspaceId()"
              (click)="generate()"
            >{{ ui.catchUpGenerate }}</vc-button>
          }
        </section>

        <!-- Quando e como receber isto por conta propria e ajuste, nao e a
             tela: fica recolhido, depois do que se veio ler. -->
        <details class="catch__prefs">
          <!-- O triangulo nativo e do navegador, nao do produto: muda de
               forma entre Chrome, Firefox e Safari, nao segue a cor do tema e
               fica colado ao texto. A seta e desenhada aqui, e roda ao abrir. -->
          <summary>
            <svg class="catch__chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path
                d="M6 3.5 10.5 8 6 12.5"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            {{ ui.catchUpSettings }}
          </summary>
          <form class="catch__settings" (submit)="save($event)">
            <vc-checkbox
              [checked]="enabled()"
              (changed)="enabled.set(checked($event))"
              [label]="ui.catchUpEnabled"
            />
            <vc-select
              [label]="ui.catchUpCadence"
              testId="catch-up-cadence"
              [value]="cadence()"
              (valueChange)="cadence.set($any($event))"
            >
              <option value="daily">{{ ui.catchUpDaily }}</option>
              <option value="weekly">{{ ui.catchUpWeekly }}</option>
            </vc-select>
            <vc-input
              [label]="ui.catchUpTime"
              type="time"
              [value]="localTime()"
              (valueChange)="localTime.set($event)"
            />
            @if (cadence() === 'weekly') {
              <vc-select
                [label]="ui.catchUpWeekday"
                [value]="weekday() + ''"
                (valueChange)="weekday.set(+$event)"
              >
                @for (day of days; track day.value) {
                  <option [value]="day.value">{{ day.label }}</option>
                }
              </vc-select>
            }
            <vc-select
              [label]="ui.catchUpDelivery"
              [value]="delivery()"
              (valueChange)="delivery.set($any($event))"
            >
              <option value="in_app">{{ ui.catchUpInApp }}</option>
              <option value="email">{{ ui.catchUpEmail }}</option>
              <option value="push">{{ ui.catchUpPush }}</option>
            </vc-select>
            <vc-checkbox
              [checked]="includeAi()"
              (changed)="includeAi.set(checked($event))"
              [label]="ui.catchUpIncludeAi"
            />
            <div class="catch__save">
              <vc-button type="submit" testId="catch-up-save" [disabled]="saving()">
                {{ ui.catchUpSave }}
              </vc-button>
              @if (saved()) {
                <p class="catch__note" role="status">{{ ui.catchUpSaved }}</p>
              }
            </div>
          </form>
        </details>
      }
    </main>
  `,
  styles: `
    /* O fundo era da coluna de 44rem, nao da janela: numa tela de 1440 a
       pagina aparecia como uma tira de papel mais clara no meio de um vazio
       mais escuro. O fundo e da janela; a coluna so limita a medida do
       texto, que e para se poder ler. */
    :host {
      display: block;
      min-block-size: 100dvh;
      color: var(--vc-ink);
      background: var(--vc-surface);
      font-family: var(--vc-font-body);
    }

    .catch {
      max-width: 44rem;
      margin: 0 auto;
      padding: var(--vc-space-8) var(--vc-space-6);
    }

    .catch__bar {
      display: grid;
      gap: var(--vc-space-2);
      padding-block-end: var(--vc-space-4);
      border-block-end: 1px solid var(--vc-border);
    }

    /* Era um texto cinzento solto no canto, do tamanho de uma legenda, a
       fazer de unica saida da pagina. Agora tem a seta que diz para onde vai
       e o alvo de clique de um controlo. */
    .catch__back {
      justify-self: start;
      display: inline-flex;
      align-items: center;
      gap: var(--vc-space-1);
      min-block-size: var(--vc-density-row);
      margin-inline-start: calc(var(--vc-space-2) * -1);
      padding-inline: var(--vc-space-2);
      border-radius: var(--vc-radius-sm);
      color: var(--vc-ink-muted);
      font-size: var(--vc-text-sm);
      text-decoration: none;
    }

    .catch__back:hover {
      color: var(--vc-ink);
      background: color-mix(in srgb, var(--vc-ink) 6%, transparent);
    }

    .catch__back:focus-visible {
      outline: 2px solid var(--vc-brand);
      outline-offset: 2px;
    }

    /* O titulo da pagina tinha 16px: o mesmo corpo do texto ao lado dele. */
    h1 {
      margin: 0;
      font-family: var(--vc-font-display);
      font-size: var(--vc-text-2xl);
      font-weight: 560;
    }

    h2 {
      margin: 0;
      font-family: var(--vc-font-display);
      font-size: var(--vc-text-md);
      font-weight: 560;
    }

    .catch__lead {
      margin: 0;
      color: var(--vc-ink-muted);
      font-size: var(--vc-text-sm);
    }

    .catch__digest {
      display: grid;
      gap: var(--vc-space-4);
      margin-block: var(--vc-space-6);
      justify-items: start;
    }

    .catch__workspace { width: min(100%, 18rem); }

    .catch__summary { margin: 0; }

    /* O que a tela diz sobre si mesma — se a IA esta ligada, se o resumo veio
       parcial, se as preferencias foram salvas — e nota de rodape, nao
       conteudo: vinha do mesmo tamanho e da mesma cor do resumo. */
    .catch__note,
    .catch__loading {
      margin: 0;
      color: var(--vc-ink-muted);
      font-size: var(--vc-text-sm);
    }

    .catch__section {
      width: 100%;
      display: grid;
      gap: var(--vc-space-2);
      padding: var(--vc-space-4);
      border: 1px solid var(--vc-border);
      border-radius: var(--vc-radius-md);
      background: var(--vc-surface-elevated);
    }

    ul {
      display: grid;
      gap: 0;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: var(--vc-space-3);
      padding-block: var(--vc-space-2);
    }

    li + li { border-block-start: 1px solid var(--vc-border); }

    .catch__channel {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .catch__open {
      flex: none;
      color: var(--vc-brand);
      font-size: var(--vc-text-sm);
    }

    .catch__prefs {
      padding-block-start: var(--vc-space-4);
      border-block-start: 1px solid var(--vc-border);
    }

    .catch__prefs summary {
      display: flex;
      align-items: center;
      gap: var(--vc-space-2);
      min-block-size: var(--vc-density-row);
      cursor: pointer;
      color: var(--vc-ink-muted);
      font-family: var(--vc-font-display);
      /* Os dois: um por navegador. Sem ambos o triangulo nativo fica ao lado
         da seta desenhada, e sao duas setas a dizer o mesmo. */
      list-style: none;
    }

    .catch__prefs summary::-webkit-details-marker { display: none; }

    .catch__prefs summary:hover { color: var(--vc-ink); }

    .catch__prefs summary:focus-visible {
      outline: 2px solid var(--vc-brand);
      outline-offset: 2px;
      border-radius: var(--vc-radius-sm);
    }

    .catch__chevron {
      flex: 0 0 auto;
      transition: transform var(--vc-dur-fast) var(--vc-ease-out);
    }

    .catch__prefs[open] .catch__chevron { transform: rotate(90deg); }

    @media (prefers-reduced-motion: reduce) {
      .catch__chevron { transition: none; }
    }

    .catch__prefs[open] summary { margin-block-end: var(--vc-space-4); }

    .catch__settings {
      display: grid;
      gap: var(--vc-space-4);
      max-width: 22rem;
    }

    .catch__save {
      display: grid;
      gap: var(--vc-space-2);
      justify-items: start;
    }
  `,
})
export class CatchUpPage implements OnInit {
  readonly ui = ui;
  private readonly digests = inject(DigestApiService);
  private readonly directory = inject(DirectoryApiService);
  readonly disabled = signal(false);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly error = signal(false);
  readonly workspaces = signal<Workspace[]>([]);
  readonly workspaceId = signal('');
  readonly digest = signal<DigestView | null>(null);
  readonly enabled = signal(false);
  readonly cadence = signal<'daily' | 'weekly'>('daily');
  readonly localTime = signal('08:00');
  readonly weekday = signal(1);
  readonly delivery = signal<'in_app' | 'email' | 'push'>('in_app');
  readonly includeAi = signal(false);
  readonly days = [
    { value: 0, label: ui.catchUpSun },
    { value: 1, label: ui.catchUpMon },
    { value: 2, label: ui.catchUpTue },
    { value: 3, label: ui.catchUpWed },
    { value: 4, label: ui.catchUpThu },
    { value: 5, label: ui.catchUpFri },
    { value: 6, label: ui.catchUpSat },
  ];

  async ngOnInit(): Promise<void> {
    try {
      const settings = await this.digests.getSettings();
      this.apply(settings);
      const workspaces = await this.directory.getWorkspaces();
      this.workspaces.set(workspaces);
      this.workspaceId.set(workspaces[0]?.id ?? '');
      // a tela existe para mostrar o resumo: ela mesma o busca
      if (this.workspaceId()) {
        await this.generate();
      }
    } catch (error) {
      if (statusOf(error) === 404) {
        this.disabled.set(true);
        return;
      }
      this.error.set(true);
    }
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    this.saving.set(true);
    this.saved.set(false);
    this.error.set(false);
    try {
      const saved = await this.digests.saveSettings({
        enabled: this.enabled(),
        cadence: this.cadence(),
        localTime: this.localTime(),
        weekday: this.weekday(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        delivery: this.delivery(),
        includeAi: this.includeAi(),
        channelIds: [],
      });
      this.apply(saved);
      this.saved.set(true);
    } catch {
      this.error.set(true);
    } finally {
      this.saving.set(false);
    }
  }

  async generate(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) {
      this.error.set(true);
      return;
    }
    this.loading.set(true);
    this.error.set(false);
    try {
      const view = await this.digests.catchUp(workspaceId, `catch-${crypto.randomUUID()}`);
      this.digest.set(view);
    } catch (error) {
      if (statusOf(error) === 404) {
        this.disabled.set(true);
        return;
      }
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  sectionLabel(kind: DigestSection['kind']): string {
    switch (kind) {
      case 'unread':
        return ui.catchUpUnread;
      case 'mention':
        return ui.catchUpMention;
      case 'announcement':
        return ui.catchUpAnnouncement;
      case 'decision':
        return ui.catchUpDecision;
      default:
        return ui.catchUpTask;
    }
  }

  aiLabel(view: DigestView): string {
    if (view.aiStatus === 'failed') {
      return ui.catchUpAiFailed;
    }
    if (view.aiStatus === 'ready') {
      return ui.catchUpAiReady;
    }
    return ui.catchUpAiOff;
  }

  itemCount(view: DigestView): number {
    return view.sections.reduce((total, section) => total + section.items.length, 0);
  }

  openHref(channelId: string, messageId?: string | null, sequence?: number | null): string {
    const params = new URLSearchParams({ channel: channelId });
    if (messageId) {
      params.set('message', messageId);
    }
    if (sequence) {
      params.set('seq', String(sequence));
    }
    return `/app?${params.toString()}`;
  }

  checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  setCadence(event: Event): void {
    this.cadence.set(this.value(event) === 'weekly' ? 'weekly' : 'daily');
  }

  setDelivery(event: Event): void {
    const value = this.value(event);
    this.delivery.set(value === 'email' || value === 'push' ? value : 'in_app');
  }

  private apply(settings: DigestSettings): void {
    this.enabled.set(settings.enabled);
    this.cadence.set(settings.cadence === 'weekly' ? 'weekly' : 'daily');
    this.localTime.set(settings.localTime?.slice(0, 5) || '08:00');
    this.weekday.set(settings.weekday ?? 1);
    this.delivery.set(settings.delivery === 'email' || settings.delivery === 'push' ? settings.delivery : 'in_app');
    this.includeAi.set(!!settings.includeAi);
  }
}

function statusOf(error: unknown): number {
  return typeof error === 'object' && error !== null && 'status' in error ? Number((error as { status: number }).status) : 0;
}
