import { evaluateTrustEvidence, type TrustScorePenalty, type TrustScoreSummary } from './checks';
import { computeScheduleDates } from './calendar';
import { DEFAULT_RESEARCH_BUDGETS, HISTORICAL_POOL_END, HISTORICAL_POOL_START } from './constants';
import { runBacktest } from './engine';
import { getPitMemberSetOnDate, type PitMembershipFile } from './membership';
import { createRng } from './rng';
import type {
  BacktestRun,
  Dataset,
  EngineCheckResult,
  ForwardTestRecord,
  IndicatorSpec,
  ResearchBudgets,
  ResearchLedgerEntry,
  ScheduleFrequency,
  StrategyDefinition,
  WeightingMethod,
} from './types';

export type DiscoveryArchetype =
  | 'momentum'
  | 'risk_adj'
  | 'dual_mom'
  | 'breakout'
  | 'low_vol'
  | 'low_beta'
  | 'trend_gate'
  | 'ma_trend'
  | 'quality_trend'
  | 'all_weather'
  | 'mean_rev'
  | 'stop_managed';

export type DiscoveryObjective =
  | 'pure_return'
  | 'sharpe'
  | 'trust'
  | 'least_drawdown'
  | 'calmar'
  | 'sortino'
  | 'tstat'
  | 'lowest_turnover';

export type DiscoverySortKey = DiscoveryObjective | 'balanced' | 'mc_beat_bench';

export type DiscoveryHorizon = 'short' | 'medium' | 'long';
export type DiscoveryRiskMode = 'auto' | 'none' | 'trailing_stops' | 'stop_loss' | 'all_stops';
export type DiscoveryFallbackMode = 'auto' | 'cash' | 'defensive';
export type DiscoveryRegimeGateMode = 'auto' | 'none' | 'bench_sma200' | 'pos_return';
export type DiscoveryPresetId = 'balanced' | 'high_growth' | 'defensive' | 'swing' | 'low_turnover' | 'custom';

export interface DiscoveryArchetypeMeta {
  id: DiscoveryArchetype;
  label: string;
  shortLabel: string;
  category: 'Growth' | 'Defensive' | 'Tactical' | 'Diversified';
  description: string;
}

export const DISCOVERY_ARCHETYPES: Record<DiscoveryArchetype, DiscoveryArchetypeMeta> = {
  momentum: {
    id: 'momentum',
    label: 'Pure Momentum',
    shortLabel: 'Momentum',
    category: 'Growth',
    description: 'Buys recent winners using price return, 12–1 skip momentum, or rate of change.',
  },
  risk_adj: {
    id: 'risk_adj',
    label: 'Risk-Adjusted Mom',
    shortLabel: 'Risk-Adj',
    category: 'Growth',
    description: 'Favors steady winners ranked by rolling Sharpe, vol-adjusted return, or consistency.',
  },
  dual_mom: {
    id: 'dual_mom',
    label: 'Dual Momentum',
    shortLabel: 'Dual Mom',
    category: 'Defensive',
    description: 'Holds top relative leaders only when trailing return is positive; otherwise defensive/cash.',
  },
  breakout: {
    id: 'breakout',
    label: '52W Breakout',
    shortLabel: 'Breakout',
    category: 'Growth',
    description: 'Targets assets trading closest to trailing highs with strong upward momentum.',
  },
  ma_trend: {
    id: 'ma_trend',
    label: 'MA Trend Filter',
    shortLabel: 'MA Trend',
    category: 'Tactical',
    description: 'Only buys assets trading above their own SMA/EMA, ranked by momentum or strength.',
  },
  quality_trend: {
    id: 'quality_trend',
    label: 'Quality Trend',
    shortLabel: 'Quality',
    category: 'Growth',
    description: 'Selects smooth, linear uptrends ranked by log-regression slope or R² fit.',
  },
  low_vol: {
    id: 'low_vol',
    label: 'Low Volatility',
    shortLabel: 'Low Vol',
    category: 'Defensive',
    description: 'Picks the calmest assets by trailing annualized or downside volatility.',
  },
  low_beta: {
    id: 'low_beta',
    label: 'Low-Beta Defensive',
    shortLabel: 'Low Beta',
    category: 'Defensive',
    description: 'Minimizes market sensitivity by selecting lowest beta or benchmark correlation.',
  },
  trend_gate: {
    id: 'trend_gate',
    label: 'Regime Trend Gate',
    shortLabel: 'Trend Gate',
    category: 'Defensive',
    description: 'Moves the entire portfolio to defensive/cash when the benchmark breaks below its SMA/EMA.',
  },
  all_weather: {
    id: 'all_weather',
    label: 'All-Weather Basket',
    shortLabel: 'All-Weather',
    category: 'Diversified',
    description: 'Holds broader multi-asset baskets rebalanced slowly for minimal turnover and smoother rides.',
  },
  mean_rev: {
    id: 'mean_rev',
    label: 'Mean Reversion',
    shortLabel: 'Mean Rev',
    category: 'Tactical',
    description: 'Buys oversold dips using RSI, Bollinger %B, Stochastic %K, or trailing drawdown.',
  },
  stop_managed: {
    id: 'stop_managed',
    label: 'Stop-Managed',
    shortLabel: 'Stops',
    category: 'Tactical',
    description: 'Pairs trend/momentum rankings with trailing stops, stop-losses, or take-profit exits.',
  },
};

export const ALL_DISCOVERY_ARCHETYPES: DiscoveryArchetype[] = Object.keys(
  DISCOVERY_ARCHETYPES
) as DiscoveryArchetype[];

export interface DiscoveryPreset {
  id: Exclude<DiscoveryPresetId, 'custom'>;
  label: string;
  summary: string;
  archetypes: DiscoveryArchetype[];
  frequencies: ScheduleFrequency[];
  horizons: DiscoveryHorizon[];
  minHoldings: number;
  maxHoldings: number;
  weightings: WeightingMethod[];
  riskMode: DiscoveryRiskMode;
  fallbackMode: DiscoveryFallbackMode;
  regimeGateMode: DiscoveryRegimeGateMode;
}

export const DISCOVERY_PRESETS: DiscoveryPreset[] = [
  {
    id: 'balanced',
    label: 'Balanced Explore',
    summary: 'All 12 families across short-to-long horizons, weighting schemes, and risk controls.',
    archetypes: ALL_DISCOVERY_ARCHETYPES,
    frequencies: ['weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual'],
    horizons: ['short', 'medium', 'long'],
    minHoldings: 1,
    maxHoldings: 6,
    weightings: ['equal', 'inverse_vol', 'rank', 'momentum'],
    riskMode: 'auto',
    fallbackMode: 'auto',
    regimeGateMode: 'auto',
  },
  {
    id: 'high_growth',
    label: 'High Growth',
    summary: 'Concentrated momentum, breakouts, quality trends, and risk-adjusted leaders (Top 1–3).',
    archetypes: ['momentum', 'risk_adj', 'breakout', 'quality_trend', 'dual_mom', 'ma_trend'],
    frequencies: ['biweekly', 'monthly', 'bimonthly', 'quarterly'],
    horizons: ['short', 'medium', 'long'],
    minHoldings: 1,
    maxHoldings: 3,
    weightings: ['equal', 'momentum', 'rank'],
    riskMode: 'auto',
    fallbackMode: 'auto',
    regimeGateMode: 'auto',
  },
  {
    id: 'defensive',
    label: 'Defensive & Low DD',
    summary: 'Low volatility, low beta, dual momentum, trend gates, and inverse-vol weighting.',
    archetypes: ['low_vol', 'low_beta', 'dual_mom', 'trend_gate', 'all_weather', 'stop_managed'],
    frequencies: ['monthly', 'bimonthly', 'quarterly', 'semiannual'],
    horizons: ['medium', 'long'],
    minHoldings: 2,
    maxHoldings: 6,
    weightings: ['inverse_vol', 'equal'],
    riskMode: 'all_stops',
    fallbackMode: 'defensive',
    regimeGateMode: 'auto',
  },
  {
    id: 'swing',
    label: 'Short-Term / Swing',
    summary: 'Fast mean reversion, breakouts, MA trend, and stop-managed tactics on 5–63d lookbacks.',
    archetypes: ['mean_rev', 'breakout', 'ma_trend', 'stop_managed', 'momentum'],
    frequencies: ['weekly', 'biweekly', 'monthly'],
    horizons: ['short', 'medium'],
    minHoldings: 1,
    maxHoldings: 4,
    weightings: ['equal', 'inverse_vol', 'rank'],
    riskMode: 'trailing_stops',
    fallbackMode: 'auto',
    regimeGateMode: 'auto',
  },
  {
    id: 'low_turnover',
    label: 'Low Turnover',
    summary: 'Quarterly to annual diversified baskets with calm rebalancing and lower trading drag.',
    archetypes: ['all_weather', 'low_vol', 'low_beta', 'dual_mom', 'quality_trend', 'risk_adj'],
    frequencies: ['quarterly', 'semiannual', 'annual'],
    horizons: ['medium', 'long'],
    minHoldings: 3,
    maxHoldings: 6,
    weightings: ['inverse_vol', 'equal'],
    riskMode: 'none',
    fallbackMode: 'auto',
    regimeGateMode: 'auto',
  },
];

export interface DiscoveryConfig {
  candidateCount: number;
  seed: number;
  costBpsOverride: number | null; // null = keep base strategy cost
  includeArchetypes?: DiscoveryArchetype[];
  frequencies?: ScheduleFrequency[];
  horizons?: DiscoveryHorizon[];
  minHoldings?: number;
  maxHoldings?: number;
  weightings?: WeightingMethod[];
  riskMode?: DiscoveryRiskMode;
  fallbackMode?: DiscoveryFallbackMode;
  regimeGateMode?: DiscoveryRegimeGateMode;
  mcPaths?: number; // Paired block-bootstrap MC paths per strategy (default 500)
}

export interface DiscoverySummaryMetrics {
  cagr: number | null;
  cagrDiffPp: number | null;
  totalReturn: number;
  endingWealth: number;
  sharpe: number | null;
  sortino: number | null;
  calmar: number | null;
  maxDrawdown: number;
  volatility: number | null;
  annualTurnover: number | null;
  closedTradeCount: number;
  avgHoldings: number;
  avgExposure: number;
  longestUnderwaterSessions: number;
  yearsElapsed: number;
  tStat: number | null;
  cappedFillCount: number;
  fillCount: number;
  mcBeatBenchPct: number | null; // % (0..100) of paired Monte Carlo paths ending ahead of benchmark
}

export interface DiscoveryCandidate {
  id: string;
  index: number;
  name: string;
  archetype: DiscoveryArchetype;
  quickTag: string;
  strategy: StrategyDefinition;
  metrics: DiscoverySummaryMetrics;
  trustScore: TrustScoreSummary;
  balancedScore: number; // 0..100 relative composite inside this simulation batch
  run: BacktestRun | null; // Hydrated lazily for non-champions; always hydrated for champions
  hydrated: boolean;
}

export interface DiscoveryChampions {
  pure_return: DiscoveryCandidate | null;
  sharpe: DiscoveryCandidate | null;
  trust: DiscoveryCandidate | null;
  least_drawdown: DiscoveryCandidate | null;
  calmar: DiscoveryCandidate | null;
  sortino: DiscoveryCandidate | null;
  tstat: DiscoveryCandidate | null;
  lowest_turnover: DiscoveryCandidate | null;
}

export type DiscoveryPodiums = Record<DiscoveryObjective, DiscoveryCandidate[]>;

export interface DiscoveryBatchStats {
  medianCagr: number | null;
  avgCagr: number | null;
  medianSharpe: number | null;
  pctBeatBench: number;
  medianMcBeatBenchPct: number | null;
  bestMcBeatBenchPct: number | null;
  bestTrustScore: number;
  familyCounts: Array<{ archetype: DiscoveryArchetype; count: number; top50Count: number }>;
}

export interface DiscoveryResult {
  config: DiscoveryConfig;
  datasetId: string;
  datasetName: string;
  benchmarkSymbol: string;
  benchmarkCagr: number | null;
  benchmarkMaxDrawdown: number;
  benchmarkSharpe: number | null;
  mcPaths: number;
  mcHorizonYears: number;
  mcBlockMonths: number;
  candidates: DiscoveryCandidate[];
  champions: DiscoveryChampions;
  podiums: DiscoveryPodiums;
  stats: DiscoveryBatchStats;
  elapsedMs: number;
  generatedAt: string;
}

export const DEFAULT_DISCOVERY_MC_PATHS = 500;
export const DEFAULT_DISCOVERY_MC_HORIZON_YEARS = 10;
export const DEFAULT_DISCOVERY_MC_BLOCK_MONTHS = 3;

interface PairedMcPlan {
  paths: number;
  horizonYears: number;
  blockMonths: number;
  totalMonths: number;
  monthCount: number;
  pathIndices: Int32Array;
  benchLogMonthly: Float64Array;
}

function buildPairedMcPlan(
  benchDailyReturns: ArrayLike<number>,
  seed: number,
  paths = DEFAULT_DISCOVERY_MC_PATHS,
  horizonYears = DEFAULT_DISCOVERY_MC_HORIZON_YEARS,
  blockMonths = DEFAULT_DISCOVERY_MC_BLOCK_MONTHS
): PairedMcPlan | null {
  const step = 21;
  const n = benchDailyReturns.length - 1;
  if (n < step * 2) return null;

  const monthCount = Math.floor(n / step);
  if (monthCount < 2) return null;

  const benchLogMonthly = new Float64Array(monthCount);
  for (let b = 0; b < monthCount; b++) {
    const start = 1 + b * step;
    let bc = 1;
    for (let j = start; j < start + step; j++) {
      bc *= 1 + benchDailyReturns[j];
    }
    benchLogMonthly[b] = Math.log(Math.max(1e-9, bc));
  }

  const clampedPaths = Math.min(2000, Math.max(50, Math.round(paths)));
  const clampedBlock = Math.max(1, Math.min(monthCount, blockMonths));
  const totalMonths = horizonYears * 12;
  const pathIndices = new Int32Array(clampedPaths * totalMonths);
  const rng = createRng((seed | 0) + 7919);

  for (let p = 0; p < clampedPaths; p++) {
    const rowOff = p * totalMonths;
    let idx = Math.floor(rng() * monthCount);
    for (let m = 0; m < totalMonths; m++) {
      if (m > 0) {
        if (rng() < 1 / clampedBlock) idx = Math.floor(rng() * monthCount);
        else idx = (idx + 1) % monthCount;
      }
      pathIndices[rowOff + m] = idx;
    }
  }

  return {
    paths: clampedPaths,
    horizonYears,
    blockMonths: clampedBlock,
    totalMonths,
    monthCount,
    pathIndices,
    benchLogMonthly,
  };
}

