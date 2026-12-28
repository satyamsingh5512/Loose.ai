import { modelsForProvider, providerForModel, resolveModelId, type Mode } from '@loose/shared';
import { ArrowLeft, Circle, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import { DisabledReason } from '@/components/ui/tooltip';
import type { ConnectionState } from '@/lib/ws';
import { cn } from '@/lib/utils';
import type { CostState } from '@/stores/sessionStore';
import { costMeter, formatDuration, formatUsd } from './logic';

export function CostMeter({ cost }: { cost: CostState | null }) {
  const { t } = useTranslation();
  if (!cost) return null;
  const { ratio, level } = costMeter(cost);
  const spent = formatUsd(cost.totalCostUsd);
  const text =
    cost.budgetUsd > 0
      ? t('session.cost.of', { spent, budget: formatUsd(cost.budgetUsd) })
      : t('session.cost.noBudget', { spent });
  return (
    <div className="flex min-w-36 flex-col gap-1" data-testid="cost-meter" data-level={level}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{t('session.cost.label')}</span>
        <span
          className={cn(
            'font-medium tabular-nums',
            level === 'warning' && 'text-warning-foreground dark:text-warning',
            level === 'exceeded' && 'text-destructive',
          )}
        >
          {text}
        </span>
      </div>
      {cost.budgetUsd > 0 ? (
        <div
          role="meter"
          aria-label={t('session.cost.label')}
          aria-valuemin={0}
          aria-valuemax={cost.budgetUsd}
          aria-valuenow={Math.min(cost.totalCostUsd, cost.budgetUsd)}
          aria-valuetext={text}
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className={cn(
              'h-full rounded-full motion-safe:transition-[width]',
              level === 'ok' && 'bg-primary',
              level === 'warning' && 'bg-warning',
              level === 'exceeded' && 'bg-destructive',
            )}
            style={{ width: `${Math.round(ratio * 100)}%` }}
          />
        </div>
      ) : null}
      {level !== 'ok' ? (
        <p
          className={cn(
            'text-xs',
            level === 'exceeded' ? 'text-destructive' : 'text-muted-foreground',
          )}
          role={level === 'exceeded' ? 'alert' : undefined}
        >
          {level === 'exceeded' ? t('session.cost.exceeded') : t('session.cost.warning')}
        </p>
      ) : null}
    </div>
  );
}

export function SessionTimer({
  startedAt,
  endedAt,
  maxMin,
}: {
  startedAt: string | null;
  endedAt: string | null;
  maxMin: number | undefined;
}) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt || endedAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt, endedAt]);
  if (!startedAt) return null;
  const end = endedAt ? new Date(endedAt).getTime() : now;
  const elapsedMs = end - new Date(startedAt).getTime();
  const elapsed = formatDuration(elapsedMs);
  const maxMs = maxMin ? maxMin * 60_000 : 0;
  const nearEnd = maxMs > 0 && elapsedMs >= maxMs * 0.9;
  return (
    <div className="flex flex-col text-xs" data-testid="session-timer">
      <span className="text-muted-foreground">{t('session.timer')}</span>
      <time
        className={cn('font-medium tabular-nums', nearEnd && 'text-destructive')}
        dateTime={`PT${Math.max(0, Math.floor(elapsedMs / 1000))}S`}
      >
        {maxMs > 0 ? t('session.timerOf', { elapsed, max: formatDuration(maxMs) }) : elapsed}
      </time>
    </div>
  );
}

export function ModeToggle({
  mode,
  locked,
  onChange,
  disabled,
}: {
  mode: Mode;
  locked: boolean;
  onChange: (m: Mode) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const options: Mode[] = ['SIMPLE', 'PRO'];
  return (
    <DisabledReason reason={locked ? t('session.mode.locked') : null}>
      <div
        role="radiogroup"
        aria-label={t('session.mode.label')}
        className="inline-flex rounded-md border p-0.5"
      >
        {options.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            disabled={locked || disabled}
            onClick={() => mode !== m && onChange(m)}
            className={cn(
              'rounded px-2.5 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60',
              mode === m
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent',
            )}
          >
            {m === 'SIMPLE' ? t('session.mode.simple') : t('session.mode.pro')}
          </button>
        ))}
      </div>
    </DisabledReason>
  );
}

export function ModelPicker({
  model,
  onChange,
  disabled,
}: {
  model: string;
  onChange: (m: string) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const current = resolveModelId(model) ?? model;
  // A running session keeps its provider's key: offer only that provider's models.
  const options = modelsForProvider(providerForModel(current));
  const known = options.some((m) => m.id === current);
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground">{t('session.model.label')}</span>
      <NativeSelect
        className="h-8 w-auto text-xs"
        value={current}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {known ? null : <option value={current}>{current}</option>}
        {options.map((m) => (
          <option key={m.id} value={m.id}>
            {m.displayName}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}

export function ConnectionBadge({
  state,
  onReconnect,
}: {
  state: ConnectionState;
  onReconnect?: () => void;
}) {
  const { t } = useTranslation();
  const label = t(`session.connection.${state}`);
  const variant = state === 'open' ? 'success' : state === 'offline' ? 'destructive' : 'secondary';
  return (
    <span
      className="inline-flex items-center gap-1"
      data-testid="connection-state"
      data-state={state}
    >
      <Badge variant={variant}>
        {state === 'offline' ? (
          <WifiOff className="size-3" aria-hidden="true" />
        ) : (
          <Circle className="size-2 fill-current" aria-hidden="true" />
        )}
        {label}
      </Badge>
      {(state === 'reconnecting' || state === 'closed') && onReconnect ? (
        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={onReconnect}>
          {t('common.reconnect')}
        </Button>
      ) : null}
    </span>
  );
}

export function BackLink({ orgId }: { orgId: string | undefined }) {
  const { t } = useTranslation();
  return (
    <Button variant="ghost" size="icon" asChild>
      <Link
        to={orgId ? `/orgs/${encodeURIComponent(orgId)}` : '/'}
        aria-label={t('session.backToDashboard')}
      >
        <ArrowLeft aria-hidden="true" />
      </Link>
    </Button>
  );
}
