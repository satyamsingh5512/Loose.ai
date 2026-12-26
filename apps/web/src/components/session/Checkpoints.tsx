/**
 * Checkpoints & rewind (spec §8.5). Pro panel: every turn checkpoint with its label and
 * time, plus a Rewind dialog that picks the scope (code only / conversation only / both).
 * Rewinds go over REST so the result can be applied straight away; the server also
 * broadcasts `rewind_complete`, which the store folds in idempotently.
 */
import { RewindScopeSchema, type RewindScope } from '@loose/shared';
import { GitFork, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DisabledReason } from '@/components/ui/tooltip';
import { useRewind, useSessionCheckpoints } from '@/hooks/api/sessions';
import { ForkDialog } from './ForkDialog';
import { formatRelative } from '@/lib/utils';
import { useSessionStore } from '@/stores/sessionStore';

const SCOPES = RewindScopeSchema.options;

/** Keeps the store's checkpoint list seeded from REST (used by Pro panel + Simple undo). */
export function useHydratedCheckpoints(sessionId: string, enabled: boolean) {
  const query = useSessionCheckpoints(sessionId, { enabled });
  const hydrateCheckpoints = useSessionStore((s) => s.hydrateCheckpoints);
  useEffect(() => {
    if (query.data) hydrateCheckpoints(query.data);
  }, [query.data, hydrateCheckpoints]);
  return query;
}

export function CheckpointsPanel({
  sessionId,
  canRewind,
  canFork = false,
  busy,
}: {
  sessionId: string;
  canRewind: boolean;
  /** Forking copies the checkpoint into a NEW session, so it needs no control of this one. */
  canFork?: boolean;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const query = useHydratedCheckpoints(sessionId, true);
  const checkpoints = useSessionStore((s) => s.checkpoints);
  const applyRewind = useSessionStore((s) => s.applyRewind);
  const rewind = useRewind(sessionId);
  const [target, setTarget] = useState<{ id: string; label: string; hasCode: boolean } | null>(
    null,
  );
  const [scope, setScope] = useState<RewindScope>('both');
  const [forkTarget, setForkTarget] = useState<{ id: string; label: string } | null>(null);

  if (query.isPending && checkpoints.length === 0) return <LoadingBlock rows={3} />;
  if (query.isError && checkpoints.length === 0) {
    return <QueryError error={query.error} onRetry={() => void query.refetch()} />;
  }

  const close = () => {
    setTarget(null);
    rewind.reset();
    setScope('both');
  };

  return (
    <div className="grid gap-2" data-testid="checkpoints">
      {checkpoints.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('session.checkpoints.empty')}</p>
      ) : (
        <ol className="grid gap-2" aria-label={t('session.checkpoints.label')}>
          {[...checkpoints].reverse().map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-xs"
              data-testid="checkpoint-row"
            >
              <Badge variant="outline">{t('session.checkpoints.turn', { turn: c.turn })}</Badge>
              <span className="min-w-0 flex-1 truncate">{c.label}</span>
              <span className="text-muted-foreground">{formatRelative(c.createdAt)}</span>
              <DisabledReason
                reason={!canRewind ? null : busy ? t('session.checkpoints.busy') : null}
              >
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canRewind || busy}
                  aria-disabled={!canRewind || busy || undefined}
                  onClick={() => {
                    setScope(c.hasCode ? 'both' : 'conversation');
                    setTarget({ id: c.id, label: c.label, hasCode: c.hasCode });
                  }}
                >
                  <Undo2 aria-hidden="true" />
                  {t('session.checkpoints.rewind')}
                </Button>
              </DisabledReason>
              {canFork ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setForkTarget({ id: c.id, label: c.label })}
                >
                  <GitFork aria-hidden="true" />
                  {t('session.fork.fromHere')}
                  <span className="sr-only"> {c.label}</span>
                </Button>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {forkTarget ? (
        <ForkDialog
          sessionId={sessionId}
          checkpoint={forkTarget}
          onClose={() => setForkTarget(null)}
        />
      ) : null}
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => {
          if (!o) close();
        }}
        title={t('session.checkpoints.rewindTo', { label: target?.label ?? '' })}
        description={t(`session.checkpoints.scopeHelp.${scope}`)}
        confirmLabel={t('session.checkpoints.confirm')}
        destructive
        loading={rewind.isPending}
        error={rewind.error}
        onConfirm={() => {
          if (!target) return;
          rewind.mutate(
            { checkpointId: target.id, scope },
            {
              onSuccess: (result) => {
                applyRewind(result);
                close();
              },
            },
          );
        }}
      >
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">
            {t('session.checkpoints.scopeLabel')}
          </legend>
          {SCOPES.map((s) => {
            const disabled = s !== 'conversation' && target !== null && !target.hasCode;
            return (
              <label key={s} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="rewind-scope"
                  value={s}
                  checked={scope === s}
                  disabled={disabled}
                  onChange={() => setScope(s)}
                  className="mt-1"
                />
                <span>
                  {t(`session.checkpoints.scope.${s}`)}
                  <span className="block text-xs text-muted-foreground">
                    {disabled
                      ? t('session.checkpoints.noCode')
                      : t(`session.checkpoints.scopeHelp.${s}`)}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
      </ConfirmDialog>
    </div>
  );
}
