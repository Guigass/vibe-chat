import { Injector } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../auth/auth.service';
import { AdminApiService } from './admin-api.service';
import { AiApiService } from './ai-api.service';
import { AutomationApiService } from './automation-api.service';
import { ConnectorApiService } from './connector-api.service';
import { ComplianceApiService } from './compliance-api.service';
import { DlpApiService } from './dlp-api.service';
import { SiemApiService } from './siem-api.service';
import { PolicyPackApiService } from './policy-pack-api.service';
import { DelegatedAdminApiService } from './delegated-admin-api.service';
import { CapacityApiService } from './capacity-api.service';
import { DeveloperApiService } from './developer-api.service';
import { PluginApiService } from './plugin-api.service';
import { SdkApiService } from './sdk-api.service';
import { BridgeApiService } from './bridge-api.service';
import { FederationApiService } from './federation-api.service';
import { E2eeApiService } from './e2ee-api.service';
import { LiveApiService } from './live-api.service';
import { BrandingApiService } from './branding-api.service';
import { DesktopApiService } from './desktop-api.service';
import { MobileApiService } from './mobile-api.service';
import { OfflineApiService } from './offline-api.service';
import { StorageApiService } from './storage-api.service';
import { ChatBackupApiService } from './chat-backup-api.service';
import { CanvasApiService } from './canvas-api.service';
import { AiBotApiService } from './ai-bot-api.service';
import { AiSkillApiService } from './ai-skill-api.service';
import { BotKnowledgeApiService } from './bot-knowledge-api.service';
import { DiagnosticsApiService } from './diagnostics-api.service';
import { ImportApiService } from './import-api.service';
import { ApiService } from './api.service';
import { DirectoryApiService } from './directory-api.service';
import { FilesApiService } from './files-api.service';
import { MessagingApiService } from './messaging-api.service';
import { NotificationsApiService } from './notifications-api.service';
import { ProfileApiService } from './profile-api.service';
import { SearchApiService } from './search-api.service';

interface AuthStub {
  devUser: () => string | null;
  getAccessToken: () => Promise<string | null>;
  profile: () => { id: string };
}

function createApi(auth: AuthStub): ApiService {
  const injector = Injector.create({
    providers: [
      ApiService,
      ProfileApiService,
      DirectoryApiService,
      MessagingApiService,
      FilesApiService,
      AdminApiService,
      NotificationsApiService,
      SearchApiService,
      AiApiService,
      ImportApiService,
      DiagnosticsApiService,
      AutomationApiService,
      ConnectorApiService,
      ComplianceApiService,
      DlpApiService,
      SiemApiService,
      PolicyPackApiService,
      DelegatedAdminApiService,
      CapacityApiService,
      DeveloperApiService,
      PluginApiService,
      SdkApiService,
      BridgeApiService,
      FederationApiService,
      E2eeApiService,
      LiveApiService,
      BrandingApiService,
      DesktopApiService,
      MobileApiService,
      OfflineApiService,
      StorageApiService,
      ChatBackupApiService,
      CanvasApiService,
      AiBotApiService,
      AiSkillApiService,
      BotKnowledgeApiService,
      { provide: AuthService, useValue: auth },
    ],
  });
  return injector.get(ApiService);
}

