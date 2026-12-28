import { AUDIT_ACTIONS, type AuditChainVerifyDto } from '@loose/shared';
import { Download, ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MutationError } from '@/components/errors/MutationError';
import { toastSuccess } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, NativeSelect } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useFeatureFlags } from '@/hooks/api/featureFlags';
import {
  useAuditEntries,
  useExportAuditLog,
  useVerifyAuditChain,
  type AuditFilters,
} from '@/hooks/api/governance';
import { useMembers } from '@/hooks/api/orgs';
import { ApiError } from '@/lib/errors';
import { saveFile } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

/** `auth.sign_in` → `auth.` — the filterable action families. */
const FAMILIES = [...new Set(AUDIT_ACTIONS.map((a) => `${a.split('.')[0] ?? a}.`))].sort();

const startOfDay = (d: string) => (d ? `${d}T00:00:00.000Z` : undefined);
const endOfDay = (d: string) => (d ? `${d}T23:59:59.999Z` : undefined);

/** Integrity badge for the tamper-evident audit chain (spec §8.20). */
export function ChainBadge({
  result,
  busy,
}: {
  result: AuditChainVerifyDto | null;
  busy: boolean;
}) {
  const { t } = useTranslation();
  if (busy) return <Badge variant="secondary">{t('audit.verifying')}</Badge>;
  if (!result) {
    return (
      <Badge variant="outline">
        <ShieldQuestion aria-hidden="true" className="size-3" />
        {t('audit.badge.unknown')}
      </Badge>
    );
  }
  return result.ok ? (
    <Badge variant="success">
      <ShieldCheck aria-hidden="true" className="size-3" />
      {t('audit.badge.ok')}
    </Badge>
  ) : (
    <Badge variant="destructive">
      <ShieldAlert aria-hidden="true" className="size-3" />
      {t('audit.badge.broken')}
    </Badge>
  );
}

