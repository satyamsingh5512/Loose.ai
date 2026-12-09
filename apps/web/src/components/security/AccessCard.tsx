import {
  ipAllowed,
  ipAllowlistSchema,
  type OrgSecurityDto,
  type UpdateOrgSecurityBody,
} from '@loose/shared';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MutationError } from '@/components/errors/MutationError';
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
import { Checkbox } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useOrgSecurity, useUpdateOrgSecurity } from '@/hooks/api/identity';
import { ApiError } from '@/lib/errors';

const parseLines = (text: string): string[] =>
  text
    .split(/[\n,]+/)
    .map((l) => l.trim())
    .filter(Boolean);

function AccessForm({
  orgId,
  data,
  canEdit,
  ipFlag,
  mfaFlag,
}: {
  orgId: string;
  data: OrgSecurityDto;
  canEdit: boolean;
  ipFlag: boolean;
  mfaFlag: boolean;
}) {
  const { t } = useTranslation();
  const update = useUpdateOrgSecurity(orgId);
  const [ipEnabled, setIpEnabled] = useState(data.ipAllowlistEnabled);
  const [list, setList] = useState(data.ipAllowlist.join('\n'));
  const [require2fa, setRequire2fa] = useState(data.requireAdmin2fa);
  const [localError, setLocalError] = useState<string | undefined>();
  const [lockout, setLockout] = useState<UpdateOrgSecurityBody | null>(null);

  const apiError = update.error ? ApiError.from(update.error) : null;
  // The server refuses a self-lockout with LSE-VAL-001 + fields.ipAllowlist; we also warn first.
  const serverLockout =
    apiError?.code === 'LSE-VAL-001' && apiError.fieldError('ipAllowlist') !== undefined;

  const save = (body: UpdateOrgSecurityBody) => {
    update.mutate(body, {
      onSuccess: () => {
        setLockout(null);
        toastSuccess(t('orgSecurity.access.saved'));
      },
      onError: (err) => {
        const e = ApiError.from(err);
        if (
          e.code === 'LSE-VAL-001' &&
          e.fieldError('ipAllowlist') !== undefined &&
          !body.confirmLockout
        ) {
          setLockout(body);
        }
      },
    });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsedList = ipAllowlistSchema.safeParse(parseLines(list));
    if (!parsedList.success) {
      setLocalError(parsedList.error.issues[0]?.message);
      return;
    }
    setLocalError(undefined);
    const body: UpdateOrgSecurityBody = {
      ...(ipFlag ? { ipAllowlistEnabled: ipEnabled, ipAllowlist: parsedList.data } : {}),
      ...(mfaFlag ? { requireAdmin2fa: require2fa } : {}),
    };
    // Warn before the server has to: the caller's own IP is not in the new list.
    const wouldLockOut =
      ipFlag && ipEnabled && data.callerIp !== null && !ipAllowed(data.callerIp, parsedList.data);
    if (wouldLockOut) {
      setLockout(body);
      return;
    }
    save(body);
  };

  const ro = !canEdit;
  const enablingMfa = mfaFlag && require2fa && !data.requireAdmin2fa;
  const callerIp = data.callerIp;
  const parsedNow = ipAllowlistSchema.safeParse(parseLines(list));
  const callerBlocked =
    ipEnabled &&
    callerIp !== null &&
    parsedNow.success &&
    parsedNow.data.length > 0 &&
    !ipAllowed(callerIp, parsedNow.data);

  return (
    <form onSubmit={onSubmit} noValidate aria-label={t('orgSecurity.access.title')}>
      <CardContent className="grid gap-5">
        {ipFlag ? (
          <fieldset className="grid gap-3" disabled={ro}>
            <legend className="sr-only">{t('orgSecurity.access.ipEnabled')}</legend>
            <label htmlFor="ip-enabled" className="flex items-start gap-2 text-sm">
              <Checkbox
                id="ip-enabled"
                className="mt-0.5"
                checked={ipEnabled}
                onChange={(e) => setIpEnabled(e.target.checked)}
              />
              <span>{t('orgSecurity.access.ipEnabled')}</span>
            </label>
            <Field
              id="ip-list"
              label={t('orgSecurity.access.ipList')}
              description={t('orgSecurity.access.ipHelp')}
              error={
                localError ?? (serverLockout ? undefined : apiError?.fieldError('ipAllowlist'))
              }
            >
              {(aria) => (
                <Textarea
                  {...aria}
                  rows={4}
                  spellCheck={false}
                  className="font-mono"
                  value={list}
                  onChange={(e) => setList(e.target.value)}
                />
              )}
            </Field>
            <p className="text-xs text-muted-foreground" data-testid="caller-ip">
              {callerIp
                ? callerBlocked
                  ? `${t('orgSecurity.access.yourIp', { ip: callerIp })} ${t('orgSecurity.access.yourIpBlocked')}`
                  : t('orgSecurity.access.yourIp', { ip: callerIp })
                : t('orgSecurity.access.yourIpUnknown')}
            </p>
          </fieldset>
        ) : (
          <FeatureOff name={t('orgSecurity.access.ipEnabled')} />
        )}
        {mfaFlag ? (
          <fieldset className="grid gap-2" disabled={ro}>
            <legend className="sr-only">{t('orgSecurity.access.require2fa')}</legend>
            <label htmlFor="require-2fa" className="flex items-start gap-2 text-sm">
              <Checkbox
                id="require-2fa"
                className="mt-0.5"
                checked={require2fa}
                onChange={(e) => setRequire2fa(e.target.checked)}
              />
              <span>{t('orgSecurity.access.require2fa')}</span>
            </label>
            {enablingMfa && data.adminsWithout2fa > 0 ? (
              <Alert variant="warning" role="status" data-testid="admins-without-2fa">
                <AlertDescription>
                  {t('orgSecurity.access.adminsWithout', { count: data.adminsWithout2fa })}
                </AlertDescription>
              </Alert>
            ) : null}
          </fieldset>
        ) : (
          <FeatureOff name={t('orgSecurity.access.require2fa')} />
        )}
        <MutationError error={update.error} hideCodes={serverLockout ? ['LSE-VAL-001'] : []} />
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button type="submit" disabled={ro || (!ipFlag && !mfaFlag)} loading={update.isPending}>
          {t('orgSecurity.access.save')}
        </Button>
        {ro ? (
          <span className="text-xs text-muted-foreground">{t('orgSecurity.ownerOnly')}</span>
        ) : null}
      </CardFooter>
      <ConfirmDialog
        open={lockout !== null}
        onOpenChange={(o) => {
          if (!o) {
            setLockout(null);
            update.reset();
          }
        }}
        title={t('orgSecurity.access.lockoutTitle')}
        description={t('orgSecurity.access.lockoutDescription', { ip: callerIp ?? '?' })}
        confirmLabel={t('orgSecurity.access.lockoutConfirm')}
        destructive
        loading={update.isPending}
        error={serverLockout ? undefined : update.error}
        onConfirm={() => {
          if (lockout) save({ ...lockout, confirmLockout: true });
        }}
      />
    </form>
  );
}

export function AccessCard({
  orgId,
  isOwner,
  ipFlag,
  mfaFlag,
}: {
  orgId: string;
  isOwner: boolean;
  ipFlag: boolean;
  mfaFlag: boolean;
}) {
  const { t } = useTranslation();
  const query = useOrgSecurity(orgId);
  return (
    <Card id="access" aria-labelledby="access-title">
      <CardHeader>
        <CardTitle id="access-title" as="h2">
          {t('orgSecurity.access.title')}
        </CardTitle>
        <CardDescription>{t('orgSecurity.access.description')}</CardDescription>
      </CardHeader>
      {query.isPending ? (
        <CardContent>
          <LoadingBlock rows={2} label={t('common.loading')} />
        </CardContent>
      ) : isFeatureOffError(query.error) ? (
        <CardContent>
          <FeatureOff name={t('orgSecurity.access.title')} />
        </CardContent>
      ) : query.isError ? (
        <CardContent>
          <QueryError error={query.error} onRetry={() => void query.refetch()} />
        </CardContent>
      ) : (
        <AccessForm
          orgId={orgId}
          data={query.data}
          canEdit={isOwner}
          ipFlag={ipFlag}
          mfaFlag={mfaFlag}
        />
      )}
    </Card>
  );
}
