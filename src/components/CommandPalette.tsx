import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { ALL_NAV_ITEMS } from './Sidebar';

export function CommandPalette() {
  const { paletteOpen, setPaletteOpen, setRoute, executeBacktest, triggerEngineChecks, workspaceRuns, selectRun } = useApp();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (paletteOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [paletteOpen]);

  const actions = useMemo(() => {
    const base = [
      { id: 'act_run', label: 'Run Backtest', group: 'Action', onSelect: () => executeBacktest() },
      {
        id: 'act_chk',
        label: 'Run Engine Check (Audit)',
        group: 'Action',
        onSelect: () => {
          setRoute('audit');
          triggerEngineChecks();
        },
      },
      ...ALL_NAV_ITEMS.map((item) => ({
        id: `nav_${item.route}`,
        label: item.label,
        group: item.group,
        onSelect: () => setRoute(item.route),
      })),
      ...workspaceRuns.slice(0, 8).map((r) => ({
        id: `run_${r.id}`,
        label: `Open run: ${r.name}`,
        group: 'Runs',
        onSelect: () => {
          selectRun(r.id);
          setRoute('overview');
        },
      })),
    ];
    const q = query.trim().toLowerCase();
    if (!q) return base.slice(0, 14);
    return base.filter((a) => a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q)).slice(0, 16);
  }, [query, executeBacktest, triggerEngineChecks, setRoute, workspaceRuns, selectRun]);

  if (!paletteOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/55 px-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="w-full max-w-lg ql-surface rounded-[8px] overflow-hidden shadow-xl">
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-[var(--ql-border)]">
          <Search className="w-4 h-4 text-[var(--ql-text-muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to view, run, or action..."
            className="flex-1 bg-transparent border-0 outline-none text-[13px] text-[var(--ql-text)]"
          />
          <button type="button" onClick={() => setPaletteOpen(false)} className="text-[11px] font-mono-id text-[var(--ql-text-muted)]">
            ESC
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto py-1">
          {actions.length === 0 ? (
            <div className="px-4 py-6 text-center text-[13px] text-[var(--ql-text-muted)]">No matching commands.</div>
          ) : (
            actions.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  a.onSelect();
                  setPaletteOpen(false);
                }}
                className="w-full px-3.5 py-2 flex items-center justify-between text-left text-[13px] hover:bg-[var(--ql-raised)] transition-colors"
              >
                <span className="text-[var(--ql-text)]">{a.label}</span>
                <span className="text-[11px] text-[var(--ql-text-muted)]">{a.group}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
