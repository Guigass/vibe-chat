import { Injectable } from '@angular/core';
import { HttpApiClient } from './http-api.client';

export type BotRunStatus =
  | 'queued'
  | 'running'
  | 'waiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export interface InvocableBot {
  id: string;
  name: string;
  description: string;
}

export interface BotRun {
  id: string;
  botId: string;
  status: BotRunStatus;
  error: string | null;
  /** The bot already did something that asking again would do a second time. */
  acted: boolean;
  /** The bot was told to stop and has not stopped yet: only the final status says how it ended. */
  cancelRequested: boolean;
  tools: string[];
}

export interface BotRunRequest {
  channelId: string;
  /** Required in a channel of topics, refused anywhere else. */
  topicId?: string;
  question: string;
  contextMessages: number;
}

const terminal: BotRunStatus[] = ['completed', 'failed', 'cancelled', 'expired'];

export function isTerminalRun(status: BotRunStatus): boolean {
  return terminal.includes(status);
}

/** The API code of a refusal. Null when there was no answer from the API at all. */
export function botErrorCode(error: unknown): string | null {
  try {
    return (JSON.parse((error as Error).message) as { error?: string }).error ?? null;
  } catch {
    return null;
  }
}

/** B-161: asks a bot a question. The answer arrives as an ordinary message; here only the run state is read. */
@Injectable({ providedIn: 'root' })
export class BotRuntimeApiService extends HttpApiClient {
  /** The bots that can answer in this channel. 404 while bots are off on the server. */
  listBots(workspaceId: string, channelId: string): Promise<InvocableBot[]> {
    return this.request<InvocableBot[]>(`/api/v1/workspaces/${workspaceId}/ai/bots?channelId=${channelId}`);
  }

  createRun(workspaceId: string, botId: string, body: BotRunRequest, key: string): Promise<BotRun> {
    return this.request<BotRun>(`/api/v1/bots/${botId}/runs`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify({ ...body, workspaceId, trigger: 'ask' }),
    });
  }

  getRun(workspaceId: string, botId: string, runId: string): Promise<BotRun> {
    return this.request<BotRun>(`/api/v1/bots/${botId}/runs/${runId}?workspaceId=${workspaceId}`);
  }

  cancelRun(workspaceId: string, botId: string, runId: string): Promise<BotRun> {
    return this.request<BotRun>(`/api/v1/bots/${botId}/runs/${runId}/cancel?workspaceId=${workspaceId}`, {
      method: 'POST',
    });
  }
}
