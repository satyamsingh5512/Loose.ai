/** Pro Terminal tab: renders `terminal_output` chunks with xterm.js (lazy-loaded). */
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSessionStore, type TerminalChunk } from '@/stores/sessionStore';

export default function TerminalView() {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const lastWritten = useRef<TerminalChunk | null>(null);
  const lastToolId = useRef<string | null>(null);
  const chunks = useSessionStore((s) => s.terminal);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const term = new Terminal({
      convertEol: true,
      disableStdin: true,
      fontSize: 12,
      scrollback: 5000,
      cursorBlink: false,
    });
    term.open(host);
    termRef.current = term;
    lastWritten.current = null;
    lastToolId.current = null;
    return () => {
      term.dispose();
      termRef.current = null;
    };
  }, []);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    const start = lastWritten.current ? chunks.indexOf(lastWritten.current) + 1 : 0;
    for (let i = start; i < chunks.length; i++) {
      const c = chunks[i];
      if (!c) continue;
      if (c.toolId !== lastToolId.current) {
        term.write(`\r\n\x1b[2m── ${c.toolId} ──\x1b[0m\r\n`);
        lastToolId.current = c.toolId;
      }
      term.write(c.chunk);
    }
    lastWritten.current = chunks[chunks.length - 1] ?? lastWritten.current;
  }, [chunks]);

  return (
    <div className="flex h-full min-h-64 flex-col gap-2">
      {chunks.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('session.pro.noTerminal')}</p>
      ) : null}
      <div
        ref={hostRef}
        className="min-h-64 flex-1 overflow-hidden rounded-md bg-black p-2"
        role="log"
        aria-label={t('session.pro.terminal')}
      />
    </div>
  );
}
