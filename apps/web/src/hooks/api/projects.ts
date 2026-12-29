import {
  githubRepoDtoSchema,
  projectDtoSchema,
  projectMemoryDtoSchema,
  type CreateProjectInput,
  type ProjectDto,
  type UpdateProjectBody,
  type UpdateProjectMemoryBody,
} from '@loose/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createData, deleteData, getData, getList, putData, qs } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

const enc = encodeURIComponent;

// ---- GitHub ----------------------------------------------------------------------

/** GET /github/repos — cursor is the GitHub page number. */
export function useGithubRepos(q: string, opts: { enabled?: boolean } = {}) {
  return useInfiniteQuery({
    queryKey: queryKeys.github.repos(q),
    queryFn: ({ pageParam }) =>
      getList(`/github/repos${qs({ cursor: pageParam, limit: 30, q })}`, githubRepoDtoSchema),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: opts.enabled ?? true,
    retry: false,
  });
}

// ---- projects --------------------------------------------------------------------

export function useProjects(orgId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.orgs.projects(orgId ?? ''),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId ?? '')}/projects${qs({ limit: 100 })}`, projectDtoSchema))
        .data,
    enabled: Boolean(orgId),
  });
}

export function useProject(orgId: string, projectId: string) {
  return useQuery({
    queryKey: queryKeys.orgs.project(orgId, projectId),
    queryFn: () => getData(`/orgs/${enc(orgId)}/projects/${enc(projectId)}`, projectDtoSchema),
  });
}

export function useCreateProject(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateProjectInput) =>
      createData(`/orgs/${enc(orgId)}/projects`, body, projectDtoSchema),
    onSuccess: (project) => {
      qc.setQueryData(queryKeys.orgs.project(orgId, project.id), project);
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.projects(orgId), exact: true });
    },
  });
}

export function useUpdateProject(orgId: string, projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateProjectBody) =>
      putData(`/orgs/${enc(orgId)}/projects/${enc(projectId)}`, body, projectDtoSchema),
    onSuccess: (project) => {
      qc.setQueryData(queryKeys.orgs.project(orgId, projectId), project);
      qc.setQueryData<ProjectDto[]>(queryKeys.orgs.projects(orgId), (prev) =>
        prev?.map((p) => (p.id === project.id ? project : p)),
      );
    },
  });
}

export function useDeleteProject(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (projectId: string) => deleteData(`/orgs/${enc(orgId)}/projects/${enc(projectId)}`),
    onSuccess: (_v, projectId) => {
      qc.setQueryData<ProjectDto[]>(queryKeys.orgs.projects(orgId), (prev) =>
        prev?.filter((p) => p.id !== projectId),
      );
      qc.removeQueries({ queryKey: queryKeys.orgs.project(orgId, projectId) });
    },
  });
}

export function useProjectMemory(orgId: string, projectId: string) {
  return useQuery({
    queryKey: queryKeys.orgs.projectMemory(orgId, projectId),
    queryFn: () =>
      getData(`/orgs/${enc(orgId)}/projects/${enc(projectId)}/memory`, projectMemoryDtoSchema),
  });
}

export function useUpdateProjectMemory(orgId: string, projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateProjectMemoryBody) =>
      putData(
        `/orgs/${enc(orgId)}/projects/${enc(projectId)}/memory`,
        body,
        projectMemoryDtoSchema,
      ),
    onSuccess: (memory) => {
      qc.setQueryData(queryKeys.orgs.projectMemory(orgId, projectId), memory);
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.project(orgId, projectId) });
    },
  });
}
