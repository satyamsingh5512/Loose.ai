import {
  VIEWPORT_SIZES,
  VIEWPORTS,
  type ChatAttachment,
  type Mode,
  type Viewport,
} from '@loose/shared';
import {
  ExternalLink,
  Monitor,
  MousePointerSquareDashed,
  RotateCw,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorBoundary } from '@/components/errors/ErrorBoundary';
import { LoadingBlock } from '@/components/errors/QueryError';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { artifactContentUrl } from '@/hooks/api/sessions';
import { cn } from '@/lib/utils';
import { useSessionStore, isAgentBusy, type ChangeSummaryItem } from '@/stores/sessionStore';
import { CheckpointsPanel } from './Checkpoints';
import { ElementPickerDialog } from './ElementPicker';
import { DebugView, DiffView, FileTree, TimelineView } from './ProPanels';

const TerminalView = lazy(() => import('./TerminalView'));

/** If the iframe hasn't loaded after this long, show "Preview is restarting…" (LSE-SBX-006 UX). */
export const PREVIEW_LOAD_TIMEOUT_MS = 20_000;

const DEVICE_ICON = { desktop: Monitor, tablet: Tablet, mobile: Smartphone } as const;

/** Exact sandbox attribute required by spec/plan for the preview iframe. */
export const PREVIEW_SANDBOX = 'allow-scripts allow-forms allow-same-origin allow-popups';

function withNonce(url: string, nonce: number): string {
  if (nonce === 0) return url;
  try {
    const u = new URL(url);
    u.searchParams.set('_loose_reload', String(nonce));
    return u.toString();
  } catch {
    return url;
  }
}

