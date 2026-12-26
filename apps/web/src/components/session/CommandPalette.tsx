/**
 * Slash command palette (spec §8.6.1) and `@subagent` mentions (spec §8.8): a filterable
 * listbox above the chat input, opened by typing `/` or `@`. The composer owns the
 * keyboard handling (Up/Down/Enter/Tab/Escape) and renders this as the popup of an ARIA
 * combobox.
 */
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { PaletteCommand } from './logic';

export const PALETTE_LISTBOX_ID = 'session-command-palette';

export function paletteOptionId(name: string): string {
  return `${PALETTE_LISTBOX_ID}-opt-${name}`;
}

export function CommandPalette({
  commands,
  activeIndex,
  onPick,
  onHover,
}: {
  commands: readonly PaletteCommand[];
  activeIndex: number;
  onPick: (command: PaletteCommand) => void;
  onHover: (index: number) => void;
}) {
  const { t } = useTranslation();
  if (commands.length === 0) {
    return (
      <div
        id={PALETTE_LISTBOX_ID}
        role="listbox"
        aria-label={t('session.commands.listLabel')}
        className="max-h-56 overflow-y-auto rounded-md border bg-popover p-2 text-xs text-muted-foreground shadow-md"
      >
        {t('session.commands.none')}
      </div>
    );
  }
  return (
    <ul
      id={PALETTE_LISTBOX_ID}
      role="listbox"
      aria-label={t('session.commands.listLabel')}
      className="max-h-56 overflow-y-auto rounded-md border bg-popover p-1 shadow-md"
      data-testid="command-palette"
    >
      {commands.map((c, i) => (
        <li
          key={c.name}
          id={paletteOptionId(c.name)}
          role="option"
          aria-selected={i === activeIndex}
          className={cn(
            'cursor-pointer rounded-sm px-2 py-1.5 text-xs',
            i === activeIndex && 'bg-accent text-accent-foreground',
          )}
          onMouseEnter={() => onHover(i)}
          // The textarea keeps focus: pick on mousedown, before it would blur.
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(c);
          }}
        >
          <span className="font-mono font-medium">/{c.name}</span>
          {c.argumentHint ? (
            <span className="ml-1 font-mono text-muted-foreground">{c.argumentHint}</span>
          ) : null}
          <span className="ml-2 text-muted-foreground">{c.description}</span>
        </li>
      ))}
    </ul>
  );
}

export const MENTION_LISTBOX_ID = 'session-mention-palette';

export function mentionOptionId(name: string): string {
  return `${MENTION_LISTBOX_ID}-opt-${name}`;
}

/** Pro: `@subagent` suggestions above the chat input (spec §8.8). */
export function MentionPalette({
  names,
  activeIndex,
  onPick,
  onHover,
}: {
  names: readonly string[];
  activeIndex: number;
  onPick: (name: string) => void;
  onHover: (index: number) => void;
}) {
  const { t } = useTranslation();
  if (names.length === 0) {
    return (
      <div
        id={MENTION_LISTBOX_ID}
        role="listbox"
        aria-label={t('session.mentions.listLabel')}
        className="max-h-56 overflow-y-auto rounded-md border bg-popover p-2 text-xs text-muted-foreground shadow-md"
      >
        {t('session.mentions.none')}
      </div>
    );
  }
  return (
    <ul
      id={MENTION_LISTBOX_ID}
      role="listbox"
      aria-label={t('session.mentions.listLabel')}
      className="max-h-56 overflow-y-auto rounded-md border bg-popover p-1 shadow-md"
      data-testid="mention-palette"
    >
      {names.map((name, i) => (
        <li
          key={name}
          id={mentionOptionId(name)}
          role="option"
          aria-selected={i === activeIndex}
          className={cn(
            'cursor-pointer rounded-sm px-2 py-1.5 text-xs',
            i === activeIndex && 'bg-accent text-accent-foreground',
          )}
          onMouseEnter={() => onHover(i)}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(name);
          }}
        >
          <span className="font-mono font-medium">@{name}</span>
        </li>
      ))}
    </ul>
  );
}
