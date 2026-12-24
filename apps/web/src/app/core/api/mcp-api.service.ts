import { Injectable } from '@angular/core';
import { HttpApiClient } from './http-api.client';

export interface McpServerSummary {
  id: string;
  name: string;
  endpoint: string;
  status: string;
  protocolVersion: string;
  lastError: string | null;
}

export interface McpToolView {
  id: string;
  name: string;
  description: string;
  impactClass: string;
  status: string;
  schemaHash: string;
  approvedSchemaHash: string;
  previousSchemaHash: string | null;
  inputSchema: string | null;
  callCount: number;
  lastCallAt: string | null;
  approvalRequired: boolean;
}

export interface McpGrantView {
  id: string;
  botId: string;
  toolId: string;
  operation: string;
  classification: string;
  revokedAt: string | null;
}

export interface McpServerDetail extends McpServerSummary {
  transport: string;
  allowlist: string[];
  circuit: string;
  authKind: string | null;
  audience: string | null;
  resource: string | null;
  tokenMask: string | null;
  tokenConfigured: boolean;
  tools: McpToolView[];
  grants: McpGrantView[];
}

export interface McpDraft {
  name: string;
  endpoint: string;
  allowlist: string;
  token: string;
  audience: string;
  resource: string;
}

export interface McpCallRequest {
  botId: string;
  serverId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  channelId: string;
  classification: string;
  approvalId?: string;
}

export interface McpCallResult {
  status?: string;
  text?: string;
  approvalRequired?: boolean;
  outputWithheld?: string;
  error?: string;
}

/** O corpo de uma chamada recusada. O id vem com o pedido novo, o pendente ou o que ja foi aprovado. */
export interface McpCallRefusal {
  error?: string;
  approvalRequired?: boolean;
  approvalRequestId?: string;
  approvalStatus?: 'pending' | 'approved';
  expiresAt?: string;
}

@Injectable({ providedIn: 'root' })
export class McpApiService extends HttpApiClient {
  list(workspaceId: string): Promise<McpServerSummary[]> {
    return this.request(`/api/v1/admin/integrations/mcp/workspaces/${workspaceId}`);
  }

  get(workspaceId: string, serverId: string): Promise<McpServerDetail> {
    return this.request(`/api/v1/admin/integrations/mcp/workspaces/${workspaceId}/${serverId}`);
  }

  create(workspaceId: string, draft: McpDraft, key: string): Promise<McpServerDetail> {
    return this.request(`/api/v1/admin/integrations/mcp/workspaces/${workspaceId}`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(this.payload(draft)),
    });
  }

  discover(workspaceId: string, serverId: string, key: string): Promise<McpServerDetail> {
    return this.mutate(workspaceId, `${serverId}/discover`, {}, key);
  }

  setEnabled(workspaceId: string, serverId: string, enabled: boolean, key: string): Promise<McpServerDetail> {
    return this.mutate(workspaceId, `${serverId}/${enabled ? 'enable' : 'disable'}`, {}, key);
  }

  rotate(workspaceId: string, serverId: string, draft: McpDraft, key: string): Promise<McpServerDetail> {
    return this.mutate(workspaceId, `${serverId}/rotate`, this.payload(draft), key);
  }

  revoke(workspaceId: string, serverId: string, key: string): Promise<McpServerDetail> {
    return this.mutate(workspaceId, `${serverId}/revoke`, {}, key);
  }

  approve(workspaceId: string, serverId: string, toolId: string, impactClass: string, key: string): Promise<McpServerDetail> {
    return this.mutate(workspaceId, `${serverId}/tools/${toolId}/approve`, { impactClass }, key);
  }

  grant(workspaceId: string, serverId: string, body: { botId: string; toolId: string; classification: string; channelIds: string[] }, key: string): Promise<McpGrantView> {
    return this.mutate(workspaceId, `${serverId}/grants`, body, key);
  }

  call(workspaceId: string, body: McpCallRequest, key: string): Promise<McpCallResult> {
    return this.request(`/api/v1/admin/integrations/mcp/workspaces/${workspaceId}/call`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(body),
    });
  }

  private mutate<T>(workspaceId: string, path: string, body: unknown, key: string): Promise<T> {
    return this.request(`/api/v1/admin/integrations/mcp/workspaces/${workspaceId}/${path}`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(body),
    });
  }

  private payload(draft: McpDraft) {
    return {
      name: draft.name.trim(),
      endpoint: draft.endpoint.trim(),
      transport: 'streamable-http',
      authKind: 'secret-reference',
      token: draft.token,
      audience: draft.audience.trim(),
      resource: draft.resource.trim(),
      allowlist: draft.allowlist.split(',').map((item) => item.trim()).filter((item) => item.length > 0),
    };
  }
}
