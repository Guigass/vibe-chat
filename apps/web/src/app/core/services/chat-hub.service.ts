import { Injectable, inject, signal } from '@angular/core';
import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { TenantContext } from '../tenant/tenant-context';
import { ChatMessage, TypingState } from '../../shared/models/chat.models';
import { HUB_KEEP_ALIVE_MS, HUB_SERVER_TIMEOUT_MS, nextHubRetryDelayMs } from './chat-hub-reconnect';
import { bindChatHubHandlers } from './chat-hub-handlers';
import { HubPresenceLoop } from './chat-hub-presence';
import { HubRetrySession } from './chat-hub-session';
import { HubChannelMembership } from './chat-hub-channels';
import { ui } from '../i18n/strings';
import {
  AnnouncementAcknowledgedEvent,
  AttachmentScanCompletedEvent,
  AttachmentThumbnailReadyEvent,
  ConnectionStatus,
  HubUserStatusEvent,
  LinkPreviewReadyEvent,
  MessageDeleteEvent,
  MessageEditEvent,
  PinChangedEvent,
  PollChangedEvent,
  PresenceChangedEvent,
  ReactionChangedEvent,
  ReadCursorChangedEvent,
  ScheduleNoticeEvent,
} from './chat-hub.types';

export {
  AWAY_GRACE_MS,
  type AnnouncementAcknowledgedEvent,
  type AttachmentThumbnailReadyEvent,
  type ConnectionStatus,
  type HubUserStatusEvent,
  type LinkPreviewReadyEvent,
  type MessageDeleteEvent,
  type MessageEditEvent,
  type PinChangedEvent,
  type PollChangedEvent,
  type PresenceChangedEvent,
  type ReactionChangedEvent,
  type ReadCursorChangedEvent,
  type ScheduleNoticeEvent,
} from './chat-hub.types';

@Injectable({ providedIn: 'root' })
export class ChatHubService {
  private readonly auth = inject(AuthService);
  private readonly tenant = inject(TenantContext);
  private readonly presenceLoop = new HubPresenceLoop();
  private readonly retry = new HubRetrySession();
  private connection: HubConnection | null = null;
  /**
   * Channels this client is subscribed to (SignalR groups). Unlike a single
   * "active channel" tracker, we keep every visited channel joined so unread
   * badges can bump live for channels the user isn't currently viewing (B-088).
   */
  private readonly channels = new HubChannelMembership({
    invoke: (channelId) => this.call('JoinChannel', channelId),
    canInvoke: () => this.canCall(),
    onRecovered: () => this.notifyReconnected(),
  });
  /** True while the shell wants a live hub (until explicit disconnect). */
  private wantConnected = false;
  /** There was a time without a connection: messages may have been missed until the next one opens. */
  private missedMessages = false;
  private connectInFlight: Promise<void> | null = null;
  private visibilityRetryHandler: (() => void) | null = null;

  private readonly statusSignal = signal<ConnectionStatus>('disconnected');
  private readonly maintenanceSignal = signal(false);
  private readonly typingSignal = signal<TypingState[]>([]);
  private readonly messageHandlers = new Set<(message: ChatMessage) => void>();
  private readonly editedHandlers = new Set<(event: MessageEditEvent) => void>();
  private readonly deletedHandlers = new Set<(event: MessageDeleteEvent) => void>();
  private readonly reactionHandlers = new Set<(event: ReactionChangedEvent) => void>();
  private readonly pinHandlers = new Set<(event: PinChangedEvent) => void>();
  private readonly pollHandlers = new Set<(event: PollChangedEvent) => void>();
  private readonly announcementHandlers = new Set<(event: AnnouncementAcknowledgedEvent) => void>();
  private readonly scheduleNoticeHandlers = new Set<(event: ScheduleNoticeEvent) => void>();
  private readonly presenceHandlers = new Set<(event: PresenceChangedEvent) => void>();
  private readonly userStatusHandlers = new Set<(event: HubUserStatusEvent) => void>();
  private readonly reconnectedHandlers = new Set<() => void | Promise<void>>();
  private readonly thumbnailReadyHandlers = new Set<(event: AttachmentThumbnailReadyEvent) => void>();
  private readonly scanCompletedHandlers = new Set<(event: AttachmentScanCompletedEvent) => void>();
  private readonly linkPreviewReadyHandlers = new Set<(event: LinkPreviewReadyEvent) => void>();
  private readonly readCursorHandlers = new Set<(event: ReadCursorChangedEvent) => void>();

  readonly status = this.statusSignal.asReadonly();
  readonly maintenance = this.maintenanceSignal.asReadonly();
  readonly typingUsers = this.typingSignal.asReadonly();

