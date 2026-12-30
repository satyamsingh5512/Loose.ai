import { apiKeyDtoSchema, orgDtoSchema } from '@loose/shared';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api as apiUrl, errorResponse, list, makeKey, makeOrg, ok } from '@/test/fixtures';
import { server } from '@/test/server';
import {
  createData,
  deleteData,
  filenameFromDisposition,
  getData,
  getFile,
  getList,
  postData,
  putData,
} from './api';
import { onUnauthorized } from './authEvents';
import { ApiError } from './errors';

type Captured = { method: string; headers: Headers };

function capture(
  method: 'post' | 'put' | 'delete' | 'get',
  path: string,
  body: JsonBodyType = { data: { ok: true } },
) {
  const seen: Captured[] = [];
  server.use(
    http[method](apiUrl(path), ({ request }) => {
      seen.push({ method: request.method, headers: request.headers });
      return HttpResponse.json(body);
    }),
  );
  return seen;
}

describe('api client', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends the CSRF cookie value as x-csrf-token on state-changing requests', async () => {
    document.cookie = 'loose_csrf=cookie-token; path=/';
    const posts = capture('post', '/auth/logout');
    const puts = capture('put', '/users/me', { data: {} });
    const dels = capture('delete', '/users/me/api-keys/k1');
    const gets = capture('get', '/users/me/api-keys', { data: [], nextCursor: null });

    await postData('/auth/logout', {});
    await putData('/users/me', { name: 'x' });
    await deleteData('/users/me/api-keys/k1');
    await getList('/users/me/api-keys');

    expect(posts[0]?.headers.get('x-csrf-token')).toBe('cookie-token');
    expect(puts[0]?.headers.get('x-csrf-token')).toBe('cookie-token');
    expect(dels[0]?.headers.get('x-csrf-token')).toBe('cookie-token');
    expect(gets[0]?.headers.get('x-csrf-token')).toBeNull();
  });

  it('fetches /auth/csrf first when the cookie is missing', async () => {
    let csrfCalls = 0;
    server.use(
      http.get(apiUrl('/auth/csrf'), () => {
        csrfCalls++;
        return ok({ csrfToken: 'from-endpoint' });
      }),
    );
    const posts = capture('post', '/auth/logout');
    await Promise.all([postData('/auth/logout', {}), postData('/auth/logout', {})]);
    expect(csrfCalls).toBe(1); // single-flight
    expect(posts.map((p) => p.headers.get('x-csrf-token'))).toEqual([
      'from-endpoint',
      'from-endpoint',
    ]);
  });

  it('refreshes the CSRF token and retries once on LSE-AUTH-002', async () => {
    document.cookie = 'loose_csrf=stale; path=/';
    let attempts = 0;
    server.use(
      http.get(apiUrl('/auth/csrf'), () => {
        document.cookie = 'loose_csrf=fresh; path=/';
        return ok({ csrfToken: 'fresh' });
      }),
      http.post(apiUrl('/orgs'), ({ request }) => {
        attempts++;
        if (request.headers.get('x-csrf-token') !== 'fresh') return errorResponse('LSE-AUTH-002');
        return ok(makeOrg());
      }),
    );
    const org = await postData('/orgs', { name: 'Acme' }, orgDtoSchema);
    expect(org.id).toBe('org_1');
    expect(attempts).toBe(2);
  });

  it('adds an Idempotency-Key to resource-creating POSTs only', async () => {
    document.cookie = 'loose_csrf=t; path=/';
    const creates = capture('post', '/users/me/api-keys', { data: makeKey() });
    const plain = capture('post', '/auth/logout');

    await createData('/users/me/api-keys', { key: 'x'.repeat(30) }, apiKeyDtoSchema);
    await createData('/users/me/api-keys', { key: 'x'.repeat(30) }, apiKeyDtoSchema, 'fixed-key');
    await postData('/auth/logout', {});

    const k1 = creates[0]?.headers.get('idempotency-key');
    expect(k1).toMatch(/^[0-9a-f-]{36}$/);
    expect(creates[1]?.headers.get('idempotency-key')).toBe('fixed-key');
    expect(plain[0]?.headers.get('idempotency-key')).toBeNull();
  });

  it('unwraps { data } and { data, nextCursor } envelopes and validates DTOs', async () => {
    server.use(
      http.get(apiUrl('/orgs/org_1'), () => ok({ ...makeOrg(), secretColumn: 'dropped' })),
      http.get(apiUrl('/orgs'), () => list([makeOrg()], 'cursor_2')),
    );
    const org = await getData('/orgs/org_1', orgDtoSchema);
    expect(org).toEqual(makeOrg());
    expect(org).not.toHaveProperty('secretColumn');
    const page = await getList('/orgs', orgDtoSchema);
    expect(page.data).toHaveLength(1);
    expect(page.nextCursor).toBe('cursor_2');
  });

  it('rejects with ApiError built from the error envelope', async () => {
    server.use(http.get(apiUrl('/orgs/x'), () => errorResponse('LSE-ORG-003')));
    const err = await getData('/orgs/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('LSE-ORG-003');
    expect((err as ApiError).requestId).toBe('req_test123');
  });

  it('reports unexpected response shapes as LSE-SYS-001', async () => {
    server.use(http.get(apiUrl('/orgs/x'), () => ok({ nope: true })));
    const err = await getData('/orgs/x', orgDtoSchema).catch((e: unknown) => e);
    expect((err as ApiError).code).toBe('LSE-SYS-001');
  });

  it('emits the global sign-in redirect on LSE-AUTH-001 unless skipAuthRedirect is set', async () => {
    const listener = vi.fn();
    const off = onUnauthorized(listener);
    server.use(http.get(apiUrl('/orgs'), () => errorResponse('LSE-AUTH-001')));
    await getList('/orgs').catch(() => undefined);
    expect(listener).toHaveBeenCalledTimes(1);
    await getList('/orgs', undefined, { skipAuthRedirect: true }).catch(() => undefined);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('downloads a file with the server-chosen filename', async () => {
    server.use(
      http.get(
        apiUrl('/export'),
        () =>
          new HttpResponse('a,b\n', {
            headers: { 'content-disposition': 'attachment; filename="audit-2026.csv"' },
          }),
      ),
    );
    const file = await getFile('/export', 'fallback.csv');
    expect(file.filename).toBe('audit-2026.csv');
    expect(file.blob.size).toBe(4);
    expect(filenameFromDisposition(undefined, 'fallback.csv')).toBe('fallback.csv');
    expect(filenameFromDisposition("attachment; filename*=UTF-8''r%C3%A9sum%C3%A9.csv", 'x')).toBe(
      'résumé.csv',
    );
  });

  it('turns a failed download (error body arrives as a blob) into a normal ApiError', async () => {
    server.use(http.get(apiUrl('/export'), () => errorResponse('LSE-VAL-002')));
    const err = await getFile('/export', 'x.csv').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('LSE-VAL-002');
    expect((err as ApiError).requestId).toBe('req_test123');
  });

  it('keeps a generic error when a failed download is not JSON (proxy page)', async () => {
    server.use(
      http.get(
        apiUrl('/export'),
        () => new HttpResponse('<html>bad gateway</html>', { status: 502 }),
      ),
    );
    const err = await getFile('/export', 'x.csv').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(502);
  });
});
