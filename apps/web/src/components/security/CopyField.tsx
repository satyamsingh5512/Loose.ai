import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { copyToClipboard } from '@/lib/utils';

/** Read-only value (URL, DNS record, token) with a copy button. */
export function CopyField({ label, value, id }: { label: string; value: string; id: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1">
      <span id={`${id}-label`} className="text-xs font-medium text-muted-foreground">
        {label}
      </span>
      <div className="flex items-start gap-2">
        <code
          aria-labelledby={`${id}-label`}
          className="min-w-0 flex-1 rounded bg-muted px-2 py-1.5 font-mono text-xs break-all select-all"
        >
          {value}
        </code>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            void copyToClipboard(value).then((ok) => {
              setCopied(ok);
              if (ok) setTimeout(() => setCopied(false), 2000);
            });
          }}
          aria-label={`${t('orgSecurity.sso.copy')} ${label}`}
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          <span aria-live="polite">
            {copied ? t('twoFactor.section.copied') : t('orgSecurity.sso.copy')}
          </span>
        </Button>
      </div>
    </div>
  );
}
