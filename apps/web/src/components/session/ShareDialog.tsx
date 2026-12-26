/**
 * Share dialog (spec §8.18): invite an organization member to watch (viewer) or work
 * with you (co-editor), change a person's role and remove people. The list follows the
 * live `share_updated` message, so two people sharing at once stay in sync.
 *
 * Focus is trapped in the dialog and returns to the Share button on close; results are
 * announced in a polite live region.
 */
import {
  MAX_SESSION_COLLABORATORS,
  ShareRoleSchema,
  shareSessionBodySchema,
  type ShareRole,
  type SessionCollaboratorDto,
} from '@loose/shared';
import { UserMinus, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MutationError } from '@/components/errors/MutationError';
import { useErrorHandler } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, NativeSelect } from '@/components/ui/input';
import { useMembers } from '@/hooks/api/orgs';
import { useCollaborators, useShareSession, useUnshareSession } from '@/hooks/api/platform';
import { ApiError } from '@/lib/errors';
import { initials } from '@/lib/utils';

/**
 * The catalog words these codes for the caller ("you're not a member…"), but while sharing
 * they describe the person being invited — so the dialog words them itself.
 */
function shareErrorText(error: unknown, t: (key: string, o?: Record<string, unknown>) => string) {
  switch (ApiError.from(error).code) {
    case 'LSE-ORG-001':
      return t('session.collab.errNotMember');
    case 'LSE-ORG-002':
      return t('session.collab.errViewerOnly');
    case 'LSE-CONF-001':
      return t('session.collab.errAlreadyHasAccess');
    case 'LSE-VAL-001':
      return t('session.collab.limit', { max: MAX_SESSION_COLLABORATORS });
    default:
      return undefined;
  }
}

export function ShareDialog({
  sessionId,
  orgId,
  isAdmin,
  liveCollaborators,
}: {
  sessionId: string;
  orgId: string;
  /** Org admins can list members, which powers the email suggestions. */
  isAdmin: boolean;
  /** Latest `share_updated` list from the socket (null = none yet). */
  liveCollaborators: SessionCollaboratorDto[] | null;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<ShareRole>('VIEWER');
  const [emailError, setEmailError] = useState('');
  const [note, setNote] = useState('');

  const query = useCollaborators(sessionId, { enabled: open });
  const members = useMembers(orgId, { enabled: open && isAdmin });
  const share = useShareSession(sessionId);
  const unshare = useUnshareSession(sessionId);
  const handleError = useErrorHandler();

  // The socket is the freshest source; REST seeds the list on first open.
  const collaborators = liveCollaborators ?? query.data ?? null;
  const pending = share.isPending || unshare.isPending;

  const nameOf = (c: SessionCollaboratorDto) => c.name ?? c.email;

  const reset = () => {
    setEmail('');
    setRole('VIEWER');
    setEmailError('');
    setNote('');
    share.reset();
    unshare.reset();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError(t('session.collab.emailRequired'));
      return;
    }
    const parsed = shareSessionBodySchema.safeParse({ email: trimmed, role });
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message ?? t('session.collab.emailRequired'));
      return;
    }
    setEmailError('');
    share.mutate(parsed.data, {
      onSuccess: (c) => {
        setNote(t('session.collab.shared', { name: nameOf(c) }));
        setEmail('');
      },
      onError: (err) => {
        if (!shareErrorText(err, t)) handleError(err);
      },
    });
  };

  const changeRole = (c: SessionCollaboratorDto, next: ShareRole) => {
    if (next === c.role) return;
    share.mutate(
      { userId: c.userId, role: next },
      {
        onError: (err) => {
          if (!shareErrorText(err, t)) handleError(err);
        },
      },
    );
  };

  const remove = (c: SessionCollaboratorDto) => {
    unshare.mutate(c.userId, {
      onSuccess: () => setNote(t('session.collab.removed', { name: nameOf(c) })),
      onError: (err) => handleError(err),
    });
  };

  const shareError = share.error && !emailError ? shareErrorText(share.error, t) : undefined;

  const suggestions = (members.data ?? []).map((m) => m.user.email);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Users aria-hidden="true" />
          {t('session.collab.share')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('session.collab.shareTitle')}</DialogTitle>
          <DialogDescription>{t('session.collab.shareDescription')}</DialogDescription>
        </DialogHeader>

        <form
          onSubmit={submit}
          noValidate
          className="grid gap-3"
          aria-label={t('session.collab.shareTitle')}
        >
          <Field
            id="share-email"
            label={t('session.collab.shareEmail')}
            description={t('session.collab.shareEmailHelp')}
            error={emailError || undefined}
            required
          >
            {(aria) => (
              <Input
                {...aria}
                type="email"
                autoComplete="off"
                list={suggestions.length > 0 ? 'share-email-suggestions' : undefined}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}
          </Field>
          {suggestions.length > 0 ? (
            <datalist id="share-email-suggestions">
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          ) : null}
          <Field id="share-role" label={t('session.collab.shareRole')}>
            {(aria) => (
              <NativeSelect
                {...aria}
                value={role}
                onChange={(e) => setRole(ShareRoleSchema.parse(e.target.value))}
              >
                <option value="VIEWER">{t('session.collab.roleViewerOption')}</option>
                <option value="CO_EDITOR">{t('session.collab.roleCoEditorOption')}</option>
              </NativeSelect>
            )}
          </Field>
          {shareError ? (
            <p className="text-sm font-medium text-destructive" role="alert">
              {shareError}
            </p>
          ) : (
            <MutationError error={share.error ?? unshare.error} />
          )}
          <div>
            <Button type="submit" loading={share.isPending}>
              {t('session.collab.shareSubmit')}
            </Button>
          </div>
        </form>

        <section aria-labelledby="share-people-title" className="grid gap-2">
          <h3 id="share-people-title" className="text-sm font-medium">
            {t('session.collab.sharedWith')}
          </h3>
          {collaborators === null ? (
            query.isError ? (
              <QueryError error={query.error} onRetry={() => void query.refetch()} />
            ) : (
              <LoadingBlock rows={1} />
            )
          ) : collaborators.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('session.collab.nobody')}</p>
          ) : (
            <ul aria-label={t('session.collab.sharedWith')} className="divide-y rounded-md border">
              {collaborators.map((c) => (
                <li key={c.userId} className="flex flex-wrap items-center gap-2 p-2">
                  <Avatar className="size-7">
                    {c.avatarUrl ? <AvatarImage src={c.avatarUrl} alt="" /> : null}
                    <AvatarFallback className="text-[10px]">{initials(nameOf(c))}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{nameOf(c)}</p>
                    {c.name ? (
                      <p className="truncate text-xs text-muted-foreground">{c.email}</p>
                    ) : null}
                  </div>
                  <label className="sr-only" htmlFor={`share-role-${c.userId}`}>
                    {t('session.collab.changeRole', { name: nameOf(c) })}
                  </label>
                  <NativeSelect
                    id={`share-role-${c.userId}`}
                    className="h-8 w-auto text-xs"
                    value={c.role}
                    disabled={pending}
                    onChange={(e) => changeRole(c, ShareRoleSchema.parse(e.target.value))}
                  >
                    <option value="VIEWER">{t('session.collab.roleViewerOption')}</option>
                    <option value="CO_EDITOR">{t('session.collab.roleCoEditorOption')}</option>
                  </NativeSelect>
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => remove(c)}>
                    <UserMinus aria-hidden="true" />
                    <span className="sr-only">
                      {t('session.collab.remove', { name: nameOf(c) })}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
            {note}
          </p>
        </section>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('common.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
