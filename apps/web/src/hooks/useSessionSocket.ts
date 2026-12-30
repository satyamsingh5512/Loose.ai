/**
 * Live connection for the session screen: owns the SessionSocket, feeds the session
 * store, keeps REST caches fresh on relevant events and exposes the user actions.
 */
import {
  sessionDtoSchema,
  type ChatAttachment,
  type Mode,
  type RewindScope,
  type ServerMessage,
} from '@loose/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAllMessages } from '@/hooks/api/sessions';
import { getData } from '@/lib/api';
import { emitUnauthorized } from '@/lib/authEvents';
import { ApiError } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';
import { newIdempotencyKey } from '@/lib/utils';
import { SessionSocket, type WebSocketFactory } from '@/lib/ws';
import { useSessionStore } from '@/stores/sessionStore';

export interface UseSessionSocketOptions {
  enabled: boolean;
  createSocket?: WebSocketFactory;
}

export function useSessionSocket(sessionId: string, opts: UseSessionSocketOptions) {
  const qc = useQueryClient();
  const socketRef = useRef<SessionSocket | null>(null);
  const [fatal, setFatal] = useState<ApiError | null>(null);
  const { enabled, createSocket } = opts;

  useEffect(() => {
    if (!enabled || !sessionId) return;
    const store = () => useSessionStore.getState();

    const sideEffects = (m: ServerMessage) => {
      switch (m.type) {
        case 'change_summary':
          void qc.invalidateQueries({ queryKey: queryKeys.sessions.diff(sessionId) });
          void qc.invalidateQueries({ queryKey: queryKeys.sessions.artifacts(sessionId) });
          break;
        case 'session_ended':
          void qc.invalidateQueries({ queryKey: queryKeys.sessions.detail(sessionId) });
          break;
        case 'share_updated':
          // Keep the Share dialog's REST list in step, and refresh the caller's own `access`.
          qc.setQueryData(queryKeys.sessions.collaborators(sessionId), m.payload.collaborators);
          void qc.invalidateQueries({ queryKey: queryKeys.sessions.detail(sessionId) });
          break;
        case 'control_changed':
          void qc.invalidateQueries({ queryKey: queryKeys.sessions.detail(sessionId) });
          break;
        case 'rewind_complete':
          void qc.invalidateQueries({ queryKey: queryKeys.sessions.diff(sessionId) });
          void qc.invalidateQueries({ queryKey: queryKeys.sessions.messages(sessionId) });
          void qc.invalidateQueries({ queryKey: queryKeys.sessions.checkpoints(sessionId) });
          break;
        case 'session_status':
          if (m.payload.status === 'RUNNING' && m.payload.step === 'ready') {
            void qc.invalidateQueries({ queryKey: queryKeys.sessions.detail(sessionId) });
          }
          break;
        default:
          break;
      }
    };

    const socket = new SessionSocket({
      sessionId,
      getLastSeq: () => store().lastSeq,
      onMessage: (m) => {
        store().apply(m);
        sideEffects(m);
      },
      onStateChange: (c) => store().setConnection(c),
      onReplayGap: async () => {
        // The server can't replay what we missed: reload history from REST, then rejoin.
        store().resetForReplay();
        try {
          const [session, messages] = await Promise.all([
            qc.fetchQuery({
              queryKey: queryKeys.sessions.detail(sessionId),
              queryFn: () =>
                getData(`/sessions/${encodeURIComponent(sessionId)}`, sessionDtoSchema),
              staleTime: 0,
            }),
            fetchAllMessages(sessionId),
          ]);
          qc.setQueryData(queryKeys.sessions.messages(sessionId), messages);
          store().hydrate(session, messages);
        } catch {
          /* the next join replays what it can; REST errors surface via the queries */
        }
      },
      onUnauthorized: () => emitUnauthorized(),
      onForbidden: () => setFatal(ApiError.fromCode('LSE-WS-002')),
      ...(createSocket ? { createSocket } : {}),
    });
    socketRef.current = socket;
    socket.start();
    return () => {
      socket.stop();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [sessionId, enabled, createSocket, qc]);

  const sendMessage = useCallback(
    (content: string, opts: { plan?: boolean; attachments?: readonly ChatAttachment[] } = {}) => {
      const clientMessageId = newIdempotencyKey();
      const attachments = opts.attachments?.length ? [...opts.attachments] : undefined;
      useSessionStore.getState().addOptimisticMessage({
        clientMessageId,
        content,
        sessionId,
        attachments,
      });
      socketRef.current?.send('chat_message', {
        clientMessageId,
        content,
        ...(attachments ? { attachments } : {}),
        ...(opts.plan ? { plan: true } : {}),
      });
      return clientMessageId;
    },
    [sessionId],
  );

  const retryMessage = useCallback((clientMessageId: string, content: string) => {
    useSessionStore.getState().retryMessage(clientMessageId);
    // Same clientMessageId: the server de-duplicates if the first attempt did land.
    socketRef.current?.send('chat_message', { clientMessageId, content });
  }, []);

  const interrupt = useCallback(() => {
    socketRef.current?.send('interrupt', {});
  }, []);

  const stopSession = useCallback(() => {
    socketRef.current?.send('stop_session', {});
  }, []);

  const decideApproval = useCallback(
    (
      approvalId: string,
      decision: 'approve' | 'deny',
      opts: { reason?: string; plan?: string } = {},
    ) => {
      useSessionStore.getState().setApprovalSubmitting(approvalId, decision);
      socketRef.current?.send('approval_response', {
        approvalId,
        decision,
        ...(opts.reason ? { reason: opts.reason } : {}),
        ...(opts.plan ? { plan: opts.plan } : {}),
      });
    },
    [],
  );

  /** Plan "Edit" (Simple): cancel this plan and re-plan from the user's description. */
  const replacePlan = useCallback(
    (approvalId: string, content: string) => {
      decideApproval(approvalId, 'deny', { reason: content });
      sendMessage(content, { plan: true });
    },
    [decideApproval, sendMessage],
  );

  const runCommand = useCallback((command: string, args?: string) => {
    socketRef.current?.send('slash_command', {
      command,
      ...(args ? { args } : {}),
    });
  }, []);

  const rewind = useCallback((checkpointId: string, scope: RewindScope) => {
    socketRef.current?.send('rewind', { checkpointId, scope });
  }, []);

  const setMode = useCallback((mode: Mode) => {
    useSessionStore.getState().setMode(mode);
    socketRef.current?.send('set_mode', { mode });
  }, []);

  const setModel = useCallback((model: string) => {
    useSessionStore.getState().setModel(model);
    socketRef.current?.send('set_model', { model });
  }, []);

  const reconnectNow = useCallback(() => socketRef.current?.reconnectNow(), []);

  return {
    fatal,
    sendMessage,
    retryMessage,
    interrupt,
    stopSession,
    decideApproval,
    replacePlan,
    runCommand,
    rewind,
    setMode,
    setModel,
    reconnectNow,
  };
}

export type SessionActions = ReturnType<typeof useSessionSocket>;
