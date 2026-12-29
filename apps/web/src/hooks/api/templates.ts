/** Template build / smoke test hooks (spec §7.2 steps 8–9, §13.1). */
import {
  API_PREFIX,
  smokeTestResultDtoSchema,
  TEMPLATE_LOG_MAX_LINES,
  templateLogLineSchema,
  templateStatusDtoSchema,
  type TemplateLogLine,
  type TemplateStatusDto,
} from '@loose/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getData, postData } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';

const enc = encodeURIComponent;
const base = (orgId: string, projectId: string) => `/orgs/${enc(orgId)}/projects/${enc(projectId)}`;

/** Smoke tests start a sandbox and the app: allow much longer than the default 30 s. */
const SMOKE_TEST_TIMEOUT_MS = 15 * 60_000;

export function useTemplateStatus(orgId: string, projectId: string) {
  return useQuery({
    queryKey: queryKeys.orgs.templateStatus(orgId, projectId),
    queryFn: () => getData(`${base(orgId, projectId)}/template-status`, templateStatusDtoSchema),
    // Poll while something is in flight (the SSE stream also pushes status changes).
    refetchInterval: (q) => {
      const d = q.state.data;
      return d?.status === 'BUILDING' || d?.smokeTest?.status === 'RUNNING' ? 5000 : false;
    },
  });
}

export function useBuildTemplate(orgId: string, projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      postData(`${base(orgId, projectId)}/build-template`, {}, templateStatusDtoSchema, {
        idempotencyKey: true,
      }),
    onSuccess: (status) => {
      qc.setQueryData(queryKeys.orgs.templateStatus(orgId, projectId), status);
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.project(orgId, projectId) });
    },
    onError: (err) => {
      // LSE-TPL-007: a build is already running — just show it.
      if (ApiError.from(err).code === 'LSE-TPL-007') {
        void qc.invalidateQueries({ queryKey: queryKeys.orgs.templateStatus(orgId, projectId) });
      }
    },
  });
}

export function useSmokeTest(orgId: string, projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      postData(`${base(orgId, projectId)}/smoke-test`, {}, smokeTestResultDtoSchema, {
        idempotencyKey: true,
        timeout: SMOKE_TEST_TIMEOUT_MS,
      }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.templateStatus(orgId, projectId) });
    },
  });
}

export function templateLogsUrl(orgId: string, projectId: string): string {
  return `${API_PREFIX}${base(orgId, projectId)}/template-logs`;
}

export type LogStreamState = 'idle' | 'connecting' | 'open' | 'ended' | 'error';

/**
 * Live build log via SSE (`event: log` lines, `event: status`, `event: end`).
 * The server replays buffered lines first, so (re)opening shows the whole log.
 */
export function useTemplateLogs(
  orgId: string,
  projectId: string,
  opts: { enabled: boolean; maxLines?: number },
) {
  const qc = useQueryClient();
  const maxLines = opts.maxLines ?? TEMPLATE_LOG_MAX_LINES;
  const [lines, setLines] = useState<TemplateLogLine[]>([]);
  const [state, setState] = useState<LogStreamState>('idle');
  const [generation, setGeneration] = useState(0);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!opts.enabled || typeof EventSource === 'undefined') return;
    setLines([]);
    setState('connecting');
    const es = new EventSource(templateLogsUrl(orgId, projectId), { withCredentials: true });
    esRef.current = es;
    let pending: TemplateLogLine[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      flushTimer = null;
      const batch = pending;
      pending = [];
      if (batch.length === 0) return;
      setLines((prev) => {
        const next = prev.concat(batch);
        return next.length > maxLines ? next.slice(next.length - maxLines) : next;
      });
    };
    es.onopen = () => setState('open');
    es.addEventListener('log', (ev) => {
      const r = parseJson((ev as MessageEvent).data, templateLogLineSchema.safeParse);
      if (!r) return;
      pending.push(r);
      // Batch renders: a build can emit thousands of lines quickly.
      flushTimer ??= setTimeout(flush, 50);
    });
    es.addEventListener('status', (ev) => {
      const r = parseJson((ev as MessageEvent).data, templateStatusDtoSchema.safeParse);
      if (r) qc.setQueryData<TemplateStatusDto>(queryKeys.orgs.templateStatus(orgId, projectId), r);
      else void qc.invalidateQueries({ queryKey: queryKeys.orgs.templateStatus(orgId, projectId) });
    });
    es.addEventListener('end', () => {
      flush();
      setState('ended');
      es.close();
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.templateStatus(orgId, projectId) });
      void qc.invalidateQueries({ queryKey: queryKeys.orgs.project(orgId, projectId) });
    });
    es.onerror = () => {
      // EventSource retries by itself unless the server refused the stream.
      if (es.readyState === 2 /* CLOSED */) setState((s) => (s === 'ended' ? s : 'error'));
    };
    return () => {
      if (flushTimer) clearTimeout(flushTimer);
      es.close();
      esRef.current = null;
    };
  }, [opts.enabled, orgId, projectId, maxLines, qc, generation]);

  const reconnect = useCallback(() => setGeneration((g) => g + 1), []);
  return { lines, state, reconnect };
}

function parseJson<T>(
  raw: unknown,
  safeParse: (v: unknown) => { success: true; data: T } | { success: false },
): T | null {
  if (typeof raw !== 'string') return null;
  try {
    const r = safeParse(JSON.parse(raw));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
