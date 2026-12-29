/**
 * Extension REST hooks (spec §10.4.1, Phase 7): skills (+ versions, dry-run, GitHub
 * import), custom slash commands, MCP servers (+ catalog, connection test) and the
 * per-project enable/disable overrides.
 *
 * Query keys live here (not in lib/queryKeys.ts) because they are only used by the
 * extensions screens; every mutation invalidates the org's extension subtree.
 */
import {
  commandDtoSchema,
  hookDtoSchema,
  hookTestResultDtoSchema,
  HookEventSchema,
  HookFailModeSchema,
  hookHandlerSchema,
  mcpServerDtoSchema,
  mcpTestResultDtoSchema,
  McpTransportSchema,
  pluginDetailDtoSchema,
  pluginDtoSchema,
  pluginInstallDtoSchema,
  pluginValidationDtoSchema,
  pluginVersionDtoSchema,
  projectExtensionsDtoSchema,
  skillDetailDtoSchema,
  skillDryRunDtoSchema,
  skillDtoSchema,
  skillVersionDtoSchema,
  subagentDtoSchema,
  type CreateCommandBody,
  type CreateHookInput,
  type CreateMcpServerInput,
  type CreatePluginInput,
  type CreateSkillInput,
  type CreateSubagentInput,
  type HookRecipe,
  type HookTestBody,
  type ImportSkillBody,
  type InstallPluginInput,
  type McpCatalogEntry,
  type PublishPluginVersionBody,
  type SkillFile,
  type UpdateCommandBody,
  type UpdateHookBody,
  type UpdateMcpServerBody,
  type UpdatePluginInstallBody,
  type UpdateProjectExtensionsBody,
  type UpdateSkillBody,
  type UpdateSubagentBody,
} from '@loose/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { createData, deleteData, getData, getList, postData, putData, qs } from '@/lib/api';

const enc = encodeURIComponent;

/** TanStack Query keys for the extension screens. */
export const extensionKeys = {
  org: (orgId: string) => ['orgs', orgId, 'extensions'] as const,
  skills: (orgId: string, projectId?: string) =>
    ['orgs', orgId, 'extensions', 'skills', projectId ?? 'all'] as const,
  skill: (orgId: string, id: string) =>
    ['orgs', orgId, 'extensions', 'skills', 'detail', id] as const,
  skillVersions: (orgId: string, id: string) =>
    ['orgs', orgId, 'extensions', 'skills', 'detail', id, 'versions'] as const,
  commands: (orgId: string, projectId?: string) =>
    ['orgs', orgId, 'extensions', 'commands', projectId ?? 'all'] as const,
  mcpServers: (orgId: string, projectId?: string) =>
    ['orgs', orgId, 'extensions', 'mcp', projectId ?? 'all'] as const,
  mcpCatalog: (orgId: string) => ['orgs', orgId, 'extensions', 'mcp-catalog'] as const,
  subagents: (orgId: string, projectId?: string) =>
    ['orgs', orgId, 'extensions', 'subagents', projectId ?? 'all'] as const,
  hooks: (orgId: string, projectId?: string) =>
    ['orgs', orgId, 'extensions', 'hooks', projectId ?? 'all'] as const,
  hookRecipes: (orgId: string) => ['orgs', orgId, 'extensions', 'hook-recipes'] as const,
  plugins: (orgId: string, projectId?: string) =>
    ['orgs', orgId, 'extensions', 'plugins', projectId ?? 'all'] as const,
  plugin: (orgId: string, id: string) =>
    ['orgs', orgId, 'extensions', 'plugins', 'detail', id] as const,
  projectExtensions: (orgId: string, projectId: string) =>
    ['orgs', orgId, 'projects', projectId, 'extensions'] as const,
  myMcpServers: () => ['users', 'me', 'mcp-servers'] as const,
};

/** Invalidate every extension list of an org (lists are small and role filtered). */
function useInvalidateExtensions(orgId: string) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: extensionKeys.org(orgId) });
  };
}

// ---- skills ------------------------------------------------------------------------

