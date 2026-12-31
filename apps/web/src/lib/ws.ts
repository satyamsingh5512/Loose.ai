/**
 * Session WebSocket client (spec §11).
 *
 * - Connects to `/ws` on the same origin (the Vite dev proxy forwards it to the API),
 *   cookie-authenticated on upgrade.
 * - Sends `join_session { lastEventId }` on every (re)connect so the server replays
 *   everything after the last `seq` we processed.
 * - Reconnects with exponential backoff (0.5 s → 10 s cap, equal jitter).
 * - Heartbeat: `ping` every WS_HEARTBEAT_MS; if nothing arrives within
 *   WS_IDLE_TIMEOUT_MS the socket is considered dead and recycled.
 * - Close codes: 4401 → unauthorized (no reconnect), 4403 → forbidden (no reconnect),
 *   4409 → replay gap (caller reloads history via REST, then we rejoin fresh).
 * - Offline detection: while `navigator.onLine === false` we don't dial; outbound
 *   messages are queued and flushed once a join succeeds.
 *
 * The class is framework-free so it can be unit-tested with a fake WebSocket.
 */
import {
  buildClientMessage,
  parseServerMessage,
  WS_CLOSE_CODES,
  WS_HEARTBEAT_MS,
  WS_IDLE_TIMEOUT_MS,
  type ClientMessageType,
  type ClientPayloadSchemas,
  type ServerMessage,
} from '@loose/shared';
import type { z } from 'zod';

export type ConnectionState =
  | 'idle'
  | 'connecting'
  | 'open'
  | 'reconnecting'
  | 'offline'
  | 'closed'
  | 'unauthorized'
  | 'forbidden';

/** Minimal WebSocket surface we use (lets tests inject a fake). */
export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}
export type WebSocketFactory = (url: string) => WebSocketLike;

export interface TimerApi {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
  now(): number;
}

const OPEN = 1;

/**
 * Default transport. Indirected through an object so tests can swap in a fake
 * (MSW locks down `globalThis.WebSocket` while it is listening).
 */
export const wsTransport: { create: WebSocketFactory } = {
  create: (url) => new WebSocket(url) as unknown as WebSocketLike,
};

export const BACKOFF_BASE_MS = 500;
export const BACKOFF_CAP_MS = 10_000;

/** Delay before reconnect attempt `attempt` (0-based): exponential, capped, equal jitter. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const exp = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempt));
  return Math.round(exp / 2 + random() * (exp / 2));
}

/** `ws(s)://<host>/ws` for the current page. */
export function defaultWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost/ws';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

/** Messages that are worth delivering after a reconnect (never pings/joins). */
const QUEUEABLE: ReadonlySet<ClientMessageType> = new Set<ClientMessageType>([
  'chat_message',
  'approval_response',
  'interrupt',
  'stop_session',
  'set_mode',
  'set_model',
  'slash_command',
]);

export interface SessionSocketOptions {
  sessionId: string;
  url?: string;
  /** Last `seq` processed (read on every join, so replay resumes from there). */
  getLastSeq: () => number | undefined;
  onMessage: (msg: ServerMessage) => void;
  onStateChange?: (state: ConnectionState) => void;
  /** 4409: the server can't replay the gap — reload history via REST. */
  onReplayGap?: () => void | Promise<void>;
  /** 4401: sign-in required. */
  onUnauthorized?: () => void;
  /** 4403: not a participant. */
  onForbidden?: () => void;
  /** A frame failed validation (counted, never thrown). */
  onInvalidFrame?: (reason: string) => void;
  createSocket?: WebSocketFactory;
  timers?: TimerApi;
  random?: () => number;
  /** Offline detection; defaults to `navigator.onLine` + window online/offline events. */
  network?: {
    isOnline(): boolean;
    subscribe(onChange: (online: boolean) => void): () => void;
  };
}

const realTimers: TimerApi = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (h) => globalThis.clearInterval(h as ReturnType<typeof setInterval>),
  now: () => Date.now(),
};

