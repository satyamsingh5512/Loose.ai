import { buildErrorEnvelope } from '@loose/shared';
import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { ApiError, presentationFor, presentationForAction } from './errors';

const env = (code: Parameters<typeof buildErrorEnvelope>[0], fields?: Record<string, string[]>) =>
  buildErrorEnvelope(code, { requestId: 'req_abc', ...(fields ? { fields } : {}) });

describe('ApiError', () => {
  it('is built from a §16.2 envelope with every field preserved', () => {
    const e = ApiError.fromEnvelope(env('LSE-VAL-001', { name: ['Required'] }));
    expect(e).toBeInstanceOf(ApiError);
    expect(e?.code).toBe('LSE-VAL-001');
    expect(e?.status).toBe(400);
    expect(e?.requestId).toBe('req_abc');
    expect(e?.userMessage).toMatch(/fields need attention/);
    expect(e?.fieldError('name')).toBe('Required');
    expect(e?.docs).toBe('https://docs.loose.ai/errors/LSE-VAL-001');
    expect(e?.domain).toBe('VAL');
  });

  it('returns null for non-envelopes', () => {
    expect(ApiError.fromEnvelope({ message: 'nope' })).toBeNull();
    expect(ApiError.fromEnvelope('<html>')).toBeNull();
  });

  it('turns an axios error with an envelope body into that error', () => {
    const err = new AxiosError('bad', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 400,
      statusText: 'Bad Request',
      data: env('LSE-KEY-011'),
      headers: {},
      config: { headers: new AxiosHeaders() },
    });
    const e = ApiError.from(err);
    expect(e.code).toBe('LSE-KEY-011');
    expect(e.userMessage).toBe("That doesn't look like a valid key.");
  });

  it('synthesizes a retryable network error when there is no response', () => {
    const e = ApiError.from(new AxiosError('Network Error', 'ERR_NETWORK'));
    expect(e.isNetworkError).toBe(true);
    expect(e.code).toBe('LSE-SYS-005');
    expect(e.retryable).toBe(true);
    expect(presentationFor(e)).toBe('toast');
  });

  it('maps non-envelope HTTP responses to catalog codes', () => {
    const mk = (status: number) =>
      new AxiosError('x', 'ERR', undefined, undefined, {
        status,
        statusText: '',
        data: '<html>proxy error</html>',
        headers: {},
        config: { headers: new AxiosHeaders() },
      });
    expect(ApiError.from(mk(404)).code).toBe('LSE-NF-001');
    expect(ApiError.from(mk(401)).code).toBe('LSE-AUTH-001');
    expect(ApiError.from(mk(502)).code).toBe('LSE-SYS-003');
    expect(ApiError.from(mk(500)).code).toBe('LSE-SYS-001');
  });

  it('wraps arbitrary thrown values', () => {
    const e = ApiError.from(new Error('boom'));
    expect(e.code).toBe('LSE-SYS-001');
    expect(e.devMessage).toBe('boom');
  });
});

describe('presentationFor (spec §16.6)', () => {
  const p = (code: Parameters<typeof buildErrorEnvelope>[0]) =>
    presentationFor(ApiError.fromEnvelope(env(code))!);

  it('validation → inline', () => {
    expect(p('LSE-VAL-001')).toBe('inline');
    expect(p('LSE-VAL-004')).toBe('inline');
  });
  it('retryable/transient → toast', () => {
    expect(p('LSE-RATE-001')).toBe('toast');
    expect(p('LSE-KEY-005')).toBe('toast');
    expect(p('LSE-SYS-002')).toBe('toast');
    expect(p('LSE-AUTH-008')).toBe('toast');
  });
  it('key / budget / sandbox problems → banner', () => {
    expect(p('LSE-KEY-001')).toBe('banner');
    expect(p('LSE-KEY-003')).toBe('banner');
    expect(p('LSE-KEY-011')).toBe('banner');
    expect(p('LSE-AGT-003')).toBe('banner');
    expect(p('LSE-SBX-001')).toBe('banner');
    expect(p('LSE-SBX-002')).toBe('banner');
    expect(p('LSE-KEY-012')).toBe('banner');
  });
  it('403 / 404 / maintenance → full page', () => {
    expect(p('LSE-ORG-001')).toBe('page');
    expect(p('LSE-ORG-002')).toBe('page');
    expect(p('LSE-ORG-003')).toBe('page');
    expect(p('LSE-NF-001')).toBe('page');
    expect(p('LSE-SYS-004')).toBe('page');
  });
  it('other errors → toast', () => {
    expect(p('LSE-ORG-007')).toBe('toast');
    expect(p('LSE-SYS-001')).toBe('toast');
  });
  it('action errors never take over the page', () => {
    expect(presentationForAction(ApiError.fromCode('LSE-ORG-002'))).toBe('banner');
    expect(presentationForAction(ApiError.fromCode('LSE-VAL-001'))).toBe('inline');
  });
});
