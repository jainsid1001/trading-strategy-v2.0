import { useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import {
  Activity,
  ArrowUpRight,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Download,
  Flame,
  Loader2,
  Play,
  RefreshCw,
  Repeat,
  Search,
  ShieldCheck,
  Sliders,
  Square,
  TrendingDown,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { EChartBox, buildCrosshairConfig, readChartTheme } from '../components/EChartBox';
import { StrategyPreviewDrawer } from '../components/StrategyPreviewDrawer';
import { escapeTooltipHtml } from '../core/compare';
import { HISTORICAL_POOL_END, HISTORICAL_POOL_START } from '../core/constants';
import {
  ALL_DISCOVERY_ARCHETYPES,
  DISCOVERY_ARCHETYPES,
  DISCOVERY_PRESETS,
  sortDiscoveryCandidates,
  type DiscoveryArchetype,
  type DiscoveryCandidate,
  type DiscoveryFallbackMode,
  type DiscoveryHorizon,
  type DiscoveryObjective,
  type DiscoveryPresetId,
  type DiscoveryRegimeGateMode,
  type DiscoveryRiskMode,
  type DiscoverySortKey,
} from '../core/discovery';
import { fmtPct, fmtPp, fmtRatio } from '../core/format';
import { loadDjiaStockDataset, loadPitMembership } from '../core/membership';
import {
  buildCustomStockDataset,
  fetchCustomTickersBatch,
  loadUsStocksDataset,
  resolveStockBasketSymbols,
  STOCK_BASKETS,
} from '../core/stockUniverses';
import type { Dataset, ScheduleFrequency, StrategyDefinition, WeightingMethod } from '../core/types';
import { useApp } from '../store/AppContext';

type DiscoveryUniverseMode = 'us_stocks' | 'djia_pit' | 'custom_tickers' | 'etfs';

const ARCHETYPE_COLORS: Record<DiscoveryArchetype, string> = {
  momentum: '#C79246',
  risk_adj: '#5B8CA8',
  dual_mom: '#4BA37E',
  breakout: '#D4A85B',
  ma_trend: '#6CA6A6',
  quality_trend: '#8EA86C',
  low_vol: '#7E9E8B',
  low_beta: '#6F89A8',
  trend_gate: '#9E82B3',
  all_weather: '#A89F78',
  mean_rev: '#B8766A',
  stop_managed: '#7F8EA3',
};

const OBJECTIVE_CARDS: Array<{
  id: DiscoveryObjective;
  label: string;
  subtitle: string;
  Icon: typeof Trophy;
  headline: (c: DiscoveryCandidate) => string;
}> = [
  {
    id: 'pure_return',
    label: 'Pure Return',
    subtitle: 'Highest net CAGR',
    Icon: TrendingUp,
    headline: (c) => fmtPct(c.metrics.cagr),
  },
  {
    id: 'sharpe',
    label: 'Highest Sharpe',
    subtitle: 'Return per unit vol',
    Icon: Activity,
    headline: (c) => fmtRatio(c.metrics.sharpe),
  },
  {
    id: 'trust',
    label: 'Highest Trust',
    subtitle: 'Most skeptical-proof',
    Icon: ShieldCheck,
    headline: (c) => `${c.trustScore.score}/100`,
  },
  {
    id: 'least_drawdown',
    label: 'Least Drawdown',
    subtitle: 'Shallowest loss',
    Icon: TrendingDown,
    headline: (c) => fmtPct(c.metrics.maxDrawdown),
  },
  {
    id: 'calmar',
    label: 'Best Calmar',
    subtitle: 'CAGR ÷ max DD',
    Icon: Trophy,
    headline: (c) => fmtRatio(c.metrics.calmar),
  },
  {
    id: 'sortino',
    label: 'Best Sortino',
    subtitle: 'Downside-adj return',
    Icon: Flame,
    headline: (c) => fmtRatio(c.metrics.sortino),
  },
  {
    id: 'tstat',
    label: 'Best t-Stat',
    subtitle: 'Edge vs benchmark',
    Icon: Zap,
    headline: (c) => (c.metrics.tStat !== null ? c.metrics.tStat.toFixed(2) : '—'),
  },
  {
    id: 'lowest_turnover',
    label: 'Low Turnover',
    subtitle: 'Minimal trading drag',
    Icon: Repeat,
    headline: (c) => fmtRatio(c.metrics.annualTurnover, 2, '×'),
  },
];

const SORT_OPTIONS: Array<{ id: DiscoverySortKey; label: string }> = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'pure_return', label: 'CAGR' },
  { id: 'sharpe', label: 'Sharpe' },
  { id: 'sortino', label: 'Sortino' },
  { id: 'trust', label: 'Trust' },
  { id: 'least_drawdown', label: 'Min DD' },
  { id: 'calmar', label: 'Calmar' },
  { id: 'tstat', label: 't-Stat' },
  { id: 'mc_beat_bench', label: 'MC Beat %' },
  { id: 'lowest_turnover', label: 'Turnover' },
];

