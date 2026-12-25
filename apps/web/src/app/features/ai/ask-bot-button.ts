import { A11yModule } from '@angular/cdk/a11y';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  BotRunRequest,
  BotRuntimeApiService,
  InvocableBot,
  botErrorCode,
  isTerminalRun,
} from '../../core/api/bot-runtime-api.service';
import { fillTemplate, ui } from '../../core/i18n/strings';
import { BotRunStore } from '../../core/services/bot-run.store';
import { ChannelStore } from '../../core/services/channel.store';
import { TopicStore } from '../../core/services/topic.store';
import { Button, IconButton } from '../../shared/ui';
import { Select, SelectOption } from '../../shared/ui/select/select';
import { Textarea } from '../../shared/ui/textarea/textarea';
import { botRunErrorText, botRunProblemText, botRunStatusText } from './bot-run-text';

/**
 * B-161: asks a bot a question from the open conversation. The button is only there when some bot can answer,
 * and it keeps telling how the question is going after the panel is closed.
 */
@Component({
  selector: 'vc-ask-bot-button',
  standalone: true,
  imports: [A11yModule, Button, IconButton, Select, Textarea],
  template: `
    @if (visible()) {
      <div class="ask">
        <span class="ask__button">
          <vc-icon-button data-testid="ask-bot-open" [label]="label()" [expanded]="open()" (click)="toggle()">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 8V4H8" />
              <rect x="4" y="8" width="16" height="12" rx="2" />
              <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
            </svg>
          </vc-icon-button>
          @if (mark(); as state) {
            <span class="ask__mark" data-testid="ask-bot-mark" [attr.data-state]="state" aria-hidden="true"></span>
          }
        </span>
        @if (!open()) {
          <span class="vc-sr-only" role="status">{{ mark() ? statusText() : '' }}</span>
        } @else {
          <section
            #panel
            class="ask__panel"
            data-testid="ask-bot-panel"
            role="dialog"
            aria-modal="true"
            tabindex="-1"
            cdkTrapFocus
            [cdkTrapFocusAutoCapture]="true"
            [attr.aria-label]="ui.askBotTitle"
            (keydown.escape)="$event.stopPropagation(); close()"
          >
            <header class="ask__head">
              <strong>{{ ui.askBotTitle }}</strong>
              <vc-icon-button [label]="ui.close" (click)="close()"><span aria-hidden="true">&times;</span></vc-icon-button>
            </header>
            @if (asked(); as asked) {
              <blockquote class="ask__quote">{{ asked.text }}</blockquote>
              <p class="ask__status" role="status" data-testid="ask-bot-status" [attr.data-status]="asked.run.status">
                {{ statusText() }}
              </p>
              @if (asked.run.tools.length > 0) {
                <p class="ask__note">{{ ui.askBotTools }}: {{ asked.run.tools.join(', ') }}</p>
              }
            }
            @if (problem(); as problem) {
              <p class="ask__error" role="alert" data-testid="ask-bot-error">{{ problem }}</p>
            }
            @if (busy()) {
              <div class="ask__actions">
                <vc-button variant="subtle" testId="ask-bot-cancel" [disabled]="cancelling()" (click)="cancel()">
                  {{ ui.askBotCancel }}
                </vc-button>
              </div>
            } @else if (needsTopic()) {
              <p class="ask__note" data-testid="ask-bot-topic">{{ ui.askBotOpenTopic }}</p>
            } @else if (bots().length === 0) {
              <p class="ask__note" data-testid="ask-bot-empty">{{ ui.askBotNoBots }}</p>
            } @else {
              <form class="ask__form" (submit)="$event.preventDefault(); send()">
                <vc-select [label]="ui.askBotBot" [(value)]="botId" [options]="botOptions()" [hint]="description()" />
                <vc-textarea
                  testId="ask-bot-question"
                  [label]="ui.askBotQuestion"
                  [rows]="3"
                  [maxlength]="2000"
                  [focusInitial]="true"
                  [(value)]="question"
                />
                <vc-select [label]="ui.askBotContext" [(value)]="context" [options]="contextOptions" />
                <p class="ask__note" data-testid="ask-bot-notice">{{ notice() }}</p>
                <div class="ask__actions">
                  <vc-button type="submit" testId="ask-bot-send" [disabled]="!canSend()" [loading]="sending()">
                    {{ repeatable() ? ui.askBotRetry : ui.askBotSend }}
                  </vc-button>
                </div>
              </form>
            }
          </section>
        }
      </div>
    }
  `,
  styleUrl: './ask-bot-button.scss',
})
export class AskBotButton {
  readonly ui = ui;
  private readonly api = inject(BotRuntimeApiService);
  private readonly channels = inject(ChannelStore);
  private readonly topics = inject(TopicStore);
  private readonly runs = inject(BotRunStore);
  private readonly injector = inject(Injector);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  readonly open = signal(false);
  readonly bots = signal<InvocableBot[]>([]);
  readonly botId = signal('');
  readonly question = signal('');
  readonly context = signal('5');
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);

  readonly contextOptions: SelectOption[] = [
    { value: '0', label: ui.askBotContextNone },
    { value: '5', label: ui.askBotContext5 },
    { value: '10', label: ui.askBotContext10 },
    { value: '20', label: ui.askBotContext20 },
  ];
  readonly botOptions = computed<SelectOption[]>(() => this.bots().map((bot) => ({ value: bot.id, label: bot.name })));
  readonly description = computed(() => this.bots().find((bot) => bot.id === this.botId())?.description ?? '');

  private readonly workspaceId = computed(() => this.channels.activeWorkspace()?.id ?? null);
  private readonly conversationId = computed(() => this.topics.open()?.id ?? this.channels.activeChannelId());
  readonly needsTopic = computed(() => this.channels.activeChannel()?.layout === 'Topics' && !this.topics.open());

  /** The question of this conversation. One asked elsewhere shows up there. */
  readonly asked = computed(() => this.runs.of(this.conversationId()));
  readonly busy = computed(() => {
    const run = this.asked()?.run;
    return !!run && !isTerminalRun(run.status);
  });
  readonly cancelling = computed(() => this.asked()?.run.cancelRequested ?? false);
  /** It ended and nobody got an answer. */
  readonly unanswered = computed(() => {
    const status = this.asked()?.run.status;
    return !!status && !this.busy() && status !== 'completed';
  });
  /** Asking the same again does nothing a second time. */
  readonly repeatable = computed(() => this.unanswered() && !this.asked()?.run.acted);
  readonly mark = computed(() => {
    if (this.busy()) return 'busy';
    const run = this.asked()?.run;
    // Who cancelled it already knows how it ended, unless the bot had done something before.
    return this.unanswered() && !(run?.status === 'cancelled' && !run.error && !run.acted) ? 'failed' : null;
  });
  readonly statusText = computed(() => {
    const run = this.asked()?.run;
    return run ? botRunStatusText(run) : '';
  });
  readonly problem = computed(() => {
    const run = this.asked()?.run;
    return this.error() ?? (run && this.unanswered() ? botRunProblemText(run) : null);
  });

  readonly visible = computed(() => this.open() || this.bots().length > 0 || this.asked() !== null);
  readonly label = computed(() => (this.mark() ? `${ui.askBotTitle} — ${this.statusText()}` : ui.askBotTitle));
  readonly canSend = computed(
    () =>
      this.botId() !== '' &&
      this.listedFor() === this.channels.activeChannelId() &&
      this.question().trim().length > 0 &&
      !this.sending(),
  );
  /** Everyone in the conversation reads the answer, and who asks has to know it before asking. */
  readonly notice = computed(() => {
    const channel = this.channels.activeChannel();
    const prefix = channel?.isGroupDm ? '' : channel?.isDirect ? '@' : '#';
    return fillTemplate(ui.askBotNotice, { name: this.topics.open()?.title ?? `${prefix}${channel?.name ?? ''}` });
  });

  /** The channel that `bots` is about: until the list of a new one arrives, the button stays where it was. */
  private readonly listedFor = signal<string | null>(null);
  private readonly drafts = new Map<string, string>();
  /** Workspaces where the server said bots are off: there is no point in asking again at every channel. */
  private readonly off = new Set<string>();
  /** The same question sent again after a dropped connection is the same question: the server answers it once. */
  private attempt: { of: string; key: string } | null = null;

  constructor() {
    effect(() => {
      this.workspaceId();
      this.channels.activeChannelId();
      untracked(() => {
        this.open.set(false);
        void this.load();
      });
    });
    // What is being written stays with its conversation, and a question that got no answer comes back to be asked again.
    effect((onCleanup) => {
      const conversationId = this.conversationId() ?? '';
      const lost = this.repeatable() ? untracked(this.asked)?.text : '';
      untracked(() => {
        this.error.set(null);
        this.question.set(this.drafts.get(conversationId) || lost || '');
      });
      onCleanup(() => this.drafts.set(conversationId, untracked(this.question)));
    });
    effect(() => {
      // The button that was pressed leaves with its state and takes the focus along. Without this, Tab and Esc
      // would act on the page behind the panel.
      this.busy();
      afterNextRender(() => this.keepFocus(), { injector: this.injector });
    });
  }

  toggle(): void {
    if (this.open()) {
      this.close();
      return;
    }
    // An answer already in the conversation has nothing more to tell here.
    if (this.asked()?.run.status === 'completed') this.dismiss();
    this.error.set(null);
    this.open.set(true);
    void this.load();
  }

  close(): void {
    this.open.set(false);
    // How it ended was on the screen: next time the panel starts clean.
    if (!this.busy()) this.dismiss();
  }

  async send(): Promise<void> {
    const workspaceId = this.workspaceId();
    const channelId = this.channels.activeChannelId();
    const conversationId = this.conversationId();
    if (!workspaceId || !channelId || !conversationId || !this.canSend()) return;
    const botId = this.botId();
    const text = this.question().trim();
    const body: BotRunRequest = {
      channelId,
      topicId: this.topics.open()?.id,
      question: text,
      contextMessages: Number(this.context()),
    };
    const of = JSON.stringify([botId, body]);
    if (this.attempt?.of !== of) this.attempt = { of, key: `ask-${crypto.randomUUID()}` };
    this.sending.set(true);
    this.error.set(null);
    try {
      const run = await this.api.createRun(workspaceId, botId, body, this.attempt.key);
      this.attempt = null;
      this.drafts.delete(conversationId);
      if (conversationId === this.conversationId()) this.question.set('');
      this.runs.follow(conversationId, { workspaceId, text, run });
    } catch (error) {
      // Whoever moved to another conversation finds the text where it was written.
      if (conversationId === this.conversationId()) this.error.set(botRunErrorText(botErrorCode(error)));
    } finally {
      this.sending.set(false);
    }
  }

  async cancel(): Promise<void> {
    const conversationId = this.conversationId();
    if (!conversationId) return;
    this.error.set(null);
    try {
      await this.runs.cancel(conversationId);
    } catch (error) {
      this.error.set(botRunErrorText(botErrorCode(error)));
    }
  }

  private dismiss(): void {
    const conversationId = this.conversationId();
    if (conversationId) this.runs.forget(conversationId);
  }

  private async load(): Promise<void> {
    const workspaceId = this.workspaceId();
    const channelId = this.channels.activeChannelId();
    if (!workspaceId || !channelId || this.off.has(workspaceId)) {
      this.bots.set([]);
      return;
    }
    let bots: InvocableBot[] = [];
    try {
      bots = await this.api.listBots(workspaceId, channelId);
    } catch (error) {
      if ((error as { status?: number }).status === 404) this.off.add(workspaceId);
      // No answer says nothing new about a channel whose bots are already known.
      else if (this.listedFor() === channelId) return;
    }
    if (channelId !== this.channels.activeChannelId()) return;
    this.bots.set(bots);
    this.listedFor.set(channelId);
    if (!bots.some((bot) => bot.id === this.botId())) this.botId.set(bots[0]?.id ?? '');
  }

  private keepFocus(): void {
    const active = document.activeElement;
    if (!active || active === document.body) this.panel()?.nativeElement.focus({ preventScroll: true });
  }
}
