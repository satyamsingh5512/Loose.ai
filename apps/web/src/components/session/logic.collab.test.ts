import { describe, expect, it } from 'vitest';
import { actionBarState, type ActionBarInput } from './logic';

const base: ActionBarInput = {
  status: 'RUNNING',
  agentBusy: false,
  hasChanges: true,
  role: 'MEMBER',
  isOwner: false,
  commitToMainEnabled: false,
  ended: false,
  hasCheckpoints: true,
};

describe('actionBarState — shared sessions (spec §8.18)', () => {
  it('lets a co-editor deliver like the owner', () => {
    const s = actionBarState({ ...base, coEditor: true });
    expect(s.createPr).toMatchObject({ enabled: true, reason: null });
    expect(s.discard.enabled).toBe(true);
    expect(s.undo.enabled).toBe(true);
  });

  it('does not let a viewer collaborator deliver', () => {
    const s = actionBarState(base);
    expect(s.createPr).toMatchObject({
      enabled: false,
      reason: expect.stringMatching(/owner or an admin/i),
    });
    expect(s.discard.enabled).toBe(false);
  });

  it('disables every action while somebody else is in control', () => {
    const s = actionBarState(
      { ...base, isOwner: true, controlledByOther: true },
      {
        nothingToUndo: 'u',
        notRunning: 'r',
        busy: 'b',
        noChanges: 'n',
        notAllowed: 'a',
        controlled: 'Grace has control',
      },
    );
    for (const action of [s.createPr, s.discard, s.undo]) {
      expect(action).toMatchObject({ visible: true, enabled: false, reason: 'Grace has control' });
    }
  });

  it('falls back to a default message when none is supplied', () => {
    const s = actionBarState({ ...base, isOwner: true, controlledByOther: true });
    expect(s.createPr.reason).toMatch(/someone else is in control/i);
  });
});
