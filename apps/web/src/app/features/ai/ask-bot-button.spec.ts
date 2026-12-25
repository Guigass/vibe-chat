import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { InteractivityChecker } from '@angular/cdk/a11y';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BotRun, BotRuntimeApiService } from '../../core/api/bot-runtime-api.service';
import { fillTemplate, ui } from '../../core/i18n/strings';
import { ChannelStore } from '../../core/services/channel.store';
import { TopicStore } from '../../core/services/topic.store';
import { Channel } from '../../shared/models/chat.models';
import { AskBotButton } from './ask-bot-button';
import { botRunErrorText, botRunProblemText, botRunStatusText } from './bot-run-text';

const run = (patch: Partial<BotRun> = {}): BotRun => ({
  id: 'run-1',
  botId: 'bot-1',
  status: 'queued',
  error: null,
  acted: false,
  cancelRequested: false,
  tools: [],
  ...patch,
});
const refused = (status: number, code: string) =>
  Object.assign(new Error(JSON.stringify({ error: code })), { status });

describe('bot run text', () => {
  it('names every state, and tells a first queue from a retry and a run from one being stopped', () => {
    expect(botRunStatusText(run())).toBe(ui.askBotStatusQueued);
    expect(botRunStatusText(run({ error: 'BotRuntimeProviderUnavailable' }))).toBe(ui.askBotStatusRetrying);
    expect(botRunStatusText(run({ status: 'running' }))).toBe(ui.askBotStatusRunning);
    expect(botRunStatusText(run({ status: 'running', cancelRequested: true }))).toBe(ui.askBotStatusCancelling);
    expect(botRunStatusText(run({ status: 'waiting_approval' }))).toBe(ui.askBotStatusWaiting);
    expect(botRunStatusText(run({ status: 'completed' }))).toBe(ui.askBotStatusCompleted);
    expect(botRunStatusText(run({ status: 'cancelled' }))).toBe(ui.askBotStatusCancelled);
    expect(botRunStatusText(run({ status: 'expired' }))).toBe(ui.askBotStatusExpired);
    expect(botRunStatusText(run({ status: 'failed', error: 'BotRuntimeCrashed' }))).toBe(ui.askBotStatusFailed);
  });

  it('turns API codes into one sentence and never shows the raw code', () => {
    expect(botRunErrorText('BotRuntimeConcurrency')).toBe(ui.askBotErrorBusy);
    expect(botRunErrorText('BotRuntimePolicyDenied')).toBe(ui.askBotErrorPolicy);
    expect(botRunErrorText('BotRuntimeAccessRevoked')).toBe(ui.askBotErrorAccess);
    // Each of these asks for something different from whoever reads it.
    expect(botRunErrorText('BotRuntimeBudget')).toBe(ui.askBotErrorLimit);
    expect(botRunErrorText('BotRuntimeDailyBudget')).toBe(ui.askBotErrorDailyBudget);
    expect(botRunErrorText('BotRuntimeApprovalDenied')).toBe(ui.askBotErrorApprovalDenied);
    expect(botRunErrorText('BotRuntimeApprovalExpired')).toBe(ui.askBotErrorApproval);
    expect(botRunErrorText('BotRuntimeActionUnconfirmed')).toBe(ui.askBotErrorUnconfirmed);
    expect(botRunErrorText('SomethingNew')).toBe(ui.askBotErrorGeneric);
    expect(botRunErrorText(null)).toBe(ui.askBotErrorGeneric);
  });

  it('warns, instead of inviting to ask again, once the bot did something', () => {
    const problem = (error: string | null, acted = true) => botRunProblemText(run({ status: 'failed', error, acted }));
    expect(problem(null, false)).toBeNull();
    expect(problem('BotRuntimeProviderUnavailable', false)).toBe(ui.askBotErrorProvider);
    for (const code of [null, 'BotRuntimeProviderUnavailable', 'BotRuntimeBudget', 'BotRuntimeCrashed']) {
      expect(problem(code)).toBe(ui.askBotActed);
    }
    // What happened to a second action still has to be said.
    expect(problem('BotRuntimeApprovalDenied')).toBe(`${ui.askBotErrorApprovalDenied} ${ui.askBotActed}`);
    expect(problem('BotRuntimeActionUnconfirmed')).toBe(ui.askBotErrorUnconfirmed);
  });
});

