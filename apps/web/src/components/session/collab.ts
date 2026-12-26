/**
 * Who may do what in a session screen (spec §8.18, shared sessions). Pure and unit-tested.
 *
 * The server is authoritative (it answers LSE-ORG-002 for viewers and LSE-AGT-017 while
 * somebody else is in control); these rules only decide what the UI offers. They are
 * recomputed live from the REST `access` plus `share_updated` / `control_changed`.
 */
import {
  isAdminRole,
  type Role,
  type SessionCollaboratorDto,
  type SessionParticipantRole,
} from '@loose/shared';

export interface SessionAccessInput {
  /** The caller's role in the session's organization (null while loading). */
  orgRole: Role | null;
  meId: string | null;
  ownerId: string | null;
  /** `SessionDto.access` as the API returned it (absent on older servers). */
  access?: { role: SessionParticipantRole; canAct: boolean } | null | undefined;
  /** Live collaborator list (`share_updated`); overrides a stale REST role. */
  collaborators?: readonly Pick<SessionCollaboratorDto, 'userId' | 'role'>[] | null | undefined;
  /** Participant currently in control (null = the owner drives). */
  controllerId: string | null;
  running: boolean;
  /** The server already refused a Pro switch (LSE-ORG-009): no take-over for this person. */
  lockedToSimple?: boolean;
}

export interface SessionAccessView {
  participant: SessionParticipantRole;
  isOwner: boolean;
  isViewer: boolean;
  isCoEditor: boolean;
  /** Someone other than the caller holds control. */
  controlledByOther: boolean;
  isController: boolean;
  /** May send messages, decide approvals, deliver. */
  canAct: boolean;
  /** Owner or org admin: may invite and remove people. */
  canShare: boolean;
  /** A developer (co-editor or admin) may take over a running, uncontrolled session. */
  canTakeOver: boolean;
  /** The controller, the owner or an admin may hand control back. */
  canRelease: boolean;
  /** Collaborators (not the owner) may leave a shared session. */
  canLeave: boolean;
}

export function sessionAccess(input: SessionAccessInput): SessionAccessView {
  const { orgRole, meId, ownerId, access, collaborators, controllerId } = input;
  const isOwnerById = meId !== null && ownerId !== null && meId === ownerId;

  let participant: SessionParticipantRole;
  if (access) participant = access.role;
  else if (isOwnerById) participant = 'owner';
  else if (isAdminRole(orgRole)) participant = 'admin';
  else participant = 'viewer';

  // A live role change (viewer ↔ co-editor) beats the role fetched with the session.
  const mine = meId ? collaborators?.find((c) => c.userId === meId) : undefined;
  if (mine && participant !== 'owner' && participant !== 'admin') {
    participant = mine.role === 'CO_EDITOR' ? 'co_editor' : 'viewer';
  }
  // Organization viewers can never write, whatever the session says.
  if (orgRole === 'VIEWER') participant = 'viewer';

  const isViewer = participant === 'viewer';
  const isController = meId !== null && controllerId === meId;
  const controlledByOther = controllerId !== null && !isController;
  const isOwner = participant === 'owner';
  const isCoEditor = participant === 'co_editor';
  const ownerOrAdmin = participant === 'owner' || participant === 'admin';
  const developer = participant === 'co_editor' || participant === 'admin';

  return {
    participant,
    isOwner,
    isViewer,
    isCoEditor,
    controlledByOther,
    isController,
    canAct: !isViewer && !controlledByOther,
    canShare: ownerOrAdmin,
    canTakeOver:
      input.running && developer && controllerId === null && !(input.lockedToSimple ?? false),
    canRelease: controllerId !== null && (isController || ownerOrAdmin),
    canLeave: participant === 'co_editor' || participant === 'viewer',
  };
}

/** Short, mode-safe description of how a person takes part. */
export const PARTICIPANT_LABEL: Record<SessionParticipantRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  co_editor: 'Co-editor',
  viewer: 'Viewing',
};
