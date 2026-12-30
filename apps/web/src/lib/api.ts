/**
 * HTTP client for the loose.ai REST API (base `/api/v1`, spec §10).
 *
 * - Cookie auth (`withCredentials`); the Vite dev proxy keeps it same-origin.
 * - CSRF double-submit: every state-changing request sends `x-csrf-token` equal
 *   to the readable `loose_csrf` cookie (fetched from GET /auth/csrf if absent).
 * - Resource-creating POSTs send an `Idempotency-Key` (opt-in per request).
 * - Success envelopes `{ data }` / `{ data, nextCursor }` are unwrapped by the
 *   typed helpers; error envelopes become `ApiError` (lib/errors.ts).
 * - LSE-AUTH-001 anywhere triggers the global sign-in redirect.
 */
import {
  API_PREFIX,
  CSRF_COOKIE,
  CSRF_HEADER,
  IDEMPOTENCY_HEADER,
  type ApiList,
} from '@loose/shared';
import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import type { z } from 'zod';
import { emitMfaRequired, emitUnauthorized } from './authEvents';
import { ApiError } from './errors';
import { newIdempotencyKey, readCookie } from './utils';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** `true` = generate a fresh key; a string = use it (stable across retries of one action). */
    idempotencyKey?: string | boolean;
    /** Don't trigger the global sign-in redirect on LSE-AUTH-001 (e.g. `/auth/me` on public pages). */
    skipAuthRedirect?: boolean;
    /** Don't redirect to the 2FA challenge on LSE-AUTH-012 (the caller renders it itself). */
    skipMfaRedirect?: boolean;
    /** Internal: request was already retried after refreshing the CSRF token. */
    _csrfRetried?: boolean;
  }
}

const STATE_CHANGING = new Set(['post', 'put', 'patch', 'delete']);

export const api = axios.create({
  baseURL: API_PREFIX,
  withCredentials: true,
  timeout: 30_000,
  headers: { Accept: 'application/json' },
});

// ---- CSRF -----------------------------------------------------------------------

/** Fallback when the cookie can't be read (e.g. tests, unusual browser settings). */
let csrfTokenFromBody: string | null = null;
let csrfInFlight: Promise<string | null> | null = null;

function extractCsrfFromBody(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const data = (body as { data?: unknown }).data;
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const v = d.csrfToken ?? d.token ?? d.csrf;
  return typeof v === 'string' && v.length > 0 ? v : null;
}

/** GET /auth/csrf (single-flight) — sets the `loose_csrf` cookie. */
export function refreshCsrfToken(): Promise<string | null> {
  csrfInFlight ??= api
    .get('/auth/csrf', { skipAuthRedirect: true })
    .then((res) => {
      csrfTokenFromBody = extractCsrfFromBody(res.data);
      return readCookie(CSRF_COOKIE) ?? csrfTokenFromBody;
    })
    .catch(() => readCookie(CSRF_COOKIE) ?? csrfTokenFromBody)
    .finally(() => {
      csrfInFlight = null;
    });
  return csrfInFlight;
}

/** Make sure a CSRF cookie exists (called once on boot). */
export async function ensureCsrfToken(): Promise<string | null> {
  return readCookie(CSRF_COOKIE) ?? csrfTokenFromBody ?? refreshCsrfToken();
}

export function resetCsrfStateForTests(): void {
  csrfTokenFromBody = null;
  csrfInFlight = null;
}

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const method = (config.method ?? 'get').toLowerCase();
  if (STATE_CHANGING.has(method)) {
    const token = await ensureCsrfToken();
    if (token) config.headers.set(CSRF_HEADER, token);
  }
  if (config.idempotencyKey) {
    const key = config.idempotencyKey === true ? newIdempotencyKey() : config.idempotencyKey;
    config.headers.set(IDEMPOTENCY_HEADER, key);
    // Freeze the key so an automatic retry of this request reuses it.
    config.idempotencyKey = key;
  }
  return config;
});

/**
 * Requests made with `responseType: 'blob'` (file downloads) get their *error* bodies as blobs
 * too. Read the JSON envelope back out so the failure is a normal `ApiError`. Duck-typed rather
 * than `instanceof Blob`: the Blob class differs across realms (jsdom, workers).
 */
async function unwrapBlobErrorBody(err: unknown): Promise<void> {
  if (!axios.isAxiosError(err) || !err.response) return;
  const body: unknown = err.response.data;
  if (!isBlobLike(body)) return;
  try {
    err.response.data = JSON.parse(await readBlobText(body));
  } catch {
    /* not JSON (proxy error page): leave as is */
  }
}

function isBlobLike(v: unknown): v is Blob {
  return (
    Boolean(v) &&
    typeof v === 'object' &&
    typeof (v as { size?: unknown }).size === 'number' &&
    'type' in (v as object)
  );
}

/** `Blob.text()` where it exists, `FileReader` otherwise (older engines, jsdom). */
function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the response'));
    reader.readAsText(blob);
  });
}

