/**
 * Webhooks tab of the organization settings (spec §8.15, admin only): outbound,
 * HMAC-signed event webhooks with retries.
 *
 * - Create with event checkboxes; the signing secret is shown ONCE (also after a rotate).
 * - Enable / disable, test ping (result announced in a live region), delivery log with
 *   redeliver, rotate secret, delete.
 */
import type { WebhookDto } from '@loose/shared';
import { FlaskConical, KeyRound, ListChecks, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { MutationError } from '@/components/errors/MutationError';
import { toastSuccess, useErrorHandler } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import {
  EmptyState,
  ExtensionList,
  ExtensionRow,
  PanelHeader,
} from '@/components/extensions/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Checkbox } from '@/components/ui/input';
import {
  useDeleteWebhook,
  useRotateWebhookSecret,
  useTestWebhook,
  useUpdateWebhook,
  useWebhooks,
} from '@/hooks/api/platform';
import { formatRelative } from '@/lib/utils';
import {
  CreateWebhookDialog,
  DeliveriesDialog,
  eventLabel,
  SecretRevealDialog,
} from './WebhookDialogs';

function WebhookStatus({ webhook }: { webhook: WebhookDto }) {
  if (webhook.disabledAt) {
    return (
      <Badge variant="destructive" data-testid="webhook-state">
        Turned off after repeated failures
      </Badge>
    );
  }
  if (!webhook.active) {
    return (
      <Badge variant="outline" data-testid="webhook-state">
        Paused
      </Badge>
    );
  }
  return (
    <Badge variant="success" data-testid="webhook-state">
      Active
    </Badge>
  );
}

export function WebhooksPanel({ orgId }: { orgId: string }) {
  const webhooks = useWebhooks(orgId);
  const update = useUpdateWebhook(orgId);
  const del = useDeleteWebhook(orgId);
  const rotate = useRotateWebhookSecret(orgId);
  const test = useTestWebhook(orgId);
  const handleError = useErrorHandler();

  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<WebhookDto | null>(null);
  const [rotating, setRotating] = useState<WebhookDto | null>(null);
  const [viewing, setViewing] = useState<WebhookDto | null>(null);
  /** The one-time secret, kept only while its reveal dialog is open. */
  const [revealed, setRevealed] = useState<{ title: string; secret: string } | null>(null);
  /** Result of the last test ping (announced politely to assistive tech). */
  const [testNote, setTestNote] = useState('');

  if (webhooks.isPending) return <LoadingBlock label="Loading webhooks…" />;
  if (webhooks.isError) {
    return <QueryError error={webhooks.error} onRetry={() => void webhooks.refetch()} />;
  }

  return (
    <div className="grid gap-4">
      <PanelHeader
        title="Webhooks"
        description="Send a signed request to your own service when sessions start, finish, fail, open a pull request or run out of budget."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            New webhook
          </Button>
        }
      />
      <MutationError error={update.error ?? test.error} />
      <div role="status" aria-live="polite" data-testid="webhook-test-result">
        {testNote ? (
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{testNote}</p>
        ) : null}
      </div>

      {webhooks.data.length === 0 ? (
        <EmptyState>No webhooks yet. Create one to get notified when something happens.</EmptyState>
      ) : (
        <ExtensionList label="Webhooks">
          {webhooks.data.map((w) => (
            <ExtensionRow
              key={w.id}
              title={w.name || w.url}
              badges={<WebhookStatus webhook={w} />}
              description={w.name ? <span className="break-all">{w.url}</span> : undefined}
              details={
                <div className="grid gap-1.5">
                  <ul aria-label={`Events of ${w.name || w.url}`} className="flex flex-wrap gap-1">
                    {w.events.map((ev) => (
                      <li key={ev}>
                        <Badge variant="secondary">{eventLabel(ev)}</Badge>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">
                    {w.lastDeliveryAt
                      ? `Last delivery ${formatRelative(w.lastDeliveryAt)}: ${w.lastStatus ?? 'unknown'}`
                      : 'No deliveries yet'}
                    {w.failureCount > 0 ? ` · ${w.failureCount} failed in a row` : ''}
                  </p>
                </div>
              }
              actions={
                <>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={w.active}
                      aria-label={`${w.active ? 'Pause' : 'Enable'} ${w.name || w.url}`}
                      onChange={(e) =>
                        update.mutate(
                          { id: w.id, body: { active: e.target.checked } },
                          {
                            onSuccess: () =>
                              toastSuccess(e.target.checked ? 'Webhook enabled' : 'Webhook paused'),
                            onError: (err) => handleError(err),
                          },
                        )
                      }
                    />
                    Enabled
                  </label>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={test.isPending && test.variables === w.id}
                    onClick={() =>
                      test.mutate(w.id, {
                        onSuccess: (d) =>
                          setTestNote(
                            d.status === 'SUCCEEDED'
                              ? `Test ping to ${w.name || w.url} succeeded (HTTP ${d.responseStatus ?? 200}).`
                              : `Test ping to ${w.name || w.url} failed: ${d.error ?? (d.responseStatus !== null ? `HTTP ${d.responseStatus}` : 'no response')}.`,
                          ),
                        onError: (err) => handleError(err),
                      })
                    }
                  >
                    <FlaskConical aria-hidden="true" />
                    Test
                    <span className="sr-only"> {w.name || w.url}</span>
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setViewing(w)}>
                    <ListChecks aria-hidden="true" />
                    Deliveries
                    <span className="sr-only"> of {w.name || w.url}</span>
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setRotating(w)}>
                    <KeyRound aria-hidden="true" />
                    <span className="sr-only">Rotate secret of {w.name || w.url}</span>
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeleting(w)}>
                    <Trash2 aria-hidden="true" />
                    <span className="sr-only">Delete {w.name || w.url}</span>
                  </Button>
                </>
              }
            />
          ))}
        </ExtensionList>
      )}

      {creating ? (
        <CreateWebhookDialog
          orgId={orgId}
          onClose={() => setCreating(false)}
          onCreated={(webhook, secret) => {
            setCreating(false);
            setRevealed({ title: `Signing secret for ${webhook.name || webhook.url}`, secret });
          }}
        />
      ) : null}
      {revealed ? (
        <SecretRevealDialog
          title={revealed.title}
          secret={revealed.secret}
          onClose={() => setRevealed(null)}
        />
      ) : null}
      {viewing ? (
        <DeliveriesDialog orgId={orgId} webhook={viewing} onClose={() => setViewing(null)} />
      ) : null}

      <ConfirmDialog
        open={rotating !== null}
        onOpenChange={(o) => {
          if (!o) {
            setRotating(null);
            rotate.reset();
          }
        }}
        title={`Rotate the secret of ${rotating?.name || rotating?.url || 'this webhook'}?`}
        description="The old secret stops working immediately. Update your receiver with the new one."
        confirmLabel="Rotate secret"
        destructive
        loading={rotate.isPending}
        error={rotate.error}
        onConfirm={() => {
          const target = rotating;
          if (!target) return;
          rotate.mutate(target.id, {
            onSuccess: (res) => {
              rotate.reset();
              setRotating(null);
              setRevealed({
                title: `New signing secret for ${target.name || target.url}`,
                secret: res.secret,
              });
            },
          });
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => {
          if (!o) {
            setDeleting(null);
            del.reset();
          }
        }}
        title={`Delete ${deleting?.name || deleting?.url || 'webhook'}?`}
        description="Events stop being sent to this endpoint and its delivery history is removed."
        confirmLabel="Delete webhook"
        destructive
        loading={del.isPending}
        error={del.error}
        onConfirm={() => {
          const target = deleting;
          if (!target) return;
          del.mutate(target.id, {
            onSuccess: () => {
              toastSuccess('Webhook deleted');
              setDeleting(null);
            },
          });
        }}
      />
    </div>
  );
}
