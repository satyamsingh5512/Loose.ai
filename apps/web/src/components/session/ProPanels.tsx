/** Pro-mode panels: Diff, Files, Timeline, Debug (spec §2.2, §12). */
import type { DiffFile, HookDecisionKind } from '@loose/shared';
import { parsePatch } from 'diff';
import { ChevronRight, File, Folder } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Badge } from '@/components/ui/badge';
import { useSessionDiff } from '@/hooks/api/sessions';
import { cn } from '@/lib/utils';
import { useSessionStore } from '@/stores/sessionStore';

// ---- diff ------------------------------------------------------------------------------

type Row =
  | { kind: 'hunk'; text: string }
  | {
      kind: 'line';
      left: { no: number; text: string; type: 'del' | 'ctx' } | null;
      right: { no: number; text: string; type: 'add' | 'ctx' } | null;
    };

/** Side-by-side rows from a unified patch (deletions paired with following additions). */
export function splitRows(patch: string): Row[] {
  let parsed;
  try {
    parsed = parsePatch(patch);
  } catch {
    return [];
  }
  const rows: Row[] = [];
  for (const file of parsed) {
    for (const h of file.hunks) {
      rows.push({
        kind: 'hunk',
        text: `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@`,
      });
      let o = h.oldStart;
      let n = h.newStart;
      let dels: { no: number; text: string }[] = [];
      let adds: { no: number; text: string }[] = [];
      const flush = () => {
        const len = Math.max(dels.length, adds.length);
        for (let i = 0; i < len; i++) {
          const d = dels[i];
          const a = adds[i];
          rows.push({
            kind: 'line',
            left: d ? { ...d, type: 'del' } : null,
            right: a ? { ...a, type: 'add' } : null,
          });
        }
        dels = [];
        adds = [];
      };
      for (const line of h.lines) {
        const tag = line[0];
        const text = line.slice(1);
        if (tag === '-') dels.push({ no: o++, text });
        else if (tag === '+') adds.push({ no: n++, text });
        else if (tag === '\\') continue;
        else {
          flush();
          rows.push({
            kind: 'line',
            left: { no: o++, text, type: 'ctx' },
            right: { no: n++, text, type: 'ctx' },
          });
        }
      }
      flush();
    }
  }
  return rows;
}

function UnifiedPatch({ patch }: { patch: string }) {
  const lines = patch.split('\n');
  return (
    <pre className="overflow-x-auto text-xs leading-5">
      {lines.map((l, i) => (
        <div
          key={i}
          className={cn(
            'px-2 whitespace-pre',
            l.startsWith('+') && !l.startsWith('+++') && 'bg-success/15',
            l.startsWith('-') && !l.startsWith('---') && 'bg-destructive/15',
            l.startsWith('@@') && 'bg-muted text-muted-foreground',
          )}
        >
          {l || ' '}
        </div>
      ))}
    </pre>
  );
}

function SplitPatch({ patch }: { patch: string }) {
  const rows = useMemo(() => splitRows(patch), [patch]);
  return (
    <table className="w-full table-fixed border-collapse font-mono text-xs leading-5">
      <tbody>
        {rows.map((r, i) =>
          r.kind === 'hunk' ? (
            <tr key={i} className="bg-muted text-muted-foreground">
              <td colSpan={4} className="px-2">
                {r.text}
              </td>
            </tr>
          ) : (
            <tr key={i}>
              <td className="w-10 pr-1 text-right text-muted-foreground select-none">
                {r.left?.no ?? ''}
              </td>
              <td
                className={cn(
                  'overflow-hidden px-2 whitespace-pre',
                  r.left?.type === 'del' && 'bg-destructive/15',
                )}
              >
                {r.left?.text ?? ''}
              </td>
              <td className="w-10 pr-1 text-right text-muted-foreground select-none">
                {r.right?.no ?? ''}
              </td>
              <td
                className={cn(
                  'overflow-hidden px-2 whitespace-pre',
                  r.right?.type === 'add' && 'bg-success/15',
                )}
              >
                {r.right?.text ?? ''}
              </td>
            </tr>
          ),
        )}
      </tbody>
    </table>
  );
}

function DiffFileBlock({ file, layout }: { file: DiffFile; layout: 'unified' | 'split' }) {
  const { t } = useTranslation();
  return (
    <details open className="rounded-md border" data-testid="diff-file">
      <summary className="flex cursor-pointer items-center gap-2 bg-muted/60 px-3 py-1.5 font-mono text-xs">
        <Badge variant="outline">{file.status}</Badge>
        <span className="truncate">
          {file.oldPath && file.oldPath !== file.path ? `${file.oldPath} → ` : ''}
          {file.path}
        </span>
        <span className="ml-auto text-success">+{file.additions}</span>
        <span className="text-destructive">−{file.deletions}</span>
      </summary>
      {file.binary || !file.patch ? (
        <p className="px-3 py-2 text-xs text-muted-foreground">{t('session.pro.binary')}</p>
      ) : layout === 'split' ? (
        <SplitPatch patch={file.patch} />
      ) : (
        <UnifiedPatch patch={file.patch} />
      )}
    </details>
  );
}