  async connect(): Promise<void> {
    if (this.auth.isOfflineDemo()) return;
    this.wantConnected = true;
    this.retry.ensureNetworkListeners(this.retryHooks());

    if (this.isOpen()) return;
    if (
      this.connection?.state === HubConnectionState.Connecting ||
      this.connection?.state === HubConnectionState.Reconnecting
    ) {
      return;
    }
    if (this.connectInFlight) {
      await this.connectInFlight;
      return;
    }

    this.connectInFlight = this.startConnection();
    try {
      await this.connectInFlight;
    } finally {
      this.connectInFlight = null;
    }
  }

  private async startConnection(): Promise<void> {
    this.retry.clear();
    this.statusSignal.set('connecting');

    if (!this.connection) {
      this.connection = this.buildConnection();
    }

    try {
      await this.connection.start();
    } catch {
      this.connectionLost('disconnected');
      this.retry.schedule(this.retryHooks());
      return;
    }
    this.startPresenceLoop();
    await this.connectionOpened();
  }

  /** A call the API refuses does not mean the connection dropped (BUG-042). */
  private async connectionOpened(): Promise<void> {
    const catchUp = this.missedMessages;
    this.missedMessages = false;
    await this.heartbeat();
    // A server that is draining or full accepts the connection and closes it right after.
    if (!this.isOpen()) return;
    this.retry.resetCount();
    this.maintenanceSignal.set(false);
    this.statusSignal.set('connected');
    await this.channels.joinPending();
    // `connect()` waits for this method, and a slow API must not hold the next attempt.
    if (catchUp) void this.notifyReconnected();
  }

  private connectionLost(status: ConnectionStatus): void {
    this.missedMessages = true;
    this.channels.reset();
    this.statusSignal.set(status);
  }

