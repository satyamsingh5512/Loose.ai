import { describe, expect, it } from 'vitest';
import {
  actionBarState,
  applyMention,
  costMeter,
  filterCommands,
  filterMentions,
  formatDuration,
  mentionQuery,
  parseSlashCommand,
  slashQuery,
  type ActionBarInput,
} from './logic';

const base: ActionBarInput = {
  status: 'RUNNING',
  agentBusy: false,
  hasChanges: true,
  role: 'MEMBER',
  isOwner: true,
  commitToMainEnabled: false,
  ended: false,
  hasCheckpoints: true,
};

describe('actionBarState', () => {
  it('enables Create PR and Discard for the owner when idle with changes', () => {
    const s = actionBarState(base);
    expect(s.createPr).toMatchObject({ visible: true, enabled: true, reason: null });
    expect(s.discard.enabled).toBe(true);
    expect(s.undo).toMatchObject({ visible: true, enabled: true });
    expect(s.commitToMain.visible).toBe(false);
  });

  it('enables Undo only with a checkpoint, idle and allowed', () => {
    expect(actionBarState({ ...base, hasCheckpoints: false }).undo).toMatchObject({
      enabled: false,
      reason: expect.stringMatching(/nothing to undo/i),
    });
    // Undo does not need pending changes, but it does need an idle, running session.
    expect(actionBarState({ ...base, hasChanges: false }).undo.enabled).toBe(true);
    expect(actionBarState({ ...base, agentBusy: true }).undo.enabled).toBe(false);
    expect(actionBarState({ ...base, isOwner: false }).undo).toMatchObject({
      enabled: false,
      reason: expect.stringMatching(/owner or an admin/i),
    });
  });

  it('disables everything while the agent is busy', () => {
    const s = actionBarState({ ...base, agentBusy: true });
    expect(s.createPr).toMatchObject({ enabled: false, reason: expect.stringMatching(/wait/i) });
    expect(s.discard.enabled).toBe(false);
  });

  it('needs changes for Create PR but not for Discard', () => {
    const s = actionBarState({ ...base, hasChanges: false });
    expect(s.createPr).toMatchObject({
      enabled: false,
      reason: expect.stringMatching(/no changes/i),
    });
    expect(s.discard.enabled).toBe(true);
  });

  it('requires a RUNNING, not-ended session', () => {
    expect(actionBarState({ ...base, status: 'STARTING' }).createPr.enabled).toBe(false);
    expect(actionBarState({ ...base, ended: true }).createPr.enabled).toBe(false);
  });

  it('only lets the owner or an admin deliver', () => {
    const other = actionBarState({ ...base, isOwner: false });
    expect(other.createPr).toMatchObject({
      enabled: false,
      reason: expect.stringMatching(/owner or an admin/i),
    });
    expect(actionBarState({ ...base, isOwner: false, role: 'ADMIN' }).createPr.enabled).toBe(true);
  });

  it('shows Commit to main only to admins when org policy enables it', () => {
    expect(actionBarState({ ...base, commitToMainEnabled: true }).commitToMain.visible).toBe(false);
    expect(actionBarState({ ...base, role: 'ADMIN' }).commitToMain.visible).toBe(false);
    const s = actionBarState({ ...base, role: 'OWNER', commitToMainEnabled: true });
    expect(s.commitToMain).toMatchObject({ visible: true, enabled: true });
  });
});

describe('costMeter', () => {
  it('derives ratio and level', () => {
    expect(costMeter({ totalCostUsd: 1, budgetUsd: 5 })).toEqual({ ratio: 0.2, level: 'ok' });
    expect(costMeter({ totalCostUsd: 4, budgetUsd: 5 }).level).toBe('warning');
    expect(costMeter({ totalCostUsd: 6, budgetUsd: 5 })).toEqual({ ratio: 1, level: 'exceeded' });
    expect(costMeter({ totalCostUsd: 6, budgetUsd: 0 })).toEqual({ ratio: 0, level: 'ok' });
    // The server's level wins when given.
    expect(costMeter({ totalCostUsd: 1, budgetUsd: 5, level: 'exceeded' }).level).toBe('exceeded');
  });
});

describe('formatDuration', () => {
  it('formats m:ss and h:mm:ss', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65_000)).toBe('1:05');
    expect(formatDuration(3_723_000)).toBe('1:02:03');
    expect(formatDuration(-5)).toBe('0:00');
  });
});

describe('slash commands', () => {
  const commands = [
    { name: 'plan', description: 'Plan a change first', argumentHint: '<what to change>' },
    { name: 'undo', description: 'Undo the last change', argumentHint: null },
    { name: 'export', description: 'Download the transcript', argumentHint: null },
  ];

  it('parses /name and its arguments', () => {
    expect(parseSlashCommand('/undo')).toEqual({ name: 'undo', args: '' });
    expect(parseSlashCommand('/plan  make it blue ')).toEqual({
      name: 'plan',
      args: 'make it blue',
    });
    expect(parseSlashCommand('/MODE pro')).toEqual({ name: 'mode', args: 'pro' });
    expect(parseSlashCommand('make the button green')).toBeNull();
    expect(parseSlashCommand('/')).toBeNull();
    expect(parseSlashCommand('# a note')).toBeNull();
  });

  it('keeps the palette open only while the name is being typed', () => {
    expect(slashQuery('/')).toBe('');
    expect(slashQuery('/un')).toBe('un');
    expect(slashQuery('/plan make it blue')).toBeNull();
    expect(slashQuery('hello')).toBeNull();
  });

  it('filters by prefix first, then name and description', () => {
    expect(filterCommands(commands, '').map((c) => c.name)).toEqual(['plan', 'undo', 'export']);
    expect(filterCommands(commands, 'un').map((c) => c.name)).toEqual(['undo']);
    expect(filterCommands(commands, 'transcript').map((c) => c.name)).toEqual(['export']);
    expect(filterCommands(commands, 'change').map((c) => c.name)).toEqual(['plan', 'undo']);
    expect(filterCommands(commands, 'zzz')).toEqual([]);
  });
});

describe('subagent mentions (spec §8.8)', () => {
  const names = ['code-reviewer', 'researcher', 'test-runner'];

  it('detects a mention only at the end of the text', () => {
    expect(mentionQuery('@')).toBe('');
    expect(mentionQuery('ask @code')).toBe('code');
    expect(mentionQuery('ask @code-reviewer to look')).toBeNull();
    expect(mentionQuery('user@example.com')).toBeNull();
  });

  it('suggests prefix matches first', () => {
    expect(filterMentions(names, '')).toEqual(['code-reviewer', 'researcher', 'test-runner']);
    expect(filterMentions(names, 're')).toEqual(['researcher', 'code-reviewer']);
    expect(filterMentions(names, 'zzz')).toEqual([]);
  });

  it('completes the mention in place', () => {
    expect(applyMention('ask @res', 'researcher')).toBe('ask @researcher ');
    expect(applyMention('@', 'test-runner')).toBe('@test-runner ');
  });
});
