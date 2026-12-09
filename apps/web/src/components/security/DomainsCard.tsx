import { createOrgDomainBodySchema, type OrgDomainDto } from '@loose/shared';
import { BadgeCheck, Clock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { fieldErrorOf, MutationError } from '@/components/errors/MutationError';
import { toastSuccess } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FeatureOff, isFeatureOffError } from '@/components/ui/feature-off';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  useAddOrgDomain,
  useDeleteOrgDomain,
  useOrgDomains,
  useVerifyOrgDomain,
} from '@/hooks/api/identity';
import { ApiError } from '@/lib/errors';
import { CopyField } from './CopyField';

function DomainRow({ orgId, domain }: { orgId: string; domain: OrgDomainDto }) {
  const { t } = useTranslation();
  const verify = useVerifyOrgDomain(orgId);
  const remove = useDeleteOrgDomain(orgId);
  const [removeOpen, setRemoveOpen] = useState(false);
  const notFound = verify.error && ApiError.from(verify.error).code === 'LSE-ORG-011';

  return (
    <li className="grid gap-3 rounded-md border p-3" data-testid={`domain-${domain.domain}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono font-medium">{domain.domain}</span>
        {domain.verified ? (
          <Badge variant="success">
            <BadgeCheck aria-hidden="true" className="size-3" />
            {t('orgSecurity.domains.verified')}
          </Badge>
        ) : (
          <Badge variant="warning">
            <Clock aria-hidden="true" className="size-3" />
            {t('orgSecurity.domains.pending')}
          </Badge>
        )}
        <div className="ml-auto flex gap-2">
          {!domain.verified ? (
            <Button
              size="sm"
              variant="outline"
              loading={verify.isPending}
              onClick={() =>
                verify.mutate(domain.id, {
                  onSuccess: () =>
                    toastSuccess(t('orgSecurity.domains.verifiedToast', { domain: domain.domain })),
                })
              }
            >
              {t('orgSecurity.domains.verify')}
              <span className="sr-only"> {domain.domain}</span>
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => setRemoveOpen(true)}>
            {t('orgSecurity.domains.remove')}
            <span className="sr-only"> {domain.domain}</span>
          </Button>
        </div>
      </div>
      {!domain.verified ? (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t('orgSecurity.domains.recordIntro')}</p>
          <CopyField
            id={`dns-name-${domain.id}`}
            label={`${domain.verificationRecord.type} ${t('orgSecurity.domains.recordName')}`}
            value={domain.verificationRecord.name}
          />
          <CopyField
            id={`dns-value-${domain.id}`}
            label={`${domain.verificationRecord.type} ${t('orgSecurity.domains.recordValue')}`}
            value={domain.verificationRecord.value}
          />
        </div>
      ) : null}
      {notFound ? (
        <Alert variant="warning" role="status">
          <AlertDescription>{t('orgSecurity.domains.stillMissing')}</AlertDescription>
        </Alert>
      ) : (
        <MutationError error={verify.error} />
      )}
      <ConfirmDialog
        open={removeOpen}
        onOpenChange={(o) => {
          setRemoveOpen(o);
          if (!o) remove.reset();
        }}
        title={`${t('orgSecurity.domains.remove')} ${domain.domain}?`}
        description={t('orgSecurity.sso.verifyFirst')}
        confirmLabel={t('orgSecurity.domains.remove')}
        destructive
        loading={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate(domain.id, { onSuccess: () => setRemoveOpen(false) })}
      />
    </li>
  );
}

export function DomainsCard({ orgId, flagOn }: { orgId: string; flagOn: boolean }) {
  const { t } = useTranslation();
  const query = useOrgDomains(orgId, { enabled: flagOn });
  const add = useAddOrgDomain(orgId);
  const [domain, setDomain] = useState('');
  const [localError, setLocalError] = useState<string | undefined>();
  const title = t('orgSecurity.domains.title');

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = createOrgDomainBodySchema.safeParse({ domain });
    if (!parsed.success) {
      setLocalError(parsed.error.issues[0]?.message);
      return;
    }
    setLocalError(undefined);
    add.mutate(parsed.data, { onSuccess: () => setDomain('') });
  };

  return (
    <Card id="domains" aria-labelledby="domains-title">
      <CardHeader>
        <CardTitle id="domains-title" as="h2">
          {title}
        </CardTitle>
        <CardDescription>{t('orgSecurity.domains.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!flagOn || isFeatureOffError(query.error) ? (
          <FeatureOff name={title} />
        ) : (
          <>
            <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-end gap-2">
              <Field
                id="domain-name"
                label={t('orgSecurity.domains.domain')}
                error={localError ?? fieldErrorOf(add.error, 'domain')}
                className="min-w-56 flex-1"
              >
                {(aria) => (
                  <Input
                    {...aria}
                    placeholder="example.com"
                    autoComplete="off"
                    spellCheck={false}
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                  />
                )}
              </Field>
              <Button type="submit" loading={add.isPending}>
                {t('orgSecurity.domains.add')}
              </Button>
            </form>
            <MutationError error={add.error} />
            {query.isPending ? (
              <LoadingBlock rows={1} label={t('common.loading')} />
            ) : query.isError ? (
              <QueryError error={query.error} onRetry={() => void query.refetch()} />
            ) : query.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('orgSecurity.domains.none')}</p>
            ) : (
              <ul aria-label={title} className="grid gap-3">
                {query.data.map((d) => (
                  <DomainRow key={d.id} orgId={orgId} domain={d} />
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
