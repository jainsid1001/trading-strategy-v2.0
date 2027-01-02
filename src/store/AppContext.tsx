import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_RESEARCH_BUDGETS,
  DEFAULT_SETTINGS,
  LAYOUT_PRESETS,
} from '../core/constants';
import { computeStrategyCacheKey, runBacktest } from '../core/engine';
import { diffStrategies, type StrategyDiffItem } from '../core/parser';
import { runAllEngineChecks } from '../core/checks';
import { makeId } from '../core/rng';
import { loadPitMembership } from '../core/membership';
import { loadRealMarketDataset, REAL_MARKET_DATASET_ID } from '../core/realMarketData';
import { CUSTOM_STOCKS_DATASET_PREFIX } from '../core/stockUniverses';
import { generatePracticeDataset } from '../core/synthetic';
import {
  createOriginalPlaceholderStrategy,
  createPracticeExampleStrategy,
  createRealMarketMomentumStrategy,
} from '../core/templates';
import type {
  AppSettings,
  BacktestRun,
  DashboardWidget,
  Dataset,
  EngineCheckResult,
  ForwardTestRecord,
  InspectorState,
  LayoutPreset,
  MonteCarloConfig,
  MonteCarloResult,
  NavRoute,
  ResearchBudgets,
  ResearchLedgerEntry,
  StrategyDefinition,
  StressScenarioRow,
  WorkspaceId,
} from '../core/types';
import type {
  DiscoveryCandidate,
  DiscoveryConfig,
  DiscoveryResult,
} from '../core/discovery';
import type { GridSearchCell } from '../core/research';
import * as db from '../storage/db';
import type { WorkerResponse } from '../worker/engine.worker';

export interface ActiveJob {
  id: string;
  label: string;
  stage: string;
  pct: number;
  startedAt: number;
}

export interface ServerHealth {
  ok: boolean;
  integrations: {
    geminiConfigured: boolean;
    tiingoConfigured: boolean;
    fredConfigured: boolean;
    stooqAvailable: boolean;
  };
}

interface AppContextValue {
  ready: boolean;
  workspace: WorkspaceId;
  setWorkspace: (ws: WorkspaceId) => void;
  route: NavRoute;
  setRoute: (r: NavRoute) => void;

  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resolvedTheme: 'dark' | 'light';

  datasets: Dataset[];
  activeDataset: Dataset | null;
  setActiveDatasetId: (id: string) => void;
  saveDataset: (ds: Dataset) => Promise<void>;
  removeDataset: (id: string) => Promise<void>;

  strategies: StrategyDefinition[];
  workspaceStrategies: StrategyDefinition[];
  activeStrategy: StrategyDefinition | null;
  selectStrategy: (id: string) => void;
  draftStrategy: StrategyDefinition | null;
  englishDraft: string;
  updateDraftStrategy: (updater: (prev: StrategyDefinition) => StrategyDefinition) => void;
  setEnglishDraft: (text: string) => void;
  commitDraftAsVersion: (nameOverride?: string) => Promise<StrategyDefinition | null>;
  discardDraft: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undoDraft: () => void;
  redoDraft: () => void;
  pendingDiffs: StrategyDiffItem[];
  hasPendingChanges: boolean;
  createStrategy: (s: StrategyDefinition) => Promise<void>;
  duplicateStrategy: (s: StrategyDefinition) => Promise<void>;
  archiveStrategy: (id: string) => Promise<void>;

  runs: BacktestRun[];
  workspaceRuns: BacktestRun[];
  activeRun: BacktestRun | null;
  selectRun: (id: string) => void;
  compareRunIds: string[];
  toggleCompareRun: (id: string) => void;
  updateRunMeta: (id: string, patch: Partial<Pick<BacktestRun, 'name' | 'notes' | 'favorite' | 'archived' | 'tags'>>) => Promise<void>;

  executeBacktest: (opts?: { runName?: string; strategyOverride?: StrategyDefinition }) => Promise<BacktestRun | null>;
  cancelActiveJob: () => void;
  activeJob: ActiveJob | null;
  runError: string | null;
  clearRunError: () => void;

  // Research job helpers
  runStressJob: (run: BacktestRun) => Promise<{ rows: StressScenarioRow[]; breakEvenBps: number | null } | null>;
  runGridJob: (run: BacktestRun, holdings: number[], lookbacks: number[]) => Promise<GridSearchCell[] | null>;
  runMonteCarloJob: (run: BacktestRun, config: MonteCarloConfig) => Promise<MonteCarloResult | null>;
  discoveryResult: DiscoveryResult | null;
  registerDatasetInMemory: (ds: Dataset) => void;
  runDiscoveryJob: (
    config: DiscoveryConfig,
    overrides?: { dataset?: Dataset; strategyOverride?: StrategyDefinition }
  ) => Promise<DiscoveryResult | null>;
  hydrateDiscoveredCandidate: (candidate: DiscoveryCandidate) => Promise<DiscoveryCandidate>;
  saveDiscoveredCandidate: (
    candidate: DiscoveryCandidate,
    navigateTo?: 'compare' | 'trust' | 'builder' | 'overview'
  ) => Promise<void>;

  // Audit / Engine checks
  engineChecks: EngineCheckResult[] | null;
  engineChecksRanAt: string | null;
  triggerEngineChecks: () => EngineCheckResult[];

  // Ledger & budgets
  ledger: ResearchLedgerEntry[];
  addLedgerEntry: (entry: Omit<ResearchLedgerEntry, 'id' | 'timestamp'>) => Promise<void>;
  budgets: ResearchBudgets;
  updateBudgets: (patch: Partial<ResearchBudgets>) => Promise<void>;

  // Forward tests
  forwardTests: ForwardTestRecord[];
  saveForwardTest: (ft: ForwardTestRecord) => Promise<void>;

