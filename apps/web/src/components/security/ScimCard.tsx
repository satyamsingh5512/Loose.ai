import { API_PREFIX, createScimTokenBodySchema, type CreateScimTokenResponse } from '@loose/shared';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { fieldErrorOf, MutationError } from '@/components/errors/MutationError';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { FeatureOff, isFeatureOffError } from '@/components/ui/feature-off';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useCreateScimToken, useRevokeScimToken, useScimTokens } from '@/hooks/api/identity';
import { formatRelative } from '@/lib/utils';
import { CopyField } from './CopyField';

/** SCIM base URL as the IdP should call it (the web origin proxies /api in every deployment). */
export function scimBaseUrl(): string {
  return `${window.location.origin}${API_PREFIX}/scim/v2`;
}

export function ScimCard({
  orgId,
  isOwner,
  flagOn,
}: {
  orgId: string;
  isOwner: boolean;
  flagOn: boolean;
}) {
  const { t } = useTranslation();
  const query = useScimTokens(orgId, { enabled: flagOn && isOwner });
  const create = useCreateScimToken(orgId);
  const revoke = useRevokeScimToken(orgId);
  const [name, setName] = useState('');
  const [localError, setLocalError] = useState<string | undefined>();
  const [created, setCreated] = useState<CreateScimTokenResponse | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const title = t('orgSecurity.scim.title');

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = createScimTokenBodySchema.safeParse({ name });
    if (!parsed.success) {
      setLocalError(parsed.error.issues[0]?.message);
      return;
    }
    setLocalError(undefined);
    create.mutate(parsed.data, {
      onSuccess: (res) => {
        setCreated(res);
        setName('');
      },
    });
  };

  const closeToken = () => {
    // Forget the plaintext token the moment the dialog closes.
    setCreated(null);
    create.reset();
  };

  return (
    <Card id="scim" aria-labelledby="scim-title">
      <CardHeader>
        <CardTitle id="scim-title" as="h2">
          {title}
        </CardTitle>
        <CardDescription>{t('orgSecurity.scim.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!flagOn || isFeatureOffError(query.error) ? (
          <FeatureOff name={title} />
        ) : !isOwner ? (
          <p className="text-sm text-muted-foreground">{t('orgSecurity.ownerOnly')}</p>
        ) : (
          <>
            <CopyField id="scim-base" label={t('orgSecurity.scim.baseUrl')} value={scimBaseUrl()} />
            <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-end gap-2">
              <Field
                id="scim-token-name"
                label={t('orgSecurity.scim.tokenName')}
                error={localError ?? fieldErrorOf(create.error, 'name')}
                className="min-w-56 flex-1"
              >
                {(aria) => (
                  <Input
                    {...aria}
                    placeholder="Okta provisioning"
                    autoComplete="off"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                )}
              </Field>
              <Button type="submit" loading={create.isPending}>
                {t('orgSecurity.scim.create')}
              </Button>
            </form>
            <MutationError error={create.error} />
            {query.isPending ? (
              <LoadingBlock rows={1} label={t('common.loading')} />
            ) : query.isError ? (
              <QueryError error={query.error} onRetry={() => void query.refetch()} />
            ) : query.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('orgSecurity.scim.none')}</p>
            ) : (
              <ul aria-label={title} className="grid gap-2">
                {query.data.map((tok) => (
                  <li
                    key={tok.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm"
                  >
                    <span className="font-medium">{tok.name}</span>
                    {tok.revokedAt ? (
                      <Badge variant="outline">{t('orgSecurity.scim.revoked')}</Badge>
                    ) : null}
                    <span className="text-muted-foreground">
                      {tok.lastUsedAt
                        ? t('orgSecurity.scim.lastUsed', { when: formatRelative(tok.lastUsedAt) })
                        : t('orgSecurity.scim.neverUsed')}
                    </span>
                    {!tok.revokedAt ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="ml-auto"
                        onClick={() => setRevokeId(tok.id)}
                      >
                        {t('orgSecurity.scim.revoke')}
                        <span className="sr-only"> {tok.name}</span>
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>

      <Dialog open={created !== null} onOpenChange={(o) => (o ? undefined : closeToken())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('orgSecurity.scim.createdTitle')}</DialogTitle>
            <DialogDescription>{t('orgSecurity.scim.createdWarning')}</DialogDescription>
          </DialogHeader>
          {created ? (
            <>
              <CopyField
                id="scim-new-token"
                label={t('orgSecurity.scim.token')}
                value={created.token}
              />
              <CopyField
                id="scim-new-base"
                label={t('orgSecurity.scim.baseUrl')}
                value={created.scimBaseUrl}
              />
              <Alert variant="warning" role="note">
                <AlertDescription>{t('orgSecurity.scim.createdWarning')}</AlertDescription>
              </Alert>
            </>
          ) : null}
          <DialogFooter>
            <Button onClick={closeToken}>{t('twoFactor.section.done')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={revokeId !== null}
        onOpenChange={(o) => {
          if (!o) {
            setRevokeId(null);
            revoke.reset();
          }
        }}
        title={t('orgSecurity.scim.revokeTitle')}
        description={t('orgSecurity.scim.revokeDescription')}
        confirmLabel={t('orgSecurity.scim.revoke')}
        destructive
        loading={revoke.isPending}
        error={revoke.error}
        onConfirm={() => {
          if (revokeId) revoke.mutate(revokeId, { onSuccess: () => setRevokeId(null) });
        }}
      />
    </Card>
  );
}
