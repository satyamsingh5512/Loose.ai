/** REST hooks for Phase 10 governance: audit viewer/export/verify, retention, data export, deletion, policy packs. */
import {
  applyPolicyPackResultDtoSchema,
  auditChainVerifyDtoSchema,
  auditLogEntryDtoSchema,
  dataExportDtoSchema,
  deletionRequestDtoSchema,
  policyPackDtoSchema,
  retentionSettingsDtoSchema,
  type ApplyPolicyPackBody,
  type CreatePolicyPackBody,
  type DataExportDto,
  type UpdatePolicyPackBody,
  type UpdateRetentionBody,
} from '@loose/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createData,
  deleteData,
  getData,
  getFile,
  getList,
  postData,
  putData,
  qs,
} from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

const enc = encodeURIComponent;

// ---- audit log ---------------------------------------------------------------------------------

export interface AuditFilters {
  /** Exact action, e.g. `member.removed`. */
  action?: string;
  /** Action family, e.g. `auth.` */
  actionPrefix?: string;
  actorId?: string;
  /** ISO date-times. */
  from?: string;
  to?: string;
}

function auditParams(filters: AuditFilters) {
  return {
    action: filters.action,
    actionPrefix: filters.actionPrefix,
    actorId: filters.actorId,
    from: filters.from,
    to: filters.to,
  };
}

export function useAuditEntries(orgId: string, filters: AuditFilters) {
  return useInfiniteQuery({
    queryKey: queryKeys.governance.audit(orgId, { ...auditParams(filters) }),
    queryFn: ({ pageParam }) =>
      getList(
        `/orgs/${enc(orgId)}/audit-log${qs({ cursor: pageParam, limit: 50, ...auditParams(filters) })}`,
        auditLogEntryDtoSchema,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Export through an authenticated XHR so errors (flag off, too many rows) render normally. */
export function useExportAuditLog(orgId: string) {
  return useMutation({
    mutationFn: ({ format, filters }: { format: 'csv' | 'jsonl'; filters: AuditFilters }) =>
      getFile(
        `/orgs/${enc(orgId)}/audit-log/export${qs({ format, ...auditParams(filters) })}`,
        `audit-log.${format}`,
      ),
  });
}

/** Chain verification reads the whole chain, so it only runs on demand. */
export function useVerifyAuditChain(orgId: string) {
  return useMutation({
    mutationFn: () => getData(`/orgs/${enc(orgId)}/audit-log/verify`, auditChainVerifyDtoSchema),
  });
}

// ---- retention ---------------------------------------------------------------------------------

export function useRetention(orgId: string) {
  return useQuery({
    queryKey: queryKeys.governance.retention(orgId),
    queryFn: () => getData(`/orgs/${enc(orgId)}/retention`, retentionSettingsDtoSchema),
    retry: false,
  });
}

export function useUpdateRetention(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateRetentionBody) =>
      putData(`/orgs/${enc(orgId)}/retention`, body, retentionSettingsDtoSchema),
    onSuccess: (dto) => {
      qc.setQueryData(queryKeys.governance.retention(orgId), dto);
      // The org policy embeds the same numbers.
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.policy(orgId) });
    },
  });
}

// ---- data export (org + personal) ----------------------------------------------------------------

const ACTIVE_EXPORT = new Set(['PENDING', 'RUNNING']);
export const isExportActive = (e: Pick<DataExportDto, 'status'>) => ACTIVE_EXPORT.has(e.status);

/** Poll every 3 s while an export is still being built. */
function exportRefetch(data: DataExportDto[] | undefined): number | false {
  return data?.some(isExportActive) ? 3000 : false;
}

export function useOrgDataExports(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.governance.exports(orgId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/data-exports`, dataExportDtoSchema)).data,
    refetchInterval: (q) => exportRefetch(q.state.data),
    enabled: opts.enabled ?? true,
    retry: false,
  });
}

export function useRequestOrgDataExport(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => createData(`/orgs/${enc(orgId)}/data-exports`, {}, dataExportDtoSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.governance.exports(orgId) });
    },
  });
}

export function useMyDataExports(opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.privacy.exports,
    queryFn: async () => (await getList('/users/me/privacy/exports', dataExportDtoSchema)).data,
    refetchInterval: (q) => exportRefetch(q.state.data),
    enabled: opts.enabled ?? true,
    retry: false,
  });
}

export function useRequestMyDataExport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => createData('/users/me/privacy/exports', {}, dataExportDtoSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.privacy.exports });
    },
  });
}

// ---- deletion (grace period) ---------------------------------------------------------------------

export function useOrgDeletion(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.governance.deletion(orgId),
    queryFn: () => getData(`/orgs/${enc(orgId)}/deletion`, deletionRequestDtoSchema.nullable()),
    enabled: opts.enabled ?? true,
    retry: false,
  });
}

export function useScheduleOrgDeletion(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (confirm: string) =>
      postData(`/orgs/${enc(orgId)}/deletion`, { confirm }, deletionRequestDtoSchema),
    onSuccess: (dto) => {
      qc.setQueryData(queryKeys.governance.deletion(orgId), dto);
    },
  });
}

export function useCancelOrgDeletion(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteData(`/orgs/${enc(orgId)}/deletion`),
    onSuccess: () => {
      qc.setQueryData(queryKeys.governance.deletion(orgId), null);
    },
  });
}

export function useMyDeletion() {
  return useQuery({
    queryKey: queryKeys.privacy.deletion,
    queryFn: () => getData('/users/me/privacy/deletion', deletionRequestDtoSchema.nullable()),
    retry: false,
  });
}

export function useScheduleMyDeletion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (confirm: string) =>
      postData('/users/me/privacy/deletion', { confirm }, deletionRequestDtoSchema),
    onSuccess: (dto) => {
      qc.setQueryData(queryKeys.privacy.deletion, dto);
      void qc.invalidateQueries({ queryKey: queryKeys.me });
    },
  });
}

export function useCancelMyDeletion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteData('/users/me/privacy/deletion'),
    onSuccess: () => {
      qc.setQueryData(queryKeys.privacy.deletion, null);
      void qc.invalidateQueries({ queryKey: queryKeys.me });
    },
  });
}

// ---- policy packs ------------------------------------------------------------------------------

export function usePolicyPacks(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.governance.policyPacks(orgId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/policy-packs`, policyPackDtoSchema)).data,
    enabled: opts.enabled ?? true,
    retry: false,
  });
}

export function useCreatePolicyPack(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreatePolicyPackBody) =>
      createData(`/orgs/${enc(orgId)}/policy-packs`, body, policyPackDtoSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.governance.policyPacks(orgId) });
    },
  });
}

export function useUpdatePolicyPack(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdatePolicyPackBody }) =>
      putData(`/orgs/${enc(orgId)}/policy-packs/${enc(id)}`, body, policyPackDtoSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.governance.policyPacks(orgId) });
    },
  });
}

export function useDeletePolicyPack(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/policy-packs/${enc(id)}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.governance.policyPacks(orgId) });
    },
  });
}

export function useApplyPolicyPack(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ApplyPolicyPackBody }) =>
      postData(
        `/orgs/${enc(orgId)}/policy-packs/${enc(id)}/apply`,
        body,
        applyPolicyPackResultDtoSchema,
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.governance.policyPacks(orgId) });
      // Applying rewrites project guardrails.
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.projects(orgId) });
    },
  });
}
