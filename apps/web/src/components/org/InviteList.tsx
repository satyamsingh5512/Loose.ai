import type { InviteDto, InviteStatus } from '@loose/shared';
import { Link2, Mail } from 'lucide-react';
import { useState } from 'react';
import { toastSuccess } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useInvites, useRevokeInvite } from '@/hooks/api/orgs';
import { formatDate } from '@/lib/utils';

const STATUS_VARIANT: Record<InviteStatus, BadgeProps['variant']> = {
  pending: 'warning',
  accepted: 'success',
  expired: 'secondary',
  revoked: 'destructive',
};

export function InviteList({ orgId }: { orgId: string }) {
  const invites = useInvites(orgId);
  const revoke = useRevokeInvite(orgId);
  const [toRevoke, setToRevoke] = useState<InviteDto | null>(null);

  if (invites.isPending) return <LoadingBlock label="Loading invites…" rows={2} />;
  if (invites.isError) {
    return <QueryError error={invites.error} onRetry={() => void invites.refetch()} />;
  }
  if (invites.data.length === 0) {
    return <p className="text-sm text-muted-foreground">No invites yet.</p>;
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Invite</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invites.data.map((inv) => (
            <TableRow key={inv.id}>
              <TableCell>
                <span className="flex items-center gap-2">
                  {inv.kind === 'email' ? (
                    <Mail className="size-4 text-muted-foreground" aria-hidden="true" />
                  ) : (
                    <Link2 className="size-4 text-muted-foreground" aria-hidden="true" />
                  )}
                  {inv.email ?? 'Shareable link'}
                </span>
              </TableCell>
              <TableCell>{inv.role.toLowerCase()}</TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANT[inv.status]}>{inv.status}</Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">{formatDate(inv.expiresAt)}</TableCell>
              <TableCell className="text-right">
                {inv.status === 'pending' ? (
                  <Button variant="ghost" size="sm" onClick={() => setToRevoke(inv)}>
                    Revoke
                  </Button>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ConfirmDialog
        open={toRevoke !== null}
        onOpenChange={(o) => {
          if (!o) {
            setToRevoke(null);
            revoke.reset();
          }
        }}
        title="Revoke invite?"
        description="The invite link will stop working immediately. People who already joined keep their access."
        confirmLabel="Revoke"
        destructive
        loading={revoke.isPending}
        error={revoke.error}
        onConfirm={() => {
          if (!toRevoke) return;
          revoke.mutate(toRevoke.id, {
            onSuccess: () => {
              toastSuccess('Invite revoked');
              setToRevoke(null);
            },
          });
        }}
      />
    </>
  );
}
