/** TanStack Query key factory — one place for every server-state key. */
export const queryKeys = {
  me: ['auth', 'me'] as const,
  apiKeys: ['users', 'me', 'api-keys'] as const,
  tokens: ['users', 'me', 'tokens'] as const,
  orgs: {
    all: ['orgs'] as const,
    list: () => ['orgs', 'list'] as const,
    detail: (orgId: string) => ['orgs', orgId] as const,
    members: (orgId: string) => ['orgs', orgId, 'members'] as const,
    invites: (orgId: string) => ['orgs', orgId, 'invites'] as const,
    policy: (orgId: string) => ['orgs', orgId, 'policy'] as const,
    audit: (orgId: string, action?: string) => ['orgs', orgId, 'audit', action ?? 'all'] as const,
    projects: (orgId: string) => ['orgs', orgId, 'projects'] as const,
    project: (orgId: string, projectId: string) => ['orgs', orgId, 'projects', projectId] as const,
    projectMemory: (orgId: string, projectId: string) =>
      ['orgs', orgId, 'projects', projectId, 'memory'] as const,
    templateStatus: (orgId: string, projectId: string) =>
      ['orgs', orgId, 'projects', projectId, 'template-status'] as const,
    activeSessions: (orgId: string, projectId: string) =>
      ['orgs', orgId, 'projects', projectId, 'active-sessions'] as const,
    sessions: (orgId: string, filters: Record<string, string | undefined> = {}) =>
      ['orgs', orgId, 'sessions', filters] as const,
    usage: (orgId: string, from: string, to: string) => ['orgs', orgId, 'usage', from, to] as const,
  },
  sessions: {
    detail: (id: string) => ['sessions', id] as const,
    messages: (id: string) => ['sessions', id, 'messages'] as const,
    artifacts: (id: string) => ['sessions', id, 'artifacts'] as const,
    diff: (id: string) => ['sessions', id, 'diff'] as const,
    checkpoints: (id: string) => ['sessions', id, 'checkpoints'] as const,
    /** Palette entries depend on the viewer's mode (the server filters them). */
    commands: (id: string, mode: string) => ['sessions', id, 'commands', mode] as const,
    notes: (id: string) => ['sessions', id, 'notes'] as const,
    collaborators: (id: string) => ['sessions', id, 'collaborators'] as const,
  },
  twoFactor: ['users', 'me', '2fa'] as const,
  privacy: {
    exports: ['users', 'me', 'privacy', 'exports'] as const,
    deletion: ['users', 'me', 'privacy', 'deletion'] as const,
  },
  featureFlags: (orgId?: string) => ['feature-flags', orgId ?? 'global'] as const,
  ssoDiscover: (email: string) => ['auth', 'sso-discover', email] as const,
  identity: {
    sso: (orgId: string) => ['orgs', orgId, 'identity', 'sso'] as const,
    domains: (orgId: string) => ['orgs', orgId, 'identity', 'domains'] as const,
    scimTokens: (orgId: string) => ['orgs', orgId, 'identity', 'scim-tokens'] as const,
    security: (orgId: string) => ['orgs', orgId, 'identity', 'security'] as const,
  },
  governance: {
    retention: (orgId: string) => ['orgs', orgId, 'retention'] as const,
    exports: (orgId: string) => ['orgs', orgId, 'data-exports'] as const,
    deletion: (orgId: string) => ['orgs', orgId, 'deletion'] as const,
    audit: (orgId: string, filters: Record<string, string | undefined>) =>
      ['orgs', orgId, 'audit-log', filters] as const,
    policyPacks: (orgId: string) => ['orgs', orgId, 'policy-packs'] as const,
  },
  invitePreview: (token: string) => ['invites', 'preview', token] as const,
  github: {
    repos: (q: string) => ['github', 'repos', q] as const,
    repo: (fullName: string) => ['github', 'repo', fullName] as const,
  },
};
