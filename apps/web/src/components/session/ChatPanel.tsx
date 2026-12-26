import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_CHAT_MESSAGE_LENGTH,
  type ChatAttachment,
  type Mode,
  type QuickActionDto,
} from '@loose/shared';
import { LoaderCircle, ListChecks, Send, Square, TriangleAlert } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorBanner } from '@/components/errors/ErrorBanner';
import { MutationError } from '@/components/errors/MutationError';
import { useErrorHandler } from '@/components/errors/notify';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useSessionCommands, useUploadAttachment } from '@/hooks/api/sessions';
import { ApiError } from '@/lib/errors';
import { cn } from '@/lib/utils';
import {
  isAgentBusy,
  isPlanApproval,
  useSessionStore,
  type ConflictItem,
  type MessageItem,
} from '@/stores/sessionStore';
import { AttachButton, AttachmentChips, attachmentFilesFrom } from './Attachments';
import { ApprovalCard, ChangeSummaryCard } from './Cards';
import {
  CommandPalette,
  MENTION_LISTBOX_ID,
  MentionPalette,
  mentionOptionId,
  PALETTE_LISTBOX_ID,
  paletteOptionId,
} from './CommandPalette';
import {
  applyMention,
  filterCommands,
  filterMentions,
  mentionQuery,
  parseSlashCommand,
  slashQuery,
  type PaletteCommand,
} from './logic';
import { PlanCard } from './PlanCard';
import { VoiceButton } from './VoiceButton';

