import {
  isRecoverableSessionStatus,
  SESSION_STEPS,
  type SessionDto,
  type SessionStep,
} from '@loose/shared';
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  GitFork,
  LoaderCircle,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ErrorBanner } from '@/components/errors/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useResumeSession } from '@/hooks/api/platform';
import { useRecoverSession } from '@/hooks/api/sessions';
import { ApiError } from '@/lib/errors';
import { useSessionStore } from '@/stores/sessionStore';
import { ForkDialog } from './ForkDialog';

/** The session is being provisioned again: drop the "ended" state and wait for live steps. */
function backToProvisioning(status: SessionDto['status']) {
  useSessionStore.setState({
    ended: null,
    status,
    step: null,
    stepsSeen: [],
    progress: null,
    error: null,
  });
}

/** Steps shown in the provisioning checklist (stopping is not part of start-up). */
const START_STEPS: readonly SessionStep[] = SESSION_STEPS.filter(
  (s) => s !== 'stopping' && s !== 'syncing',
);

export function ProvisioningView() {
  const { t } = useTranslation();
  const step = useSessionStore((s) => s.step);
  const seen = useSessionStore((s) => s.stepsSeen);
  const message = useSessionStore((s) => s.statusMessage);
  const progress = useSessionStore((s) => s.progress);
  const currentIdx = step ? START_STEPS.indexOf(step) : -1;

  return (
    <div className="flex flex-1 items-center justify-center p-6" data-testid="provisioning">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle as="h2">{t('session.provisioning.title')}</CardTitle>
          <CardDescription>{message ?? t('session.provisioning.description')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {progress !== null ? (
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              aria-label={t('session.provisioning.title')}
              className="h-1.5 overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full bg-primary motion-safe:transition-[width]"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          ) : null}
          <ol className="grid gap-2" aria-label={t('session.provisioning.title')}>
            {START_STEPS.map((s, i) => {
              const done = (currentIdx > i || seen.includes(s)) && s !== step;
              const active = s === step;
              const state = active ? 'active' : done ? 'done' : 'todo';
              return (
                <li
                  key={s}
                  className="flex items-center gap-2 text-sm"
                  data-step={s}
                  data-state={state}
                >
                  {state === 'done' ? (
                    <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                  ) : state === 'active' ? (
                    <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                  ) : (
                    <Circle className="size-4 text-muted-foreground" aria-hidden="true" />
                  )}
                  <span className={state === 'todo' ? 'text-muted-foreground' : undefined}>
                    {t(`steps.${s}`)}
                  </span>
                  {active ? <span className="sr-only">(in progress)</span> : null}
                </li>
              );
            })}
          </ol>
          <div className="grid gap-2" aria-hidden="true">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function SessionEndedView({
  session,
  canAct = true,
}: {
  session: SessionDto;
  /** False for viewers: they can read the result but not restart or copy the session. */
  canAct?: boolean;
}) {
  const { t } = useTranslation();
  const ended = useSessionStore((s) => s.ended);
  const mode = useSessionStore((s) => s.mode);
  const recover = useRecoverSession(session.id);
  const resume = useResumeSession(session.id);
  const [forking, setForking] = useState(false);
  const status = ended?.status ?? session.status;
  const outcome = ended?.outcome ?? session.outcome;
  const prUrl = ended?.prUrl ?? session.prUrl;
  const recoverable = canAct && isRecoverableSessionStatus(status);
  // A finished session whose pull request is still open can be picked up again (spec §8.14).
  const resumable = canAct && status === 'COMPLETED' && outcome === 'PR_CREATED';
  const errorCode = ended?.errorCode ?? session.errorCode;

  let text: string;
  if (outcome) text = t(`session.ended.${outcome}`);
  else if (status === 'PAUSED') text = t('session.ended.paused');
  else if (status === 'TIMED_OUT') text = t('session.ended.timedOut');
  else if (status === 'ERRORED') text = t('session.ended.errored');
  else text = t('session.ended.none');

  return (
    <div className="flex flex-1 items-center justify-center p-6" data-testid="session-ended">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle as="h2">{t('session.ended.title')}</CardTitle>
          <CardDescription>{text}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {errorCode && status === 'ERRORED' ? (
            <ErrorBanner error={ApiError.fromCode(errorCode)} compact />
          ) : null}
          {recover.error ? <ErrorBanner error={recover.error} /> : null}
          {resume.error ? <ErrorBanner error={resume.error} /> : null}
          <div className="flex flex-wrap gap-2">
            {prUrl ? (
              <Button asChild>
                <a href={prUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden="true" />
                  {t('session.ended.viewPr')}
                </a>
              </Button>
            ) : null}
            {recoverable ? (
              <Button
                onClick={() =>
                  recover.mutate(undefined, {
                    // Back to provisioning; live session_status events take over from here.
                    onSuccess: (s) => backToProvisioning(s.status),
                  })
                }
                loading={recover.isPending}
              >
                <RotateCcw aria-hidden="true" />
                {t('session.ended.recover')}
              </Button>
            ) : null}
            {resumable ? (
              <Button
                onClick={() =>
                  resume.mutate(undefined, { onSuccess: (s) => backToProvisioning(s.status) })
                }
                loading={resume.isPending}
              >
                <Play aria-hidden="true" />
                {t('session.resume.title')}
              </Button>
            ) : null}
            {canAct ? (
              <Button variant="outline" onClick={() => setForking(true)}>
                <GitFork aria-hidden="true" />
                {(mode ?? session.mode) === 'PRO'
                  ? t('session.fork.action')
                  : t('session.fork.actionSimple')}
              </Button>
            ) : null}
            <Button variant="outline" asChild>
              <Link
                to={`/orgs/${encodeURIComponent(session.orgId)}/sessions/${encodeURIComponent(session.id)}`}
              >
                {t('session.ended.history')}
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
      {forking ? <ForkDialog sessionId={session.id} onClose={() => setForking(false)} /> : null}
    </div>
  );
}