function computeMcBeatBenchPct(
  stratDailyReturns: ArrayLike<number>,
  plan: PairedMcPlan,
  logDiffBuf: Float64Array
): number {
  const step = 21;
  const { monthCount, paths, totalMonths, pathIndices, benchLogMonthly } = plan;
  if (stratDailyReturns.length - 1 < monthCount * step) return 0;

  for (let b = 0; b < monthCount; b++) {
    const start = 1 + b * step;
    let sc = 1;
    for (let j = start; j < start + step; j++) {
      sc *= 1 + stratDailyReturns[j];
    }
    logDiffBuf[b] = Math.log(Math.max(1e-9, sc)) - benchLogMonthly[b];
  }

  let beatCount = 0;
  for (let p = 0; p < paths; p++) {
    const rowOff = p * totalMonths;
    let sumDiff = 0;
    for (let m = 0; m < totalMonths; m++) {
      sumDiff += logDiffBuf[pathIndices[rowOff + m]];
    }
    if (sumDiff > 1e-12) beatCount++;
  }
  return (beatCount / paths) * 100;
}

const KNOWN_ETF_TICKERS = new Set([
  'SPY', 'QQQ', 'IWM', 'DIA', 'VTI', 'VOO', 'VEA', 'VWO', 'EFA', 'EEM',
  'TLT', 'IEF', 'SHY', 'AGG', 'BND', 'LQD', 'HYG', 'TIP', 'GLD', 'SLV',
  'DBC', 'USO', 'VNQ', 'XLB', 'XLE', 'XLF', 'XLI', 'XLK', 'XLP', 'XLU',
  'XLV', 'XLY', 'MDY', 'BIL', 'SGOV', 'CASH',
]);

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function freqLabel(f: ScheduleFrequency): string {
  switch (f) {
    case 'weekly': return 'Wk';
    case 'biweekly': return '2W';
    case 'monthly': return 'Mo';
    case 'bimonthly': return '2M';
    case 'quarterly': return 'Qtr';
    case 'semiannual': return '6M';
    case 'annual': return 'Ann';
    default: return f;
  }
}

function freqFullLabel(f: ScheduleFrequency): string {
  switch (f) {
    case 'weekly': return 'Weekly';
    case 'biweekly': return 'Biweekly';
    case 'monthly': return 'Monthly';
    case 'bimonthly': return 'Bimonthly';
    case 'quarterly': return 'Quarterly';
    case 'semiannual': return 'Semiannual';
    case 'annual': return 'Annual';
    default: return f;
  }
}

function weightLabel(w: WeightingMethod): string {
  switch (w) {
    case 'inverse_vol': return 'InvVol';
    case 'rank': return 'RankWt';
    case 'momentum': return 'MomWt';
    default: return 'EqWt';
  }
}

function specShortLabel(spec: IndicatorSpec): string {
  if (spec.id === 'skip_return') return `Skip${spec.lookback}-${spec.skip ?? 21}`;
  if (spec.id === 'price_return') return `Ret${spec.lookback}`;
  if (spec.id === 'roc') return `ROC${spec.lookback}`;
  if (spec.id === 'rolling_sharpe') return `RShp${spec.lookback}`;
  if (spec.id === 'vol_adj_momentum') return `VAM${spec.lookback}`;
  if (spec.id === 'momentum_consistency') return `Cons${spec.lookback}`;
  if (spec.id === 'volatility') return `Vol${spec.lookback}`;
  if (spec.id === 'downside_vol') return `DVol${spec.lookback}`;
  if (spec.id === 'rsi') return `RSI${spec.lookback}`;
  if (spec.id === 'bollinger_pctb') return `BB%B${spec.lookback}`;
  if (spec.id === 'stochastic_k') return `Stoch${spec.lookback}`;
  if (spec.id === 'drawdown') return `DD${spec.lookback}`;
  if (spec.id === 'high_52w_dist') return `HiDist${spec.lookback}`;
  if (spec.id === 'reg_slope') return `Slope${spec.lookback}`;
  if (spec.id === 'r_squared') return `R2(${spec.lookback})`;
  if (spec.id === 'beta') return `Beta${spec.lookback}`;
  if (spec.id === 'correlation') return `Corr${spec.lookback}`;
  return `${spec.id}(${spec.lookback})`;
}

export function buildStrategyQuickTag(s: StrategyDefinition): string {
  const parts: string[] = [`Top ${s.portfolio.maxHoldings}`];
  if (s.ranking.enabled) {
    parts.push(`${specShortLabel(s.ranking.indicator)}${s.ranking.direction === 'asc' ? '↑' : '↓'}`);
  }
  parts.push(freqFullLabel(s.schedule.frequency));
  if (s.portfolio.weighting !== 'equal') parts.push(weightLabel(s.portfolio.weighting));
  if (s.risk.trailingStopPct) parts.push(`${s.risk.trailingStopPct}% TSL`);
  else if (s.risk.stopLossPct) parts.push(`${s.risk.stopLossPct}% SL`);
  if (s.portfolio.otherwiseAction === 'defensive' && s.defensiveSymbol && s.defensiveSymbol !== 'CASH') {
    parts.push(s.defensiveSymbol);
  }
  parts.push(`${s.execution.allInBpsPerSide}bp`);
  return parts.join(' · ');
}

function cloneStrategyBase(base: StrategyDefinition): StrategyDefinition {
  return {
    ...base,
    universe: [...base.universe],
    tags: [...base.tags],
    schedule: { ...base.schedule },
    ranking: { ...base.ranking, indicator: { ...base.ranking.indicator } },
    entryFilter: { ...base.entryFilter, conditions: base.entryFilter.conditions.map((c) => ({ ...c, left: { ...c.left } })) },
    exitFilter: { ...base.exitFilter, conditions: base.exitFilter.conditions.map((c) => ({ ...c, left: { ...c.left } })) },
    regimeFilter: { ...base.regimeFilter, conditions: base.regimeFilter.conditions.map((c) => ({ ...c, left: { ...c.left } })) },
    rulesTree: [],
    portfolio: { ...base.portfolio, customWeights: { ...base.portfolio.customWeights } },
    risk: { ...base.risk },
    cashFlows: base.cashFlows.map((cf) => ({ ...cf })),
    dateRange: { ...base.dateRange },
    execution: { ...base.execution },
  };
}

function lookbacksForHorizons(
  horizons: DiscoveryHorizon[],
  kind: 'trend' | 'osc' | 'vol' | 'sma' | 'skip' | 'beta'
): number[] {
  const hasShort = horizons.includes('short');
  const hasMed = horizons.includes('medium');
  const hasLong = horizons.includes('long');
  const list: number[] = [];

  if (kind === 'osc') {
    if (hasShort) list.push(5, 7, 10, 14);
    if (hasMed) list.push(21, 30, 42);
    if (hasLong) list.push(63);
    return list.length ? list : [7, 14, 21];
  }
  if (kind === 'sma') {
    if (hasShort) list.push(30, 50);
    if (hasMed) list.push(75, 100, 126);
    if (hasLong) list.push(150, 200, 250);
    return list.length ? list : [50, 100, 150, 200];
  }
  if (kind === 'vol') {
    if (hasShort) list.push(15, 21, 30, 42);
    if (hasMed) list.push(63, 90, 126);
    if (hasLong) list.push(189, 252);
    return list.length ? list : [42, 63, 126, 189];
  }
  if (kind === 'skip') {
    if (hasMed) list.push(126, 189);
    if (hasLong) list.push(252);
    return list.length ? list : [252];
  }
  if (kind === 'beta') {
    if (hasShort) list.push(42, 63);
    if (hasMed) list.push(90, 126);
    if (hasLong) list.push(189, 252);
    return list.length ? list : [63, 126, 252];
  }
  // trend / momentum
  if (hasShort) list.push(10, 21, 30, 42);
  if (hasMed) list.push(63, 90, 126);
  if (hasLong) list.push(189, 252);
  return list.length ? list : [63, 126, 189, 252];
}

function holdingsRange(minK: number, maxK: number, universeLen: number, prefMin?: number, prefMax?: number): number[] {
  const lo = Math.max(1, Math.min(universeLen, Math.max(minK, prefMin ?? minK)));
  const hi = Math.max(lo, Math.min(universeLen, Math.min(maxK, prefMax ?? maxK)));
  const out: number[] = [];
  for (let k = lo; k <= hi; k++) out.push(k);
  return out.length > 0 ? out : [Math.max(1, Math.min(universeLen, minK))];
}

/**
 * Generates a deterministic, diverse pool of up to 2,500 unique candidate StrategyDefinitions
 * spanning all enabled strategy archetypes and respecting user search-space constraints.
 */
