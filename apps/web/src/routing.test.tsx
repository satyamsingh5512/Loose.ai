import { defaultOrgPolicy } from '@loose/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { api, errorResponse, list, makeOrg, ok, signedInHandlers } from '@/test/fixtures';
import { server } from '@/test/server';
import { renderRoute } from '@/test/utils';
import { useOrgStore } from '@/stores/orgStore';

describe('401 handling', () => {
  it('redirects signed-out users to /signin with returnTo', async () => {
    server.use(
      http.get(api('/auth/csrf'), () => ok({ csrfToken: 'x' })),
      http.get(api('/auth/me'), () => errorResponse('LSE-AUTH-001')),
    );
    const { router } = renderRoute('/orgs/org_1/settings?tab=invites');
    await waitFor(() => expect(router.state.location.pathname).toBe('/signin'));
    expect(new URLSearchParams(router.state.location.search).get('returnTo')).toBe(
      '/orgs/org_1/settings?tab=invites',
    );
    expect(await screen.findByRole('link', { name: /continue with google/i })).toHaveAttribute(
      'href',
      '/api/v1/auth/google?returnTo=%2Forgs%2Forg_1%2Fsettings%3Ftab%3Dinvites',
    );
  });

  it('redirects when any API call returns LSE-AUTH-001 mid-session', async () => {
    server.use(...signedInHandlers());
    server.use(http.get(api('/orgs'), () => errorResponse('LSE-AUTH-001')));
    const { router } = renderRoute('/orgs');
    await waitFor(() => expect(router.state.location.pathname).toBe('/signin'));
    expect(new URLSearchParams(router.state.location.search).get('returnTo')).toBe('/orgs');
    expect(await screen.findByText(/your session ended/i)).toBeInTheDocument();
  });
});

describe('org access errors', () => {
  it('shows a full-page error for a non-member (LSE-ORG-001)', async () => {
    server.use(...signedInHandlers());
    server.use(http.get(api('/orgs/org_2'), () => errorResponse('LSE-ORG-001')));
    renderRoute('/orgs/org_2');
    expect(await screen.findByRole('heading', { name: 'Not a member' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /go to your organizations/i })).toHaveAttribute(
      'href',
      '/orgs',
    );
  });

  it('shows not found for an unknown org (LSE-ORG-003)', async () => {
    server.use(...signedInHandlers());
    renderRoute('/orgs/does_not_exist');
    expect(
      await screen.findByRole('heading', { name: 'Organization not found' }),
    ).toBeInTheDocument();
  });
});

describe('extensions route', () => {
  it('renders the real Extensions page (no placeholder) and links to it from the nav', async () => {
    server.use(...signedInHandlers());
    server.use(
      http.get(api('/orgs/:orgId/skills'), () => list([])),
      http.get(api('/orgs/:orgId/policy'), () => ok(defaultOrgPolicy())),
    );
    renderRoute('/orgs/org_1/extensions');

    expect(
      await screen.findByRole('heading', { name: 'Extensions', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Skills' })).toBeInTheDocument();
    expect(screen.queryByText(/isn't available yet/i)).toBeNull();

    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Extensions' })).toHaveAttribute(
      'href',
      '/orgs/org_1/extensions',
    );
  });
});

describe('root redirect', () => {
  it('sends users to their last organization', async () => {
    useOrgStore.setState({ currentOrgId: 'org_1' });
    server.use(...signedInHandlers());
    const { router } = renderRoute('/');
    await waitFor(() => expect(router.state.location.pathname).toBe('/orgs/org_1'));
  });

  it('falls back to /orgs with an empty state', async () => {
    server.use(...signedInHandlers());
    server.use(http.get(api('/orgs'), () => list([])));
    const { router } = renderRoute('/');
    await waitFor(() => expect(router.state.location.pathname).toBe('/orgs'));
    expect(await screen.findByText(/not in any organization yet/i)).toBeInTheDocument();
  });
});

describe('create organization', () => {
  it('suggests a slug, creates the org with an Idempotency-Key and moves to the GitHub step', async () => {
    let headers: Headers | undefined;
    let body: unknown;
    server.use(...signedInHandlers());
    server.use(
      http.post(api('/orgs'), async ({ request }) => {
        headers = request.headers;
        body = await request.json();
        return ok(makeOrg({ id: 'org_new', name: 'Acme Labs', slug: 'acme-labs' }));
      }),
    );
    const { router } = renderRoute('/orgs/new');
    await userEvent.type(await screen.findByLabelText(/organization name/i), 'Acme Labs');
    expect(screen.getByLabelText(/url name/i)).toHaveValue('acme-labs');
    await userEvent.click(screen.getByRole('button', { name: /create organization/i }));
    await waitFor(() => expect(router.state.location.search).toContain('step=github'));
    expect(body).toEqual({ name: 'Acme Labs', slug: 'acme-labs' });
    expect(headers?.get('idempotency-key')).toBeTruthy();
    expect(headers?.get('x-csrf-token')).toBe('csrf-test');
    expect(await screen.findByText(/github is connected/i)).toBeInTheDocument();
  });
});

describe('public landing page', () => {
  it('shows the marketing page to signed-out visitors', async () => {
    server.use(
      http.get(api('/auth/csrf'), () => ok({ csrfToken: 'x' })),
      http.get(api('/auth/me'), () => errorResponse('LSE-AUTH-001')),
    );
    const { router } = renderRoute('/');
    expect(
      await screen.findByRole('heading', { name: /describe the change/i }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    const ctas = screen.getAllByRole('link', { name: /create a workspace/i });
    expect(ctas.length).toBeGreaterThan(0);
    for (const cta of ctas) expect(cta).toHaveAttribute('href', '/signup');
  });
});
