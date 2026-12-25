import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import {
  BotRun,
  BotRuntimeApiService,
  InvocableBot,
  isTerminalRun,
} from '../../core/api/bot-runtime-api.service';
import { ui } from '../../core/i18n/strings';
import { ChannelStore } from '../../core/services/channel.store';
import { Button } from '../../shared/ui';
import { Select, SelectOption } from '../../shared/ui/select/select';
import { Textarea } from '../../shared/ui/textarea/textarea';
import { botRunErrorText, botRunStatusText } from './bot-run-text';

const POLL_MS = 2000;

@Component({
  selector: 'vc-ask-bot-button',
  standalone: true,
  imports: [Button, Select, Textarea],
  template: `
    @if (enabled) {
      <div class="ask">
        <vc-button variant="subtle" testId="ask-bot-open" (click)="toggle()">
          {{ ui.askBotButton }}
        </vc-button>
        @if (open()) {
          <section class="ask__panel" role="dialog" [attr.aria-label]="ui.askBotTitle" data-testid="ask-bot-panel">
            <header>
              <strong>{{ ui.askBotTitle }}</strong>
              <button type="button" (click)="close()" [attr.aria-label]="ui.askBotClose">×</button>
            </header>
            @if (bots().length === 0) {
              <p class="ask__muted" data-testid="ask-bot-empty">{{ ui.askBotNoBots }}</p>
            } @else {
              <vc-select [label]="ui.askBotBot" [(value)]="botId" [options]="botOptions()" />
              <vc-textarea [label]="ui.askBotQuestion" [rows]="3" [(value)]="question" />
              <vc-select [label]="ui.askBotContext" [(value)]="context" [options]="contextOptions" />
              <div class="ask__actions">
                @if (run() && !finished()) {
                  <vc-button variant="subtle" testId="ask-bot-cancel" (click)="cancel()">{{ ui.askBotCancel }}</vc-button>
                } @else {
                  <vc-button variant="primary" testId="ask-bot-send" [disabled]="!canSend()" [loading]="sending()" (click)="send()">
                    {{ run() ? ui.askBotRetry : ui.askBotSend }}
                  </vc-button>
                }
              </div>
            }
            @if (run(); as current) {
              <p class="ask__status" role="status" data-testid="ask-bot-status" [attr.data-status]="current.status">
                {{ statusText() }}
              </p>
              @if (current.tools.length > 0) {
                <p class="ask__muted">{{ ui.askBotTools }}: {{ current.tools.join(', ') }}</p>
              }
            }
            @if (error()) {
              <p class="ask__error" role="alert" data-testid="ask-bot-error">{{ error() }}</p>
            }
          </section>
        }
      </div>
    }
  `,
  styles: `
    .ask {
      position: relative;
    }
    .ask__panel {
      position: absolute;
      right: 0;
      top: calc(100% + 0.5rem);
      width: min(24rem, 86vw);
      display: grid;
      gap: var(--vc-space-3);
      padding: var(--vc-space-3) 1rem;
      border-radius: var(--vc-radius-md);
      border: 1px solid var(--vc-border);
      background: var(--vc-surface-elevated);
      box-shadow: var(--vc-shadow-soft);
      z-index: 5;
      animation: vc-fade-in-up var(--vc-dur-med) var(--vc-ease-out);
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    header button {
      border: 0;
      background: transparent;
      color: var(--vc-ink-muted);
      font-size: 1.2rem;
      cursor: pointer;
    }
    .ask__actions {
      display: flex;
      justify-content: flex-end;
    }
    .ask__status,
    .ask__muted,
    .ask__error {
      margin: 0;
      font-size: 0.85rem;
      line-height: 1.4;
    }
    .ask__status {
      color: var(--vc-ink);
    }
    .ask__muted {
      color: var(--vc-ink-muted);
    }
    .ask__error {
      color: var(--vc-danger);
    }
    @media (prefers-reduced-motion: reduce) {
      .ask__panel {
        animation: none;
      }
    }
  `,
})
export class AskBotButton implements OnDestroy {
  readonly ui = ui;
  private readonly api = inject(BotRuntimeApiService);
  private readonly channels = inject(ChannelStore);

