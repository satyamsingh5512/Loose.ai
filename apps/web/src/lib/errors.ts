/**
 * Central client-side error model (spec §16.6). Every failure the UI handles is
 * an `ApiError`, built from the server's error envelope (§16.2) or synthesized
 * for network failures / non-envelope responses, so the UI can present all
 * errors uniformly — keyed by error code.
 */
import {
  ERROR_DOCS_BASE_URL,
  errorDocsUrl,
  errorEnvelopeSchema,
  getErrorDefinition,
  type ErrorBody,
  type FieldErrors,
} from '@loose/shared';
import { isAxiosError } from 'axios';

export type ErrorPresentation = 'inline' | 'toast' | 'banner' | 'page';

export interface ApiErrorAction {
  type: 'link' | 'retry' | 'navigate';
  label: string;
  href?: string;
}

/** Synthetic code used when the request never got a response (offline, DNS, CORS, timeout). */
export const NETWORK_ERROR_CODE = 'LSE-SYS-005';

export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly code: string;
  readonly status: number;
  readonly title: string;
  readonly userMessage: string;
  readonly devMessage: string | undefined;
  readonly retryable: boolean;
  readonly recoverable: boolean;
  readonly action: ApiErrorAction | undefined;
  readonly requestId: string;
  readonly docs: string;
  readonly fields: FieldErrors | undefined;
  /** True when no HTTP response was received. */
  readonly isNetworkError: boolean;
  /** Seconds from the `Retry-After` response header (rate limits, 2FA lockout), when present. */
  readonly retryAfterSec: number | undefined;

  constructor(body: ErrorBody, opts: { isNetworkError?: boolean; retryAfterSec?: number } = {}) {
    super(body.userMessage);
    this.code = body.code;
    this.status = body.status;
    this.title = body.title;
    this.userMessage = body.userMessage;
    this.devMessage = body.devMessage;
    this.retryable = body.retryable;
    this.recoverable = body.recoverable;
    this.action = body.action;
    this.requestId = body.requestId;
    this.docs = body.docs;
    this.fields = body.fields;
    this.isNetworkError = opts.isNetworkError ?? false;
    this.retryAfterSec = opts.retryAfterSec;
  }

  get domain(): string {
    return this.code.split('-')[1] ?? 'SYS';
  }

  /** First message for a field path (e.g. `key`, `portMap.0.port`). */
  fieldError(path: string): string | undefined {
    return this.fields?.[path]?.[0];
  }

  /** Build from a parsed `{ error: {...} }` envelope (or its `error` body). */
  static fromEnvelope(envelope: unknown, opts: { retryAfterSec?: number } = {}): ApiError | null {
    const parsed = errorEnvelopeSchema.safeParse(envelope);
    if (parsed.success) return new ApiError(parsed.data.error, opts);
    return null;
  }

  /** Build an error for a catalog code (used for synthetic/client-side errors). */
  static fromCode(
    code: string,
    overrides: Partial<ErrorBody> = {},
    opts: { isNetworkError?: boolean } = {},
  ): ApiError {
    const def = getErrorDefinition(code);
    const body: ErrorBody = {
      code,
      status: def?.httpStatus ?? 500,
      title: def?.title ?? 'Something went wrong',
      userMessage: def?.userMessage ?? 'Something went wrong. Please try again.',
      retryable: def?.retryable ?? false,
      recoverable: def?.recoverable ?? true,
      requestId: 'client',
      docs: def ? errorDocsUrl(code) : ERROR_DOCS_BASE_URL,
      ...(def?.action ? { action: { ...def.action } } : {}),
      ...overrides,
    };
    return new ApiError(body, opts);
  }

  static networkError(devMessage?: string): ApiError {
    return ApiError.fromCode(
      NETWORK_ERROR_CODE,
      {
        status: 0,
        title: "Can't reach loose.ai",
        userMessage: "We couldn't reach loose.ai. Check your connection and try again.",
        retryable: true,
        ...(devMessage ? { devMessage } : {}),
      },
      { isNetworkError: true },
    );
  }

  /** Normalize anything thrown (axios error, envelope, Error) into an ApiError. */
  static from(err: unknown): ApiError {
    if (err instanceof ApiError) return err;
    if (isAxiosError(err)) {
      const res = err.response;
      if (!res) return ApiError.networkError(err.code ?? err.message);
      const retryAfterSec = parseRetryAfter(headerValue(res.headers, 'retry-after'));
      const fromEnv = ApiError.fromEnvelope(
        res.data,
        retryAfterSec === undefined ? {} : { retryAfterSec },
      );
      if (fromEnv) return fromEnv;
      const requestId = headerValue(res.headers, 'x-request-id') ?? 'unknown';
      // Non-envelope response (proxy error page, server down, ...).
      if (res.status === 404) return ApiError.fromCode('LSE-NF-001', { requestId });
      if (res.status === 401) return ApiError.fromCode('LSE-AUTH-001', { requestId });
      if (res.status === 429) return ApiError.fromCode('LSE-RATE-001', { requestId });
      if (res.status === 502 || res.status === 503 || res.status === 504) {
        return ApiError.fromCode('LSE-SYS-003', { requestId, status: res.status });
      }
      return ApiError.fromCode('LSE-SYS-001', { requestId, status: res.status || 500 });
    }
    const fromEnv = ApiError.fromEnvelope(err);
    if (fromEnv) return fromEnv;
    return ApiError.fromCode('LSE-SYS-001', {
      devMessage: err instanceof Error ? err.message : String(err),
    });
  }
}

