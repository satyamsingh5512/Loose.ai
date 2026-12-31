import { useTranslation } from 'react-i18next';
import type { RouteObject } from 'react-router-dom';
import { RouteErrorPage } from '@/components/errors/ErrorBoundary';
import { NotFoundPage } from '@/components/errors/FullPageError';
import { AppLayout } from '@/components/layout/AppLayout';
import { RequireAuth, RootLayout } from '@/components/layout/AuthGuards';
import { OrgLayout, RequireOrgAdmin } from '@/components/layout/OrgLayout';
import { AuditTable } from '@/components/org/AuditTable';
import { PageHeader } from '@/components/layout/OrgLayout';
import { useOrg } from '@/hooks/useOrg';
import { AuthCallbackPage } from '@/pages/AuthCallbackPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { ErrorDocPage, ErrorDocsIndexPage } from '@/pages/docs/ErrorDocsPages';
import { ExtensionsPage } from '@/pages/ExtensionsPage';
import { InvitePage } from '@/pages/InvitePage';
import { LandingPage } from '@/pages/LandingPage';
import { NewOrgPage } from '@/pages/NewOrgPage';
import { OrgDataPage } from '@/pages/OrgDataPage';
import { OrgSecurityPage } from '@/pages/OrgSecurityPage';
import { OrgSettingsPage } from '@/pages/OrgSettingsPage';
import { OrgsPage } from '@/pages/OrgsPage';
import { PolicyPacksPage } from '@/pages/PolicyPacksPage';
import { ProjectSettingsPage } from '@/pages/ProjectSettingsPage';
import { ProjectSetupPage } from '@/pages/ProjectSetupPage';
import { SessionDetailPage } from '@/pages/SessionDetailPage';
import { SessionPage } from '@/pages/SessionPage';
import { SessionsPage } from '@/pages/SessionsPage';
import { TwoFactorPage } from '@/pages/TwoFactorPage';
import { SignInPage } from '@/pages/SignInPage';
import { UsagePage } from '@/pages/UsagePage';
import { UserSettingsPage } from '@/pages/UserSettingsPage';

function OrgAuditPage() {
  const { t } = useTranslation();
  const { orgId, org } = useOrg();
  return (
    <>
      <PageHeader title={t('audit.title')} description={org?.name} />
      <AuditTable orgId={orgId} />
    </>
  );
}

/** Every route from spec §12. */
export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      // ---- public ----
      { path: '/', element: <LandingPage /> },
      { path: '/signin', element: <SignInPage mode="signin" /> },
      { path: '/signup', element: <SignInPage mode="signup" /> },
      { path: '/auth/callback/:provider', element: <AuthCallbackPage /> },
      { path: '/auth/2fa', element: <TwoFactorPage /> },
      { path: '/invite/:token', element: <InvitePage /> },
      // Public error reference (spec §16.9), rendered from the shared catalog.
      { path: '/docs/errors', element: <ErrorDocsIndexPage /> },
      { path: '/docs/errors/:code', element: <ErrorDocPage /> },
      // ---- authenticated ----
      {
        element: <RequireAuth />,
        children: [
          { path: '/session/:sessionId', element: <SessionPage /> },
          {
            element: <AppLayout />,
            children: [
              { path: '/orgs', element: <OrgsPage /> },
              { path: '/orgs/new', element: <NewOrgPage /> },
              { path: '/settings', element: <UserSettingsPage /> },
              {
                path: '/orgs/:orgId',
                element: <OrgLayout />,
                children: [
                  { index: true, element: <DashboardPage /> },
                  {
                    path: 'projects/:projectId/settings',
                    element: (
                      <RequireOrgAdmin>
                        <ProjectSettingsPage />
                      </RequireOrgAdmin>
                    ),
                  },
                  {
                    path: 'projects/:projectId/setup',
                    element: (
                      <RequireOrgAdmin>
                        <ProjectSetupPage />
                      </RequireOrgAdmin>
                    ),
                  },
                  {
                    path: 'extensions',
                    element: <ExtensionsPage />,
                  },
                  { path: 'sessions', element: <SessionsPage /> },
                  { path: 'sessions/:id', element: <SessionDetailPage /> },
                  {
                    path: 'usage',
                    element: (
                      <RequireOrgAdmin>
                        <UsagePage />
                      </RequireOrgAdmin>
                    ),
                  },
                  {
                    path: 'audit',
                    element: (
                      <RequireOrgAdmin>
                        <OrgAuditPage />
                      </RequireOrgAdmin>
                    ),
                  },
                  {
                    path: 'settings',
                    element: (
                      <RequireOrgAdmin>
                        <OrgSettingsPage />
                      </RequireOrgAdmin>
                    ),
                  },
                  {
                    path: 'settings/security',
                    element: (
                      <RequireOrgAdmin>
                        <OrgSecurityPage />
                      </RequireOrgAdmin>
                    ),
                  },
                  {
                    path: 'settings/data',
                    element: (
                      <RequireOrgAdmin>
                        <OrgDataPage />
                      </RequireOrgAdmin>
                    ),
                  },
                  {
                    path: 'policy-packs',
                    element: (
                      <RequireOrgAdmin>
                        <PolicyPacksPage />
                      </RequireOrgAdmin>
                    ),
                  },
                ],
              },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
];