export function useSkills(orgId: string, opts: { projectId?: string; enabled?: boolean } = {}) {
  const { projectId } = opts;
  return useQuery({
    queryKey: extensionKeys.skills(orgId, projectId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/skills${qs({ projectId })}`, skillDtoSchema)).data,
    enabled: Boolean(orgId) && (opts.enabled ?? true),
  });
}

/** GET /orgs/:orgId/skills/:id — the bundle files (built-ins included, read-only). */
export function useSkill(orgId: string, id: string | null) {
  return useQuery({
    queryKey: extensionKeys.skill(orgId, id ?? ''),
    queryFn: () => getData(`/orgs/${enc(orgId)}/skills/${enc(id ?? '')}`, skillDetailDtoSchema),
    enabled: Boolean(orgId) && Boolean(id),
  });
}

export function useSkillVersions(orgId: string, id: string | null) {
  return useQuery({
    queryKey: extensionKeys.skillVersions(orgId, id ?? ''),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/skills/${enc(id ?? '')}/versions`, skillVersionDtoSchema))
        .data,
    enabled: Boolean(orgId) && Boolean(id),
  });
}

export function useCreateSkill(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (body: CreateSkillInput) =>
      createData(`/orgs/${enc(orgId)}/skills`, body, skillDetailDtoSchema),
    onSuccess: invalidate,
  });
}

export function useUpdateSkill(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateSkillBody }) =>
      putData(`/orgs/${enc(orgId)}/skills/${enc(id)}`, body, skillDetailDtoSchema),
    onSuccess: invalidate,
  });
}

export function useDeleteSkill(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/skills/${enc(id)}`),
    onSuccess: invalidate,
  });
}

export function useImportSkill(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (body: ImportSkillBody) =>
      createData(`/orgs/${enc(orgId)}/skills/import`, body, skillDetailDtoSchema),
    onSuccess: invalidate,
  });
}

export function useRestoreSkillVersion(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      postData(
        `/orgs/${enc(orgId)}/skills/${enc(id)}/versions/${version}/restore`,
        {},
        skillDetailDtoSchema,
      ),
    onSuccess: invalidate,
  });
}

/** "Try this skill" on an unsaved bundle (POST /skills/dry-run). */
export function useDryRunSkill(orgId: string) {
  return useMutation({
    mutationFn: (files: SkillFile[]) =>
      postData(`/orgs/${enc(orgId)}/skills/dry-run`, { files }, skillDryRunDtoSchema),
  });
}

/** "Try this skill" on a saved skill (POST /skills/:id/dry-run). */
export function useDryRunSavedSkill(orgId: string) {
  return useMutation({
    mutationFn: (id: string) =>
      postData(`/orgs/${enc(orgId)}/skills/${enc(id)}/dry-run`, {}, skillDryRunDtoSchema),
  });
}

// ---- slash commands ----------------------------------------------------------------

export function useCommands(orgId: string, opts: { projectId?: string; enabled?: boolean } = {}) {
  const { projectId } = opts;
  return useQuery({
    queryKey: extensionKeys.commands(orgId, projectId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/commands${qs({ projectId })}`, commandDtoSchema)).data,
    enabled: Boolean(orgId) && (opts.enabled ?? true),
  });
}

export function useCreateCommand(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (body: CreateCommandBody) =>
      createData(`/orgs/${enc(orgId)}/commands`, body, commandDtoSchema),
    onSuccess: invalidate,
  });
}

export function useUpdateCommand(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateCommandBody }) =>
      putData(`/orgs/${enc(orgId)}/commands/${enc(id)}`, body, commandDtoSchema),
    onSuccess: invalidate,
  });
}

export function useDeleteCommand(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/commands/${enc(id)}`),
    onSuccess: invalidate,
  });
}

// ---- MCP servers -------------------------------------------------------------------

const mcpCredentialFieldSchema = z.object({
  key: z.string(),
  kind: z.enum(['env', 'header']),
  label: z.string(),
  prefix: z.string().optional(),
  required: z.boolean(),
  placeholder: z.string().optional(),
});

/** Curated catalog entry (`GET /orgs/:orgId/mcp-catalog`, mirrors `McpCatalogEntry`). */
const mcpCatalogEntrySchema: z.ZodType<McpCatalogEntry> = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  transport: McpTransportSchema,
  command: z.string().optional(),
  args: z.array(z.string()).optional(),
  url: z.string().optional(),
  credentials: z.array(mcpCredentialFieldSchema),
  approvalTools: z.array(z.string()).optional(),
  docsUrl: z.string(),
});

export function useMcpCatalog(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: extensionKeys.mcpCatalog(orgId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/mcp-catalog`, mcpCatalogEntrySchema)).data,
    enabled: Boolean(orgId) && (opts.enabled ?? true),
    staleTime: Infinity,
  });
}

