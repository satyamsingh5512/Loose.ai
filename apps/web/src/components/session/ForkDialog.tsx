/**
 * Fork a session (spec §8.14): from a checkpoint ("Fork from here") or from the latest
 * saved state. The fork is a new session in the caller's name (own key, budget and
 * concurrency); the original is left untouched.
 *
 * LSE-SBX-015 means that exact point can't be copied any more — the dialog then offers
 * the latest saved version instead.
 */
import { GitFork } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { MutationError } from '@/components/errors/MutationError';
import { toastSuccess } from '@/components/errors/notify';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useForkSession } from '@/hooks/api/platform';
import { ApiError } from '@/lib/errors';

export function ForkDialog({
  sessionId,
  checkpoint,
  onClose,
}: {
  sessionId: string;
  /** Absent = fork the latest state. */
  checkpoint?: { id: string; label: string } | null | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const fork = useForkSession(sessionId);
  const gone = fork.error ? ApiError.from(fork.error).code === 'LSE-SBX-015' : false;

  const run = (checkpointId?: string) =>
    fork.mutate(checkpointId ? { checkpointId } : {}, {
      onSuccess: (session) => {
        toastSuccess(t('session.fork.confirm'));
        onClose();
        navigate(`/session/${encodeURIComponent(session.id)}`);
      },
    });

  return (
    <Dialog open onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {checkpoint
              ? t('session.fork.titleFrom', { label: checkpoint.label })
              : t('session.fork.title')}
          </DialogTitle>
          <DialogDescription>{t('session.fork.description')}</DialogDescription>
        </DialogHeader>
        <MutationError error={fork.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={fork.isPending}>
            {t('common.cancel')}
          </Button>
          {gone && checkpoint ? (
            <Button variant="secondary" onClick={() => run()} loading={fork.isPending}>
              {t('session.fork.latest')}
            </Button>
          ) : null}
          {gone && checkpoint ? null : (
            <Button onClick={() => run(checkpoint?.id)} loading={fork.isPending}>
              <GitFork aria-hidden="true" />
              {t('session.fork.confirm')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
