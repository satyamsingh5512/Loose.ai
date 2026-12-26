/**
 * Plan proposal card (spec §8.4). Simple mode shows a plain-English checklist with
 * Approve / Edit / Cancel; Pro mode shows the plan as editable Markdown and sends the
 * edited text with the approval. Simple mode never sees the Markdown.
 */
import type { Mode } from '@loose/shared';
import { Check, ListChecks, Pencil, Send, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import type { ApprovalItem } from '@/stores/sessionStore';

export interface PlanCardProps {
  item: ApprovalItem;
  mode: Mode;
  /** Caller may decide approvals in this session (owner or admin, not a viewer). */
  canDecide: boolean;
  /** Approve, optionally with the edited Markdown (Pro). */
  onApprove: (plan?: string) => void;
  onCancel: () => void;
  /** Simple "Edit": cancel this plan and describe what to change instead. */
  onEdit: (text: string) => void;
}

export function PlanCard({ item, mode, canDecide, onApprove, onCancel, onEdit }: PlanCardProps) {
  const { t } = useTranslation();
  const a = item.approval;
  const steps = a.plan?.steps ?? [];
  const pending = a.status === 'PENDING';
  const isPro = mode === 'PRO';
  const [markdown, setMarkdown] = useState(a.plan?.markdown ?? '');
  const [editing, setEditing] = useState(false);
  const [feedback, setFeedback] = useState('');
  const busy = Boolean(item.submitting);
  const canAct = pending && canDecide;
  const titleId = `plan-${a.id}-title`;

  return (
    <article
      className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm"
      aria-labelledby={titleId}
      data-testid="plan-card"
      data-status={a.status}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <ListChecks className="size-4 text-primary" aria-hidden="true" />
        <h3 id={titleId} className="font-medium">
          {a.summary || t('session.plan.title')}
        </h3>
      </div>
      {steps.length > 0 ? (
        <ol className="grid list-decimal gap-1 pl-5" data-testid="plan-steps">
          {steps.map((step, i) => (
            <li key={`${i}-${step}`}>{step}</li>
          ))}
        </ol>
      ) : !isPro ? (
        <p className="text-muted-foreground">{t('session.plan.empty')}</p>
      ) : null}

      {isPro && pending && canDecide ? (
        <div className="mt-3">
          <Field
            id={`plan-${a.id}-markdown`}
            label={t('session.plan.markdownLab')}
            description={t('session.plan.markdownHint')}
          >
            {(aria) => (
              <Textarea
                {...aria}
                rows={8}
                value={markdown}
                onChange={(e) => setMarkdown(e.target.value)}
                className="font-mono text-xs"
                data-testid="plan-markdown"
              />
            )}
          </Field>
        </div>
      ) : isPro && a.plan?.markdown ? (
        <pre className="mt-3 overflow-x-auto rounded bg-muted p-2 text-xs whitespace-pre-wrap">
          {a.plan.markdown}
        </pre>
      ) : null}

      {canAct ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => onApprove(isPro && markdown.trim() ? markdown.trim() : undefined)}
            loading={item.submitting === 'approve'}
            disabled={busy}
          >
            <Check aria-hidden="true" />
            {t('session.plan.approve')}
          </Button>
          {!isPro ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditing((v) => !v)}
              aria-expanded={editing}
              disabled={busy}
            >
              <Pencil aria-hidden="true" />
              {t('session.plan.edit')}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            onClick={onCancel}
            loading={item.submitting === 'deny'}
            disabled={busy}
          >
            <X aria-hidden="true" />
            {t('session.plan.cancel')}
          </Button>
        </div>
      ) : null}

      {canAct && editing && !isPro ? (
        <form
          className="mt-3 grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const text = feedback.trim();
            if (!text) return;
            setEditing(false);
            setFeedback('');
            onEdit(text);
          }}
        >
          <Field id={`plan-${a.id}-feedback`} label={t('session.plan.editLabel')}>
            {(aria) => (
              <Textarea
                {...aria}
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder={t('session.plan.editPlaceholder')}
                className="resize-none"
              />
            )}
          </Field>
          <div>
            <Button type="submit" size="sm" disabled={!feedback.trim()}>
              <Send aria-hidden="true" />
              {t('session.plan.editSend')}
            </Button>
          </div>
        </form>
      ) : null}

      {!pending ? (
        <p className="mt-2 text-xs font-medium" role="status">
          {a.status === 'APPROVED'
            ? t('session.plan.approved')
            : a.status === 'DENIED'
              ? t('session.plan.denied')
              : t('session.plan.expired')}
          {item.decidedByName
            ? ` ${t('session.approval.decidedBy', { name: item.decidedByName })}`
            : null}
        </p>
      ) : null}
    </article>
  );
}
