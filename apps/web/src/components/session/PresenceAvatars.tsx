/**
 * Who is in the session (spec §8.18): presence avatars with each person's part and a
 * marker for whoever holds control. Joins and leaves are announced politely to
 * assistive technology. Only names and roles are shown — no code or paths — so it is safe
 * in Simple mode.
 */
import type { SessionParticipantRole } from '@loose/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn, initials } from '@/lib/utils';
import type { SessionViewState } from '@/stores/sessionStore';

const MAX_SHOWN = 5;

type PresenceUser = SessionViewState['presence'][number];

const ROLE_KEY: Record<SessionParticipantRole, string> = {
  owner: 'session.collab.roleOwner',
  admin: 'session.collab.roleAdmin',
  co_editor: 'session.collab.roleCoEditor',
  viewer: 'session.collab.roleViewer',
};

export function PresenceAvatars({
  users,
  meId,
}: {
  users: readonly PresenceUser[];
  meId: string | null;
}) {
  const { t } = useTranslation();
  const [announcement, setAnnouncement] = useState('');
  const previous = useRef<Map<string, string> | null>(null);

  useEffect(() => {
    const current = new Map(users.map((u) => [u.id, u.name ?? t('session.collab.someone')]));
    const before = previous.current;
    previous.current = current;
    if (!before) return;
    const notes: string[] = [];
    for (const [id, name] of current) {
      if (!before.has(id) && id !== meId) notes.push(t('session.collab.joined', { name }));
    }
    for (const [id, name] of before) {
      if (!current.has(id) && id !== meId) notes.push(t('session.collab.left', { name }));
    }
    if (notes.length > 0) setAnnouncement(notes.join('. '));
  }, [users, meId, t]);

  if (users.length === 0) return null;
  const shown = users.slice(0, MAX_SHOWN);
  const extra = users.length - shown.length;

  return (
    <div className="flex items-center gap-2" data-testid="presence">
      <ul aria-label={t('session.collab.people')} className="flex -space-x-2">
        {shown.map((u) => {
          const name = u.name ?? t('session.collab.someone');
          const bits = [
            u.id === meId ? t('session.collab.you') : null,
            u.role ? t(ROLE_KEY[u.role]) : null,
            u.controller ? t('session.collab.inControl') : null,
          ].filter(Boolean);
          return (
            <li key={u.id} data-testid="presence-user" data-controller={u.controller || undefined}>
              <Avatar
                className={cn(
                  'size-7 border-2 border-background',
                  u.controller && 'ring-2 ring-primary',
                )}
                title={`${name}${bits.length ? ` (${bits.join(', ')})` : ''}`}
              >
                {u.avatarUrl ? <AvatarImage src={u.avatarUrl} alt="" /> : null}
                <AvatarFallback className="text-[10px]">{initials(name)}</AvatarFallback>
              </Avatar>
              <span className="sr-only">
                {name}
                {bits.length ? ` (${bits.join(', ')})` : ''}
              </span>
            </li>
          );
        })}
        {extra > 0 ? (
          <li className="flex size-7 items-center justify-center rounded-full border-2 border-background bg-muted text-[10px] font-medium">
            {t('session.collab.more', { count: extra })}
          </li>
        ) : null}
      </ul>
      <p className="sr-only" role="status">
        {announcement}
      </p>
    </div>
  );
}
