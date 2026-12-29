/**
 * Phase 9 (Platform) REST hooks: outbound webhooks (spec §8.15, §10.2), automation
 * triggers, headless runs of a trigger, and shared / forked sessions (spec §8.14, §8.18).
 *
 * Webhooks and triggers are org-admin, browser-session-only endpoints.
 */
import {
  createWebhookResponseSchema,
  rotateWebhookSecretResponseSchema,
  runDtoSchema,
  sessionCollaboratorDtoSchema,
  sessionControlDtoSchema,
  sessionDtoSchema,
  triggerDtoSchema,
  webhookDeliveryDtoSchema,
  webhookDtoSchema,
  type CreateTriggerBody,
  type CreateWebhookBody,
  type ForkSessionBody,
  type ShareSessionBody,
  type UpdateTriggerBody,
  type UpdateWebhookBody,
  type WebhookDeliveryDto,
} from '@loose/shared';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import { createData, deleteData, getList, postData, putData, qs } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

const enc = encodeURIComponent;

/** TanStack Query keys for the platform screens. */
export const platformKeys = {
  webhooks: (orgId: string) => ['orgs', orgId, 'webhooks'] as const,
  deliveries: (orgId: string, id: string, status: string) =>
    ['orgs', orgId, 'webhooks', id, 'deliveries', status] as const,
  triggers: (orgId: string, projectId?: string) =>
    ['orgs', orgId, 'triggers', projectId ?? 'all'] as const,
  triggerRuns: (orgId: string, id: string) => ['orgs', orgId, 'triggers', id, 'runs'] as const,
};

// ---- webhooks --------------------------------------------------------------------------

export function useWebhooks(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: platformKeys.webhooks(orgId),
    queryFn: async () => (await getList(`/orgs/${enc(orgId)}/webhooks`, webhookDtoSchema)).data,
    enabled: Boolean(orgId) && (opts.enabled ?? true),
  });
}

function useInvalidateWebhooks(orgId: string) {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: platformKeys.webhooks(orgId) });
}

/** The response carries the signing secret ONCE — callers must not cache it. */
export function useCreateWebhook(orgId: string) {
  const invalidate = useInvalidateWebhooks(orgId);
  return useMutation({
    mutationFn: (body: CreateWebhookBody) =>
      createData(`/orgs/${enc(orgId)}/webhooks`, body, createWebhookResponseSchema),
    onSuccess: invalidate,
  });
}

export function useUpdateWebhook(orgId: string) {
  const invalidate = useInvalidateWebhooks(orgId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateWebhookBody }) =>
      putData(`/orgs/${enc(orgId)}/webhooks/${enc(id)}`, body, webhookDtoSchema),
    onSuccess: invalidate,
  });
}

export function useDeleteWebhook(orgId: string) {
  const invalidate = useInvalidateWebhooks(orgId);
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/webhooks/${enc(id)}`),
    onSuccess: invalidate,
  });
}

export function useRotateWebhookSecret(orgId: string) {
  const invalidate = useInvalidateWebhooks(orgId);
  return useMutation({
    mutationFn: (id: string) =>
      postData(
        `/orgs/${enc(orgId)}/webhooks/${enc(id)}/rotate-secret`,
        {},
        rotateWebhookSecretResponseSchema,
      ),
    onSuccess: invalidate,
  });
}

/** One synchronous `webhook.ping` attempt. */
export function useTestWebhook(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      postData(`/orgs/${enc(orgId)}/webhooks/${enc(id)}/test`, {}, webhookDeliveryDtoSchema),
    onSuccess: (_d, id) => {
      void qc.invalidateQueries({ queryKey: platformKeys.webhooks(orgId) });
      void qc.invalidateQueries({ queryKey: ['orgs', orgId, 'webhooks', id, 'deliveries'] });
    },
  });
}

export function useWebhookDeliveries(
  orgId: string,
  webhookId: string,
  opts: { status?: string; enabled?: boolean } = {},
) {
  const status = opts.status ?? '';
  return useInfiniteQuery({
    queryKey: platformKeys.deliveries(orgId, webhookId, status),
    queryFn: ({ pageParam }) =>
      getList(
        `/orgs/${enc(orgId)}/webhooks/${enc(webhookId)}/deliveries${qs({
          cursor: pageParam,
          limit: 20,
          status,
        })}`,
        webhookDeliveryDtoSchema,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(orgId) && Boolean(webhookId) && (opts.enabled ?? true),
  });
}

export function useRedeliver(orgId: string, webhookId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (deliveryId: string): Promise<WebhookDeliveryDto> =>
      postData(
        `/orgs/${enc(orgId)}/webhooks/${enc(webhookId)}/deliveries/${enc(deliveryId)}/redeliver`,
        {},
        webhookDeliveryDtoSchema,
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['orgs', orgId, 'webhooks', webhookId, 'deliveries'] });
      void qc.invalidateQueries({ queryKey: platformKeys.webhooks(orgId) });
    },
  });
}

// ---- triggers --------------------------------------------------------------------------

export function useTriggers(orgId: string, opts: { projectId?: string; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: platformKeys.triggers(orgId, opts.projectId),
    queryFn: async () =>
      (
        await getList(
          `/orgs/${enc(orgId)}/triggers${qs({ projectId: opts.projectId })}`,
          triggerDtoSchema,
        )
      ).data,
    enabled: Boolean(orgId) && (opts.enabled ?? true),
  });
}

function invalidateTriggers(qc: QueryClient, orgId: string) {
  void qc.invalidateQueries({ queryKey: ['orgs', orgId, 'triggers'] });
}

export function useCreateTrigger(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateTriggerBody) =>
      createData(`/orgs/${enc(orgId)}/triggers`, body, triggerDtoSchema),
    onSuccess: () => invalidateTriggers(qc, orgId),
  });
}

export function useUpdateTrigger(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateTriggerBody }) =>
      putData(`/orgs/${enc(orgId)}/triggers/${enc(id)}`, body, triggerDtoSchema),
    onSuccess: () => invalidateTriggers(qc, orgId),
  });
}

export function useDeleteTrigger(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/triggers/${enc(id)}`),
    onSuccess: () => invalidateTriggers(qc, orgId),
  });
}

