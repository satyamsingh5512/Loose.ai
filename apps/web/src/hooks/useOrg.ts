import { isAdminRole, type Role } from '@loose/shared';
import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useOrgStore } from '@/stores/orgStore';
import { useOrgQuery } from './api/orgs';

/**
 * The organization in the current route (`/orgs/:orgId/...`). Role helpers are
 * for UI affordances only — the server is authoritative on every request.
 */
export function useOrg() {
  const { orgId } = useParams<{ orgId: string }>();
  const query = useOrgQuery(orgId);
  const setCurrentOrgId = useOrgStore((s) => s.setCurrentOrgId);
  const org = query.data;

  useEffect(() => {
    if (org?.id) setCurrentOrgId(org.id);
  }, [org?.id, setCurrentOrgId]);

  const role: Role | null = org?.role ?? null;
  return {
    orgId: orgId ?? '',
    org,
    role,
    isAdmin: isAdminRole(role),
    isOwner: role === 'OWNER',
    query,
  };
}

export type OrgContext = ReturnType<typeof useOrg>;
