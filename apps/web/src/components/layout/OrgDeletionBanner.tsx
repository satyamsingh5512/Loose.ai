import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useOrgQuery } from '@/hooks/api/orgs';
import { formatDateTime } from '@/lib/utils';

/** Org-wide notice while the organization in the route is inside its deletion grace period. */
export function OrgDeletionBanner({ orgId }: { orgId: string | null }) {
  const { t } = useTranslation();
  const { data: org } = useOrgQuery(orgId ?? undefined);
  if (!orgId || !org?.deletionScheduledAt) return null;
  return (
    <Alert variant="warning" role="status" className="mb-4" data-testid="org-deletion-banner">
      <AlertDescription>
        <p>
          {t('deletion.orgBanner', {
            name: org.name,
            when: formatDateTime(org.deletionScheduledAt),
          })}{' '}
          {org.role === 'OWNER' ? (
            <Link className="font-medium underline" to={`/orgs/${orgId}/settings/data`}>
              {t('deletion.orgBannerAction')}
            </Link>
          ) : null}
        </p>
      </AlertDescription>
    </Alert>
  );
}
