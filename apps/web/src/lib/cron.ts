/** Plain-English helpers for schedule triggers (spec §8.15). Pure and unit-tested. */
import { isValidTimeZone, nextCronRuns } from '@loose/shared';
import { NO_VALUE } from './utils';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const pad = (n: number) => String(n).padStart(2, '0');
const isNum = (s: string) => /^\d+$/.test(s);

function clock(h: string, m: string): string {
  return `${pad(Number(h))}:${pad(Number(m))}`;
}

/**
 * Describe the common cron shapes in words; anything unusual falls back to
 * "Custom schedule (expr)" so the raw expression is never hidden.
 */
export function describeCron(expr: string): string {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return `Custom schedule (${expr.trim()})`;
  const [m, h, dom, mon, dow] = parts as [string, string, string, string, string];
  const custom = `Custom schedule (${parts.join(' ')})`;
  if (mon !== '*') return custom;

  const step = /^\*\/(\d+)$/.exec(m);
  if (step && h === '*' && dom === '*' && dow === '*') {
    const n = Number(step[1]);
    return n === 1 ? 'Every minute' : `Every ${n} minutes`;
  }
  if (isNum(m) && h === '*' && dom === '*' && dow === '*') {
    return Number(m) === 0 ? 'Every hour, on the hour' : `Every hour at minute ${Number(m)}`;
  }
  if (isNum(m) && isNum(h)) {
    const at = clock(h, m);
    if (dom === '*' && dow === '*') return `Every day at ${at}`;
    if (dom === '*' && (dow === '1-5' || dow === 'mon-fri')) return `Every weekday at ${at}`;
    if (dom === '*' && (dow === '0,6' || dow === '6,0')) return `Every weekend day at ${at}`;
    if (dom === '*' && isNum(dow)) {
      const name = WEEKDAYS[Number(dow) % 7];
      return name ? `Every ${name} at ${at}` : custom;
    }
    if (isNum(dom) && dow === '*') return `On day ${Number(dom)} of every month at ${at}`;
  }
  return custom;
}

/** "Oct 16, 2026, 9:00 AM UTC" — a moment shown in a given time zone. */
export function formatInZone(date: Date | string, timeZone = 'UTC'): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return NO_VALUE;
  const zone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  return new Intl.DateTimeFormat(undefined, {
    // `timeZoneName` can't be combined with dateStyle / timeStyle.
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone,
    timeZoneName: 'short',
  }).format(d);
}

/** The next few run times of `expr`, or `[]` when the expression or zone is invalid. */
export function previewRuns(expr: string, timeZone: string, count = 3, from = new Date()): Date[] {
  if (!isValidTimeZone(timeZone)) return [];
  try {
    return nextCronRuns(expr, from, count, timeZone);
  } catch {
    return [];
  }
}
