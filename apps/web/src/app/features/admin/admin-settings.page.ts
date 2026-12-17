import { Component, inject, OnInit, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { fillTemplate, ui } from '../../core/i18n/strings';
import { lerDefinicoesDoFormulario } from './admin-settings-form';
import { Channel, SensitiveSettings, WebhookEndpointSettings } from '../../shared/models/chat.models';
import { AdminContextService } from './admin-context.service';
import { AdminAreaId } from './admin-permissions';
import { ContentAuditPanel } from './content-audit-panel';
import { Checkbox, Select, Tabs, TabItem } from '../../shared/ui';
/* Caminho direto: o barril shared/ui fecha ciclo com o incident-banner. */
import { Input as VcInput } from '../../shared/ui/input/input';

type CredentialKind = 'openrouter' | 'smtp' | 'webhook' | 'vapid';
@Component({
  selector: 'vc-admin-settings',
  standalone: true,
  imports: [Checkbox, ContentAuditPanel, Select, Tabs, VcInput],
  templateUrl: './admin-settings.page.html',
  styleUrls: ['./admin-shared.scss', './admin-settings.page.scss'],
})
export class AdminSettingsPage implements OnInit {
  readonly areaId: AdminAreaId = 'settings';
  readonly ui = ui;
  readonly fillTemplate = fillTemplate;
  readonly webhookEventIds = ['MessageCreated', 'MessageEdited', 'MessageDeleted', 'ReactionChanged'] as const;
  readonly channels = signal<Channel[]>([]);
  readonly webhookBusy = signal<string | null>(null);
  readonly webhookFeedback = signal<string | null>(null);
  readonly webhookError = signal<string | null>(null);
  readonly messagingRoles = [
    { id: 'Member', label: ui.adminRoleMember },
    { id: 'Moderator', label: ui.adminRoleModerator },
    { id: 'Admin', label: ui.adminRoleAdmin },
    { id: 'Auditor', label: ui.adminRoleAuditor },
    { id: 'Guest', label: ui.adminRoleGuest },
  ] as const;

  private readonly api = inject(ApiService);
  readonly ctx = inject(AdminContextService);

  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly settings = signal<SensitiveSettings | null>(null);
  /* Eram cinco secoes e um painel empilhados numa rolagem de quase cinco mil
     pixels: 56 campos, e para chegar a criptografia o administrador passava por
     todos. Cada secao vira uma aba. O vc-tabs ja existia, com teclado e ARIA,
     usado so na vitrine.

     As secoes somem com [hidden], nao com @if: o <form> ancora e um so, e os
     campos se ligam a ele pelo atributo form. Tirados do DOM, sairiam
     silenciosamente do FormData, e salvar uma aba apagaria o que estivesse nas
     outras. Escondido continua enviando. */
  readonly aba = signal('integracoes');
  readonly abas: TabItem[] = [
    { id: 'integracoes', label: ui.adminTabIntegrations },
    { id: 'limites', label: ui.adminTabLimits },
    { id: 'mensageria', label: ui.adminTabMessaging },
    { id: 'retencao', label: ui.adminTabRetention },
    { id: 'seguranca', label: ui.adminTabEncryption },
    { id: 'conteudo', label: ui.adminTabContent },
  ];

  readonly settingsBusy = signal(false);
  readonly settingsFeedback = signal<string | null>(null);
  readonly settingsErrorMessage = signal<string | null>(null);
  readonly credentialBusy = signal<CredentialKind | null>(null);
  readonly credentialFeedback = signal<string | null>(null);
  readonly credentialError = signal<string | null>(null);
  readonly reencryptBusy = signal(false);
  readonly exportBusy = signal(false);
  readonly exportFeedback = signal<string | null>(null);
  readonly exportError = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    await this.ctx.ensureReady();
    await this.loadSettings();
    await this.loadChannels();
    this.loading.set(false);
  }

  async exportWorkspace(): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id ?? this.settings()?.workspaceId;
    if (!workspaceId || this.exportBusy()) {
      return;
    }

    this.exportBusy.set(true);
    this.exportFeedback.set(null);
    this.exportError.set(null);
    try {
      await this.api.downloadWorkspaceExport(workspaceId);
      this.exportFeedback.set(ui.adminExportDownloaded);
    } catch (error) {
      const status = (error as { status?: number }).status;
      this.exportError.set(status === 403 ? ui.adminExportForbidden : ui.adminExportFailed);
    } finally {
      this.exportBusy.set(false);
    }
  }

  async onSettingsSubmit(event: Event): Promise<void> {
    event.preventDefault();
    const current = this.settings();
    const workspaceId = this.ctx.workspace()?.id ?? current?.workspaceId;
    if (!workspaceId || !current) {
      return;
    }

    const payload = lerDefinicoesDoFormulario(
      event.target as HTMLFormElement,
      current,
      workspaceId,
      this.messagingRoles,
    );

    this.settingsBusy.set(true);
    this.settingsFeedback.set(null);
    this.settingsErrorMessage.set(null);
    try {
      const updated = await this.api.updateAdminSensitiveSettings(payload);
      this.settings.set(updated);
      this.settingsFeedback.set(ui.adminSettingsSaved);
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      this.settingsErrorMessage.set(
        status === 403
          ? ui.adminSettingsForbidden
          : status === 503
            ? ui.adminOverridesUnavailable
            : ui.adminSettingsSaveError,
      );
    } finally {
      this.settingsBusy.set(false);
    }
  }

  async rotateCredential(kind: CredentialKind, event: Event): Promise<void> {
    event.preventDefault();
    const current = this.settings();
    const workspaceId = this.ctx.workspace()?.id ?? current?.workspaceId;
    if (!workspaceId || this.credentialBusy()) {
      return;
    }

    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const value = String(data.get('secret') ?? '').trim();
    if (!value) {
      this.credentialError.set(ui.adminNeedCredential);
      return;
    }

    this.credentialBusy.set(kind);
    this.credentialFeedback.set(null);
    this.credentialError.set(null);
    try {
      const result =
        kind === 'openrouter'
          ? await this.api.rotateAdminOpenRouterCredential({ workspaceId, value })
          : kind === 'smtp'
            ? await this.api.rotateAdminSmtpCredential({ workspaceId, value })
            : await this.api.rotateAdminWebhookCredential({ workspaceId, value });

      const secretInput = form.elements.namedItem('secret') as HTMLInputElement | null;
      if (secretInput) {
        secretInput.value = '';
      }

      await this.loadSettings();
      const replaced = fillTemplate(ui.adminCredentialReplaced, { kind });
      this.credentialFeedback.set(
        result.mask ? `${replaced.replace(/\.$/, '')} (${result.mask}).` : replaced,
      );
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      this.credentialError.set(
        status === 403
          ? ui.adminRotateForbidden
          : status === 503
            ? ui.adminCryptoUnavailable
            : ui.adminReplaceCredentialError,
      );
    } finally {
      this.credentialBusy.set(null);
    }
  }

  async rotateVapid(event: Event): Promise<void> {
    event.preventDefault();
    const current = this.settings();
    const workspaceId = this.ctx.workspace()?.id ?? current?.workspaceId;
    if (!workspaceId || this.credentialBusy()) {
      return;
    }

    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const publicKey = String(data.get('publicKey') ?? '').trim();
    const privateKey = String(data.get('privateKey') ?? '').trim();
    const subject = String(data.get('subject') ?? '').trim();
    if (!publicKey || !privateKey) {
      this.credentialError.set(ui.adminNeedVapid);
      return;
    }

    this.credentialBusy.set('vapid');
    this.credentialFeedback.set(null);
    this.credentialError.set(null);
    try {
      const result = await this.api.rotateAdminVapidCredential({
        workspaceId,
        publicKey,
        privateKey,
        subject: subject || undefined,
      });
      const publicInput = form.elements.namedItem('publicKey') as HTMLInputElement | null;
      const privateInput = form.elements.namedItem('privateKey') as HTMLInputElement | null;
      if (publicInput) {
        publicInput.value = '';
      }
      if (privateInput) {
        privateInput.value = '';
      }
      await this.loadSettings();
      this.credentialFeedback.set(
        result.mask ? `${ui.adminVapidReplaced.replace(/\.$/, '')} (${result.mask}).` : ui.adminVapidReplaced,
      );
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      this.credentialError.set(
        status === 403
          ? ui.adminRotateForbidden
          : status === 503
            ? ui.adminCryptoUnavailable
            : ui.adminReplaceCredentialError,
      );
    } finally {
      this.credentialBusy.set(null);
    }
  }

  async reencryptCredentials(): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id ?? this.settings()?.workspaceId;
    if (!workspaceId || this.reencryptBusy()) {
      return;
    }

    this.reencryptBusy.set(true);
    this.credentialFeedback.set(null);
    this.credentialError.set(null);
    try {
      const result = await this.api.reencryptAdminSettings(workspaceId);
      this.settings.set(result.settings);
      this.credentialFeedback.set(
        result.reencrypted > 0
          ? fillTemplate(ui.adminReencrypted, { n: result.reencrypted })
          : ui.adminReencryptNone,
      );
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      this.credentialError.set(
        status === 403
          ? ui.adminReencryptForbidden
          : status === 503
            ? ui.adminCryptoUnavailable
            : ui.adminReencryptError,
      );
    } finally {
      this.reencryptBusy.set(false);
    }
  }

  async addWebhook(event: Event): Promise<void> {
    event.preventDefault();
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.webhookBusy()) {
      return;
    }

    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    this.webhookBusy.set('new');
    this.webhookFeedback.set(null);
    this.webhookError.set(null);
    try {
      await this.api.createAdminWebhook({
        workspaceId,
        name: String(data.get('name') ?? '').trim(),
        url: String(data.get('url') ?? '').trim(),
        enabled: data.get('enabled') === 'on',
        subscribedEvents: this.selectedEvents(data),
        secret: String(data.get('secret') ?? '').trim() || undefined,
      });
      form.reset();
      await this.loadSettings();
      this.webhookFeedback.set(ui.adminWebhookSaved);
    } catch (err) {
      this.webhookError.set(this.webhookErrorMessage(err));
    } finally {
      this.webhookBusy.set(null);
    }
  }

  async saveWebhook(endpoint: WebhookEndpointSettings, event: Event): Promise<void> {
    event.preventDefault();
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.webhookBusy()) {
      return;
    }

    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    this.webhookBusy.set(endpoint.id);
    this.webhookFeedback.set(null);
    this.webhookError.set(null);
    try {
      await this.api.updateAdminWebhook(endpoint.id, {
        workspaceId,
        name: String(data.get('name') ?? '').trim(),
        url: String(data.get('url') ?? '').trim(),
        enabled: data.get('enabled') === 'on',
        subscribedEvents: this.selectedEvents(data),
        channelFilter: this.selectedChannels(data),
      });
      await this.loadSettings();
      this.webhookFeedback.set(ui.adminWebhookSaved);
    } catch (err) {
      this.webhookError.set(this.webhookErrorMessage(err));
    } finally {
      this.webhookBusy.set(null);
    }
  }

  async rotateWebhook(endpointId: string, event: Event): Promise<void> {
    event.preventDefault();
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.webhookBusy()) {
      return;
    }

    const form = event.target as HTMLFormElement;
    const value = String(new FormData(form).get('secret') ?? '').trim();
    if (!value) {
      this.webhookError.set(ui.adminNeedCredential);
      return;
    }

    this.webhookBusy.set(endpointId);
    this.webhookFeedback.set(null);
    this.webhookError.set(null);
    try {
      await this.api.rotateAdminWebhookEndpoint(endpointId, { workspaceId, value });
      const secretInput = form.elements.namedItem('secret') as HTMLInputElement | null;
      if (secretInput) {
        secretInput.value = '';
      }
      await this.loadSettings();
      this.webhookFeedback.set(ui.adminWebhookSaved);
    } catch (err) {
      this.webhookError.set(this.webhookErrorMessage(err));
    } finally {
      this.webhookBusy.set(null);
    }
  }

  async testWebhook(endpointId: string): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.webhookBusy()) {
      return;
    }

    this.webhookBusy.set(endpointId);
    this.webhookFeedback.set(null);
    this.webhookError.set(null);
    try {
      const result = await this.api.testAdminWebhook(endpointId, workspaceId);
      await this.loadSettings();
      this.webhookFeedback.set(
        result.ok
          ? fillTemplate(ui.adminWebhookTestSent, { status: result.statusCode ?? 0 })
          : ui.adminWebhookTestFailed,
      );
    } catch {
      this.webhookError.set(ui.adminWebhookTestFailed);
    } finally {
      this.webhookBusy.set(null);
    }
  }

  async deleteWebhook(endpointId: string): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.webhookBusy()) {
      return;
    }

    this.webhookBusy.set(endpointId);
    this.webhookFeedback.set(null);
    this.webhookError.set(null);
    try {
      await this.api.deleteAdminWebhook(endpointId, workspaceId);
      await this.loadSettings();
      this.webhookFeedback.set(ui.adminWebhookSaved);
    } catch (err) {
      this.webhookError.set(this.webhookErrorMessage(err));
    } finally {
      this.webhookBusy.set(null);
    }
  }

  private workspaceId(): string | undefined {
    return this.ctx.workspace()?.id ?? this.settings()?.workspaceId;
  }

  private selectedEvents(data: FormData): string[] {
    return this.webhookEventIds.filter((id) => data.get(`event${id}`) === 'on');
  }

  private selectedChannels(data: FormData): string[] {
    return this.channels()
      .filter((channel) => data.get(`channel${channel.id}`) === 'on')
      .map((channel) => channel.id);
  }

  private webhookErrorMessage(err: unknown): string {
    const status = (err as { status?: number } | null)?.status;
    return status === 403 ? ui.adminSettingsForbidden : ui.adminSettingsSaveError;
  }

  private async loadChannels(): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    if (!workspaceId) {
      return;
    }

    try {
      this.channels.set(await this.api.getChannels(workspaceId));
    } catch {
      this.channels.set([]);
    }
  }
  private async loadSettings(): Promise<void> {
    const workspaceId = this.ctx.workspace()?.id;
    try {
      const settings = await this.api.getAdminSensitiveSettings(workspaceId);
      this.settings.set(settings);
      this.loadError.set(false);
    } catch {
      this.loadError.set(true);
      this.settings.set(null);
    }
  }
}
