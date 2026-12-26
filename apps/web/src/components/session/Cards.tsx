import type { Mode } from '@loose/shared';
import { Check, ImageIcon, ShieldAlert, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { artifactContentUrl } from '@/hooks/api/sessions';
import { formatRelative } from '@/lib/utils';
import type { ApprovalItem, ChangeSummaryItem } from '@/stores/sessionStore';

const RISK_VARIANT: Record<'LOW' | 'MEDIUM' | 'HIGH', BadgeProps['variant']> = {
  LOW: 'success',
  MEDIUM: 'warning',
  HIGH: 'destructive',
};

export function RiskBadge({ risk }: { risk: 'LOW' | 'MEDIUM' | 'HIGH' }) {
  const { t } = useTranslation();
  return (
    <Badge variant={RISK_VARIANT[risk]} data-testid="risk-badge" data-risk={risk}>
      {t(`session.summary.risk.${risk}`)}
    </Badge>
  );
}

export function ChangeSummaryCard({
  item,
  sessionId,
  mode,
  onOpenBeforeAfter,
}: {
  item: ChangeSummaryItem;
  sessionId: string;
  mode: Mode;
  onOpenBeforeAfter?: () => void;
}) {
  const { t } = useTranslation();
  const s = item.summary;
  const shot = s.screenshots.find((x) => x.viewport === 'desktop') ?? s.screenshots[0];
  return (
    <article
      className="rounded-lg border bg-card p-3 text-sm shadow-xs"
      aria-label={t('session.summary.title')}
      data-testid="change-summary"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{t('session.summary.title')}</h3>
        <RiskBadge risk={s.risk} />
      </div>
      <p className="whitespace-pre-wrap">{s.summary}</p>
      {s.areas.length > 0 ? (
        <p className="mt-1 text-muted-foreground">
          {t('session.summary.areas', { areas: s.areas.join(', ') })}
        </p>
      ) : null}
      {mode === 'PRO' && s.stats ? (
        <p className="mt-1 font-mono text-xs text-muted-foreground">
          {t('session.summary.stats', s.stats)}
        </p>
      ) : null}
      {mode === 'PRO' && s.files?.length ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-medium">
            {t('session.summary.files')} ({s.files.length})
          </summary>
          <ul className="mt-1 grid gap-0.5 font-mono text-xs">
            {s.files.map((f) => (
              <li key={f.path}>
                <span className="text-muted-foreground">{f.status}</span> {f.path}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {shot && (shot.before || shot.after) ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(['before', 'after'] as const).map((phase) => {
            const id = shot[phase];
            const label = t(`session.summary.${phase}`);
            return (
              <figure key={phase} className="grid gap-1">
                {id ? (
                  <button
                    type="button"
                    className="overflow-hidden rounded border focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={onOpenBeforeAfter}
                  >
                    <img
                      src={artifactContentUrl(sessionId, id)}
                      alt={label}
                      loading="lazy"
                      className="aspect-video w-full object-cover object-top"
                    />
                  </button>
                ) : (
                  <div className="flex aspect-video items-center justify-center rounded border text-muted-foreground">
                    <ImageIcon className="size-5" aria-hidden="true" />
                  </div>
                )}
                <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
              </figure>
            );
          })}
        </div>
      ) : null}
    </article>
  );
}

export function ApprovalCard({
  item,
  mode,
  canDecide,
  isAdmin,
  onDecide,
}: {
  item: ApprovalItem;
  mode: Mode;
  /** Caller may decide approvals in this session (owner or admin, not a viewer). */
  canDecide: boolean;
  isAdmin: boolean;
  onDecide: (decision: 'approve' | 'deny') => void;
}) {
  const { t } = useTranslation();
  const a = item.approval;
  const pending = a.status === 'PENDING';
  const blockedForRole = Boolean(a.requiresAdmin) && !isAdmin;
  const showButtons = pending && canDecide && !blockedForRole;
  const titleId = `approval-${a.id}-title`;
  return (
    <article
      className="rounded-lg border border-warning/50 bg-warning/5 p-3 text-sm"
      aria-labelledby={titleId}
      data-testid="approval-card"
      data-status={a.status}
    >
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <ShieldAlert
          className="size-4 text-warning-foreground dark:text-warning"
          aria-hidden="true"
        />
        <h3 id={titleId} className="font-medium">
          {t('session.approval.title')}
        </h3>
        {a.gate ? <Badge variant="outline">{t(`session.approval.gate.${a.gate}`)}</Badge> : null}
        {mode === 'PRO' ? (
          <Badge variant="secondary" className="font-mono">
            {a.tool}
          </Badge>
        ) : null}
      </div>
      <p className="font-medium">{a.summary}</p>
      {a.reason ? <p className="text-muted-foreground">{a.reason}</p> : null}
      {pending && a.expiresAt ? (
        <p className="mt-1 text-xs text-muted-foreground">
          {t('session.approval.expires', { when: formatRelative(a.expiresAt) })}
        </p>
      ) : null}
      {pending && blockedForRole ? (
        <p className="mt-2 text-xs text-muted-foreground">{t('session.approval.requiresAdmin')}</p>
      ) : null}
      {showButtons ? (
        <div className="mt-3 flex gap-2">
          <Button
            size="sm"
            onClick={() => onDecide('approve')}
            loading={item.submitting === 'approve'}
            disabled={Boolean(item.submitting)}
          >
            <Check aria-hidden="true" />
            {t('session.approval.approve')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onDecide('deny')}
            loading={item.submitting === 'deny'}
            disabled={Boolean(item.submitting)}
          >
            <X aria-hidden="true" />
            {t('session.approval.deny')}
          </Button>
        </div>
      ) : null}
      {!pending ? (
        <p className="mt-2 text-xs font-medium" role="status">
          {a.status === 'APPROVED'
            ? t('session.approval.approved')
            : a.status === 'DENIED'
              ? t('session.approval.denied')
              : t('session.approval.expired')}
          {item.decidedByName
            ? ` ${t('session.approval.decidedBy', { name: item.decidedByName })}`
            : null}
        </p>
      ) : null}
    </article>
  );
}