  enabled = environment.botRuntimeEnabled;
  readonly open = signal(false);
  readonly bots = signal<InvocableBot[]>([]);
  readonly botId = signal('');
  readonly question = signal('');
  readonly context = signal('5');
  readonly sending = signal(false);
  readonly run = signal<BotRun | null>(null);
  readonly error = signal<string | null>(null);

  readonly contextOptions: SelectOption[] = [
    { value: '0', label: ui.askBotContextNone },
    { value: '5', label: ui.askBotContext5 },
    { value: '10', label: ui.askBotContext10 },
    { value: '20', label: ui.askBotContext20 },
  ];
  readonly botOptions = computed<SelectOption[]>(() => this.bots().map((bot) => ({ value: bot.id, label: bot.name })));
  readonly finished = computed(() => {
    const current = this.run();
    return current ? isTerminalRun(current.status) : false;
  });
  readonly canSend = computed(() => this.botId() !== '' && this.question().trim().length > 0 && !this.sending());
  readonly statusText = computed(() => {
    const current = this.run();
    return current ? botRunStatusText(current.status, current.error) : '';
  });

  private timer: ReturnType<typeof setTimeout> | null = null;
  private invocation = '';

  ngOnDestroy(): void {
    this.stopPolling();
  }

  async toggle(): Promise<void> {
    if (this.open()) {
      this.close();
      return;
    }
    this.open.set(true);
    this.error.set(null);
    const workspace = this.channels.activeWorkspace();
    if (!workspace) return;
    try {
      const bots = await this.api.listBots(workspace.id);
      this.bots.set(bots);
      if (!this.botId() && bots.length > 0) this.botId.set(bots[0].id);
    } catch {
      this.bots.set([]);
    }
  }

  close(): void {
    this.open.set(false);
    this.stopPolling();
  }

  async send(): Promise<void> {
    const workspace = this.channels.activeWorkspace();
    const channel = this.channels.activeChannel();
    if (!workspace || !channel || !this.canSend()) return;
    this.sending.set(true);
    this.error.set(null);
    this.run.set(null);
    // One key per pressed button: a double click or a retried request is the same run.
    this.invocation = `ask-${crypto.randomUUID()}`;
    try {
      const created = await this.api.createRun(
        workspace.id,
        this.botId(),
        { channelId: channel.id, question: this.question().trim(), contextMessages: Number(this.context()) },
        this.invocation,
      );
      this.run.set(created);
      this.question.set('');
      this.schedulePoll(workspace.id);
    } catch (err) {
      this.error.set(botRunErrorText(codeOf(err)));
    } finally {
      this.sending.set(false);
    }
  }

  async cancel(): Promise<void> {
    const workspace = this.channels.activeWorkspace();
    const current = this.run();
    if (!workspace || !current) return;
    try {
      this.run.set(await this.api.cancelRun(workspace.id, current.botId, current.id));
      this.stopPolling();
    } catch (err) {
      this.error.set(botRunErrorText(codeOf(err)));
    }
  }

  private schedulePoll(workspaceId: string): void {
    this.stopPolling();
    this.timer = setTimeout(async () => {
      const current = this.run();
      if (!current || isTerminalRun(current.status)) return;
      try {
        const next = await this.api.getRun(workspaceId, current.botId, current.id);
        this.run.set(next);
        if (next.error && isTerminalRun(next.status)) this.error.set(botRunErrorText(next.error));
      } catch {
        // A dropped poll is not a failed run: the canonical state is read again on the next tick.
      }
      const after = this.run();
      if (after && !isTerminalRun(after.status)) this.schedulePoll(workspaceId);
    }, POLL_MS);
  }

  private stopPolling(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

function codeOf(err: unknown): string | null {
  if (!(err instanceof Error)) return null;
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    return parsed.error ?? null;
  } catch {
    return null;
  }
}
