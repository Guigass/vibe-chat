import type { SensitiveSettings } from '../../shared/models/chat.models';

/* Estas cento e tal linhas viviam dentro de onSettingsSubmit: ler cada campo
   do formulario e montar o pedido. Nao tocavam em nada do componente alem do
   que recebem aqui por parametro, e o limite de linhas do B-183 conta o .ts
   da pagina. Ca fora da-se para testar a leitura do formulario sem montar a
   tela do admin inteira. */
export function lerDefinicoesDoFormulario(
  form: HTMLFormElement,
  current: SensitiveSettings,
  workspaceId: string,
  messagingRoles: readonly { id: string; label: string }[],
) {
  // Include controls associated via form="admin-settings-form" (outside the anchor element).
  const data = new FormData(form);
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
    '[form="admin-settings-form"]',
  )) {
    if (!el.name || el.disabled) {
      continue;
    }
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      if (el.checked) {
        data.set(el.name, 'on');
      } else {
        data.delete(el.name);
      }
      continue;
    }
    data.set(el.name, el.value);
  }
  const workspaceEnabled = data.get('aiWorkspaceEnabled') === 'on';
  const provider = String(data.get('aiProvider') ?? current.ai.provider).trim();
  const aiProcessEnabled = data.get('aiProcessEnabled') === 'on';
  const openRouterBaseUrl = String(data.get('openRouterBaseUrl') ?? current.ai.openRouterBaseUrl ?? '').trim();
  const emailEnabled = data.get('emailEnabled') === 'on';
  const emailProcessEnabled = data.get('emailProcessEnabled') === 'on';
  const smtpHost = String(data.get('smtpHost') ?? '').trim();
  const smtpPort = Number(data.get('smtpPort') ?? current.email.smtpPort);
  const smtpUsername = String(data.get('smtpUsername') ?? '').trim();
  const smtpFrom = String(data.get('smtpFrom') ?? '').trim();
  const useStartTls = data.get('useStartTls') === 'on';
  const retentionEnabled = data.get('retentionEnabled') === 'on';
  const retentionProcessEnabled = data.get('retentionProcessEnabled') === 'on';
  const retentionDays = Number(data.get('retentionDays') ?? current.retention.retentionDays);
  const retentionDefaultDays = Number(
    data.get('retentionDefaultDays') ?? current.retention.defaultRetentionDays,
  );
  const retentionBatchSize = Number(data.get('retentionBatchSize') ?? current.retention.batchSize ?? 500);
  const retentionIntervalMinutes = Number(
    data.get('retentionIntervalMinutes') ?? current.retention.intervalMinutes ?? 60,
  );
  const linkPreviewEnabled = data.get('linkPreviewEnabled') === 'on';
  const linkPreviewProcessEnabled = data.get('linkPreviewProcessEnabled') === 'on';
  const linkPreviewTimeoutMs = Number(data.get('linkPreviewTimeoutMs') ?? current.linkPreview.timeoutMs);
  const pushProcessEnabled = data.get('pushProcessEnabled') === 'on';
  const maxSizeBytes = Number(data.get('maxSizeBytes') ?? current.files.maxSizeBytes);
  const maxAttachmentsPerMessage = Number(
    data.get('maxAttachmentsPerMessage') ?? current.files.maxAttachmentsPerMessage,
  );
  const sendPerMinute = Number(data.get('sendPerMinute') ?? current.rateLimit.sendPerMinute);
  const hubPerMinute = Number(data.get('hubPerMinute') ?? current.rateLimit.hubPerMinute);
  const editWindowRaw = String(data.get('editWindowMinutes') ?? '').trim();
  const deleteWindowRaw = String(data.get('deleteWindowMinutes') ?? '').trim();
  const editWindowMinutes = editWindowRaw === '' ? null : Number(editWindowRaw);
  const deleteWindowMinutes = deleteWindowRaw === '' ? null : Number(deleteWindowRaw);
  const editRoles = messagingRoles
    .filter((role) => data.get(`editRole${role.id}`) === 'on')
    .map((role) => role.id);
  const deleteRoles = messagingRoles
    .filter((role) => data.get(`deleteRole${role.id}`) === 'on')
    .map((role) => role.id);

  return {
          workspaceId,
          ai: { workspaceEnabled, provider, processEnabled: aiProcessEnabled, openRouterBaseUrl },
          email: {
            enabled: emailEnabled,
            processEnabled: emailProcessEnabled,
            smtpHost,
            smtpPort: Number.isFinite(smtpPort) ? smtpPort : current.email.smtpPort,
            smtpUsername,
            smtpFrom,
            useStartTls,
          },
          retention: {
            enabled: retentionEnabled,
            processEnabled: retentionProcessEnabled,
            retentionDays: Number.isFinite(retentionDays)
              ? retentionDays
              : current.retention.retentionDays,
            defaultRetentionDays: Number.isFinite(retentionDefaultDays)
              ? retentionDefaultDays
              : current.retention.defaultRetentionDays,
            batchSize: Number.isFinite(retentionBatchSize) ? retentionBatchSize : 500,
            intervalMinutes: Number.isFinite(retentionIntervalMinutes) ? retentionIntervalMinutes : 60,
          },
          linkPreview: {
            enabled: linkPreviewEnabled,
            processEnabled: linkPreviewProcessEnabled,
            timeoutMs: Number.isFinite(linkPreviewTimeoutMs)
              ? linkPreviewTimeoutMs
              : current.linkPreview.timeoutMs,
          },
          push: { processEnabled: pushProcessEnabled },
          files: {
            maxSizeBytes: Number.isFinite(maxSizeBytes) ? maxSizeBytes : current.files.maxSizeBytes,
            maxAttachmentsPerMessage: Number.isFinite(maxAttachmentsPerMessage)
              ? maxAttachmentsPerMessage
              : current.files.maxAttachmentsPerMessage,
          },
          rateLimit: {
            sendPerMinute: Number.isFinite(sendPerMinute)
              ? sendPerMinute
              : current.rateLimit.sendPerMinute,
            hubPerMinute: Number.isFinite(hubPerMinute)
              ? hubPerMinute
              : current.rateLimit.hubPerMinute,
          },
          messaging: {
            editEnabled: data.get('editEnabled') === 'on',
            editWindowMinutes:
              editWindowMinutes != null && Number.isFinite(editWindowMinutes) ? editWindowMinutes : null,
            clearEditWindow: editWindowMinutes == null || !Number.isFinite(editWindowMinutes),
            editRoles,
            editAllowModeratorOverride: data.get('editAllowModeratorOverride') === 'on',
            deleteEnabled: data.get('deleteEnabled') === 'on',
            deleteWindowMinutes:
              deleteWindowMinutes != null && Number.isFinite(deleteWindowMinutes)
                ? deleteWindowMinutes
                : null,
            clearDeleteWindow: deleteWindowMinutes == null || !Number.isFinite(deleteWindowMinutes),
            deleteRoles,
            deleteAllowModeratorOverride: data.get('deleteAllowModeratorOverride') === 'on',
          },
        };
}
