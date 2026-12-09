import { ExternalLink, GitMerge, GitPullRequest, Trash2, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorBanner } from '@/components/errors/ErrorBanner';
import { toastSuccess } from '@/components/errors/notify';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Checkbox, Input } from '@/components/ui/input';
import { DisabledReason } from '@/components/ui/tooltip';
import {
  useCommitToMain,
  useCreatePr,
  useDiscardSession,
  useRunCommand,
} from '@/hooks/api/sessions';
import { newIdempotencyKey } from '@/lib/utils';
import type { ActionBarState } from './logic';

function CreatePrDialog({
  sessionId,
  open,
  onOpenChange,
}: {
  sessionId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { t } = useTranslation();
  const create = useCreatePr(sessionId);
  const [title, setTitle] = useState('');
  const [draft, setDraft] = useState(false);
  // One key per dialog opening: retries of the same click are de-duplicated server-side.
  const [key, setKey] = useState(newIdempotencyKey);
  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) {
      create.reset();
      setKey(newIdempotencyKey());
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('session.actions.prDialogTitle')}</DialogTitle>
          <DialogDescription>{t('session.actions.prDialogDescription')}</DialogDescription>
        </DialogHeader>
        <form
          id="create-pr-form"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(
              {
                body: { ...(title.trim() ? { title: title.trim() } : {}), draft },
                idempotencyKey: key,
              },
              {
                onSuccess: () => {
                  toastSuccess(t('session.ended.PR_CREATED'));
                  close(false);
                },
              },
            );
          }}
        >
          <Field
            id="pr-title"
            label={t('session.actions.prTitle')}
            description={t('session.actions.prTitleHelp')}
          >
            {(aria) => (
              <Input
                {...aria}
                value={title}
                maxLength={256}
                onChange={(e) => setTitle(e.target.value)}
              />
            )}
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={draft} onChange={(e) => setDraft(e.target.checked)} />
            {t('session.actions.draft')}
          </label>
        </form>
        {create.error ? <ErrorBanner error={create.error} /> : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)} disabled={create.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="create-pr-form" loading={create.isPending}>
            <GitPullRequest aria-hidden="true" />
            {t('session.actions.createPr')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ActionButton({
  state,
  onClick,
  children,
  variant,
}: {
  state: ActionBarState[keyof ActionBarState];
  onClick?: () => void;
  children: ReactNode;
  variant?: 'default' | 'outline' | 'destructive' | 'secondary';
}) {
  if (!state.visible) return null;
  return (
    <DisabledReason reason={state.enabled ? null : state.reason}>
      <Button
        variant={variant ?? 'outline'}
        size="sm"
        disabled={!state.enabled}
        aria-disabled={!state.enabled || undefined}
        onClick={onClick}
      >
        {children}
      </Button>
    </DisabledReason>
  );
}

export function ActionBar({
  sessionId,
  state,
  prUrl,
}: {
  sessionId: string;
  state: ActionBarState;
  prUrl: string | null;
}) {
  const { t } = useTranslation();
  const [prOpen, setPrOpen] = useState(false);
  const [commitOpen, setCommitOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const commit = useCommitToMain(sessionId);
  const discard = useDiscardSession(sessionId);
  const undo = useRunCommand(sessionId);
  const [commitKey, setCommitKey] = useState(newIdempotencyKey);
  const [discardKey, setDiscardKey] = useState(newIdempotencyKey);

  return (
    <footer
      className="flex flex-wrap items-center gap-2 border-t bg-background px-3 py-2"
      aria-label="Session actions"
    >
      <ActionButton state={state.undo} onClick={() => setUndoOpen(true)}>
        <Undo2 aria-hidden="true" />
        {t('session.actions.undo')}
      </ActionButton>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {prUrl ? (
          <Button size="sm" variant="link" asChild>
            <a href={prUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              {t('session.ended.viewPr')}
            </a>
          </Button>
        ) : null}
        <ActionButton state={state.discard} variant="outline" onClick={() => setDiscardOpen(true)}>
          <Trash2 aria-hidden="true" />
          {t('session.actions.discard')}
        </ActionButton>
        <ActionButton
          state={state.commitToMain}
          variant="secondary"
          onClick={() => setCommitOpen(true)}
        >
          <GitMerge aria-hidden="true" />
          {t('session.actions.commitToMain')}
        </ActionButton>
        <ActionButton state={state.createPr} variant="default" onClick={() => setPrOpen(true)}>
          <GitPullRequest aria-hidden="true" />
          {t('session.actions.createPr')}
        </ActionButton>
      </div>
      <CreatePrDialog sessionId={sessionId} open={prOpen} onOpenChange={setPrOpen} />
      <ConfirmDialog
        open={undoOpen}
        onOpenChange={(o) => {
          setUndoOpen(o);
          if (!o) undo.reset();
        }}
        title={t('session.actions.undoDialogTitle')}
        description={t('session.actions.undoDialogDescription')}
        confirmLabel={t('session.actions.confirmUndo')}
        destructive
        loading={undo.isPending}
        onConfirm={() =>
          // `/undo` rewinds the latest checkpoint (code + conversation) server-side.
          undo.mutate({ command: 'undo' }, { onSuccess: () => setUndoOpen(false) })
        }
      >
        {undo.error ? <ErrorBanner error={undo.error} /> : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={commitOpen}
        onOpenChange={(o) => {
          setCommitOpen(o);
          if (!o) {
            commit.reset();
            setCommitKey(newIdempotencyKey());
          }
        }}
        title={t('session.actions.commitDialogTitle')}
        description={t('session.actions.commitDialogDescription')}
        confirmLabel={t('session.actions.commitToMain')}
        loading={commit.isPending}
        onConfirm={() =>
          commit.mutate(
            { body: { mergeMethod: 'squash' }, idempotencyKey: commitKey },
            {
              onSuccess: () => {
                toastSuccess(t('session.ended.COMMITTED_TO_MAIN'));
                setCommitOpen(false);
              },
            },
          )
        }
      >
        {commit.error ? <ErrorBanner error={commit.error} /> : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={(o) => {
          setDiscardOpen(o);
          if (!o) {
            discard.reset();
            setDiscardKey(newIdempotencyKey());
          }
        }}
        title={t('session.actions.discardDialogTitle')}
        description={t('session.actions.discardDialogDescription')}
        confirmLabel={t('session.actions.confirmDiscard')}
        destructive
        loading={discard.isPending}
        onConfirm={() =>
          discard.mutate(
            { body: {}, idempotencyKey: discardKey },
            { onSuccess: () => setDiscardOpen(false) },
          )
        }
      >
        {discard.error ? <ErrorBanner error={discard.error} /> : null}
      </ConfirmDialog>
    </footer>
  );
}