/** `Retry-After` as whole seconds (delta-seconds form only; HTTP-dates are ignored). */
export function parseRetryAfter(value: string | undefined): number | undefined {
  if (!value || !/^\d{1,6}$/.test(value.trim())) return undefined;
  return Number(value.trim());
}

function headerValue(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== 'object') return undefined;
  const h = headers as Record<string, unknown> & { get?: (n: string) => unknown };
  const v = typeof h.get === 'function' ? h.get(name) : h[name];
  return typeof v === 'string' ? v : undefined;
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}

/** Session-level problems the user must act on → banner (spec §16.6). */
const BANNER_CODES = new Set(['LSE-AGT-003', 'LSE-KEY-012']);
/** Domains whose errors are always banners, even when retryable (sandbox down, billing). */
const ALWAYS_BANNER_DOMAINS = new Set(['SBX', 'BILL']);

/**
 * Decide how an error is shown (spec §16.6):
 * - validation (VAL)                               → inline field errors
 * - maintenance (SYS-004)                          → full page
 * - budget, sandbox, billing                       → banner with `action`
 * - transient / retryable or network               → toast (auto-retry)
 * - API key problems (KEY, non-transient)          → banner with `action`
 * - 403 / 404                                      → full page
 * - anything else                                  → toast
 */
export function presentationFor(error: ApiError): ErrorPresentation {
  if (error.domain === 'VAL') return 'inline';
  if (error.code === 'LSE-SYS-004') return 'page';
  if (BANNER_CODES.has(error.code) || ALWAYS_BANNER_DOMAINS.has(error.domain)) return 'banner';
  if (error.isNetworkError || error.retryable) return 'toast';
  if (error.domain === 'KEY') return 'banner';
  if (error.status === 403 || error.status === 404) return 'page';
  return 'toast';
}

/**
 * Presentation for an error raised by a user action (mutation) rather than a
 * page load: a full-page takeover would discard the user's context, so page
 * class errors degrade to a banner.
 */
export function presentationForAction(error: ApiError): Exclude<ErrorPresentation, 'page'> {
  const p = presentationFor(error);
  return p === 'page' ? 'banner' : p;
}

/** Session id from an in-app path (`/session/:id`), if the user is on a session screen. */
function sessionIdFromPath(pathname: string): string | undefined {
  const m = /^\/session\/([A-Za-z0-9_-]{1,64})(?:\/|$)/.exec(pathname);
  return m?.[1];
}

/**
 * Plain-text support snippet for "Copy debug info" (spec §16.9): code, request id, session id
 * and timestamp only. It deliberately omits `devMessage`, the URL query/hash and any other
 * page path (paths like `/invite/:token` carry secrets).
 */
export function buildDebugInfo(
  error: ApiError,
  opts: { now?: Date; pathname?: string } = {},
): string {
  const pathname = opts.pathname ?? (typeof window === 'undefined' ? '' : window.location.pathname);
  const sessionId = sessionIdFromPath(pathname);
  const lines = [
    `code: ${error.code}`,
    `status: ${error.status}`,
    `requestId: ${error.requestId && error.requestId !== 'client' ? error.requestId : 'none'}`,
    ...(sessionId ? [`sessionId: ${sessionId}`] : []),
    `timestamp: ${(opts.now ?? new Date()).toISOString()}`,
  ];
  return lines.join('\n');
}

export function isUnauthenticated(err: unknown): boolean {
  return err instanceof ApiError && err.code === 'LSE-AUTH-001';
}
