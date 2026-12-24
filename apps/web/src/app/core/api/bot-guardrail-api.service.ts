import { Injectable } from '@angular/core';
import { HttpApiClient } from './http-api.client';

export interface BotRuleSet {
  allow: string[];
  deny: string[];
}

export interface BotPolicyDocument {
  providers: BotRuleSet;
  models: BotRuleSet;
  sources: BotRuleSet;
  tools: BotRuleSet;
  destinations: BotRuleSet;
  dataClasses: BotRuleSet;
  limits: {
    maxPromptTokens: number;
    maxContextTokens: number;
    maxTurns: number;
    maxToolCalls: number;
    maxDepth: number;
    maxDurationMs: number;
    maxConcurrentRuns: number;
    dailyBudgetUsd: number;
  };
  requireCitations: boolean;
  approvalTtlSeconds: number;
}

export interface BotPolicyView {
  botId: string;
  currentVersion: number;
  document: BotPolicyDocument | null;
  /** A politica padrao do workspace, quando e ela que vale para este bot. */
  inherited: { version: number; document: BotPolicyDocument } | null;
  /** Interrupcao da instancia ou do tenant: nao se liga nem desliga por aqui. */
  operatorStopped: boolean;
  versions: { version: number; publishedAt: string }[];
  kills: string[];
}

export interface BotGateDecisionView {
  outcome: string;
  reasonCode: string;
}

export interface BotSimulation {
  current: BotGateDecisionView;
  draft: BotGateDecisionView | null;
  changed: string[];
}

export interface BotApprovalView {
  id: string;
  botId: string;
  toolName: string;
  impact: string;
  channelId: string | null;
  arguments: unknown;
  status: string;
  expiresAt: string;
  serverName?: string | null;
  requesterName?: string | null;
  channelName?: string | null;
}

export interface BotFinding {
  occurredAt: string;
  detail: { reasonCode: string; gate: string; botId: string; toolName?: string | null };
}

@Injectable({ providedIn: 'root' })
export class BotGuardrailApiService extends HttpApiClient {
  policy(workspaceId: string, botId: string): Promise<BotPolicyView> {
    return this.request(`${this.root(workspaceId)}/policy${botId ? `?botId=${botId}` : ''}`);
  }

  publish(workspaceId: string, botId: string, document: BotPolicyDocument, expectedVersion: number, key: string): Promise<BotPolicyView> {
    return this.post(workspaceId, 'policy', { botId: botId || undefined, document, expectedVersion }, key);
  }

  rollback(workspaceId: string, botId: string, version: number, key: string): Promise<BotPolicyView> {
    return this.post(workspaceId, 'policy/rollback', { botId: botId || undefined, version }, key);
  }

  simulate(workspaceId: string, botId: string, document: BotPolicyDocument, request: Record<string, unknown>): Promise<BotSimulation> {
    return this.request(`${this.root(workspaceId)}/policy/simulate`, {
      method: 'POST',
      body: JSON.stringify({ botId: botId || undefined, document, request }),
    });
  }

  kill(workspaceId: string, body: { kind: string; botId?: string; active: boolean }, key: string): Promise<{ kills: string[] }> {
    return this.post(workspaceId, 'kill-switches', body, key);
  }

  approvals(workspaceId: string): Promise<{ items: BotApprovalView[] }> {
    return this.request(`${this.root(workspaceId)}/approvals`);
  }

  decide(workspaceId: string, approvalId: string, approve: boolean, key: string): Promise<BotApprovalView> {
    return this.post(workspaceId, `approvals/${approvalId}/decision`, { approve }, key);
  }

  findings(workspaceId: string): Promise<{ items: BotFinding[] }> {
    return this.request(`${this.root(workspaceId)}/findings`);
  }

  private root(workspaceId: string): string {
    return `/api/v1/admin/ai/guardrails/workspaces/${workspaceId}`;
  }

  private post<T>(workspaceId: string, path: string, body: unknown, key: string): Promise<T> {
    return this.request(`${this.root(workspaceId)}/${path}`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(body),
    });
  }
}
