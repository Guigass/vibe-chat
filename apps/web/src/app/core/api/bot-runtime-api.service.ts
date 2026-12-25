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
  retryable: boolean;
  tools: string[];
  waitingApprovalId: string | null;
  messageId: string | null;
}

const terminal: BotRunStatus[] = ['completed', 'failed', 'cancelled', 'expired'];

export function isTerminalRun(status: BotRunStatus): boolean {
  return terminal.includes(status);
}

/** B-161: asks a bot a question. The answer arrives as an ordinary message; here only the run state is read. */
@Injectable({ providedIn: 'root' })
export class BotRuntimeApiService extends HttpApiClient {
  listBots(workspaceId: string): Promise<InvocableBot[]> {
    return this.request<InvocableBot[]>(`/api/v1/workspaces/${workspaceId}/ai/bots`);
  }

  createRun(
    workspaceId: string,
    botId: string,
    body: { channelId: string; question: string; contextMessages: number },
    key: string,
  ): Promise<BotRun> {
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
