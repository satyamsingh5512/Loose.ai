/** Session REST hooks (spec §10.5, Phases 4–6). */
import {
  API_PREFIX,
  artifactDtoSchema,
  attachmentDtoSchema,
  ATTACHMENT_FILE_NAME_HEADER,
  ATTACHMENT_MIME_TYPES,
  chatMessageDtoSchema,
  checkpointDtoSchema,
  deliveryResultDtoSchema,
  diffDtoSchema,
  inspectResultDtoSchema,
  MAX_ATTACHMENT_BYTES,
  rewindResultDtoSchema,
  runCommandResultDtoSchema,
  sessionDtoSchema,
  sessionExtensionsDtoSchema,
  sessionNotesDtoSchema,
  type ApprovalDecisionBody,
  type AttachmentDto,
  type ChatMessageDto,
  type CommitToMainBody,
  type CreatePrBody,
  type DeliveryResultDto,
  type InspectBody,
  type Mode,
  type OrgSessionsQuery,
  type RewindScope,
  type RunCommandBody,
  type SessionDto,
  type StartSessionBody,
} from '@loose/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createData, getData, getList, postData, qs } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';

const enc = encodeURIComponent;

/** Auth-protected URL of an artifact's content (images can use it directly; cookies apply). */
export function artifactContentUrl(sessionId: string, artifactId: string): string {
  return `${API_PREFIX}/sessions/${enc(sessionId)}/artifacts/${enc(artifactId)}/content`;
}

/** Max history pages fetched when opening a session (100 messages each). */
const MAX_HISTORY_PAGES = 20;

/** GET /sessions/:id/messages — all pages, oldest first. */
export async function fetchAllMessages(sessionId: string): Promise<ChatMessageDto[]> {
  const out: ChatMessageDto[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_HISTORY_PAGES; page++) {
    const res = await getList(
      `/sessions/${enc(sessionId)}/messages${qs({ cursor, limit: 100 })}`,
      chatMessageDtoSchema,
    );
    out.push(...res.data);
    if (!res.nextCursor) break;
    cursor = res.nextCursor;
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function useSession(sessionId: string, opts: { refetchInterval?: number | false } = {}) {
  return useQuery({
    queryKey: queryKeys.sessions.detail(sessionId),
    queryFn: () => getData(`/sessions/${enc(sessionId)}`, sessionDtoSchema),
    enabled: Boolean(sessionId),
    refetchInterval: opts.refetchInterval ?? false,
  });
}

export function useSessionMessages(sessionId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.sessions.messages(sessionId),
    queryFn: () => fetchAllMessages(sessionId),
    enabled: Boolean(sessionId) && (opts.enabled ?? true),
    staleTime: Infinity,
  });
}

export function useSessionArtifacts(sessionId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.sessions.artifacts(sessionId),
    queryFn: async () =>
      (
        await getList(
          `/sessions/${enc(sessionId)}/artifacts${qs({ limit: 100 })}`,
          artifactDtoSchema,
        )
      ).data,
    enabled: Boolean(sessionId) && (opts.enabled ?? true),
  });
}

/** GET /sessions/:id/diff (Pro only). */
export function useSessionDiff(sessionId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.sessions.diff(sessionId),
    queryFn: () => getData(`/sessions/${enc(sessionId)}/diff`, diffDtoSchema),
    enabled: Boolean(sessionId) && (opts.enabled ?? true),
    staleTime: 0,
  });
}

export function useStartSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: StartSessionBody) => createData('/sessions', body, sessionDtoSchema),
    onSuccess: (session) => {
      qc.setQueryData(queryKeys.sessions.detail(session.id), session);
      void qc.invalidateQueries({
        queryKey: queryKeys.orgs.activeSessions(session.orgId, session.projectId),
      });
    },
  });
}

export function useRecoverSession(sessionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      postData(`/sessions/${enc(sessionId)}/recover`, {}, sessionDtoSchema, {
        idempotencyKey: true,
      }),
    onSuccess: (session) => {
      qc.setQueryData(queryKeys.sessions.detail(session.id), session);
    },
  });
}

/** REST fallback for approvals (the WS `approval_response` is preferred). */
export function useDecideApproval(sessionId: string) {
  return useMutation({
    mutationFn: ({ approvalId, body }: { approvalId: string; body: ApprovalDecisionBody }) =>
      postData(`/sessions/${enc(sessionId)}/approvals/${enc(approvalId)}`, body),
  });
}

// ---- checkpoints, commands, notes, transcript (Phase 7) ---------------------------------

/** Auth-protected URL of the session transcript (`/export` and the detail page use it). */
export function transcriptUrl(sessionId: string, format: 'markdown' | 'json' = 'markdown'): string {
  return `${API_PREFIX}/sessions/${enc(sessionId)}/transcript${qs({ format })}`;
}

/** GET /sessions/:id/checkpoints (spec §8.5). */
export function useSessionCheckpoints(sessionId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.sessions.checkpoints(sessionId),
    queryFn: async () =>
      (await getList(`/sessions/${enc(sessionId)}/checkpoints`, checkpointDtoSchema)).data,
    enabled: Boolean(sessionId) && (opts.enabled ?? true),
  });
}

