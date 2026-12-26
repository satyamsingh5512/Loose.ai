/**
 * Click-to-select an element in the preview (spec §8.12). The preview iframe is
 * cross-origin, so the user picks a point on the most recent preview screenshot instead:
 * the click is translated back to viewport CSS pixels and sent to
 * `POST /sessions/:id/inspect`, which asks the sandbox what is at that point.
 *
 * Mouse and keyboard both work: arrow keys move a crosshair (Shift = bigger steps) and
 * Enter / Space picks the spot under it.
 */
import { VIEWPORT_SIZES, VIEWPORTS, type ChatAttachment, type Viewport } from '@loose/shared';
import { useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MutationError } from '@/components/errors/MutationError';
import { useErrorHandler } from '@/components/errors/notify';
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
import { NativeSelect } from '@/components/ui/input';
import { artifactContentUrl, useInspectElement, useSessionArtifacts } from '@/hooks/api/sessions';

/** Newest screenshot artifact for a viewport (an "after" shot wins over a "before"). */
export function latestScreenshot(
  artifacts: readonly {
    id: string;
    kind: string;
    createdAt: string;
    meta: Record<string, unknown> | null;
  }[],
  viewport: Viewport,
): string | null {
  const shots = artifacts
    .filter((a) => a.kind === 'screenshot' && (a.meta?.viewport ?? 'desktop') === viewport)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (shots.find((a) => a.meta?.phase === 'after') ?? shots[0])?.id ?? null;
}

/** Crosshair position in percent of the image box. */
interface Point {
  x: number;
  y: number;
}

export function ElementPickerDialog({
  sessionId,
  onClose,
  onPicked,
}: {
  sessionId: string;
  onClose: () => void;
  onPicked: (attachment: ChatAttachment) => void;
}) {
  const { t } = useTranslation();
  const artifacts = useSessionArtifacts(sessionId);
  const inspect = useInspectElement(sessionId);
  const handleError = useErrorHandler();
  const imageRef = useRef<HTMLImageElement>(null);
  const [viewport, setViewport] = useState<Viewport>('desktop');
  const [point, setPoint] = useState<Point>({ x: 50, y: 25 });
  const [failed, setFailed] = useState<string | null>(null);

  const artifactId = latestScreenshot(artifacts.data ?? [], viewport);

  /** Percent of the image box → CSS pixels of the previewed viewport. */
  const toViewportPixels = (p: Point) => {
    const width = VIEWPORT_SIZES[viewport].width;
    const img = imageRef.current;
    const ratio = img && img.clientWidth > 0 ? img.clientHeight / img.clientWidth : 0.75;
    return {
      x: Math.round(Math.max(0, Math.min(1, p.x / 100)) * width),
      y: Math.round(Math.max(0, Math.min(1, p.y / 100)) * width * ratio),
    };
  };

  const pick = (p: Point) => {
    setPoint(p);
    setFailed(null);
    const { x, y } = toViewportPixels(p);
    inspect.mutate(
      { x, y, viewport },
      {
        onSuccess: (result) => {
          if (!result.ok) {
            setFailed(result.error?.message ?? t('session.inspect.notFound'));
            return;
          }
          onPicked({
            kind: 'element',
            name: result.label.slice(0, 255),
            label: result.label,
            ...(result.selector ? { selector: result.selector } : {}),
            ...(result.artifactId ? { artifactId: result.artifactId } : {}),
            ...(result.rect ? { rect: result.rect } : {}),
          });
          onClose();
        },
        onError: (err) => handleError(err),
      },
    );
  };

  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    // Keyboard activation reports no coordinates: use the crosshair instead.
    if (e.detail === 0) {
      pick(point);
      return;
    }
    const box = e.currentTarget.getBoundingClientRect();
    // Without a laid-out box (jsdom, zero-size image) keep the crosshair position.
    if (box.width === 0 || box.height === 0) {
      pick(point);
      return;
    }
    pick({
      x: ((e.clientX - box.left) / box.width) * 100,
      y: ((e.clientY - box.top) / box.height) * 100,
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 10 : 2;
    const moves: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    setPoint((p) => ({
      x: Math.max(0, Math.min(100, p.x + move.x)),
      y: Math.max(0, Math.min(100, p.y + move.y)),
    }));
  };

  return (
    <Dialog open onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('session.inspect.title')}</DialogTitle>
          <DialogDescription>{t('session.inspect.description')}</DialogDescription>
        </DialogHeader>

        <Field id="inspect-viewport" label={t('session.preview.deviceLabel')} className="max-w-xs">
          {(aria) => (
            <NativeSelect
              {...aria}
              value={viewport}
              onChange={(e) => setViewport(e.target.value as Viewport)}
            >
              {VIEWPORTS.map((v) => (
                <option key={v} value={v}>
                  {t(`session.preview.device.${v}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>

        {artifacts.isPending ? (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : null}
        {!artifacts.isPending && !artifactId ? (
          <p className="text-sm text-muted-foreground" data-testid="inspect-no-screenshot">
            {t('session.inspect.noScreenshot')}
          </p>
        ) : null}

        {artifactId ? (
          <button
            type="button"
            onClick={onClick}
            onKeyDown={onKeyDown}
            disabled={inspect.isPending}
            aria-label={t('session.inspect.canvasLabel')}
            aria-describedby="inspect-help"
            className="relative block w-full cursor-crosshair overflow-hidden rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            data-testid="inspect-canvas"
          >
            <img
              ref={imageRef}
              src={artifactContentUrl(sessionId, artifactId)}
              alt={t('session.inspect.imageAlt')}
              className="block w-full"
            />
            <span
              aria-hidden="true"
              data-testid="inspect-crosshair"
              className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-primary/20"
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
            />
          </button>
        ) : null}
        <p id="inspect-help" className="text-xs text-muted-foreground">
          {t('session.inspect.help')}
        </p>
        {failed ? (
          <p className="text-sm text-destructive" role="alert" data-testid="inspect-failed">
            {failed}
          </p>
        ) : null}
        {inspect.isPending ? (
          <p className="text-sm text-muted-foreground" role="status">
            {t('session.inspect.looking')}
          </p>
        ) : null}
        <MutationError error={inspect.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => pick(point)} loading={inspect.isPending} disabled={!artifactId}>
            {t('session.inspect.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