describe('AskBotButton', () => {
  let fixture: ComponentFixture<AskBotButton>;
  let topics: TopicStore;
  const listBots = vi.fn();
  const createRun = vi.fn();
  const getRun = vi.fn();
  const cancelRun = vi.fn();
  const channel = signal<Partial<Channel>>({ id: 'ch-1', name: 'geral' });
  const workspace = signal({ id: 'ws-1' });

  beforeEach(async () => {
    vi.useFakeTimers();
    channel.set({ id: 'ch-1', name: 'geral' });
    workspace.set({ id: 'ws-1' });
    listBots.mockReset().mockResolvedValue([{ id: 'bot-1', name: 'Oráculo', description: 'Responde sobre a casa' }]);
    createRun.mockReset().mockResolvedValue(run());
    getRun.mockReset().mockResolvedValue(run({ status: 'running' }));
    cancelRun.mockReset().mockResolvedValue(run({ status: 'cancelled' }));
    await TestBed.configureTestingModule({
      imports: [AskBotButton],
      providers: [
        { provide: BotRuntimeApiService, useValue: { listBots, createRun, getRun, cancelRun } },
        {
          provide: ChannelStore,
          useValue: { activeWorkspace: workspace, activeChannel: channel, activeChannelId: () => channel().id ?? null },
        },
      ],
    }).compileComponents();
    // jsdom has no layout: without this the focus trap sees no field at all.
    vi.spyOn(TestBed.inject(InteractivityChecker), 'isVisible').mockReturnValue(true);
    topics = TestBed.inject(TopicStore);
    fixture = TestBed.createComponent(AskBotButton);
    document.body.append(fixture.nativeElement);
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  const find = <T extends HTMLElement>(id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${id}"]`);
  const opener = () => find('ask-bot-open')?.querySelector('button') ?? null;
  const button = (id: string) => find<HTMLButtonElement>(id);
  const field = () => find<HTMLTextAreaElement>('ask-bot-question');
  const text = (id: string) => find(id)?.textContent?.trim() ?? null;
  const settle = async (ms = 0) => {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  };
  const click = async (element: HTMLElement | null) => {
    element!.focus();
    element!.click();
    await settle();
  };
  const write = async (value: string) => {
    field()!.value = value;
    field()!.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const ask = async (value = 'Qual é a política de férias?') => {
    await click(opener());
    await write(value);
    await click(button('ask-bot-send'));
  };
  const moveTo = async (next: Partial<Channel>) => {
    channel.set(next);
    await settle();
  };

  describe('when it is there', () => {
    it('shows only where the server says some bot can answer', async () => {
      expect(listBots).toHaveBeenLastCalledWith('ws-1', 'ch-1');
      expect(opener()).not.toBeNull();

      listBots.mockResolvedValue([]);
      await moveTo({ id: 'ch-2', name: 'sem-bot' });
      expect(listBots).toHaveBeenLastCalledWith('ws-1', 'ch-2');
      expect(opener()).toBeNull();
    });

    it('does not ask again in a workspace where bots are off', async () => {
      listBots.mockRejectedValue(refused(404, 'BotRuntimeDisabled'));
      await moveTo({ id: 'ch-2', name: 'outro' });
      expect(opener()).toBeNull();
      listBots.mockClear();
      await moveTo({ id: 'ch-3', name: 'mais-um' });
      expect(listBots).not.toHaveBeenCalled();
      expect(opener()).toBeNull();

      workspace.set({ id: 'ws-2' });
      await moveTo({ id: 'ch-4', name: 'de-outro-workspace' });
      expect(listBots).toHaveBeenCalledWith('ws-2', 'ch-4');
    });

    it('stays put while the list of the next channel loads, but asks nobody from the previous one', async () => {
      let arrive!: (bots: unknown[]) => void;
      listBots.mockReturnValue(new Promise((resolvePromise) => (arrive = resolvePromise)));
      await moveTo({ id: 'ch-2', name: 'outro' });
      expect(opener()).not.toBeNull();
      await click(opener());
      await write('oi');
      expect(button('ask-bot-send')!.disabled).toBe(true);

      arrive([{ id: 'bot-2', name: 'Suporte', description: '' }]);
      await settle();
      await click(button('ask-bot-send'));
      expect(createRun.mock.calls[0][1]).toBe('bot-2');
    });

    it('keeps the bots it knows when the list fails to refresh', async () => {
      listBots.mockRejectedValue(new TypeError('Failed to fetch'));
      await click(opener());
      expect(find('ask-bot-empty')).toBeNull();
      expect(field()).not.toBeNull();
    });

    it('sits in the header itself, and no narrow screen hides it', () => {
      const layout = (name: string) => readFileSync(resolve(process.cwd(), 'src/app/layout', name), 'utf8');
      const actions = layout('shell.page.html').split('class="shell__actions"')[1];
      expect(actions).toContain('<vc-ask-bot-button />');
      expect(layout('shell.page.scss')).not.toContain('vc-ask-bot-button');
      // Inside another button's component it disappeared together with it.
      expect(readFileSync(resolve(process.cwd(), 'src/app/features/ai/summarize-button.ts'), 'utf8')).not.toContain(
        'vc-ask-bot-button',
      );
    });
  });

  describe('asking', () => {
    it('sends the question with the chosen context and follows it to the end', async () => {
      await click(opener());
      fixture.componentInstance.context.set('10');
      await write('  Qual é a política de férias?  ');
      await click(button('ask-bot-send'));

      const [workspaceId, bot, body, key] = createRun.mock.calls[0];
      expect([workspaceId, bot]).toEqual(['ws-1', 'bot-1']);
      expect(body).toEqual({
        channelId: 'ch-1',
        topicId: undefined,
        question: 'Qual é a política de férias?',
        contextMessages: 10,
      });
      expect(String(key)).toMatch(/^ask-.{8,}/);
      expect(text('ask-bot-status')).toBe(ui.askBotStatusQueued);
      expect(find('ask-bot-panel')!.querySelector('blockquote')!.textContent).toBe('Qual é a política de férias?');

      getRun.mockResolvedValue(run({ status: 'completed' }));
      await settle(2_000);
      expect(text('ask-bot-status')).toBe(ui.askBotStatusCompleted);
      expect(field()!.value).toBe('');
      expect(text('ask-bot-send')).toBe(ui.askBotSend);
    });

    it('says before sending that everyone in the conversation reads the answer', async () => {
      await click(opener());
      expect(text('ask-bot-notice')).toBe(fillTemplate(ui.askBotNotice, { name: '#geral' }));
      await moveTo({ id: 'dm-1', name: 'Bruna', isDirect: true });
      await click(opener());
      expect(text('ask-bot-notice')).toBe(fillTemplate(ui.askBotNotice, { name: '@Bruna' }));
    });

    it('shows a sentence, not a code, when the server refuses, and keeps what was written', async () => {
      createRun.mockRejectedValue(refused(429, 'BotRuntimeConcurrency'));
      await ask('oi');
      expect(text('ask-bot-error')).toBe(ui.askBotErrorBusy);
      expect(field()!.value).toBe('oi');
    });

    it('sends the same question under the same key when the connection drops, and another under its own', async () => {
      createRun.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      await ask('oi');
      expect(text('ask-bot-error')).toBe(ui.askBotErrorGeneric);
      await click(button('ask-bot-send'));
      expect(createRun.mock.calls[1][3]).toBe(createRun.mock.calls[0][3]);

      getRun.mockResolvedValue(run({ status: 'completed' }));
      await settle(2_000);
      await write('oi');
      await click(button('ask-bot-send'));
      expect(createRun.mock.calls[2][3]).not.toBe(createRun.mock.calls[0][3]);
    });

    it('brings the question back when it ends without an answer, ready to be asked again', async () => {
      await ask('Quanto custa?');
      getRun.mockResolvedValue(run({ status: 'failed', error: 'BotRuntimeTimeout' }));
      await settle(2_000);
      expect(text('ask-bot-status')).toBe(ui.askBotStatusFailed);
      expect(text('ask-bot-error')).toBe(ui.askBotErrorTimeout);
      expect(field()!.value).toBe('Quanto custa?');
      expect(text('ask-bot-send')).toBe(ui.askBotRetry);

      createRun.mockResolvedValue(run({ id: 'run-2' }));
      await click(button('ask-bot-send'));
      expect(createRun).toHaveBeenCalledTimes(2);
      expect(createRun.mock.calls[1][2].question).toBe('Quanto custa?');
      expect(createRun.mock.calls[1][3]).not.toBe(createRun.mock.calls[0][3]);
      expect(text('ask-bot-status')).toBe(ui.askBotStatusQueued);
      expect(find('ask-bot-error')).toBeNull();
    });
  });

  describe('after the bot did something', () => {
    it('does not put the question back one click away from doing it again', async () => {
      await ask('Reserve a sala 2');
      getRun.mockResolvedValue(run({ status: 'failed', error: 'BotRuntimeProviderUnavailable', acted: true }));
      await settle(2_000);
      expect(find('ask-bot-panel')!.querySelector('blockquote')!.textContent).toBe('Reserve a sala 2');
      expect(text('ask-bot-error')).toBe(ui.askBotActed);
      expect(field()!.value).toBe('');
      expect(text('ask-bot-send')).toBe(ui.askBotSend);
    });

    it('tells whoever cancelled it, even with the panel closed', async () => {
      cancelRun.mockResolvedValue(run({ status: 'running', cancelRequested: true }));
      await ask('Reserve a sala 2');
      await click(button('ask-bot-cancel'));
      await click(opener());
      getRun.mockResolvedValue(run({ status: 'cancelled', acted: true }));
      await settle(5_000);
      expect(find('ask-bot-mark')!.dataset['state']).toBe('failed');
      await click(opener());
      expect(text('ask-bot-status')).toBe(ui.askBotStatusCancelled);
      expect(text('ask-bot-error')).toBe(ui.askBotActed);
    });
  });

  describe('in a channel of topics', () => {
    beforeEach(async () => moveTo({ id: 'ch-1', name: 'geral', layout: 'Topics' }));

    it('asks for a topic first, and sends the question to the open one', async () => {
      await click(opener());
      expect(text('ask-bot-topic')).toBe(ui.askBotOpenTopic);
      expect(button('ask-bot-send')).toBeNull();

      topics.open.set({ id: 'topic-1', title: 'Férias de julho' });
      await settle();
      expect(text('ask-bot-notice')).toBe(fillTemplate(ui.askBotNotice, { name: 'Férias de julho' }));
      await write('oi');
      await click(button('ask-bot-send'));
      expect(createRun.mock.calls[0][2]).toMatchObject({ channelId: 'ch-1', topicId: 'topic-1' });
    });

    it('shows each question in the topic where it was asked', async () => {
      topics.open.set({ id: 'topic-1', title: 'Férias' });
      await ask('oi');
      expect(text('ask-bot-status')).toBe(ui.askBotStatusQueued);
      topics.open.set({ id: 'topic-2', title: 'Salários' });
      await settle();
      expect(find('ask-bot-status')).toBeNull();
      expect(field()!.value).toBe('');
      topics.open.set({ id: 'topic-1', title: 'Férias' });
      await settle();
      expect(find('ask-bot-status')).not.toBeNull();
    });
  });

  describe('while the bot works', () => {
    it('goes on after the panel is closed, tells on the button, and is there when it opens again', async () => {
      await ask();
      getRun.mockResolvedValue(run({ status: 'running', tools: ['agenda.buscar'] }));
      await click(find('ask-bot-panel')!.querySelector('header button'));
      expect(find('ask-bot-panel')).toBeNull();
      await settle(2_000);
      expect(find('ask-bot-mark')!.dataset['state']).toBe('busy');
      expect(opener()!.getAttribute('aria-label')).toContain(ui.askBotStatusRunning);

      await click(opener());
      expect(text('ask-bot-status')).toBe(ui.askBotStatusRunning);
      expect(find('ask-bot-panel')!.textContent).toContain('agenda.buscar');
      getRun.mockResolvedValue(run({ status: 'completed' }));
      await settle(5_000);
      expect(text('ask-bot-status')).toBe(ui.askBotStatusCompleted);
    });

    it('tells on the closed button that a question got no answer, until someone reads why', async () => {
      await ask('Quanto custa?');
      await click(opener());
      getRun.mockResolvedValue(run({ status: 'failed', error: 'BotRuntimeDailyBudget' }));
      await settle(2_000);
      expect(find('ask-bot-mark')!.dataset['state']).toBe('failed');
      expect((fixture.nativeElement as HTMLElement).querySelector('.vc-sr-only[role=status]')!.textContent).toBe(
        ui.askBotStatusFailed,
      );
      await click(opener());
      expect(text('ask-bot-error')).toBe(ui.askBotErrorDailyBudget);
      await click(opener());
      expect(find('ask-bot-mark')).toBeNull();
      await click(opener());
      expect(find('ask-bot-status')).toBeNull();
      expect(field()!.value).toBe('Quanto custa?');
    });

    it('survives a visit to another channel, which starts with its own empty panel', async () => {
      await ask('oi');
      await moveTo({ id: 'ch-2', name: 'outro' });
      expect(find('ask-bot-panel')).toBeNull();
      expect(find('ask-bot-mark')).toBeNull();
      await click(opener());
      expect(find('ask-bot-status')).toBeNull();
      await write('rascunho');

      await moveTo({ id: 'ch-1', name: 'geral' });
      expect(find('ask-bot-mark')!.dataset['state']).toBe('busy');
      await moveTo({ id: 'ch-2', name: 'outro' });
      await click(opener());
      expect(field()!.value).toBe('rascunho');
    });

    it('does not touch the text of the channel someone moved to while the question was being sent', async () => {
      let accept!: (value: BotRun) => void;
      createRun.mockReturnValue(new Promise<BotRun>((resolvePromise) => (accept = resolvePromise)));
      await ask('do primeiro');
      await moveTo({ id: 'ch-2', name: 'outro' });
      await click(opener());
      await write('do segundo');
      accept(run());
      await settle();
      expect(field()!.value).toBe('do segundo');
      expect(find('ask-bot-status')).toBeNull();

      await moveTo({ id: 'ch-1', name: 'geral' });
      await click(opener());
      expect(text('ask-bot-status')).toBe(ui.askBotStatusQueued);
    });

    it('ends a question that has not started as soon as it is cancelled', async () => {
      await ask('oi');
      await click(button('ask-bot-cancel'));
      expect(cancelRun).toHaveBeenCalledWith('ws-1', 'bot-1', 'run-1');
      expect(text('ask-bot-status')).toBe(ui.askBotStatusCancelled);
      expect(find('ask-bot-mark')).toBeNull();
      expect(field()!.value).toBe('oi');
    });

    it('waits for the end of a question that was already being answered when it was cancelled', async () => {
      cancelRun.mockResolvedValue(run({ status: 'running', cancelRequested: true }));
      await ask('oi');
      await click(button('ask-bot-cancel'));
      expect(text('ask-bot-status')).toBe(ui.askBotStatusCancelling);
      expect(button('ask-bot-cancel')!.disabled).toBe(true);
      getRun.mockResolvedValue(run({ status: 'cancelled' }));
      await settle(5_000);
      expect(text('ask-bot-status')).toBe(ui.askBotStatusCancelled);
      expect(field()).not.toBeNull();
    });

    it('is never stuck when the answer arrives before the cancel', async () => {
      cancelRun.mockRejectedValue(refused(409, 'BotRuntimeAlreadyFinished'));
      getRun.mockResolvedValue(run({ status: 'completed' }));
      await ask('oi');
      await click(button('ask-bot-cancel'));
      expect(text('ask-bot-status')).toBe(ui.askBotStatusCompleted);
      expect(find('ask-bot-error')).toBeNull();
      expect(field()).not.toBeNull();
    });
  });

  describe('for a keyboard', () => {
    it('starts at the question, closes with Esc alone and gives the focus back', async () => {
      const behind = vi.fn();
      document.addEventListener('keydown', behind);
      await click(opener());
      expect(opener()!.getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(field());

      field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();
      document.removeEventListener('keydown', behind);
      expect(find('ask-bot-panel')).toBeNull();
      expect(behind).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(opener());
      expect(opener()!.getAttribute('aria-expanded')).toBe('false');
    });

    it('never drops the focus to the page behind when the button that was pressed leaves', async () => {
      await ask('oi');
      expect(button('ask-bot-send')).toBeNull();
      expect(find('ask-bot-panel')!.contains(document.activeElement)).toBe(true);
      await click(button('ask-bot-cancel'));
      expect(button('ask-bot-cancel')).toBeNull();
      expect(find('ask-bot-panel')!.contains(document.activeElement)).toBe(true);
    });
  });
});
