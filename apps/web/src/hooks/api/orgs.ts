import {
  acceptInviteResponseSchema,
  auditLogEntryDtoSchema,
  createInviteResponseSchema,
  inviteDtoSchema,
  invitePreviewDtoSchema,
  memberDtoSchema,
  orgDtoSchema,
  orgPolicySchema,
  type CreateInviteInput,
  type CreateOrgBody,
  type MemberDto,
  type OrgDto,
  type OrgPolicyInput,
  type UpdateMemberBody,
  type UpdateOrgBody,
} from '@loose/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createData, deleteData, getData, getList, postData, putData, qs } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

const enc = encodeURIComponent;

// ---- orgs ------------------------------------------------------------------------

export function useOrgs(opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.orgs.list(),
    queryFn: async () => (await getList(`/orgs${qs({ limit: 100 })}`, orgDtoSchema)).data,
    enabled: opts.enabled ?? true,
  });
}

export function useOrgQuery(orgId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.orgs.detail(orgId ?? ''),
    queryFn: () => getData(`/orgs/${enc(orgId ?? '')}`, orgDtoSchema),
    enabled: Boolean(orgId),
  });
}

export function useCreateOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateOrgBody) => createData('/orgs', body, orgDtoSchema),
    onSuccess: (org) => {
      qc.setQueryData(queryKeys.orgs.detail(org.id), org);
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.list() });
    },
  });
}

export function useUpdateOrg(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateOrgBody) => putData(`/orgs/${enc(orgId)}`, body, orgDtoSchema),
    onSuccess: (org) => {
      qc.setQueryData(queryKeys.orgs.detail(org.id), org);
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.list() });
    },
  });
}

export function useDeleteOrg(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteData(`/orgs/${enc(orgId)}`),
    onSuccess: () => {
      qc.setQueryData<OrgDto[]>(queryKeys.orgs.list(), (prev) =>
        (prev ?? []).filter((o) => o.id !== orgId),
      );
      qc.removeQueries({ queryKey: queryKeys.orgs.detail(orgId) });
    },
  });
}

// ---- members ---------------------------------------------------------------------

export function useMembers(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.orgs.members(orgId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/members${qs({ limit: 100 })}`, memberDtoSchema)).data,
    enabled: opts.enabled ?? true,
  });
}

export function useUpdateMember(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, body }: { userId: string; body: UpdateMemberBody }) =>
      putData(`/orgs/${enc(orgId)}/members/${enc(userId)}`, body, memberDtoSchema),
    onSuccess: (member) => {
      qc.setQueryData<MemberDto[]>(queryKeys.orgs.members(orgId), (prev) =>
        (prev ?? []).map((m) => (m.userId === member.userId ? member : m)),
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.members(orgId) });
      // My own role may have changed.
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.detail(orgId) });
    },
  });
}

export function useRemoveMember(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => deleteData(`/orgs/${enc(orgId)}/members/${enc(userId)}`),
    onSuccess: (_v, userId) => {
      qc.setQueryData<MemberDto[]>(queryKeys.orgs.members(orgId), (prev) =>
        (prev ?? []).filter((m) => m.userId !== userId),
      );
    },
  });
}

// ---- invites ---------------------------------------------------------------------

export function useInvites(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.orgs.invites(orgId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/invites${qs({ limit: 100 })}`, inviteDtoSchema)).data,
    enabled: opts.enabled ?? true,
  });
}

export function useCreateInvite(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateInviteInput) =>
      createData(`/orgs/${enc(orgId)}/invites`, body, createInviteResponseSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.invites(orgId) });
    },
  });
}

export function useRevokeInvite(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (inviteId: string) => deleteData(`/orgs/${enc(orgId)}/invites/${enc(inviteId)}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.invites(orgId) });
    },
  });
}

/** Public invite preview (no auth needed). */
export function useInvitePreview(token: string) {
  return useQuery({
    queryKey: queryKeys.invitePreview(token),
    queryFn: () =>
      getData(`/orgs/invites/${enc(token)}`, invitePreviewDtoSchema, { skipAuthRedirect: true }),
    retry: false,
  });
}

export function useAcceptInvite(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      postData(`/orgs/invites/${enc(token)}/accept`, {}, acceptInviteResponseSchema, {
        skipAuthRedirect: true,
      }),
    onSuccess: ({ org }) => {
      qc.setQueryData(queryKeys.orgs.detail(org.id), org);
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.list() });
    },
  });
}

// ---- policy ----------------------------------------------------------------------

export function usePolicy(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.orgs.policy(orgId),
    queryFn: () => getData(`/orgs/${enc(orgId)}/policy`, orgPolicySchema),
    enabled: opts.enabled ?? true,
  });
}

export function useUpdatePolicy(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: OrgPolicyInput) =>
      putData(`/orgs/${enc(orgId)}/policy`, body, orgPolicySchema),
    onSuccess: (policy) => {
      qc.setQueryData(queryKeys.orgs.policy(orgId), policy);
    },
  });
}

// ---- audit log -------------------------------------------------------------------

export function useAuditLog(orgId: string, action?: string, opts: { enabled?: boolean } = {}) {
  return useInfiniteQuery({
    queryKey: queryKeys.orgs.audit(orgId, action),
    queryFn: ({ pageParam }) =>
      getList(
        `/orgs/${enc(orgId)}/audit-log${qs({ cursor: pageParam, limit: 50, action })}`,
        auditLogEntryDtoSchema,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: opts.enabled ?? true,
  });
}
