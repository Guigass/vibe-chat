import { Injectable } from '@angular/core';
import { HttpApiClient } from './http-api.client';

export interface BotAuditMetrics {
  runs: number;
  success: number;
  errors: number;
  p95LatencyMs: number;
  estimatedCostUsd: number;
  promptTokens: number;
  completionTokens: number;
  toolDenies: number;
  approvals: number;
  citations: number;
  retrievalDenied: number;
  indexLagSeconds: number;
  staleVectors: number;
  deletePropagations: number;
  policyDenies: number;
}

export interface BotAuditRunSummary {
  id: string;
  botId: string;
  botVersion: number;
  status: string;
  stopReason: string;
  correlationId: string;
  estimatedCostUsd: number;
  latencyMs: number;
  omitted: string[];
  createdAt: string;
}

export interface BotAuditRunPage {
  items: BotAuditRunSummary[];
  nextCursor: string | null;
}

export interface BotAuditTool {
  id: string;
  toolName: string;
  status: string;
  effect: string;
  correlationId: string;
  causationId: string;
}

export interface BotAuditApproval {
  id: string;
  decision: string;
  reasonCode: string;
  correlationId: string;
  causationId: string;
}

export interface BotAuditRunDetail extends BotAuditRunSummary {
  provider: string;
  modelId: string;
  promptSha256: string;
  transcriptStored: boolean;
  omitted: string[];
  tools: BotAuditTool[];
  approvals: BotAuditApproval[];
  policyDenyCount: number;
}

@Injectable({ providedIn: 'root' })
export class BotAuditApiService extends HttpApiClient {
  metrics(workspaceId: string): Promise<BotAuditMetrics> {
    return this.request(`/api/v1/admin/ai/audit/workspaces/${workspaceId}/metrics`);
  }

  list(workspaceId: string): Promise<BotAuditRunPage> {
    return this.request(`/api/v1/admin/ai/audit/workspaces/${workspaceId}/runs`);
  }

  get(workspaceId: string, runId: string): Promise<BotAuditRunDetail> {
    return this.request(`/api/v1/admin/ai/audit/workspaces/${workspaceId}/runs/${runId}`);
  }

  report(workspaceId: string, runId: string, reasonCode: string, key: string): Promise<{ id: string; reasonCode: string }> {
    return this.request(`/api/v1/workspaces/${workspaceId}/ai/audit/runs/${runId}/reports`, {
      method: 'POST',
      body: JSON.stringify({ reasonCode }),
      headers: { 'Idempotency-Key': key },
    });
  }
}