export function generateDiscoveryCandidates(
  baseStrategy: StrategyDefinition,
  config: DiscoveryConfig
): Array<{ archetype: DiscoveryArchetype; strategy: StrategyDefinition }> {
  const rng = createRng(config.seed);
  const count = Math.max(4, Math.min(2500, Math.round(config.candidateCount)));
  const pool = (
    config.includeArchetypes && config.includeArchetypes.length > 0
      ? config.includeArchetypes
      : ALL_DISCOVERY_ARCHETYPES
  ).filter((a) => a in DISCOVERY_ARCHETYPES);

  const universeLen = Math.max(1, baseStrategy.universe.length);
  const userMinK = Math.max(1, Math.min(universeLen, config.minHoldings ?? 1));
  const userMaxK = Math.max(userMinK, Math.min(universeLen, config.maxHoldings ?? Math.min(universeLen, 6)));

  const allowedFreqs: ScheduleFrequency[] =
    config.frequencies && config.frequencies.length > 0
      ? config.frequencies
      : ['weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual'];

  const horizons: DiscoveryHorizon[] =
    config.horizons && config.horizons.length > 0 ? config.horizons : ['short', 'medium', 'long'];

  const allowedWeights: WeightingMethod[] =
    config.weightings && config.weightings.length > 0
      ? config.weightings.filter((w) => w !== 'custom')
      : ['equal', 'inverse_vol', 'rank', 'momentum'];
  const weightPool: WeightingMethod[] = allowedWeights.length > 0 ? allowedWeights : ['equal'];

  const riskMode: DiscoveryRiskMode = config.riskMode ?? 'auto';
  const fallbackMode: DiscoveryFallbackMode = config.fallbackMode ?? 'auto';
  const regimeGateMode: DiscoveryRegimeGateMode = config.regimeGateMode ?? 'auto';

  const hasDefensiveAsset = Boolean(baseStrategy.defensiveSymbol && baseStrategy.defensiveSymbol !== 'CASH');
  const seenKeys = new Set<string>();
  const out: Array<{ archetype: DiscoveryArchetype; strategy: StrategyDefinition }> = [];

  const pickFreq = (preferred: ScheduleFrequency[]): ScheduleFrequency => {
    const overlap = allowedFreqs.filter((f) => preferred.includes(f));
    return pick(rng, overlap.length > 0 ? overlap : allowedFreqs);
  };

  const pickWeight = (preferred: WeightingMethod[]): WeightingMethod => {
    const overlap = weightPool.filter((w) => preferred.includes(w));
    return pick(rng, overlap.length > 0 ? overlap : weightPool);
  };

  const pickFallback = (): 'defensive' | 'cash' => {
    if (fallbackMode === 'cash' || !hasDefensiveAsset) return 'cash';
    if (fallbackMode === 'defensive') return 'defensive';
    return rng() > 0.35 ? 'defensive' : 'cash';
  };

  const applyCostOverride = (s: StrategyDefinition) => {
    if (config.costBpsOverride !== null) {
      s.execution = {
        ...s.execution,
        feeMode: 'all_in_bps',
        allInBpsPerSide: config.costBpsOverride,
        profileId:
          config.costBpsOverride >= 20
            ? 'custom'
            : config.costBpsOverride >= 10
            ? 'conservative_retail'
            : 'standard_retail',
      };
    }
  };

  const trendLbs = lookbacksForHorizons(horizons, 'trend');
  const oscLbs = lookbacksForHorizons(horizons, 'osc');
  const volLbs = lookbacksForHorizons(horizons, 'vol');
  const smaLbs = lookbacksForHorizons(horizons, 'sma');
  const skipLbs = lookbacksForHorizons(horizons, 'skip');
  const betaLbs = lookbacksForHorizons(horizons, 'beta');

  let attempts = 0;
  const maxAttempts = Math.max(count * 12, 2500);

  while (out.length < count && attempts < maxAttempts) {
    attempts++;
    // Round-robin across enabled archetypes first so every family is guaranteed representation.
    const archetype = out.length < pool.length ? pool[out.length] : pick(rng, pool);
    const s = cloneStrategyBase(baseStrategy);
    const idx = out.length + 1;

    s.entryFilter = { id: `disc_e_${idx}`, combinator: 'AND', conditions: [] };
    s.exitFilter = { id: `disc_x_${idx}`, combinator: 'AND', conditions: [] };
    s.regimeFilter = { id: `disc_r_${idx}`, combinator: 'AND', conditions: [] };
    s.risk = {
      stopLossPct: null,
      trailingStopPct: null,
      takeProfitPct: null,
      maxDrawdownCashPct: null,
      cooldownSessions: 0,
    };
    s.portfolio.bufferRank = 0;
    s.portfolio.otherwiseAction = pickFallback();
    s.portfolio.volLookback = pick(rng, [42, 63, 126]);

    let freq: ScheduleFrequency = 'monthly';
    let weighting: WeightingMethod = 'equal';
    let topK = Math.max(userMinK, Math.min(userMaxK, 2));
    let rankSpec: IndicatorSpec = { id: 'price_return', lookback: 126 };
    let direction: 'desc' | 'asc' = 'desc';
    let namePrefix = '';
    let english = '';

    if (archetype === 'momentum') {
      const mode = pick(rng, ['price_return', 'price_return', 'skip_return', 'roc'] as const);
      if (mode === 'skip_return') {
        const lb = pick(rng, skipLbs);
        const skip = lb >= 189 ? pick(rng, [10, 21]) : 10;
        rankSpec = { id: 'skip_return', lookback: lb, skip };
        namePrefix = lb === 252 && skip === 21 ? '12-1 Skip Mom' : `Skip Mom`;
      } else if (mode === 'roc') {
        rankSpec = { id: 'roc', lookback: pick(rng, trendLbs) };
        namePrefix = 'ROC Mom';
      } else {
        rankSpec = { id: 'price_return', lookback: pick(rng, trendLbs) };
        namePrefix = 'Pure Mom';
      }
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 1, 4));
      freq = pickFreq(['biweekly', 'monthly', 'bimonthly', 'quarterly']);
      weighting = pickWeight(['equal', 'momentum', 'rank', 'inverse_vol']);
      english = `Rebalance ${freq}, rank by ${specShortLabel(rankSpec)} descending, hold top ${topK} (${weightLabel(weighting)}).`;
    } else if (archetype === 'risk_adj') {
      const id = pick(rng, ['rolling_sharpe', 'vol_adj_momentum', 'momentum_consistency'] as const);
      rankSpec = { id, lookback: pick(rng, trendLbs) };
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 1, 5));
      freq = pickFreq(['monthly', 'bimonthly', 'quarterly']);
      weighting = pickWeight(['inverse_vol', 'equal', 'rank', 'momentum']);
      namePrefix = id === 'rolling_sharpe' ? 'Sharpe Mom' : id === 'vol_adj_momentum' ? 'Vol-Adj Mom' : 'Smooth Mom';
      english = `Rebalance ${freq}, rank by ${specShortLabel(rankSpec)} descending, hold top ${topK} (${weightLabel(weighting)}).`;
    } else if (archetype === 'dual_mom') {
      const lb = pick(rng, trendLbs);
      const gateLb = pick(rng, trendLbs);
      const useSkip = lb >= 189 && rng() > 0.55;
      rankSpec = useSkip ? { id: 'skip_return', lookback: lb, skip: 21 } : { id: 'price_return', lookback: lb };
      s.entryFilter.conditions = [
        {
          id: `disc_dm_${idx}`,
          left: { id: 'price_return', lookback: gateLb },
          op: '>',
          rightType: 'constant',
          rightValue: 0,
          enabled: true,
        },
      ];
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 1, 4));
      freq = pickFreq(['monthly', 'bimonthly', 'quarterly']);
      weighting = pickWeight(['equal', 'inverse_vol', 'rank']);
      const fallback = s.portfolio.otherwiseAction === 'defensive' ? s.defensiveSymbol : 'CASH';
      namePrefix = 'Dual Mom';
      english = `Rebalance ${freq}, require ${gateLb}d return > 0, rank by ${specShortLabel(rankSpec)}, hold top ${topK} (${weightLabel(weighting)}), else ${fallback}.`;
    } else if (archetype === 'breakout') {
      const mode = pick(rng, ['high_52w_dist', 'high_52w_dist', 'reg_slope'] as const);
      const lb = mode === 'high_52w_dist' ? pick(rng, [42, 63, 126, 189, 252].filter((x) => trendLbs.includes(x) || x >= 63)) : pick(rng, trendLbs);
      rankSpec = { id: mode, lookback: lb };
      direction = 'desc';
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 1, 4));
      freq = pickFreq(['weekly', 'biweekly', 'monthly', 'bimonthly']);
      weighting = pickWeight(['equal', 'rank', 'inverse_vol', 'momentum']);
      namePrefix = mode === 'high_52w_dist' ? 'High Breakout' : 'Slope Breakout';
      english = `Rebalance ${freq}, rank by ${specShortLabel(rankSpec)} descending, hold top ${topK} (${weightLabel(weighting)}).`;
    } else if (archetype === 'ma_trend') {
      const maType = pick(rng, ['sma', 'ema'] as const);
      const maLen = pick(rng, smaLbs);
      const rankMode = pick(rng, ['price_return', 'vol_adj_momentum', 'rolling_sharpe', 'volatility'] as const);
      rankSpec = { id: rankMode, lookback: pick(rng, trendLbs) };
      direction = rankMode === 'volatility' ? 'asc' : 'desc';
      s.entryFilter.conditions = [
        {
          id: `disc_ma_${idx}`,
          left: { id: 'close', lookback: 1 },
          op: '>',
          rightType: 'indicator',
          rightIndicator: { id: maType, lookback: maLen },
          enabled: true,
        },
      ];
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 1, 5));
      freq = pickFreq(['biweekly', 'monthly', 'bimonthly', 'quarterly']);
      weighting = pickWeight(['equal', 'inverse_vol', 'rank']);
      namePrefix = `${maType.toUpperCase()}${maLen} Trend`;
      english = `Hold only assets above ${maType.toUpperCase()}(${maLen}); rank by ${specShortLabel(rankSpec)} ${direction === 'asc' ? 'asc' : 'desc'}, top ${topK} (${freq}, ${weightLabel(weighting)}).`;
    } else if (archetype === 'quality_trend') {
      const mode = pick(rng, ['r_squared', 'reg_slope', 'momentum_consistency'] as const);
      const lb = pick(rng, trendLbs.filter((x) => x >= 21));
      rankSpec = { id: mode, lookback: lb || 63 };
      direction = 'desc';
      if (rng() > 0.45) {
        s.entryFilter.conditions = [
          {
            id: `disc_qt_${idx}`,
            left: { id: 'price_return', lookback: pick(rng, [63, 126, 252]) },
            op: '>',
            rightType: 'constant',
            rightValue: 0,
            enabled: true,
          },
        ];
      }
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 1, 5));
      freq = pickFreq(['monthly', 'bimonthly', 'quarterly']);
      weighting = pickWeight(['inverse_vol', 'equal', 'rank']);
      namePrefix = mode === 'r_squared' ? 'R² Quality' : mode === 'reg_slope' ? 'Slope Trend' : 'Consistent';
      english = `Rebalance ${freq}, rank by smooth trend ${specShortLabel(rankSpec)} desc, hold top ${topK} (${weightLabel(weighting)}).`;
    } else if (archetype === 'low_vol') {
      const id = pick(rng, ['volatility', 'downside_vol'] as const);
      rankSpec = { id, lookback: pick(rng, volLbs) };
      direction = 'asc';
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 2, 6));
      freq = pickFreq(['monthly', 'bimonthly', 'quarterly', 'semiannual']);
      weighting = pickWeight(['inverse_vol', 'equal', 'rank']);
      namePrefix = id === 'downside_vol' ? 'Low DownVol' : 'Low Vol';
      english = `Rebalance ${freq}, select ${topK} assets with lowest ${specShortLabel(rankSpec)} (${weightLabel(weighting)}).`;
    } else if (archetype === 'low_beta') {
      const id = pick(rng, ['beta', 'correlation'] as const);
      rankSpec = { id, lookback: pick(rng, betaLbs) };
      direction = 'asc';
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 2, 6));
      freq = pickFreq(['monthly', 'quarterly', 'semiannual']);
      weighting = pickWeight(['inverse_vol', 'equal']);
      namePrefix = id === 'beta' ? 'Low Beta' : 'Low Corr';
      english = `Rebalance ${freq}, hold ${topK} assets with lowest ${specShortLabel(rankSpec)} vs ${baseStrategy.benchmarkSymbol} (${weightLabel(weighting)}).`;
    } else if (archetype === 'trend_gate') {
      const maType = pick(rng, ['sma', 'ema'] as const);
      const maLen = pick(rng, smaLbs);
      const rankMode = pick(rng, ['price_return', 'vol_adj_momentum', 'volatility', 'rolling_sharpe'] as const);
      rankSpec = { id: rankMode, lookback: pick(rng, trendLbs) };
      direction = rankMode === 'volatility' ? 'asc' : 'desc';
      s.regimeFilter.conditions = [
        {
          id: `disc_tg_${idx}`,
          left: { id: 'close', lookback: 1 },
          op: '>',
          rightType: 'indicator',
          rightIndicator: { id: maType, lookback: maLen },
          enabled: true,
        },
      ];
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 1, 5));
      freq = pickFreq(['biweekly', 'monthly', 'bimonthly', 'quarterly']);
      weighting = pickWeight(['inverse_vol', 'equal', 'rank']);
      const fallback = s.portfolio.otherwiseAction === 'defensive' ? s.defensiveSymbol : 'CASH';
      namePrefix = `${maType.toUpperCase()}${maLen} Gate`;
      english = `Only invest when ${baseStrategy.benchmarkSymbol} > ${maType.toUpperCase()}(${maLen}); else ${fallback}. Rank ${specShortLabel(rankSpec)}, top ${topK} (${freq}, ${weightLabel(weighting)}).`;
    } else if (archetype === 'all_weather') {
      const id = pick(rng, ['vol_adj_momentum', 'volatility', 'price_return', 'downside_vol'] as const);
      rankSpec = { id, lookback: pick(rng, volLbs.filter((x) => x >= 63).length ? volLbs.filter((x) => x >= 63) : [126, 252]) };
      direction = id === 'volatility' || id === 'downside_vol' ? 'asc' : 'desc';
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 3, 6));
      freq = pickFreq(['quarterly', 'semiannual', 'annual']);
      weighting = pickWeight(['inverse_vol', 'equal']);
      s.portfolio.bufferRank = Math.min(2, universeLen - topK > 0 ? 1 : 0);
      namePrefix = 'All-Weather';
      english = `Diversified low-turnover basket: rebalance ${freq}, hold top ${topK} by ${specShortLabel(rankSpec)} (${weightLabel(weighting)}).`;
    } else if (archetype === 'mean_rev') {
      const id = pick(rng, ['rsi', 'bollinger_pctb', 'stochastic_k', 'drawdown'] as const);
      const lb = pick(rng, id === 'drawdown' ? trendLbs.filter((x) => x >= 21) : oscLbs);
      rankSpec = { id, lookback: lb || 14 };
      direction = 'asc';
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 1, 4));
      freq = pickFreq(['weekly', 'biweekly', 'monthly']);
      weighting = pickWeight(['equal', 'inverse_vol', 'rank']);
      namePrefix = id === 'rsi' ? 'Oversold RSI' : id === 'bollinger_pctb' ? 'BB Rebound' : id === 'stochastic_k' ? 'Stoch Dip' : 'Drawdown Dip';
      english = `Mean reversion: rebalance ${freq}, buy ${topK} most oversold assets by ${specShortLabel(rankSpec)} ascending (${weightLabel(weighting)}).`;
    } else {
      // stop_managed
      const rankMode = pick(rng, ['price_return', 'vol_adj_momentum', 'rolling_sharpe', 'high_52w_dist'] as const);
      rankSpec = { id: rankMode, lookback: pick(rng, trendLbs) };
      direction = 'desc';
      topK = pick(rng, holdingsRange(userMinK, userMaxK, universeLen, 1, 4));
      freq = pickFreq(['biweekly', 'monthly', 'bimonthly', 'quarterly']);
      weighting = pickWeight(['equal', 'inverse_vol', 'rank']);
      const tsl = pick(rng, [7, 10, 12, 15, 20]);
      const cd = pick(rng, [5, 10, 20]);
      s.risk.trailingStopPct = tsl;
      s.risk.cooldownSessions = cd;
      if (rng() > 0.6) s.risk.takeProfitPct = pick(rng, [25, 35, 50]);
      namePrefix = `TSL${tsl}% Mom`;
      english = `Rebalance ${freq}, top ${topK} by ${specShortLabel(rankSpec)} (${weightLabel(weighting)}) with ${tsl}% trailing stop and ${cd}d cooldown.`;
    }

    // Apply global riskMode override
    if (riskMode === 'none') {
      s.risk.trailingStopPct = null;
      s.risk.stopLossPct = null;
      s.risk.takeProfitPct = null;
      s.risk.maxDrawdownCashPct = null;
      s.risk.cooldownSessions = 0;
    } else if (riskMode === 'trailing_stops' && !s.risk.trailingStopPct) {
      s.risk.trailingStopPct = pick(rng, [8, 10, 12, 15, 18]);
      s.risk.cooldownSessions = pick(rng, [5, 10, 20]);
    } else if (riskMode === 'stop_loss') {
      s.risk.trailingStopPct = null;
      s.risk.stopLossPct = pick(rng, [6, 8, 10, 12, 15]);
      s.risk.cooldownSessions = pick(rng, [5, 10, 20]);
    } else if (riskMode === 'all_stops' && !s.risk.trailingStopPct && !s.risk.stopLossPct) {
      if (rng() > 0.5) s.risk.trailingStopPct = pick(rng, [8, 10, 12, 15]);
      else s.risk.stopLossPct = pick(rng, [6, 10, 12]);
      s.risk.cooldownSessions = pick(rng, [5, 10]);
      if (rng() > 0.65) s.risk.maxDrawdownCashPct = pick(rng, [15, 20, 25]);
    }

    // Apply global regimeGateMode override
    if (regimeGateMode === 'none') {
      s.regimeFilter.conditions = [];
    } else if (regimeGateMode === 'bench_sma200' && s.regimeFilter.conditions.length === 0) {
      s.regimeFilter.conditions = [
        {
          id: `disc_rg_${idx}`,
          left: { id: 'close', lookback: 1 },
          op: '>',
          rightType: 'indicator',
          rightIndicator: { id: 'sma', lookback: 200 },
          enabled: true,
        },
      ];
    } else if (regimeGateMode === 'pos_return' && s.entryFilter.conditions.length === 0) {
      s.entryFilter.conditions = [
        {
          id: `disc_pr_${idx}`,
          left: { id: 'price_return', lookback: 126 },
          op: '>',
          rightType: 'constant',
          rightValue: 0,
          enabled: true,
        },
      ];
    }

    s.schedule.frequency = freq;
    s.schedule.anchor = 'last_trading_day';
    s.schedule.rebalanceMode = 'full';
    s.ranking = {
      enabled: true,
      indicator: rankSpec,
      direction,
      tieBreaker: 'alphabetical',
    };
    s.portfolio.maxHoldings = topK;
    s.portfolio.weighting = weighting;
    s.execution.timing = 'next_open';
    s.execution.delaySessions = 0;
    applyCostOverride(s);

    const dedupKey = JSON.stringify({
      archetype,
      freq,
      topK,
      weighting,
      vl: weighting === 'inverse_vol' ? s.portfolio.volLookback : 0,
      ind: rankSpec,
      dir: direction,
      e: s.entryFilter.conditions.map((c) => [c.left.id, c.left.lookback, c.op, c.rightValue, c.rightIndicator?.id, c.rightIndicator?.lookback]),
      r: s.regimeFilter.conditions.map((c) => [c.rightIndicator?.id, c.rightIndicator?.lookback]),
      tsl: s.risk.trailingStopPct,
      sl: s.risk.stopLossPct,
      tp: s.risk.takeProfitPct,
      mdd: s.risk.maxDrawdownCashPct,
      cd: s.risk.cooldownSessions,
      oa: s.portfolio.otherwiseAction,
      bps: s.execution.allInBpsPerSide,
    });
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const id = `strat_disc_${config.seed}_${idx}`;
    const shortName = `${namePrefix} · ${specShortLabel(rankSpec)} · Top${topK} · ${freqLabel(freq)}`;
    s.id = id;
    s.familyId = `fam_disc_${config.seed}`;
    s.name = shortName;
    s.description = `Auto-generated ${DISCOVERY_ARCHETYPES[archetype].label} candidate (seed ${config.seed}).`;
    s.englishText = english;
    s.status = 'active';
    s.version = 1;
    s.tags = ['discovered', archetype, `seed-${config.seed}`];
    s.folder = 'Discovery';
    s.favorite = false;
    s.createdAt = new Date().toISOString();
    s.updatedAt = s.createdAt;

    out.push({ archetype, strategy: s });
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/*  Ultra-fast typed-array simulation kernel + O(N) indicator memoization     */
/* -------------------------------------------------------------------------- */