function VerifyDetails({ result }: { result: AuditChainVerifyDto }) {
  const { t } = useTranslation();
  if (!result.ok && result.brokenAt) {
    return (
      <Alert variant="destructive" role="alert" data-testid="chain-broken">
        <AlertDescription>
          {t('audit.verifyBroken', {
            seq: result.brokenAt.seq ?? '?',
            reason: t(`audit.reasons.${result.brokenAt.reason}`),
          })}
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <div
      role="status"
      className="grid gap-0.5 text-xs text-muted-foreground"
      data-testid="chain-ok"
    >
      <p>{t('audit.verifyOk', { count: result.checked })}</p>
      {result.legacyUnchained > 0 ? (
        <p>{t('audit.verifyLegacy', { count: result.legacyUnchained })}</p>
      ) : null}
      {result.anchoredAt !== null ? (
        <p>{t('audit.verifyAnchored', { seq: result.anchoredAt })}</p>
      ) : null}
    </div>
  );
}

/**
 * Org audit log viewer (Admin): filters (category, action, person, date range), cursor
 * pagination, CSV / JSON-Lines export of the *current filter*, and an on-demand check of the
 * tamper-evident hash chain.
 */
export function AuditTable({ orgId }: { orgId: string }) {
  const { t } = useTranslation();
  const flags = useFeatureFlags(orgId);
  const auditExportOn = flags.isEnabled('audit_export');
  const [family, setFamily] = useState('');
  const [action, setAction] = useState('');
  const [actorId, setActorId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const filters = useMemo<AuditFilters>(() => {
    const f: AuditFilters = {};
    if (action) f.action = action;
    else if (family) f.actionPrefix = family;
    if (actorId) f.actorId = actorId;
    const from = startOfDay(fromDate);
    const to = endOfDay(toDate);
    if (from) f.from = from;
    if (to) f.to = to;
    return f;
  }, [family, action, actorId, fromDate, toDate]);

  const log = useAuditEntries(orgId, filters);
  const members = useMembers(orgId);
  const exportLog = useExportAuditLog(orgId);
  const verify = useVerifyAuditChain(orgId);

  const entries = log.data?.pages.flatMap((p) => p.data) ?? [];
  const actions = AUDIT_ACTIONS.filter((a) => !family || a.startsWith(family));
  const hasFilters = Boolean(family || action || actorId || fromDate || toDate);
  const invalidRange = Boolean(fromDate && toDate && fromDate > toDate);

  const doExport = (format: 'csv' | 'jsonl') =>
    exportLog.mutate(
      { format, filters },
      {
        onSuccess: (file) => {
          saveFile(file);
          toastSuccess(t('audit.exported'));
        },
      },
    );

  const verifyError = verify.error ? ApiError.from(verify.error) : null;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3" data-testid="audit-toolbar">
        {auditExportOn ? (
          <>
            <div className="flex items-center gap-2">
              <ChainBadge result={verify.data ?? null} busy={verify.isPending} />
              <Button
                size="sm"
                variant="outline"
                loading={verify.isPending}
                onClick={() => verify.mutate()}
              >
                {t('audit.verify')}
              </Button>
            </div>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={exportLog.isPending}
                onClick={() => doExport('csv')}
              >
                <Download aria-hidden="true" />
                {t('audit.exportCsv')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={exportLog.isPending}
                onClick={() => doExport('jsonl')}
              >
                <Download aria-hidden="true" />
                {t('audit.exportJsonl')}
              </Button>
            </div>
          </>
        ) : null}
      </div>
      {verify.data ? <VerifyDetails result={verify.data} /> : null}
      {verifyError?.code === 'LSE-RATE-001' ? (
        <Alert variant="warning" role="status">
          <AlertDescription>{t('audit.verifyBusy')}</AlertDescription>
        </Alert>
      ) : (
        <MutationError error={verify.error} />
      )}
      <MutationError error={exportLog.error} />
      <span role="status" className="sr-only">
        {exportLog.isPending ? t('audit.exporting') : ''}
      </span>

      <form
        className="flex flex-wrap items-end gap-3"
        aria-label={t('audit.filters')}
        onSubmit={(e) => e.preventDefault()}
      >
        <Field id="audit-family" label={t('audit.family')}>
          {(aria) => (
            <NativeSelect
              {...aria}
              value={family}
              onChange={(e) => {
                setFamily(e.target.value);
                setAction('');
              }}
            >
              <option value="">{t('audit.allFamilies')}</option>
              {FAMILIES.map((f) => (
                <option key={f} value={f}>
                  {f.replace(/\.$/, '')}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="audit-action" label={t('audit.action')}>
          {(aria) => (
            <NativeSelect {...aria} value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="">{t('audit.allActions')}</option>
              {actions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="audit-actor" label={t('audit.actor')}>
          {(aria) => (
            <NativeSelect {...aria} value={actorId} onChange={(e) => setActorId(e.target.value)}>
              <option value="">{t('audit.allActors')}</option>
              {(members.data ?? []).map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.user.name ?? m.user.email}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="audit-from" label={t('audit.from')}>
          {(aria) => (
            <Input
              {...aria}
              type="date"
              value={fromDate}
              max={toDate || undefined}
              onChange={(e) => setFromDate(e.target.value)}
            />
          )}
        </Field>
        <Field
          id="audit-to"
          label={t('audit.to')}
          error={invalidRange ? `${t('audit.to')} < ${t('audit.from')}` : undefined}
        >
          {(aria) => (
            <Input
              {...aria}
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(e) => setToDate(e.target.value)}
            />
          )}
        </Field>
        {hasFilters ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setFamily('');
              setAction('');
              setActorId('');
              setFromDate('');
              setToDate('');
            }}
          >
            {t('audit.clear')}
          </Button>
        ) : null}
      </form>

      {log.isPending ? (
        <LoadingBlock label={t('audit.loading')} />
      ) : log.isError ? (
        <QueryError error={log.error} onRetry={() => void log.refetch()} />
      ) : entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('audit.empty')}</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground" role="status">
            {t('audit.count', { count: entries.length })}
          </p>
          <Table>
            <caption className="sr-only">{t('audit.title')}</caption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('audit.columns.seq')}</TableHead>
                <TableHead scope="col">{t('audit.columns.when')}</TableHead>
                <TableHead scope="col">{t('audit.columns.who')}</TableHead>
                <TableHead scope="col">{t('audit.columns.action')}</TableHead>
                <TableHead scope="col">{t('audit.columns.target')}</TableHead>
                <TableHead scope="col">{t('audit.columns.ip')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="text-muted-foreground">{e.seq ?? 'None'}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDateTime(e.createdAt)}
                  </TableCell>
                  <TableCell>
                    {e.actor ? (e.actor.name ?? e.actor.email) : t('audit.system')}
                  </TableCell>
                  <TableCell>
                    <code className="rounded bg-muted px-1 py-0.5 text-xs">{e.action}</code>
                  </TableCell>
                  <TableCell className="max-w-48 truncate">{e.target ?? 'None'}</TableCell>
                  <TableCell className="text-muted-foreground">{e.ip ?? 'None'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {log.hasNextPage ? (
            <div>
              <Button
                variant="outline"
                onClick={() => void log.fetchNextPage()}
                loading={log.isFetchingNextPage}
              >
                {t('audit.loadMore')}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
