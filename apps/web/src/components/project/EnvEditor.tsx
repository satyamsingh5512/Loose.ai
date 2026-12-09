import { ENV_VAR_NAME_REGEX, type EnvVarNameEntry } from '@loose/shared';
import { KeyRound, Plus, Trash2, Undo2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox, Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

/**
 * Env var editor state. Values are WRITE-ONLY: the API returns names + secret
 * flags only, so existing values are never shown — the user can only replace
 * or delete them.
 */
export interface EnvRow {
  key: string;
  name: string;
  existing: boolean;
  secret: boolean;
  /** New value to write ('' = keep the existing value). */
  value: string;
  deleted: boolean;
}

let rowSeq = 0;
const nextKey = () => `env-${++rowSeq}`;

export function rowsFromEntries(entries: readonly EnvVarNameEntry[]): EnvRow[] {
  return entries.map((e) => ({
    key: nextKey(),
    name: e.name,
    existing: true,
    secret: e.secret,
    value: '',
    deleted: false,
  }));
}

export interface EnvPatch {
  envVars?: Record<string, string | null>;
  secretEnvVars?: string[];
}

/** Turn editor rows into the PUT merge patch (null deletes a variable). */
export function envPatchFromRows(
  rows: readonly EnvRow[],
  original: readonly EnvVarNameEntry[],
): EnvPatch {
  const envVars: Record<string, string | null> = {};
  for (const r of rows) {
    const name = r.name.trim();
    if (!name) continue;
    if (r.existing && r.deleted) envVars[name] = null;
    else if (!r.deleted && (!r.existing || r.value !== '')) envVars[name] = r.value;
  }
  const secrets = rows
    .filter((r) => !r.deleted && r.secret && r.name.trim())
    .map((r) => r.name.trim());
  const originalSecrets = original.filter((e) => e.secret).map((e) => e.name);
  const secretsChanged =
    secrets.length !== originalSecrets.length || secrets.some((s) => !originalSecrets.includes(s));
  const patch: EnvPatch = {};
  if (Object.keys(envVars).length > 0) patch.envVars = envVars;
  if (secretsChanged || patch.envVars) patch.secretEnvVars = secrets;
  return patch;
}

/** Client-side checks for new rows (names, duplicates, required values). */
export function validateEnvRows(rows: readonly EnvRow[]): string | null {
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.deleted) continue;
    const name = r.name.trim();
    if (!name) {
      if (!r.existing && r.value) return 'Every variable needs a name.';
      continue;
    }
    if (!ENV_VAR_NAME_REGEX.test(name)) {
      return `${name}: use letters, numbers and underscores, and don't start with a number.`;
    }
    if (seen.has(name)) return `${name} is listed twice.`;
    seen.add(name);
  }
  return null;
}

/** Parse pasted `.env` content (KEY=value, comments and `export` allowed). */
export function parseDotEnv(text: string): Array<{ name: string; value: string }> {
  const out: Array<{ name: string; value: string }> = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2] ?? '';
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out.push({ name: m[1] ?? '', value });
  }
  return out;
}

const SECRET_HINT = /(SECRET|TOKEN|PASSWORD|PASS|KEY|PRIVATE|CREDENTIAL)/i;

/** Merge `.env` text (pasted or uploaded) into the editor rows; existing names get the new value. */
export function mergeDotEnv(rows: readonly EnvRow[], text: string): EnvRow[] {
  let next = rows.map((r) => ({ ...r }));
  for (const { name, value } of parseDotEnv(text)) {
    if (next.some((r) => r.name === name)) {
      next = next.map((r) => (r.name === name ? { ...r, value, deleted: false } : r));
    } else {
      next.push({
        key: nextKey(),
        name,
        value,
        existing: false,
        secret: SECRET_HINT.test(name),
        deleted: false,
      });
    }
  }
  return next;
}

export function EnvEditor({
  rows,
  onChange,
  error,
}: {
  rows: EnvRow[];
  onChange: (rows: EnvRow[]) => void;
  error?: string | undefined;
}) {
  const [paste, setPaste] = useState('');
  const pasteId = useId();
  const update = (key: string, patch: Partial<EnvRow>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const importPaste = () => {
    onChange(mergeDotEnv(rows, paste));
    setPaste(''); // don't keep pasted secrets around in component state
  };

  return (
    <div className="grid gap-4">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No environment variables yet.</p>
      ) : (
        <ul className="grid gap-2" aria-label="Environment variables">
          {rows.map((r, i) => {
            const nameId = `env-name-${r.key}`;
            const valueId = `env-value-${r.key}`;
            return (
              <li
                key={r.key}
                className="grid items-end gap-2 rounded-md border p-2 sm:grid-cols-[1fr_1.4fr_auto_auto]"
                data-deleted={r.deleted || undefined}
              >
                <div className="grid gap-1">
                  <Label htmlFor={nameId} className="text-xs">
                    Name
                  </Label>
                  {r.existing ? (
                    <div id={nameId} className="flex h-9 items-center gap-2 font-mono text-sm">
                      <span className={r.deleted ? 'line-through opacity-60' : ''}>{r.name}</span>
                      {r.deleted ? <Badge variant="destructive">will be deleted</Badge> : null}
                    </div>
                  ) : (
                    <Input
                      id={nameId}
                      value={r.name}
                      className="font-mono"
                      placeholder="DATABASE_URL"
                      onChange={(e) => update(r.key, { name: e.target.value })}
                      aria-label={`Variable ${i + 1} name`}
                    />
                  )}
                </div>
                <div className="grid gap-1">
                  <Label htmlFor={valueId} className="text-xs">
                    {r.existing ? 'Replace value (write-only)' : 'Value'}
                  </Label>
                  <Input
                    id={valueId}
                    type="password"
                    autoComplete="new-password"
                    spellCheck={false}
                    value={r.value}
                    disabled={r.deleted}
                    placeholder={r.existing ? '•••••••• (unchanged)' : ''}
                    onChange={(e) => update(r.key, { value: e.target.value })}
                  />
                </div>
                <label className="flex h-9 items-center gap-2 text-sm">
                  <Checkbox
                    checked={r.secret}
                    disabled={r.deleted}
                    onChange={(e) => update(r.key, { secret: e.target.checked })}
                  />
                  <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
                  Secret
                </label>
                {r.existing ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => update(r.key, { deleted: !r.deleted, value: '' })}
                    aria-label={r.deleted ? `Keep ${r.name}` : `Delete ${r.name}`}
                  >
                    {r.deleted ? <Undo2 aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
                    aria-label={`Remove variable ${r.name || i + 1}`}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error ? (
        <p className="text-xs font-medium text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            onChange([
              ...rows,
              {
                key: nextKey(),
                name: '',
                value: '',
                existing: false,
                secret: false,
                deleted: false,
              },
            ])
          }
        >
          <Plus aria-hidden="true" />
          Add variable
        </Button>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={pasteId}>Paste a .env file</Label>
        <Textarea
          id={pasteId}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          className="font-mono text-xs"
          spellCheck={false}
          autoComplete="off"
          placeholder={'DATABASE_URL=postgres://…\nSTRIPE_SECRET_KEY=…'}
        />
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!paste.trim()}
            onClick={importPaste}
          >
            Import variables
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Values are encrypted and never shown again. Names that look like secrets are marked secret
          automatically.
        </p>
      </div>
    </div>
  );
}
