import {
  buildServerMessage,
  WS_CLOSE_CODES,
  WS_HEARTBEAT_MS,
  WS_IDLE_TIMEOUT_MS,
  type ServerMessage,
} from '@loose/shared';
import { describe, expect, it, vi } from 'vitest';
import { FakeWebSocket } from '@/test/fakeWebSocket';
import {
  backoffDelay,
  BACKOFF_CAP_MS,
  SessionSocket,
  type ConnectionState,
  type TimerApi,
} from './ws';

/** Deterministic timers: advance() runs due callbacks in order. */
function fakeTimers() {
  let now = 0;
  let id = 0;
  const timers = new Map<number, { at: number; fn: () => void; every?: number }>();
  const api: TimerApi = {
    setTimeout: (fn, ms) => {
      timers.set(++id, { at: now + ms, fn });
      return id;
    },
    clearTimeout: (h) => void timers.delete(h as number),
    setInterval: (fn, ms) => {
      timers.set(++id, { at: now + ms, fn, every: ms });
      return id;
    },
    clearInterval: (h) => void timers.delete(h as number),
    now: () => now,
  };
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, t]) => t.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [key, t] = due;
      now = t.at;
      if (t.every) t.at += t.every;
      else timers.delete(key);
      t.fn();
    }
    now = end;
  };
  return { api, advance, pending: () => timers.size };
}

function setup(opts: { online?: () => boolean; lastSeq?: () => number | undefined } = {}) {
  const timers = fakeTimers();
  const sockets: FakeWebSocket[] = [];
  const messages: ServerMessage[] = [];
  const states: ConnectionState[] = [];
  let netListener: ((online: boolean) => void) | null = null;
  const onReplayGap = vi.fn(async () => undefined);
  const onUnauthorized = vi.fn();
  const onForbidden = vi.fn();
  const socket = new SessionSocket({
    sessionId: 'sess_1',
    url: 'ws://test/ws',
    getLastSeq: opts.lastSeq ?? (() => messages.reduce((m, x) => Math.max(m, x.seq), 0)),
    onMessage: (m) => messages.push(m),
    onStateChange: (s) => states.push(s),
    onReplayGap,
    onUnauthorized,
    onForbidden,
    createSocket: (url) => {
      const ws = new FakeWebSocket(url);
      sockets.push(ws);
      return ws;
    },
    timers: timers.api,
    random: () => 0.5,
    network: {
      isOnline: opts.online ?? (() => true),
      subscribe: (fn) => {
        netListener = fn;
        return () => {
          netListener = null;
        };
      },
    },
  });
  return {
    socket,
    timers,
    sockets,
    messages,
    states,
    onReplayGap,
    onUnauthorized,
    onForbidden,
    net: (online: boolean) => netListener?.(online),
    last: () => sockets[sockets.length - 1] as FakeWebSocket,
  };
}

const frame = (type: Parameters<typeof buildServerMessage>[0], seq: number, payload: object) =>
  JSON.stringify(buildServerMessage(type, 'sess_1', seq, payload as never));

describe('backoffDelay', () => {
  it('grows exponentially from 0.5 s and caps at 10 s with jitter', () => {
    expect(backoffDelay(0, () => 0)).toBe(250);
    expect(backoffDelay(0, () => 1)).toBe(500);
    expect(backoffDelay(1, () => 1)).toBe(1000);
    expect(backoffDelay(3, () => 1)).toBe(4000);
    expect(backoffDelay(10, () => 1)).toBe(BACKOFF_CAP_MS);
    expect(backoffDelay(10, () => 0)).toBe(BACKOFF_CAP_MS / 2);
    for (let a = 0; a < 20; a++) expect(backoffDelay(a)).toBeLessThanOrEqual(BACKOFF_CAP_MS);
  });
});

