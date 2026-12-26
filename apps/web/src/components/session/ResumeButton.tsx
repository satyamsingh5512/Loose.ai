/**
 * Resume a stopped session from the history (spec §8.14): paused, failed and timed-out
 * sessions come back from their saved progress; a finished session with an open pull
 * request is re-opened on that branch. Success opens the session screen, which shows the
 * workspace being set up again.
 */
import type { SessionDto } from '@loose/shared';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { MutationError } from '@/components/errors/MutationError';
import { useErrorHandler } from '@/components/errors/notify';
import { Button } from '@/components/ui/button';
import { useResumeSession } from '@/hooks/api/platform';

/** Stopped sessions the server can bring back (LSE-CONF-001 for anything else). */
export function isResumableSession(s: Pick<SessionDto, 'status' | 'outcome'>): boolean {
  if (s.status === 'PAUSED' || s.status === 'ERRORED' || s.status === 'TIMED_OUT') return true;
  return s.status === 'COMPLETED' && s.outcome === 'PR_CREATED';
}

/** Owners and (non-viewer) participants; without `access` only the owner. */
export function canResumeSession(
  s: Pick<SessionDto, 'userId' | 'access'>,
  meId: string | null,
): boolean {
  if (s.access) return s.access.role !== 'viewer';
  return meId !== null && s.userId === meId;
}

export function ResumeButton({
  session,
  size = 'default',
  showError = true,
}: {
  session: Pick<SessionDto, 'id' | 'projectName' | 'status' | 'outcome'>;
  size?: 'default' | 'sm';
  /** Inline banner for banner-class errors (off in dense table rows: always a toast there). */
  showError?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const resume = useResumeSession(session.id);
  const handleError = useErrorHandler();
  return (
    <>
      <Button
        size={size}
        variant={size === 'sm' ? 'outline' : 'default'}
        loading={resume.isPending}
        onClick={() =>
          resume.mutate(undefined, {
            onSuccess: (s) => navigate(`/session/${encodeURIComponent(s.id)}`),
            onError: (err) => handleError(err, showError ? {} : { forceToast: true }),
          })
        }
      >
        <Play aria-hidden="true" />
        {t('session.resume.action')}
        <span className="sr-only"> {session.projectName}</span>
      </Button>
      {showError ? <MutationError error={resume.error} /> : null}
    </>
  );
}