export function useMcpServers(orgId: string, opts: { projectId?: string; enabled?: boolean } = {}) {
  const { projectId } = opts;
  return useQuery({
    queryKey: extensionKeys.mcpServers(orgId, projectId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/mcp-servers${qs({ projectId })}`, mcpServerDtoSchema))
        .data,
    enabled: Boolean(orgId) && (opts.enabled ?? true),
  });
}

export function useCreateMcpServer(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (body: CreateMcpServerInput) =>
      createData(`/orgs/${enc(orgId)}/mcp-servers`, body, mcpServerDtoSchema),
    onSuccess: invalidate,
  });
}

export function useUpdateMcpServer(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateMcpServerBody }) =>
      putData(`/orgs/${enc(orgId)}/mcp-servers/${enc(id)}`, body, mcpServerDtoSchema),
    onSuccess: invalidate,
  });
}

export function useDeleteMcpServer(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/mcp-servers/${enc(id)}`),
    onSuccess: invalidate,
  });
}

/** POST /orgs/:orgId/mcp-servers/:id/test — refreshes the stored last status. */
export function useTestMcpServer(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (id: string) =>
      postData(`/orgs/${enc(orgId)}/mcp-servers/${enc(id)}/test`, {}, mcpTestResultDtoSchema),
    onSuccess: invalidate,
  });
}

/** GET /users/me/mcp-servers — my personal connections across orgs. */
export function useMyMcpServers() {
  return useQuery({
    queryKey: extensionKeys.myMcpServers(),
    queryFn: async () => (await getList('/users/me/mcp-servers', mcpServerDtoSchema)).data,
  });
}

// ---- subagents (spec §8.8) ---------------------------------------------------------

export function useSubagents(orgId: string, opts: { projectId?: string; enabled?: boolean } = {}) {
  const { projectId } = opts;
  return useQuery({
    queryKey: extensionKeys.subagents(orgId, projectId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/subagents${qs({ projectId })}`, subagentDtoSchema)).data,
    enabled: Boolean(orgId) && (opts.enabled ?? true),
  });
}

export function useCreateSubagent(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (body: CreateSubagentInput) =>
      createData(`/orgs/${enc(orgId)}/subagents`, body, subagentDtoSchema),
    onSuccess: invalidate,
  });
}

export function useUpdateSubagent(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateSubagentBody }) =>
      putData(`/orgs/${enc(orgId)}/subagents/${enc(id)}`, body, subagentDtoSchema),
    onSuccess: invalidate,
  });
}

export function useDeleteSubagent(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/subagents/${enc(id)}`),
    onSuccess: invalidate,
  });
}

// ---- hooks (spec §8.9) -------------------------------------------------------------

/** `GET /orgs/:orgId/hooks/recipes` — the one-click presets from `HOOK_RECIPES`. */
const hookRecipeSchema: z.ZodType<HookRecipe> = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  event: HookEventSchema,
  matcher: z.string().optional(),
  handler: hookHandlerSchema,
  failMode: HookFailModeSchema.optional(),
  timeoutSec: z.number().optional(),
  requiredConfig: z.array(z.string()),
});

export function useHooks(orgId: string, opts: { projectId?: string; enabled?: boolean } = {}) {
  const { projectId } = opts;
  return useQuery({
    queryKey: extensionKeys.hooks(orgId, projectId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/hooks${qs({ projectId })}`, hookDtoSchema)).data,
    enabled: Boolean(orgId) && (opts.enabled ?? true),
  });
}

export function useHookRecipes(orgId: string, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: extensionKeys.hookRecipes(orgId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/hooks/recipes`, hookRecipeSchema)).data,
    enabled: Boolean(orgId) && (opts.enabled ?? true),
    staleTime: Infinity,
  });
}

export function useCreateHook(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (body: CreateHookInput) =>
      createData(`/orgs/${enc(orgId)}/hooks`, body, hookDtoSchema),
    onSuccess: invalidate,
  });
}

