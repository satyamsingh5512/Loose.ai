import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { en } from './en';

const SRC = join(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

/** Flatten `{a:{b:'x'}}` → `{ 'a.b': 'x' }`. */
function flatten(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') Object.assign(out, flatten(v as Record<string, unknown>, key));
    else out[key] = String(v);
  }
  return out;
}

const flat = flatten(en as unknown as Record<string, unknown>);
const hasKey = (key: string) =>
  key in flat ||
  // plural / context variants: `count_one`, `count_other`, `confirmTitle_org`
  Object.keys(flat).some((k) => k.startsWith(`${key}_`));

describe('i18n scaffolding (spec §8.21)', () => {
  it('initialises synchronously with English and falls back to it', () => {
    expect(i18n.isInitialized).toBe(true);
    expect(i18n.language).toBe('en');
    expect(i18n.t('common.cancel')).toBe('Cancel');
    expect(i18n.t('this.key.does.not.exist')).toBe('this.key.does.not.exist');
  });

  it('has no empty strings', () => {
    const empty = Object.entries(flat).filter(([, v]) => v.trim() === '');
    expect(empty).toEqual([]);
  });

  it('every literal t("…") key used in the app exists in en.ts', () => {
    const used = new Map<string, string>();
    for (const file of files(SRC)) {
      const text = readFileSync(file, 'utf8');
      // t('a.b.c') / t("a.b.c") / i18n.t('a.b.c') — literal first argument only.
      for (const m of text.matchAll(/(?<![\w$.])(?:i18n\.)?t\(\s*(['"`])([A-Za-z][\w.]*)\1/g)) {
        used.set(m[2]!, file.replace(SRC, 'src'));
      }
    }
    expect(used.size).toBeGreaterThan(100);
    const missing = [...used]
      .filter(([key]) => !hasKey(key))
      .map(([key, file]) => `${key} (${file})`);
    expect(missing).toEqual([]);
  });

  it('interpolation placeholders are balanced in every string', () => {
    const bad = Object.entries(flat).filter(
      ([, v]) => (v.match(/\{\{/g) ?? []).length !== (v.match(/\}\}/g) ?? []).length,
    );
    expect(bad).toEqual([]);
  });

  it('pluralised keys come in complete one/other pairs', () => {
    const ones = Object.keys(flat).filter((k) => k.endsWith('_one'));
    const lonely = ones.filter((k) => !(k.replace(/_one$/, '_other') in flat));
    expect(lonely).toEqual([]);
    expect(i18n.t('audit.count', { count: 1 })).toBe('1 event shown');
    expect(i18n.t('audit.count', { count: 3 })).toBe('3 events shown');
  });
});
