/** @vitest-environment jsdom */
import { TestBed } from '@angular/core/testing';
import { HubConnection, HubConnectionBuilder, HubConnectionState } from '@microsoft/signalr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../auth/auth.service';
import { TenantContext } from '../tenant/tenant-context';
import { ChatHubService } from './chat-hub.service';

const RETRY_MS = 1_200;
const PRESENCE_MS = 20_000;
const QUOTA_SPENT = ' HubException: Rate limit exceeded.';
const SERVER_CLOSES = 'closes';

/** Stands in for the socket: the test says what the hub refuses and when the connection drops. */
class FakeConnection {
  state = HubConnectionState.Disconnected;
  readonly calls: string[] = [];
  private readonly listeners = new Map<string, () => unknown>();

  constructor(private readonly refusals: ReadonlyMap<string, string>) {}

  on(event: string, listener: () => unknown): void {
    this.listeners.set(event, listener);
  }

  onreconnecting(listener: () => unknown): void {
    this.on('reconnecting', listener);
  }

  onreconnected(listener: () => unknown): void {
    this.on('reconnected', listener);
  }

  onclose(listener: () => unknown): void {
    this.on('close', listener);
  }

  emit(event: string): unknown {
    return this.listeners.get(event)?.();
  }

  async start(): Promise<void> {
    this.state = HubConnectionState.Connected;
  }

  async stop(): Promise<void> {
    this.state = HubConnectionState.Disconnected;
    this.emit('close');
  }

  async invoke(method: string, _tenantId: string, ...args: string[]): Promise<void> {
    this.calls.push([method, ...args].join(' '));
    const refusal = this.refusals.get(method);
    if (refusal === SERVER_CLOSES) {
      await this.stop();
      throw new Error('Invocation canceled due to the underlying connection being closed.');
    }
    if (refusal !== undefined) {
      throw new Error(`An unexpected error occurred invoking '${method}' on the server.${refusal}`);
    }
  }

  async dropAndReturn(): Promise<void> {
    this.state = HubConnectionState.Reconnecting;
    this.emit('reconnecting');
    this.state = HubConnectionState.Connected;
    await this.emit('reconnected');
  }

  /** The calls made since the last time. */
  takeCalls(): string[] {
    return this.calls.splice(0);
  }
}

describe('ChatHubService connection (BUG-042)', () => {
  let connections: FakeConnection[];
  let refusals: Map<string, string>;
  let hub: ChatHubService;
  let onReconnected: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    connections = [];
    refusals = new Map();
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockImplementation(() => {
      const connection = new FakeConnection(refusals);
      connections.push(connection);
      return connection as unknown as HubConnection;
    });
    TestBed.configureTestingModule({
      providers: [
        ChatHubService,
        {
          provide: AuthService,
          useValue: { isOfflineDemo: () => false, devUser: () => null, profile: () => null },
        },
        { provide: TenantContext, useValue: { snapshot: () => ({ tenantId: 'tenant-1' }) } },
      ],
    });
    hub = TestBed.inject(ChatHubService);
    onReconnected = vi.fn<() => void>();
    hub.onReconnected(onReconnected);
  });

  afterEach(async () => {
    await hub.disconnect();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe.each([
    { reason: 'the quota is spent', refusal: QUOTA_SPENT },
    { reason: 'the server fails', refusal: '' },
  ])('when $reason', ({ refusal }) => {
    it('stays connected and keeps sending presence', async () => {
      refusals.set('Heartbeat', refusal);
      await hub.joinChannel('a');
      await hub.connect();
      expect(hub.status()).toBe('connected');
      expect(connections[0].takeCalls()).toEqual(['Heartbeat', 'JoinChannel a']);
      expect(onReconnected).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(PRESENCE_MS);
      expect(connections[0].takeCalls()).toEqual(['Heartbeat']);
    });

    it('joins and catches up after a drop', async () => {
      await hub.joinChannel('a');
      await hub.connect();
      connections[0].takeCalls();
      refusals.set('Heartbeat', refusal);
      await connections[0].dropAndReturn();
      expect(hub.status()).toBe('connected');
      expect(connections[0].takeCalls()).toEqual(['Heartbeat', 'JoinChannel a']);
      expect(onReconnected).toHaveBeenCalledTimes(1);
    });
  });

  it('joins and catches up on the new connection after the server goes down', async () => {
    await hub.joinChannel('a');
    await hub.connect();
    connections[0].emit('NodeDraining');
    expect(hub.maintenance()).toBe(true);

    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(hub.status()).toBe('connected');
    expect(hub.maintenance()).toBe(false);
    expect(connections[1].takeCalls()).toEqual(['Heartbeat', 'JoinChannel a']);
    expect(onReconnected).toHaveBeenCalledTimes(1);
  });

  it('keeps trying when it drops while the catch-up still waits for the API', async () => {
    hub.onReconnected(() => new Promise(() => undefined));
    await hub.connect();
    await connections[0].stop();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(hub.status()).toBe('connected');

    await connections[1].stop();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(connections).toHaveLength(3);
    expect(hub.status()).toBe('connected');
  });

  describe('when a draining server accepts the connection and closes it', () => {
    beforeEach(async () => {
      await hub.connect();
      refusals.set('Heartbeat', SERVER_CLOSES);
      connections[0].emit('NodeDraining');
      await vi.advanceTimersByTimeAsync(RETRY_MS);
      expect(connections).toHaveLength(2);
    });

    it('keeps the notice, reads nothing and waits longer each time', async () => {
      expect(hub.maintenance()).toBe(true);
      expect(hub.status()).toBe('reconnecting');

      await vi.advanceTimersByTimeAsync(RETRY_MS);
      expect(connections).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(RETRY_MS);
      expect(connections).toHaveLength(3);
      expect(onReconnected).not.toHaveBeenCalled();
    });

    it('catches up when a server keeps the connection', async () => {
      refusals.clear();
      await vi.advanceTimersByTimeAsync(2 * RETRY_MS);
      expect(hub.status()).toBe('connected');
      expect(hub.maintenance()).toBe(false);
      expect(onReconnected).toHaveBeenCalledTimes(1);
    });
  });

  it('is only connected when the server answers', async () => {
    const seen: string[] = [];
    vi.spyOn(FakeConnection.prototype, 'invoke').mockImplementation(async () => {
      seen.push(hub.status());
    });
    await hub.connect();
    expect(seen).toEqual(['connecting']);
    expect(hub.status()).toBe('connected');
  });

  it('catches up when a channel that was refused gets in', async () => {
    refusals.set('JoinChannel', QUOTA_SPENT);
    await hub.joinChannel('a');
    await hub.connect();
    expect(onReconnected).not.toHaveBeenCalled();

    refusals.clear();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(onReconnected).toHaveBeenCalledTimes(1);
  });

  it('does not turn a refused presence call into an error', async () => {
    await hub.connect();
    refusals.set('Heartbeat', QUOTA_SPENT).set('SetAway', QUOTA_SPENT);
    await expect(hub.heartbeat()).resolves.toBeUndefined();
    await expect(hub.setAway()).resolves.toBeUndefined();
  });
});