api.interceptors.response.use(
  (res) => res,
  async (err: unknown) => {
    await unwrapBlobErrorBody(err);
    const apiError = ApiError.from(err);
    const config = axios.isAxiosError(err) ? err.config : undefined;

    // Stale/missing CSRF cookie: refresh once and replay.
    if (
      apiError.code === 'LSE-AUTH-002' &&
      config &&
      !config._csrfRetried &&
      STATE_CHANGING.has((config.method ?? '').toLowerCase())
    ) {
      config._csrfRetried = true;
      csrfTokenFromBody = null;
      await refreshCsrfToken();
      return api.request(config);
    }

    if (apiError.code === 'LSE-AUTH-001' && !config?.skipAuthRedirect) {
      emitUnauthorized();
    }
    // Two-step verification required: send the user to the challenge / enrollment screen.
    // The 2FA endpoints themselves are exempt (a wrong code is a form error, not a redirect).
    if (apiError.code === 'LSE-AUTH-012' && !config?.skipMfaRedirect && !is2faUrl(config?.url)) {
      emitMfaRequired();
    }
    throw apiError;
  },
);

function is2faUrl(url: string | undefined): boolean {
  return Boolean(url && /(?:^|\/)(?:users\/me\/2fa|auth\/2fa)(?:\/|\?|$)/.test(url));
}

// ---- typed helpers ------------------------------------------------------------------

function parseWith<T>(schema: z.ZodType<T> | undefined, value: unknown, url: string): T {
  if (!schema) return value as T;
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  throw ApiError.fromCode('LSE-SYS-001', {
    devMessage: `Unexpected response shape from ${url}: ${r.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ')}`,
  });
}

function unwrap(body: unknown): unknown {
  if (body && typeof body === 'object' && 'data' in body) return (body as { data: unknown }).data;
  return undefined;
}

export async function getData<T>(
  url: string,
  schema?: z.ZodType<T>,
  config?: AxiosRequestConfig,
): Promise<T> {
  const res = await api.get(url, config);
  return parseWith(schema, unwrap(res.data), url);
}

export async function getList<T>(
  url: string,
  schema?: z.ZodType<T>,
  config?: AxiosRequestConfig,
): Promise<ApiList<T>> {
  const res = await api.get(url, config);
  const body = (res.data ?? {}) as { data?: unknown; nextCursor?: unknown };
  const items = Array.isArray(body.data) ? body.data : [];
  return {
    data: items.map((item) => parseWith(schema, item, url)),
    nextCursor: typeof body.nextCursor === 'string' && body.nextCursor ? body.nextCursor : null,
  };
}

export async function postData<T>(
  url: string,
  body?: unknown,
  schema?: z.ZodType<T>,
  config?: AxiosRequestConfig,
): Promise<T> {
  const res = await api.post(url, body, config);
  return parseWith(schema, unwrap(res.data), url);
}

/** POST that creates a resource — always sends an Idempotency-Key. */
export function createData<T>(
  url: string,
  body: unknown,
  schema?: z.ZodType<T>,
  idempotencyKey: string = newIdempotencyKey(),
): Promise<T> {
  return postData(url, body, schema, { idempotencyKey });
}

export async function putData<T>(
  url: string,
  body: unknown,
  schema?: z.ZodType<T>,
  config?: AxiosRequestConfig,
): Promise<T> {
  const res = await api.put(url, body, config);
  return parseWith(schema, unwrap(res.data), url);
}

export async function deleteData(url: string, config?: AxiosRequestConfig): Promise<void> {
  await api.delete(url, config);
}

/** Build a query string, dropping empty values. */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/** URL to start an OAuth flow (full-page navigation, not XHR). */
export function oauthStartUrl(
  provider: 'google' | 'github',
  opts: { returnTo?: string; link?: boolean } = {},
): string {
  return `${API_PREFIX}/auth/${provider}${qs({
    returnTo: opts.returnTo && opts.returnTo !== '/' ? opts.returnTo : undefined,
    link: opts.link ? '1' : undefined,
  })}`;
}

/** URL that starts an org SSO sign-in (full-page navigation, not XHR). */
export function ssoStartUrl(orgSlug: string, opts: { returnTo?: string } = {}): string {
  return `${API_PREFIX}/auth/sso/${encodeURIComponent(orgSlug)}/start${qs({
    returnTo: opts.returnTo && opts.returnTo !== '/' ? opts.returnTo : undefined,
  })}`;
}

export interface DownloadedFile {
  blob: Blob;
  filename: string;
}

/** `filename="x.csv"` (or RFC 5987 `filename*=`) from a Content-Disposition header. */
export function filenameFromDisposition(header: string | undefined, fallback: string): string {
  if (!header) return fallback;
  const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''));
    } catch {
      /* fall through */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain?.[1] ? plain[1].trim() : fallback;
}

/**
 * GET a file (e.g. an audit-log export). Errors arrive as blobs; the response interceptor
 * re-parses the envelope so callers see a normal `ApiError`.
 */
export async function getFile(
  url: string,
  fallbackName: string,
  config: AxiosRequestConfig = {},
): Promise<DownloadedFile> {
  try {
    const res = await api.get<Blob>(url, { ...config, responseType: 'blob' });
    const disposition = (res.headers as Record<string, unknown>)['content-disposition'];
    return {
      blob: res.data,
      filename: filenameFromDisposition(
        typeof disposition === 'string' ? disposition : undefined,
        fallbackName,
      ),
    };
  } catch (err) {
    // The response interceptor already turned error bodies (even blob ones) into an ApiError.
    throw ApiError.from(err);
  }
}

/** Hand a downloaded file to the browser (anchor click with an object URL). */
export function saveFile(file: DownloadedFile): void {
  const url = URL.createObjectURL(file.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