interface FastSymbolData {
  symbol: string;
  n: number;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  divOnDate: Float64Array; // ex-date dividend per share
  divPayIdx: Int32Array;   // pay-date index in eval timeline (-1 if none)
  tradable: Uint8Array;
  pitAllowed: Uint8Array;
  indicatorCache: Map<string, Float64Array>;
}

interface DiscoveryMarketCache {
  dates: string[]; // all dates sorted ascending
  evalStartIdx: number;
  evalLen: number;
  symbols: string[]; // universe + optional defensive
  universeIdxs: number[];
  defensiveIdx: number; // -1 if none/cash
  benchSymbol: string;
  benchData: FastSymbolData | null;
  symData: FastSymbolData[];
  symIndex: Map<string, number>;
  scheduleCache: Map<ScheduleFrequency, Uint8Array>;
  benchDailyReturn: Float64Array;
  benchCagr: number | null;
  benchMaxDrawdown: number;
  benchSharpe: number | null;
  applySplits: boolean;
  skipDividends: boolean;
  isPractice: boolean;
  isEtfUniverse: boolean;
  withinBoundary: boolean;
  yearsElapsed: number;
}

function cmpIso(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function specKey(spec: IndicatorSpec): string {
  return `${spec.id}:${spec.lookback}:${spec.skip ?? 0}:${spec.lookback2 ?? 0}`;
}

function computeIndicatorSeriesFast(
  sd: FastSymbolData,
  spec: IndicatorSpec,
  benchClose: Float64Array | null
): Float64Array {
  const key = specKey(spec);
  const cached = sd.indicatorCache.get(key);
  if (cached) return cached;

  const { n, close, high, low } = sd;
  const out = new Float64Array(n);
  out.fill(NaN);
  const lb = spec.lookback;

  switch (spec.id) {
    case 'close': {
      out.set(close);
      break;
    }
    case 'price_return':
    case 'total_return': {
      for (let i = lb; i < n; i++) {
        const p = close[i - lb];
        const c = close[i];
        if (p > 0 && Number.isFinite(c)) out[i] = c / p - 1;
      }
      break;
    }
    case 'roc': {
      for (let i = lb; i < n; i++) {
        const p = close[i - lb];
        const c = close[i];
        if (p > 0 && Number.isFinite(c)) out[i] = ((c - p) / p) * 100;
      }
      break;
    }
    case 'skip_return': {
      const skip = Math.max(0, spec.skip ?? 21);
      if (lb > skip) {
        for (let i = lb; i < n; i++) {
          const p = close[i - lb];
          const c = close[i - skip];
          if (p > 0 && Number.isFinite(c)) out[i] = c / p - 1;
        }
      }
      break;
    }
    case 'sma': {
      let sum = 0;
      let valid = 0;
      for (let i = 0; i < n; i++) {
        const v = close[i];
        if (Number.isFinite(v)) {
          sum += v;
          valid++;
        }
        if (i >= lb) {
          const ov = close[i - lb];
          if (Number.isFinite(ov)) {
            sum -= ov;
            valid--;
          }
        }
        if (i >= lb - 1 && valid === lb) out[i] = sum / lb;
      }
      break;
    }
    case 'ema': {
      if (lb >= 1) {
        const k = 2 / (lb + 1);
        let sum = 0;
        let cnt = 0;
        let prev = NaN;
        for (let i = 0; i < n; i++) {
          const v = close[i];
          if (!Number.isFinite(v)) {
            prev = NaN;
            sum = 0;
            cnt = 0;
            continue;
          }
          if (!Number.isFinite(prev)) {
            sum += v;
            cnt++;
            if (cnt === lb) {
              prev = sum / lb;
              out[i] = prev;
            }
          } else {
            prev = v * k + prev * (1 - k);
            out[i] = prev;
          }
        }
      }
      break;
    }
    case 'rsi': {
      if (lb >= 1 && n > lb) {
        let start = -1;
        for (let i = 0; i < n; i++) {
          if (Number.isFinite(close[i])) {
            start = i;
            break;
          }
        }
        if (start >= 0 && start + lb < n) {
          let gains = 0;
          let losses = 0;
          let seeded = false;
          let validRun = 0;
          let avgG = 0;
          let avgL = 0;
          for (let i = start + 1; i < n; i++) {
            const c0 = close[i - 1];
            const c1 = close[i];
            if (!Number.isFinite(c0) || !Number.isFinite(c1)) {
              gains = 0;
              losses = 0;
              validRun = 0;
              seeded = false;
              continue;
            }
            const d = c1 - c0;
            const g = d > 0 ? d : 0;
            const l = d < 0 ? -d : 0;
            if (!seeded) {
              gains += g;
              losses += l;
              validRun++;
              if (validRun === lb) {
                avgG = gains / lb;
                avgL = losses / lb;
                seeded = true;
                out[i] = avgL === 0 ? (avgG === 0 ? 50 : 100) : 100 - 100 / (1 + avgG / avgL);
              }
            } else {
              avgG = (avgG * (lb - 1) + g) / lb;
              avgL = (avgL * (lb - 1) + l) / lb;
              out[i] = avgL === 0 ? (avgG === 0 ? 50 : 100) : 100 - 100 / (1 + avgG / avgL);
            }
          }
        }
      }
      break;
    }
    case 'volatility':
    case 'downside_vol':
    case 'rolling_sharpe':
    case 'vol_adj_momentum':
    case 'momentum_consistency': {
      if (lb >= 2 && n > lb) {
        const rets = new Float64Array(n);
        rets.fill(NaN);
        for (let i = 1; i < n; i++) {
          if (close[i - 1] > 0 && Number.isFinite(close[i])) {
            rets[i] = close[i] / close[i - 1] - 1;
          }
        }
        let sum = 0;
        let sumSq = 0;
        let downSq = 0;
        let posCnt = 0;
        let valid = 0;
        for (let i = 1; i < n; i++) {
          const r = rets[i];
          if (Number.isFinite(r)) {
            sum += r;
            sumSq += r * r;
            if (r < 0) downSq += r * r;
            if (r > 0) posCnt++;
            valid++;
          }
          if (i > lb) {
            const or = rets[i - lb];
            if (Number.isFinite(or)) {
              sum -= or;
              sumSq -= or * or;
              if (or < 0) downSq -= or * or;
              if (or > 0) posCnt--;
              valid--;
            }
          }
          if (i >= lb && valid === lb) {
            if (spec.id === 'momentum_consistency') {
              out[i] = posCnt / lb;
            } else if (spec.id === 'downside_vol') {
              out[i] = Math.sqrt(Math.max(0, downSq) / lb) * Math.sqrt(252);
            } else {
              const mean = sum / lb;
              const variance = Math.max(0, (sumSq - sum * mean) / (lb - 1));
              const sd = Math.sqrt(variance);
              if (spec.id === 'volatility') {
                out[i] = sd * Math.sqrt(252);
              } else if (sd > 1e-12) {
                if (spec.id === 'rolling_sharpe') {
                  out[i] = (mean / sd) * Math.sqrt(252);
                } else {
                  const prev = close[i - lb];
                  if (prev > 0) out[i] = (close[i] / prev - 1) / (sd * Math.sqrt(252));
                }
              }
            }
          }
        }
      }
      break;
    }
    case 'bollinger_pctb': {
      if (lb >= 2) {
        let sum = 0;
        let sumSq = 0;
        let valid = 0;
        for (let i = 0; i < n; i++) {
          const v = close[i];
          if (Number.isFinite(v)) {
            sum += v;
            sumSq += v * v;
            valid++;
          }
          if (i >= lb) {
            const ov = close[i - lb];
            if (Number.isFinite(ov)) {
              sum -= ov;
              sumSq -= ov * ov;
              valid--;
            }
          }
          if (i >= lb - 1 && valid === lb) {
            const mean = sum / lb;
            const sd = Math.sqrt(Math.max(0, sumSq / lb - mean * mean));
            const up = mean + 2 * sd;
            const lo = mean - 2 * sd;
            out[i] = up === lo ? 0.5 : (close[i] - lo) / (up - lo);
          }
        }
      }
      break;
    }
    case 'stochastic_k': {
      for (let i = lb - 1; i < n; i++) {
        let hi = -Infinity;
        let lo = Infinity;
        for (let j = i - lb + 1; j <= i; j++) {
          if (high[j] > hi) hi = high[j];
          if (low[j] < lo) lo = low[j];
        }
        if (Number.isFinite(hi) && Number.isFinite(lo) && Number.isFinite(close[i])) {
          out[i] = hi === lo ? 50 : ((close[i] - lo) / (hi - lo)) * 100;
        }
      }
      break;
    }
    case 'high_52w_dist': {
      for (let i = lb - 1; i < n; i++) {
        let hi = -Infinity;
        for (let j = i - lb + 1; j <= i; j++) {
          if (high[j] > hi) hi = high[j];
        }
        if (hi > 0 && Number.isFinite(close[i])) out[i] = close[i] / hi - 1;
      }
      break;
    }
    case 'drawdown': {
      for (let i = lb - 1; i < n; i++) {
        let peak = -Infinity;
        for (let j = i - lb + 1; j <= i; j++) {
          if (close[j] > peak) peak = close[j];
        }
        if (peak > 0 && Number.isFinite(close[i])) out[i] = close[i] / peak - 1;
      }
      break;
    }
    case 'reg_slope':
    case 'r_squared': {
      if (lb >= 3) {
        const xMean = (lb - 1) / 2;
        let sxx = 0;
        for (let k = 0; k < lb; k++) {
          const dx = k - xMean;
          sxx += dx * dx;
        }
        const logC = new Float64Array(n);
        for (let i = 0; i < n; i++) logC[i] = close[i] > 0 ? Math.log(close[i]) : NaN;
        for (let i = lb - 1; i < n; i++) {
          let ySum = 0;
          let ok = true;
          for (let k = 0; k < lb; k++) {
            const y = logC[i - lb + 1 + k];
            if (!Number.isFinite(y)) {
              ok = false;
              break;
            }
            ySum += y;
          }
          if (!ok) continue;
          const yMean = ySum / lb;
          let syy = 0;
          let sxy = 0;
          for (let k = 0; k < lb; k++) {
            const dx = k - xMean;
            const dy = logC[i - lb + 1 + k] - yMean;
            syy += dy * dy;
            sxy += dx * dy;
          }
          if (spec.id === 'reg_slope') out[i] = (sxy / sxx) * 252;
          else out[i] = syy === 0 ? 0 : (sxy * sxy) / (sxx * syy);
        }
      }
      break;
    }
    case 'beta':
    case 'correlation': {
      if (benchClose && lb >= 5 && n > lb) {
        const rs = new Float64Array(n);
        const rb = new Float64Array(n);
        rs.fill(NaN);
        rb.fill(NaN);
        for (let i = 1; i < n; i++) {
          if (close[i - 1] > 0 && close[i] > 0) rs[i] = close[i] / close[i - 1] - 1;
          if (benchClose[i - 1] > 0 && benchClose[i] > 0) rb[i] = benchClose[i] / benchClose[i - 1] - 1;
        }
        let sS = 0, sB = 0, sSS = 0, sBB = 0, sSB = 0, valid = 0;
        for (let i = 1; i < n; i++) {
          const x = rs[i], y = rb[i];
          if (Number.isFinite(x) && Number.isFinite(y)) {
            sS += x; sB += y; sSS += x * x; sBB += y * y; sSB += x * y; valid++;
          }
          if (i > lb) {
            const ox = rs[i - lb], oy = rb[i - lb];
            if (Number.isFinite(ox) && Number.isFinite(oy)) {
              sS -= ox; sB -= oy; sSS -= ox * ox; sBB -= oy * oy; sSB -= ox * oy; valid--;
            }
          }
          if (i >= lb && valid === lb) {
            const ms = sS / lb;
            const mb = sB / lb;
            const cov = sSB - lb * ms * mb;
            const vs = Math.max(0, sSS - lb * ms * ms);
            const vb = Math.max(0, sBB - lb * mb * mb);
            if (vb > 1e-16) {
              if (spec.id === 'beta') out[i] = cov / vb;
              else if (vs > 1e-16) out[i] = cov / Math.sqrt(vs * vb);
            }
          }
        }
      }
      break;
    }
    default:
      break;
  }

  sd.indicatorCache.set(key, out);
  return out;
}

function buildDiscoveryMarketCache(
  baseStrategy: StrategyDefinition,
  dataset: Dataset,
  pitMembership?: PitMembershipFile
): DiscoveryMarketCache {
  const enforceBoundary = baseStrategy.workspace === 'research';
  const reqStart = baseStrategy.dateRange.start || dataset.meta.startDate;
  const reqEnd = baseStrategy.dateRange.end || dataset.meta.endDate;
  const effectiveEnd = enforceBoundary && reqEnd > HISTORICAL_POOL_END ? HISTORICAL_POOL_END : reqEnd;
  const effectiveStart = enforceBoundary && reqStart < HISTORICAL_POOL_START ? HISTORICAL_POOL_START : reqStart;

  const symbolsSet = new Set<string>(baseStrategy.universe);
  if (baseStrategy.defensiveSymbol && baseStrategy.defensiveSymbol !== 'CASH' && dataset.instruments[baseStrategy.defensiveSymbol]) {
    symbolsSet.add(baseStrategy.defensiveSymbol);
  }
  const allSyms = Array.from(symbolsSet);
  const benchSym = baseStrategy.benchmarkSymbol;

  const dateSet = new Set<string>();
  const rawBarsBySym = new Map<string, Array<{ date: string; open: number; high: number; low: number; close: number; stale?: boolean; suspended?: boolean }>>();

  const collect = (sym: string) => {
    const inst = dataset.instruments[sym];
    if (!inst) return;
    const bars = inst.bars
      .filter((b) => {
        if (enforceBoundary && b.date > HISTORICAL_POOL_END) return false;
        if (b.date > effectiveEnd) return false;
        if (enforceBoundary && b.availableAt && b.availableAt.slice(0, 10) > HISTORICAL_POOL_END) return false;
        return true;
      })
      .sort((a, b) => cmpIso(a.date, b.date));
    rawBarsBySym.set(sym, bars);
    for (let i = 0; i < bars.length; i++) dateSet.add(bars[i].date);
  };
  for (const s of allSyms) collect(s);
  if (benchSym && !rawBarsBySym.has(benchSym)) collect(benchSym);

  const dates = Array.from(dateSet).sort(cmpIso);
  const dateToIdx = new Map<string, number>();
  for (let i = 0; i < dates.length; i++) dateToIdx.set(dates[i], i);

  const evalStartIdx = Math.max(0, dates.findIndex((d) => d >= effectiveStart));
  const evalLen = Math.max(1, dates.length - evalStartIdx);
  const n = dates.length;

  // Precompute point-in-time membership sets once per evaluation date (avoids O(symbols * dates) rebuilds)
  const pitSetsByDate: Array<Set<string> | null> =
    baseStrategy.pitMembership?.enabled && pitMembership
      ? dates.map((d, t) =>
          t >= evalStartIdx ? getPitMemberSetOnDate(pitMembership, baseStrategy.pitMembership!.index, d) : null
        )
      : [];

  const buildSymbol = (sym: string): FastSymbolData => {
    const inst = dataset.instruments[sym];
    const bars = rawBarsBySym.get(sym) ?? [];
    const open = new Float64Array(n); open.fill(NaN);
    const high = new Float64Array(n); high.fill(NaN);
    const low = new Float64Array(n); low.fill(NaN);
    const close = new Float64Array(n); close.fill(NaN);
    const divOnDate = new Float64Array(n);
    const divPayIdx = new Int32Array(n); divPayIdx.fill(-1);
    const tradable = new Uint8Array(n);
    const pitAllowed = new Uint8Array(n);
    pitAllowed.fill(1);

    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const ti = dateToIdx.get(b.date);
      if (ti === undefined) continue;
      open[ti] = b.open;
      high[ti] = b.high;
      low[ti] = b.low;
      close[ti] = b.close;
      tradable[ti] = inst?.tradable && !b.stale && !b.suspended && b.close > 0 ? 1 : 0;
    }

    if (inst && dataset.meta.adjustmentConvention !== 'total_return_adjusted') {
      for (const div of inst.dividends) {
        const ei = dateToIdx.get(div.exDate);
        if (ei === undefined || div.amount <= 0) continue;
        divOnDate[ei] += div.amount;
        // Find pay date >= payDate
        let pi = dateToIdx.get(div.payDate);
        if (pi === undefined) {
          for (let k = ei; k < n; k++) {
            if (dates[k] >= div.payDate) {
              pi = k;
              break;
            }
          }
        }
        if (pi !== undefined) divPayIdx[ei] = pi;
      }
    }

    if (pitSetsByDate.length > 0) {
      const symUp = sym.toUpperCase();
      for (let t = evalStartIdx; t < n; t++) {
        const mset = pitSetsByDate[t];
        pitAllowed[t] = mset && mset.has(symUp) ? 1 : 0;
      }
    }

    return {
      symbol: sym,
      n,
      open,
      high,
      low,
      close,
      divOnDate,
      divPayIdx,
      tradable,
      pitAllowed,
      indicatorCache: new Map(),
    };
  };

  const symData = allSyms.map(buildSymbol);
  const symIndex = new Map<string, number>();
  allSyms.forEach((s, i) => symIndex.set(s, i));
  const benchData = benchSym && rawBarsBySym.has(benchSym)
    ? symIndex.has(benchSym)
      ? symData[symIndex.get(benchSym)!]
      : buildSymbol(benchSym)
    : null;

  const universeIdxs = baseStrategy.universe
    .map((s) => symIndex.get(s))
    .filter((i): i is number => i !== undefined);
  const defensiveIdx =
    baseStrategy.defensiveSymbol && baseStrategy.defensiveSymbol !== 'CASH'
      ? symIndex.get(baseStrategy.defensiveSymbol) ?? -1
      : -1;

  // Exact benchmark series from runBacktest (runs once!)
  const benchDailyReturn = new Float64Array(evalLen);
  let benchCagr: number | null = null;
  let benchMaxDrawdown = 0;
  let benchSharpe: number | null = null;
  if (benchSym && dataset.instruments[benchSym]) {
    const benchStrat: StrategyDefinition = {
      ...baseStrategy,
      id: `${baseStrategy.id}_disc_bench`,
      name: `Benchmark (${benchSym})`,
      universe: [benchSym],
      defensiveSymbol: 'CASH',
      schedule: {
        frequency: 'daily',
        anchor: 'last_trading_day',
        offsetDays: 0,
        rebalanceMode: 'signal_only',
        bandPct: 0,
        minHoldSessions: 0,
      },
      ranking: { enabled: false, indicator: { id: 'price_return', lookback: 1 }, direction: 'desc', tieBreaker: 'alphabetical' },
      entryFilter: { id: 'be', combinator: 'AND', conditions: [] },
      exitFilter: { id: 'bx', combinator: 'AND', conditions: [] },
      regimeFilter: { id: 'br', combinator: 'AND', conditions: [] },
      rulesTree: [],
      portfolio: { ...baseStrategy.portfolio, maxHoldings: 1, minHoldings: 1, weighting: 'equal', otherwiseAction: 'cash' },
      risk: { stopLossPct: null, trailingStopPct: null, takeProfitPct: null, maxDrawdownCashPct: null, cooldownSessions: 0 },
    };
    const benchRun = runBacktest(benchStrat, dataset, { skipBenchmark: true, runType: 'control', pitMembership });
    benchCagr = benchRun.metrics.cagr;
    benchMaxDrawdown = benchRun.metrics.maxDrawdown;
    benchSharpe = benchRun.metrics.sharpe;
    const bMap = new Map<string, number>();
    for (const d of benchRun.daily) bMap.set(d.date, d.dailyReturn);
    for (let i = 0; i < evalLen; i++) {
      benchDailyReturn[i] = bMap.get(dates[evalStartIdx + i]) ?? 0;
    }
  }

  const evalDates = dates.slice(evalStartIdx);
  const msSpan =
    evalDates.length > 1
      ? Date.parse(evalDates[evalDates.length - 1]) - Date.parse(evalDates[0])
      : 0;
  const yearsElapsed = msSpan > 0 ? msSpan / (365.25 * 24 * 3600 * 1000) : evalDates.length / 252;

  const isPractice = dataset.meta.synthetic;
  const isEtfUniverse =
    dataset.meta.name.toLowerCase().includes('etf') ||
    (baseStrategy.universe.length > 0 && baseStrategy.universe.every((t) => KNOWN_ETF_TICKERS.has(t.toUpperCase())));

  return {
    dates,
    evalStartIdx,
    evalLen,
    symbols: allSyms,
    universeIdxs,
    defensiveIdx,
    benchSymbol: benchSym,
    benchData,
    symData,
    symIndex,
    scheduleCache: new Map(),
    benchDailyReturn,
    benchCagr,
    benchMaxDrawdown,
    benchSharpe,
    applySplits:
      dataset.meta.adjustmentConvention !== 'split_adjusted' &&
      dataset.meta.adjustmentConvention !== 'total_return_adjusted',
    skipDividends: dataset.meta.adjustmentConvention === 'total_return_adjusted',
    isPractice,
    isEtfUniverse,
    withinBoundary: !(enforceBoundary && reqEnd > HISTORICAL_POOL_END),
    yearsElapsed,
  };
}