export function DiffView({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const diff = useSessionDiff(sessionId);
  const [layout, setLayout] = useState<'unified' | 'split'>('unified');
  if (diff.isPending) return <LoadingBlock rows={4} />;
  if (diff.isError) return <QueryError error={diff.error} onRetry={() => void diff.refetch()} />;
  const files = diff.data.files;
  return (
    <div className="grid gap-3" data-testid="diff-view">
      <div className="flex items-center gap-2">
        <div
          role="radiogroup"
          aria-label="Diff layout"
          className="inline-flex rounded-md border p-0.5"
        >
          {(['unified', 'split'] as const).map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={layout === l}
              onClick={() => setLayout(l)}
              className={cn(
                'rounded px-2.5 py-1 text-xs',
                layout === l ? 'bg-accent text-accent-foreground' : 'text-muted-foreground',
              )}
            >
              {l === 'unified' ? t('session.pro.unified') : t('session.pro.split')}
            </button>
          ))}
        </div>
      </div>
      {diff.data.truncated ? (
        <p className="text-xs text-muted-foreground">{t('session.pro.truncated')}</p>
      ) : null}
      {files.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('session.pro.noChanges')}</p>
      ) : (
        files.map((f) => <DiffFileBlock key={f.path} file={f} layout={layout} />)
      )}
    </div>
  );
}

// ---- files -----------------------------------------------------------------------------

interface TreeNode {
  name: string;
  path: string;
  status?: string;
  children: Map<string, TreeNode>;
}

export function buildTree(files: readonly { path: string; status: string }[]): TreeNode {
  const root: TreeNode = { name: '', path: '', children: new Map() };
  for (const f of files) {
    const parts = f.path.split('/').filter(Boolean);
    let node = root;
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join('/');
      let child = node.children.get(part);
      if (!child) {
        child = { name: part, path, children: new Map() };
        node.children.set(part, child);
      }
      if (i === parts.length - 1) child.status = f.status;
      node = child;
    });
  }
  return root;
}

