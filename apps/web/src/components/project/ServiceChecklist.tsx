import { SUPPORTED_SERVICES, type SupportedService } from '@loose/shared';
import { Checkbox } from '@/components/ui/input';

const LABELS: Record<SupportedService, string> = {
  postgresql: 'PostgreSQL',
  redis: 'Redis',
  mysql: 'MySQL',
  mongodb: 'MongoDB',
  minio: 'MinIO (S3-compatible storage)',
};

export function ServiceChecklist({
  value,
  onChange,
}: {
  value: SupportedService[];
  onChange: (value: SupportedService[]) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">Services the app needs</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {SUPPORTED_SERVICES.map((s) => (
          <label key={s} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={value.includes(s)}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, s] : value.filter((v) => v !== s))
              }
            />
            {LABELS[s]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