function getScheduleMask(cache: DiscoveryMarketCache, freq: ScheduleFrequency): Uint8Array {
  const existing = cache.scheduleCache.get(freq);
  if (existing) return existing;
  const evalDates = cache.dates.slice(cache.evalStartIdx);
  const set = computeScheduleDates(evalDates, freq, 'last_trading_day', 0);
  const mask = new Uint8Array(cache.evalLen);
  for (let i = 0; i < cache.evalLen; i++) {
    if (set.has(evalDates[i])) mask[i] = 1;
  }
  cache.scheduleCache.set(freq, mask);
  return mask;
}

function computeFastTrustScore(
  metrics: DiscoverySummaryMetrics,
  strategy: StrategyDefinition,
  cache: DiscoveryMarketCache,
  dataset: Dataset,
  engineChecks: EngineCheckResult[] | null,
  ledger: ResearchLedgerEntry[],
  budgets: ResearchBudgets,
  forwardTests: ForwardTestRecord[]
): TrustScoreSummary {
  const isPractice = cache.isPractice;
  const anyCheckFailed = engineChecks !== null && engineChecks.some((c) => !c.passed);
  const allChecksPassed = engineChecks !== null && engineChecks.length > 0 && !anyCheckFailed;
  const calcFailed = anyCheckFailed;

  const accountingPts = 6;
  const timingPts = 6;
  const enginePts = allChecksPassed ? 5 : 0;
  const cappedRatio = metrics.fillCount > 0 ? metrics.cappedFillCount / metrics.fillCount : 0;
  const gapPts = metrics.cappedFillCount === 0 ? 3 : cappedRatio <= 0.02 ? 1 : 0;
  const calcEarned = accountingPts + timingPts + enginePts + gapPts;

  const hasPit = strategy.pitMembership?.enabled === true;
  const dataReadinessPts = isPractice
    ? 0
    : dataset.meta.readiness === 'invalid'
    ? 0
    : dataset.meta.readiness === 'verified'
    ? 8
    : dataset.meta.readiness === 'limited'
    ? 3
    : 1;
  const boundaryPts = cache.withinBoundary ? 6 : 0;
  const survivorshipPts = isPractice
    ? 0
    : hasPit
    ? dataset.meta.readiness === 'verified'
      ? 6
      : 2
    : cache.isEtfUniverse
    ? 4
    : 0;
  const dataEarned = dataReadinessPts + boundaryPts + survivorshipPts;

  const years = metrics.yearsElapsed;
  const sampleSpanPts = isPractice ? 0 : years >= 20 ? 8 : years >= 15 ? 5 : years >= 10 ? 3 : years >= 5 ? 1 : 0;
  const tradesPts = isPractice
    ? 0
    : metrics.closedTradeCount >= 300
    ? 6
    : metrics.closedTradeCount >= 150
    ? 4
    : metrics.closedTradeCount >= 75
    ? 2
    : 0;
  const distinctHashes = new Set(
    ledger.filter((e) => e.workspace === 'research' && e.kind === 'run').map((e) => e.configHash).filter(Boolean)
  ).size;
  const withinBudget = distinctHashes <= budgets.maxDistinctConfigs;
  const selectionPts = isPractice
    ? 0
    : budgets.priorExternalUsageReconciled
    ? distinctHashes <= 2
      ? 6
      : distinctHashes <= 5
      ? 4
      : withinBudget
      ? 2
      : 0
    : distinctHashes <= 3
    ? 1
    : 0;

  const tStat = metrics.tStat;
  const diffPp = metrics.cagrDiffPp;
  const tStatPts = isPractice || tStat === null || (diffPp !== null && diffPp <= 0)
    ? 0
    : tStat >= 3.0
    ? 5
    : tStat >= 2.0
    ? 3
    : tStat >= 1.0
    ? 1
    : 0;
  const rigorEarned = sampleSpanPts + tradesPts + selectionPts + tStatPts;

  const effBps = strategy.execution.feeMode === 'all_in_bps'
    ? strategy.execution.allInBpsPerSide
    : strategy.execution.spreadBps + strategy.execution.slippageBps;
  const costPts = isPractice ? 0 : effBps >= 20 ? 5 : effBps >= 10 ? 3 : effBps >= 5 ? 1 : 0;
  const turnover = metrics.annualTurnover;
  const turnoverPts = isPractice || turnover === null ? 0 : turnover <= 2 ? 4 : turnover <= 4 ? 2 : turnover <= 8 ? 1 : 0;
  const effHoldings = metrics.avgHoldings;
  const diversificationPts = isPractice ? 0 : effHoldings >= 10 ? 3 : effHoldings >= 4 ? 2 : effHoldings >= 2 ? 1 : 0;
  const mddMag = Math.abs(metrics.maxDrawdown);
  const tailPts = isPractice
    ? 0
    : mddMag <= 0.15 && metrics.longestUnderwaterSessions <= 252
    ? 3
    : mddMag <= 0.25 && metrics.longestUnderwaterSessions <= 504
    ? 2
    : mddMag <= 0.4
    ? 1
    : 0;
  const realismEarned = costPts + turnoverPts + diversificationPts + tailPts;

  const matchingForward = forwardTests.find((f) => f.strategyId === strategy.id);
  const obsCount = matchingForward?.observations.length ?? 0;
  const forwardEarned = !matchingForward
    ? 0
    : obsCount === 0
    ? 1
    : obsCount < 20
    ? 3
    : obsCount < 60
    ? 7
    : obsCount < 252
    ? 12
    : 20;

  const rawSubtotal = calcEarned + dataEarned + rigorEarned + realismEarned + forwardEarned;

  const penalties: TrustScorePenalty[] = [];
  if (!isPractice && effBps === 0) penalties.push({ id: 'pen_zero_cost', label: 'Zero transaction costs', points: -12, reason: '0 bp/side ignores spreads, fees, and slippage.' });
  else if (!isPractice && effBps < 5) penalties.push({ id: 'pen_thin_cost', label: 'Ultra-thin cost assumption', points: -6, reason: `${effBps} bp/side is unrealistically low.` });
  if (!isPractice && diffPp !== null && diffPp < 0) penalties.push({ id: 'pen_underperf', label: 'Trailed benchmark net of costs', points: -8, reason: `${diffPp.toFixed(2)} pp/yr vs ${strategy.benchmarkSymbol}.` });
  if (!isPractice && !budgets.priorExternalUsageReconciled) penalties.push({ id: 'pen_trials', label: 'Unknown prior research trials', points: -6, reason: 'Offline/external snooping count is unreconciled.' });
  if (!isPractice && (!matchingForward || obsCount === 0)) penalties.push({ id: 'pen_no_forward', label: 'Backtest-only (zero forward proof)', points: -5, reason: 'No post-freeze prospective observations.' });
  if (!isPractice && years < 15) penalties.push({ id: 'pen_short_hist', label: 'Insufficient market history', points: -5, reason: `${years.toFixed(1)} yrs < 15 yrs.` });
  if (!isPractice) penalties.push({ id: 'pen_single_feed', label: 'Unverified single price feed', points: -4, reason: 'No independent second-source audit.' });
  if (!isPractice && !cache.isEtfUniverse && !hasPit) penalties.push({ id: 'pen_survivorship', label: 'Non-PIT single-stock universe', points: -8, reason: 'Survivorship bias risk.' });
  if (!isPractice && metrics.closedTradeCount < 50) penalties.push({ id: 'pen_few_trades', label: 'Underpowered trade sample', points: -6, reason: `Only ${metrics.closedTradeCount} closed trades (< 50).` });

  let knobCount = 0;
  knobCount += strategy.entryFilter.conditions.filter((c) => c.enabled).length;
  knobCount += strategy.exitFilter.conditions.filter((c) => c.enabled).length;
  knobCount += strategy.regimeFilter.conditions.filter((c) => c.enabled).length;
  if (strategy.risk.stopLossPct !== null) knobCount++;
  if (strategy.risk.trailingStopPct !== null) knobCount++;
  if (strategy.risk.takeProfitPct !== null) knobCount++;
  if (strategy.risk.maxDrawdownCashPct !== null) knobCount++;
  if (knobCount >= 6) penalties.push({ id: 'pen_overfit_high', label: 'High rule/stop complexity', points: -6, reason: `${knobCount} active knobs.` });
  else if (knobCount >= 4) penalties.push({ id: 'pen_overfit_med', label: 'Moderate rule complexity', points: -3, reason: `${knobCount} active knobs.` });

  if (!isPractice && turnover !== null && turnover > 6) penalties.push({ id: 'pen_turnover', label: 'Elevated annual turnover', points: -4, reason: `${turnover.toFixed(1)}×/yr.` });
  if (!isPractice && mddMag > 0.35) penalties.push({ id: 'pen_mdd', label: 'Severe max drawdown', points: -5, reason: `${(metrics.maxDrawdown * 100).toFixed(1)}% loss.` });
  if (!isPractice && metrics.cappedFillCount > 0) penalties.push({ id: 'pen_capped', label: 'Gap-up affordability caps', points: -2, reason: `${metrics.cappedFillCount} capped fill(s).` });

  const totalPenalties = penalties.reduce((sum, p) => sum + p.points, 0);
  const preCapScore = Math.max(0, Math.min(100, rawSubtotal + totalPenalties));

  const caps: Array<{ cap: number; reason: string }> = [];
  if (calcFailed) caps.push({ cap: 10, reason: 'Capped at 10: engine fixture check failed.' });
  if (isPractice) caps.push({ cap: 20, reason: 'Capped at 20: synthetic practice data.' });
  if (!isPractice && !cache.withinBoundary) caps.push({ cap: 10, reason: 'Capped at 10: historical boundary violated.' });
  if (!isPractice && dataset.meta.readiness === 'invalid') caps.push({ cap: 15, reason: 'Capped at 15: dataset invalid.' });
  if (!isPractice && (!matchingForward || obsCount < 20)) caps.push({ cap: 49, reason: 'Capped at 49: backtest-only.' });
  if (!isPractice && engineChecks === null) caps.push({ cap: 55, reason: 'Capped at 55: engine checks unrun.' });
  if (!isPractice && tStat !== null && tStat < 2.0) caps.push({ cap: 59, reason: `Capped at 59: t-stat (${tStat.toFixed(2)}) < 2.00.` });

  let capApplied: number | null = null;
  let cappedReason: string | null = null;
  let finalScore = preCapScore;
  if (caps.length > 0) {
    caps.sort((a, b) => a.cap - b.cap);
    capApplied = caps[0].cap;
    if (preCapScore > capApplied) {
      finalScore = capApplied;
      cappedReason = caps[0].reason;
    } else if (calcFailed || isPractice || !cache.withinBoundary) {
      cappedReason = caps[0].reason;
    }
  }
  finalScore = Math.max(0, Math.min(100, Math.round(finalScore)));
  const tier: TrustScoreSummary['tier'] = isPractice
    ? 'System Check'
    : calcFailed
    ? 'Critical'
    : finalScore >= 80
    ? 'Strong'
    : finalScore >= 60
    ? 'Moderate'
    : finalScore >= 40
    ? 'Skeptical'
    : finalScore >= 25
    ? 'Weak'
    : 'Critical';

  return {
    score: finalScore,
    maxScore: 100,
    rawSubtotal,
    totalPenalties,
    preCapScore,
    capApplied,
    tStat,
    tier,
    penalties,
    cappedReason,
    breakdown: [
      { id: 'calculation', label: 'Execution & Accounting', earned: calcEarned, max: 20, detail: `Acct ${accountingPts}/6 · Timing ${timingPts}/6 · Engine ${enginePts}/5 · Gaps ${gapPts}/3` },
      { id: 'data', label: 'Data & Bias Control', earned: dataEarned, max: 20, detail: `Feed ${dataReadinessPts}/8 · Boundary ${boundaryPts}/6 · PIT/Bias ${survivorshipPts}/6` },
      { id: 'rigor', label: 'Statistical Rigor', earned: rigorEarned, max: 25, detail: `Span ${sampleSpanPts}/8 · Trades ${tradesPts}/6 · Trials ${selectionPts}/6 · t-stat ${tStatPts}/5` },
      { id: 'realism', label: 'Realism & Fragility', earned: realismEarned, max: 15, detail: `Cost ${costPts}/5 · Turn ${turnoverPts}/4 · Div ${diversificationPts}/3 · Tail ${tailPts}/3` },
      { id: 'forward', label: 'Forward Evidence', earned: forwardEarned, max: 20, detail: !matchingForward ? 'Not frozen (0/20)' : `${obsCount} post-freeze obs` },
    ],
  };
}

