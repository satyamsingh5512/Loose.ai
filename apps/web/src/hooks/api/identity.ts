/** REST hooks for Phase 10 identity: SSO, verified domains, SCIM, org security, personal 2FA. */
import {
  createScimTokenResponseSchema,
  orgDomainDtoSchema,
  orgSecurityDtoSchema,
  scimTokenDtoSchema,
  ssoConnectionDtoSchema,
  ssoDiscoverDtoSchema,
  ssoTestResultDtoSchema,
  twoFactorEnrollResponseSchema,
  twoFactorRecoveryCodesResponseSchema,
  twoFactorStatusDtoSchema,
  twoFactorVerifyResponseSchema,
  type CreateOrgDomainBody,
  type CreateScimTokenBody,
  type OrgDomainDto,
  type ScimTokenDto,
  type TwoFactorVerifyBody,
  type UpdateOrgSecurityBody,
  type UpsertSsoConnectionInput,
} from '@loose/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createData, deleteData, getData, getList, postData, putData, qs } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

const enc = encodeURIComponent;

// ---- sign-in -----------------------------------------------------------------------------------

/** `GET /auth/sso/discover?email=` — enabled once the email looks complete. */
export function useSsoDiscover(email: string) {
  return useQuery({
    queryKey: queryKeys.ssoDiscover(email),
    queryFn: () =>
      getData(`/auth/sso/discover${qs({ email })}`, ssoDiscoverDtoSchema, {
        skipAuthRedirect: true,
      }),
    enabled: email.length > 0,
    staleTime: 30_000,
    retry: false,
  });
}

// ---- personal 2FA ------------------------------------------------------------------------------

export function useTwoFactorStatus(opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.twoFactor,
    queryFn: () =>
      getData('/users/me/2fa', twoFactorStatusDtoSchema, {
        skipAuthRedirect: true,
        skipMfaRedirect: true,
      }),
    enabled: opts.enabled ?? true,
    retry: false,
  });
}

/** Solve the sign-in challenge with an authenticator code or a recovery code. */
export function useVerifyTwoFactor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TwoFactorVerifyBody) =>
      postData('/auth/2fa/verify', body, twoFactorVerifyResponseSchema, {
        skipAuthRedirect: true,
        skipMfaRedirect: true,
      }),
    onSuccess: async () => {
      // The session cookie was rotated and `mfaRequired` is now false.
      await qc.invalidateQueries({ queryKey: queryKeys.me });
      await qc.invalidateQueries({ queryKey: queryKeys.twoFactor });
    },
  });
}

export function useEnrollTwoFactor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      postData('/users/me/2fa/enroll', {}, twoFactorEnrollResponseSchema, {
        skipMfaRedirect: true,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.twoFactor });
    },
  });
}

export function useActivateTwoFactor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) =>
      postData('/users/me/2fa/activate', { code }, twoFactorRecoveryCodesResponseSchema, {
        skipMfaRedirect: true,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.twoFactor });
      await qc.invalidateQueries({ queryKey: queryKeys.me });
    },
  });
}

export function useDisableTwoFactor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) =>
      postData('/users/me/2fa/disable', { code }, undefined, { skipMfaRedirect: true }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.twoFactor });
      await qc.invalidateQueries({ queryKey: queryKeys.me });
    },
  });
}

export function useRegenerateRecoveryCodes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) =>
      postData('/users/me/2fa/recovery-codes', { code }, twoFactorRecoveryCodesResponseSchema, {
        skipMfaRedirect: true,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.twoFactor });
    },
  });
}

// ---- org SSO -----------------------------------------------------------------------------------

export function useSsoConnection(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.identity.sso(orgId),
    queryFn: () => getData(`/orgs/${enc(orgId)}/identity/sso`, ssoConnectionDtoSchema.nullable()),
    enabled: opts.enabled ?? true,
    retry: false,
  });
}

export function useUpsertSso(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpsertSsoConnectionInput) =>
      putData(`/orgs/${enc(orgId)}/identity/sso`, body, ssoConnectionDtoSchema),
    onSuccess: (dto) => {
      qc.setQueryData(queryKeys.identity.sso(orgId), dto);
    },
  });
}

export function useDeleteSso(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteData(`/orgs/${enc(orgId)}/identity/sso`),
    onSuccess: () => {
      qc.setQueryData(queryKeys.identity.sso(orgId), null);
    },
  });
}

export function useTestSso(orgId: string) {
  return useMutation({
    mutationFn: () => postData(`/orgs/${enc(orgId)}/identity/sso/test`, {}, ssoTestResultDtoSchema),
  });
}

// ---- verified domains --------------------------------------------------------------------------

export function useOrgDomains(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.identity.domains(orgId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/identity/domains`, orgDomainDtoSchema)).data,
    enabled: opts.enabled ?? true,
    retry: false,
  });
}

export function useAddOrgDomain(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateOrgDomainBody) =>
      createData(`/orgs/${enc(orgId)}/identity/domains`, body, orgDomainDtoSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.identity.domains(orgId) });
    },
  });
}

export function useVerifyOrgDomain(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      postData(`/orgs/${enc(orgId)}/identity/domains/${enc(id)}/verify`, {}, orgDomainDtoSchema),
    onSuccess: (dto) => {
      qc.setQueryData<OrgDomainDto[]>(queryKeys.identity.domains(orgId), (prev) =>
        (prev ?? []).map((d) => (d.id === dto.id ? dto : d)),
      );
    },
  });
}

export function useDeleteOrgDomain(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/identity/domains/${enc(id)}`),
    onSuccess: (_v, id) => {
      qc.setQueryData<OrgDomainDto[]>(queryKeys.identity.domains(orgId), (prev) =>
        (prev ?? []).filter((d) => d.id !== id),
      );
    },
  });
}

// ---- SCIM tokens -------------------------------------------------------------------------------

export function useScimTokens(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.identity.scimTokens(orgId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/identity/scim-tokens`, scimTokenDtoSchema)).data,
    enabled: opts.enabled ?? true,
    retry: false,
  });
}

export function useCreateScimToken(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateScimTokenBody) =>
      createData(`/orgs/${enc(orgId)}/identity/scim-tokens`, body, createScimTokenResponseSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.identity.scimTokens(orgId) });
    },
  });
}

export function useRevokeScimToken(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/identity/scim-tokens/${enc(id)}`),
    onSuccess: (_v, id) => {
      qc.setQueryData<ScimTokenDto[]>(queryKeys.identity.scimTokens(orgId), (prev) =>
        (prev ?? []).map((t) => (t.id === id ? { ...t, revokedAt: new Date().toISOString() } : t)),
      );
      void qc.invalidateQueries({ queryKey: queryKeys.identity.scimTokens(orgId) });
    },
  });
}

// ---- org security (IP allowlist, admin 2FA) -----------------------------------------------------

export function useOrgSecurity(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.identity.security(orgId),
    queryFn: () => getData(`/orgs/${enc(orgId)}/identity/security`, orgSecurityDtoSchema),
    enabled: opts.enabled ?? true,
    retry: false,
  });
}

export function useUpdateOrgSecurity(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateOrgSecurityBody) =>
      putData(`/orgs/${enc(orgId)}/identity/security`, body, orgSecurityDtoSchema),
    onSuccess: (dto) => {
      qc.setQueryData(queryKeys.identity.security(orgId), dto);
    },
  });
}
