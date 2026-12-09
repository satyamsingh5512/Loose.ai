import {
  upsertSsoConnectionBodySchema,
  zodIssuesToFieldErrors,
  type InviteRole,
  type SsoConnectionDto,
  type SsoTestResultDto,
} from '@loose/shared';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { fieldErrorOf, MutationError } from '@/components/errors/MutationError';
import { toastSuccess } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FeatureOff, isFeatureOffError } from '@/components/ui/feature-off';
import { Field } from '@/components/ui/field';
import { Checkbox, Input, NativeSelect } from '@/components/ui/input';
import { useDeleteSso, useSsoConnection, useTestSso, useUpsertSso } from '@/hooks/api/identity';
import { formatDateTime } from '@/lib/utils';
import { CopyField } from './CopyField';

function CheckRow({
  id,
  checked,
  onChange,
  disabled,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={id} className="flex items-start gap-2 text-sm">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}

function SsoForm({
  orgId,
  connection,
  canEdit,
  samlEnabled,
}: {
  orgId: string;
  connection: SsoConnectionDto | null;
  canEdit: boolean;
  samlEnabled: boolean;
}) {
  const { t } = useTranslation();
  const upsert = useUpsertSso(orgId);
  const test = useTestSso(orgId);
  const remove = useDeleteSso(orgId);
  const [issuer, setIssuer] = useState(connection?.issuer ?? '');
  const [clientId, setClientId] = useState(connection?.clientId ?? '');
  const [clientSecret, setClientSecret] = useState('');
  const [defaultRole, setDefaultRole] = useState<InviteRole>(connection?.defaultRole ?? 'MEMBER');
  const [enabled, setEnabled] = useState(connection?.enabled ?? false);
  const [jit, setJit] = useState(connection?.jitProvisioning ?? true);
  const [enforce, setEnforce] = useState(connection?.enforce ?? false);
  const [ownerBypass, setOwnerBypass] = useState(connection?.allowOwnerBypass ?? true);
  const [localErrors, setLocalErrors] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<SsoTestResultDto | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const err = (p: string) => localErrors[p]?.[0] ?? fieldErrorOf(upsert.error, p);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = upsertSsoConnectionBodySchema.safeParse({
      protocol: 'OIDC',
      issuer,
      clientId,
      // Omitted = keep the stored secret (it is never returned by the API).
      ...(clientSecret ? { clientSecret } : {}),
      enabled,
      defaultRole,
      jitProvisioning: jit,
      enforce,
      allowOwnerBypass: ownerBypass,
    });
    if (!parsed.success) {
      setLocalErrors(zodIssuesToFieldErrors(parsed.error.issues));
      return;
    }
    setLocalErrors({});
    upsert.mutate(parsed.data, {
      onSuccess: () => {
        setClientSecret('');
        toastSuccess(t('orgSecurity.sso.saved'));
      },
    });
  };

  const ro = !canEdit;
  return (
    <>
      <form onSubmit={onSubmit} noValidate aria-label={t('orgSecurity.sso.title')}>
        <CardContent className="grid gap-4">
          <Field id="sso-protocol" label={t('orgSecurity.sso.protocol')}>
            {(aria) => (
              <NativeSelect {...aria} value="OIDC" disabled onChange={() => undefined}>
                <option value="OIDC">{t('orgSecurity.sso.oidc')}</option>
                <option value="SAML" disabled>
                  {t('orgSecurity.sso.saml')} — {t('orgSecurity.sso.samlUnavailable')}
                </option>
              </NativeSelect>
            )}
          </Field>
          {samlEnabled ? (
            <p className="text-xs text-muted-foreground">{t('orgSecurity.sso.samlUnavailable')}</p>
          ) : null}
          <Field
            id="sso-issuer"
            label={t('orgSecurity.sso.issuer')}
            description={t('orgSecurity.sso.issuerHelp')}
            error={err('issuer')}
            required
          >
            {(aria) => (
              <Input
                {...aria}
                type="url"
                inputMode="url"
                autoComplete="off"
                value={issuer}
                disabled={ro}
                onChange={(e) => setIssuer(e.target.value)}
              />
            )}
          </Field>
          <Field
            id="sso-client-id"
            label={t('orgSecurity.sso.clientId')}
            error={err('clientId')}
            required
          >
            {(aria) => (
              <Input
                {...aria}
                autoComplete="off"
                value={clientId}
                disabled={ro}
                onChange={(e) => setClientId(e.target.value)}
              />
            )}
          </Field>
          <Field
            id="sso-client-secret"
            label={t('orgSecurity.sso.clientSecret')}
            description={
              connection?.hasClientSecret
                ? t('orgSecurity.sso.clientSecretStored')
                : t('orgSecurity.sso.clientSecretHelp')
            }
            error={err('clientSecret')}
          >
            {(aria) => (
              <Input
                {...aria}
                type="password"
                autoComplete="new-password"
                value={clientSecret}
                disabled={ro}
                onChange={(e) => setClientSecret(e.target.value)}
              />
            )}
          </Field>
          <Field id="sso-default-role" label={t('orgSecurity.sso.defaultRole')}>
            {(aria) => (
              <NativeSelect
                {...aria}
                value={defaultRole}
                disabled={ro}
                onChange={(e) => setDefaultRole(e.target.value as InviteRole)}
              >
                <option value="VIEWER">Viewer</option>
                <option value="MEMBER">Member</option>
                <option value="ADMIN">Admin</option>
              </NativeSelect>
            )}
          </Field>
          <fieldset className="grid gap-2" disabled={ro}>
            <legend className="sr-only">{t('orgSecurity.sso.title')}</legend>
            <CheckRow id="sso-enabled" checked={enabled} onChange={setEnabled} disabled={ro}>
              {t('orgSecurity.sso.enabled')}
            </CheckRow>
            <CheckRow id="sso-jit" checked={jit} onChange={setJit} disabled={ro}>
              {t('orgSecurity.sso.jit')}
            </CheckRow>
            <CheckRow id="sso-enforce" checked={enforce} onChange={setEnforce} disabled={ro}>
              {t('orgSecurity.sso.enforce')}
            </CheckRow>
            <CheckRow id="sso-bypass" checked={ownerBypass} onChange={setOwnerBypass} disabled={ro}>
              {t('orgSecurity.sso.ownerBypass')}
            </CheckRow>
          </fieldset>
          {enforce ? (
            <p className="text-xs text-muted-foreground">{t('orgSecurity.sso.verifyFirst')}</p>
          ) : null}
          {connection ? (
            <>
              <CopyField
                id="sso-redirect"
                label={t('orgSecurity.sso.redirectUri')}
                value={connection.redirectUri}
              />
              <p className="-mt-2 text-xs text-muted-foreground">
                {t('orgSecurity.sso.redirectHelp')}
              </p>
              {connection.lastLoginAt ? (
                <p className="text-xs text-muted-foreground">
                  {t('orgSecurity.sso.lastLogin', { when: formatDateTime(connection.lastLoginAt) })}
                </p>
              ) : null}
            </>
          ) : null}
          <MutationError error={upsert.error} />
          <MutationError error={test.error} />
          {result ? (
            <Alert
              variant={result.ok ? 'success' : 'warning'}
              role="status"
              data-testid="sso-test-result"
            >
              <AlertDescription>
                <p>{result.ok ? t('orgSecurity.sso.testOk') : t('orgSecurity.sso.testFailed')}</p>
                <ul className="list-disc pl-4">
                  {result.checks.map((c) => (
                    <li key={c.name}>
                      <span className="font-medium">{c.name}</span>: {c.ok ? 'OK' : c.message}
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
        <CardFooter className="flex flex-wrap gap-2">
          <Button type="submit" disabled={ro} loading={upsert.isPending}>
            {t('orgSecurity.sso.save')}
          </Button>
          {connection ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={ro}
                loading={test.isPending}
                onClick={() => {
                  setResult(null);
                  test.mutate(undefined, { onSuccess: setResult });
                }}
              >
                {test.isPending ? t('orgSecurity.sso.testing') : t('orgSecurity.sso.test')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={ro}
                onClick={() => setRemoveOpen(true)}
              >
                {t('orgSecurity.sso.remove')}
              </Button>
            </>
          ) : null}
          {ro ? (
            <span className="text-xs text-muted-foreground">{t('orgSecurity.ownerOnly')}</span>
          ) : null}
        </CardFooter>
      </form>
      <ConfirmDialog
        open={removeOpen}
        onOpenChange={(o) => {
          setRemoveOpen(o);
          if (!o) remove.reset();
        }}
        title={t('orgSecurity.sso.removeTitle')}
        description={t('orgSecurity.sso.removeDescription')}
        confirmLabel={t('orgSecurity.sso.remove')}
        destructive
        loading={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate(undefined, { onSuccess: () => setRemoveOpen(false) })}
      />
    </>
  );
}

export function SsoCard({
  orgId,
  isOwner,
  flagOn,
  samlEnabled,
}: {
  orgId: string;
  isOwner: boolean;
  flagOn: boolean;
  samlEnabled: boolean;
}) {
  const { t } = useTranslation();
  const query = useSsoConnection(orgId, { enabled: flagOn });
  const title = t('orgSecurity.sso.title');
  return (
    <Card id="sso" aria-labelledby="sso-title">
      <CardHeader>
        <CardTitle id="sso-title" as="h2">
          {title}
        </CardTitle>
        <CardDescription>{t('orgSecurity.sso.description')}</CardDescription>
      </CardHeader>
      {!flagOn || isFeatureOffError(query.error) ? (
        <CardContent>
          <FeatureOff name={title} />
        </CardContent>
      ) : query.isPending ? (
        <CardContent>
          <LoadingBlock rows={2} label={t('common.loading')} />
        </CardContent>
      ) : query.isError ? (
        <CardContent>
          <QueryError error={query.error} onRetry={() => void query.refetch()} />
        </CardContent>
      ) : (
        <SsoForm
          key={query.data?.updatedAt ?? 'new'}
          orgId={orgId}
          connection={query.data}
          canEdit={isOwner}
          samlEnabled={samlEnabled}
        />
      )}
    </Card>
  );
}