/**
 * High-speed typed-array simulation matching runBacktest's exact timing, costs,
 * dividends, stops, cooldowns, weighting, and analytics definitions.
 */
function simulateCandidateFast(
  strategy: StrategyDefinition,
  cache: DiscoveryMarketCache,
  dailyRetOut?: Float64Array
): DiscoverySummaryMetrics {
  const numSyms = cache.symData.length;
  const evalLen = cache.evalLen;
  const evalStart = cache.evalStartIdx;
  const benchClose = cache.benchData ? cache.benchData.close : null;

  // Precompute indicator series once (memoized on market cache)
  const rankSeries: Float64Array[] = cache.symData.map((sd) =>
    computeIndicatorSeriesFast(sd, strategy.ranking.indicator, benchClose)
  );
  const invVolSeries: Float64Array[] | null =
    strategy.portfolio.weighting === 'inverse_vol'
      ? cache.symData.map((sd) =>
          computeIndicatorSeriesFast(sd, { id: 'volatility', lookback: strategy.portfolio.volLookback }, null)
        )
      : null;

  // Entry conditions (up to 1–2 common discovery conditions)
  const entryConds = strategy.entryFilter.conditions.filter((c) => c.enabled).map((c) => ({
    op: c.op,
    rightType: c.rightType,
    rightVal: c.rightValue ?? 0,
    leftSeries: cache.symData.map((sd) => computeIndicatorSeriesFast(sd, c.left, benchClose)),
    rightSeries:
      c.rightType === 'indicator' && c.rightIndicator
        ? cache.symData.map((sd) => computeIndicatorSeriesFast(sd, c.rightIndicator!, benchClose))
        : null,
  }));

  // Regime conditions evaluated on benchmark
  const regimeConds =
    cache.benchData
      ? strategy.regimeFilter.conditions.filter((c) => c.enabled).map((c) => ({
          op: c.op,
          rightType: c.rightType,
          rightVal: c.rightValue ?? 0,
          leftSeries: computeIndicatorSeriesFast(cache.benchData!, c.left, benchClose),
          rightSeries:
            c.rightType === 'indicator' && c.rightIndicator
              ? computeIndicatorSeriesFast(cache.benchData!, c.rightIndicator, benchClose)
              : null,
        }))
      : [];

  const schedMask = getScheduleMask(cache, strategy.schedule.frequency);
  const feeRate =
    strategy.execution.feeMode === 'all_in_bps'
      ? strategy.execution.allInBpsPerSide / 10000
      : (strategy.execution.spreadBps + strategy.execution.slippageBps) / 10000;
  const idleDailyRate = strategy.execution.idleCashAnnualYieldPct > 0 ? strategy.execution.idleCashAnnualYieldPct / 100 / 252 : 0;
  const investableFrac = Math.max(0, 1 - strategy.execution.cashReservePct / 100);
  const maxWeight = strategy.portfolio.maxWeightPct / 100;
  const reinvestDiv = strategy.execution.dividendPolicy === 'reinvest_after_payment';
  const dirDesc = strategy.ranking.direction === 'desc';
  const maxHold = strategy.portfolio.maxHoldings;
  const minHold = strategy.portfolio.minHoldings;
  const weighting = strategy.portfolio.weighting;
  const useDef = strategy.portfolio.otherwiseAction === 'defensive' && cache.defensiveIdx >= 0;
  const stopLossPct = strategy.risk.stopLossPct !== null ? Math.abs(strategy.risk.stopLossPct) : null;
  const trailStopPct = strategy.risk.trailingStopPct !== null ? Math.abs(strategy.risk.trailingStopPct) : null;
  const takeProfitPct = strategy.risk.takeProfitPct !== null ? Math.abs(strategy.risk.takeProfitPct) : null;
  const maxDdCashPct = strategy.risk.maxDrawdownCashPct !== null ? Math.abs(strategy.risk.maxDrawdownCashPct) : null;
  const cooldownSess = strategy.risk.cooldownSessions || 0;
  const minTradeVal = strategy.execution.minTradeValue || 0;

  let cash = strategy.execution.initialCapital;
  let prevCloseEquity = cash;
  const shares = new Float64Array(numSyms);
  const totalCost = new Float64Array(numSyms);
  const highSince = new Float64Array(numSyms);
  const lastClose = new Float64Array(numSyms);
  const cooldownUntil = new Int32Array(numSyms);
  cooldownUntil.fill(-1);

  // Pending next-open order arrays (compact, zero allocation)
  const pendingSell = new Float64Array(numSyms);
  const pendingBuy = new Float64Array(numSyms);
  let hasPendingOrders = false;
  let hasPendingBuy = false;
  let pendingFillIdx = -1;

  // Dividend receivables ring (small list of [payIdx, amount])
  const divQueuePay: number[] = [];
  const divQueueAmt: number[] = [];
  let receivables = 0;
  let needsDivReinvest = false;

  // Seed lastClose from warmup
  for (let s = 0; s < numSyms; s++) {
    const cl = cache.symData[s].close;
    for (let t = evalStart - 1; t >= 0; t--) {
      if (Number.isFinite(cl[t]) && cl[t] > 0) {
        lastClose[s] = cl[t];
        break;
      }
    }
  }

  let peakTwr = 1;
  let twr = 1;
  let maxDd = 0;
  let curUnderwater = 0;
  let longestUnderwater = 0;
  let sumEquity = 0;
  let sumExposure = 0;
  let sumHoldings = 0;
  let sumRet = 0;
  let sumRetSq = 0;
  let sumDownSq = 0;
  let sumExcess = 0;
  let sumExcessSq = 0;
  let totalGrossTraded = 0;
  let closedTrades = 0;
  let fillCount = 0;
  let cappedFillCount = 0;

  // Scratch arrays for ranking
  const eligIdx = new Int32Array(cache.universeIdxs.length);
  const eligVal = new Float64Array(cache.universeIdxs.length);
  const targetW = new Float64Array(numSyms);
  const stopTrig = new Uint8Array(numSyms);
  const rawW = new Float64Array(Math.max(1, maxHold));

  for (let i = 0; i < evalLen; i++) {
    const ti = evalStart + i;

    // 1. Dividend ex-date receivables
    if (!cache.skipDividends) {
      for (let s = 0; s < numSyms; s++) {
        if (shares[s] <= 1e-10) continue;
        const amt = cache.symData[s].divOnDate[ti];
        if (amt > 0) {
          const payIdx = cache.symData[s].divPayIdx[ti];
          if (payIdx >= 0) {
            const total = shares[s] * amt;
            divQueuePay.push(payIdx);
            divQueueAmt.push(total);
            receivables += total;
          }
        }
      }
    }

    // 2. Pay dividends due
    if (divQueuePay.length > 0) {
      for (let d = divQueuePay.length - 1; d >= 0; d--) {
        if (divQueuePay[d] <= ti) {
          const total = divQueueAmt[d];
          cash += total;
          receivables -= total;
          divQueuePay.splice(d, 1);
          divQueueAmt.splice(d, 1);
          if (reinvestDiv) needsDivReinvest = true;
        }
      }
      if (receivables < 1e-9) receivables = 0;
    }

    // 3. Idle cash yield
    if (idleDailyRate > 0 && cash > 0 && i > 0) {
      cash += cash * idleDailyRate;
    }

    // 4. Execute due next-open orders (SELLs first, then BUYs)
    if (hasPendingOrders && pendingFillIdx === i) {
      for (let s = 0; s < numSyms; s++) {
        const sellQty = pendingSell[s];
        if (sellQty <= 0) continue;
        pendingSell[s] = 0;
        const sd = cache.symData[s];
        if (!sd.tradable[ti]) continue;
        const px = sd.open[ti];
        if (!(px > 0)) continue;
        const qty = Math.min(shares[s], sellQty);
        if (qty <= 1e-10) continue;
        const gross = qty * px;
        const fee = gross * feeRate;
        cash += gross - fee;
        const frac = shares[s] > 0 ? qty / shares[s] : 1;
        totalCost[s] = Math.max(0, totalCost[s] * (1 - frac));
        shares[s] -= qty;
        totalGrossTraded += gross;
        fillCount++;
        closedTrades++;
        if (shares[s] <= 1e-9) {
          shares[s] = 0;
          totalCost[s] = 0;
          highSince[s] = 0;
        }
      }
      for (let s = 0; s < numSyms; s++) {
        const buyQty = pendingBuy[s];
        if (buyQty <= 0) continue;
        pendingBuy[s] = 0;
        const sd = cache.symData[s];
        if (!sd.tradable[ti]) continue;
        const px = sd.open[ti];
        if (!(px > 0)) continue;
        let fillQty = buyQty;
        let wasCapped = false;
        const reqTotal = fillQty * px * (1 + feeRate);
        if (reqTotal > cash + 1e-9) {
          fillQty = Math.max(0, cash / (px * (1 + feeRate)));
          fillQty = Math.floor(fillQty * 1e6 + 1e-9) / 1e6;
          wasCapped = true;
        }
        if (fillQty <= 1e-9) continue;
        const gross = fillQty * px;
        if (gross < minTradeVal && !wasCapped) continue;
        const fee = gross * feeRate;
        cash = Math.max(0, cash - gross - fee);
        shares[s] += fillQty;
        totalCost[s] += gross + fee;
        if (px > highSince[s]) highSince[s] = px;
        totalGrossTraded += gross;
        fillCount++;
        if (wasCapped) cappedFillCount++;
      }
      hasPendingOrders = false;
      hasPendingBuy = false;
      pendingFillIdx = -1;
    }

    // 5. Update close prices & mark-to-market equity
    let posVal = 0;
    let holdCnt = 0;
    for (let s = 0; s < numSyms; s++) {
      const c = cache.symData[s].close[ti];
      if (Number.isFinite(c) && c > 0) lastClose[s] = c;
      if (shares[s] > 1e-10) {
        const px = lastClose[s];
        posVal += shares[s] * px;
        holdCnt++;
        if (px > highSince[s]) highSince[s] = px;
      }
    }
    const equity = cash + posVal + receivables;
    const ret = i === 0
      ? (strategy.execution.initialCapital > 0 ? equity / strategy.execution.initialCapital - 1 : 0)
      : prevCloseEquity > 1e-9
      ? equity / prevCloseEquity - 1
      : 0;
    prevCloseEquity = equity;

    if (i > 0 || Math.abs(ret) > 0) twr *= 1 + ret;
    if (twr > peakTwr) peakTwr = twr;
    const dd = peakTwr > 0 ? twr / peakTwr - 1 : 0;
    if (dd < maxDd) maxDd = dd;
    if (dd < -1e-6) {
      curUnderwater++;
      if (curUnderwater > longestUnderwater) longestUnderwater = curUnderwater;
    } else {
      curUnderwater = 0;
    }

    sumEquity += equity;
    sumExposure += equity > 1e-9 ? posVal / equity : 0;
    sumHoldings += holdCnt;
    sumRet += ret;
    sumRetSq += ret * ret;
    if (dailyRetOut) dailyRetOut[i] = ret;
    if (ret < 0) sumDownSq += ret * ret;
    const ex = ret - cache.benchDailyReturn[i];
    sumExcess += ex;
    sumExcessSq += ex * ex;

    // 6. Post-close risk stops
    if (i + 1 >= evalLen) break;
    stopTrig.fill(0);
    if (stopLossPct !== null || trailStopPct !== null || takeProfitPct !== null) {
      for (let s = 0; s < numSyms; s++) {
        if (shares[s] <= 1e-10) continue;
        const px = lastClose[s];
        if (!(px > 0)) continue;
        const avgCost = totalCost[s] / shares[s];
        const pnlPct = avgCost > 0 ? (px / avgCost - 1) * 100 : 0;
        const ddHigh = highSince[s] > 0 ? (px / highSince[s] - 1) * 100 : 0;
        const hit =
          (stopLossPct !== null && pnlPct <= -stopLossPct) ||
          (trailStopPct !== null && ddHigh <= -trailStopPct) ||
          (takeProfitPct !== null && pnlPct >= takeProfitPct);
        if (hit) {
          stopTrig[s] = 1;
          pendingSell[s] = shares[s];
          hasPendingOrders = true;
          pendingFillIdx = i + 1;
          if (cooldownSess > 0) cooldownUntil[s] = i + cooldownSess;
        }
      }
    }

    // 7. Scheduled rebalance decision
    const isSched = schedMask[i] === 1 || needsDivReinvest;
    if (isSched && !hasPendingBuy) {
      needsDivReinvest = false;
      let regimeOk = true;
      for (let c = 0; c < regimeConds.length; c++) {
        const rc = regimeConds[c];
        const lv = rc.leftSeries[ti];
        const rv = rc.rightType === 'constant' ? rc.rightVal : rc.rightSeries![ti];
        if (!Number.isFinite(lv) || !Number.isFinite(rv)) {
          regimeOk = false;
          break;
        }
        const pass = rc.op === '>' ? lv > rv : rc.op === '>=' ? lv >= rv : rc.op === '<' ? lv < rv : lv <= rv;
        if (!pass) {
          regimeOk = false;
          break;
        }
      }
      if (maxDdCashPct !== null && Math.abs(dd) * 100 >= maxDdCashPct) {
        regimeOk = false;
      }

      targetW.fill(0);
      let eligCount = 0;
      if (regimeOk) {
        for (let u = 0; u < cache.universeIdxs.length; u++) {
          const s = cache.universeIdxs[u];
          const sd = cache.symData[s];
          if (!sd.tradable[ti] || !sd.pitAllowed[ti]) continue;
          if (cooldownUntil[s] > i) continue;
          let pass = true;
          for (let c = 0; c < entryConds.length; c++) {
            const ec = entryConds[c];
            const lv = ec.leftSeries[s][ti];
            const rv = ec.rightType === 'constant' ? ec.rightVal : ec.rightSeries![s][ti];
            if (!Number.isFinite(lv) || !Number.isFinite(rv)) {
              pass = false;
              break;
            }
            const ok = ec.op === '>' ? lv > rv : ec.op === '>=' ? lv >= rv : ec.op === '<' ? lv < rv : lv <= rv;
            if (!ok) {
              pass = false;
              break;
            }
          }
          if (!pass) continue;
          const rv = rankSeries[s][ti];
          if (!Number.isFinite(rv)) continue;
          eligIdx[eligCount] = s;
          eligVal[eligCount] = rv;
          eligCount++;
        }
      }

      // Simple insertion sort on tiny universe (typically 7-30 assets)
      for (let a = 1; a < eligCount; a++) {
        const ai = eligIdx[a];
        const av = eligVal[a];
        let b = a - 1;
        while (b >= 0) {
          const bv = eligVal[b];
          const diff = dirDesc ? av - bv : bv - av;
          if (diff > 1e-12 || (Math.abs(diff) <= 1e-12 && cache.symbols[ai] < cache.symbols[eligIdx[b]])) {
            eligIdx[b + 1] = eligIdx[b];
            eligVal[b + 1] = eligVal[b];
            b--;
          } else {
            break;
          }
        }
        eligIdx[b + 1] = ai;
        eligVal[b + 1] = av;
      }

      const selCount = regimeOk ? Math.min(maxHold, eligCount) : 0;
      if (selCount > 0 && selCount >= minHold) {
        let sumW = 0;
        for (let k = 0; k < selCount; k++) {
          const s = eligIdx[k];
          let w = 1;
          if (weighting === 'rank') w = selCount - k;
          else if (weighting === 'momentum') w = Math.max(0.0001, eligVal[k]);
          else if (weighting === 'inverse_vol' && invVolSeries) {
            const v = invVolSeries[s][ti];
            w = Number.isFinite(v) && v > 0.005 ? 1 / v : 1;
          }
          rawW[k] = w;
          sumW += w;
        }
        let assigned = 0;
        for (let k = 0; k < selCount; k++) {
          const s = eligIdx[k];
          const w = sumW > 0 ? Math.min((rawW[k] / sumW) * investableFrac, maxWeight) : 0;
          targetW[s] = w;
          assigned += w;
        }
        if (assigned > investableFrac && assigned > 0) {
          const scale = investableFrac / assigned;
          for (let k = 0; k < selCount; k++) targetW[eligIdx[k]] *= scale;
        }
      } else if (useDef && cache.symData[cache.defensiveIdx].tradable[ti]) {
        targetW[cache.defensiveIdx] = investableFrac;
      }

      // Generate pending orders
      for (let s = 0; s < numSyms; s++) {
        if (stopTrig[s]) continue;
        const curSh = shares[s];
        const tw = targetW[s];
        if (curSh <= 1e-10 && tw <= 0) continue;
        const refPx = lastClose[s];
        if (!(refPx > 0)) continue;
        if (tw <= 0 && curSh > 1e-10) {
          pendingSell[s] = curSh;
          hasPendingOrders = true;
          pendingFillIdx = i + 1;
        } else {
          const targetSh = Math.floor(((equity * tw) / refPx) * 1e6 + 1e-9) / 1e6;
          const delta = targetSh - curSh;
          if (Math.abs(delta) <= 1e-8 || (Math.abs(delta) * refPx < minTradeVal && curSh > 0)) continue;
          if (delta > 0) {
            pendingBuy[s] = delta;
            hasPendingBuy = true;
          } else {
            pendingSell[s] = -delta;
          }
          hasPendingOrders = true;
          pendingFillIdx = i + 1;
        }
      }
    }
  }

  const initCap = strategy.execution.initialCapital;
  const years = cache.yearsElapsed;
  const endingWealth = prevCloseEquity;
  const totalReturn = initCap > 0 ? endingWealth / initCap - 1 : 0;
  const cagr = years > 0 && endingWealth > 0 && initCap > 0 ? Math.pow(endingWealth / initCap, 1 / years) - 1 : null;
  const cagrDiffPp = cagr !== null && cache.benchCagr !== null ? (cagr - cache.benchCagr) * 100 : null;

  const meanRet = sumRet / evalLen;
  const varRet = evalLen > 1 ? Math.max(0, (sumRetSq - evalLen * meanRet * meanRet) / (evalLen - 1)) : 0;
  const sdRet = Math.sqrt(varRet);
  const volatility = sdRet * Math.sqrt(252);
  const sharpe = sdRet > 1e-10 ? (meanRet / sdRet) * Math.sqrt(252) : null;
  const downDev = Math.sqrt(Math.max(0, sumDownSq) / evalLen) * Math.sqrt(252);
  const sortino = downDev > 1e-10 ? (meanRet * 252) / downDev : null;
  const calmar = cagr !== null && Math.abs(maxDd) > 1e-8 ? cagr / Math.abs(maxDd) : null;

  const avgEquity = sumEquity / evalLen;
  const annualTurnover = avgEquity > 1e-9 && years > 0 ? (0.5 * totalGrossTraded) / avgEquity / years : null;

  let tStat: number | null = null;
  if (evalLen >= 20) {
    const meanEx = sumExcess / evalLen;
    const varEx = Math.max(0, (sumExcessSq - evalLen * meanEx * meanEx) / (evalLen - 1));
    const sdEx = Math.sqrt(varEx);
    if (sdEx > 1e-10) tStat = (meanEx / sdEx) * Math.sqrt(evalLen);
  }

  return {
    cagr,
    cagrDiffPp,
    totalReturn,
    endingWealth,
    sharpe,
    sortino,
    calmar,
    maxDrawdown: maxDd,
    volatility,
    annualTurnover,
    closedTradeCount: closedTrades,
    avgHoldings: sumHoldings / evalLen,
    avgExposure: sumExposure / evalLen,
    longestUnderwaterSessions: longestUnderwater,
    yearsElapsed: years,
    tStat,
    cappedFillCount,
    fillCount,
    mcBeatBenchPct: null,
  };
}

