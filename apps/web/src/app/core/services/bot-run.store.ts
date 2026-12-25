import { Injectable, inject, signal } from '@angular/core';
import {
  BotRun,
  BotRuntimeApiService,
  botErrorCode,
  isTerminalRun,
} from '../api/bot-runtime-api.service';

const FIRST_READ_MS = 2_000;
const SLOWEST_READ_MS = 10_000;

/** A question asked from the panel, kept until the person has seen how it ended. */
export interface BotQuestion {
  workspaceId: string;
  text: string;
  run: BotRun;
}

/**
 * B-161: follows each question until the bot is done with it, whether or not the panel is on screen.
 * One question per conversation (the topic, or the channel when it has no topics), so what is shown in
 * a conversation is always about it. The server holds the truth: this only reads it again.
 */
@Injectable({ providedIn: 'root' })
export class BotRunStore {
  private readonly api = inject(BotRuntimeApiService);
  private readonly questions = signal<Record<string, BotQuestion>>({});
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  of(conversationId: string | null): BotQuestion | null {
    return conversationId ? (this.questions()[conversationId] ?? null) : null;
  }

  follow(conversationId: string, question: BotQuestion): void {
    this.questions.update((all) => ({ ...all, [conversationId]: question }));
    if (!isTerminalRun(question.run.status)) this.schedule(conversationId, FIRST_READ_MS);
  }

  forget(conversationId: string): void {
    clearTimeout(this.timers.get(conversationId));
    this.timers.delete(conversationId);
    this.questions.update(({ [conversationId]: _, ...others }) => others);
  }

  /**
   * A question that has not started ends at once. One in progress is only told to stop, and one that ended
   * meanwhile refuses: in both cases what counts is the state read next.
   */
  async cancel(conversationId: string): Promise<void> {
    const question = this.questions()[conversationId];
    if (!question) return;
    try {
      this.put(conversationId, question, await this.api.cancelRun(question.workspaceId, question.run.botId, question.run.id));
    } catch (error) {
      if (statusOf(error) !== 409) throw error;
      await this.read(conversationId, FIRST_READ_MS);
    }
  }

  private schedule(conversationId: string, wait: number): void {
    clearTimeout(this.timers.get(conversationId));
    this.timers.set(conversationId, setTimeout(() => void this.read(conversationId, wait), wait));
  }

  private async read(conversationId: string, wait: number): Promise<void> {
    const question = this.questions()[conversationId];
    if (!question || isTerminalRun(question.run.status)) return;
    const before = question.run;
    let changed = false;
    try {
      const run = await this.api.getRun(question.workspaceId, before.botId, before.id);
      changed = run.status !== before.status;
      this.put(conversationId, question, run);
    } catch (error) {
      // No connection is not a failed question: the state is read again later. A question that is gone is not coming back.
      if ([403, 404].includes(statusOf(error) ?? 0)) {
        this.put(conversationId, question, { ...before, status: 'failed', error: botErrorCode(error) });
      }
    }

    const now = this.questions()[conversationId]?.run;
    if (now?.id === before.id && !isTerminalRun(now.status)) {
      // An approval can take hours: the longer nothing changes, the less often it is asked.
      this.schedule(conversationId, changed ? FIRST_READ_MS : Math.min(wait * 1.25, SLOWEST_READ_MS));
    }
  }

  /** An answer that arrives late, about a question that ended, was replaced or forgotten, changes nothing. */
  private put(conversationId: string, question: BotQuestion, run: BotRun): void {
    const now = this.questions()[conversationId]?.run;
    if (now?.id !== question.run.id || isTerminalRun(now.status)) return;
    // A state read before the cancel still says nobody asked for it, and nobody can take that back.
    const cancelRequested = run.cancelRequested || now.cancelRequested;
    this.questions.update((all) => ({ ...all, [conversationId]: { ...question, run: { ...run, cancelRequested } } }));
  }
}

function statusOf(error: unknown): number | undefined {
  return (error as { status?: number }).status;
}