/** What "Run now" answers: the run (when one was started) or that it was a duplicate. */
const fireResultSchema = z
  .object({ runId: z.string().nullable().optional(), duplicate: z.boolean().optional() })
  .passthrough();
export type FireTriggerResult = z.infer<typeof fireResultSchema>;

export function useFireTrigger(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, text }: { id: string; text?: string }) =>
      createData(
        `/orgs/${enc(orgId)}/triggers/${enc(id)}/fire`,
        text ? { text } : {},
        fireResultSchema,
      ),
    onSuccess: (_r, { id }) => {
      invalidateTriggers(qc, orgId);
      void qc.invalidateQueries({ queryKey: platformKeys.triggerRuns(orgId, id) });
    },
  });
}

export function useTriggerRuns(orgId: string, triggerId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: platformKeys.triggerRuns(orgId, triggerId),
    queryFn: async () =>
      (
        await getList(
          `/orgs/${enc(orgId)}/triggers/${enc(triggerId)}/runs${qs({ limit: 5 })}`,
          runDtoSchema,
        )
      ).data,
    enabled: Boolean(orgId) && Boolean(triggerId) && (opts.enabled ?? true),
  });
}

// ---- shared sessions, fork, resume -----------------------------------------------------

export function useCollaborators(sessionId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.sessions.collaborators(sessionId),
    queryFn: async () =>
      (await getList(`/sessions/${enc(sessionId)}/collaborators`, sessionCollaboratorDtoSchema))
        .data,
    enabled: Boolean(sessionId) && (opts.enabled ?? true),
  });
}

/** Upsert: sharing again with another role changes the role. */
export function useShareSession(sessionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ShareSessionBody) =>
      createData(`/sessions/${enc(sessionId)}/share`, body, sessionCollaboratorDtoSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.sessions.collaborators(sessionId) });
    },
  });
}

export function useUnshareSession(sessionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => deleteData(`/sessions/${enc(sessionId)}/share/${enc(userId)}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.sessions.collaborators(sessionId) });
    },
  });
}

export function useTakeOver(sessionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      postData(`/sessions/${enc(sessionId)}/take-over`, {}, sessionControlDtoSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.sessions.detail(sessionId) });
    },
  });
}

export function useReleaseControl(sessionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => postData(`/sessions/${enc(sessionId)}/release`, {}, sessionControlDtoSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.sessions.detail(sessionId) });
    },
  });
}

/** `POST /sessions/:id/fork` — the fork is a new session of the caller. */
export function useForkSession(sessionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ForkSessionBody = {}) =>
      createData(`/sessions/${enc(sessionId)}/fork`, body, sessionDtoSchema),
    onSuccess: (session) => {
      qc.setQueryData(queryKeys.sessions.detail(session.id), session);
      void qc.invalidateQueries({ queryKey: ['orgs', session.orgId, 'sessions'] });
    },
  });
}

/** `POST /sessions/:id/resume` — 202, the session is re-provisioned. */
export function useResumeSession(sessionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => createData(`/sessions/${enc(sessionId)}/resume`, {}, sessionDtoSchema),
    onSuccess: (session) => {
      qc.setQueryData(queryKeys.sessions.detail(session.id), session);
      void qc.invalidateQueries({ queryKey: ['orgs', session.orgId, 'sessions'] });
    },
  });
}