function summaryFromFullRun(
  run: BacktestRun,
  trustScore: TrustScoreSummary,
  mcBeatBenchPct: number | null
): DiscoverySummaryMetrics {
  return {
    cagr: run.metrics.cagr,
    cagrDiffPp: run.metrics.cagrDiffPp,
    totalReturn: run.metrics.totalReturn,
    endingWealth: run.metrics.endingWealth,
    sharpe: run.metrics.sharpe,
    sortino: run.metrics.sortino,
    calmar: run.metrics.calmar,
    maxDrawdown: run.metrics.maxDrawdown,
    volatility: run.metrics.volatility,
    annualTurnover: run.metrics.annualTurnover,
    closedTradeCount: run.metrics.closedTradeCount,
    avgHoldings: run.metrics.avgHoldings,
    avgExposure: run.metrics.avgExposure,
    longestUnderwaterSessions: run.metrics.longestUnderwaterSessions,
    yearsElapsed: run.metrics.yearsElapsed,
    tStat: trustScore.tStat,
    cappedFillCount: run.metrics.cappedFillCount,
    fillCount: run.metrics.fillCount,
    mcBeatBenchPct,
  };
}

function norm(val: number, min: number, max: number): number {
  if (!Number.isFinite(val) || max - min < 1e-12) return 0.5;
  return Math.max(0, Math.min(1, (val - min) / (max - min)));
}

