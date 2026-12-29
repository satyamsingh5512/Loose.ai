/**
 * Memory hooks (spec §8.10): the organization layer (`/orgs/:orgId/memory`), the personal
 * layer (`/users/me/memory`) and the LOOSE.md draft generator
 * (`POST /orgs/:orgId/projects/:projectId/memory/generate`).
 *
 * Project memory itself lives in hooks/api/projects.ts; keys are local to this module.
 */
import { memoryDraftDtoSchema, memoryDtoSchema, type UpdateMemoryBody } from '@loose/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getData, postData, putData } from '@/lib/api';

const enc = encodeURIComponent;

export const memoryKeys = {
  org: (orgId: string) => ['orgs', orgId, 'memory'] as const,
  user: () => ['users', 'me', 'memory'] as const,
};

// ---- org memory --------------------------------------------------------------------

/** GET /orgs/:orgId/memory (members read, admins write). */
export function useOrgMemory(orgId: string) {
  return useQuery({
    queryKey: memoryKeys.org(orgId),
    queryFn: () => getData(`/orgs/${enc(orgId)}/memory`, memoryDtoSchema),
    enabled: Boolean(orgId),
  });
}

export function useUpdateOrgMemory(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMemoryBody) =>
      putData(`/orgs/${enc(orgId)}/memory`, body, memoryDtoSchema),
    onSuccess: (dto) => {
      qc.setQueryData(memoryKeys.org(orgId), dto);
    },
  });
}

// ---- personal memory ---------------------------------------------------------------

export function useUserMemory() {
  return useQuery({
    queryKey: memoryKeys.user(),
    queryFn: () => getData('/users/me/memory', memoryDtoSchema),
  });
}

export function useUpdateUserMemory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMemoryBody) => putData('/users/me/memory', body, memoryDtoSchema),
    onSuccess: (dto) => {
      qc.setQueryData(memoryKeys.user(), dto);
    },
  });
}

// ---- LOOSE.md draft ----------------------------------------------------------------

/** POST …/projects/:projectId/memory/generate — a draft for the admin to review (not saved). */
export function useGenerateProjectMemory(orgId: string, projectId: string) {
  return useMutation({
    mutationFn: () =>
      postData(
        `/orgs/${enc(orgId)}/projects/${enc(projectId)}/memory/generate`,
        {},
        memoryDraftDtoSchema,
      ),
  });
}