const FREQ_OPTIONS: Array<{ id: ScheduleFrequency; label: string }> = [
  { id: 'weekly', label: 'Weekly' },
  { id: 'biweekly', label: 'Biweekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'bimonthly', label: '2-Mo' },
  { id: 'quarterly', label: 'Quarterly' },
  { id: 'semiannual', label: '6-Mo' },
  { id: 'annual', label: 'Annual' },
];

const HORIZON_OPTIONS: Array<{ id: DiscoveryHorizon; label: string; hint: string }> = [
  { id: 'short', label: 'Short', hint: '5–42d' },
  { id: 'medium', label: 'Medium', hint: '63–126d' },
  { id: 'long', label: 'Long', hint: '189–252d' },
];

const WEIGHT_OPTIONS: Array<{ id: WeightingMethod; label: string }> = [
  { id: 'equal', label: 'Equal' },
  { id: 'inverse_vol', label: 'Inv Vol' },
  { id: 'rank', label: 'Rank Wt' },
  { id: 'momentum', label: 'Mom Wt' },
];

function trustColorForTier(tier: string): string {
  if (tier === 'Strong') return 'var(--ql-positive)';
  if (tier === 'Moderate') return 'var(--ql-accent)';
  if (tier === 'Weak' || tier === 'Critical') return 'var(--ql-negative)';
  return 'var(--ql-caution)';
}

function mcBeatColor(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return 'var(--ql-text-muted)';
  if (pct >= 65) return 'var(--ql-positive)';
  if (pct >= 50) return 'var(--ql-accent)';
  return 'var(--ql-negative)';
}

function fmtMcPct(pct: number | null, digits = 0): string {
  if (pct === null || !Number.isFinite(pct)) return '—';
  return `${pct.toFixed(digits)}%`;
}

function rankLabel(rank: number): string {
  if (rank === 0) return '1st';
  if (rank === 1) return '2nd';
  return '3rd';
}

function rankAccentColor(rank: number): string {
  if (rank === 0) return 'var(--ql-accent)';
  if (rank === 1) return 'var(--ql-text-secondary)';
  return 'var(--ql-text-muted)';
}

export function DiscoveryView() {
  const {
    activeStrategy,
    draftStrategy,
    activeDataset,
    datasets,
    activeRun,
    activeJob,
    cancelActiveJob,
    compareRunIds,
    discoveryResult,
    registerDatasetInMemory,
    runDiscoveryJob,
    hydrateDiscoveredCandidate,
    saveDiscoveredCandidate,
    resolvedTheme,
    showToast,
  } = useApp();

  const baseStrategy = draftStrategy ?? activeStrategy;
  const baseBps = baseStrategy?.execution.allInBpsPerSide ?? 5;

  // Step 0: Market data & individual-stock universe selection
  const [universeMode, setUniverseMode] = useState<DiscoveryUniverseMode>('us_stocks');
  const [usStocksDs, setUsStocksDs] = useState<Dataset | null>(null);
  const [djiaDs, setDjiaDs] = useState<Dataset | null>(null);
  const [customDs, setCustomDs] = useState<Dataset | null>(null);
  const [customSymbols, setCustomSymbols] = useState<string[]>([]);
  const [customMissing, setCustomMissing] = useState<string[]>([]);
  const [customInput, setCustomInput] = useState<string>(
    'AAPL, MSFT, NVDA, AMZN, GOOGL, JPM, LLY, UNH, XOM, COST, HD, V, MA, AVGO'
  );
  const [loadingUniverse, setLoadingUniverse] = useState<boolean>(false);
  const [universeError, setUniverseError] = useState<string | null>(null);
  const [stockBasketId, setStockBasketId] = useState<string>('all');
  const [showTickerList, setShowTickerList] = useState<boolean>(false);

  // Lazily load the real 120-stock US Large-Cap dataset on mount so Discovery defaults to real individual stocks
  useEffect(() => {
    let cancelled = false;
    if (universeMode === 'us_stocks' && !usStocksDs) {
      setLoadingUniverse(true);
      setUniverseError(null);
      loadUsStocksDataset()
        .then((ds) => {
          if (cancelled) return;
          setUsStocksDs(ds);
          registerDatasetInMemory(ds);
        })
        .catch((err) => {
          if (!cancelled) setUniverseError(err instanceof Error ? err.message : 'Could not load US stock dataset.');
        })
        .finally(() => {
          if (!cancelled) setLoadingUniverse(false);
        });
    } else if (universeMode === 'djia_pit' && !djiaDs) {
      setLoadingUniverse(true);
      setUniverseError(null);
      Promise.all([loadDjiaStockDataset(), loadPitMembership()])
        .then(([{ dataset }]) => {
          if (cancelled) return;
          setDjiaDs(dataset);
          registerDatasetInMemory(dataset);
        })
        .catch((err) => {
          if (!cancelled) setUniverseError(err instanceof Error ? err.message : 'Could not load DJIA PIT stock dataset.');
        })
        .finally(() => {
          if (!cancelled) setLoadingUniverse(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [universeMode, usStocksDs, djiaDs, registerDatasetInMemory]);

  // Resolve active dataset & symbol universe for Discovery
  const selectedDataset = useMemo<Dataset | null>(() => {
    if (universeMode === 'us_stocks') return usStocksDs;
    if (universeMode === 'djia_pit') return djiaDs;
    if (universeMode === 'custom_tickers') return customDs;
    return activeDataset;
  }, [universeMode, usStocksDs, djiaDs, customDs, activeDataset]);

  const selectedSymbols = useMemo<string[]>(() => {
    if (universeMode === 'us_stocks' && usStocksDs) {
      return resolveStockBasketSymbols(usStocksDs, stockBasketId);
    }
    if (universeMode === 'djia_pit' && djiaDs) {
      return Object.values(djiaDs.instruments)
        .filter((i) => i.assetClass === 'equity' && i.tradable && i.bars.length > 0 && !i.sector?.includes('Alias'))
        .map((i) => i.symbol)
        .sort();
    }
    if (universeMode === 'custom_tickers') return customSymbols;
    return baseStrategy?.universe ?? [];
  }, [universeMode, usStocksDs, stockBasketId, djiaDs, customSymbols, baseStrategy]);

  const maxUniverseK = Math.max(1, Math.min(12, selectedSymbols.length || baseStrategy?.universe.length || 7));

  // Pre-run search configuration
  const [candidateCount, setCandidateCount] = useState<number>(1000);
  const [costMode, setCostMode] = useState<'baseline' | '5' | '10' | '20' | '35'>('baseline');
  const [mcPaths, setMcPaths] = useState<number>(500);
  const [seed, setSeed] = useState<number>(2027);
  const [presetId, setPresetId] = useState<DiscoveryPresetId>('balanced');
  const [enabledArchetypes, setEnabledArchetypes] = useState<DiscoveryArchetype[]>(ALL_DISCOVERY_ARCHETYPES);
  const [frequencies, setFrequencies] = useState<ScheduleFrequency[]>([
    'weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual',
  ]);
  const [horizons, setHorizons] = useState<DiscoveryHorizon[]>(['short', 'medium', 'long']);
  const [minHoldings, setMinHoldings] = useState<number>(1);
  const [maxHoldings, setMaxHoldings] = useState<number>(6);
  const [weightings, setWeightings] = useState<WeightingMethod[]>(['equal', 'inverse_vol', 'rank', 'momentum']);
  const [riskMode, setRiskMode] = useState<DiscoveryRiskMode>('auto');
  const [fallbackMode, setFallbackMode] = useState<DiscoveryFallbackMode>('auto');
  const [regimeGateMode, setRegimeGateMode] = useState<DiscoveryRegimeGateMode>('auto');
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  // Post-run inspection & filters
  const [sortBy, setSortBy] = useState<DiscoverySortKey>('balanced');
  const [archetypeFilter, setArchetypeFilter] = useState<'all' | DiscoveryArchetype>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [minTrust, setMinTrust] = useState<number>(0);
  const [maxDdFilter, setMaxDdFilter] = useState<number>(100);
  const [minSharpe, setMinSharpe] = useState<number>(-99);
  const [minMcBeat, setMinMcBeat] = useState<number>(0);
  const [minTrades, setMinTrades] = useState<number>(0);
  const [pageSize, setPageSize] = useState<number>(50);
  const [page, setPage] = useState<number>(0);
  const [xAxisMode, setXAxisMode] = useState<'drawdown' | 'volatility' | 'turnover'>('drawdown');
  const [podiumIndex, setPodiumIndex] = useState<Partial<Record<DiscoveryObjective, number>>>({});
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [hydratingPreview, setHydratingPreview] = useState<boolean>(false);

  const isRunning = Boolean(activeJob && activeJob.label.startsWith('Discovering strategies'));

  const applyPreset = (id: Exclude<DiscoveryPresetId, 'custom'>) => {
    const p = DISCOVERY_PRESETS.find((x) => x.id === id);
    if (!p) return;
    setPresetId(p.id);
    setEnabledArchetypes([...p.archetypes]);
    setFrequencies([...p.frequencies]);
    setHorizons([...p.horizons]);
    setMinHoldings(Math.min(p.minHoldings, maxUniverseK));
    setMaxHoldings(Math.min(p.maxHoldings, maxUniverseK));
    setWeightings([...p.weightings]);
    setRiskMode(p.riskMode);
    setFallbackMode(p.fallbackMode);
    setRegimeGateMode(p.regimeGateMode);
  };

  const toggleArchetype = (id: DiscoveryArchetype) => {
    setPresetId('custom');
    setEnabledArchetypes((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const toggleFreq = (id: ScheduleFrequency) => {
    setPresetId('custom');
    setFrequencies((prev) => {
      if (prev.includes(id)) return prev.length === 1 ? prev : prev.filter((x) => x !== id);
      return [...prev, id];
    });
  };

  const toggleHorizon = (id: DiscoveryHorizon) => {
    setPresetId('custom');
    setHorizons((prev) => {
      if (prev.includes(id)) return prev.length === 1 ? prev : prev.filter((x) => x !== id);
      return [...prev, id];
    });
  };

  const toggleWeight = (id: WeightingMethod) => {
    setPresetId('custom');
    setWeightings((prev) => {
      if (prev.includes(id)) return prev.length === 1 ? prev : prev.filter((x) => x !== id);
      return [...prev, id];
    });
  };

  const handleFetchCustomTickers = async () => {
    const tokens = customInput
      .split(/[\s,;]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (tokens.length === 0) {
      setUniverseError('Enter at least one ticker symbol (e.g., AAPL, MSFT, NVDA).');
      return;
    }
    setLoadingUniverse(true);
    setUniverseError(null);
    setCustomMissing([]);
    try {
      const fetched = await fetchCustomTickersBatch(tokens, HISTORICAL_POOL_START, HISTORICAL_POOL_END);
      if (fetched.loadedCount === 0) {
        setUniverseError(
          `None of those tickers returned data in ${HISTORICAL_POOL_START}–${HISTORICAL_POOL_END}. ${
            fetched.missing[0]?.reason ?? ''
          }`
        );
        return;
      }
      const refDs: Dataset[] = [...datasets];
      if (usStocksDs) refDs.push(usStocksDs);
      if (djiaDs) refDs.push(djiaDs);
      const { dataset, symbols } = buildCustomStockDataset(fetched, refDs);
      setCustomDs(dataset);
      setCustomSymbols(symbols);
      setCustomMissing(fetched.missing.map((m) => m.symbol));
      registerDatasetInMemory(dataset);
      showToast(
        `Loaded ${symbols.length} real stock ticker${symbols.length === 1 ? '' : 's'} from Yahoo Finance (1995–2016).`,
        'success'
      );
    } catch (err) {
      setUniverseError(err instanceof Error ? err.message : 'Failed to fetch tickers from Yahoo Finance.');
    } finally {
      setLoadingUniverse(false);
    }
  };

  const handleRun = async () => {
    if (!baseStrategy) return;
    setPreviewId(null);
    setPodiumIndex({});
    setPage(0);

    let targetDs = selectedDataset;
    let targetSymbols = selectedSymbols;

    if (universeMode === 'us_stocks' && !targetDs) {
      setLoadingUniverse(true);
      try {
        const loaded = await loadUsStocksDataset();
        setUsStocksDs(loaded);
        registerDatasetInMemory(loaded);
        targetDs = loaded;
        targetSymbols = resolveStockBasketSymbols(loaded, stockBasketId);
      } catch (err) {
        setUniverseError(err instanceof Error ? err.message : 'Could not load US stock dataset.');
        setLoadingUniverse(false);
        return;
      } finally {
        setLoadingUniverse(false);
      }
    } else if (universeMode === 'djia_pit' && !targetDs) {
      setLoadingUniverse(true);
      try {
        const { dataset } = await loadDjiaStockDataset();
        setDjiaDs(dataset);
        registerDatasetInMemory(dataset);
        targetDs = dataset;
        targetSymbols = Object.values(dataset.instruments)
          .filter((i) => i.assetClass === 'equity' && i.tradable && i.bars.length > 0 && !i.sector?.includes('Alias'))
          .map((i) => i.symbol)
          .sort();
      } catch (err) {
        setUniverseError(err instanceof Error ? err.message : 'Could not load DJIA PIT stock dataset.');
        setLoadingUniverse(false);
        return;
      } finally {
        setLoadingUniverse(false);
      }
    }

    if (!targetDs || targetSymbols.length === 0) {
      showToast('Load a stock universe or switch to ETFs before running simulations.', 'error');
      return;
    }

    const effectiveMaxK = Math.max(1, Math.min(maxHoldings, targetSymbols.length));
    const effectiveMinK = Math.max(1, Math.min(minHoldings, effectiveMaxK));
    const benchSym = targetDs.instruments['SPY'] ? 'SPY' : baseStrategy.benchmarkSymbol;
    const defSym = targetDs.instruments['SHY']
      ? 'SHY'
      : baseStrategy.defensiveSymbol && targetDs.instruments[baseStrategy.defensiveSymbol]
      ? baseStrategy.defensiveSymbol
      : 'CASH';

    const stratOverride: StrategyDefinition =
      universeMode === 'etfs'
        ? baseStrategy
        : {
            ...baseStrategy,
            id: `disc_base_${universeMode}`,
            name:
              universeMode === 'djia_pit'
                ? 'Dow Jones 30 PIT Stocks'
                : universeMode === 'custom_tickers'
                ? `Custom Stocks (${targetSymbols.length})`
                : `US Stocks · ${STOCK_BASKETS.find((b) => b.id === stockBasketId)?.label ?? 'All'}`,
            universe: targetSymbols,
            benchmarkSymbol: benchSym,
            defensiveSymbol: defSym,
            pitMembership:
              universeMode === 'djia_pit' ? { enabled: true, index: 'DJIA' } : undefined,
            dateRange: {
              start:
                targetDs.meta.startDate > '2005-01-03' && universeMode === 'custom_tickers'
                  ? targetDs.meta.startDate
                  : universeMode === 'djia_pit'
                  ? '1995-01-03'
                  : baseStrategy.dateRange.start || '2005-01-03',
              end: targetDs.meta.endDate || HISTORICAL_POOL_END,
            },
          };

    const costOverride = costMode === 'baseline' ? null : Number(costMode);
    await runDiscoveryJob(
      {
        candidateCount,
        seed,
        costBpsOverride: costOverride,
        includeArchetypes: enabledArchetypes,
        frequencies,
        horizons,
        minHoldings: effectiveMinK,
        maxHoldings: effectiveMaxK,
        weightings,
        riskMode,
        fallbackMode,
        regimeGateMode,
        mcPaths,
      },
      {
        dataset: targetDs,
        strategyOverride: stratOverride,
      }
    );
  };

  const openPreview = async (cand: DiscoveryCandidate) => {
    setPreviewId(cand.id);
    if (!cand.hydrated || !cand.run) {
      setHydratingPreview(true);
      await hydrateDiscoveredCandidate(cand);
      setHydratingPreview(false);
    }
  };

  const filteredSorted = useMemo(() => {
    if (!discoveryResult) return [];
    const q = searchQuery.trim().toLowerCase();
    const pool = discoveryResult.candidates.filter((c) => {
      if (archetypeFilter !== 'all' && c.archetype !== archetypeFilter) return false;
      if (c.trustScore.score < minTrust) return false;
      if (maxDdFilter < 100 && Math.abs(c.metrics.maxDrawdown) * 100 > maxDdFilter) return false;
      if (minSharpe > -90 && (c.metrics.sharpe ?? -99) < minSharpe) return false;
      if (minMcBeat > 0 && (c.metrics.mcBeatBenchPct ?? -1) < minMcBeat) return false;
      if (minTrades > 0 && c.metrics.closedTradeCount < minTrades) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.quickTag.toLowerCase().includes(q) && !DISCOVERY_ARCHETYPES[c.archetype].label.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    return sortDiscoveryCandidates(pool, sortBy);
  }, [discoveryResult, archetypeFilter, minTrust, maxDdFilter, minSharpe, minMcBeat, minTrades, searchQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filteredSorted.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const previewCandidate = useMemo(() => {
    if (!discoveryResult || !previewId) return null;
    return discoveryResult.candidates.find((c) => c.id === previewId) ?? null;
  }, [discoveryResult, previewId]);

  const activePreset = DISCOVERY_PRESETS.find((p) => p.id === presetId);

  const championIdSet = useMemo(() => {
    const s = new Set<string>();
    if (!discoveryResult) return s;
    for (const c of Object.values(discoveryResult.champions)) {
      if (c) s.add(c.id);
    }
    return s;
  }, [discoveryResult]);

  const scatterOption: EChartsOption = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    resolvedTheme;
    const theme = readChartTheme();
    if (!discoveryResult) return {};

    const grouped = new Map<DiscoveryArchetype, DiscoveryCandidate[]>();
    const candidateById = new Map<string, DiscoveryCandidate>();
    for (const c of filteredSorted) {
      candidateById.set(c.id, c);
      const list = grouped.get(c.archetype) ?? [];
      list.push(c);
      grouped.set(c.archetype, list);
    }

    const isDense = filteredSorted.length > 200;

    const series: NonNullable<EChartsOption['series']> = Array.from(grouped.entries()).map(
      ([arch, items]) => ({
        name: DISCOVERY_ARCHETYPES[arch].shortLabel,
        type: 'scatter' as const,
        large: isDense,
        largeThreshold: 250,
        symbolSize: isDense
          ? (val: number[]) => (val[3] === 1 ? 13 : 6.5)
          : (val: number[]) => Math.max(8, Math.min(20, 9 + Math.max(0, val[2] ?? 0) * 8)),
        itemStyle: {
          color: ARCHETYPE_COLORS[arch],
          opacity: isDense ? 0.72 : 0.88,
          borderColor: theme.surface,
          borderWidth: isDense ? 0.5 : 1,
        },
        emphasis: {
          scale: 1.8,
          itemStyle: { borderColor: theme.textMain, borderWidth: 1.5, opacity: 1 },
        },
        data: items.map((c) => {
          const xVal =
            xAxisMode === 'drawdown'
              ? Math.abs(c.metrics.maxDrawdown) * 100
              : xAxisMode === 'volatility'
              ? (c.metrics.volatility ?? 0) * 100
              : Math.min(40, c.metrics.annualTurnover ?? 0);
          const yVal = (c.metrics.cagr ?? 0) * 100;
          return {
            name: c.id,
            value: [
              Number(xVal.toFixed(2)),
              Number(yVal.toFixed(2)),
              c.metrics.sharpe ?? 0,
              championIdSet.has(c.id) ? 1 : 0,
            ],
          };
        }),
      })
    );

    if (discoveryResult.benchmarkCagr !== null && xAxisMode === 'drawdown') {
      series.push({
        name: `${discoveryResult.benchmarkSymbol} (Bench)`,
        type: 'scatter' as const,
        symbol: 'diamond',
        symbolSize: 13,
        z: 10,
        itemStyle: {
          color: theme.textMain,
          borderColor: theme.s1,
          borderWidth: 1.5,
        },
        data: [
          {
            name: '__BENCH__',
            value: [
              Number((Math.abs(discoveryResult.benchmarkMaxDrawdown) * 100).toFixed(2)),
              Number((discoveryResult.benchmarkCagr * 100).toFixed(2)),
              discoveryResult.benchmarkSharpe ?? 0,
              0,
            ],
          },
        ],
      });
    }

    return {
      animation: !isDense,
      animationDuration: 240,
      backgroundColor: 'transparent',
      legend: {
        top: 0,
        left: 0,
        type: 'scroll',
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        textStyle: { color: theme.textSec, fontSize: 10.5 },
        pageIconColor: theme.textSec,
        pageTextStyle: { color: theme.textMuted, fontSize: 10 },
      },
      grid: { left: 54, right: 20, top: 54, bottom: 44 },
      tooltip: {
        trigger: 'item',
        axisPointer: buildCrosshairConfig(theme, false),
        backgroundColor: theme.surface,
        borderColor: theme.border,
        borderWidth: 1,
        textStyle: { color: theme.textMain, fontSize: 11 },
        formatter: (params: unknown) => {
          const item = params as { name?: string };
          if (!item?.name) return '';
          if (item.name === '__BENCH__') {
            return `<div style="font-weight:600;margin-bottom:4px">${escapeTooltipHtml(`${discoveryResult.benchmarkSymbol} Buy & Hold`)}</div>
              <div>CAGR: <b>${escapeTooltipHtml(fmtPct(discoveryResult.benchmarkCagr))}</b> · Sharpe: <b>${escapeTooltipHtml(fmtRatio(discoveryResult.benchmarkSharpe))}</b></div>
              <div>Max DD: <b>${escapeTooltipHtml(fmtPct(discoveryResult.benchmarkMaxDrawdown))}</b></div>`;
          }
          const c = candidateById.get(item.name);
          if (!c) return '';
          return `<div style="max-width:260px">
            <div style="font-weight:600;margin-bottom:2px">${escapeTooltipHtml(c.name)}</div>
            <div style="color:${theme.textMuted};font-size:10px;margin-bottom:6px">${escapeTooltipHtml(DISCOVERY_ARCHETYPES[c.archetype].label)} · click to preview</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 12px;font-family:JetBrains Mono,monospace;font-size:10.5px">
              <span>CAGR</span><span style="text-align:right">${escapeTooltipHtml(fmtPct(c.metrics.cagr))}</span>
              <span>vs Bench</span><span style="text-align:right">${escapeTooltipHtml(fmtPp(c.metrics.cagrDiffPp))}</span>
              <span>Sharpe</span><span style="text-align:right">${escapeTooltipHtml(fmtRatio(c.metrics.sharpe))}</span>
              <span>Sortino</span><span style="text-align:right">${escapeTooltipHtml(fmtRatio(c.metrics.sortino))}</span>
              <span>Max DD</span><span style="text-align:right">${escapeTooltipHtml(fmtPct(c.metrics.maxDrawdown))}</span>
              <span>Turnover</span><span style="text-align:right">${escapeTooltipHtml(fmtRatio(c.metrics.annualTurnover, 1, '×'))}</span>
              <span>t-Stat</span><span style="text-align:right">${escapeTooltipHtml(c.metrics.tStat !== null ? c.metrics.tStat.toFixed(2) : '—')}</span>
              <span>MC vs ${escapeTooltipHtml(discoveryResult.benchmarkSymbol)}</span><span style="text-align:right;font-weight:600">${escapeTooltipHtml(fmtMcPct(c.metrics.mcBeatBenchPct, 1))}</span>
              <span>Trust</span><span style="text-align:right">${escapeTooltipHtml(`${c.trustScore.score}/100 (${c.trustScore.tier})`)}</span>
            </div>
          </div>`;
        },
      },
      xAxis: {
        type: 'value',
        name:
          xAxisMode === 'drawdown'
            ? 'Max Drawdown (%)'
            : xAxisMode === 'volatility'
            ? 'Annualized Volatility (%)'
            : 'Annual Turnover (×, capped at 40)',
        nameLocation: 'middle',
        nameGap: 26,
        nameTextStyle: { color: theme.textMuted, fontSize: 11 },
        axisLine: { lineStyle: { color: theme.border } },
        axisLabel: {
          color: theme.textMuted,
          fontSize: 10.5,
          formatter: xAxisMode === 'turnover' ? '{value}×' : '{value}%',
        },
        splitLine: { lineStyle: { color: theme.gridLine } },
      },
      yAxis: {
        type: 'value',
        name: 'Net CAGR (%)',
        nameGap: 14,
        nameTextStyle: { color: theme.textMuted, fontSize: 10.5, padding: [0, 0, 0, 28] },
        axisLine: { show: false },
        axisLabel: { color: theme.textMuted, fontSize: 10.5, formatter: '{value}%' },
        splitLine: { lineStyle: { color: theme.gridLine } },
      },
      series,
    };
  }, [discoveryResult, filteredSorted, xAxisMode, resolvedTheme, championIdSet]);

  const activeFiltersCount =
    (minTrust > 0 ? 1 : 0) +
    (maxDdFilter < 100 ? 1 : 0) +
    (minSharpe > -90 ? 1 : 0) +
    (minMcBeat > 0 ? 1 : 0) +
    (minTrades > 0 ? 1 : 0) +
    (archetypeFilter !== 'all' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Strategy Discovery</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Simulate ~1,000 distinct rule sets across 12 strategy families, run paired Monte Carlo trials to measure how often each beats {baseStrategy?.benchmarkSymbol ?? 'SPY'}, and verify champions with the full audit engine.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isRunning ? (
            <button type="button" onClick={cancelActiveJob} className="ql-btn ql-btn-sm">
              <Square className="w-3.5 h-3.5" />
              Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRun}
              disabled={loadingUniverse || !baseStrategy || (universeMode === 'custom_tickers' && customSymbols.length === 0) || (universeMode === 'etfs' && (!activeDataset || baseStrategy.universe.length === 0))}
              className="ql-btn ql-btn-primary ql-btn-sm"
            >
              <Play className="w-3.5 h-3.5" />
              Run {candidateCount.toLocaleString()} Simulations
            </button>
          )}
        </div>
      </div>

      {/* Controls panel */}
      <div className="ql-surface rounded-[8px] p-4 space-y-4">
        {/* Step 0: Market Data & Individual Stock Universe */}
        <div className="space-y-2.5 pb-3 border-b border-[var(--ql-border-subtle)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ql-text-muted)]">
              <Building2 className="w-3.5 h-3.5 text-[var(--ql-accent)]" />
              0. Market Data &amp; Universe
            </span>
            <span className="text-[11px] font-mono-id text-[var(--ql-text-secondary)] tabular-nums">
              {loadingUniverse ? (
                <span className="inline-flex items-center gap-1.5 text-[var(--ql-accent)]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Loading real Yahoo Finance data…
                </span>
              ) : selectedDataset ? (
                <>
                  {selectedSymbols.length} {universeMode === 'etfs' ? 'ETFs' : 'stocks'} vs{' '}
                  {selectedDataset.instruments['SPY'] ? 'SPY' : baseStrategy?.benchmarkSymbol} ·{' '}
                  {selectedDataset.meta.startDate.slice(0, 4)}–{selectedDataset.meta.endDate.slice(0, 4)}
                  {universeMode === 'djia_pit' ? ' · PIT DJIA' : ''}
                </>
              ) : (
                'Choose a universe below'
              )}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {([
              { id: 'us_stocks', label: 'US Individual Stocks', hint: '120 real tickers' },
              { id: 'djia_pit', label: 'Dow Jones 30 (PIT)', hint: '1995–2016' },
              { id: 'custom_tickers', label: 'Custom Tickers', hint: 'Live fetch' },
              { id: 'etfs', label: 'Multi-Asset ETFs', hint: `${baseStrategy?.universe.length ?? 7} ETFs` },
            ] as Array<{ id: DiscoveryUniverseMode; label: string; hint: string }>).map((opt) => {
              const active = universeMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setUniverseMode(opt.id);
                    setUniverseError(null);
                  }}
                  aria-pressed={active}
                  className={`px-3 py-1.5 rounded-[6px] text-[12px] border transition-colors inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-[var(--ql-accent-soft)] border-[var(--ql-accent)] text-[var(--ql-accent)] font-medium'
                      : 'bg-[var(--ql-canvas)] border-[var(--ql-border-subtle)] text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)] hover:border-[var(--ql-border)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span className="text-[10px] font-mono-id opacity-75">{opt.hint}</span>
                </button>
              );
            })}
          </div>

          {universeMode === 'us_stocks' && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {STOCK_BASKETS.map((b) => {
                  const active = stockBasketId === b.id;
                  const count = usStocksDs ? resolveStockBasketSymbols(usStocksDs, b.id).length : null;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      title={b.description}
                      onClick={() => setStockBasketId(b.id)}
                      className={`px-2 py-1 rounded-[4px] text-[11px] border transition-colors ${
                        active
                          ? 'bg-[var(--ql-raised)] border-[var(--ql-border)] text-[var(--ql-text)] font-medium'
                          : 'bg-transparent border-[var(--ql-border-subtle)] text-[var(--ql-text-muted)] hover:text-[var(--ql-text)]'
                      }`}
                    >
                      {b.label}
                      {count !== null && <span className="ml-1 font-mono-id text-[10px] opacity-70">{count}</span>}
                    </button>
                  );
                })}
                {selectedSymbols.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowTickerList((v) => !v)}
                    className="ml-auto text-[11px] text-[var(--ql-text-muted)] hover:text-[var(--ql-text)] underline-offset-2 hover:underline"
                  >
                    {showTickerList ? 'Hide tickers' : `View ${selectedSymbols.length} tickers`}
                  </button>
                )}
              </div>
              {showTickerList && selectedSymbols.length > 0 && (
                <div className="rounded-[5px] border border-[var(--ql-border-subtle)] bg-[var(--ql-canvas)] px-2.5 py-2 text-[10.5px] font-mono-id text-[var(--ql-text-secondary)] leading-relaxed">
                  {selectedSymbols.join(', ')}
                </div>
              )}
            </div>
          )}

          {universeMode === 'djia_pit' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ql-text-secondary)]">
              <span>
                Real Yahoo Finance daily data for historical Dow Jones components (1995–2016) with point-in-time index membership gating.
              </span>
              {selectedSymbols.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowTickerList((v) => !v)}
                  className="text-[11px] text-[var(--ql-text-muted)] hover:text-[var(--ql-text)] underline-offset-2 hover:underline shrink-0"
                >
                  {showTickerList ? 'Hide tickers' : `View ${selectedSymbols.length} tickers`}
                </button>
              )}
              {showTickerList && selectedSymbols.length > 0 && (
                <div className="w-full rounded-[5px] border border-[var(--ql-border-subtle)] bg-[var(--ql-canvas)] px-2.5 py-2 text-[10.5px] font-mono-id text-[var(--ql-text-secondary)] leading-relaxed">
                  {selectedSymbols.join(', ')}
                </div>
              )}
            </div>
          )}

          {universeMode === 'custom_tickers' && (
            <div className="space-y-1.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  aria-label="Custom stock ticker symbols"
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleFetchCustomTickers();
                  }}
                  placeholder="AAPL, MSFT, NVDA, AMZN, GOOGL, JPM, LLY, XOM, COST..."
                  className="flex-1 rounded-[6px] px-2.5 py-1.5 text-[12px] font-mono-id bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)]"
                />
                <button
                  type="button"
                  onClick={handleFetchCustomTickers}
                  disabled={loadingUniverse}
                  className="ql-btn ql-btn-sm shrink-0"
                >
                  {loadingUniverse ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  Fetch Real Data
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[var(--ql-text-muted)]">
                <span>
                  Fetches real split-adjusted daily bars, dividends &amp; splits from Yahoo Finance ({HISTORICAL_POOL_START} → {HISTORICAL_POOL_END}). SPY &amp; SHY attached automatically.
                </span>
                {customSymbols.length > 0 && (
                  <span className="font-mono-id text-[var(--ql-positive)]">
                    Loaded: {customSymbols.join(', ')}
                    {customMissing.length > 0 ? ` · Missing: ${customMissing.join(', ')}` : ''}
                  </span>
                )}
              </div>
            </div>
          )}

          {universeError && (
            <div className="rounded-[5px] border border-[var(--ql-negative)]/40 bg-[var(--ql-negative)]/10 px-2.5 py-1.5 text-[11px] text-[var(--ql-negative)]">
              {universeError}
            </div>
          )}
        </div>

        {/* Top bar: Count, Cost, Seed, Universe */}
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="disc-count" className="block text-[11px] font-medium text-[var(--ql-text-muted)] mb-1">
              Simulations
            </label>
            <select
              id="disc-count"
              value={candidateCount}
              onChange={(e) => setCandidateCount(Number(e.target.value))}
              className="rounded-[6px] px-2.5 py-1.5 text-[12px] bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
            >
              {[250, 500, 1000, 1500, 2500].map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString()} strategies
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="disc-cost" className="block text-[11px] font-medium text-[var(--ql-text-muted)] mb-1">
              Cost stress
            </label>
            <select
              id="disc-cost"
              value={costMode}
              onChange={(e) => setCostMode(e.target.value as typeof costMode)}
              className="rounded-[6px] px-2.5 py-1.5 text-[12px] bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
            >
              <option value="baseline">Baseline ({baseBps} bp/side)</option>
              <option value="5">5 bp/side (Retail)</option>
              <option value="10">10 bp/side (Conservative)</option>
              <option value="20">20 bp/side (Harsh)</option>
              <option value="35">35 bp/side (Extreme)</option>
            </select>
          </div>

          <div>
            <label htmlFor="disc-mc" className="block text-[11px] font-medium text-[var(--ql-text-muted)] mb-1">
              Monte Carlo / strategy
            </label>
            <select
              id="disc-mc"
              value={mcPaths}
              onChange={(e) => setMcPaths(Number(e.target.value))}
              className="rounded-[6px] px-2.5 py-1.5 text-[12px] bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
            >
              <option value={250}>250 paths × 10Y</option>
              <option value={500}>500 paths × 10Y</option>
              <option value={1000}>1,000 paths × 10Y</option>
            </select>
          </div>

          <div>
            <label htmlFor="disc-seed" className="block text-[11px] font-medium text-[var(--ql-text-muted)] mb-1">
              Seed (reproducible)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="disc-seed"
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 1)}
                className="w-[86px] rounded-[6px] px-2.5 py-1.5 text-[12px] bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id tabular-nums"
              />
              <button
                type="button"
                onClick={() => setSeed((s) => ((s * 1664525 + 1013904223) >>> 0) % 99999)}
                className="ql-btn ql-btn-xs"
                title="Generate new seed"
              >
                <RefreshCw className="w-3 h-3" />
                Shuffle
              </button>
            </div>
          </div>

          <div className="ml-auto text-right text-[11px] text-[var(--ql-text-muted)] leading-snug">
            <div>
              Active pool:{' '}
              <span className="font-mono-id text-[var(--ql-text-secondary)]">
                {selectedSymbols.length} {universeMode === 'etfs' ? 'ETFs' : 'stocks'} vs{' '}
                {selectedDataset?.instruments['SPY'] ? 'SPY' : baseStrategy?.benchmarkSymbol ?? 'SPY'}
              </span>
            </div>
            {selectedDataset && (
              <div className="font-mono-id text-[var(--ql-text-secondary)]">
                {universeMode === 'djia_pit'
                  ? '1995–2016 · PIT DJIA'
                  : `${baseStrategy?.dateRange.start.slice(0, 4) ?? selectedDataset.meta.startDate.slice(0, 4)}–${selectedDataset.meta.endDate.slice(0, 4)}`}
              </div>
            )}
          </div>
        </div>

        {/* Step 1: Goal Presets */}
        <div className="pt-3 border-t border-[var(--ql-border-subtle)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ql-text-muted)]">
              1. Pick a Search Goal
            </span>
            <span className="text-[11px] text-[var(--ql-text-secondary)]">
              {activePreset ? activePreset.summary : 'Custom mix of strategy families and constraints.'}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DISCOVERY_PRESETS.map((p) => {
              const active = presetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`px-3 py-1.5 rounded-[6px] text-[12px] border transition-colors ${
                    active
                      ? 'bg-[var(--ql-accent-soft)] border-[var(--ql-accent)] text-[var(--ql-accent)] font-medium'
                      : 'bg-[var(--ql-canvas)] border-[var(--ql-border-subtle)] text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)] hover:border-[var(--ql-border)]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
            {presetId === 'custom' && (
              <span className="px-3 py-1.5 rounded-[6px] text-[12px] border bg-[var(--ql-raised)] border-[var(--ql-border)] text-[var(--ql-text)] font-medium">
                Custom
              </span>
            )}
          </div>
        </div>

        {/* Step 2: 12 Intuitive Strategy Family Cards */}
        <div className="pt-3 border-t border-[var(--ql-border-subtle)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ql-text-muted)]">
                2. Strategy Families
              </span>
              <span className="text-[11px] font-mono-id text-[var(--ql-text-secondary)]">
                {enabledArchetypes.length} / {ALL_DISCOVERY_ARCHETYPES.length} active
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setPresetId('custom');
                  setEnabledArchetypes([...ALL_DISCOVERY_ARCHETYPES]);
                }}
                className="text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)]"
              >
                All 12
              </button>
              <span className="text-[var(--ql-border)]">·</span>
              <button
                type="button"
                onClick={() => {
                  setPresetId('custom');
                  setEnabledArchetypes(ALL_DISCOVERY_ARCHETYPES.filter((id) => DISCOVERY_ARCHETYPES[id].category === 'Growth'));
                }}
                className="text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)]"
              >
                Growth
              </button>
              <span className="text-[var(--ql-border)]">·</span>
              <button
                type="button"
                onClick={() => {
                  setPresetId('custom');
                  setEnabledArchetypes(ALL_DISCOVERY_ARCHETYPES.filter((id) => DISCOVERY_ARCHETYPES[id].category === 'Defensive'));
                }}
                className="text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)]"
              >
                Defensive
              </button>
              <span className="text-[var(--ql-border)]">·</span>
              <button
                type="button"
                onClick={() => {
                  setPresetId('custom');
                  setEnabledArchetypes(ALL_DISCOVERY_ARCHETYPES.filter((id) => DISCOVERY_ARCHETYPES[id].category === 'Tactical'));
                }}
                className="text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)]"
              >
                Tactical
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2">
            {ALL_DISCOVERY_ARCHETYPES.map((id) => {
              const active = enabledArchetypes.includes(id);
              const meta = DISCOVERY_ARCHETYPES[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleArchetype(id)}
                  aria-pressed={active}
                  className={`text-left rounded-[6px] px-2.5 py-2 border transition-colors ${
                    active
                      ? 'bg-[var(--ql-raised)] border-[var(--ql-border)] text-[var(--ql-text)]'
                      : 'bg-transparent border-[var(--ql-border-subtle)] text-[var(--ql-text-muted)] opacity-55 hover:opacity-90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: ARCHETYPE_COLORS[id] }}
                      />
                      <span className="truncate">{meta.label}</span>
                    </span>
                    <span className="text-[9.5px] uppercase tracking-wider text-[var(--ql-text-muted)] shrink-0">
                      {meta.category}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[var(--ql-text-muted)] leading-snug mt-0.5 line-clamp-2">
                    {meta.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3: Collapsible Search Options */}
        <div className="pt-3 border-t border-[var(--ql-border-subtle)]">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
            className="w-full flex items-center justify-between gap-2 text-left text-[11.5px] text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)]"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[11px] text-[var(--ql-text-muted)]">
              <Sliders className="w-3.5 h-3.5 text-[var(--ql-accent)]" />
              3. Rules &amp; Search Options
            </span>
            <span className="inline-flex items-center gap-2 text-[11px] text-[var(--ql-text-muted)] font-mono-id">
              <span>
                Top {minHoldings}–{maxHoldings} · {frequencies.length} cadences · {horizons.join('/')} · stops: {riskMode.replace('_', ' ')}
              </span>
              {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </button>

          {showAdvanced && (
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 pt-3 border-t border-[var(--ql-border-subtle)]">
              {/* Rebalance cadence */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[var(--ql-text-muted)]">Rebalance cadence</div>
                <div className="flex flex-wrap gap-1">
                  {FREQ_OPTIONS.map((f) => {
                    const active = frequencies.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => toggleFreq(f.id)}
                        className={`px-2 py-1 rounded-[4px] text-[11px] border ${
                          active
                            ? 'bg-[var(--ql-raised)] border-[var(--ql-border)] text-[var(--ql-text)] font-medium'
                            : 'bg-transparent border-[var(--ql-border-subtle)] text-[var(--ql-text-muted)] opacity-60 hover:opacity-100'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Lookback horizons */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[var(--ql-text-muted)]">Lookback horizons</div>
                <div className="flex flex-wrap gap-1.5">
                  {HORIZON_OPTIONS.map((h) => {
                    const active = horizons.includes(h.id);
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => toggleHorizon(h.id)}
                        className={`px-2.5 py-1 rounded-[4px] text-[11px] border ${
                          active
                            ? 'bg-[var(--ql-raised)] border-[var(--ql-border)] text-[var(--ql-text)] font-medium'
                            : 'bg-transparent border-[var(--ql-border-subtle)] text-[var(--ql-text-muted)] opacity-60 hover:opacity-100'
                        }`}
                      >
                        {h.label} <span className="text-[10px] text-[var(--ql-text-muted)] font-mono-id">({h.hint})</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Weighting methods */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[var(--ql-text-muted)]">Position weighting</div>
                <div className="flex flex-wrap gap-1">
                  {WEIGHT_OPTIONS.map((w) => {
                    const active = weightings.includes(w.id);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => toggleWeight(w.id)}
                        className={`px-2 py-1 rounded-[4px] text-[11px] border ${
                          active
                            ? 'bg-[var(--ql-raised)] border-[var(--ql-border)] text-[var(--ql-text)] font-medium'
                            : 'bg-transparent border-[var(--ql-border-subtle)] text-[var(--ql-text-muted)] opacity-60 hover:opacity-100'
                        }`}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Holdings range */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[var(--ql-text-muted)]">Holdings concentration</div>
                <div className="flex items-center gap-2 text-[12px]">
                  <select
                    aria-label="Minimum holdings"
                    value={minHoldings}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setPresetId('custom');
                      setMinHoldings(v);
                      if (v > maxHoldings) setMaxHoldings(v);
                    }}
                    className="rounded-[5px] px-2 py-1 bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
                  >
                    {Array.from({ length: maxUniverseK }, (_, i) => i + 1).map((k) => (
                      <option key={k} value={k}>Min Top {k}</option>
                    ))}
                  </select>
                  <span className="text-[var(--ql-text-muted)]">to</span>
                  <select
                    aria-label="Maximum holdings"
                    value={maxHoldings}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setPresetId('custom');
                      setMaxHoldings(v);
                      if (v < minHoldings) setMinHoldings(v);
                    }}
                    className="rounded-[5px] px-2 py-1 bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
                  >
                    {Array.from({ length: maxUniverseK }, (_, i) => i + 1).map((k) => (
                      <option key={k} value={k}>Max Top {k}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Risk protection */}
              <div className="space-y-1.5">
                <label htmlFor="disc-risk-mode" className="block text-[11px] font-medium text-[var(--ql-text-muted)]">
                  Risk stops &amp; protection
                </label>
                <select
                  id="disc-risk-mode"
                  value={riskMode}
                  onChange={(e) => {
                    setPresetId('custom');
                    setRiskMode(e.target.value as DiscoveryRiskMode);
                  }}
                  className="w-full rounded-[5px] px-2 py-1.5 text-[11.5px] bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)]"
                >
                  <option value="auto">Auto per family</option>
                  <option value="none">No stops (pure signals)</option>
                  <option value="trailing_stops">Force trailing stops (8–18%)</option>
                  <option value="stop_loss">Force hard stop-loss (6–15%)</option>
                  <option value="all_stops">Stops + max-DD cash switch</option>
                </select>
              </div>

              {/* Fallback & Regime */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <label htmlFor="disc-fallback" className="block text-[11px] font-medium text-[var(--ql-text-muted)]">
                    Defensive fallback
                  </label>
                  <select
                    id="disc-fallback"
                    value={fallbackMode}
                    onChange={(e) => {
                      setPresetId('custom');
                      setFallbackMode(e.target.value as DiscoveryFallbackMode);
                    }}
                    className="w-full rounded-[5px] px-2 py-1.5 text-[11.5px] bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)]"
                  >
                    <option value="auto">Auto mix</option>
                    <option value="defensive">Defensive asset</option>
                    <option value="cash">Hold cash</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="disc-regime" className="block text-[11px] font-medium text-[var(--ql-text-muted)]">
                    Regime gate
                  </label>
                  <select
                    id="disc-regime"
                    value={regimeGateMode}
                    onChange={(e) => {
                      setPresetId('custom');
                      setRegimeGateMode(e.target.value as DiscoveryRegimeGateMode);
                    }}
                    className="w-full rounded-[5px] px-2 py-1.5 text-[11.5px] bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)]"
                  >
                    <option value="auto">Auto per family</option>
                    <option value="none">No regime gate</option>
                    <option value="bench_sma200">Bench &gt; SMA200</option>
                    <option value="pos_return">6M ret &gt; 0%</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Live progress bar */}
        {isRunning && activeJob && (
          <div className="pt-2 space-y-1 border-t border-[var(--ql-border-subtle)]">
            <div className="flex items-center justify-between text-[11px] text-[var(--ql-text-secondary)]">
              <span className="truncate">{activeJob.stage}</span>
              <span className="font-mono-id tabular-nums shrink-0">{activeJob.pct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--ql-raised)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--ql-accent)] transition-all duration-150"
                style={{ width: `${activeJob.pct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Multiple-testing & survivorship honesty notes */}
      <div className="px-3 py-2 rounded-[6px] border border-[var(--ql-border-subtle)] bg-[var(--ql-canvas)] text-[11.5px] text-[var(--ql-text-secondary)] flex flex-wrap items-center justify-between gap-2">
        <span className="space-x-1">
          <strong className="text-[var(--ql-caution)] font-medium">Multiple-testing warning:</strong>
          <span>
            Searching {(discoveryResult?.candidates.length ?? candidateCount).toLocaleString()} strategies almost guarantees lucky winners. Demand a strong <strong className="text-[var(--ql-text)] font-medium">t-stat (≥ 3.0)</strong>, cost resilience, and high <strong className="text-[var(--ql-text)] font-medium">Trust Score</strong>.
          </span>
          {universeMode !== 'etfs' && (
            <span className="text-[var(--ql-text-muted)]">
              {' '}· <strong className="text-[var(--ql-caution)] font-medium">Survivorship note:</strong> individual stock panels exclude delisted/bankrupt firms from 1995–2016.
            </span>
          )}
        </span>
        {discoveryResult && (
          <span className="font-mono-id text-[11px] text-[var(--ql-text-muted)] shrink-0 tabular-nums">
            {discoveryResult.datasetName} · {discoveryResult.candidates.length.toLocaleString()} sims · {(discoveryResult.elapsedMs / 1000).toFixed(1)}s
          </span>
        )}
      </div>

      {/* Empty state */}
      {!discoveryResult && !isRunning && (
        <div className="ql-surface rounded-[8px] p-8 text-center space-y-4">
          <div className="w-10 h-10 rounded-[8px] bg-[var(--ql-raised)] border border-[var(--ql-border)] flex items-center justify-center mx-auto">
            <Compass className="w-5 h-5 text-[var(--ql-accent)]" />
          </div>
          <div className="max-w-lg mx-auto space-y-1.5">
            <h2 className="text-[16px] font-semibold text-[var(--ql-text)]">
              Ready to run {candidateCount.toLocaleString()} strategy simulations
            </h2>
            <p className="text-[13px] text-[var(--ql-text-secondary)]">
              Choose an individual stock universe (120 US large-caps, Dow Jones 30 PIT, or fetch your own tickers) and toggle any of the 12 strategy families above. Every candidate runs through our vectorized daily engine and paired Monte Carlo trials.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-3xl mx-auto pt-1">
            {OBJECTIVE_CARDS.map(({ id, label, subtitle, Icon }) => (
              <div key={id} className="rounded-[6px] border border-[var(--ql-border-subtle)] bg-[var(--ql-canvas)] p-2.5 text-left">
                <Icon className="w-3.5 h-3.5 text-[var(--ql-accent)] mb-1.5" />
                <div className="text-[11.5px] font-medium text-[var(--ql-text)]">{label}</div>
                <div className="text-[10.5px] text-[var(--ql-text-muted)]">{subtitle}</div>
              </div>
            ))}
          </div>
          <div>
            <button
              type="button"
              onClick={handleRun}
              disabled={loadingUniverse || !baseStrategy || (universeMode === 'custom_tickers' && customSymbols.length === 0) || (universeMode === 'etfs' && (!activeDataset || baseStrategy.universe.length === 0))}
              className="ql-btn ql-btn-primary"
            >
              <Play className="w-4 h-4" />
              Start {candidateCount.toLocaleString()}-Strategy Discovery
            </button>
          </div>
        </div>
      )}

      {/* Results */}
      {discoveryResult && (
        <>
          {/* Batch summary strip */}
          <div className="ql-surface rounded-[8px] p-3.5 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-[11px]">
              <div>
                <div className="text-[var(--ql-text-muted)]">Simulated</div>
                <div className="text-[16px] font-semibold font-mono-id tabular-nums text-[var(--ql-text)]">
                  {discoveryResult.candidates.length.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[var(--ql-text-muted)]">Median CAGR</div>
                <div className="text-[16px] font-semibold font-mono-id tabular-nums text-[var(--ql-text)]">
                  {fmtPct(discoveryResult.stats.medianCagr, 1)}
                </div>
              </div>
              <div>
                <div className="text-[var(--ql-text-muted)]">Median Sharpe</div>
                <div className="text-[16px] font-semibold font-mono-id tabular-nums text-[var(--ql-text)]">
                  {fmtRatio(discoveryResult.stats.medianSharpe)}
                </div>
              </div>
              <div>
                <div className="text-[var(--ql-text-muted)]">Beat {discoveryResult.benchmarkSymbol}</div>
                <div className="text-[16px] font-semibold font-mono-id tabular-nums text-[var(--ql-text)]">
                  {discoveryResult.stats.pctBeatBench.toFixed(0)}%
                </div>
              </div>
              <div title={`${discoveryResult.mcPaths.toLocaleString()} paired stationary block-bootstrap paths (${discoveryResult.mcBlockMonths}-mo blocks, ${discoveryResult.mcHorizonYears}Y horizon) per strategy`}>
                <div className="text-[var(--ql-text-muted)]">Median MC vs {discoveryResult.benchmarkSymbol}</div>
                <div
                  className="text-[16px] font-semibold font-mono-id tabular-nums"
                  style={{ color: mcBeatColor(discoveryResult.stats.medianMcBeatBenchPct) }}
                >
                  {fmtMcPct(discoveryResult.stats.medianMcBeatBenchPct, 0)}
                </div>
              </div>
              <div>
                <div className="text-[var(--ql-text-muted)]">Top Trust Score</div>
                <div
                  className="text-[16px] font-semibold font-mono-id tabular-nums"
                  style={{ color: trustColorForTier(discoveryResult.champions.trust?.trustScore.tier ?? 'Weak') }}
                >
                  {discoveryResult.stats.bestTrustScore}/100
                </div>
              </div>
            </div>

            {/* Family share in Top 50 Balanced */}
            <div className="pt-2.5 border-t border-[var(--ql-border-subtle)] space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] text-[var(--ql-text-muted)]">
                <span>Strategy family share inside the Top 50 (Balanced)</span>
                <span className="font-mono-id">click any segment to filter</span>
              </div>
              <div className="flex h-2 w-full rounded-full overflow-hidden bg-[var(--ql-raised)]">
                {discoveryResult.stats.familyCounts
                  .filter((f) => f.top50Count > 0)
                  .map((f) => (
                    <button
                      key={f.archetype}
                      type="button"
                      title={`${DISCOVERY_ARCHETYPES[f.archetype].label}: ${f.top50Count}/50 in top tier`}
                      onClick={() => {
                        setArchetypeFilter((prev) => (prev === f.archetype ? 'all' : f.archetype));
                        setPage(0);
                      }}
                      style={{
                        width: `${(f.top50Count / 50) * 100}%`,
                        backgroundColor: ARCHETYPE_COLORS[f.archetype],
                      }}
                      className="h-full hover:opacity-80 transition-opacity"
                    />
                  ))}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-[var(--ql-text-secondary)]">
                {discoveryResult.stats.familyCounts
                  .filter((f) => f.top50Count > 0)
                  .slice(0, 6)
                  .map((f) => (
                    <button
                      key={f.archetype}
                      type="button"
                      onClick={() => {
                        setArchetypeFilter((prev) => (prev === f.archetype ? 'all' : f.archetype));
                        setPage(0);
                      }}
                      className="inline-flex items-center gap-1 hover:text-[var(--ql-text)]"
                    >
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: ARCHETYPE_COLORS[f.archetype] }} />
                      <span>{DISCOVERY_ARCHETYPES[f.archetype].shortLabel}</span>
                      <span className="font-mono-id text-[var(--ql-text-muted)]">{f.top50Count}</span>
                    </button>
                  ))}
              </div>
            </div>
          </div>

          {/* 8 Objective Champions — stacked 1st / 2nd / 3rd place slideshow decks */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[14px] font-semibold tracking-normal text-[var(--ql-text)]">
                Suggested Champions by Objective
              </h2>
              <span className="text-[11px] text-[var(--ql-text-muted)]">
                1st–3rd place decks across {discoveryResult.candidates.length.toLocaleString()} runs · click tabs behind any card to browse
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-3.5">
              {OBJECTIVE_CARDS.map(({ id, label, subtitle, Icon, headline }) => {
                const rawPodium = discoveryResult.podiums?.[id];
                const fallbackChamp = discoveryResult.champions[id];
                const slides =
                  rawPodium && rawPodium.length > 0
                    ? rawPodium
                    : fallbackChamp
                    ? [fallbackChamp]
                    : [];
                if (slides.length === 0) return null;

                const activeIdx = Math.min(podiumIndex[id] ?? 0, slides.length - 1);
                const cand = slides[activeIdx];
                const arch = DISCOVERY_ARCHETYPES[cand.archetype];
                const isPreviewing = previewId === cand.id;
                const trustCol = trustColorForTier(cand.trustScore.tier);
                const mcPct = cand.metrics.mcBeatBenchPct;
                const mcCol = mcBeatColor(mcPct);
                const mcWins =
                  mcPct !== null && Number.isFinite(mcPct) && discoveryResult.mcPaths > 0
                    ? Math.round((mcPct / 100) * discoveryResult.mcPaths)
                    : null;

                const back1Idx = slides.length >= 2 ? (activeIdx + 1) % slides.length : null;
                const back2Idx = slides.length >= 3 ? (activeIdx + 2) % slides.length : null;
                const back1 = back1Idx !== null ? slides[back1Idx] : null;
                const back2 = back2Idx !== null ? slides[back2Idx] : null;

                const goToSlide = (nextIdx: number) => {
                  const wrapped = ((nextIdx % slides.length) + slides.length) % slides.length;
                  setPodiumIndex((prev) => ({ ...prev, [id]: wrapped }));
                };

                const stepSlide = (delta: number) => {
                  setPodiumIndex((prev) => {
                    const cur = Math.min(prev[id] ?? 0, slides.length - 1);
                    const wrapped = ((cur + delta) % slides.length + slides.length) % slides.length;
                    return { ...prev, [id]: wrapped };
                  });
                };

                // Reserve crisp bottom room for the peeking back-card tabs
                const deckPadBottom = back2 ? 'pb-[46px]' : back1 ? 'pb-[24px]' : '';

                return (
                  <div key={id} className={`relative ${deckPadBottom} pr-1.5`}>
                    {/* Furthest peeking tab (next + 2) */}
                    {back2 && back2Idx !== null && (
                      <button
                        type="button"
                        onClick={() => goToSlide(back2Idx)}
                        title={`Switch to #${back2Idx + 1} (${rankLabel(back2Idx)}): ${back2.name}`}
                        className="group absolute left-3 right-0 bottom-0 top-3 rounded-[8px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] flex flex-col justify-end px-2.5 pb-[3px] text-left transition-colors hover:border-[var(--ql-accent)] hover:bg-[var(--ql-raised)] cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-[9.5px] leading-[16px] tabular-nums">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono-id font-semibold shrink-0" style={{ color: rankAccentColor(back2Idx) }}>
                              #{back2Idx + 1}
                            </span>
                            <span className="text-[var(--ql-text-muted)] group-hover:text-[var(--ql-text)] truncate transition-colors">
                              {back2.name}
                            </span>
                          </div>
                          <span
                            className="font-mono-id font-semibold shrink-0"
                            style={{ color: mcBeatColor(back2.metrics.mcBeatBenchPct) }}
                          >
                            {fmtMcPct(back2.metrics.mcBeatBenchPct, 1)} MC
                          </span>
                        </div>
                      </button>
                    )}

                    {/* Middle peeking tab (next + 1) */}
                    {back1 && back1Idx !== null && (
                      <button
                        type="button"
                        onClick={() => goToSlide(back1Idx)}
                        title={`Switch to #${back1Idx + 1} (${rankLabel(back1Idx)}): ${back1.name}`}
                        className={`group absolute left-1.5 right-[3px] ${
                          back2 ? 'bottom-[22px]' : 'bottom-0'
                        } top-1.5 rounded-[8px] border border-[var(--ql-border)] bg-[var(--ql-raised)] flex flex-col justify-end px-2.5 pb-[3px] text-left transition-colors hover:border-[var(--ql-accent)] cursor-pointer`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[9.5px] leading-[16px] tabular-nums">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono-id font-semibold shrink-0" style={{ color: rankAccentColor(back1Idx) }}>
                              #{back1Idx + 1}
                            </span>
                            <span className="text-[var(--ql-text-secondary)] group-hover:text-[var(--ql-text)] truncate transition-colors">
                              {back1.name}
                            </span>
                          </div>
                          <span
                            className="font-mono-id font-semibold shrink-0"
                            style={{ color: mcBeatColor(back1.metrics.mcBeatBenchPct) }}
                          >
                            {fmtMcPct(back1.metrics.mcBeatBenchPct, 1)} MC
                          </span>
                        </div>
                      </button>
                    )}

                    {/* Active foreground card */}
                    <div
                      className={`relative z-10 ql-surface rounded-[8px] p-3 flex flex-col gap-2.5 shadow-sm transition-colors ${
                        isPreviewing ? 'border-[var(--ql-accent)]' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-[10.5px] font-medium uppercase tracking-wider text-[var(--ql-text-muted)]">
                            <Icon className="w-3 h-3 text-[var(--ql-accent)] shrink-0" />
                            <span className="truncate">{label}</span>
                          </div>
                          <div className="text-[10px] text-[var(--ql-text-muted)] mt-0.5 truncate">{subtitle}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div
                            className="text-[17px] font-semibold font-mono-id tabular-nums leading-none"
                            style={{ color: id === 'trust' ? trustCol : 'var(--ql-text)' }}
                          >
                            {headline(cand)}
                          </div>
                        </div>
                      </div>

                      {/* Strategy title + rank switcher */}
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openPreview(cand)}
                          className="text-left group min-w-0 flex-1"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="text-[10px] font-mono-id font-bold shrink-0"
                              style={{ color: rankAccentColor(activeIdx) }}
                            >
                              #{activeIdx + 1}
                            </span>
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: ARCHETYPE_COLORS[cand.archetype] }}
                            />
                            <span className="text-[11.5px] font-semibold text-[var(--ql-text)] group-hover:text-[var(--ql-accent)] transition-colors truncate">
                              {cand.name}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono-id text-[var(--ql-text-muted)] truncate mt-0.5">
                            {arch.shortLabel} · {cand.quickTag}
                          </div>
                        </button>

                        {slides.length > 1 && (
                          <div className="flex items-center gap-0.5 shrink-0 pt-0.5" role="group" aria-label={`${label} podium navigation`}>
                            <button
                              type="button"
                              onClick={() => stepSlide(-1)}
                              aria-label={`Previous ${label} place`}
                              className="p-0.5 rounded-[4px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)] hover:border-[var(--ql-accent)] transition-colors"
                            >
                              <ChevronLeft className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => stepSlide(1)}
                              aria-label={`Next ${label} place`}
                              className="p-0.5 rounded-[4px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)] hover:border-[var(--ql-accent)] transition-colors"
                            >
                              <ChevronRight className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Featured Monte Carlo Beat-Benchmark strip */}
                      <div
                        className="rounded-[6px] border border-[var(--ql-border-subtle)] bg-[var(--ql-canvas)] px-2.5 py-2 space-y-1.5"
                        title={`Paired ${discoveryResult.mcHorizonYears}Y stationary block bootstrap (${discoveryResult.mcBlockMonths}-mo blocks, ${discoveryResult.mcPaths.toLocaleString()} runs) vs ${discoveryResult.benchmarkSymbol}`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[9.5px] font-medium uppercase tracking-wider text-[var(--ql-text-muted)]">
                            Beats {discoveryResult.benchmarkSymbol} in MC
                          </span>
                          <div className="flex items-baseline gap-1.5 tabular-nums shrink-0">
                            <span
                              className="text-[14px] font-bold font-mono-id leading-none"
                              style={{ color: mcCol }}
                            >
                              {fmtMcPct(mcPct, 1)}
                            </span>
                            {mcWins !== null && (
                              <span className="text-[9.5px] font-mono-id text-[var(--ql-text-muted)]">
                                {mcWins}/{discoveryResult.mcPaths}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--ql-raised)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.max(0, Math.min(100, mcPct ?? 0))}%`,
                              backgroundColor: mcCol,
                            }}
                          />
                        </div>
                      </div>

                      {/* Core metric readout */}
                      <div className="grid grid-cols-4 gap-1 pt-1 border-t border-[var(--ql-border-subtle)] text-[10px] tabular-nums">
                        <div>
                          <div className="text-[var(--ql-text-muted)]">CAGR</div>
                          <div className="font-mono-id font-medium text-[var(--ql-text)]">{fmtPct(cand.metrics.cagr, 1)}</div>
                        </div>
                        <div>
                          <div className="text-[var(--ql-text-muted)]">Sharpe</div>
                          <div className="font-mono-id font-medium text-[var(--ql-text)]">{fmtRatio(cand.metrics.sharpe)}</div>
                        </div>
                        <div>
                          <div className="text-[var(--ql-text-muted)]">Max DD</div>
                          <div className="font-mono-id font-medium text-[var(--ql-text)]">{fmtPct(cand.metrics.maxDrawdown, 0)}</div>
                        </div>
                        <div>
                          <div className="text-[var(--ql-text-muted)]">Trust</div>
                          <div className="font-mono-id font-semibold" style={{ color: trustCol }}>
                            {cand.trustScore.score}
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => openPreview(cand)} className="ql-btn ql-btn-xs">
                            Preview
                          </button>
                          <button type="button" onClick={() => saveDiscoveredCandidate(cand, 'compare')} className="ql-btn ql-btn-xs">
                            Compare
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10.5px]">
                          <button
                            type="button"
                            onClick={() => saveDiscoveredCandidate(cand, 'trust')}
                            className="text-[var(--ql-accent)] hover:underline inline-flex items-center gap-0.5 font-medium"
                          >
                            Trust
                            <ArrowUpRight className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => saveDiscoveredCandidate(cand, 'builder')}
                            className="text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)]"
                            title="Open in Strategy Builder"
                          >
                            Build
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Risk–Return Frontier Scatter */}
          <div className="ql-surface rounded-[8px] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold tracking-normal text-[var(--ql-text)]">
                  Risk–Return Frontier ({filteredSorted.length.toLocaleString()} plotted)
                </h2>
                <p className="text-[11.5px] text-[var(--ql-text-muted)]">
                  Upper-left strategies delivered higher return with lower risk. Hover any dot for details; click to verify &amp; preview rules.
                </p>
              </div>
              <div className="inline-flex rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] p-0.5 text-[11px]">
                {([
                  ['drawdown', 'vs Max DD'],
                  ['volatility', 'vs Volatility'],
                  ['turnover', 'vs Turnover'],
                ] as const).map(([mode, lbl]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setXAxisMode(mode)}
                    className={`px-2.5 py-1 rounded-[4px] transition-colors ${
                      xAxisMode === mode
                        ? 'bg-[var(--ql-raised)] text-[var(--ql-text)] font-medium'
                        : 'text-[var(--ql-text-muted)] hover:text-[var(--ql-text)]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <EChartBox
              option={scatterOption}
              height={340}
              testId="discovery-scatter"
              onClickPoint={(params) => {
                const name = (params as { name?: string }).name;
                if (!name || name === '__BENCH__') return;
                const cand = discoveryResult.candidates.find((c) => c.id === name);
                if (cand) openPreview(cand);
              }}
            />
          </div>

          {/* Filterable, Paginated Ranked Leaderboard */}
          <div className="ql-surface rounded-[8px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--ql-border)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14px] font-semibold tracking-normal text-[var(--ql-text)]">
                    All Simulated Strategies ({filteredSorted.length.toLocaleString()} match{filteredSorted.length !== discoveryResult.candidates.length ? ` of ${discoveryResult.candidates.length.toLocaleString()}` : ''})
                  </h2>
                  <p className="text-[11px] text-[var(--ql-text-muted)]">
                    Includes paired Monte Carlo win rate vs {discoveryResult.benchmarkSymbol} ({discoveryResult.mcPaths.toLocaleString()} × {discoveryResult.mcHorizonYears}Y stationary block bootstrap). Click any row for full audit verification.
                  </p>
                </div>
                <div className="inline-flex flex-wrap rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] p-0.5 text-[11px]">
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSortBy(opt.id);
                        setPage(0);
                      }}
                      className={`px-2 py-1 rounded-[4px] transition-colors ${
                        sortBy === opt.id
                          ? 'bg-[var(--ql-raised)] text-[var(--ql-text)] font-medium'
                          : 'text-[var(--ql-text-muted)] hover:text-[var(--ql-text)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter row */}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--ql-text-muted)] absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Search rule or name…"
                    className="pl-7 pr-2.5 py-1 rounded-[5px] bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] w-[180px]"
                  />
                </div>
                <select
                  aria-label="Filter by archetype"
                  value={archetypeFilter}
                  onChange={(e) => {
                    setArchetypeFilter(e.target.value as 'all' | DiscoveryArchetype);
                    setPage(0);
                  }}
                  className="rounded-[5px] px-2 py-1 bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)]"
                >
                  <option value="all">All 12 families</option>
                  {ALL_DISCOVERY_ARCHETYPES.map((id) => (
                    <option key={id} value={id}>{DISCOVERY_ARCHETYPES[id].label}</option>
                  ))}
                </select>
                <select
                  aria-label="Minimum Trust Score"
                  value={minTrust}
                  onChange={(e) => {
                    setMinTrust(Number(e.target.value));
                    setPage(0);
                  }}
                  className="rounded-[5px] px-2 py-1 bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
                >
                  <option value={0}>Trust: Any</option>
                  <option value={15}>Trust ≥ 15</option>
                  <option value={20}>Trust ≥ 20</option>
                  <option value={25}>Trust ≥ 25</option>
                  <option value={30}>Trust ≥ 30</option>
                </select>
                <select
                  aria-label="Max Drawdown ceiling"
                  value={maxDdFilter}
                  onChange={(e) => {
                    setMaxDdFilter(Number(e.target.value));
                    setPage(0);
                  }}
                  className="rounded-[5px] px-2 py-1 bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
                >
                  <option value={100}>Max DD: Any</option>
                  <option value={15}>DD ≤ 15%</option>
                  <option value={25}>DD ≤ 25%</option>
                  <option value={35}>DD ≤ 35%</option>
                  <option value={50}>DD ≤ 50%</option>
                </select>
                <select
                  aria-label="Minimum Sharpe"
                  value={minSharpe}
                  onChange={(e) => {
                    setMinSharpe(Number(e.target.value));
                    setPage(0);
                  }}
                  className="rounded-[5px] px-2 py-1 bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
                >
                  <option value={-99}>Sharpe: Any</option>
                  <option value={0.5}>Sharpe ≥ 0.5</option>
                  <option value={0.75}>Sharpe ≥ 0.75</option>
                  <option value={1.0}>Sharpe ≥ 1.0</option>
                </select>
                <select
                  aria-label="Minimum Monte Carlo beat percent"
                  value={minMcBeat}
                  onChange={(e) => {
                    setMinMcBeat(Number(e.target.value));
                    setPage(0);
                  }}
                  className="rounded-[5px] px-2 py-1 bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
                >
                  <option value={0}>MC vs {discoveryResult.benchmarkSymbol}: Any</option>
                  <option value={50}>MC ≥ 50%</option>
                  <option value={60}>MC ≥ 60%</option>
                  <option value={75}>MC ≥ 75%</option>
                  <option value={85}>MC ≥ 85%</option>
                </select>
                <select
                  aria-label="Minimum closed trades"
                  value={minTrades}
                  onChange={(e) => {
                    setMinTrades(Number(e.target.value));
                    setPage(0);
                  }}
                  className="rounded-[5px] px-2 py-1 bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
                >
                  <option value={0}>Trades: Any</option>
                  <option value={20}>Trades ≥ 20</option>
                  <option value={50}>Trades ≥ 50</option>
                  <option value={100}>Trades ≥ 100</option>
                </select>
                {activeFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setArchetypeFilter('all');
                      setMinTrust(0);
                      setMaxDdFilter(100);
                      setMinSharpe(-99);
                      setMinMcBeat(0);
                      setMinTrades(0);
                      setPage(0);
                    }}
                    className="text-[var(--ql-accent)] hover:underline font-medium"
                  >
                    Reset ({activeFiltersCount})
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[11.5px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--ql-border)] text-[10px] uppercase tracking-wider text-[var(--ql-text-muted)]">
                    <th className="px-2.5 py-2 text-left font-medium w-9">#</th>
                    <th className="px-2.5 py-2 text-left font-medium">Strategy</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">CAGR</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">vs Bench</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">Sharpe</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">Max DD</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">Turn</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">t-Stat</th>
                    <th
                      className="px-2 py-2 text-right font-medium whitespace-nowrap"
                      title={`Percent of ${discoveryResult.mcPaths.toLocaleString()} paired ${discoveryResult.mcHorizonYears}Y Monte Carlo paths beating ${discoveryResult.benchmarkSymbol}`}
                    >
                      MC vs {discoveryResult.benchmarkSymbol}
                    </th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">Trust</th>
                    <th className="px-2.5 py-2 text-right font-medium whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ql-border-subtle)]">
                  {pageRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-4 py-8 text-center text-[var(--ql-text-muted)]">
                        No strategies match the current filters. Try loosening Min Trust, Max DD, Sharpe, or MC Beat %.
                      </td>
                    </tr>
                  ) : (
                    pageRows.map((c, idx) => {
                      const rank = safePage * pageSize + idx + 1;
                      const isPreview = previewId === c.id;
                      const trustCol = trustColorForTier(c.trustScore.tier);
                      return (
                        <tr
                          key={c.id}
                          onClick={() => openPreview(c)}
                          className={`cursor-pointer transition-colors ${
                            isPreview ? 'bg-[var(--ql-accent-soft)]' : 'hover:bg-[var(--ql-raised)]/70'
                          }`}
                        >
                          <td className="px-2.5 py-2 font-mono-id text-[var(--ql-text-muted)] tabular-nums">{rank}</td>
                          <td className="px-2.5 py-2 min-w-[180px] max-w-[235px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: ARCHETYPE_COLORS[c.archetype] }}
                                title={DISCOVERY_ARCHETYPES[c.archetype].label}
                              />
                              <span className="font-medium text-[var(--ql-text)] truncate">{c.name}</span>
                              {championIdSet.has(c.id) && (
                                <Trophy className="w-3 h-3 text-[var(--ql-accent)] shrink-0" />
                              )}
                            </div>
                            <div className="text-[10px] font-mono-id text-[var(--ql-text-muted)] truncate pl-3.5">
                              {DISCOVERY_ARCHETYPES[c.archetype].shortLabel} · {c.quickTag}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono-id font-medium text-[var(--ql-text)] tabular-nums whitespace-nowrap">
                            {fmtPct(c.metrics.cagr, 1)}
                          </td>
                          <td
                            className={`px-2 py-2 text-right font-mono-id tabular-nums whitespace-nowrap ${
                              (c.metrics.cagrDiffPp ?? 0) >= 0 ? 'text-[var(--ql-positive)]' : 'text-[var(--ql-negative)]'
                            }`}
                          >
                            {fmtPp(c.metrics.cagrDiffPp, 1)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono-id text-[var(--ql-text)] tabular-nums whitespace-nowrap">
                            {fmtRatio(c.metrics.sharpe)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono-id text-[var(--ql-text)] tabular-nums whitespace-nowrap">
                            {fmtPct(c.metrics.maxDrawdown, 1)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono-id text-[var(--ql-text-secondary)] tabular-nums whitespace-nowrap">
                            {fmtRatio(c.metrics.annualTurnover, 1, '×')}
                          </td>
                          <td className="px-2 py-2 text-right font-mono-id text-[var(--ql-text-secondary)] tabular-nums whitespace-nowrap">
                            {c.metrics.tStat !== null ? c.metrics.tStat.toFixed(2) : '—'}
                          </td>
                          <td
                            className="px-2 py-2 text-right font-mono-id font-semibold tabular-nums whitespace-nowrap"
                            style={{ color: mcBeatColor(c.metrics.mcBeatBenchPct) }}
                            title={`${c.metrics.mcBeatBenchPct !== null ? c.metrics.mcBeatBenchPct.toFixed(1) : '—'}% of ${discoveryResult.mcPaths.toLocaleString()} paired Monte Carlo paths beat ${discoveryResult.benchmarkSymbol}`}
                          >
                            {fmtMcPct(c.metrics.mcBeatBenchPct, 1)}
                          </td>
                          <td className="px-2 py-2 text-right whitespace-nowrap">
                            <span className="font-mono-id font-semibold tabular-nums" style={{ color: trustCol }}>
                              {c.trustScore.score}
                            </span>
                            <span className="text-[10px] text-[var(--ql-text-muted)] ml-0.5">/100</span>
                          </td>
                          <td
                            className="px-2.5 py-2 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => saveDiscoveredCandidate(c, 'compare')}
                                className="ql-btn ql-btn-xs"
                              >
                                Compare
                              </button>
                              <button
                                type="button"
                                onClick={() => saveDiscoveredCandidate(c, 'trust')}
                                className="text-[11px] text-[var(--ql-accent)] hover:underline font-medium"
                                title="Open Trust Report"
                              >
                                Trust
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination footer */}
            <div className="px-4 py-2.5 border-t border-[var(--ql-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ql-text-muted)]">
              <div className="flex items-center gap-2">
                <span>Rows per page:</span>
                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(0);
                  }}
                  className="rounded-[4px] px-1.5 py-0.5 bg-[var(--ql-raised)] border border-[var(--ql-border)] text-[var(--ql-text)] font-mono-id"
                >
                  {[25, 50, 100, 250].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <span className="font-mono-id tabular-nums">
                  {filteredSorted.length === 0 ? '0' : `${safePage * pageSize + 1}–${Math.min(filteredSorted.length, (safePage + 1) * pageSize)}`} of {filteredSorted.length.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="ql-btn ql-btn-xs"
                >
                  Prev
                </button>
                <span className="font-mono-id tabular-nums px-1">
                  Page {safePage + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="ql-btn ql-btn-xs"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Hydrating toast-like indicator when opening a non-champion row */}
      {hydratingPreview && (
        <div className="fixed bottom-4 right-4 z-50 px-3 py-2 rounded-[6px] bg-[var(--ql-surface)] border border-[var(--ql-border)] text-[12px] text-[var(--ql-text)] shadow-lg">
          Verifying candidate with full audit engine…
        </div>
      )}

      {/* Right-edge side preview drawer */}
      <StrategyPreviewDrawer
        run={previewCandidate?.run ?? null}
        accentColor={previewCandidate ? ARCHETYPE_COLORS[previewCandidate.archetype] : 'var(--ql-accent)'}
        familyLabel={previewCandidate ? DISCOVERY_ARCHETYPES[previewCandidate.archetype].label : undefined}
        baselineRun={activeRun}
        trustScore={previewCandidate?.trustScore ?? null}
        isSelectedForCompare={Boolean(previewCandidate?.run && compareRunIds.includes(previewCandidate.run.id))}
        canAddToCompare={true}
        onToggleCompare={() => {
          if (previewCandidate) saveDiscoveredCandidate(previewCandidate);
        }}
        onOpenOverview={() => {
          if (previewCandidate) saveDiscoveredCandidate(previewCandidate, 'overview');
        }}
        onOpenTrust={() => {
          if (previewCandidate) saveDiscoveredCandidate(previewCandidate, 'trust');
        }}
        onClose={() => setPreviewId(null)}
      />
    </div>
  );
}
