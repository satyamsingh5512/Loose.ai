import { createApiKeyBodySchema, type ApiKeyDto, type KeyStatus } from '@loose/shared';
import { KeyRound, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { fieldErrorOf, MutationError } from '@/components/errors/MutationError';
import { toastSuccess, useErrorHandler } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAddApiKey, useApiKeys, useDeleteApiKey, useRevalidateApiKey } from '@/hooks/api/keys';
import { ApiError } from '@/lib/errors';
import { formatDateTime, formatRelative } from '@/lib/utils';

const STATUS_VARIANT: Record<KeyStatus, BadgeProps['variant']> = {
  ACTIVE: 'success',
  INVALID: 'destructive',
  REVOKED: 'secondary',
  EXPIRED: 'warning',
};

export function KeyStatusBadge({ status }: { status: KeyStatus }) {
  return (
    <Badge variant={STATUS_VARIANT[status]} data-testid="key-status">
      {status}
    </Badge>
  );
}

/** Client-side hint while typing (the server does the real, live validation). */
function liveHint(key: string): { error?: string; hint?: string } {
  const trimmed = key.trim();
  if (!trimmed) return {};
  const r = createApiKeyBodySchema.shape.key.safeParse(trimmed);
  if (!r.success) return { error: r.error.issues[0]?.message ?? 'Check the key' };
  if (!trimmed.startsWith('sk-ant-')) {
    return { hint: "Anthropic keys usually start with “sk-ant-”. We'll check it with Anthropic." };
  }
  return { hint: 'Looks like an Anthropic key. We will check it with Anthropic when you save.' };
}

function AddKeyForm() {
  const [key, setKey] = useState('');
  const [label, setLabel] = useState('');
  const [touched, setTouched] = useState(false);
  const add = useAddApiKey();
  const handleError = useErrorHandler();

  const live = liveHint(key);
  const serverError = add.error ? ApiError.from(add.error) : null;
  // LSE-KEY-011 ("doesn't look like a valid key") belongs under the key field.
  const keyError =
    (touched ? live.error : undefined) ??
    (serverError?.code === 'LSE-KEY-011' ? serverError.userMessage : undefined) ??
    fieldErrorOf(add.error, 'key');

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    const parsed = createApiKeyBodySchema.safeParse({
      provider: 'anthropic',
      key,
      ...(label.trim() ? { label } : {}),
    });
    if (!parsed.success) return;
    add.mutate(parsed.data, {
      onSuccess: (saved) => {
        // Forget the raw key everywhere: input state and the mutation cache.
        setKey('');
        setLabel('');
        setTouched(false);
        add.reset();
        toastSuccess('API key saved', `Key ending in ${saved.last4} is active.`);
      },
      onError: (err) => {
        if (ApiError.from(err).code !== 'LSE-KEY-011') handleError(err);
      },
    });
  };

  return (
    <form className="grid gap-4" onSubmit={onSubmit} noValidate aria-labelledby="add-key-title">
      <h3 id="add-key-title" className="font-medium">
        Add an Anthropic API key
      </h3>
      <Field
        id="api-key-value"
        label="API key"
        required
        error={keyError}
        description={!keyError ? live.hint : undefined}
      >
        {(aria) => (
          <Input
            {...aria}
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              if (add.error) add.reset();
            }}
            onBlur={() => setTouched(Boolean(key))}
            placeholder="sk-ant-…"
            className="font-mono"
          />
        )}
      </Field>
      <Field id="api-key-label" label="Label (optional)" error={fieldErrorOf(add.error, 'label')}>
        {(aria) => (
          <Input
            {...aria}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Work key"
          />
        )}
      </Field>
      <MutationError error={add.error} hideCodes={['LSE-KEY-011']} />
      <div className="flex items-center gap-3">
        <Button type="submit" loading={add.isPending}>
          <ShieldCheck aria-hidden="true" />
          Validate &amp; save
        </Button>
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {add.isPending ? 'Checking your key with Anthropic…' : ''}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Your key is encrypted before it is stored and is never shown again — only its last 4
        characters.
      </p>
    </form>
  );
}

function KeyList() {
  const keys = useApiKeys();
  const revalidate = useRevalidateApiKey();
  const del = useDeleteApiKey();
  const handleError = useErrorHandler();
  const [toDelete, setToDelete] = useState<ApiKeyDto | null>(null);

  if (keys.isPending) return <LoadingBlock label="Loading API keys…" rows={2} />;
  if (keys.isError) return <QueryError error={keys.error} onRetry={() => void keys.refetch()} />;
  if (keys.data.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No keys yet. You can browse without one, but you&apos;ll need a key to start sessions.
      </p>
    );
  }

  return (
    <>
      <MutationError error={revalidate.error} />
      <Table aria-label="Your API keys">
        <TableHeader>
          <TableRow>
            <TableHead>Key</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Last checked</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.data.map((k) => (
            <TableRow key={k.id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
                  <div>
                    <div className="font-medium">{k.label ?? 'Anthropic key'}</div>
                    <div className="font-mono text-xs text-muted-foreground">
                      <span aria-hidden="true">••••</span>
                      <span className="sr-only">ending in </span>
                      {k.last4}
                    </div>
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <KeyStatusBadge status={k.status} />
              </TableCell>
              <TableCell className="text-muted-foreground">
                <time
                  dateTime={k.lastValidatedAt ?? undefined}
                  title={formatDateTime(k.lastValidatedAt)}
                >
                  {formatRelative(k.lastValidatedAt)}
                </time>
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={revalidate.isPending && revalidate.variables === k.id}
                    onClick={() =>
                      revalidate.mutate(k.id, {
                        onSuccess: (r) =>
                          r.status === 'ACTIVE'
                            ? toastSuccess('Key is working')
                            : toastSuccess(`Key status: ${r.status}`),
                        onError: (err) => handleError(err),
                      })
                    }
                    aria-label={`Re-check key ending in ${k.last4}`}
                  >
                    <RefreshCw aria-hidden="true" />
                    Re-check
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setToDelete(k)}
                    aria-label={`Delete key ending in ${k.last4}`}
                  >
                    <Trash2 aria-hidden="true" />
                    Delete
                  </Button>
                </div>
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
        title="Delete API key?"
        description={
          toDelete
            ? `The key ending in ${toDelete.last4} will be removed from loose.ai. It stays valid at Anthropic — revoke it there too if it's compromised.`
            : ''
        }
        confirmLabel="Delete key"
        destructive
        loading={del.isPending}
        error={del.error}
        onConfirm={() => {
          if (!toDelete) return;
          del.mutate(toDelete.id, {
            onSuccess: () => {
              toastSuccess('API key deleted');
              setToDelete(null);
            },
          });
        }}
      />
    </>
  );
}

export function ApiKeysSection() {
  return (
    <Card id="api-keys" aria-labelledby="api-keys-title" className="scroll-mt-20">
      <CardHeader>
        <CardTitle id="api-keys-title" as="h2">
          API keys
        </CardTitle>
        <CardDescription>
          loose.ai uses your own Anthropic key for sessions (bring your own key). Keys are checked
          live before they&apos;re saved.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <KeyList />
        <AddKeyForm />
      </CardContent>
    </Card>
  );
}