  // Layouts & customize
  layouts: LayoutPreset[];
  activeWidgets: DashboardWidget[];
  customizeMode: boolean;
  setCustomizeMode: (v: boolean) => void;
  setWidgets: (widgets: DashboardWidget[]) => void;
  applyPreset: (presetId: string) => void;
  saveCustomPreset: (name: string) => Promise<void>;

  // Inspector & Command palette
  inspector: InspectorState;
  setInspector: (patch: Partial<InspectorState>) => void;
  inspectDate: (date: string) => void;
  inspectTrade: (tradeId: string) => void;
  inspectMetric: (metricKey: string) => void;
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (v: boolean) => void;

  // Notifications
  toast: { message: string; tone: 'info' | 'success' | 'error' } | null;
  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;

  serverHealth: ServerHealth | null;
  reloadFromStorage: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);
const INITIAL_PRACTICE_RUN_ID = 'run_practice_initial';
const INITIAL_ETF_RUN_ID = 'run_etf_initial';
let initialSeedPromise: Promise<BacktestRun> | null = null;
let initialEtfSeedPromise: Promise<BacktestRun> | null = null;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [workspace, setWorkspaceState] = useState<WorkspaceId>('research');
  const [route, setRoute] = useState<NavRoute>('overview');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [systemDark, setSystemDark] = useState(true);

  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>(REAL_MARKET_DATASET_ID);
  const [strategies, setStrategies] = useState<StrategyDefinition[]>([]);
  const [activeStrategyId, setActiveStrategyId] = useState<string | null>(null);
  const [draftStrategy, setDraftStrategy] = useState<StrategyDefinition | null>(null);
  const [englishDraft, setEnglishDraftState] = useState<string>('');
  const [undoStack, setUndoStack] = useState<StrategyDefinition[]>([]);
  const [redoStack, setRedoStack] = useState<StrategyDefinition[]>([]);

  const [runs, setRuns] = useState<BacktestRun[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [compareRunIds, setCompareRunIds] = useState<string[]>([]);

  const [ledger, setLedger] = useState<ResearchLedgerEntry[]>([]);
  const [budgets, setBudgets] = useState<ResearchBudgets>(DEFAULT_RESEARCH_BUDGETS);
  const [forwardTests, setForwardTests] = useState<ForwardTestRecord[]>([]);
  const [layouts, setLayouts] = useState<LayoutPreset[]>(LAYOUT_PRESETS);
  const [activeWidgets, setActiveWidgets] = useState<DashboardWidget[]>(LAYOUT_PRESETS[0].widgets);
  const [customizeMode, setCustomizeMode] = useState(false);

  const [engineChecks, setEngineChecks] = useState<EngineCheckResult[] | null>(null);
  const [engineChecksRanAt, setEngineChecksRanAt] = useState<string | null>(null);

  const [activeJob, setActiveJob] = useState<ActiveJob | null>(null);
  const [discoveryResult, setDiscoveryResult] = useState<DiscoveryResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [inspector, setInspectorState] = useState<InspectorState>({ tab: 'rule' });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'success' | 'error' } | null>(null);
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const pendingResolversRef = useRef(
    new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  );
  const latestRunReqRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const getWorker = useCallback((): Worker | null => {
    if (typeof Worker === 'undefined') return null;
    if (!workerRef.current) {
      try {
        const w = new Worker(new URL('../worker/engine.worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<WorkerResponse>) => {
          const msg = e.data;
          if (msg.kind === 'progress') {
            setActiveJob((prev) => (prev && prev.id === msg.id ? { ...prev, pct: msg.pct, stage: msg.stage } : prev));
            return;
          }
          const pending = pendingResolversRef.current.get(msg.id);
          if (!pending) return;
          pendingResolversRef.current.delete(msg.id);
          if (msg.kind === 'result') pending.resolve(msg.data);
          else pending.reject(new Error(msg.cancelled ? 'CANCELLED' : msg.message));
        };
        w.onerror = () => {
          for (const [, p] of pendingResolversRef.current.entries()) {
            p.reject(new Error('Web Worker error'));
          }
          pendingResolversRef.current.clear();
          setActiveJob(null);
        };
        workerRef.current = w;
      } catch {
        return null;
      }
    }
    return workerRef.current;
  }, []);

  // Theme media query
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolvedTheme: 'dark' | 'light' =
    settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [resolvedTheme]);

  // Initial hydration + first-launch Practice auto-run
  const reloadFromStorage = useCallback(async () => {
    const [loadedSettings, loadedBudgets, loadedLayouts, lastWs] = await Promise.all([
      db.loadSettings(),
      db.loadBudgets(),
      db.getAllLayouts(),
      db.loadLastWorkspace(),
    ]);
    let [loadedDatasets, loadedStrategies, loadedRuns, loadedLedger, loadedForward] = await Promise.all([
      db.getAllDatasets(),
      db.getAllStrategies(),
      db.getAllRuns(),
      db.getAllLedgerEntries(),
      db.getAllForwardTests(),
    ]);

    // Ensure Practice synthetic dataset exists
    let practiceDs = loadedDatasets.find((d) => d.meta.id === 'ds_practice_default');
    if (!practiceDs) {
      practiceDs = generatePracticeDataset();
      await db.putDataset(practiceDs);
      loadedDatasets = [practiceDs, ...loadedDatasets];
    }

    // Ensure real historical ETF dataset (1995-2016, Yahoo Finance) is loaded from the bundled snapshot
    let realDs = loadedDatasets.find((d) => d.meta.id === REAL_MARKET_DATASET_ID) ?? null;
    try {
      const freshRealDs = await loadRealMarketDataset();
      if (
        !realDs ||
        realDs.meta.fingerprint !== freshRealDs.meta.fingerprint ||
        realDs.meta.adjustmentConvention !== freshRealDs.meta.adjustmentConvention
      ) {
        await db.putDataset(freshRealDs);
        loadedDatasets = [freshRealDs, ...loadedDatasets.filter((d) => d.meta.id !== REAL_MARKET_DATASET_ID)];
        realDs = freshRealDs;
      }
    } catch {
      // Keep any cached IndexedDB copy if the static file fetch fails offline
    }

    // Ensure Practice example, Real ETF starter, & Original awaiting-rules strategies exist
    let practiceStrat = loadedStrategies.find((s) => s.id === 'strat_practice_example');
    if (!practiceStrat) {
      practiceStrat = createPracticeExampleStrategy();
      await db.putStrategy(practiceStrat);
      loadedStrategies = [practiceStrat, ...loadedStrategies];
    }
    let etfStrat = loadedStrategies.find((s) => s.id === 'strat_etf_momentum');
    if (!etfStrat) {
      etfStrat = createRealMarketMomentumStrategy();
      await db.putStrategy(etfStrat);
      loadedStrategies = [etfStrat, ...loadedStrategies];
    }
    if (!loadedStrategies.some((s) => s.id === 'strat_original_owner')) {
      const orig = createOriginalPlaceholderStrategy();
      await db.putStrategy(orig);
      loadedStrategies = [...loadedStrategies, orig];
    }

    // Deduplicate any legacy duplicate initial practice runs
    const initialDupes = loadedRuns.filter(
      (r) =>
        r.provenance.workspace === 'practice' &&
        r.name === 'Practice Momentum Top-2 (Initial)' &&
        r.id !== INITIAL_PRACTICE_RUN_ID
    );
    const hasCanonicalInitial = loadedRuns.some((r) => r.id === INITIAL_PRACTICE_RUN_ID);
    if (initialDupes.length > 0 && (hasCanonicalInitial || initialDupes.length > 1)) {
      const keepId = hasCanonicalInitial ? INITIAL_PRACTICE_RUN_ID : initialDupes[0].id;
      const toRemove = initialDupes.filter((r) => r.id !== keepId);
      await Promise.all(toRemove.map((r) => db.deleteRun(r.id)));
      const removeIds = new Set(toRemove.map((r) => r.id));
      loadedRuns = loadedRuns.filter((r) => !removeIds.has(r.id));
    }

    // First launch: run the Practice example through the production engine (idempotent across StrictMode)
    const practiceRuns = loadedRuns.filter((r) => r.provenance.workspace === 'practice');
    if (practiceRuns.length === 0) {
      if (!initialSeedPromise) {
        initialSeedPromise = (async () => {
          const run = runBacktest(practiceStrat, practiceDs, {
            runType: 'practice',
            runName: 'Practice Momentum Top-2 (Initial)',
          });
          const canonical: BacktestRun = { ...run, id: INITIAL_PRACTICE_RUN_ID };
          await db.putRun(canonical);
          return canonical;
        })().finally(() => {
          initialSeedPromise = null;
        });
      }
      const initialRun = await initialSeedPromise;
      if (!loadedRuns.some((r) => r.id === initialRun.id)) {
        loadedRuns = [initialRun, ...loadedRuns];
      }
    }

    // First launch: run the real ETF momentum strategy through the production engine (idempotent across StrictMode)
    if (realDs) {
      const hasCanonicalEtfRun = loadedRuns.some((r) => r.id === INITIAL_ETF_RUN_ID);
      if (!hasCanonicalEtfRun) {
        if (!initialEtfSeedPromise) {
          const activeRealDs = realDs;
          const activeEtfStrat = etfStrat;
          initialEtfSeedPromise = (async () => {
            const run = runBacktest(activeEtfStrat, activeRealDs, {
              runType: 'variant',
              runName: 'US Multi-Asset ETF Momentum (Initial)',
            });
            const canonical: BacktestRun = { ...run, id: INITIAL_ETF_RUN_ID };
            await db.putRun(canonical);
            return canonical;
          })().finally(() => {
            initialEtfSeedPromise = null;
          });
        }
        const initialEtfRun = await initialEtfSeedPromise;
        if (!loadedRuns.some((r) => r.id === initialEtfRun.id)) {
          loadedRuns = [initialEtfRun, ...loadedRuns];
        }
      }
    }

    setSettings(loadedSettings);
    setBudgets(loadedBudgets);
    setLayouts(loadedLayouts);
    const preset = loadedLayouts.find((p) => p.id === loadedSettings.activePresetId) ?? loadedLayouts[0];
    if (preset) setActiveWidgets(preset.widgets);

    setDatasets(loadedDatasets);
    setStrategies(loadedStrategies);
    setRuns(loadedRuns);
    setLedger(loadedLedger);
    setForwardTests(loadedForward);

    // Default to Research (real market data) when real ETF data is present
    const safeWs = lastWs === 'locked' ? (realDs ? 'research' : 'practice') : lastWs;
    setWorkspaceState(safeWs);

    const wsStrat =
      loadedStrategies.find((s) => s.workspace === safeWs && s.status === 'active') ??
      loadedStrategies.find((s) => s.workspace === safeWs && s.status !== 'archived' && s.status !== 'awaiting_rules') ??
      loadedStrategies.find((s) => s.workspace === safeWs && s.status !== 'archived') ??
      (safeWs === 'research' ? etfStrat : practiceStrat);
    setActiveStrategyId(wsStrat.id);

    const savedDraft = await db.getDraft(wsStrat.id);
    if (savedDraft) {
      setDraftStrategy(savedDraft.strategy);
      setEnglishDraftState(savedDraft.englishDraft);
    } else {
      setDraftStrategy(JSON.parse(JSON.stringify(wsStrat)));
      setEnglishDraftState(wsStrat.englishText);
    }

    const wsRuns =
      safeWs === 'results' ? loadedRuns : loadedRuns.filter((r) => r.provenance.workspace === safeWs);
    const latestRun = wsRuns[0] ?? loadedRuns[0] ?? null;
    setActiveRunId(latestRun?.id ?? null);
    setCompareRunIds(wsRuns.slice(0, 2).map((r) => r.id));

    const wsDs =
      (safeWs === 'research' ? realDs : null) ??
      loadedDatasets.find((d) => d.meta.workspace === safeWs) ??
      (safeWs === 'practice' ? practiceDs : realDs);
    setActiveDatasetId(wsDs?.meta.id ?? (safeWs === 'practice' ? practiceDs.meta.id : ''));

    setReady(true);
  }, []);

  useEffect(() => {
    reloadFromStorage();
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok) setServerHealth(data);
      })
      .catch(() => {
        // Offline / preview server check optional
      });

    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [reloadFromStorage]);

  // Global keyboard shortcuts (Ctrl/Cmd+K, Escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setMobileNavOpen(false);
      } else if (!inInput && e.key === '[') {
        setSettings((prev) => {
          const next = { ...prev, sidebarCollapsed: !prev.sidebarCollapsed };
          db.saveSettings(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const setWorkspace = useCallback(
    async (ws: WorkspaceId) => {
      setWorkspaceState(ws);
      await db.saveLastWorkspace(ws);
      if (ws === 'forward') {
        setRoute('forward');
      } else if (ws === 'results') {
        setRoute('compare');
      } else if (ws === 'locked') {
        setRoute('overview');
      }
      const wsRuns = ws === 'results' ? runs : runs.filter((r) => r.provenance.workspace === ws);
      setActiveRunId(wsRuns[0]?.id ?? null);
      setCompareRunIds(wsRuns.slice(0, 2).map((r) => r.id));

      const wsStrat =
        strategies.find((s) => s.workspace === ws && s.status === 'active') ??
        strategies.find((s) => s.workspace === ws && s.status !== 'archived' && s.status !== 'awaiting_rules') ??
        strategies.find((s) => s.workspace === ws && s.status !== 'archived') ??
        null;
      if (wsStrat) {
        setActiveStrategyId(wsStrat.id);
        const savedDraft = await db.getDraft(wsStrat.id);
        setDraftStrategy(savedDraft ? savedDraft.strategy : JSON.parse(JSON.stringify(wsStrat)));
        setEnglishDraftState(savedDraft ? savedDraft.englishDraft : wsStrat.englishText);
        setUndoStack([]);
        setRedoStack([]);
      }
      const wsDs =
        (ws === 'research' ? datasets.find((d) => d.meta.id === REAL_MARKET_DATASET_ID) : null) ??
        datasets.find((d) => d.meta.workspace === ws) ??
        null;
      setActiveDatasetId(wsDs?.meta.id ?? '');
    },
    [runs, strategies, datasets]
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      db.saveSettings(next);
      return next;
    });
  }, []);

  const activeStrategy = useMemo(
    () => strategies.find((s) => s.id === activeStrategyId) ?? null,
    [strategies, activeStrategyId]
  );

  const workspaceStrategies = useMemo(
    () => (workspace === 'results' ? strategies : strategies.filter((s) => s.workspace === workspace)),
    [strategies, workspace]
  );

  const workspaceRuns = useMemo(
    () => (workspace === 'results' ? runs : runs.filter((r) => r.provenance.workspace === workspace)),
    [runs, workspace]
  );

  const activeRun = useMemo(
    () => runs.find((r) => r.id === activeRunId) ?? null,
    [runs, activeRunId]
  );

  const activeDataset = useMemo(
    () => datasets.find((d) => d.meta.id === activeDatasetId) ?? null,
    [datasets, activeDatasetId]
  );

  const selectStrategy = useCallback(
    async (id: string) => {
      const found = strategies.find((s) => s.id === id);
      if (!found) return;
      setActiveStrategyId(id);
      const savedDraft = await db.getDraft(id);
      setDraftStrategy(savedDraft ? savedDraft.strategy : JSON.parse(JSON.stringify(found)));
      setEnglishDraftState(savedDraft ? savedDraft.englishDraft : found.englishText);
      setUndoStack([]);
      setRedoStack([]);
      const matchingRun = runs.find((r) => r.provenance.strategyId === id);
      if (matchingRun) setActiveRunId(matchingRun.id);
    },
    [strategies, runs]
  );

  const updateDraftStrategy = useCallback(
    (updater: (prev: StrategyDefinition) => StrategyDefinition) => {
      setDraftStrategy((prev) => {
        if (!prev) return prev;
        setUndoStack((u) => [...u.slice(-24), JSON.parse(JSON.stringify(prev))]);
        setRedoStack([]);
        const next = updater(JSON.parse(JSON.stringify(prev)));
        db.putDraft(next.id, next, englishDraft);
        return next;
      });
    },
    [englishDraft]
  );

  const setEnglishDraft = useCallback(
    (text: string) => {
      setEnglishDraftState(text);
      if (draftStrategy) {
        db.putDraft(draftStrategy.id, draftStrategy, text);
      }
    },
    [draftStrategy]
  );

  const undoDraft = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0 || !draftStrategy) return u;
      const last = u[u.length - 1];
      setRedoStack((r) => [...r, JSON.parse(JSON.stringify(draftStrategy))]);
      setDraftStrategy(last);
      db.putDraft(last.id, last, englishDraft);
      return u.slice(0, -1);
    });
  }, [draftStrategy, englishDraft]);

  const redoDraft = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0 || !draftStrategy) return r;
      const next = r[r.length - 1];
      setUndoStack((u) => [...u, JSON.parse(JSON.stringify(draftStrategy))]);
      setDraftStrategy(next);
      db.putDraft(next.id, next, englishDraft);
      return r.slice(0, -1);
    });
  }, [draftStrategy, englishDraft]);

  const discardDraft = useCallback(() => {
    if (!activeStrategy) return;
    setDraftStrategy(JSON.parse(JSON.stringify(activeStrategy)));
    setEnglishDraftState(activeStrategy.englishText);
    setUndoStack([]);
    setRedoStack([]);
    db.deleteDraft(activeStrategy.id);
    showToast('Draft discarded and reverted to saved version.');
  }, [activeStrategy, showToast]);

  const commitDraftAsVersion = useCallback(
    async (nameOverride?: string) => {
      if (!draftStrategy) return null;
      const updated: StrategyDefinition = {
        ...draftStrategy,
        name: nameOverride ?? draftStrategy.name,
        englishText: englishDraft,
        version: draftStrategy.version + 1,
        status: draftStrategy.status === 'awaiting_rules' ? 'active' : draftStrategy.status,
        updatedAt: new Date().toISOString(),
      };
      await db.putStrategy(updated);
      await db.deleteDraft(updated.id);
      setStrategies((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setDraftStrategy(JSON.parse(JSON.stringify(updated)));
      showToast(`Saved ${updated.name} (v${updated.version}).`, 'success');
      return updated;
    },
    [draftStrategy, englishDraft, showToast]
  );

  const createStrategy = useCallback(
    async (s: StrategyDefinition) => {
      await db.putStrategy(s);
      setStrategies((prev) => [s, ...prev]);
      setActiveStrategyId(s.id);
      setDraftStrategy(JSON.parse(JSON.stringify(s)));
      setEnglishDraftState(s.englishText);
      showToast(`Created strategy "${s.name}".`, 'success');
    },
    [showToast]
  );

  const duplicateStrategy = useCallback(
    async (s: StrategyDefinition) => {
      const copy: StrategyDefinition = {
        ...JSON.parse(JSON.stringify(s)),
        id: makeId('strat'),
        name: `${s.name} (Copy)`,
        parentId: s.id,
        version: 1,
        status: s.status === 'awaiting_rules' ? 'draft' : 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await createStrategy(copy);
    },
    [createStrategy]
  );

  const archiveStrategy = useCallback(
    async (id: string) => {
      const found = strategies.find((s) => s.id === id);
      if (!found) return;
      const updated: StrategyDefinition = { ...found, status: 'archived', updatedAt: new Date().toISOString() };
      await db.putStrategy(updated);
      setStrategies((prev) => prev.map((s) => (s.id === id ? updated : s)));
      showToast(`Archived "${found.name}".`);
    },
    [strategies, showToast]
  );

  const pendingDiffs = useMemo(() => {
    if (!draftStrategy) return [];
    const baseline =
      activeRun && activeRun.provenance.strategyId === draftStrategy.id
        ? activeRun.strategySnapshot
        : activeStrategy;
    if (!baseline) return [];
    return diffStrategies(baseline, draftStrategy);
  }, [draftStrategy, activeRun, activeStrategy]);

  const hasPendingChanges = pendingDiffs.length > 0 || (activeStrategy ? englishDraft !== activeStrategy.englishText : false);

  const saveDataset = useCallback(
    async (ds: Dataset) => {
      await db.putDataset(ds);
      setDatasets((prev) => {
        const exists = prev.some((d) => d.meta.id === ds.meta.id);
        return exists ? prev.map((d) => (d.meta.id === ds.meta.id ? ds : d)) : [ds, ...prev];
      });
      setActiveDatasetId(ds.meta.id);
      showToast(`Saved dataset "${ds.meta.name}" (${ds.meta.barCount.toLocaleString()} bars).`, 'success');
    },
    [showToast]
  );

  const removeDataset = useCallback(
    async (id: string) => {
      if (id === 'ds_practice_default' || id === REAL_MARKET_DATASET_ID) {
        showToast('Built-in datasets cannot be deleted.', 'error');
        return;
      }
      await db.deleteDataset(id);
      setDatasets((prev) => prev.filter((d) => d.meta.id !== id));
      showToast('Dataset removed.');
    },
    [showToast]
  );

  const addLedgerEntry = useCallback(async (entry: Omit<ResearchLedgerEntry, 'id' | 'timestamp'>) => {
    const full: ResearchLedgerEntry = {
      ...entry,
      id: makeId('led'),
      timestamp: new Date().toISOString(),
    };
    await db.putLedgerEntry(full);
    setLedger((prev) => [full, ...prev]);
  }, []);

  const updateBudgets = useCallback(async (patch: Partial<ResearchBudgets>) => {
    setBudgets((prev) => {
      const next = { ...prev, ...patch };
      db.saveBudgets(next);
      return next;
    });
  }, []);

  const saveForwardTest = useCallback(
    async (ft: ForwardTestRecord) => {
      await db.putForwardTest(ft);
      setForwardTests((prev) => {
        const exists = prev.some((f) => f.id === ft.id);
        return exists ? prev.map((f) => (f.id === ft.id ? ft : f)) : [ft, ...prev];
      });
    },
    []
  );

  const cancelActiveJob = useCallback(() => {
    if (!activeJob) return;
    workerRef.current?.postMessage({ id: activeJob.id, kind: 'cancel' });
    setActiveJob(null);
    showToast('Calculation cancelled.');
  }, [activeJob, showToast]);

  const dispatchWorker = useCallback(
    <T,>(label: string, payload: Record<string, unknown>, syncFallback: () => T): Promise<T | null> => {
      const jobId = makeId('job');
      setActiveJob({ id: jobId, label, stage: 'Starting', pct: 5, startedAt: Date.now() });
      const worker = getWorker();
      if (!worker) {
        try {
          const data = syncFallback();
          setActiveJob(null);
          return Promise.resolve(data);
        } catch (err) {
          setActiveJob(null);
          return Promise.reject(err);
        }
      }
      return new Promise<T | null>((resolve, reject) => {
        pendingResolversRef.current.set(jobId, {
          resolve: (val) => {
            setActiveJob((prev) => (prev?.id === jobId ? null : prev));
            resolve(val as T);
          },
          reject: (err) => {
            setActiveJob((prev) => (prev?.id === jobId ? null : prev));
            if (err.message === 'CANCELLED') resolve(null);
            else reject(err);
          },
        });
        worker.postMessage({ id: jobId, ...payload });
      });
    },
    [getWorker]
  );

  const executeBacktest = useCallback(
    async (opts?: { runName?: string; strategyOverride?: StrategyDefinition }) => {
      setRunError(null);
      const strat = opts?.strategyOverride ?? draftStrategy ?? activeStrategy;
      if (!strat) {
        setRunError('No strategy selected.');
        return null;
      }
      if (strat.status === 'awaiting_rules' || strat.universe.length === 0) {
        setRunError('Strategy is awaiting rules or has an empty universe. Configure it in Strategy Builder first.');
        return null;
      }
      const ds = activeDataset ?? datasets.find((d) => d.meta.workspace === strat.workspace) ?? null;
      if (!ds) {
        setRunError(
          strat.workspace === 'research'
            ? 'No historical research dataset loaded. Import prefiltered data (≤ 2016-12-14) or fetch via Data Manager.'
            : 'No dataset selected.'
        );
        return null;
      }

      // Enforce transactional research budget ceiling in Research workspace
      const cfgHash = computeStrategyCacheKey(strat, ds.meta.fingerprint);
      if (strat.workspace === 'research') {
        const existingHashes = new Set(
          ledger.filter((e) => e.workspace === 'research' && e.kind === 'run' && e.configHash).map((e) => e.configHash!)
        );
        if (!existingHashes.has(cfgHash) && existingHashes.size >= budgets.maxDistinctConfigs) {
          setRunError(
            `Research budget reached (${existingHashes.size}/${budgets.maxDistinctConfigs} distinct configurations). Explicit owner approval in Experiments is required before expanding.`
          );
          return null;
        }
      }

      const reqToken = makeId('req');
      latestRunReqRef.current = reqToken;

      const labelDiff = pendingDiffs.length > 0 ? ` (${pendingDiffs[0].field}: ${pendingDiffs[0].after})` : '';
      const runName = opts?.runName ?? `${strat.name}${labelDiff}`;

      try {
        const pitData = strat.pitMembership?.enabled ? await loadPitMembership() : undefined;
        const result = await dispatchWorker<BacktestRun>(
          'Running backtest',
          {
            kind: 'backtest',
            strategy: strat,
            dataset: ds,
            runType: strat.workspace === 'practice' ? 'practice' : 'variant',
            parentRunId: activeRun?.id ?? null,
            runName,
            pitMembership: pitData,
          },
          () =>
            runBacktest(strat, ds, {
              runType: strat.workspace === 'practice' ? 'practice' : 'variant',
              parentRunId: activeRun?.id ?? null,
              runName,
              pitMembership: pitData,
            })
        );

        if (!result || latestRunReqRef.current !== reqToken) return null;

        await db.putRun(result);
        setRuns((prev) => [result, ...prev]);
        setActiveRunId(result.id);
        setCompareRunIds((prev) => {
          const next = [result.id, ...prev.filter((id) => id !== result.id)];
          return next.slice(0, 4);
        });

        if (strat.workspace === 'research') {
          await addLedgerEntry({
            workspace: 'research',
            kind: 'run',
            title: `Executed ${result.name}`,
            detail: `Range ${result.provenance.startDate}→${result.provenance.endDate}, fills ${result.fills.length}, FP ${result.provenance.resultFingerprint.slice(0, 8)}`,
            familyId: strat.familyId,
            runId: result.id,
            configHash: cfgHash,
            outcomeViewed: true,
          });
        }

        showToast(`Backtest complete (${result.provenance.elapsedMs} ms · ${result.fills.length} fills).`, 'success');
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Backtest execution failed.';
        setRunError(msg);
        showToast(msg, 'error');
        return null;
      }
    },
    [
      draftStrategy,
      activeStrategy,
      activeDataset,
      datasets,
      ledger,
      budgets,
      pendingDiffs,
      activeRun,
      dispatchWorker,
      addLedgerEntry,
      showToast,
    ]
  );

  const runStressJob = useCallback(
    async (run: BacktestRun) => {
      const ds = datasets.find((d) => d.meta.id === run.provenance.datasetId) ?? activeDataset;
      if (!ds) return null;
      const { runStressSuite } = await import('../core/research');
      return dispatchWorker<{ rows: StressScenarioRow[]; breakEvenBps: number | null }>(
        'Running stress suite',
        { kind: 'stress', strategy: run.strategySnapshot, dataset: ds, baseRun: run },
        () => runStressSuite(run.strategySnapshot, ds, run)
      );
    },
    [datasets, activeDataset, dispatchWorker]
  );

  const runGridJob = useCallback(
    async (run: BacktestRun, holdings: number[], lookbacks: number[]) => {
      const ds = datasets.find((d) => d.meta.id === run.provenance.datasetId) ?? activeDataset;
      if (!ds) return null;
      const { runBoundedGridSearch } = await import('../core/research');
      return dispatchWorker<GridSearchCell[]>(
        'Running grid search',
        {
          kind: 'grid',
          strategy: run.strategySnapshot,
          dataset: ds,
          baseRun: run,
          holdingsValues: holdings,
          lookbackValues: lookbacks,
        },
        () => runBoundedGridSearch(run.strategySnapshot, ds, run, holdings, lookbacks)
      );
    },
    [datasets, activeDataset, dispatchWorker]
  );

  const runMonteCarloJob = useCallback(
    async (run: BacktestRun, config: MonteCarloConfig) => {
      const { runMonteCarlo } = await import('../core/research');
      return dispatchWorker<MonteCarloResult>(
        `Simulating ${config.paths.toLocaleString()} paths`,
        { kind: 'montecarlo', run, config },
        () => runMonteCarlo(run, config)
      );
    },
    [dispatchWorker]
  );

  const registerDatasetInMemory = useCallback((ds: Dataset) => {
    setDatasets((prev) => {
      if (prev.some((d) => d.meta.id === ds.meta.id && d.meta.fingerprint === ds.meta.fingerprint)) return prev;
      return [ds, ...prev.filter((d) => d.meta.id !== ds.meta.id)];
    });
  }, []);

  const runDiscoveryJob = useCallback(
    async (
      config: DiscoveryConfig,
      overrides?: { dataset?: Dataset; strategyOverride?: StrategyDefinition }
    ) => {
      setRunError(null);
      const baseStrat = overrides?.strategyOverride ?? draftStrategy ?? activeStrategy;
      if (!baseStrat || baseStrat.universe.length === 0) {
        showToast('Select a strategy or stock universe with at least 1 ticker before running discovery.', 'error');
        return null;
      }
      const ds = overrides?.dataset ?? activeDataset ?? datasets.find((d) => d.meta.workspace === baseStrat.workspace) ?? null;
      if (!ds) {
        showToast('No market dataset is currently loaded for this workspace.', 'error');
        return null;
      }
      registerDatasetInMemory(ds);
      const pitData = baseStrat.pitMembership?.enabled ? await loadPitMembership() : undefined;
      const { runDiscoverySimulation } = await import('../core/discovery');
      try {
        const result = await dispatchWorker<DiscoveryResult>(
          `Discovering strategies (${config.candidateCount} sims)`,
          {
            kind: 'discovery',
            baseStrategy: baseStrat,
            dataset: ds,
            config,
            pitMembership: pitData,
            engineChecks,
            ledger,
            budgets,
            forwardTests,
          },
          () =>
            runDiscoverySimulation(baseStrat, ds, config, {
              pitMembership: pitData,
              engineChecks,
              ledger,
              budgets,
              forwardTests,
            })
        );
        if (result) {
          setDiscoveryResult(result);
          showToast(
            `Evaluated ${result.candidates.length} strategies on ${ds.meta.name} in ${(result.elapsedMs / 1000).toFixed(1)}s.`,
            'success'
          );
        }
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Discovery simulation failed.';
        setRunError(msg);
        showToast(msg, 'error');
        return null;
      }
    },
    [
      draftStrategy,
      activeStrategy,
      activeDataset,
      datasets,
      registerDatasetInMemory,
      dispatchWorker,
      engineChecks,
      ledger,
      budgets,
      forwardTests,
      showToast,
    ]
  );

  const hydrateDiscoveredCandidate = useCallback(
    async (candidate: DiscoveryCandidate): Promise<DiscoveryCandidate> => {
      if (candidate.hydrated && candidate.run) return candidate;
      const ds =
        (discoveryResult ? datasets.find((d) => d.meta.id === discoveryResult.datasetId) : null) ??
        activeDataset ??
        datasets.find((d) => d.meta.workspace === candidate.strategy.workspace) ??
        null;
      if (!ds) {
        showToast('Market dataset is unavailable to verify this strategy.', 'error');
        return candidate;
      }
      const pitData = candidate.strategy.pitMembership?.enabled ? await loadPitMembership() : undefined;
      const { hydrateDiscoveryCandidate } = await import('../core/discovery');
      const hydrated = hydrateDiscoveryCandidate(candidate, ds, {
        pitMembership: pitData,
        engineChecks,
        ledger,
        budgets,
        forwardTests,
        mcSeed: discoveryResult?.config.seed,
        mcPaths: discoveryResult?.mcPaths || undefined,
      });
      setDiscoveryResult((prev) => {
        if (!prev) return prev;
        const nextCandidates = prev.candidates.map((c) => (c.id === hydrated.id ? hydrated : c));
        const nextChampions = { ...prev.champions };
        (Object.keys(nextChampions) as Array<keyof typeof nextChampions>).forEach((k) => {
          if (nextChampions[k]?.id === hydrated.id) nextChampions[k] = hydrated;
        });
        const nextPodiums = { ...prev.podiums };
        (Object.keys(nextPodiums) as Array<keyof typeof nextPodiums>).forEach((k) => {
          const list = nextPodiums[k];
          if (list && list.some((item) => item.id === hydrated.id)) {
            nextPodiums[k] = list.map((item) => (item.id === hydrated.id ? hydrated : item));
          }
        });
        return { ...prev, candidates: nextCandidates, champions: nextChampions, podiums: nextPodiums };
      });
      return hydrated;
    },
    [discoveryResult, datasets, activeDataset, engineChecks, ledger, budgets, forwardTests, showToast]
  );

  const saveDiscoveredCandidate = useCallback(
    async (
      rawCandidate: DiscoveryCandidate,
      navigateTo?: 'compare' | 'trust' | 'builder' | 'overview'
    ) => {
      const candidate =
        rawCandidate.hydrated && rawCandidate.run
          ? rawCandidate
          : await hydrateDiscoveredCandidate(rawCandidate);
      const run = candidate.run;
      if (!run) {
        showToast('Could not run full verification for this candidate.', 'error');
        return;
      }
      const strat = candidate.strategy;
      const alreadyStrat = strategies.some((s) => s.id === strat.id);
      if (!alreadyStrat) {
        await db.putStrategy(strat);
        setStrategies((prev) => [strat, ...prev]);
      }
      const alreadyRun = runs.some((r) => r.id === run.id);
      if (!alreadyRun) {
        await db.putRun(run);
        setRuns((prev) => [run, ...prev]);
        if (strat.workspace === 'research') {
          await addLedgerEntry({
            workspace: 'research',
            kind: 'run',
            title: `Saved discovered ${run.name}`,
            detail: `Auto-discovery (${candidate.archetype}), Trust ${candidate.trustScore.score}/100, FP ${run.provenance.resultFingerprint.slice(0, 8)}`,
            familyId: strat.familyId,
            runId: run.id,
            configHash: run.provenance.cacheKey,
            outcomeViewed: true,
          });
        }
      }
      setCompareRunIds((prev) => {
        if (prev.includes(run.id)) return prev;
        return [run.id, ...prev.filter((id) => id !== run.id)].slice(0, 4);
      });
      const targetDsId = run.provenance.datasetId;
      const targetDs = datasets.find((d) => d.meta.id === targetDsId) ?? null;
      if (targetDs && targetDs.meta.id.startsWith(CUSTOM_STOCKS_DATASET_PREFIX)) {
        await db.putDataset(targetDs).catch(() => {});
      }
      if (navigateTo === 'builder') {
        if (targetDsId) setActiveDatasetId(targetDsId);
        setActiveStrategyId(strat.id);
        setDraftStrategy(strat);
        setEnglishDraftState(strat.englishText);
        setActiveRunId(run.id);
        setRoute('builder');
      } else if (navigateTo === 'trust') {
        if (targetDsId) setActiveDatasetId(targetDsId);
        setActiveStrategyId(strat.id);
        setActiveRunId(run.id);
        setRoute('trust');
      } else if (navigateTo === 'overview') {
        if (targetDsId) setActiveDatasetId(targetDsId);
        setActiveStrategyId(strat.id);
        setActiveRunId(run.id);
        setRoute('overview');
      } else if (navigateTo === 'compare') {
        setRoute('compare');
      }
      if (!alreadyRun) {
        showToast(`Saved "${run.name}" and added to comparison.`, 'success');
      }
    },
    [hydrateDiscoveredCandidate, strategies, runs, datasets, addLedgerEntry, setActiveDatasetId, setRoute, showToast]
  );

  const selectRun = useCallback((id: string) => {
    setActiveRunId(id);
  }, []);

  const toggleCompareRun = useCallback((id: string) => {
    setCompareRunIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(0, 3), id]
    );
  }, []);

  const updateRunMeta = useCallback(
    async (id: string, patch: Partial<Pick<BacktestRun, 'name' | 'notes' | 'favorite' | 'archived' | 'tags'>>) => {
      const found = runs.find((r) => r.id === id);
      if (!found) return;
      const updated = { ...found, ...patch };
      await db.putRun(updated);
      setRuns((prev) => prev.map((r) => (r.id === id ? updated : r)));
    },
    [runs]
  );

  const triggerEngineChecks = useCallback(() => {
    const res = runAllEngineChecks();
    setEngineChecks(res);
    setEngineChecksRanAt(new Date().toISOString());
    const passed = res.filter((r) => r.passed).length;
    showToast(`Engine checks finished: ${passed}/${res.length} passed.`, passed === res.length ? 'success' : 'error');
    return res;
  }, [showToast]);

  const setWidgets = useCallback((widgets: DashboardWidget[]) => {
    setActiveWidgets(widgets);
    const updated: LayoutPreset = {
      id: settings.activePresetId,
      name: layouts.find((l) => l.id === settings.activePresetId)?.name ?? 'Custom',
      density: settings.density,
      widgets,
    };
    db.putLayout(updated);
    setLayouts((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
  }, [settings.activePresetId, settings.density, layouts]);

  const applyPreset = useCallback(
    (presetId: string) => {
      const found = layouts.find((l) => l.id === presetId);
      if (!found) return;
      setActiveWidgets(found.widgets);
      updateSettings({ activePresetId: presetId, density: found.density });
    },
    [layouts, updateSettings]
  );

  const saveCustomPreset = useCallback(
    async (name: string) => {
      const preset: LayoutPreset = {
        id: makeId('lay'),
        name: name.trim() || 'Custom Layout',
        density: settings.density,
        widgets: activeWidgets,
      };
      await db.putLayout(preset);
      setLayouts((prev) => [...prev, preset]);
      updateSettings({ activePresetId: preset.id });
      showToast(`Saved layout "${preset.name}".`, 'success');
    },
    [settings.density, activeWidgets, updateSettings, showToast]
  );

  const setInspector = useCallback((patch: Partial<InspectorState>) => {
    setInspectorState((prev) => ({ ...prev, ...patch }));
  }, []);

  const inspectDate = useCallback(
    (date: string) => {
      setInspectorState((prev) => ({ ...prev, tab: 'decision', selectedDate: date }));
      updateSettings({ showInspector: true });
    },
    [updateSettings]
  );

  const inspectTrade = useCallback(
    (tradeId: string) => {
      setInspectorState((prev) => ({ ...prev, tab: 'trade', selectedTradeId: tradeId }));
      updateSettings({ showInspector: true });
    },
    [updateSettings]
  );

  const inspectMetric = useCallback(
    (metricKey: string) => {
      setInspectorState((prev) => ({ ...prev, tab: 'metric', selectedMetricKey: metricKey }));
      updateSettings({ showInspector: true });
    },
    [updateSettings]
  );

  const value: AppContextValue = {
    ready,
    workspace,
    setWorkspace,
    route,
    setRoute,
    settings,
    updateSettings,
    resolvedTheme,
    datasets,
    activeDataset,
    setActiveDatasetId,
    saveDataset,
    removeDataset,
    strategies,
    workspaceStrategies,
    activeStrategy,
    selectStrategy,
    draftStrategy,
    englishDraft,
    updateDraftStrategy,
    setEnglishDraft,
    commitDraftAsVersion,
    discardDraft,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    undoDraft,
    redoDraft,
    pendingDiffs,
    hasPendingChanges,
    createStrategy,
    duplicateStrategy,
    archiveStrategy,
    runs,
    workspaceRuns,
    activeRun,
    selectRun,
    compareRunIds,
    toggleCompareRun,
    updateRunMeta,
    executeBacktest,
    cancelActiveJob,
    activeJob,
    runError,
    clearRunError: () => setRunError(null),
    runStressJob,
    runGridJob,
    runMonteCarloJob,
    discoveryResult,
    registerDatasetInMemory,
    runDiscoveryJob,
    hydrateDiscoveredCandidate,
    saveDiscoveredCandidate,
    engineChecks,
    engineChecksRanAt,
    triggerEngineChecks,
    ledger,
    addLedgerEntry,
    budgets,
    updateBudgets,
    forwardTests,
    saveForwardTest,
    layouts,
    activeWidgets,
    customizeMode,
    setCustomizeMode,
    setWidgets,
    applyPreset,
    saveCustomPreset,
    inspector,
    setInspector,
    inspectDate,
    inspectTrade,
    inspectMetric,
    paletteOpen,
    setPaletteOpen,
    mobileNavOpen,
    setMobileNavOpen,
    toast,
    showToast,
    serverHealth,
    reloadFromStorage,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
