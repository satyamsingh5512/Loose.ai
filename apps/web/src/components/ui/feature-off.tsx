import { Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ApiError } from '@/lib/errors';

/** True when a request failed because the server has the feature flag off (LSE-SYS-007). */
export function isFeatureOffError(error: unknown): boolean {
  return Boolean(error) && ApiError.from(error).code === 'LSE-SYS-007';
}

/**
 * Shown instead of a feature whose flag is off (spec §19). `role="status"` rather than an
 * alert: it is an expected state, not a failure.
 */
export function FeatureOff({ name }: { name: string }) {
  const { t } = useTranslation();
  return (
    <Alert role="status" data-testid="feature-off">
      <Lock aria-hidden="true" />
      <AlertTitle>{name}</AlertTitle>
      <AlertDescription>
        <p>{t('orgSecurity.unavailable')}</p>
      </AlertDescription>
    </Alert>
  );
}
