import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox, Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface PortRow {
  key: string;
  name: string;
  port: string;
  public: boolean;
  envVar: string;
}

let seq = 0;
export const newPortRow = (p?: Partial<Omit<PortRow, 'key'>>): PortRow => ({
  key: `port-${++seq}`,
  name: p?.name ?? '',
  port: p?.port ?? '',
  public: p?.public ?? false,
  envVar: p?.envVar ?? '',
});

/** Rows → API `portMap` (numbers coerced; empty envVar omitted). */
export function portMapFromRows(rows: readonly PortRow[]) {
  return rows
    .filter((r) => r.name.trim() || r.port.trim())
    .map((r) => ({
      name: r.name.trim(),
      port: Number(r.port),
      public: r.public,
      ...(r.envVar.trim() ? { envVar: r.envVar.trim() } : {}),
    }));
}

export function PortMapEditor({
  rows,
  onChange,
  errorFor,
}: {
  rows: PortRow[];
  onChange: (rows: PortRow[]) => void;
  errorFor: (path: string) => string | undefined;
}) {
  const update = (key: string, patch: Partial<PortRow>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">Port map</legend>
      <p className="text-xs text-muted-foreground">
        Name each port your app listens on (e.g. web 3000, api 4000). Public ports get a preview
        URL; the env var receives that URL so the frontend can reach the backend.
      </p>
      {rows.map((r, i) => {
        const err =
          errorFor(`portMap.${i}.name`) ??
          errorFor(`portMap.${i}.port`) ??
          errorFor(`portMap.${i}.envVar`);
        return (
          <div key={r.key} className="grid gap-1">
            <div className="grid items-end gap-2 sm:grid-cols-[1fr_7rem_1fr_auto_auto]">
              <div className="grid gap-1">
                <Label htmlFor={`${r.key}-name`} className="text-xs">
                  Name
                </Label>
                <Input
                  id={`${r.key}-name`}
                  value={r.name}
                  onChange={(e) => update(r.key, { name: e.target.value })}
                  placeholder="web"
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`${r.key}-port`} className="text-xs">
                  Port
                </Label>
                <Input
                  id={`${r.key}-port`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={65535}
                  value={r.port}
                  onChange={(e) => update(r.key, { port: e.target.value })}
                  placeholder="3000"
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`${r.key}-env`} className="text-xs">
                  URL env var (optional)
                </Label>
                <Input
                  id={`${r.key}-env`}
                  className="font-mono"
                  value={r.envVar}
                  onChange={(e) => update(r.key, { envVar: e.target.value })}
                  placeholder="VITE_API_URL"
                />
              </div>
              <label className="flex h-9 items-center gap-2 text-sm">
                <Checkbox
                  checked={r.public}
                  onChange={(e) => update(r.key, { public: e.target.checked })}
                />
                Public
              </label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Remove port ${r.name || i + 1}`}
                onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
            {err ? (
              <p className="text-xs font-medium text-destructive" role="alert">
                {err}
              </p>
            ) : null}
          </div>
        );
      })}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...rows, newPortRow()])}
        >
          <Plus aria-hidden="true" />
          Add port
        </Button>
      </div>
    </fieldset>
  );
}
