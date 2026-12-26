/**
 * Take over / release control and the notices that explain why the composer is read-only
 * (spec §8.18). Wording lives in the `session.collab` strings; error codes are worded by
 * the shared catalog (LSE-AGT-017, LSE-ORG-009, LSE-CONF-001, …).
 */
import { LogOut, Undo2, UserCog } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toastSuccess, useErrorHandler } from '@/components/errors/notify';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useReleaseControl, useTakeOver, useUnshareSession } from '@/hooks/api/platform';
import { ApiError } from '@/lib/errors';
import type { SessionAccessView } from './collab';

/** "Take over in Pro" for eligible developers, "Release control" for whoever may hand it back. */
export function ControlButtons({
  sessionId,
  access,
  onLockedToSimple,
}: {
  sessionId: string;
  access: SessionAccessView;
  /** The server refused the Pro switch (LSE-ORG-009): stop offering take-over. */
  onLockedToSimple: () => void;
}) {
  const { t } = useTranslation();
  const takeOver = useTakeOver(sessionId);
  const release = useReleaseControl(sessionId);
  const handleError = useErrorHandler();
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      {access.canTakeOver ? (
        <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
          <UserCog aria-hidden="true" />
          {t('session.collab.takeOver')}
        </Button>
      ) : null}
      {access.canRelease ? (
        <Button
          size="sm"
          variant="outline"
          loading={release.isPending}
          onClick={() =>
            release.mutate(undefined, {
              onSuccess: () => toastSuccess(t('session.collab.released')),
              onError: (err) => handleError(err),
            })
          }
        >
          <Undo2 aria-hidden="true" />
          {t('session.collab.release')}
        </Button>
      ) : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={(o) => {
          setConfirming(o);
          if (!o) takeOver.reset();
        }}
        title={t('session.collab.takeOverTitle')}
        description={t('session.collab.takeOverDescription')}
        confirmLabel={t('session.collab.takeOverConfirm')}
        loading={takeOver.isPending}
        error={takeOver.error}
        onConfirm={() =>
          takeOver.mutate(undefined, {
            onSuccess: () => {
              setConfirming(false);
              toastSuccess(t('session.collab.tookOver'));
            },
            onError: (err) => {
              // Locked to Simple by the organization: nothing to retry.
              if (ApiError.from(err).code === 'LSE-ORG-009') {
                setConfirming(false);
                onLockedToSimple();
              }
              handleError(err);
            },
          })
        }
      />
    </>
  );
}

/** Collaborators (not the owner) can step out of a shared session. */
export function LeaveButton({
  sessionId,
  orgId,
  meId,
}: {
  sessionId: string;
  orgId: string;
  meId: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const unshare = useUnshareSession(sessionId);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <LogOut aria-hidden="true" />
        {t('session.collab.leave')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) unshare.reset();
        }}
        title={t('session.collab.leaveTitle')}
        description={t('session.collab.leaveDescription')}
        confirmLabel={t('session.collab.leaveConfirm')}
        destructive
        loading={unshare.isPending}
        error={unshare.error}
        onConfirm={() =>
          unshare.mutate(meId, {
            onSuccess: () => navigate(`/orgs/${encodeURIComponent(orgId)}`, { replace: true }),
          })
        }
      />
    </>
  );
}

/**
 * Why you can't type: view-only access or somebody else in control (and, for the
 * controller, what that means for the owner). Polite live region — it changes live.
 */
export function CollabNotice({
  access,
  controllerName,
}: {
  access: SessionAccessView;
  controllerName: string | null;
}) {
  const { t } = useTranslation();
  let text: string | null = null;
  if (access.isViewer) text = t('session.collab.viewerNotice');
  else if (access.controlledByOther) {
    text = t('session.collab.controlledBy', {
      name: controllerName ?? t('session.collab.someone'),
    });
  } else if (access.isController) text = t('session.collab.youControl');
  return (
    <div role="status" data-testid="collab-notice">
      {text ? (
        <Alert variant="warning" role="note" className="rounded-none border-x-0 border-t-0">
          <AlertDescription>{text}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