function publicMethods(ctor: abstract new (...args: never[]) => object): string[] {
  return Object.getOwnPropertyNames(ctor.prototype).filter((name) => {
    if (name === 'constructor' || name.startsWith('map')) {
      return false;
    }
    return typeof (ctor.prototype as Record<string, unknown>)[name] === 'function';
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('ApiService facade', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('delegates every domain call', () => {
    const api = createApi({
      devUser: () => null,
      getAccessToken: async () => null,
      profile: () => ({ id: 'user-1' }),
    });
    const domains = [
      ProfileApiService,
      DirectoryApiService,
      MessagingApiService,
      FilesApiService,
      AdminApiService,
      NotificationsApiService,
      SearchApiService,
      AiApiService,
      ImportApiService,
      DiagnosticsApiService,
      DesktopApiService,
      MobileApiService,
      OfflineApiService,
    ];
    const names = domains.flatMap((domain) => publicMethods(domain));
    expect(names.length).toBeGreaterThan(100);
    for (const name of names) {
      expect(typeof (api as unknown as Record<string, unknown>)[name], name).toBe('function');
    }
    expect(typeof api.openCanvas).toBe('function');
    expect(typeof api.canvasUpdates).toBe('function');
    expect(typeof api.publishCanvas).toBe('function');
    expect(typeof api.canvasPresence).toBe('function');
    expect(typeof api.snapshotCanvas).toBe('function');
    expect(typeof api.restoreCanvas).toBe('function');
    expect(typeof api.listAiBots).toBe('function');
    expect(typeof api.createAiBot).toBe('function');
    expect(typeof api.publishAiBot).toBe('function');
    expect(typeof api.diffAiBot).toBe('function');
    expect(typeof api.rollbackAiBot).toBe('function');
    expect(typeof api.listAiSkills).toBe('function');
    expect(typeof api.createAiSkill).toBe('function');
    expect(typeof api.publishAiSkill).toBe('function');
    expect(typeof api.importAiSkill).toBe('function');
    expect(typeof api.composeAiSkills).toBe('function');
    expect(typeof api.listBotKnowledge).toBe('function');
    expect(typeof api.createBotKnowledge).toBe('function');
    expect(typeof api.askBotKnowledge).toBe('function');
    expect(typeof api.listSiemDestinations).toBe('function');
    expect(typeof api.createSiemDestination).toBe('function');
    expect(typeof api.rotateSiemDestination).toBe('function');
    expect(typeof api.revokeSiemDestination).toBe('function');
    expect(typeof api.testSiemDestination).toBe('function');
    expect(typeof api.backfillSiemDestination).toBe('function');
    expect(typeof api.policyPackCatalog).toBe('function');
    expect(typeof api.previewPolicyPack).toBe('function');
    expect(typeof api.applyPolicyPack).toBe('function');
    expect(typeof api.rollbackPolicyPack).toBe('function');
    expect(typeof api.policyPackDrift).toBe('function');
    expect(typeof api.exportPolicyPack).toBe('function');
    expect(typeof api.delegatedAdminMe).toBe('function');
    expect(typeof api.grantDelegatedScope).toBe('function');
    expect(typeof api.delegatedAdminUsage).toBe('function');
    expect(typeof api.capacityDashboard).toBe('function');
    expect(typeof api.developerCatalog).toBe('function');
    expect(typeof api.createDeveloperCredential).toBe('function');
    expect(typeof api.exploreDeveloperCall).toBe('function');
    expect(typeof api.inspectDeveloperWebhook).toBe('function');
    expect(typeof api.developerUsage).toBe('function');
    expect(typeof api.pluginSdkCatalog).toBe('function');
    expect(typeof api.verifyPluginSdk).toBe('function');
    expect(typeof api.pluginSdkContractTests).toBe('function');
    expect(typeof api.sandboxPluginSdk).toBe('function');
    expect(typeof api.listPluginBuiltins).toBe('function');
    expect(typeof api.invokePluginCommand).toBe('function');
    expect(typeof api.grantPluginHistory).toBe('function');
    expect(typeof api.revokePluginHistory).toBe('function');
    expect(typeof api.invokePluginAction).toBe('function');
    expect(typeof api.listPluginRegistry).toBe('function');
    expect(typeof api.previewPluginRegistry).toBe('function');
    expect(typeof api.installPluginRegistry).toBe('function');
    expect(typeof api.updatePluginRegistry).toBe('function');
    expect(typeof api.rollbackPluginRegistry).toBe('function');
    expect(typeof api.revokePluginRegistry).toBe('function');
    expect(typeof api.channelBridge).toBe('function');
    expect(typeof api.consentBridge).toBe('function');
    expect(typeof api.pauseBridge).toBe('function');
    expect(typeof api.resumeBridge).toBe('function');
    expect(typeof api.disconnectBridge).toBe('function');
    expect(typeof api.channelFederation).toBe('function');
    expect(typeof api.e2eeCapabilities).toBe('function');
    expect(typeof api.liveHealth).toBe('function');
    expect(typeof api.liveStart).toBe('function');
    expect(typeof api.liveJoin).toBe('function');
    expect(typeof api.liveConnect).toBe('function');
    expect(typeof api.liveLeave).toBe('function');
    expect(typeof api.liveShare).toBe('function');
    expect(typeof api.liveRecord).toBe('function');
    expect(typeof api.liveConsent).toBe('function');
    expect(typeof api.liveStopRecording).toBe('function');
    expect(typeof api.liveTranscribe).toBe('function');
    expect(typeof api.liveTranscriptConsent).toBe('function');
    expect(typeof api.liveTranscript).toBe('function');
    expect(typeof api.liveSuggestionReview).toBe('function');
    expect(typeof api.registerE2eeDevice).toBe('function');
    expect(typeof api.e2eeChannel).toBe('function');
    expect(typeof api.consentFederation).toBe('function');
    expect(typeof api.pauseFederation).toBe('function');
    expect(typeof api.resumeFederation).toBe('function');
    expect(typeof api.revokeFederation).toBe('function');
    expect(typeof api.publicBrand).toBe('function');
    expect(typeof api.tenantBrand).toBe('function');
    expect(typeof api.adminBrand).toBe('function');
    expect(typeof api.saveBrand).toBe('function');
    expect(typeof api.uploadBrandAsset).toBe('function');
    expect(typeof api.clearBrandAsset).toBe('function');
    expect(typeof api.rollbackBrand).toBe('function');
    expect(typeof api.desktopShell).toBe('function');
    expect(typeof api.registerDesktopDevice).toBe('function');
    expect(typeof api.logoutDesktopDevice).toBe('function');
    expect(typeof api.mobileShell).toBe('function');
    expect(typeof api.registerMobileDevice).toBe('function');
    expect(typeof api.logoutMobileDevice).toBe('function');
    expect(typeof api.sync).toBe('function');
    expect(typeof api.storageUsage).toBe('function');
    expect(typeof api.storageReconcile).toBe('function');
    expect(typeof api.storageCollect).toBe('function');
  });

  it('sends the dev user header and keeps idempotency on send', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        id: 'm1',
        channelId: 'c1',
        sequence: 1,
        authorId: 'user-1',
        body: 'oi',
        createdAt: '2026-10-02T00:00:00.000Z',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const api = createApi({
      devUser: () => 'alice',
      getAccessToken: async () => 'should-not-be-used',
      profile: () => ({ id: 'user-1' }),
    });

    const message = await api.sendMessage({
      channelId: 'c1',
      body: 'oi',
      clientMessageId: 'client-1',
      idempotencyKey: 'idem-1',
    });

    expect(message.mine).toBe(true);
    expect(message.seq).toBe(1);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:5080/api/v1/channels/c1/messages');
    const headers = new Headers(init.headers);
    expect(headers.get('X-Dev-User')).toBe('alice');
    expect(headers.get('Authorization')).toBeNull();
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init.body))).toMatchObject({
      messageId: 'client-1',
      idempotencyKey: 'idem-1',
      body: 'oi',
    });
  });

  it('keeps the idempotency header on template apply', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ steps: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const api = createApi({
      devUser: () => 'alice',
      getAccessToken: async () => null,
      profile: () => ({ id: 'user-1' }),
    });

    await api.applyWorkspaceTemplate('ws-1', { templateId: 't1' }, 'idem-header');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:5080/api/v1/admin/workspaces/ws-1/templates/apply');
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe('idem-header');
  });

  it('gives up a co-editing request with the signal of who asked', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);
    const api = createApi({
      devUser: () => 'bob',
      getAccessToken: async () => null,
      profile: () => ({ id: 'user-1' }),
    });
    const { signal } = new AbortController();

    await api.openCanvas('ws-1', 'page-1', signal);
    await api.publishCanvas(
      'ws-1',
      'page-1',
      { wireVersion: 1, idempotencyKey: 'idem-1', epoch: 1, updateBase64: '' },
      signal,
    );

    expect(fetchMock.mock.calls.map(([, init]) => init.signal)).toEqual([signal, signal]);
  });

  it('sends a bearer token when dev auth is absent', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        userId: 'user-1',
        subject: 'sub',
        email: 'alice@vibechat.local',
        displayName: 'Alice',
        roles: ['Member'],
        locale: 'pt-BR',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const api = createApi({
      devUser: () => null,
      getAccessToken: async () => 'token-1',
      profile: () => ({ id: 'user-1' }),
    });

    await api.getMe();

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer token-1');
    expect(headers.get('X-Dev-User')).toBeNull();
  });

  it('returns undefined on 204 and preserves the http status on failure', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(null, 204))
      .mockResolvedValueOnce(new Response('nope', { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    const api = createApi({
      devUser: () => 'bob',
      getAccessToken: async () => null,
      profile: () => ({ id: 'user-2' }),
    });

    await expect(api.deleteMessage('c1', 'm1')).resolves.toBeUndefined();
    await expect(api.deleteMessage('c1', 'm2')).rejects.toMatchObject({ status: 403 });
  });
});
