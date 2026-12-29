/**
 * Dialogs of the Webhooks admin page (spec §8.15): create, one-time secret reveal and the
 * delivery log with redeliver.
 *
 * The signing secret is returned exactly once (create / rotate). It lives only in the
 * state of the page that opened the reveal dialog and is dropped when the dialog closes.
 */
import {
  createWebhookBodySchema,
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_SIGNATURE_HEADER,
  zodIssuesToFieldErrors,
  type WebhookDeliveryDto,
  type WebhookDto,
  type WebhookEventType,
} from '@loose/shared';
import { RotateCw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { fieldErrorOf, MutationError } from '@/components/errors/MutationError';
import { toastSuccess, useErrorHandler } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { CopyField } from '@/components/org/InviteModal';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Checkbox, Input, NativeSelect } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useCreateWebhook, useRedeliver, useWebhookDeliveries } from '@/hooks/api/platform';
import { formatDateTime } from '@/lib/utils';

export const WEBHOOK_EVENT_LABELS: Record<WebhookEventType, { label: string; hint: string }> = {
  'session.started': { label: 'Session started', hint: 'A workspace is ready.' },
  'session.completed': { label: 'Session completed', hint: 'Delivered or discarded.' },
  'session.errored': { label: 'Session failed', hint: 'The session stopped with an error.' },
  'pr.created': { label: 'Pull request created', hint: 'A session opened a pull request.' },
  'budget.exceeded': {
    label: 'Budget exceeded',
    hint: 'A spending limit stopped or blocked work.',
  },
};

export function eventLabel(event: string): string {
  return WEBHOOK_EVENT_LABELS[event as WebhookEventType]?.label ?? event;
}

