import {
  API_TOKEN_SCOPE_DESCRIPTIONS,
  API_TOKEN_SCOPES,
  createApiTokenBodySchema,
  zodIssuesToFieldErrors,
  type ApiTokenDto,
  type ApiTokenScope,
} from '@loose/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { fieldErrorOf, MutationError } from '@/components/errors/MutationError';
import { toastSuccess, useErrorHandler } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { CopyField } from '@/components/org/InviteModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Checkbox, Input, NativeSelect } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useApiTokens, useCreateApiToken, useDeleteApiToken } from '@/hooks/api/keys';
import { useOrgs } from '@/hooks/api/orgs';
import { formatDate, formatRelative } from '@/lib/utils';

const SCOPE_LABELS: Record<ApiTokenScope, string> = {
  'org:read': 'Read organization',
  'projects:read': 'Read projects',
  'sessions:read': 'Read sessions',
  'sessions:write': 'Start and control sessions',
  'runs:read': 'Read headless runs',
  'runs:write': 'Start headless runs',
};

/** One-click scope sets. A `:write` scope never implies its `:read` twin, so presets list both. */
const SCOPE_PRESETS: { id: string; label: string; scopes: ApiTokenScope[] }[] = [
  {
    id: 'read-only',
    label: 'Read only',
    scopes: ['org:read', 'projects:read', 'sessions:read', 'runs:read'],
  },
  {
    id: 'cli-ci',
    label: 'CLI & CI runs',
    scopes: ['org:read', 'projects:read', 'runs:read', 'runs:write'],
  },
];

const EXPIRY_OPTIONS = [
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: '1 year' },
  { value: '', label: 'Never' },
];

