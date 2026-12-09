import {
  createInviteBodySchema,
  INVITE_DEFAULT_EXPIRY_DAYS,
  InviteRoleSchema,
  zodIssuesToFieldErrors,
  type CreateInviteResponse,
  type InviteRole,
} from '@loose/shared';
import { Check, Copy, Link2, Mail, UserPlus } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { fieldErrorOf, MutationError } from '@/components/errors/MutationError';
import { toastSuccess, useErrorHandler } from '@/components/errors/notify';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCreateInvite } from '@/hooks/api/orgs';
import { copyToClipboard } from '@/lib/utils';

const ROLE_LABELS: Record<InviteRole, string> = {
  ADMIN: 'Admin — manage projects, members and settings',
  MEMBER: 'Member — start sessions on ready projects',
  VIEWER: 'Viewer — browse only',
};

const EXPIRY_OPTIONS = [1, 3, 7, 14, 30];

export function CopyField({ id, label, value }: { id: string; label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className="font-mono text-xs"
        />
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            const ok = await copyToClipboard(value);
            setCopied(ok);
            if (ok) setTimeout(() => setCopied(false), 2000);
          }}
          aria-label={copied ? 'Copied' : `Copy ${label.toLowerCase()}`}
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copied to clipboard' : ''}
      </span>
    </div>
  );
}

/** Create an email or shareable-link invite. Shows the link once on success. */
export function InviteForm({ orgId, onDone }: { orgId: string; onDone?: () => void }) {
  const [kind, setKind] = useState<'email' | 'link'>('email');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InviteRole>('MEMBER');
  const [expiresInDays, setExpiresInDays] = useState(INVITE_DEFAULT_EXPIRY_DAYS);
  const [localErrors, setLocalErrors] = useState<Record<string, string[]>>({});
  const [created, setCreated] = useState<Pick<
    CreateInviteResponse,
    'url' | 'email' | 'role'
  > | null>(null);
  const create = useCreateInvite(orgId);
  const handleError = useErrorHandler();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const body = { ...(kind === 'email' ? { email } : {}), role, expiresInDays };
    const parsed = createInviteBodySchema.safeParse(body);
    if (!parsed.success) {
      setLocalErrors(zodIssuesToFieldErrors(parsed.error.issues));
      return;
    }
    if (kind === 'email' && !parsed.data.email) {
      setLocalErrors({ email: ['Enter an email address'] });
      return;
    }
    setLocalErrors({});
    create.mutate(parsed.data, {
      onSuccess: (inv) => {
        // Keep only what we display; the raw token lives in the URL shown once.
        setCreated({ url: inv.url, email: inv.email, role: inv.role });
        create.reset(); // drop the raw token from the mutation cache
        toastSuccess(
          inv.email ? `Invite created for ${inv.email}` : 'Shareable invite link created',
        );
        setEmail('');
      },
      onError: (err) => handleError(err),
    });
  };

  if (created) {
    return (
      <div className="grid gap-4">
        <p className="text-sm text-muted-foreground">
          {created.email
            ? `Send this link to ${created.email}. It works once, for that email address only.`
            : 'Anyone with this link can join until it expires or you revoke it.'}{' '}
          You won&apos;t be able to see this link again.
        </p>
        <CopyField id="invite-url" label="Invite link" value={created.url} />
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setCreated(null);
            }}
          >
            Create another
          </Button>
          {onDone ? <Button onClick={onDone}>Done</Button> : null}
        </div>
      </div>
    );
  }

  const emailError = localErrors.email?.[0] ?? fieldErrorOf(create.error, 'email');

  return (
    <form className="grid gap-4" onSubmit={onSubmit} noValidate>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Invite by</legend>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="invite-kind"
              value="email"
              checked={kind === 'email'}
              onChange={() => setKind('email')}
              className="accent-primary"
            />
            <Mail className="size-4" aria-hidden="true" /> Email
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="invite-kind"
              value="link"
              checked={kind === 'link'}
              onChange={() => setKind('link')}
              className="accent-primary"
            />
            <Link2 className="size-4" aria-hidden="true" /> Shareable link
          </label>
        </div>
      </fieldset>
      {kind === 'email' ? (
        <Field id="invite-email" label="Email address" error={emailError} required>
          {(aria) => (
            <Input
              {...aria}
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@company.com"
            />
          )}
        </Field>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor="invite-role">Role</Label>
        <Select value={role} onValueChange={(v) => setRole(InviteRoleSchema.parse(v))}>
          <SelectTrigger id="invite-role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {InviteRoleSchema.options.map((r) => (
              <SelectItem key={r} value={r}>
                {ROLE_LABELS[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="invite-expiry">Expires after</Label>
        <Select value={String(expiresInDays)} onValueChange={(v) => setExpiresInDays(Number(v))}>
          <SelectTrigger id="invite-expiry">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EXPIRY_OPTIONS.map((d) => (
              <SelectItem key={d} value={String(d)}>
                {d === 1 ? '1 day' : `${d} days`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <MutationError error={create.error} />
      <div className="flex justify-end">
        <Button type="submit" loading={create.isPending}>
          <UserPlus aria-hidden="true" />
          Create invite
        </Button>
      </div>
    </form>
  );
}

export function InviteModal({ orgId, trigger }: { orgId: string; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <UserPlus aria-hidden="true" />
            Invite people
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite people</DialogTitle>
          <DialogDescription>
            Invite by email (single use) or create a link anyone on your team can use.
          </DialogDescription>
        </DialogHeader>
        {open ? <InviteForm orgId={orgId} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