const browserNetwork = {
  isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
  subscribe(onChange: (online: boolean) => void) {
    if (typeof window === 'undefined') return () => undefined;
    const on = () => onChange(true);
    const off = () => onChange(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  },
};

type ClientPayloadInput<T extends ClientMessageType> = z.input<ClientPayloadSchemas[T]>;

export class SessionSocket {
  private readonly opts: SessionSocketOptions;
  private readonly timers: TimerApi;
  private readonly random: () => number;
  private readonly createSocket: WebSocketFactory;
  private readonly network: NonNullable<SessionSocketOptions['network']>;
  private ws: WebSocketLike | null = null;
  private state: ConnectionState = 'idle';
  private attempt = 0;
  private reconnectTimer: unknown = null;
  private heartbeatTimer: unknown = null;
  private lastFrameAt = 0;
  private stopped = false;
  private joined = false;
  /** Rejoin without lastEventId (after a replay gap was resolved via REST). */
  private freshJoin = false;
  private readonly outbox: string[] = [];
  private unsubscribeNetwork: (() => void) | null = null;

  constructor(opts: SessionSocketOptions) {
    this.opts = opts;
    this.timers = opts.timers ?? realTimers;
    this.random = opts.random ?? Math.random;
    this.network = opts.network ?? browserNetwork;
    this.createSocket = opts.createSocket ?? ((url: string) => wsTransport.create(url));
  }

  get connectionState(): ConnectionState {
    return this.state;
  }

  /** Number of outbound messages waiting for a connection. */
  get pendingCount(): number {
    return this.outbox.length;
  }

  get reconnectAttempt(): number {
    return this.attempt;
  }

  start(): void {
    this.stopped = false;
    this.unsubscribeNetwork ??= this.network.subscribe((online) => {
      if (this.stopped) return;
      if (!online) {
        this.setState('offline');
        this.dropSocket();
      } else if (this.state === 'offline') {
        this.attempt = 0;
        this.connect();
      }
    });
    this.connect();
  }

  /** Close for good (leaving the page). */
  stop(): void {
    this.stopped = true;
    this.clearReconnect();
    this.stopHeartbeat();
    this.unsubscribeNetwork?.();
    this.unsubscribeNetwork = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      if (ws.readyState === OPEN && this.joined) {
        try {
          ws.send(JSON.stringify(buildClientMessage('leave_session', this.opts.sessionId, {})));
        } catch {
          /* socket already going away */
        }
      }
      ws.onopen = ws.onclose = ws.onmessage = ws.onerror = null;
      ws.close(WS_CLOSE_CODES.NORMAL, 'client closed');
    }
    this.joined = false;
    if (this.state !== 'unauthorized' && this.state !== 'forbidden') this.setState('closed');
  }

  /**
   * Send a client message. Returns the envelope id. When not connected, queueable
   * messages are kept and sent after the next successful join.
   */
  send<T extends ClientMessageType>(type: T, payload: ClientPayloadInput<T>): string {
    const msg = buildClientMessage(type, this.opts.sessionId, payload);
    const frame = JSON.stringify(msg);
    if (this.ws && this.ws.readyState === OPEN && this.joined) {
      this.ws.send(frame);
    } else if (QUEUEABLE.has(type)) {
      this.outbox.push(frame);
    }
    return msg.id;
  }

  /** Force an immediate reconnect (e.g. a "Reconnect now" button). */
  reconnectNow(): void {
    if (this.stopped) return;
    this.attempt = 0;
    this.clearReconnect();
    this.dropSocket();
    this.connect();
  }

  // ---- internals ------------------------------------------------------------------

  private setState(next: ConnectionState): void {
    if (this.state === next) return;
    this.state = next;
    this.opts.onStateChange?.(next);
  }

  private connect(): void {
    if (this.stopped) return;
    if (!this.network.isOnline()) {
      this.setState('offline');
      return;
    }
    this.setState(this.attempt === 0 ? 'connecting' : 'reconnecting');
    let ws: WebSocketLike;
    try {
      ws = this.createSocket(this.opts.url ?? defaultWsUrl());
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    this.joined = false;
    ws.onopen = () => this.handleOpen(ws);
    ws.onmessage = (ev) => this.handleFrame(ws, ev.data);
    ws.onerror = () => {
      /* followed by onclose */
    };
    ws.onclose = (ev) => this.handleClose(ws, ev.code);
  }

  private handleOpen(ws: WebSocketLike): void {
    if (ws !== this.ws) return;
    this.lastFrameAt = this.timers.now();
    const lastSeq = this.freshJoin ? undefined : this.opts.getLastSeq();
    this.freshJoin = false;
    ws.send(
      JSON.stringify(
        buildClientMessage(
          'join_session',
          this.opts.sessionId,
          lastSeq !== undefined && lastSeq > 0 ? { lastEventId: lastSeq } : {},
        ),
      ),
    );
    this.joined = true;
    this.attempt = 0;
    this.setState('open');
    while (this.outbox.length > 0 && ws.readyState === OPEN) {
      const frame = this.outbox.shift();
      if (frame) ws.send(frame);
    }
    this.startHeartbeat(ws);
  }

  private handleFrame(ws: WebSocketLike, data: unknown): void {
    if (ws !== this.ws) return;
    this.lastFrameAt = this.timers.now();
    if (typeof data !== 'string') {
      this.opts.onInvalidFrame?.('non_text');
      return;
    }
    const r = parseServerMessage(data);
    if (!r.success) {
      this.opts.onInvalidFrame?.(r.error);
      return;
    }
    if (r.data.sessionId !== this.opts.sessionId) return;
    if (r.data.type === 'pong') return;
    this.opts.onMessage(r.data);
  }

  private handleClose(ws: WebSocketLike, code: number): void {
    if (ws !== this.ws) return;
    this.ws = null;
    this.joined = false;
    this.stopHeartbeat();
    if (this.stopped) return;
    if (code === WS_CLOSE_CODES.UNAUTHORIZED) {
      this.setState('unauthorized');
      this.stopped = true;
      this.opts.onUnauthorized?.();
      return;
    }
    if (code === WS_CLOSE_CODES.FORBIDDEN) {
      this.setState('forbidden');
      this.stopped = true;
      this.opts.onForbidden?.();
      return;
    }
    if (code === WS_CLOSE_CODES.REPLAY_GAP) {
      this.freshJoin = true;
      this.setState('reconnecting');
      void Promise.resolve(this.opts.onReplayGap?.()).finally(() => {
        if (!this.stopped) {
          this.attempt = 0;
          this.connect();
        }
      });
      return;
    }
    if (!this.network.isOnline()) {
      this.setState('offline');
      return;
    }
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    this.clearReconnect();
    const delay = backoffDelay(this.attempt, this.random);
    this.attempt += 1;
    this.setState('reconnecting');
    this.reconnectTimer = this.timers.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private clearReconnect(): void {
    if (this.reconnectTimer !== null) {
      this.timers.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private startHeartbeat(ws: WebSocketLike): void {
    this.stopHeartbeat();
    this.heartbeatTimer = this.timers.setInterval(() => {
      if (ws !== this.ws) return;
      if (this.timers.now() - this.lastFrameAt > WS_IDLE_TIMEOUT_MS) {
        // Dead connection: recycle it (onclose won't fire reliably for a half-open socket).
        this.dropSocket();
        this.scheduleReconnect();
        return;
      }
      if (ws.readyState === OPEN) {
        ws.send(JSON.stringify(buildClientMessage('ping', this.opts.sessionId, {})));
      }
    }, WS_HEARTBEAT_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      this.timers.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private dropSocket(): void {
    this.stopHeartbeat();
    const ws = this.ws;
    this.ws = null;
    this.joined = false;
    if (ws) {
      ws.onopen = ws.onclose = ws.onmessage = ws.onerror = null;
      try {
        ws.close(WS_CLOSE_CODES.NORMAL, 'reconnecting');
      } catch {
        /* ignore */
      }
    }
  }
}
