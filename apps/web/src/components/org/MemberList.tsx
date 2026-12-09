import { ROLES, type MemberDto, type Role } from '@loose/shared';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { MutationError } from '@/components/errors/MutationError';
import { toastSuccess, useErrorHandler } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DisabledReason } from '@/components/ui/tooltip';
import { useMembers, useRemoveMember, useUpdateMember } from '@/hooks/api/orgs';
import { useAuth } from '@/hooks/useAuth';
import { formatDate, initials } from '@/lib/utils';

const ROLE_NAME: Record<Role, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MEMBER: 'Member',
  VIEWER: 'Viewer',
};

export interface MemberPermissions {
  canEdit: boolean;
  /** Roles the current user may assign to this member. */
  assignable: Role[];
  canRemove: boolean;
  /** Why editing/removing is disabled (shown as a tooltip). */
  reason: string | null;
}

/**
 * Mirror of the server's rules (server is authoritative):
 * - only OWNERs may grant/revoke OWNER or change another owner;
 * - ADMINs may manage ADMIN/MEMBER/VIEWER;
 * - the last OWNER can't be demoted or removed (LSE-ORG-007).
 */
export function memberPermissions(
  myRole: Role | null,
  member: MemberDto,
  ownerCount: number,
): MemberPermissions {
  const none = (reason: string): MemberPermissions => ({
    canEdit: false,
    assignable: [],
    canRemove: false,
    reason,
  });
  if (myRole !== 'OWNER' && myRole !== 'ADMIN') return none('Only admins can manage members.');
  if (member.role === 'OWNER') {
    if (myRole !== 'OWNER') return none('Only an owner can change another owner.');
    if (ownerCount <= 1) return none('An organization needs at least one owner.');
    return { canEdit: true, assignable: [...ROLES], canRemove: true, reason: null };
  }
  const assignable: Role[] = myRole === 'OWNER' ? [...ROLES] : ['ADMIN', 'MEMBER', 'VIEWER'];
  return { canEdit: true, assignable, canRemove: true, reason: null };
}

export function MemberList({ orgId, myRole }: { orgId: string; myRole: Role | null }) {
  const members = useMembers(orgId);
  const update = useUpdateMember(orgId);
  const remove = useRemoveMember(orgId);
  const { user } = useAuth();
  const handleError = useErrorHandler();
  const [toRemove, setToRemove] = useState<MemberDto | null>(null);

  if (members.isPending) return <LoadingBlock label="Loading members…" />;
  if (members.isError) {
    return <QueryError error={members.error} onRetry={() => void members.refetch()} />;
  }

  const list = members.data;
  const ownerCount = list.filter((m) => m.role === 'OWNER').length;

  return (
    <div className="grid gap-4">
      <MutationError error={update.error} />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Member</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Joined</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((m) => {
            const perms = memberPermissions(myRole, m, ownerCount);
            const isMe = m.userId === user?.id;
            const label = m.user.name ?? m.user.email;
            return (
              <TableRow key={m.userId}>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Avatar className="size-7">
                      {m.user.avatarUrl ? <AvatarImage src={m.user.avatarUrl} alt="" /> : null}
                      <AvatarFallback>{initials(label)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="truncate font-medium">
                        {label} {isMe ? <Badge variant="outline">you</Badge> : null}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">{m.user.email}</div>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  {perms.canEdit ? (
                    <Select
                      value={m.role}
                      onValueChange={(v) =>
                        update.mutate(
                          { userId: m.userId, body: { role: v as Role } },
                          {
                            onSuccess: () =>
                              toastSuccess(`${label} is now ${ROLE_NAME[v as Role]}`),
                            onError: (err) => handleError(err),
                          },
                        )
                      }
                      disabled={update.isPending}
                    >
                      <SelectTrigger className="w-32" aria-label={`Role for ${label}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {perms.assignable.map((r) => (
                          <SelectItem key={r} value={r}>
                            {ROLE_NAME[r]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <DisabledReason reason={perms.reason}>
                      <Badge variant="secondary">{ROLE_NAME[m.role]}</Badge>
                    </DisabledReason>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">{formatDate(m.createdAt)}</TableCell>
                <TableCell className="text-right">
                  {perms.canRemove ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setToRemove(m)}
                      aria-label={isMe ? 'Leave organization' : `Remove ${label}`}
                    >
                      <Trash2 aria-hidden="true" />
                      {isMe ? 'Leave' : 'Remove'}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <ConfirmDialog
        open={toRemove !== null}
        onOpenChange={(o) => {
          if (!o) {
            setToRemove(null);
            remove.reset();
          }
        }}
        title={toRemove?.userId === user?.id ? 'Leave organization?' : 'Remove member?'}
        description={
          toRemove
            ? `${toRemove.user.name ?? toRemove.user.email} will lose access to this organization's projects and sessions.`
            : ''
        }
        confirmLabel="Remove"
        destructive
        loading={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (!toRemove) return;
          remove.mutate(toRemove.userId, {
            onSuccess: () => {
              toastSuccess('Member removed');
              setToRemove(null);
            },
          });
        }}
      />
    </div>
  );
}
