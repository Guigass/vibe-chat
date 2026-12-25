import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BotRun, BotRuntimeApiService } from '../../core/api/bot-runtime-api.service';
import { ui } from '../../core/i18n/strings';
import { ChannelStore } from '../../core/services/channel.store';
import { AskBotButton } from './ask-bot-button';
import { botRunErrorText, botRunStatusText } from './bot-run-text';

const run = (patch: Partial<BotRun> = {}): BotRun => ({
  id: 'run-1',
  botId: 'bot-1',
  status: 'queued',
  error: null,
  retryable: false,
  tools: [],
  waitingApprovalId: null,
  messageId: null,
  ...patch,
});

describe('bot run text', () => {
  it('names every state and separates a first queue from a retry', () => {
    expect(botRunStatusText('queued', null)).toBe(ui.askBotStatusQueued);
    expect(botRunStatusText('queued', 'BotRuntimeProviderUnavailable')).toBe(ui.askBotStatusRetrying);
    expect(botRunStatusText('waiting_approval', null)).toBe(ui.askBotStatusWaiting);
    expect(botRunStatusText('completed', null)).toBe(ui.askBotStatusCompleted);
    expect(botRunStatusText('failed', 'BotRuntimeCrashed')).toBe(ui.askBotStatusFailed);
  });

  it('turns API codes into one sentence and never shows the raw code', () => {
    expect(botRunErrorText('BotRuntimeConcurrency')).toBe(ui.askBotErrorBusy);
    expect(botRunErrorText('BotRuntimePolicyDenied')).toBe(ui.askBotErrorPolicy);
    expect(botRunErrorText('BotRuntimeAccessRevoked')).toBe(ui.askBotErrorAccess);
    expect(botRunErrorText('SomethingNew')).toBe(ui.askBotErrorGeneric);
    expect(botRunErrorText(null)).toBe(ui.askBotErrorGeneric);
  });
});

describe('AskBotButton', () => {
  let fixture: ComponentFixture<AskBotButton>;
  const listBots = vi.fn();
  const createRun = vi.fn();
  const getRun = vi.fn();
  const cancelRun = vi.fn();

  beforeEach(async () => {
    vi.useFakeTimers();
    listBots.mockReset().mockResolvedValue([{ id: 'bot-1', name: 'Oráculo', description: '' }]);
    createRun.mockReset().mockResolvedValue(run());
    getRun.mockReset().mockResolvedValue(run({ status: 'completed', messageId: 'msg-1' }));
    cancelRun.mockReset().mockResolvedValue(run({ status: 'cancelled' }));
    await TestBed.configureTestingModule({
      imports: [AskBotButton],
      providers: [
        { provide: BotRuntimeApiService, useValue: { listBots, createRun, getRun, cancelRun } },
        {
          provide: ChannelStore,
          useValue: { activeWorkspace: () => ({ id: 'ws-1' }), activeChannel: () => ({ id: 'ch-1' }) },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AskBotButton);
    fixture.componentInstance.enabled = true;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  const host = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  };

  it('stays out of the way while the feature is off', () => {
    const off = TestBed.createComponent(AskBotButton);
    off.componentInstance.enabled = false;
    off.detectChanges();
    expect((off.nativeElement as HTMLElement).querySelector('[data-testid="ask-bot-open"]')).toBeNull();
  });

  it('asks once with the chosen context, then follows the run until it ends', async () => {
    await fixture.componentInstance.toggle();
    await settle();
    expect(listBots).toHaveBeenCalledWith('ws-1');
    fixture.componentInstance.question.set('  Qual é a política de férias?  ');
    fixture.componentInstance.context.set('10');
    await fixture.componentInstance.send();
    await settle();

    expect(createRun).toHaveBeenCalledTimes(1);
    const [workspace, bot, body, key] = createRun.mock.calls[0];
    expect(workspace).toBe('ws-1');
    expect(bot).toBe('bot-1');
    expect(body).toEqual({ channelId: 'ch-1', question: 'Qual é a política de férias?', contextMessages: 10 });
    expect(String(key)).toMatch(/^ask-/);
    expect(host().querySelector('[data-testid="ask-bot-status"]')?.textContent).toContain(ui.askBotStatusQueued);

    await vi.advanceTimersByTimeAsync(2100);
    fixture.detectChanges();
    expect(getRun).toHaveBeenCalledWith('ws-1', 'bot-1', 'run-1');
    expect(host().querySelector('[data-testid="ask-bot-status"]')?.textContent).toContain(ui.askBotStatusCompleted);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(getRun).toHaveBeenCalledTimes(1);
  });

  it('shows a sentence, not a code, when the server refuses', async () => {
    createRun.mockRejectedValue(new Error(JSON.stringify({ error: 'BotRuntimeConcurrency' })));
    await fixture.componentInstance.toggle();
    fixture.componentInstance.question.set('oi');
    await fixture.componentInstance.send();
    await settle();
    const text = host().querySelector('[data-testid="ask-bot-error"]')?.textContent ?? '';
    expect(text).toContain(ui.askBotErrorBusy);
    expect(text).not.toContain('BotRuntime');
  });

  it('cancels a run in progress and stops polling', async () => {
    await fixture.componentInstance.toggle();
    fixture.componentInstance.question.set('oi');
    await fixture.componentInstance.send();
    await settle();
    await fixture.componentInstance.cancel();
    await settle();
    expect(cancelRun).toHaveBeenCalledWith('ws-1', 'bot-1', 'run-1');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(getRun).not.toHaveBeenCalled();
    expect(host().querySelector('[data-testid="ask-bot-status"]')?.textContent).toContain(ui.askBotStatusCancelled);
  });

  it('says so when no bot can answer in this channel', async () => {
    listBots.mockResolvedValue([]);
    await fixture.componentInstance.toggle();
    await settle();
    expect(host().querySelector('[data-testid="ask-bot-empty"]')?.textContent).toContain(ui.askBotNoBots);
  });
});
