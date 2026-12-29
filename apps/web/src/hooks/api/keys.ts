import {
  apiKeyDtoSchema,
  apiTokenDtoSchema,
  createApiTokenResponseSchema,
  type ApiKeyDto,
  type CreateApiKeyInput,
  type CreateApiTokenBody,
} from '@loose/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createData, deleteData, getList, postData } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

// ---- BYOK API keys -------------------------------------------------------------------

export function useApiKeys() {
  return useQuery({
    queryKey: queryKeys.apiKeys,
    queryFn: async () => (await getList('/users/me/api-keys', apiKeyDtoSchema)).data,
  });
}

/** POST /users/me/api-keys — the server validates the key live before saving. */
export function useAddApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateApiKeyInput) =>
      createData('/users/me/api-keys', body, apiKeyDtoSchema),
    onSuccess: (key) => {
      qc.setQueryData<ApiKeyDto[]>(queryKeys.apiKeys, (prev) => [
        key,
        ...(prev ?? []).filter((k) => k.id !== key.id),
      ]);
      void qc.invalidateQueries({ queryKey: queryKeys.apiKeys });
    },
  });
}

export function useRevalidateApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      postData(`/users/me/api-keys/${encodeURIComponent(id)}/revalidate`, {}, apiKeyDtoSchema),
    onSuccess: (key) => {
      qc.setQueryData<ApiKeyDto[]>(queryKeys.apiKeys, (prev) =>
        (prev ?? []).map((k) => (k.id === key.id ? key : k)),
      );
    },
    // A failed revalidation (e.g. LSE-KEY-003) marks the key INVALID server-side.
    onError: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.apiKeys });
    },
  });
}

export function useDeleteApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteData(`/users/me/api-keys/${encodeURIComponent(id)}`),
    onSuccess: (_v, id) => {
      qc.setQueryData<ApiKeyDto[]>(queryKeys.apiKeys, (prev) =>
        (prev ?? []).filter((k) => k.id !== id),
      );
    },
  });
}

// ---- personal API tokens ------------------------------------------------------------

export function useApiTokens() {
  return useQuery({
    queryKey: queryKeys.tokens,
    queryFn: async () => (await getList('/users/me/tokens', apiTokenDtoSchema)).data,
  });
}

/** Returns the raw token ONCE. Callers must not cache it beyond the reveal dialog. */
export function useCreateApiToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateApiTokenBody) =>
      createData('/users/me/tokens', body, createApiTokenResponseSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.tokens });
    },
  });
}

export function useDeleteApiToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteData(`/users/me/tokens/${encodeURIComponent(id)}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.tokens });
    },
  });
}
