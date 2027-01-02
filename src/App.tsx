import { X } from 'lucide-react';
import { PRACTICE_BANNER } from './core/constants';
import { REAL_MARKET_ATTRIBUTION } from './core/realMarketData';
import { CommandBar } from './components/CommandBar';
import { CommandPalette } from './components/CommandPalette';
import { Inspector } from './components/Inspector';
import { Sidebar } from './components/Sidebar';
import { AppProvider, useApp } from './store/AppContext';
import { AnalyticsView } from './views/AnalyticsView';
import { CompareView } from './views/CompareView';
import { DiscoveryView } from './views/DiscoveryView';
import { LibraryView } from './views/LibraryView';
import { OverviewView } from './views/OverviewView';
import { ResearchView } from './views/ResearchView';
import { StrategyBuilderView } from './views/StrategyBuilderView';
import { SystemView } from './views/SystemView';
import { TrustView } from './views/TrustView';

function WorkstationShell() {
  const { ready, workspace, route, setRoute, activeRun, activeJob, runError, clearRunError, toast } = useApp();

  if (!ready) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-[var(--ql-canvas)] text-[var(--ql-text-secondary)] text-sm">
        Initializing QUANTLAB workspace...
      </div>
    );
  }

  const showPracticeBanner = workspace === 'practice' || Boolean(activeRun?.provenance.synthetic);
  const showRealDataStrip = !showPracticeBanner && workspace === 'research';

  const renderView = () => {
    switch (route) {
      case 'overview':
        return <OverviewView />;
      case 'builder':
        return <StrategyBuilderView />;
      case 'discovery':
        return <DiscoveryView />;
      case 'compare':
        return <CompareView />;
      case 'trust':
        return <TrustView />;
      case 'performance':
      case 'rolling':
      case 'risk':
      case 'portfolio':
      case 'trades':
        return <AnalyticsView />;
      case 'validation':
      case 'regimes':
      case 'robustness':
      case 'optimization':
      case 'montecarlo':
      case 'factors':
      case 'forward':
        return <ResearchView />;
      case 'strategies':
      case 'templates':
      case 'experiments':
      case 'data':
      case 'reports':
        return <LibraryView />;
      case 'audit':
      case 'settings':
      case 'help':
        return <SystemView />;
      default:
        return <OverviewView />;
    }
  };

  return (
    <div className="h-full w-full flex overflow-hidden bg-[var(--ql-canvas)] text-[var(--ql-text)]">
      <Sidebar />

      <div className="flex-1 flex flex-col min-w-0 h-full">
        <CommandBar />

        {showPracticeBanner && (
          <div className="px-4 lg:px-6 py-1.5 bg-[var(--ql-sidebar)] border-b border-[var(--ql-border)] text-[12px] flex items-center justify-between gap-2 shrink-0">
            <span className="text-[var(--ql-caution)] font-medium">{PRACTICE_BANNER}</span>
            <span className="hidden sm:inline text-[11px] text-[var(--ql-text-muted)]">
              Excluded from real research trial budgets
            </span>
          </div>
        )}

        {showRealDataStrip && (
          <div className="px-4 lg:px-6 py-1.5 bg-[var(--ql-sidebar)] border-b border-[var(--ql-border)] text-[11px] flex items-center justify-between gap-2 shrink-0">
            <span className="text-[var(--ql-text-secondary)]">
              {REAL_MARKET_ATTRIBUTION.shortBanner}
            </span>
            <button
              type="button"
              onClick={() => setRoute('data')}
              className="hidden sm:inline text-[11px] text-[var(--ql-accent)] hover:underline"
            >
              Data sources & attribution
            </button>
          </div>
        )}

        {activeJob && (
          <div className="px-4 lg:px-6 py-1.5 bg-[var(--ql-accent-soft)] border-b border-[var(--ql-border)] text-[12px] flex items-center justify-between gap-3 shrink-0 no-print">
            <span>
              <strong>{activeJob.label}</strong> — {activeJob.stage}
            </span>
            <span className="font-mono-id tabular-nums">{activeJob.pct}%</span>
          </div>
        )}

        {runError && (
          <div className="px-4 lg:px-6 py-2 bg-[var(--ql-negative-soft)] border-b border-[var(--ql-negative)] text-[12px] text-[var(--ql-text)] flex items-center justify-between gap-3 shrink-0 no-print">
            <span>{runError}</span>
            <button type="button" onClick={clearRunError} aria-label="Dismiss error">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex-1 flex min-h-0 overflow-hidden">
          <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 lg:p-6 min-w-0">
            {renderView()}
          </main>
          <Inspector />
        </div>
      </div>

      <CommandPalette />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-[6px] border text-[12px] shadow-lg no-print ${
            toast.tone === 'error'
              ? 'bg-[var(--ql-surface)] border-[var(--ql-negative)] text-[var(--ql-negative)]'
              : toast.tone === 'success'
              ? 'bg-[var(--ql-surface)] border-[var(--ql-positive)] text-[var(--ql-positive)]'
              : 'bg-[var(--ql-surface)] border-[var(--ql-border)] text-[var(--ql-text)]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <WorkstationShell />
    </AppProvider>
  );
}