/** Value that updates at most once per `ms` (for the screen-reader live region). */
function useThrottled<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  const last = useRef(0);
  useEffect(() => {
    const now = Date.now();
    const wait = Math.max(0, ms - (now - last.current));
    const id = setTimeout(() => {
      last.current = Date.now();
      setV(value);
    }, wait);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Attachments a sent message carried (spec §8.12). */
function MessageAttachments({
  attachments,
  mode,
}: {
  attachments: readonly ChatAttachment[];
  mode: Mode;
}) {
  const { t } = useTranslation();
  return (
    <ul
      className="flex flex-wrap justify-end gap-1"
      aria-label={t('session.attachments.label')}
      data-testid="message-attachments"
    >
      {attachments.map((a, i) => (
        <li
          key={`${a.kind}:${a.id ?? a.artifactId ?? a.name}:${i}`}
          className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground"
          data-kind={a.kind}
        >
          {a.kind === 'element'
            ? mode === 'PRO' && a.selector
              ? a.selector
              : (a.label ?? a.name)
            : a.name}
        </li>
      ))}
    </ul>
  );
}

function MessageBubble({
  item,
  mode,
  onRetry,
}: {
  item: MessageItem;
  mode: Mode;
  onRetry: (clientMessageId: string, content: string) => void;
}) {
  const { t } = useTranslation();
  const m = item.message;
  const isUser = m.role === 'USER';
  const isError = m.metadata?.kind === 'error';
  const planMode = isUser ? m.metadata?.planMode : undefined;
  const attachments = m.metadata?.attachments ?? [];
  const subagents = m.metadata?.subagents ?? [];
  const who =
    m.role === 'USER'
      ? t('session.chat.you')
      : m.role === 'ASSISTANT'
        ? t('session.chat.assistant')
        : t('session.chat.system');
  return (
    <li
      className={cn('flex flex-col gap-1', isUser ? 'items-end' : 'items-start')}
      data-testid="chat-message"
      data-role={m.role}
      data-pending={item.pending ? 'true' : undefined}
    >
      <span className="text-xs text-muted-foreground">{who}</span>
      <div
        className={cn(
          'max-w-[90%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap break-words',
          isUser ? 'bg-primary text-primary-foreground' : 'bg-muted',
          isError && 'border border-destructive/40 bg-destructive/5 text-foreground',
          item.pending && 'opacity-70',
        )}
      >
        {m.content}
      </div>
      {attachments.length > 0 ? <MessageAttachments attachments={attachments} mode={mode} /> : null}
      {mode === 'PRO' && subagents.length > 0 ? (
        <div className="flex flex-wrap gap-1" data-testid="message-subagents">
          {subagents.map((s) => (
            <Badge key={s} variant="outline">
              @{s}
            </Badge>
          ))}
        </div>
      ) : null}
      {planMode ? (
        <Badge variant="outline" className="gap-1" data-testid="plan-mode-badge">
          <ListChecks className="size-3" aria-hidden="true" />
          {t(planMode === 'auto' ? 'session.chat.autoPlanBadge' : 'session.chat.planBadge')}
        </Badge>
      ) : null}
      {item.pending ? (
        <span className="text-xs text-muted-foreground">{t('session.chat.sending')}</span>
      ) : null}
      {item.queued ? (
        <span className="text-xs text-muted-foreground" data-testid="queued-indicator">
          {t('session.chat.queued')}
        </span>
      ) : null}
      {item.failed ? (
        <span className="flex items-center gap-2 text-xs text-destructive">
          <TriangleAlert className="size-3" aria-hidden="true" />
          {t('session.chat.failed')}
          {m.clientMessageId ? (
            <Button
              size="sm"
              variant="link"
              className="h-auto p-0 text-xs"
              onClick={() => onRetry(m.clientMessageId ?? '', m.content)}
            >
              {t('session.chat.retrySend')}
            </Button>
          ) : null}
        </span>
      ) : null}
    </li>
  );
}

function ConflictNotice({ item, mode }: { item: ConflictItem; mode: Mode }) {
  const { t } = useTranslation();
  const c = item.conflict;
  const name = c.otherUserName ?? t('session.conflict.someone');
  const text =
    mode === 'PRO' && c.files?.length
      ? t('session.conflict.pro', { name, files: c.files.join(', ') })
      : t('session.conflict.simple', { name, areas: (c.areas ?? []).join(', ') || '…' });
  return (
    <li className="rounded-md border border-warning/50 bg-warning/5 px-3 py-2 text-sm" role="note">
      {text}
    </li>
  );
}

export interface ChatPanelProps {
  sessionId: string;
  mode: Mode;
  canSend: boolean;
  sendBlockedReason: string | null;
  canDecideApprovals: boolean;
  isAdmin: boolean;
  onSend: (content: string, opts?: { plan?: boolean }) => void;
  onRetry: (clientMessageId: string, content: string) => void;
  onInterrupt: () => void;
  onDecide: (
    approvalId: string,
    decision: 'approve' | 'deny',
    opts?: { reason?: string; plan?: string },
  ) => void;
  /** Simple plan "Edit": cancel the plan and re-plan from the user's description. */
  onEditPlan: (approvalId: string, text: string) => void;
  onRunCommand: (command: string, args?: string) => void;
  onOpenBeforeAfter: () => void;
  /** Attachments staged for the next message (spec §8.12). */
  attachments: readonly ChatAttachment[];
  onAttach: (attachments: ChatAttachment[]) => void;
  onRemoveAttachment: (index: number) => void;
  /** Pro: subagent names offered for `@mention` completion (spec §8.8). */
  subagentNames: readonly string[];
}

export function ChatPanel(props: ChatPanelProps) {
  const { t } = useTranslation();
  const items = useSessionStore((s) => s.items);
  const streaming = useSessionStore((s) => s.streaming);
  const agent = useSessionStore((s) => s.agent);
  const error = useSessionStore((s) => s.error);
  const dismissError = useSessionStore((s) => s.dismissError);
  const busy = useSessionStore(isAgentBusy);
  const listRef = useRef<HTMLOListElement>(null);

  // Keep the newest content in view.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length, streaming?.text]);

  const liveText = useThrottled(streaming ? streaming.text.slice(-400) : '', 1500);
  const statusLabel =
    agent.label || t(`agent.${props.mode === 'PRO' ? 'pro' : 'simple'}.${agent.state}`);

  return (
    <section aria-label={t('session.chat.label')} className="flex min-h-0 flex-1 flex-col">
      {error ? (
        <div className="p-3 pb-0">
          <ErrorBanner error={new ApiError(error.error)} onDismiss={dismissError} />
        </div>
      ) : null}
      <ol
        ref={listRef}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3"
        aria-label={t('session.chat.label')}
      >
        {items.length === 0 && !streaming ? (
          <li className="m-auto max-w-sm text-center text-sm text-muted-foreground">
            {t('session.chat.empty')}
          </li>
        ) : null}
        {items.map((it) => {
          switch (it.kind) {
            case 'message':
              return (
                <MessageBubble key={it.key} item={it} mode={props.mode} onRetry={props.onRetry} />
              );
            case 'approval':
              return (
                <li key={it.key}>
                  {isPlanApproval(it) ? (
                    <PlanCard
                      item={it}
                      mode={props.mode}
                      canDecide={props.canDecideApprovals}
                      onApprove={(plan) =>
                        props.onDecide(it.approval.id, 'approve', plan ? { plan } : {})
                      }
                      onCancel={() => props.onDecide(it.approval.id, 'deny')}
                      onEdit={(text) => props.onEditPlan(it.approval.id, text)}
                    />
                  ) : (
                    <ApprovalCard
                      item={it}
                      mode={props.mode}
                      canDecide={props.canDecideApprovals}
                      isAdmin={props.isAdmin}
                      onDecide={(d) => props.onDecide(it.approval.id, d)}
                    />
                  )}
                </li>
              );
            case 'change_summary':
              return (
                <li key={it.key}>
                  <ChangeSummaryCard
                    item={it}
                    sessionId={props.sessionId}
                    mode={props.mode}
                    onOpenBeforeAfter={props.onOpenBeforeAfter}
                  />
                </li>
              );
            case 'conflict':
              return <ConflictNotice key={it.key} item={it} mode={props.mode} />;
          }
        })}
        {streaming ? (
          <li className="flex flex-col items-start gap-1" data-testid="streaming-message">
            <span className="text-xs text-muted-foreground">{t('session.chat.assistant')}</span>
            <div className="max-w-[90%] rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap break-words">
              {streaming.text}
              <span
                className="ml-0.5 inline-block w-1.5 motion-safe:animate-pulse"
                aria-hidden="true"
              >
                ▍
              </span>
            </div>
          </li>
        ) : null}
      </ol>
      <div className="sr-only" aria-live="polite" aria-atomic="false">
        {liveText}
      </div>
      <div
        className="flex items-center gap-2 border-t px-3 py-1.5 text-xs text-muted-foreground"
        role="status"
        data-testid="agent-status"
        data-state={agent.state}
      >
        {busy ? (
          <LoaderCircle className="size-3 motion-safe:animate-spin" aria-hidden="true" />
        ) : null}
        {statusLabel}
      </div>
      <Composer {...props} busy={busy} />
    </section>
  );
}

function QuickActions({
  actions,
  disabled,
  onPick,
}: {
  actions: readonly QuickActionDto[];
  disabled: boolean;
  onPick: (a: QuickActionDto) => void;
}) {
  const { t } = useTranslation();
  if (actions.length === 0) return null;
  return (
    <ul
      className="flex flex-wrap gap-1.5 border-t px-3 pt-2"
      aria-label={t('session.quickActions.label')}
      data-testid="quick-actions"
    >
      {actions.map((a) => (
        <li key={a.skill}>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-full"
            disabled={disabled}
            title={a.description}
            onClick={() => onPick(a)}
          >
            {a.label}
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Composer({
  sessionId,
  mode,
  canSend,
  sendBlockedReason,
  onSend,
  onInterrupt,
  onRunCommand,
  attachments,
  onAttach,
  onRemoveAttachment,
  subagentNames,
  busy,
}: ChatPanelProps & { busy: boolean }) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [planFirst, setPlanFirst] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [active, setActive] = useState(0);
  const extensions = useSessionCommands(sessionId, mode, { enabled: canSend });
  const upload = useUploadAttachment(sessionId);
  const handleError = useErrorHandler();
  const tooLong = value.length > MAX_CHAT_MESSAGE_LENGTH;
  const inputId = 'session-composer';
  const hintId = 'session-composer-hint';
  const attachmentsFull = attachments.length >= MAX_ATTACHMENTS_PER_MESSAGE;

  const query = slashQuery(value);
  const mention = mode === 'PRO' && subagentNames.length > 0 ? mentionQuery(value) : null;
  const commands: PaletteCommand[] = useMemo(
    () => (query === null ? [] : filterCommands(extensions.data?.commands ?? [], query)),
    [query, extensions.data],
  );
  const mentions = useMemo(
    () => (mention === null ? [] : filterMentions(subagentNames, mention)),
    [mention, subagentNames],
  );
  const open = paletteOpen && query !== null;
  const mentionOpen = paletteOpen && query === null && mention !== null;
  const activeCommand = open ? commands[Math.min(active, commands.length - 1)] : undefined;
  const activeMention = mentionOpen ? mentions[Math.min(active, mentions.length - 1)] : undefined;

  const change = (next: string) => {
    setValue(next);
    setActive(0);
    setPaletteOpen(
      slashQuery(next) !== null ||
        (mode === 'PRO' && subagentNames.length > 0 && mentionQuery(next) !== null),
    );
  };

  const addFiles = (files: File[]) => {
    const room = MAX_ATTACHMENTS_PER_MESSAGE - attachments.length;
    for (const file of files.slice(0, Math.max(0, room))) {
      upload.mutate(file, {
        onSuccess: (dto) =>
          onAttach([
            {
              kind: dto.mimeType === 'application/pdf' ? 'file' : 'image',
              name: dto.name,
              id: dto.id,
              url: dto.url,
              mimeType: dto.mimeType,
              size: dto.size,
            },
          ]),
        onError: (err) => handleError(err, { forceToast: true }),
      });
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = attachmentFilesFrom(e.clipboardData?.files);
    if (files.length === 0) return;
    e.preventDefault();
    addFiles(files);
  };

  const onDrop = (e: DragEvent<HTMLFormElement>) => {
    const files = attachmentFilesFrom(e.dataTransfer?.files);
    if (files.length === 0) return;
    e.preventDefault();
    addFiles(files);
  };

  const submit = () => {
    const content = value.trim();
    if (!content || tooLong || !canSend) return;
    setPaletteOpen(false);
    const slash = parseSlashCommand(content);
    if (slash) {
      onRunCommand(slash.name, slash.args || undefined);
      setValue('');
      return;
    }
    onSend(content, planFirst ? { plan: true } : {});
    setValue('');
  };

  /** Complete the name, or run it straight away when it takes no arguments. */
  const pick = (c: PaletteCommand) => {
    setPaletteOpen(false);
    if (c.argumentHint) {
      setValue(`/${c.name} `);
      return;
    }
    setValue('');
    onRunCommand(c.name);
  };

  const pickMention = (name: string) => {
    setPaletteOpen(false);
    setValue((v) => applyMention(v, name));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const listLength = open ? commands.length : mentionOpen ? mentions.length : 0;
    if (listLength > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setActive((i) => {
        const next = e.key === 'ArrowDown' ? i + 1 : i - 1;
        return (next + listLength) % listLength;
      });
      return;
    }
    if (open && (e.key === 'Enter' || e.key === 'Tab') && activeCommand && !e.shiftKey) {
      e.preventDefault();
      pick(activeCommand);
      return;
    }
    if (mentionOpen && (e.key === 'Enter' || e.key === 'Tab') && activeMention && !e.shiftKey) {
      e.preventDefault();
      pickMention(activeMention);
      return;
    }
    if ((open || mentionOpen) && e.key === 'Escape') {
      e.preventDefault();
      setPaletteOpen(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape' && busy) {
      e.preventDefault();
      onInterrupt();
    }
  };

  return (
    <>
      <QuickActions
        actions={mode === 'SIMPLE' ? (extensions.data?.quickActions ?? []) : []}
        disabled={!canSend}
        onPick={(a) => onSend(t('session.quickActions.prompt', { skill: a.skill, label: a.label }))}
      />
      <AttachmentChips
        attachments={attachments}
        mode={mode}
        onRemove={onRemoveAttachment}
        disabled={!canSend}
      />
      <form
        className="grid gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onDrop={onDrop}
        onDragOver={(e) => {
          if (attachmentFilesFrom(e.dataTransfer?.files).length > 0) e.preventDefault();
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          {t('session.chat.inputLabel')}
        </label>
        {open ? (
          <CommandPalette
            commands={commands}
            activeIndex={Math.min(active, Math.max(0, commands.length - 1))}
            onPick={pick}
            onHover={setActive}
          />
        ) : null}
        {mentionOpen ? (
          <MentionPalette
            names={mentions}
            activeIndex={Math.min(active, Math.max(0, mentions.length - 1))}
            onPick={pickMention}
            onHover={setActive}
          />
        ) : null}
        <Textarea
          id={inputId}
          rows={3}
          value={value}
          onChange={(e) => change(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => setPaletteOpen(false)}
          disabled={!canSend}
          role="combobox"
          aria-expanded={open || mentionOpen}
          aria-controls={mentionOpen ? MENTION_LISTBOX_ID : PALETTE_LISTBOX_ID}
          aria-autocomplete="list"
          aria-activedescendant={
            activeCommand
              ? paletteOptionId(activeCommand.name)
              : activeMention
                ? mentionOptionId(activeMention)
                : undefined
          }
          aria-describedby={hintId}
          aria-invalid={tooLong || undefined}
          placeholder={busy ? t('session.chat.placeholderBusy') : t('session.chat.placeholder')}
          className="resize-none"
        />
        <MutationError error={upload.error} />
        <div className="flex items-center justify-between gap-2">
          <p
            id={hintId}
            className={cn('text-xs text-muted-foreground', tooLong && 'text-destructive')}
          >
            {!canSend && sendBlockedReason
              ? sendBlockedReason
              : tooLong
                ? t('session.chat.tooLong', { max: MAX_CHAT_MESSAGE_LENGTH.toLocaleString() })
                : mode === 'PRO'
                  ? t('session.chat.hintPro')
                  : t('session.chat.hint')}
          </p>
          <div className="flex flex-wrap gap-2">
            <AttachButton disabled={!canSend || attachmentsFull} onFiles={addFiles} />
            <VoiceButton
              disabled={!canSend}
              onTranscript={(text) =>
                setValue((v) => (v.trim() ? `${v.replace(/\s+$/, '')} ${text}` : text))
              }
            />
            <Button
              type="button"
              size="sm"
              variant={planFirst ? 'secondary' : 'outline'}
              aria-pressed={planFirst}
              disabled={!canSend}
              title={t('session.chat.planToggleHint')}
              onClick={() => setPlanFirst((v) => !v)}
            >
              <ListChecks aria-hidden="true" />
              {t('session.chat.planToggle')}
            </Button>
            {busy ? (
              <Button type="button" variant="outline" size="sm" onClick={onInterrupt}>
                <Square aria-hidden="true" />
                {t('session.chat.stop')}
              </Button>
            ) : null}
            <Button type="submit" size="sm" disabled={!canSend || !value.trim() || tooLong}>
              <Send aria-hidden="true" />
              {t('session.chat.send')}
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}