function TreeItems({ node, depth }: { node: TreeNode; depth: number }) {
  const children = [...node.children.values()].sort((a, b) => {
    const ad = a.children.size > 0 ? 0 : 1;
    const bd = b.children.size > 0 ? 0 : 1;
    return ad - bd || a.name.localeCompare(b.name);
  });
  return (
    <ul
      role={depth === 0 ? 'tree' : 'group'}
      aria-label={depth === 0 ? 'Changed files' : undefined}
    >
      {children.map((c) => {
        const isDir = c.children.size > 0;
        return (
          <li
            key={c.path}
            role="treeitem"
            aria-expanded={isDir ? true : undefined}
            className="text-xs"
          >
            <span
              className="flex items-center gap-1 py-0.5 font-mono"
              style={{ paddingLeft: depth * 12 }}
            >
              {isDir ? (
                <>
                  <ChevronRight className="size-3 rotate-90" aria-hidden="true" />
                  <Folder className="size-3" aria-hidden="true" />
                </>
              ) : (
                <File className="ml-4 size-3" aria-hidden="true" />
              )}
              {c.name}
              {c.status ? (
                <Badge variant="outline" className="ml-1 px-1 py-0 text-[10px]">
                  {c.status}
                </Badge>
              ) : null}
            </span>
            {isDir ? <TreeItems node={c} depth={depth + 1} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function FileTree({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const diff = useSessionDiff(sessionId);
  const fromStore = useSessionStore((s) => s.changedFiles);
  const files = diff.data?.files.map((f) => ({ path: f.path, status: f.status })) ?? fromStore;
  const tree = useMemo(() => buildTree(files), [files]);
  if (diff.isPending && fromStore.length === 0) return <LoadingBlock rows={3} />;
  if (files.length === 0)
    return <p className="text-sm text-muted-foreground">{t('session.pro.noChanges')}</p>;
  return <TreeItems node={tree} depth={0} />;
}

// ---- timeline / debug ----------------------------------------------------------------------

const MCP_BADGE = {
  connected: 'success',
  failed: 'destructive',
  needs_auth: 'warning',
  disabled: 'outline',
} as const;

const HOOK_BADGE: Record<HookDecisionKind, 'success' | 'destructive' | 'warning' | 'secondary'> = {
  allow: 'success',
  deny: 'destructive',
  ask: 'warning',
  modify: 'secondary',
};

/** Pro: MCP server connection status from the last `mcp_status` event (spec §8.7). */
export function McpStatusList() {
  const { t } = useTranslation();
  const servers = useSessionStore((s) => s.mcpServers);
  if (servers.length === 0) return null;
  return (
    <section
      className="mb-3 grid gap-1"
      aria-label={t('session.mcp.title')}
      data-testid="mcp-status"
    >
      <h3 className="text-xs font-medium">{t('session.mcp.title')}</h3>
      <ul className="grid gap-1">
        {servers.map((s) => (
          <li key={s.name} className="flex flex-wrap items-center gap-2 text-xs">
            <Badge
              variant={MCP_BADGE[s.status as keyof typeof MCP_BADGE] ?? 'secondary'}
              data-status={s.status}
            >
              {s.status}
            </Badge>
            <span className="font-mono">{s.name}</span>
            {s.toolCount !== undefined ? (
              <span className="text-muted-foreground">
                {t('session.mcp.tools', { n: s.toolCount })}
              </span>
            ) : null}
            {s.error ? <span className="text-destructive">{s.error}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Pro: hook decisions in this session (`hook_event`, spec §8.9). */
export function HookEventList() {
  const { t } = useTranslation();
  const events = useSessionStore((s) => s.hookEvents);
  if (events.length === 0) return null;
  return (
    <section className="mb-3 grid gap-1" aria-label={t('session.hooks.title')}>
      <h3 className="text-xs font-medium">{t('session.hooks.title')}</h3>
      <ul className="grid gap-1" data-testid="hook-events">
        {[...events].reverse().map((e) => (
          <li key={e.key} className="flex flex-wrap items-center gap-2 text-xs">
            <Badge
              variant={HOOK_BADGE[e.decision]}
              data-testid="hook-event-decision"
              data-decision={e.decision}
            >
              {e.decision}
            </Badge>
            <span className="font-medium">{e.name}</span>
            <span className="text-muted-foreground">
              {e.event}
              {e.toolName ? ` · ${e.toolName}` : ''} · {e.handler}
            </span>
            {e.reason ? <span className="text-muted-foreground">{e.reason}</span> : null}
            {e.errorCode ? <span className="text-destructive">{e.errorCode}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TimelineView() {
  const { t } = useTranslation();
  const events = useSessionStore((s) => s.toolEvents);
  if (events.length === 0) {
    return (
      <>
        <McpStatusList />
        <HookEventList />
        <p className="text-sm text-muted-foreground">{t('session.pro.noTools')}</p>
      </>
    );
  }
  return (
    <>
      <McpStatusList />
      <HookEventList />
      <ol className="grid gap-2" data-testid="tool-timeline">
        {events.map((e) => (
          <li key={e.id} className="rounded-md border p-2 text-xs">
            <div className="flex items-center gap-2">
              <Badge
                variant={
                  e.status === 'error'
                    ? 'destructive'
                    : e.status === 'done'
                      ? 'success'
                      : 'secondary'
                }
              >
                {e.status}
              </Badge>
              <span className="font-mono font-medium">{e.name}</span>
              {e.durationMs !== undefined ? (
                <span className="ml-auto text-muted-foreground">{e.durationMs} ms</span>
              ) : null}
            </div>
            {e.summary ? <p className="mt-1 text-muted-foreground">{e.summary}</p> : null}
            {e.input ? (
              <details className="mt-1">
                <summary className="cursor-pointer text-muted-foreground">input</summary>
                <pre className="mt-1 overflow-x-auto rounded bg-muted p-2">
                  {JSON.stringify(e.input, null, 2)}
                </pre>
              </details>
            ) : null}
          </li>
        ))}
      </ol>
    </>
  );
}

export function DebugView() {
  const { t } = useTranslation();
  const events = useSessionStore((s) => s.rawEvents);
  if (events.length === 0)
    return <p className="text-sm text-muted-foreground">{t('session.pro.noEvents')}</p>;
  return (
    <ol className="grid gap-1 font-mono text-[11px]" data-testid="debug-events">
      {[...events].reverse().map((e) => (
        <li key={e.id}>
          <details>
            <summary className="cursor-pointer">
              #{e.seq} {e.type} <span className="text-muted-foreground">{e.ts}</span>
            </summary>
            <pre className="overflow-x-auto rounded bg-muted p-2">
              {JSON.stringify(e.payload, null, 2)}
            </pre>
          </details>
        </li>
      ))}
    </ol>
  );
}
