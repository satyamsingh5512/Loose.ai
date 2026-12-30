import { describe, expect, it } from 'vitest';
import { describeCron, formatInZone, previewRuns } from './cron';

describe('describeCron', () => {
  it.each([
    ['*/15 * * * *', 'Every 15 minutes'],
    ['* * * * *', 'Custom schedule (* * * * *)'],
    ['0 * * * *', 'Every hour, on the hour'],
    ['30 * * * *', 'Every hour at minute 30'],
    ['0 9 * * *', 'Every day at 09:00'],
    ['5 17 * * 1-5', 'Every weekday at 17:05'],
    ['0 9 * * 1', 'Every Monday at 09:00'],
    ['0 9 * * 0', 'Every Sunday at 09:00'],
    ['0 6 15 * *', 'On day 15 of every month at 06:00'],
    ['0 9 * * 1,3', 'Custom schedule (0 9 * * 1,3)'],
    ['0 9 1 jan *', 'Custom schedule (0 9 1 jan *)'],
    ['nonsense', 'Custom schedule (nonsense)'],
  ])('%s → %s', (expr, text) => {
    expect(describeCron(expr)).toBe(text);
  });
});

describe('formatInZone', () => {
  it('shows the moment in the requested zone', () => {
    const text = formatInZone('2026-10-16T09:00:00.000Z', 'UTC');
    expect(text).toMatch(/9:00/);
    expect(text).toMatch(/UTC/);
  });
  it('falls back to UTC for an unknown zone and dashes for a bad date', () => {
    expect(formatInZone('2026-10-16T09:00:00.000Z', 'Nowhere/Land')).toMatch(/UTC/);
    expect(formatInZone('not a date')).toBe('None');
  });
});

describe('previewRuns', () => {
  it('lists the next runs after a moment, in the schedule time zone', () => {
    const runs = previewRuns('0 9 * * 1', 'UTC', 3, new Date('2026-10-14T00:00:00.000Z'));
    expect(runs.map((r) => r.toISOString())).toEqual([
      '2026-10-19T09:00:00.000Z',
      '2026-10-26T09:00:00.000Z',
      '2026-11-02T09:00:00.000Z',
    ]);
  });
  it('is empty for an invalid expression or time zone', () => {
    expect(previewRuns('0 9 *', 'UTC')).toEqual([]);
    expect(previewRuns('0 9 * * 1', 'Nowhere/Land')).toEqual([]);
  });
});