describe('SessionSocket', () => {
  it('joins on open and dispatches valid server frames', () => {
    const t = setup();
    t.socket.start();
    expect(t.states).toEqual(['connecting']);
    t.last().open();
    expect(t.states.at(-1)).toBe('open');
    expect(t.last().frames('join_session')).toEqual([expect.objectContaining({ payload: {} })]);

    t.last().receiveRaw(frame('agent_status', 1, { state: 'thinking', label: 'Thinking…' }));
    t.last().receiveRaw('not json');
    t.last().receiveRaw(JSON.stringify({ type: 'agent_status' }));
    // Other session's frames are ignored.
    t.last().receiveRaw(JSON.stringify(buildServerMessage('pong', 'other', 0, {})));
    expect(t.messages.map((m) => m.type)).toEqual(['agent_status']);
  });

  it('reconnects with backoff and resumes from the last seq', () => {
    const t = setup();
    t.socket.start();
    t.last().open();
    t.last().receiveRaw(frame('agent_status', 7, { state: 'idle', label: '' }));
    t.last().serverClose(1006);
    expect(t.states.at(-1)).toBe('reconnecting');
    expect(t.sockets).toHaveLength(1);
    t.timers.advance(374); // first delay with random=0.5 → 375ms
    expect(t.sockets).toHaveLength(1);
    t.timers.advance(1);
    expect(t.sockets).toHaveLength(2);
    // second failure → longer delay
    t.last().serverClose(1006);
    t.timers.advance(749);
    expect(t.sockets).toHaveLength(2);
    t.timers.advance(1);
    expect(t.sockets).toHaveLength(3);
    t.last().open();
    expect(t.last().frames('join_session')[0]?.payload).toEqual({ lastEventId: 7 });
    expect(t.socket.reconnectAttempt).toBe(0);
  });

  it('queues outbound messages while disconnected and flushes after the join', () => {
    const t = setup();
    t.socket.start();
    t.socket.send('chat_message', { clientMessageId: 'c1', content: 'hello' });
    t.socket.send('slash_command', { command: 'undo' });
    t.socket.send('ping', {}); // not queueable
    // A rewind is deliberately not queued: applying it minutes later would surprise.
    t.socket.send('rewind', { checkpointId: 'cp1', scope: 'both' });
    expect(t.socket.pendingCount).toBe(2);
    t.last().open();
    expect(
      t
        .last()
        .frames()
        .map((f) => f.type),
    ).toEqual(['join_session', 'chat_message', 'slash_command']);
    expect(t.socket.pendingCount).toBe(0);
    t.socket.send('interrupt', {});
    expect(t.last().frames().at(-1)?.type).toBe('interrupt');
  });

  it('4401 → unauthorized without reconnecting', () => {
    const t = setup();
    t.socket.start();
    t.last().open();
    t.last().serverClose(4401);
    expect(t.onUnauthorized).toHaveBeenCalledOnce();
    expect(t.states.at(-1)).toBe('unauthorized');
    t.timers.advance(60_000);
    expect(t.sockets).toHaveLength(1);
  });

  it('1013 (server could not re-verify the credential) → reconnects, not signed out', () => {
    const t = setup();
    t.socket.start();
    t.last().open();
    t.last().serverClose(WS_CLOSE_CODES.TRY_AGAIN_LATER);
    expect(t.onUnauthorized).not.toHaveBeenCalled();
    expect(t.states.at(-1)).toBe('reconnecting');
    t.timers.advance(375);
    expect(t.sockets).toHaveLength(2);
  });

  it('4403 → forbidden without reconnecting', () => {
    const t = setup();
    t.socket.start();
    t.last().open();
    t.last().serverClose(4403);
    expect(t.onForbidden).toHaveBeenCalledOnce();
    t.timers.advance(60_000);
    expect(t.sockets).toHaveLength(1);
  });

  it('4409 → reloads history via the callback, then rejoins without lastEventId', async () => {
    const t = setup({ lastSeq: () => 42 });
    t.socket.start();
    t.last().open();
    expect(t.last().frames('join_session')[0]?.payload).toEqual({ lastEventId: 42 });
    t.last().serverClose(4409);
    expect(t.onReplayGap).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(t.sockets).toHaveLength(2));
    t.last().open();
    expect(t.last().frames('join_session')[0]?.payload).toEqual({});
  });

  it('sends heartbeat pings and recycles a silent connection', () => {
    const t = setup();
    t.socket.start();
    t.last().open();
    t.timers.advance(WS_HEARTBEAT_MS);
    expect(t.last().frames('ping')).toHaveLength(1);
    // Server keeps quiet past the idle timeout → socket recycled and a reconnect scheduled.
    t.timers.advance(WS_IDLE_TIMEOUT_MS);
    expect(t.sockets[0]?.closedWith?.code).toBe(1000);
    t.timers.advance(BACKOFF_CAP_MS);
    expect(t.sockets.length).toBeGreaterThanOrEqual(2);
  });

  it('does not dial while offline and reconnects when the network returns', () => {
    let online = false;
    const t = setup({ online: () => online });
    t.socket.start();
    expect(t.states).toEqual(['offline']);
    expect(t.sockets).toHaveLength(0);
    t.socket.send('chat_message', { clientMessageId: 'c1', content: 'queued while offline' });
    online = true;
    t.net(true);
    expect(t.sockets).toHaveLength(1);
    t.last().open();
    expect(t.last().frames('chat_message')).toHaveLength(1);
    // Going offline drops the socket.
    online = false;
    t.net(false);
    expect(t.states.at(-1)).toBe('offline');
  });

  it('stop() sends leave_session and closes normally', () => {
    const t = setup();
    t.socket.start();
    const ws = t.last();
    ws.open();
    t.socket.stop();
    expect(ws.frames().at(-1)?.type).toBe('leave_session');
    expect(ws.closedWith?.code).toBe(1000);
    expect(t.states.at(-1)).toBe('closed');
    t.timers.advance(60_000);
    expect(t.sockets).toHaveLength(1);
  });
});