/** GET /sessions/:id/commands — palette entries + Simple quick actions (spec §8.6.1). */
export function useSessionCommands(
  sessionId: string,
  mode: Mode | null,
  opts: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: queryKeys.sessions.commands(sessionId, mode ?? 'SIMPLE'),
    queryFn: () => getData(`/sessions/${enc(sessionId)}/commands`, sessionExtensionsDtoSchema),
    enabled: Boolean(sessionId) && mode !== null && (opts.enabled ?? true),
    staleTime: 60_000,
  });
}

/** POST /sessions/:id/checkpoints/:checkpointId/rewind (REST fallback of WS `rewind`). */
export function useRewind(sessionId: string) {
  return useMutation({
    mutationFn: ({ checkpointId, scope }: { checkpointId: string; scope: RewindScope }) =>
      postData(
        `/sessions/${enc(sessionId)}/checkpoints/${enc(checkpointId)}/rewind`,
        { scope },
        rewindResultDtoSchema,
      ),
  });
}

/** POST /sessions/:id/commands (REST fallback of WS `slash_command`). */
export function useRunCommand(sessionId: string) {
  return useMutation({
    mutationFn: (body: RunCommandBody) =>
      postData(`/sessions/${enc(sessionId)}/commands`, body, runCommandResultDtoSchema, {
        idempotencyKey: true,
      }),
  });
}

/** GET /sessions/:id/notes (Pro session memory, spec §8.10). */
export function useSessionNotes(sessionId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.sessions.notes(sessionId),
    queryFn: () => getData(`/sessions/${enc(sessionId)}/notes`, sessionNotesDtoSchema),
    enabled: Boolean(sessionId) && (opts.enabled ?? true),
  });
}

function useDelivery<B>(sessionId: string, action: 'create-pr' | 'commit-to-main' | 'discard') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: { body: B; idempotencyKey: string }) =>
      createData(
        `/sessions/${enc(sessionId)}/${action}`,
        body,
        deliveryResultDtoSchema,
        idempotencyKey,
      ),
    onSuccess: (result: DeliveryResultDto) => {
      qc.setQueryData(queryKeys.sessions.detail(sessionId), result.session);
      void qc.invalidateQueries({ queryKey: ['orgs', result.session.orgId, 'sessions'] });
      void qc.invalidateQueries({
        queryKey: queryKeys.orgs.activeSessions(result.session.orgId, result.session.projectId),
      });
    },
  });
}

export const useCreatePr = (sessionId: string) => useDelivery<CreatePrBody>(sessionId, 'create-pr');
export const useCommitToMain = (sessionId: string) =>
  useDelivery<CommitToMainBody>(sessionId, 'commit-to-main');
export const useDiscardSession = (sessionId: string) =>
  useDelivery<Record<string, never>>(sessionId, 'discard');

// ---- attachments & element inspection (Phase 8, spec §8.12) ----------------------------

/**
 * `POST /sessions/:id/attachments` — raw body upload of an image / PDF. The file name
 * travels in `x-file-name` because the body is the file itself (no multipart).
 */
export function useUploadAttachment(sessionId: string) {
  return useMutation({
    mutationFn: async (file: File): Promise<AttachmentDto> => {
      if (file.size > MAX_ATTACHMENT_BYTES) throw ApiError.fromCode('LSE-AGT-009');
      if (!(ATTACHMENT_MIME_TYPES as readonly string[]).includes(file.type)) {
        throw ApiError.fromCode('LSE-AGT-009');
      }
      // The file is the request body (no multipart): the server reads it raw.
      return await postData(`/sessions/${enc(sessionId)}/attachments`, file, attachmentDtoSchema, {
        headers: {
          'Content-Type': file.type,
          [ATTACHMENT_FILE_NAME_HEADER]: encodeURIComponent(file.name),
        },
        idempotencyKey: true,
      });
    },
  });
}

/** `POST /sessions/:id/inspect` — click-to-select on a preview screenshot. */
export function useInspectElement(sessionId: string) {
  return useMutation({
    mutationFn: (body: InspectBody) =>
      postData(`/sessions/${enc(sessionId)}/inspect`, body, inspectResultDtoSchema),
  });
}

// ---- org-level lists -------------------------------------------------------------------

export type SessionFilters = Partial<
  Pick<OrgSessionsQuery, 'status' | 'projectId' | 'userId' | 'outcome'>
>;

/** GET /orgs/:orgId/sessions (cursor pagination, filters). */
export function useOrgSessions(orgId: string, filters: SessionFilters) {
  const f: Record<string, string | undefined> = {
    status: filters.status,
    projectId: filters.projectId,
    userId: filters.userId,
    outcome: filters.outcome,
  };
  return useInfiniteQuery({
    queryKey: queryKeys.orgs.sessions(orgId, f),
    queryFn: ({ pageParam }) =>
      getList(
        `/orgs/${enc(orgId)}/sessions${qs({ cursor: pageParam, limit: 25, ...f })}`,
        sessionDtoSchema,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** GET /orgs/:orgId/projects/:projectId/active-sessions. */
export function useActiveSessions(orgId: string, projectId: string) {
  return useQuery({
    queryKey: queryKeys.orgs.activeSessions(orgId, projectId),
    queryFn: async (): Promise<SessionDto[]> =>
      (
        await getList(
          `/orgs/${enc(orgId)}/projects/${enc(projectId)}/active-sessions`,
          sessionDtoSchema,
        )
      ).data,
    staleTime: 15_000,
  });
}