  private buildConnection(): HubConnection {
    const devUser = this.auth.devUser();
    const hubUrl = devUser
      ? `${environment.hubUrl}?devUser=${encodeURIComponent(devUser)}`
      : environment.hubUrl;

    const connection = new HubConnectionBuilder()
      .withUrl(hubUrl, {
        accessTokenFactory: async () => (await this.auth.getAccessToken()) ?? '',
      })
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: (ctx) => nextHubRetryDelayMs(ctx.previousRetryCount),
      })
      .configureLogging(environment.production ? LogLevel.Warning : LogLevel.Information)
      .build();

    connection.keepAliveIntervalInMilliseconds = HUB_KEEP_ALIVE_MS;
    connection.serverTimeoutInMilliseconds = HUB_SERVER_TIMEOUT_MS;

    connection.onreconnecting(() => this.connectionLost('reconnecting'));
    connection.onreconnected(() => this.connectionOpened());
    connection.on('NodeDraining', () => {
      this.maintenanceSignal.set(true);
      void connection.stop();
    });
    connection.on('ResyncRequired', () => {
      void this.notifyReconnected();
    });
    connection.onclose(() => {
      this.stopPresenceLoop();
      this.connectionLost('disconnected');
      // Automatic reconnect only arms after a successful start(); cover the rest.
      if (this.wantConnected) {
        this.retry.schedule(this.retryHooks());
      }
    });

    bindChatHubHandlers(connection, {
      profileId: () => this.auth.profile()?.id,
      typing: this.typingSignal,
      messageHandlers: this.messageHandlers,
      editedHandlers: this.editedHandlers,
      deletedHandlers: this.deletedHandlers,
      reactionHandlers: this.reactionHandlers,
      pinHandlers: this.pinHandlers,
      pollHandlers: this.pollHandlers,
      announcementHandlers: this.announcementHandlers,
      scheduleNoticeHandlers: this.scheduleNoticeHandlers,
      presenceHandlers: this.presenceHandlers,
      userStatusHandlers: this.userStatusHandlers,
      thumbnailReadyHandlers: this.thumbnailReadyHandlers,
      scanCompletedHandlers: this.scanCompletedHandlers,
      linkPreviewReadyHandlers: this.linkPreviewReadyHandlers,
      readCursorHandlers: this.readCursorHandlers,
    });
    return connection;
  }

  private retryHooks() {
    return {
      wantConnected: () => this.wantConnected,
      status: () => this.statusSignal(),
      setStatus: (status: ConnectionStatus) => this.statusSignal.set(status),
      connection: () => this.connection,
      dropConnection: () => {
        this.connection = null;
      },
      connect: () => this.connect(),
    };
  }

  async disconnect(): Promise<void> {
    this.wantConnected = false;
    this.retry.clear();
    this.retry.removeNetworkListeners();
    this.stopPresenceLoop();
    if (!this.connection) {
      this.statusSignal.set('disconnected');
      return;
    }
    await this.connection.stop();
    this.connection = null;
    this.statusSignal.set('disconnected');
  }

  private isOpen(): boolean {
    return this.connection?.state === HubConnectionState.Connected;
  }

  private canCall(): boolean {
    return this.isOpen() && !!this.tenant.snapshot().tenantId;
  }

  /** Every hub method takes the tenant first. Does nothing while there is no connection or tenant. */
  private async call(method: string, ...args: string[]): Promise<void> {
    if (!this.canCall()) return;
    await this.connection?.invoke(method, this.tenant.snapshot().tenantId, ...args);
  }

  /** Join (and stay joined to) a channel's SignalR group; safe to call repeatedly. */
  joinChannel(channelId: string): Promise<void> {
    return this.channels.join(channelId);
  }

  /** Join every given channel not already joined (e.g. all channels/DMs in the workspace). */
  joinChannels(channelIds: readonly string[]): Promise<void> {
    return this.channels.joinMany(channelIds);
  }

  async leaveChannel(channelId: string): Promise<void> {
    this.channels.forget(channelId);
    await this.call('LeaveChannel', channelId);
  }

  async sendTyping(channelId: string): Promise<void> {
    await this.call('SendTyping', channelId, this.auth.profile()?.name ?? ui.userFallback);
  }

  /** Presence is best effort: the loop sends it again. */
  async heartbeat(): Promise<void> {
    await this.call('Heartbeat').catch(() => undefined);
  }

  async setAway(): Promise<void> {
    await this.call('SetAway').catch(() => undefined);
  }

  onMessage(handler: (message: ChatMessage) => void): () => void {
    return this.listen(this.messageHandlers, handler);
  }

  onMessageEdited(handler: (event: MessageEditEvent) => void): () => void {
    return this.listen(this.editedHandlers, handler);
  }

  onMessageDeleted(handler: (event: MessageDeleteEvent) => void): () => void {
    return this.listen(this.deletedHandlers, handler);
  }

  onReactionChanged(handler: (event: ReactionChangedEvent) => void): () => void {
    return this.listen(this.reactionHandlers, handler);
  }

  onPinChanged(handler: (event: PinChangedEvent) => void): () => void {
    return this.listen(this.pinHandlers, handler);
  }

  onScheduleNotice(handler: (event: ScheduleNoticeEvent) => void): () => void {
    return this.listen(this.scheduleNoticeHandlers, handler);
  }

  onPollChanged(handler: (event: PollChangedEvent) => void): () => void {
    return this.listen(this.pollHandlers, handler);
  }

  onAnnouncementAcknowledged(handler: (event: AnnouncementAcknowledgedEvent) => void): () => void {
    return this.listen(this.announcementHandlers, handler);
  }

  onAttachmentThumbnailReady(handler: (event: AttachmentThumbnailReadyEvent) => void): () => void {
    return this.listen(this.thumbnailReadyHandlers, handler);
  }

  onAttachmentScanCompleted(handler: (event: AttachmentScanCompletedEvent) => void): () => void {
    return this.listen(this.scanCompletedHandlers, handler);
  }

  onLinkPreviewReady(handler: (event: LinkPreviewReadyEvent) => void): () => void {
    return this.listen(this.linkPreviewReadyHandlers, handler);
  }

  onReadCursorChanged(handler: (event: ReadCursorChangedEvent) => void): () => void {
    return this.listen(this.readCursorHandlers, handler);
  }

  onPresenceChanged(handler: (event: PresenceChangedEvent) => void): () => void {
    return this.listen(this.presenceHandlers, handler);
  }

  onUserStatusChanged(handler: (event: HubUserStatusEvent) => void): () => void {
    return this.listen(this.userStatusHandlers, handler);
  }

  /** Fired when messages may have been missed: the connection is back, or a channel that was left out. */
  onReconnected(handler: () => void | Promise<void>): () => void {
    return this.listen(this.reconnectedHandlers, handler);
  }

  private listen<T>(set: Set<(event: T) => void>, handler: (event: T) => void): () => void {
    set.add(handler);
    return () => {
      set.delete(handler);
    };
  }

  private async notifyReconnected(): Promise<void> {
    for (const handler of this.reconnectedHandlers) {
      try {
        await handler();
      } catch {
        // individual stores handle their own errors
      }
    }
  }

  private startPresenceLoop(): void {
    this.presenceLoop.start({
      heartbeat: () => this.heartbeat(),
      setAway: () => this.setAway(),
    });
  }

  private stopPresenceLoop(): void {
    this.presenceLoop.stop();
  }
}