function median(vals: number[]): number | null {
  if (vals.length === 0) return null;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

function pickBest<T>(items: T[], scoreFn: (item: T) => number | null): T | null {
  let best: T | null = null;
  let bestScore = -Infinity;
  for (const item of items) {
    const s = scoreFn(item);
    if (s === null || !Number.isFinite(s)) continue;
    if (s > bestScore) {
      bestScore = s;
      best = item;
    }
  }
  return best;
}

function candidateSignature(c: DiscoveryCandidate): string {
  return `${c.name}|${(c.metrics.cagr ?? 0).toFixed(4)}|${(c.metrics.sharpe ?? 0).toFixed(3)}|${c.metrics.maxDrawdown.toFixed(4)}`;
}

function pickTopDistinct(
  items: DiscoveryCandidate[],
  scoreFn: (item: DiscoveryCandidate) => number | null,
  limit = 3,
  pinnedFirst?: DiscoveryCandidate | null
): DiscoveryCandidate[] {
  const result: DiscoveryCandidate[] = [];
  const seenIds = new Set<string>();
  const seenSigs = new Set<string>();
  if (pinnedFirst) {
    result.push(pinnedFirst);
    seenIds.add(pinnedFirst.id);
    seenSigs.add(candidateSignature(pinnedFirst));
  }
  const scored: Array<{ item: DiscoveryCandidate; score: number }> = [];
  for (const item of items) {
    const s = scoreFn(item);
    if (s === null || !Number.isFinite(s)) continue;
    scored.push({ item, score: s });
  }
  scored.sort((a, b) => b.score - a.score);
  for (const { item } of scored) {
    if (result.length >= limit) break;
    if (seenIds.has(item.id)) continue;
    const sig = candidateSignature(item);
    if (seenSigs.has(sig)) continue;
    seenIds.add(item.id);
    seenSigs.add(sig);
    result.push(item);
  }
  // If fewer than `limit` distinct signatures exist in the pool, backfill with distinct IDs
  if (result.length < limit) {
    for (const { item } of scored) {
      if (result.length >= limit) break;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      result.push(item);
    }
  }
  return result;
}

const OBJECTIVE_SCORERS: Record<
  DiscoveryObjective,
  { activeOnly: boolean; score: (c: DiscoveryCandidate) => number | null }
> = {
  pure_return: { activeOnly: false, score: (c) => c.metrics.cagr },
  sharpe: { activeOnly: false, score: (c) => c.metrics.sharpe },
  trust: {
    activeOnly: false,
    score: (c) => c.trustScore.score * 1000 + ((c.trustScore.tStat ?? -5) + 5) * 10 + ((c.metrics.sharpe ?? -5) + 5),
  },
  least_drawdown: {
    activeOnly: true,
    score: (c) => c.metrics.maxDrawdown * 1000 + (c.metrics.cagr ?? 0),
  },
  calmar: { activeOnly: false, score: (c) => c.metrics.calmar },
  sortino: { activeOnly: true, score: (c) => c.metrics.sortino },
  tstat: { activeOnly: false, score: (c) => c.metrics.tStat },
  lowest_turnover: {
    activeOnly: true,
    score: (c) => (c.metrics.annualTurnover !== null ? -c.metrics.annualTurnover : null),
  },
};

/**
 * Hydrates a single DiscoveryCandidate with the exact full audit-grade BacktestRun
 * and evaluateTrustEvidence result.
 */
export function hydrateDiscoveryCandidate(
  candidate: DiscoveryCandidate,
  dataset: Dataset,
  opts?: {
    pitMembership?: PitMembershipFile;
    engineChecks?: EngineCheckResult[] | null;
    ledger?: ResearchLedgerEntry[];
    budgets?: ResearchBudgets;
    forwardTests?: ForwardTestRecord[];
    mcSeed?: number;
    mcPaths?: number;
    mcPlan?: PairedMcPlan | null;
  }
): DiscoveryCandidate {
  if (candidate.hydrated && candidate.run) return candidate;
  const run = runBacktest(candidate.strategy, dataset, {
    runType: 'simulation',
    runName: candidate.strategy.name,
    pitMembership: opts?.pitMembership,
  });
  const trustEval = evaluateTrustEvidence(
    run,
    dataset,
    opts?.engineChecks ?? null,
    opts?.ledger ?? [],
    opts?.budgets ?? DEFAULT_RESEARCH_BUDGETS,
    opts?.forwardTests ?? []
  );

  let mcBeatBenchPct = candidate.metrics.mcBeatBenchPct;
  if (run.daily.length > 42) {
    const plan =
      opts?.mcPlan !== undefined
        ? opts.mcPlan
        : buildPairedMcPlan(
            run.daily.map((d) => d.benchmarkReturn),
            opts?.mcSeed ?? 2027,
            opts?.mcPaths ?? DEFAULT_DISCOVERY_MC_PATHS
          );
    if (plan) {
      const sRets = new Float64Array(run.daily.length);
      for (let i = 0; i < run.daily.length; i++) sRets[i] = run.daily[i].dailyReturn;
      mcBeatBenchPct = computeMcBeatBenchPct(sRets, plan, new Float64Array(plan.monthCount));
    }
  }

  return {
    ...candidate,
    run,
    trustScore: trustEval.trustScore,
    metrics: summaryFromFullRun(run, trustEval.trustScore, mcBeatBenchPct),
    hydrated: true,
  };
}

/**
 * Executes a fast, reproducible multi-objective strategy discovery sweep (supports 1,000+
 * simulations in ~1–3 seconds inside a Web Worker) and automatically hydrates every
 * unique objective champion with full audit-grade BacktestRun + Trust Score verification.
 */
export function runDiscoverySimulation(
  baseStrategy: StrategyDefinition,
  dataset: Dataset,
  config: DiscoveryConfig,
  opts?: {
    pitMembership?: PitMembershipFile;
    engineChecks?: EngineCheckResult[] | null;
    ledger?: ResearchLedgerEntry[];
    budgets?: ResearchBudgets;
    forwardTests?: ForwardTestRecord[];
    onProgress?: (pct: number, stage: string) => void;
    shouldCancel?: () => boolean;
  }
): DiscoveryResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  opts?.onProgress?.(3, 'Building aligned price & indicator cache...');
  const cache = buildDiscoveryMarketCache(baseStrategy, dataset, opts?.pitMembership);
  const specs = generateDiscoveryCandidates(baseStrategy, config);
  const total = specs.length;

  const budgets: ResearchBudgets = opts?.budgets ?? DEFAULT_RESEARCH_BUDGETS;
  const ledger = opts?.ledger ?? [];
  const engineChecks = opts?.engineChecks ?? null;
  const forwardTests = opts?.forwardTests ?? [];

  const raw: Array<{
    archetype: DiscoveryArchetype;
    strategy: StrategyDefinition;
    metrics: DiscoverySummaryMetrics;
    trustScore: TrustScoreSummary;
  }> = [];

  const mcPaths = Math.min(2000, Math.max(50, Math.round(config.mcPaths ?? DEFAULT_DISCOVERY_MC_PATHS)));
  const mcPlan = buildPairedMcPlan(
    cache.benchDailyReturn,
    config.seed,
    mcPaths,
    DEFAULT_DISCOVERY_MC_HORIZON_YEARS,
    DEFAULT_DISCOVERY_MC_BLOCK_MONTHS
  );
  const dailyRetBuf = new Float64Array(cache.evalLen);
  const logDiffBuf = mcPlan ? new Float64Array(mcPlan.monthCount) : null;

  const progressStep = Math.max(1, Math.floor(total / 25));
  for (let i = 0; i < total; i++) {
    if (opts?.shouldCancel?.()) {
      throw new Error('CANCELLED');
    }
    const { archetype, strategy } = specs[i];
    if (i % progressStep === 0 || i === total - 1) {
      const pct = Math.round(6 + ((i + 1) / total) * 76);
      opts?.onProgress?.(pct, `Simulating + Monte Carlo ${i + 1}/${total}: ${strategy.name}`);
    }
    const metrics = simulateCandidateFast(strategy, cache, dailyRetBuf);
    if (mcPlan && logDiffBuf) {
      metrics.mcBeatBenchPct = computeMcBeatBenchPct(dailyRetBuf, mcPlan, logDiffBuf);
    }
    const trustScore = computeFastTrustScore(metrics, strategy, cache, dataset, engineChecks, ledger, budgets, forwardTests);
    raw.push({ archetype, strategy, metrics, trustScore });
  }

  // Compute batch-relative balanced score (25% CAGR, 25% Sharpe, 25% Drawdown, 25% Trust)
  const cagrs = raw.map((c) => c.metrics.cagr ?? -1);
  const sharpes = raw.map((c) => c.metrics.sharpe ?? -1);
  const mdds = raw.map((c) => c.metrics.maxDrawdown);
  const trusts = raw.map((c) => c.trustScore.score);
  const minCagr = Math.min(...cagrs), maxCagr = Math.max(...cagrs);
  const minSharpe = Math.min(...sharpes), maxSharpe = Math.max(...sharpes);
  const minMdd = Math.min(...mdds), maxMdd = Math.max(...mdds);
  const minTrust = Math.min(...trusts), maxTrust = Math.max(...trusts);

  const candidates: DiscoveryCandidate[] = raw.map((c, i) => {
    const balancedScore = Math.round(
      (norm(c.metrics.cagr ?? minCagr, minCagr, maxCagr) * 0.25 +
        norm(c.metrics.sharpe ?? minSharpe, minSharpe, maxSharpe) * 0.25 +
        norm(c.metrics.maxDrawdown, minMdd, maxMdd) * 0.25 +
        norm(c.trustScore.score, minTrust, maxTrust) * 0.25) *
        100
    );
    return {
      id: `disc_res_${config.seed}_${i + 1}`,
      index: i + 1,
      name: c.strategy.name,
      archetype: c.archetype,
      quickTag: buildStrategyQuickTag(c.strategy),
      strategy: c.strategy,
      metrics: c.metrics,
      trustScore: c.trustScore,
      balancedScore,
      run: null,
      hydrated: false,
    };
  });

  // Identify 8 objective champions using shared objective scorers
  const findChampions = (pool: DiscoveryCandidate[]): DiscoveryChampions => {
    const ap = pool.filter((c) => (c.metrics.cagr ?? -1) > 0 && c.metrics.closedTradeCount >= 10);
    const active = ap.length > 0 ? ap : pool;
    return {
      pure_return: pickBest(pool, OBJECTIVE_SCORERS.pure_return.score),
      sharpe: pickBest(pool, OBJECTIVE_SCORERS.sharpe.score),
      trust: pickBest(pool, OBJECTIVE_SCORERS.trust.score),
      least_drawdown: pickBest(active, OBJECTIVE_SCORERS.least_drawdown.score),
      calmar: pickBest(pool, OBJECTIVE_SCORERS.calmar.score),
      sortino: pickBest(active, OBJECTIVE_SCORERS.sortino.score),
      tstat: pickBest(pool, OBJECTIVE_SCORERS.tstat.score),
      lowest_turnover: pickBest(active, OBJECTIVE_SCORERS.lowest_turnover.score),
    };
  };

  // Automatically hydrate all unique champions via real runBacktest + evaluateTrustEvidence.
  // Loop up to 3 passes so if a small fast-vs-audit delta promotes a new winner, it gets hydrated too.
  let hydratedCount = 0;
  for (let pass = 0; pass < 3; pass++) {
    const currentChampions = findChampions(candidates);
    const toHydrate: string[] = [];
    const seen = new Set<string>();
    for (const c of Object.values(currentChampions)) {
      if (c && !c.hydrated && !seen.has(c.id)) {
        seen.add(c.id);
        toHydrate.push(c.id);
      }
    }
    if (toHydrate.length === 0) break;

    for (let i = 0; i < toHydrate.length; i++) {
      if (opts?.shouldCancel?.()) throw new Error('CANCELLED');
      const cid = toHydrate[i];
      const idx = candidates.findIndex((c) => c.id === cid);
      if (idx >= 0) {
        hydratedCount++;
        const totalEstimate = Math.max(hydratedCount, toHydrate.length);
        opts?.onProgress?.(
          Math.round(84 + Math.min(1, hydratedCount / Math.max(1, totalEstimate)) * 15),
          `Verifying champion ${hydratedCount} with audit engine...`
        );
        candidates[idx] = hydrateDiscoveryCandidate(candidates[idx], dataset, {
          pitMembership: opts?.pitMembership,
          engineChecks,
          ledger,
          budgets,
          forwardTests,
          mcSeed: config.seed,
          mcPaths,
          mcPlan,
        });
      }
    }
  }

  // Re-elect champions cleanly; guarantee every returned champion is audit-hydrated.
  let champions = findChampions(candidates);
  const allHydrated = Object.values(champions).every((c) => !c || c.hydrated);
  if (!allHydrated) {
    const hydratedPool = candidates.filter((c) => c.hydrated);
    if (hydratedPool.length > 0) {
      champions = findChampions(hydratedPool);
    }
  }

  // Build 1st/2nd/3rd distinct podium decks for each objective, pinning champions[obj] as #1
  const activePoolAll = candidates.filter((c) => (c.metrics.cagr ?? -1) > 0 && c.metrics.closedTradeCount >= 10);
  const activeForPodium = activePoolAll.length > 0 ? activePoolAll : candidates;
  const podiums: DiscoveryPodiums = {
    pure_return: pickTopDistinct(candidates, OBJECTIVE_SCORERS.pure_return.score, 3, champions.pure_return),
    sharpe: pickTopDistinct(candidates, OBJECTIVE_SCORERS.sharpe.score, 3, champions.sharpe),
    trust: pickTopDistinct(candidates, OBJECTIVE_SCORERS.trust.score, 3, champions.trust),
    least_drawdown: pickTopDistinct(activeForPodium, OBJECTIVE_SCORERS.least_drawdown.score, 3, champions.least_drawdown),
    calmar: pickTopDistinct(candidates, OBJECTIVE_SCORERS.calmar.score, 3, champions.calmar),
    sortino: pickTopDistinct(activeForPodium, OBJECTIVE_SCORERS.sortino.score, 3, champions.sortino),
    tstat: pickTopDistinct(candidates, OBJECTIVE_SCORERS.tstat.score, 3, champions.tstat),
    lowest_turnover: pickTopDistinct(activeForPodium, OBJECTIVE_SCORERS.lowest_turnover.score, 3, champions.lowest_turnover),
  };

  // Batch summary stats
  const validCagrs = candidates.map((c) => c.metrics.cagr).filter((v): v is number => v !== null && Number.isFinite(v));
  const validSharpes = candidates.map((c) => c.metrics.sharpe).filter((v): v is number => v !== null && Number.isFinite(v));
  const beatCount =
    cache.benchCagr !== null
      ? candidates.filter((c) => (c.metrics.cagr ?? -Infinity) > cache.benchCagr!).length
      : 0;
  const top50 = new Set(sortDiscoveryCandidates(candidates, 'balanced').slice(0, 50).map((c) => c.id));
  const countMap = new Map<DiscoveryArchetype, { count: number; top50Count: number }>();
  for (const c of candidates) {
    const cur = countMap.get(c.archetype) ?? { count: 0, top50Count: 0 };
    cur.count++;
    if (top50.has(c.id)) cur.top50Count++;
    countMap.set(c.archetype, cur);
  }
  const familyCounts = Array.from(countMap.entries())
    .map(([archetype, v]) => ({ archetype, ...v }))
    .sort((a, b) => b.top50Count - a.top50Count || b.count - a.count);

  const validMc = candidates
    .map((c) => c.metrics.mcBeatBenchPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const stats: DiscoveryBatchStats = {
    medianCagr: median(validCagrs),
    avgCagr: validCagrs.length > 0 ? validCagrs.reduce((a, b) => a + b, 0) / validCagrs.length : null,
    medianSharpe: median(validSharpes),
    pctBeatBench: candidates.length > 0 ? (beatCount / candidates.length) * 100 : 0,
    medianMcBeatBenchPct: median(validMc),
    bestMcBeatBenchPct: validMc.length > 0 ? validMc.reduce((m, v) => Math.max(m, v), 0) : null,
    bestTrustScore: candidates.reduce((m, c) => Math.max(m, c.trustScore.score), 0),
    familyCounts,
  };

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    config,
    datasetId: dataset.meta.id,
    datasetName: dataset.meta.name,
    benchmarkSymbol: baseStrategy.benchmarkSymbol,
    benchmarkCagr: cache.benchCagr,
    benchmarkMaxDrawdown: cache.benchMaxDrawdown,
    benchmarkSharpe: cache.benchSharpe,
    mcPaths: mcPlan ? mcPlan.paths : 0,
    mcHorizonYears: mcPlan ? mcPlan.horizonYears : DEFAULT_DISCOVERY_MC_HORIZON_YEARS,
    mcBlockMonths: mcPlan ? mcPlan.blockMonths : DEFAULT_DISCOVERY_MC_BLOCK_MONTHS,
    candidates,
    champions,
    podiums,
    stats,
    elapsedMs: Math.round(t1 - t0),
    generatedAt: new Date().toISOString(),
  };
}

export function sortDiscoveryCandidates(
  candidates: DiscoveryCandidate[],
  sortBy: DiscoverySortKey
): DiscoveryCandidate[] {
  const copy = [...candidates];
  copy.sort((a, b) => {
    switch (sortBy) {
      case 'pure_return':
        return (b.metrics.cagr ?? -Infinity) - (a.metrics.cagr ?? -Infinity);
      case 'sharpe':
        return (b.metrics.sharpe ?? -Infinity) - (a.metrics.sharpe ?? -Infinity);
      case 'trust':
        return (
          b.trustScore.score - a.trustScore.score ||
          (b.trustScore.tStat ?? -Infinity) - (a.trustScore.tStat ?? -Infinity) ||
          (b.metrics.sharpe ?? -Infinity) - (a.metrics.sharpe ?? -Infinity)
        );
      case 'least_drawdown':
        return (
          b.metrics.maxDrawdown - a.metrics.maxDrawdown ||
          (b.metrics.cagr ?? -Infinity) - (a.metrics.cagr ?? -Infinity)
        );
      case 'calmar':
        return (b.metrics.calmar ?? -Infinity) - (a.metrics.calmar ?? -Infinity);
      case 'sortino':
        return (b.metrics.sortino ?? -Infinity) - (a.metrics.sortino ?? -Infinity);
      case 'lowest_turnover':
        return (a.metrics.annualTurnover ?? Infinity) - (b.metrics.annualTurnover ?? Infinity);
      case 'tstat':
        return (b.metrics.tStat ?? -Infinity) - (a.metrics.tStat ?? -Infinity);
      case 'mc_beat_bench':
        return (
          (b.metrics.mcBeatBenchPct ?? -Infinity) - (a.metrics.mcBeatBenchPct ?? -Infinity) ||
          (b.metrics.sharpe ?? -Infinity) - (a.metrics.sharpe ?? -Infinity)
        );
      case 'balanced':
      default:
        return b.balancedScore - a.balancedScore || (b.metrics.sharpe ?? -Infinity) - (a.metrics.sharpe ?? -Infinity);
    }
  });
  return copy;
}

/**
 * Helper exported for unit tests to verify fast-kernel numerical parity vs runBacktest.
 */
export function debugRunFastKernel(
  strategy: StrategyDefinition,
  dataset: Dataset,
  pitMembership?: PitMembershipFile
): DiscoverySummaryMetrics {
  const cache = buildDiscoveryMarketCache(strategy, dataset, pitMembership);
  return simulateCandidateFast(strategy, cache);
}