function CreateTokenForm() {
  const orgs = useOrgs();
  const create = useCreateApiToken();
  const handleError = useErrorHandler();
  const [name, setName] = useState('');
  const [orgId, setOrgId] = useState('');
  const [scopes, setScopes] = useState<ApiTokenScope[]>(['org:read', 'projects:read']);
  const [expiry, setExpiry] = useState('90');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  /** The raw token — held only while the reveal dialog is open. */
  const [revealed, setRevealed] = useState<string | null>(null);

  const selectedOrg = orgId || orgs.data?.[0]?.id || '';
  const err = (p: string) => errors[p]?.[0] ?? fieldErrorOf(create.error, p);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = createApiTokenBodySchema.safeParse({
      orgId: selectedOrg,
      name,
      scopes,
      ...(expiry ? { expiresInDays: Number(expiry) } : {}),
    });
    if (!parsed.success) {
      setErrors(zodIssuesToFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    create.mutate(parsed.data, {
      onSuccess: (res) => {
        setRevealed(res.token);
        create.reset(); // drop the raw token from the mutation cache
        setName('');
      },
      onError: (error) => handleError(error),
    });
  };

  if (orgs.isPending) return <LoadingBlock rows={1} />;
  if ((orgs.data ?? []).length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Join or create an organization to create API tokens. Each token is scoped to one
        organization.
      </p>
    );
  }

  return (
    <>
      <form
        className="grid gap-4"
        onSubmit={onSubmit}
        noValidate
        aria-labelledby="create-token-title"
      >
        <h3 id="create-token-title" className="font-medium">
          Create a token
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="token-name" label="Name" error={err('name')} required>
            {(aria) => (
              <Input
                {...aria}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="CI pipeline"
              />
            )}
          </Field>
          <Field id="token-org" label="Organization" error={err('orgId')} required>
            {(aria) => (
              <NativeSelect
                {...aria}
                value={selectedOrg}
                onChange={(e) => setOrgId(e.target.value)}
              >
                {(orgs.data ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field id="token-expiry" label="Expires">
            {(aria) => (
              <NativeSelect {...aria} value={expiry} onChange={(e) => setExpiry(e.target.value)}>
                {EXPIRY_OPTIONS.map((o) => (
                  <option key={o.label} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </div>
        <fieldset
          className="grid gap-2"
          aria-describedby={['token-scopes-help', err('scopes') ? 'token-scopes-error' : '']
            .filter(Boolean)
            .join(' ')}
        >
          <legend className="mb-1 text-sm font-medium">Scopes</legend>
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Scope presets"
          >
            <span className="text-xs text-muted-foreground">Presets:</span>
            {SCOPE_PRESETS.map((p) => (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setScopes(p.scopes)}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {API_TOKEN_SCOPES.map((s) => (
              <label key={s} className="flex items-start gap-2 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={scopes.includes(s)}
                  onChange={(e) =>
                    setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))
                  }
                />
                <span>
                  {SCOPE_LABELS[s]} <code className="text-xs text-muted-foreground">{s}</code>
                  <span className="block text-xs text-muted-foreground">
                    {API_TOKEN_SCOPE_DESCRIPTIONS[s]}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <p id="token-scopes-help" className="text-xs text-muted-foreground">
            A <code>:write</code> scope does not include its <code>:read</code> twin. The CLI and
            SDK need <code>runs:write</code> to start a run and <code>runs:read</code> to follow it.
          </p>
          {err('scopes') ? (
            <p
              id="token-scopes-error"
              className="text-xs font-medium text-destructive"
              role="alert"
            >
              {err('scopes')}
            </p>
          ) : null}
        </fieldset>
        <MutationError error={create.error} />
        <div>
          <Button type="submit" loading={create.isPending}>
            <Plus aria-hidden="true" />
            Create token
          </Button>
        </div>
      </form>
      <Dialog open={revealed !== null} onOpenChange={(o) => !o && setRevealed(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copy your new token</DialogTitle>
            <DialogDescription>
              This is the only time the token is shown. Store it somewhere safe, like a password
              manager or your CI secrets.
            </DialogDescription>
          </DialogHeader>
          {revealed ? <CopyField id="new-token" label="Token" value={revealed} /> : null}
          <div className="grid gap-1 text-xs text-muted-foreground">
            <p>Use it with the loose CLI:</p>
            <pre className="overflow-x-auto rounded-md bg-muted p-2 font-mono">
              {
                'loose login --token <paste the token>\nloose run "Fix the failing tests" --project my-app --pr'
              }
            </pre>
          </div>
          <DialogFooter>
            <Button onClick={() => setRevealed(null)}>I&apos;ve copied it</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function TokenList() {
  const tokens = useApiTokens();
  const orgs = useOrgs();
  const del = useDeleteApiToken();
  const [toDelete, setToDelete] = useState<ApiTokenDto | null>(null);
  const orgName = (id: string) => orgs.data?.find((o) => o.id === id)?.name ?? id;

  if (tokens.isPending) return <LoadingBlock rows={1} />;
  if (tokens.isError)
    return <QueryError error={tokens.error} onRetry={() => void tokens.refetch()} />;
  if (tokens.data.length === 0)
    return <p className="text-sm text-muted-foreground">No tokens yet.</p>;

  return (
    <>
      <Table aria-label="Your API tokens">
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Organization</TableHead>
            <TableHead>Scopes</TableHead>
            <TableHead>Last used</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tokens.data.map((t) => (
            <TableRow key={t.id}>
              <TableCell className="font-medium">{t.name}</TableCell>
              <TableCell>{orgName(t.orgId)}</TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  {t.scopes.map((s) => (
                    <Badge key={s} variant="outline">
                      {s}
                    </Badge>
                  ))}
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {formatRelative(t.lastUsedAt)}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {t.expiresAt ? formatDate(t.expiresAt) : 'Never'}
              </TableCell>
              <TableCell className="text-right">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setToDelete(t)}
                  aria-label={`Delete token ${t.name}`}
                >
                  <Trash2 aria-hidden="true" />
                  Delete
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => {
          if (!o) {
            setToDelete(null);
            del.reset();
          }
        }}
        title="Delete token?"
        description={`Anything using “${toDelete?.name ?? ''}” will stop working immediately.`}
        confirmLabel="Delete token"
        destructive
        loading={del.isPending}
        error={del.error}
        onConfirm={() => {
          if (!toDelete) return;
          del.mutate(toDelete.id, {
            onSuccess: () => {
              toastSuccess('Token deleted');
              setToDelete(null);
            },
          });
        }}
      />
    </>
  );
}

export function TokensSection() {
  return (
    <Card id="tokens" aria-labelledby="tokens-title" className="scroll-mt-20">
      <CardHeader>
        <CardTitle id="tokens-title" as="h2">
          Personal API tokens
        </CardTitle>
        <CardDescription>
          For the loose CLI, SDK and automations. Tokens act as you, limited to one organization and
          the scopes you pick.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <TokenList />
        <CreateTokenForm />
      </CardContent>
    </Card>
  );
}