function PreviewFrame({
  url,
  nonce,
  sessionId,
  canSelectElement,
  onElementPicked,
}: {
  url: string | null;
  nonce: number;
  sessionId: string;
  canSelectElement: boolean;
  onElementPicked: (attachment: ChatAttachment) => void;
}) {
  const { t } = useTranslation();
  const [device, setDevice] = useState<Viewport>('desktop');
  const [picking, setPicking] = useState(false);
  const [manualNonce, setManualNonce] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const src = url ? withNonce(url, nonce + manualNonce) : null;

  useEffect(() => {
    if (!src) return;
    setLoaded(false);
    setTimedOut(false);
    const id = setTimeout(() => setTimedOut(true), PREVIEW_LOAD_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [src]);

  const size = VIEWPORT_SIZES[device];
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="radiogroup"
          aria-label={t('session.preview.deviceLabel')}
          className="inline-flex rounded-md border p-0.5"
        >
          {VIEWPORTS.map((v) => {
            const Icon = DEVICE_ICON[v];
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={device === v}
                aria-label={t(`session.preview.device.${v}`)}
                title={t(`session.preview.device.${v}`)}
                onClick={() => setDevice(v)}
                className={cn(
                  'rounded px-2 py-1 focus-visible:outline-2 focus-visible:outline-ring',
                  device === v ? 'bg-accent text-accent-foreground' : 'text-muted-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </button>
            );
          })}
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={!url}
          onClick={() => setManualNonce((n) => n + 1)}
        >
          <RotateCw aria-hidden="true" />
          {t('session.preview.reload')}
        </Button>
        {url ? (
          <Button size="sm" variant="outline" asChild>
            <a href={url} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              {t('session.preview.openNewTab')}
            </a>
          </Button>
        ) : null}
        {canSelectElement ? (
          <Button
            size="sm"
            variant="outline"
            data-testid="select-element"
            onClick={() => setPicking(true)}
          >
            <MousePointerSquareDashed aria-hidden="true" />
            {t('session.inspect.open')}
          </Button>
        ) : null}
      </div>
      <div className="relative flex min-h-0 flex-1 justify-center overflow-auto rounded-md border bg-muted/40 p-2">
        {src ? (
          <div
            className={cn(
              'relative h-full bg-background shadow-sm',
              device !== 'desktop' && 'rounded-xl border-8 border-foreground/80',
            )}
            style={{
              width: device === 'desktop' ? '100%' : `min(100%, ${size.width}px)`,
              ...(device === 'desktop'
                ? {}
                : {
                    aspectRatio: `${size.width} / ${size.height}`,
                    height: 'auto',
                    maxHeight: '100%',
                  }),
            }}
            data-device={device}
          >
            <iframe
              key={src}
              src={src}
              title={t('session.preview.frameTitle')}
              sandbox={PREVIEW_SANDBOX}
              className="size-full min-h-80 bg-white"
              onLoad={() => {
                setLoaded(true);
                setTimedOut(false);
              }}
            />
            {timedOut && !loaded ? (
              <div
                role="status"
                className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/90 text-sm"
                data-testid="preview-restarting"
              >
                <p>{t('session.preview.restarting')}</p>
                <Button size="sm" onClick={() => setManualNonce((n) => n + 1)}>
                  <RotateCw aria-hidden="true" />
                  {t('session.preview.reload')}
                </Button>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="m-auto max-w-xs text-center text-sm text-muted-foreground">
            {t('session.preview.notReady')}
          </p>
        )}
      </div>
      {picking ? (
        <ElementPickerDialog
          sessionId={sessionId}
          onClose={() => setPicking(false)}
          onPicked={onElementPicked}
        />
      ) : null}
    </div>
  );
}

function BeforeAfter({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const items = useSessionStore((s) => s.items);
  const latest = useMemo(
    () =>
      [...items]
        .reverse()
        .find(
          (it): it is ChangeSummaryItem =>
            it.kind === 'change_summary' && it.summary.screenshots.length > 0,
        ),
    [items],
  );
  if (!latest) {
    return (
      <p className="p-6 text-center text-sm text-muted-foreground">
        {t('session.preview.noScreenshots')}
      </p>
    );
  }
  return (
    <div className="grid gap-4" data-testid="before-after">
      {latest.summary.screenshots.map((shot) => (
        <div key={shot.viewport} className="grid gap-2">
          <h3 className="text-sm font-medium">{t(`session.preview.device.${shot.viewport}`)}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {(['before', 'after'] as const).map((phase) => (
              <figure key={phase} className="grid gap-1">
                {shot[phase] ? (
                  <img
                    src={artifactContentUrl(sessionId, shot[phase] ?? '')}
                    alt={`${t(`session.summary.${phase}`)} (${t(`session.preview.device.${shot.viewport}`)})`}
                    className="w-full rounded border"
                  />
                ) : (
                  <div className="aspect-video rounded border bg-muted" aria-hidden="true" />
                )}
                <figcaption className="text-xs text-muted-foreground">
                  {t(`session.summary.${phase}`)}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export type PreviewTab =
  'preview' | 'before-after' | 'diff' | 'files' | 'terminal' | 'timeline' | 'checkpoints' | 'debug';

export function PreviewPanel({
  sessionId,
  mode,
  tab,
  onTabChange,
  canRewind = false,
  canFork = false,
  canSelectElement = false,
  onElementPicked,
}: {
  sessionId: string;
  mode: Mode;
  tab: PreviewTab;
  onTabChange: (t: PreviewTab) => void;
  /** Caller may rewind checkpoints (owner or admin, session running). */
  canRewind?: boolean;
  /** Caller may fork a checkpoint into a new session (anyone who isn't a viewer, spec §8.14). */
  canFork?: boolean;
  /** Caller may pick an element from the preview (spec §8.12). */
  canSelectElement?: boolean;
  onElementPicked?: ((attachment: ChatAttachment) => void) | undefined;
}) {
  const { t } = useTranslation();
  const previewUrl = useSessionStore((s) => s.previewUrl);
  const nonce = useSessionStore((s) => s.previewNonce);
  const busy = useSessionStore(isAgentBusy);
  const isPro = mode === 'PRO';
  const proTabs: PreviewTab[] = ['diff', 'files', 'terminal', 'timeline', 'checkpoints', 'debug'];
  // Simple mode never shows the Pro tabs, even if one was selected before switching.
  const active = !isPro && proTabs.includes(tab) ? 'preview' : tab;

  return (
    <section aria-label={t('session.preview.label')} className="flex min-h-0 flex-1 flex-col p-3">
      <Tabs
        value={active}
        onValueChange={(v) => onTabChange(v as PreviewTab)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <TabsList>
          <TabsTrigger value="preview">{t('session.preview.tab')}</TabsTrigger>
          <TabsTrigger value="before-after">{t('session.preview.beforeAfter')}</TabsTrigger>
          {isPro ? (
            <>
              <TabsTrigger value="diff">{t('session.pro.diff')}</TabsTrigger>
              <TabsTrigger value="files">{t('session.pro.files')}</TabsTrigger>
              <TabsTrigger value="terminal">{t('session.pro.terminal')}</TabsTrigger>
              <TabsTrigger value="timeline">{t('session.pro.timeline')}</TabsTrigger>
              <TabsTrigger value="checkpoints">{t('session.checkpoints.tab')}</TabsTrigger>
              <TabsTrigger value="debug">{t('session.pro.debug')}</TabsTrigger>
            </>
          ) : null}
        </TabsList>
        <TabsContent value="preview" className="mt-2 flex min-h-0 flex-1 flex-col">
          <ErrorBoundary section="Preview">
            <PreviewFrame
              url={previewUrl}
              nonce={nonce}
              sessionId={sessionId}
              canSelectElement={canSelectElement && Boolean(onElementPicked)}
              onElementPicked={(a) => onElementPicked?.(a)}
            />
          </ErrorBoundary>
        </TabsContent>
        <TabsContent value="before-after" className="mt-2 min-h-0 flex-1 overflow-auto">
          <BeforeAfter sessionId={sessionId} />
        </TabsContent>
        {isPro ? (
          <>
            <TabsContent value="diff" className="mt-2 min-h-0 flex-1 overflow-auto">
              <ErrorBoundary section="Diff">
                <DiffView sessionId={sessionId} />
              </ErrorBoundary>
            </TabsContent>
            <TabsContent value="files" className="mt-2 min-h-0 flex-1 overflow-auto">
              <ErrorBoundary section="Files">
                <FileTree sessionId={sessionId} />
              </ErrorBoundary>
            </TabsContent>
            <TabsContent value="terminal" className="mt-2 min-h-0 flex-1">
              <ErrorBoundary section="Terminal">
                <Suspense fallback={<LoadingBlock rows={2} />}>
                  <TerminalView />
                </Suspense>
              </ErrorBoundary>
            </TabsContent>
            <TabsContent value="timeline" className="mt-2 min-h-0 flex-1 overflow-auto">
              <TimelineView />
            </TabsContent>
            <TabsContent value="checkpoints" className="mt-2 min-h-0 flex-1 overflow-auto">
              <ErrorBoundary section="Checkpoints">
                <CheckpointsPanel
                  sessionId={sessionId}
                  canRewind={canRewind}
                  canFork={canFork}
                  busy={busy}
                />
              </ErrorBoundary>
            </TabsContent>
            <TabsContent value="debug" className="mt-2 min-h-0 flex-1 overflow-auto">
              <DebugView />
            </TabsContent>
          </>
        ) : null}
      </Tabs>
    </section>
  );
}
