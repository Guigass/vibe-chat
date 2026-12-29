import { ApiService } from '../api/api.service';
import { Channel, PendingAnnouncement } from '../../shared/models/chat.models';
import { idsEqual } from './message-sync';

export interface ChannelUnreadDeps {
  api: ApiService;
  isDemo: () => boolean;
  workspaceId: () => string | null | undefined;
  channels: () => readonly Channel[];
  updateChannels: (fn: (list: Channel[]) => Channel[]) => void;
  patchChannel: (channelId: string, patch: Partial<Channel>) => void;
  activeChannelId: () => string | null;
  setOpenedUnreadCount: (count: number) => void;
  setPending: (rows: PendingAnnouncement[]) => void;
  refreshPending: () => Promise<void>;
}

/** `reading` gives the channel being read on screen: its messages are not unread, whatever the API says. */
export async function refreshChannelUnreads(
  deps: ChannelUnreadDeps,
  reading: () => string | null = () => null,
): Promise<void> {
  if (deps.isDemo()) return;
  const workspaceId = deps.workspaceId();
  if (!workspaceId) return;
  try {
    const rows = await deps.api.getWorkspaceChannelUnreads(workspaceId);
    const byId = new Map(rows.map((row) => [row.channelId.toLowerCase(), row]));
    // Only now: the person may have changed channel while the answer was on its way.
    const onScreen = reading();
    deps.updateChannels((list) =>
      list.map((channel) => {
        const row = byId.get(channel.id.toLowerCase());
        if (!row) return channel;
        // At least up to here: each unread message has its own `seq`, after the last one read.
        const counts = idsEqual(channel.id, onScreen)
          ? channel
          : { ...row, countedSeq: row.lastReadSeq + row.unreadCount };
        return {
          ...channel,
          unreadCount: counts.unreadCount,
          mentionCount: counts.mentionCount,
          countedSeq: counts.countedSeq,
          pendingAnnouncementCount: row.pendingAnnouncementCount,
        };
      }),
    );
    await deps.refreshPending();
  } catch {
    // keep current badges; next reconnect can retry
  }
}

export async function refreshPendingAnnouncementInbox(
  deps: Pick<ChannelUnreadDeps, 'api' | 'isDemo' | 'workspaceId' | 'setPending'>,
): Promise<void> {
  if (deps.isDemo()) return;
  const workspaceId = deps.workspaceId();
  if (!workspaceId) return;
  try {
    const rows = await deps.api.getPendingAnnouncements(workspaceId);
    deps.setPending(rows);
  } catch {
    // inbox degrades; the channel badge still comes from unread
  }
}

export function forgetPendingAnnouncement(
  list: readonly PendingAnnouncement[],
  messageId: string,
): PendingAnnouncement[] {
  return list.filter((item) => !idsEqual(item.messageId, messageId));
}

export async function syncOneChannelUnread(deps: ChannelUnreadDeps, channelId: string): Promise<void> {
  if (deps.isDemo()) return;
  try {
    const counts = await deps.api.getUnreadCount(channelId);
    deps.patchChannel(channelId, {
      unreadCount: counts.unreadCount,
      mentionCount: counts.mentionCount,
      pendingAnnouncementCount: counts.pendingAnnouncementCount,
    });
    if (idsEqual(channelId, deps.activeChannelId())) {
      deps.setOpenedUnreadCount(counts.unreadCount);
    }
  } catch {
    // best-effort
  }
}

/** A message can arrive right after the API has counted it: it must not count twice (BUG-042). */
function alreadyCounted(channel: Channel, seq?: number): boolean {
  return seq !== undefined && seq <= (channel.countedSeq ?? 0);
}

export function bumpChannelUnread(
  list: readonly Channel[],
  channelId: string,
  seq?: number,
): Channel[] {
  return list.map((c) =>
    idsEqual(c.id, channelId) && !alreadyCounted(c, seq)
      ? { ...c, unreadCount: c.unreadCount + 1 }
      : c,
  );
}

export function bumpChannelMention(
  list: readonly Channel[],
  channelId: string,
  seq?: number,
): Channel[] {
  return list.map((c) =>
    idsEqual(c.id, channelId) && !alreadyCounted(c, seq)
      ? { ...c, mentionCount: (c.mentionCount ?? 0) + 1, unreadCount: c.unreadCount + 1 }
      : c,
  );
}