export function useUpdateHook(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateHookBody }) =>
      putData(`/orgs/${enc(orgId)}/hooks/${enc(id)}`, body, hookDtoSchema),
    onSuccess: invalidate,
  });
}

export function useDeleteHook(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/hooks/${enc(id)}`),
    onSuccess: invalidate,
  });
}

/** `POST /orgs/:orgId/hooks/:id/test` — run the hook against a sample payload. */
export function useTestHook(orgId: string) {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: HookTestBody }) =>
      postData(`/orgs/${enc(orgId)}/hooks/${enc(id)}/test`, body, hookTestResultDtoSchema),
  });
}

// ---- plugins (spec §8.16) ----------------------------------------------------------

export function usePlugins(orgId: string, opts: { projectId?: string; enabled?: boolean } = {}) {
  const { projectId } = opts;
  return useQuery({
    queryKey: extensionKeys.plugins(orgId, projectId),
    queryFn: async () =>
      (await getList(`/orgs/${enc(orgId)}/plugins${qs({ projectId })}`, pluginDtoSchema)).data,
    enabled: Boolean(orgId) && (opts.enabled ?? true),
  });
}

export function usePlugin(orgId: string, id: string | null) {
  return useQuery({
    queryKey: extensionKeys.plugin(orgId, id ?? ''),
    queryFn: () => getData(`/orgs/${enc(orgId)}/plugins/${enc(id ?? '')}`, pluginDetailDtoSchema),
    enabled: Boolean(orgId) && Boolean(id),
  });
}

export function useCreatePlugin(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (body: CreatePluginInput) =>
      createData(`/orgs/${enc(orgId)}/plugins`, body, pluginDtoSchema),
    onSuccess: invalidate,
  });
}

/** Dry-run a manifest before creating / publishing / installing it. */
export function useValidatePlugin(orgId: string) {
  return useMutation({
    mutationFn: ({ manifest, projectId }: { manifest: unknown; projectId?: string }) =>
      postData(
        `/orgs/${enc(orgId)}/plugins/validate`,
        { manifest, ...(projectId ? { projectId } : {}) },
        pluginValidationDtoSchema,
      ),
  });
}

export function usePublishPluginVersion(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: PublishPluginVersionBody }) =>
      createData(`/orgs/${enc(orgId)}/plugins/${enc(id)}/versions`, body, pluginVersionDtoSchema),
    onSuccess: invalidate,
  });
}

export function useDeletePlugin(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: (id: string) => deleteData(`/orgs/${enc(orgId)}/plugins/${enc(id)}`),
    onSuccess: invalidate,
  });
}

export function useInstallPlugin(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: InstallPluginInput }) =>
      createData(`/orgs/${enc(orgId)}/plugins/${enc(id)}/install`, body, pluginInstallDtoSchema),
    onSuccess: invalidate,
  });
}

/** Update, rollback or enable/disable an install (same endpoint). */
export function useUpdatePluginInstall(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdatePluginInstallBody }) =>
      putData(`/orgs/${enc(orgId)}/plugins/${enc(id)}/install`, body, pluginInstallDtoSchema),
    onSuccess: invalidate,
  });
}

export function useUninstallPlugin(orgId: string) {
  const invalidate = useInvalidateExtensions(orgId);
  return useMutation({
    mutationFn: ({ id, projectId }: { id: string; projectId: string }) =>
      deleteData(`/orgs/${enc(orgId)}/plugins/${enc(id)}/install${qs({ projectId })}`),
    onSuccess: invalidate,
  });
}

// ---- per-project overrides ---------------------------------------------------------

export function useProjectExtensions(orgId: string, projectId: string) {
  return useQuery({
    queryKey: extensionKeys.projectExtensions(orgId, projectId),
    queryFn: () =>
      getData(
        `/orgs/${enc(orgId)}/projects/${enc(projectId)}/extensions`,
        projectExtensionsDtoSchema,
      ),
    enabled: Boolean(orgId) && Boolean(projectId),
  });
}

export function useUpdateProjectExtensions(orgId: string, projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateProjectExtensionsBody) =>
      putData(
        `/orgs/${enc(orgId)}/projects/${enc(projectId)}/extensions`,
        body,
        projectExtensionsDtoSchema,
      ),
    onSuccess: (dto) => {
      qc.setQueryData(extensionKeys.projectExtensions(orgId, projectId), dto);
    },
  });
}
