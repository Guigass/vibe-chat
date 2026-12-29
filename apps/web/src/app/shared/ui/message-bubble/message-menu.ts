import type { ConnectedPosition } from '@angular/cdk/overlay';
import { ChannelStore } from '../../../core/services/channel.store';
import { fillTemplate, ui } from '../../../core/i18n/strings';
import { ChatMessage } from '../../models/chat.models';
import { menuActionsForMessage, type MessageMenuActionId } from '../../attachments/attachment-preview';
import { canMoveMessages, deleteLifecycle, editLifecycle, messagingPolicyOf } from '../../messaging/messaging-policy';
import { MOVED_BODY } from '../../messaging/message-history';

export const MINE_ACTION_MENU_POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetX: 0, offsetY: 4 },
  { originX: 'start', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetX: 0, offsetY: -4 },
  { originX: 'end', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetX: 0, offsetY: 4 },
  { originX: 'end', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetX: 0, offsetY: -4 },
];

/** Keep the open actions popover inside the viewport after extra items (B-114). */
export function clampOpenMessageMenu(): void {
  const menus = document.querySelectorAll<HTMLElement>('.cdk-overlay-container .vc-msg-menu');
  const menu = menus[menus.length - 1];
  const pane = menu?.closest('.cdk-overlay-pane');
  if (!menu || !(pane instanceof HTMLElement)) return;

  const margin = 8;
  const maxHeight = Math.max(96, window.innerHeight - margin * 2);
  if (menu.getBoundingClientRect().height > maxHeight) {
    menu.style.maxHeight = `${maxHeight}px`;
    menu.style.overflowY = 'auto';
  }

  const rect = menu.getBoundingClientRect();
  let shiftX = 0;
  let shiftY = 0;
  if (rect.bottom > window.innerHeight - margin) {
    shiftY -= rect.bottom - (window.innerHeight - margin);
  }
  if (rect.top + shiftY < margin) {
    shiftY += margin - (rect.top + shiftY);
  }
  const fittedHeight = window.innerHeight - margin - (rect.top + shiftY);
  if (rect.height > fittedHeight) {
    menu.style.maxHeight = `${Math.max(96, fittedHeight)}px`;
    menu.style.overflowY = 'auto';
  }
  if (rect.right > window.innerWidth - margin) {
    shiftX -= rect.right - (window.innerWidth - margin);
  }
  if (rect.left + shiftX < margin) {
    shiftX += margin - (rect.left + shiftX);
  }
  if (shiftX !== 0 || shiftY !== 0) {
    const current = pane.style.transform.trim();
    pane.style.transform = `${current} translate(${shiftX}px, ${shiftY}px)`.trim();
  }
}

export const THEIRS_ACTION_MENU_POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetX: 0, offsetY: 4 },
  { originX: 'end', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetX: 0, offsetY: -4 },
  { originX: 'start', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetX: 0, offsetY: 4 },
  { originX: 'start', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetX: 0, offsetY: -4 },
];

export interface MessageMenuFlags {
  showForward: boolean;
  showShareToChannel: boolean;
  showThread: boolean;
  showPin: boolean;
  showSave: boolean;
  showCommit?: boolean;
  showRemind: boolean;
  showMarkUnread: boolean;
  hasLinkPreview: boolean;
}

export function buildMessageMenuItems(
  channels: ChannelStore,
  message: ChatMessage,
  own: boolean,
  flags: MessageMenuFlags,
) {
  const policy = messagingPolicyOf(channels);
  const role = channels.activeWorkspace?.()?.role;
  const createdAt = message.createdAt;
  const nowMs = Date.now();
  const edit = editLifecycle({ policy, role, mine: own, createdAt, nowMs });
  const remove = deleteLifecycle({ policy, role, mine: own, createdAt, nowMs });
  const moved = message.body === MOVED_BODY;
  return menuActionsForMessage({
    mine: own,
    showForward: flags.showForward && !moved,
    showShareToChannel: flags.showShareToChannel && !moved,
    showThread: flags.showThread,
    showPin: flags.showPin && !moved,
    isPinned: !!message.isPinned,
    showSave: flags.showSave,
    showCommit: flags.showCommit,
    isSaved: !!message.isSaved,
    showRemind: flags.showRemind,
    showMarkUnread: flags.showMarkUnread,
    replyCount: message.replyCount,
    hasLinkPreview: flags.hasLinkPreview,
    allowEdit: edit === 'allow' && !moved,
    allowDelete: remove === 'allow',
    editExpiredTitle:
      edit === 'expired' && !moved && policy.editWindowMinutes != null
        ? fillTemplate(ui.menuEditExpired, { n: policy.editWindowMinutes })
        : undefined,
    deleteExpiredTitle:
      remove === 'expired' && policy.deleteWindowMinutes != null
        ? fillTemplate(ui.menuDeleteExpired, { n: policy.deleteWindowMinutes })
        : undefined,
    showHistory:
      policy.historyEnabled && !message.deletedAt && (moved ? !!message.movedToAccessible : !!message.editedAt),
    showMove:
      canMoveMessages(role) &&
      !message.deletedAt &&
      !moved &&
      !message.body.startsWith('<system:'),
  });
}

export interface MessageMenuTarget {
  forward: { emit(): void };
  shareToChannel: { emit(): void };
  openThread: { emit(): void };
  startEdit: { emit(): void };
  removeLinkPreview: { emit(): void };
  delete: { emit(): void };
  pin: { emit(): void };
  unpin: { emit(): void };
  save: { emit(): void };
  unsave: { emit(): void };
  remind: { emit(): void };
  markUnread: { emit(): void };
  openHistory: { emit(): void };
  openMove: { emit(): void };
}

export function emitMessageMenuAction(id: MessageMenuActionId, target: MessageMenuTarget): void {
  switch (id) {
    case 'forward':
      target.forward.emit();
      break;
    case 'share-to-channel':
      target.shareToChannel.emit();
      break;
    case 'thread':
      target.openThread.emit();
      break;
    case 'edit':
      target.startEdit.emit();
      break;
    case 'remove-link-preview':
      target.removeLinkPreview.emit();
      break;
    case 'delete':
      target.delete.emit();
      break;
    case 'pin':
      target.pin.emit();
      break;
    case 'unpin':
      target.unpin.emit();
      break;
    case 'save':
      target.save.emit();
      break;
    case 'unsave':
      target.unsave.emit();
      break;
    case 'remind':
      target.remind.emit();
      break;
    case 'mark-unread':
      target.markUnread.emit();
      break;
    case 'history':
      target.openHistory.emit();
      break;
    case 'move':
      target.openMove.emit();
      break;
  }
}
