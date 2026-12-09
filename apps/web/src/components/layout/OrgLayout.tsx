import type { ReactNode } from 'react';
import { Outlet } from 'react-router-dom';
import { IpBlockedScreen, SsoRequiredScreen } from '@/components/auth/AccessBlockedScreens';
import { FullPageError } from '@/components/errors/FullPageError';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { useOrg } from '@/hooks/useOrg';
import { ApiError } from '@/lib/errors';

/** `/orgs/:orgId` wrapper: loads the org (403 → not a member, 404 → not found). */
export function OrgLayout() {
  const { query, orgId } = useOrg();
  if (query.isPending) return <LoadingBlock label="Loading organization…" />;
  if (query.isError) {
    const code = ApiError.from(query.error).code;
    // Org-wide access rules (Phase 10): dedicated screens instead of a generic 403.
    if (code === 'LSE-ORG-010') return <IpBlockedScreen onRetry={() => void query.refetch()} />;
    if (code === 'LSE-AUTH-006') return <SsoRequiredScreen orgId={orgId} />;
    return <QueryError error={query.error} onRetry={() => void query.refetch()} />;
  }
  return <Outlet />;
}

/**
 * Admin-only page guard (UI affordance only — the server enforces roles on
 * every request and would answer LSE-ORG-002 anyway).
 */
export function RequireOrgAdmin({ children }: { children: ReactNode }) {
  const { org, isAdmin } = useOrg();
  if (!org) return null;
  if (!isAdmin) return <FullPageError error={ApiError.fromCode('LSE-ORG-002')} headingLevel="h2" />;
  return <>{children}</>;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