/** Shows a signing secret once. Closing it forgets the secret for good. */
export function SecretRevealDialog({
  title,
  secret,
  onClose,
}: {
  title: string;
  secret: string;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            This is the only time the signing secret is shown. Store it where your receiver can read
            it. It is used to verify the <code>{WEBHOOK_SIGNATURE_HEADER}</code> header on every
            delivery.
          </DialogDescription>
        </DialogHeader>
        <CopyField id="webhook-secret" label="Signing secret" value={secret} />
        <DialogFooter>
          <Button onClick={onClose}>I&apos;ve copied it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CreateWebhookDialog({
  orgId,
  onClose,
  onCreated,
}: {
  orgId: string;
  onClose: () => void;
  /** Called with the new webhook and its one-time secret. */
  onCreated: (webhook: WebhookDto, secret: string) => void;
}) {
  const create = useCreateWebhook(orgId);
  const handleError = useErrorHandler();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<WebhookEventType[]>([]);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const err = (p: string) => errors[p]?.[0] ?? fieldErrorOf(create.error, p);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = createWebhookBodySchema.safeParse({ name, url: url.trim(), events });
    if (!parsed.success) {
      setErrors(zodIssuesToFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    create.mutate(parsed.data, {
      onSuccess: (res) => {
        const { secret, ...webhook } = res;
        // Drop the secret from the mutation cache; the caller keeps it while it is shown.
        create.reset();
        onCreated(webhook, secret);
      },
      onError: (error) => handleError(error),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogContent className="max-w-xl">
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New webhook</DialogTitle>
            <DialogDescription>
              loose.ai sends a signed JSON request to your endpoint when the chosen events happen.
              Failed deliveries are retried with backoff.
            </DialogDescription>
          </DialogHeader>
          <Field id="webhook-name" label="Name (optional)" error={err('name')}>
            {(aria) => (
              <Input
                {...aria}
                value={name}
                placeholder="Deploy bot"
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Field
            id="webhook-url"
            label="Endpoint URL"
            description="Must be a public https URL."
            error={err('url')}
            required
          >
            {(aria) => (
              <Input
                {...aria}
                inputMode="url"
                autoComplete="off"
                value={url}
                placeholder="https://example.com/loose/webhook"
                onChange={(e) => setUrl(e.target.value)}
              />
            )}
          </Field>
          <fieldset
            className="grid gap-2"
            aria-describedby={err('events') ? 'webhook-events-error' : undefined}
          >
            <legend className="mb-1 text-sm font-medium">Events</legend>
            {WEBHOOK_EVENT_TYPES.map((ev) => (
              <label key={ev} className="flex items-start gap-2 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={events.includes(ev)}
                  onChange={(e) =>
                    setEvents(e.target.checked ? [...events, ev] : events.filter((x) => x !== ev))
                  }
                />
                <span>
                  {WEBHOOK_EVENT_LABELS[ev].label}{' '}
                  <code className="text-xs text-muted-foreground">{ev}</code>
                  <span className="block text-xs text-muted-foreground">
                    {WEBHOOK_EVENT_LABELS[ev].hint}
                  </span>
                </span>
              </label>
            ))}
            {err('events') ? (
              <p
                id="webhook-events-error"
                className="text-xs font-medium text-destructive"
                role="alert"
              >
                {err('events')}
              </p>
            ) : null}
          </fieldset>
          <MutationError error={create.error} hideCodes={['LSE-VAL-001']} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Create webhook
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const DELIVERY_VARIANT: Record<WebhookDeliveryDto['status'], BadgeProps['variant']> = {
  PENDING: 'secondary',
  SUCCEEDED: 'success',
  FAILED: 'destructive',
};
const DELIVERY_LABEL: Record<WebhookDeliveryDto['status'], string> = {
  PENDING: 'Pending',
  SUCCEEDED: 'Delivered',
  FAILED: 'Failed',
};

export function DeliveryStatusBadge({ status }: { status: WebhookDeliveryDto['status'] }) {
  return (
    <Badge variant={DELIVERY_VARIANT[status]} data-testid="delivery-status" data-status={status}>
      {DELIVERY_LABEL[status]}
    </Badge>
  );
}

/** Recent deliveries of one webhook, with a status filter and redeliver. */
export function DeliveriesDialog({
  orgId,
  webhook,
  onClose,
}: {
  orgId: string;
  webhook: WebhookDto;
  onClose: () => void;
}) {
  const [status, setStatus] = useState('');
  const deliveries = useWebhookDeliveries(orgId, webhook.id, status ? { status } : {});
  const redeliver = useRedeliver(orgId, webhook.id);
  const handleError = useErrorHandler();
  const rows = deliveries.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <Dialog open onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Deliveries: {webhook.name || webhook.url}</DialogTitle>
          <DialogDescription>
            The last 30 days of attempts. A failed delivery is retried automatically; you can also
            send it again by hand.
          </DialogDescription>
        </DialogHeader>
        <Field id="delivery-status-filter" label="Show">
          {(aria) => (
            <NativeSelect
              {...aria}
              className="w-auto"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">All deliveries</option>
              <option value="PENDING">Pending</option>
              <option value="SUCCEEDED">Delivered</option>
              <option value="FAILED">Failed</option>
            </NativeSelect>
          )}
        </Field>
        <MutationError error={redeliver.error} />
        {deliveries.isPending ? (
          <LoadingBlock label="Loading deliveries…" rows={3} />
        ) : deliveries.isError ? (
          <QueryError error={deliveries.error} onRetry={() => void deliveries.refetch()} />
        ) : rows.length === 0 ? (
          <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            No deliveries yet.
          </p>
        ) : (
          <div aria-live="polite">
            <Table aria-label="Webhook deliveries">
              <TableHeader>
                <TableRow>
                  <TableHead>Event</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Attempts</TableHead>
                  <TableHead>Response</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-mono text-xs">{d.event}</TableCell>
                    <TableCell>
                      <DeliveryStatusBadge status={d.status} />
                    </TableCell>
                    <TableCell className="tabular-nums">{d.attempts}</TableCell>
                    <TableCell className="max-w-48 truncate text-xs text-muted-foreground">
                      {d.responseStatus !== null
                        ? `HTTP ${d.responseStatus}`
                        : (d.error ?? (d.status === 'PENDING' ? 'Waiting' : 'None'))}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(d.deliveredAt ?? d.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      {d.status === 'PENDING' ? null : (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!webhook.active || redeliver.isPending}
                          onClick={() =>
                            redeliver.mutate(d.id, {
                              onSuccess: () => toastSuccess('Delivery sent again'),
                              onError: (e) => handleError(e),
                            })
                          }
                        >
                          <RotateCw aria-hidden="true" />
                          Redeliver
                          <span className="sr-only"> {d.event}</span>
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <DialogFooter>
          {deliveries.hasNextPage ? (
            <Button
              variant="outline"
              loading={deliveries.isFetchingNextPage}
              onClick={() => void deliveries.fetchNextPage()}
            >
              Load more
            </Button>
          ) : null}
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
