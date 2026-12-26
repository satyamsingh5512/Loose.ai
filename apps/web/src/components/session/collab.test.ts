import { describe, expect, it } from 'vitest';
import { sessionAccess, type SessionAccessInput } from './collab';

const base: SessionAccessInput = {
  orgRole: 'MEMBER',
  meId: 'u_me',
  ownerId: 'u_owner',
  access: undefined,
  collaborators: null,
  controllerId: null,
  running: true,
};

describe('sessionAccess', () => {
  it('the owner can act and share but not take over', () => {
    const a = sessionAccess({ ...base, ownerId: 'u_me' });
    expect(a).toMatchObject({
      participant: 'owner',
      canAct: true,
      canShare: true,
      canTakeOver: false,
      canRelease: false,
      canLeave: false,
    });
  });

  it('uses the role the API returned', () => {
    const a = sessionAccess({ ...base, access: { role: 'co_editor', canAct: true } });
    expect(a).toMatchObject({ participant: 'co_editor', canAct: true, canShare: false });
    expect(a.canLeave).toBe(true);
  });

  it('viewers can never act, take over or share', () => {
    const a = sessionAccess({ ...base, access: { role: 'viewer', canAct: false } });
    expect(a).toMatchObject({
      isViewer: true,
      canAct: false,
      canShare: false,
      canTakeOver: false,
      canLeave: true,
    });
  });

  it('organization viewers are viewers even if the session says otherwise', () => {
    const a = sessionAccess({
      ...base,
      orgRole: 'VIEWER',
      access: { role: 'co_editor', canAct: true },
    });
    expect(a.isViewer).toBe(true);
    expect(a.canAct).toBe(false);
  });

  it('a live role change beats the stale REST role (viewer ↔ co-editor)', () => {
    const promoted = sessionAccess({
      ...base,
      access: { role: 'viewer', canAct: false },
      collaborators: [{ userId: 'u_me', role: 'CO_EDITOR' }],
    });
    expect(promoted.participant).toBe('co_editor');
    expect(promoted.canAct).toBe(true);
    const demoted = sessionAccess({
      ...base,
      access: { role: 'co_editor', canAct: true },
      collaborators: [{ userId: 'u_me', role: 'VIEWER' }],
    });
    expect(demoted.isViewer).toBe(true);
  });

  it('a developer (co-editor or admin) can take over a running, uncontrolled session', () => {
    for (const role of ['co_editor', 'admin'] as const) {
      expect(sessionAccess({ ...base, access: { role, canAct: true } }).canTakeOver).toBe(true);
    }
    const coEditor = { ...base, access: { role: 'co_editor', canAct: true } } as const;
    expect(sessionAccess({ ...coEditor, running: false }).canTakeOver).toBe(false);
    expect(sessionAccess({ ...coEditor, lockedToSimple: true }).canTakeOver).toBe(false);
    expect(sessionAccess({ ...coEditor, controllerId: 'u_other' }).canTakeOver).toBe(false);
  });

  it('while somebody else is in control nobody but the controller acts; owner and admin can release', () => {
    const owner = sessionAccess({ ...base, ownerId: 'u_me', controllerId: 'u_dev' });
    expect(owner).toMatchObject({ controlledByOther: true, canAct: false, canRelease: true });

    const coEditor = sessionAccess({
      ...base,
      access: { role: 'co_editor', canAct: false },
      controllerId: 'u_dev',
    });
    expect(coEditor).toMatchObject({ canAct: false, canRelease: false });

    const controller = sessionAccess({
      ...base,
      access: { role: 'co_editor', canAct: true },
      controllerId: 'u_me',
    });
    expect(controller).toMatchObject({
      isController: true,
      controlledByOther: false,
      canAct: true,
      canRelease: true,
    });
  });

  it('without access info (older server): owner, admin, otherwise read-only', () => {
    expect(sessionAccess({ ...base, ownerId: 'u_me' }).participant).toBe('owner');
    expect(sessionAccess({ ...base, orgRole: 'ADMIN' }).participant).toBe('admin');
    expect(sessionAccess(base).participant).toBe('viewer');
  });
});
