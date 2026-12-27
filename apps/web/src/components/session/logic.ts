/** Pure helpers for the session screen (unit-tested). */
import {
  costLevel,
  isAdminRole,
  type AgentState,
  type CostLevel,
  type Role,
  type SessionStatus,
} from '@loose/shared';

export interface ActionState {
  visible: boolean;
  enabled: boolean;
  /** Why it's disabled (tooltip / sr text), null when enabled. */
  reason: string | null;
}

export interface ActionBarInput {
  status: SessionStatus | null;
  agentBusy: boolean;
  hasChanges: boolean;
  role: Role | null;
  isOwner: boolean;
  commitToMainEnabled: boolean;
  ended: boolean;
  /** At least one checkpoint can be rewound (spec §8.5). */
  hasCheckpoints: boolean;
  /** A co-editor of a shared session may deliver like the owner (spec §8.18). */
  coEditor?: boolean;
  /** Someone else holds control of the session: every action waits for them. */
  controlledByOther?: boolean;
}

export interface ActionBarState {
  undo: ActionState;
  createPr: ActionState;
  commitToMain: ActionState;
  discard: ActionState;
}

export interface ActionBarReasons {
  nothingToUndo: string;
  notRunning: string;
  busy: string;
  noChanges: string;
  notAllowed: string;
  /** Optional: shown while another participant is in control. */
  controlled?: string;
}

const DEFAULT_REASONS: ActionBarReasons = {
  nothingToUndo: 'There is nothing to undo yet.',
  notRunning: 'The session is not running.',
  busy: 'Wait for the current step to finish.',
  noChanges: 'There are no changes yet.',
  notAllowed: 'Only the session owner or an admin can do this.',
};

/**
 * Footer action rules (spec §12, §7.4): actions enable only when the session is
 * RUNNING, the agent is idle and there are changes; Create PR / Discard / Undo need the
 * owner or an admin; Commit to main is visible only to admins when org policy allows it.
 * Discard doesn't need changes (throwing away an empty session is fine); Undo needs a
 * checkpoint instead.
 */
export function actionBarState(
  input: ActionBarInput,
  reasons: ActionBarReasons = DEFAULT_REASONS,
): ActionBarState {
  const admin = isAdminRole(input.role);
  const canDeliver = input.isOwner || admin || input.coEditor === true;
  const running = input.status === 'RUNNING' && !input.ended;

  const gate = (needsChanges: boolean, allowed: boolean): ActionState => {
    let reason: string | null = null;
    if (!allowed) reason = reasons.notAllowed;
    else if (input.controlledByOther)
      reason = reasons.controlled ?? 'Someone else is in control of this session right now.';
    else if (!running) reason = reasons.notRunning;
    else if (input.agentBusy) reason = reasons.busy;
    else if (needsChanges && !input.hasChanges) reason = reasons.noChanges;
    return { visible: true, enabled: reason === null, reason };
  };

  const undo = gate(false, canDeliver);
  return {
    undo:
      undo.enabled && !input.hasCheckpoints
        ? { visible: true, enabled: false, reason: reasons.nothingToUndo }
        : undo,
    createPr: gate(true, canDeliver),
    commitToMain: admin && input.commitToMainEnabled ? gate(true, true) : hidden(),
    discard: gate(false, canDeliver),
  };
}

function hidden(): ActionState {
  return { visible: false, enabled: false, reason: null };
}

const usdFmt = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatUsd(v: number): string {
  return usdFmt.format(Number.isFinite(v) ? v : 0);
}

/** `12:05` / `1:02:03`. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Cost meter fill ratio (0..1) and level, from a cost_update-like object. */
export function costMeter(c: { totalCostUsd: number; budgetUsd: number; level?: CostLevel }): {
  ratio: number;
  level: CostLevel;
} {
  const ratio = c.budgetUsd > 0 ? Math.min(1, c.totalCostUsd / c.budgetUsd) : 0;
  return { ratio, level: c.level ?? costLevel(c.totalCostUsd, c.budgetUsd) };
}

export const BUSY_AGENT_STATES: ReadonlySet<AgentState> = new Set<AgentState>([
  'thinking',
  'reading',
  'editing',
  'running',
  'waiting_approval',
  'finishing',
]);

/** Heuristic for "this text looks like a file path" — used by tests and Simple-mode guards. */
export const PATH_LIKE = /(?:^|\s)(?:\.{0,2}\/)?[\w.-]+\/[\w./-]+\.[a-z0-9]{1,6}\b/i;

// ---- slash commands (spec §8.6.1) ---------------------------------------------------------

export interface PaletteCommand {
  name: string;
  description: string;
  argumentHint: string | null;
}

/** `/name args` → the command and its arguments; null when the text isn't a command. */
export function parseSlashCommand(value: string): { name: string; args: string } | null {
  const m = /^\/([a-zA-Z0-9][a-zA-Z0-9-]*)(?:[ \t]+([\s\S]*))?$/.exec(value.trim());
  if (!m) return null;
  return { name: (m[1] ?? '').toLowerCase(), args: (m[2] ?? '').trim() };
}

/**
 * The partial command name while the palette should stay open (`/`, `/un`), or null once
 * the user typed a space (they are writing arguments) or the text isn't a command.
 */
export function slashQuery(value: string): string | null {
  const m = /^\/([a-zA-Z0-9-]*)$/.exec(value);
  return m ? (m[1] ?? '').toLowerCase() : null;
}

/** Palette filter: prefix matches first, then name/description substring matches. */
export function filterCommands<T extends PaletteCommand>(
  commands: readonly T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...commands];
  const rank = (c: T) =>
    c.name.startsWith(q)
      ? 0
      : c.name.includes(q)
        ? 1
        : c.description.toLowerCase().includes(q)
          ? 2
          : -1;
  return commands
    .map((c) => ({ c, r: rank(c) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.c);
}

// ---- subagent mentions (spec §8.8, Pro only) ----------------------------------------------

export const MAX_MENTION_SUGGESTIONS = 8;

/**
 * The partial subagent name being typed at the end of the text (`@`, `@code-`), or null
 * when the caret isn't in a mention.
 */
export function mentionQuery(value: string): string | null {
  const m = /(?:^|[\s(])@([a-zA-Z0-9-]*)$/.exec(value);
  return m ? (m[1] ?? '').toLowerCase() : null;
}

/** Subagent names matching a mention query, prefix matches first. */
export function filterMentions(names: readonly string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  return names
    .filter((n) => !q || n.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        Number(b.toLowerCase().startsWith(q)) - Number(a.toLowerCase().startsWith(q)) ||
        a.localeCompare(b),
    )
    .slice(0, MAX_MENTION_SUGGESTIONS);
}

/** Replace the trailing `@partial` with the chosen `@name `. */
export function applyMention(value: string, name: string): string {
  return value.replace(/@[a-zA-Z0-9-]*$/, `@${name} `);
}
