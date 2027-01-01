import {
  Download,
  LayoutGrid,
  Menu,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Search,
  Square,
  Sun,
} from 'lucide-react';
import { HISTORICAL_POOL_END, WORKSPACE_LABELS } from '../core/constants';
import { buildOfflineHtmlReport, downloadText } from '../core/export';
import { useApp } from '../store/AppContext';

export function CommandBar() {
  const {
    workspace,
    workspaceStrategies,
    activeStrategy,
    selectStrategy,
    draftStrategy,
    workspaceRuns,
    activeRun,
    selectRun,
    hasPendingChanges,
    pendingDiffs,
    executeBacktest,
    cancelActiveJob,
    activeJob,
    settings,
    updateSettings,
    resolvedTheme,
    customizeMode,
    setCustomizeMode,
    route,
    setPaletteOpen,
    setMobileNavOpen,
  } = useApp();

  const isReadOnly = WORKSPACE_LABELS[workspace].readOnly;

  const handleQuickExport = () => {
    if (!activeRun) return;
    const html = buildOfflineHtmlReport(activeRun);
    downloadText(html, `quantlab-report-${activeRun.id}.html`, 'text/html;charset=utf-8');
  };

  return (
    <header className="h-[52px] px-3 lg:px-5 flex items-center justify-between gap-2 bg-[var(--ql-surface)] border-b border-[var(--ql-border)] shrink-0 no-print">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="lg:hidden ql-btn ql-btn-sm ql-btn-ghost p-1.5"
          aria-label="Open navigation menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        {/* Strategy selector */}
        <select
          aria-label="Active strategy"
          value={activeStrategy?.id ?? ''}
          onChange={(e) => selectStrategy(e.target.value)}
          className="ql-input text-[12px] font-medium bg-[var(--ql-surface)] min-w-0 flex-1 sm:flex-none max-w-full sm:max-w-[220px] truncate"
        >
          {workspaceStrategies.length === 0 ? (
            <option value="">No strategies</option>
          ) : (
            workspaceStrategies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.status === 'awaiting_rules' ? ' — Awaiting rules' : ` (v${s.version})`}
              </option>
            ))
          )}
        </select>

        {/* Run selector */}
        <select
          aria-label="Active run"
          value={activeRun?.id ?? ''}
          onChange={(e) => selectRun(e.target.value)}
          className="hidden sm:block ql-input text-[12px] bg-[var(--ql-surface)] max-w-[220px] truncate"
        >
          {workspaceRuns.length === 0 ? (
            <option value="">No saved runs</option>
          ) : (
            workspaceRuns.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))
          )}
        </select>

        {/* Benchmark & range metadata (quiet unboxed text) */}
        <div className="hidden xl:flex items-center gap-2 text-[12px] text-[var(--ql-text-muted)] truncate pl-1.5">
          <span className="font-mono-id whitespace-nowrap">
            vs {draftStrategy?.benchmarkSymbol ?? activeRun?.strategySnapshot.benchmarkSymbol ?? '—'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-id whitespace-nowrap">
            {draftStrategy?.dateRange.start ?? '—'} → {draftStrategy?.dateRange.end ?? '—'}
          </span>
          {workspace === 'research' && (
            <span className="hidden 2xl:inline-flex items-center gap-2">
              <span aria-hidden="true">·</span>
              <span className="text-[var(--ql-caution)] whitespace-nowrap">Cutoff {HISTORICAL_POOL_END}</span>
            </span>
          )}
          {hasPendingChanges && !isReadOnly && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--ql-caution)] font-medium whitespace-nowrap">
                {pendingDiffs.length > 0 ? `${pendingDiffs.length} pending edit${pendingDiffs.length > 1 ? 's' : ''}` : 'Draft edited'}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="hidden md:inline-flex ql-btn ql-btn-sm ql-btn-ghost text-[var(--ql-text-muted)]"
          aria-label="Open command palette"
        >
          <Search className="w-3.5 h-3.5" />
          <span className="text-[11px] font-mono-id">⌘K</span>
        </button>

        {route === 'overview' && (
          <button
            type="button"
            onClick={() => setCustomizeMode(!customizeMode)}
            className={`hidden sm:inline-flex ql-btn ql-btn-sm ${
              customizeMode ? 'border-[var(--ql-accent)] text-[var(--ql-accent)]' : 'ql-btn-ghost'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{customizeMode ? 'Done' : 'Customize'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleQuickExport}
          disabled={!activeRun}
          className="hidden sm:inline-flex ql-btn ql-btn-sm ql-btn-ghost"
          aria-label="Export offline HTML report"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Export</span>
        </button>

        <div className="hidden sm:block w-px h-4 bg-[var(--ql-border)] mx-1" aria-hidden="true" />

        <button
          type="button"
          onClick={() => updateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' })}
          className="ql-btn ql-btn-sm ql-btn-ghost p-1.5"
          aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
        >
          {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => updateSettings({ showInspector: !settings.showInspector })}
          className="hidden lg:inline-flex ql-btn ql-btn-sm ql-btn-ghost p-1.5"
          aria-label={settings.showInspector ? 'Hide inspector' : 'Show inspector'}
        >
          {settings.showInspector ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
        </button>

        {activeJob ? (
          <button
            type="button"
            onClick={cancelActiveJob}
            className="ql-btn ql-btn-sm border-[var(--ql-negative)] text-[var(--ql-negative)]"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>Cancel ({activeJob.pct}%)</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => executeBacktest()}
            disabled={isReadOnly || !draftStrategy || draftStrategy.status === 'awaiting_rules'}
            className="ql-btn ql-btn-primary ql-btn-sm"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span className="sm:hidden">Run</span>
            <span className="hidden sm:inline">Run Backtest</span>
          </button>
        )}
      </div>
    </header>
  );
}
