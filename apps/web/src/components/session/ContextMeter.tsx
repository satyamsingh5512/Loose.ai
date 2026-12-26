/**
 * Context window usage (spec §8.11). Pro gets a live meter next to the cost meter; Simple
 * viewers only ever see a short notice, and only once the window is nearly full or the
 * conversation was just summarised (the server filters `context_update` the same way).
 */
import { CONTEXT_WARNING_PERCENT, isSimpleContextUpdate } from '@loose/shared';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { cn } from '@/lib/utils';
import { useSessionStore } from '@/stores/sessionStore';

type Level = 'ok' | 'warning' | 'full';

export function contextLevel(percent: number): Level {
  if (percent >= 90) return 'full';
  if (percent >= CONTEXT_WARNING_PERCENT) return 'warning';
  return 'ok';
}

/** Pro: percentage of the context window in use. */
export function ContextMeter() {
  const { t } = useTranslation();
  const context = useSessionStore((s) => s.context);
  if (!context) return null;
  const percent = Math.max(0, Math.min(100, Math.round(context.percent)));
  const level = contextLevel(context.percent);
  const text = t('session.context.of', {
    percent,
    used: context.usedTokens.toLocaleString(),
    window: context.contextWindow.toLocaleString(),
  });
  return (
    <div className="flex min-w-32 flex-col gap-1" data-testid="context-meter" data-level={level}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{t('session.context.label')}</span>
        <span
          className={cn(
            'font-medium tabular-nums',
            level === 'warning' && 'text-warning-foreground dark:text-warning',
            level === 'full' && 'text-destructive',
          )}
        >
          {percent}%
        </span>
      </div>
      <div
        role="meter"
        aria-label={t('session.context.label')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={text}
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            'h-full rounded-full motion-safe:transition-[width]',
            level === 'ok' && 'bg-primary',
            level === 'warning' && 'bg-warning',
            level === 'full' && 'bg-destructive',
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      {context.event === 'compacted' ? (
        <p className="text-xs text-muted-foreground" data-testid="context-compacted">
          {t('session.context.compacted')}
        </p>
      ) : null}
    </div>
  );
}

/** Simple: a one-line notice, shown only at ≥ 90% or right after a compaction. */
export function ContextWarning() {
  const { t } = useTranslation();
  const context = useSessionStore((s) => s.context);
  if (!context || !isSimpleContextUpdate(context)) return null;
  return (
    <Alert
      variant="warning"
      role="status"
      className="rounded-none border-x-0 border-t-0"
      data-testid="context-warning"
    >
      <Info aria-hidden="true" />
      <AlertDescription>
        {context.event === 'compacted'
          ? t('session.context.simpleCompacted')
          : t('session.context.simpleFull')}
      </AlertDescription>
    </Alert>
  );
}
