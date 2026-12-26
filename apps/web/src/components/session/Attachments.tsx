/**
 * Message attachments (spec §8.12): images and PDFs the user uploads, plus elements they
 * picked from the preview. Files go to `POST /sessions/:id/attachments` straight away and
 * the returned artifact id travels with the next `chat_message`.
 *
 * Added by the "Attach" button, by pasting into the composer or by dropping onto it;
 * every chip can be removed again. Oversized or unsupported files fail with LSE-AGT-009.
 */
import {
  ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_ATTACHMENT_BYTES,
  type ChatAttachment,
  type Mode,
} from '@loose/shared';
import { FileText, ImageIcon, MousePointerSquareDashed, Paperclip, X } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

export const ATTACHMENT_ACCEPT = ATTACHMENT_MIME_TYPES.join(',');

/** Files from a paste / drop event that could be attachments. */
export function attachmentFilesFrom(list: FileList | null | undefined): File[] {
  if (!list) return [];
  return Array.from(list).filter((f) =>
    (ATTACHMENT_MIME_TYPES as readonly string[]).includes(f.type),
  );
}

export function AttachButton({
  disabled,
  onFiles,
}: {
  disabled: boolean;
  onFiles: (files: File[]) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT}
        data-testid="attachment-input"
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          onFiles(attachmentFilesFrom(e.target.files));
          e.target.value = '';
        }}
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled}
        title={t('session.attachments.hint', {
          max: Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024)),
        })}
        onClick={() => ref.current?.click()}
      >
        <Paperclip aria-hidden="true" />
        {t('session.attachments.add')}
      </Button>
    </>
  );
}

function chipLabel(a: ChatAttachment, mode: Mode): string {
  if (a.kind !== 'element') return a.name;
  return mode === 'PRO' && a.selector ? a.selector : (a.label ?? a.name);
}

/** The chips above the composer: thumbnails for images, labels for files and elements. */
export function AttachmentChips({
  attachments,
  mode,
  onRemove,
  disabled = false,
}: {
  attachments: readonly ChatAttachment[];
  mode: Mode;
  onRemove: (index: number) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  if (attachments.length === 0) return null;
  return (
    <ul
      className="flex flex-wrap gap-1.5 border-t px-3 pt-2"
      aria-label={t('session.attachments.label')}
      data-testid="attachment-chips"
    >
      {attachments.map((a, i) => {
        const label = chipLabel(a, mode);
        const thumb = a.kind === 'image' && a.url ? a.url : null;
        const Icon =
          a.kind === 'element'
            ? MousePointerSquareDashed
            : a.kind === 'image'
              ? ImageIcon
              : FileText;
        return (
          <li
            key={`${a.kind}:${a.id ?? a.artifactId ?? label}:${i}`}
            className="flex max-w-full items-center gap-1.5 rounded-full border bg-muted/40 py-0.5 pr-0.5 pl-2 text-xs"
            data-testid="attachment-chip"
            data-kind={a.kind}
          >
            {thumb ? (
              <img
                src={thumb}
                alt=""
                aria-hidden="true"
                className="size-5 rounded-sm object-cover"
              />
            ) : (
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate" title={label}>
              {label}
            </span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-5 rounded-full"
              disabled={disabled}
              onClick={() => onRemove(i)}
            >
              <X className="size-3" aria-hidden="true" />
              <span className="sr-only">{t('session.attachments.remove', { name: label })}</span>
            </Button>
          </li>
        );
      })}
      {attachments.length >= MAX_ATTACHMENTS_PER_MESSAGE ? (
        <li className="self-center text-xs text-muted-foreground">
          {t('session.attachments.max', { max: MAX_ATTACHMENTS_PER_MESSAGE })}
        </li>
      ) : null}
    </ul>
  );
}
