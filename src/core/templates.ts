import {
  EXECUTION_PROFILES,
  HISTORICAL_POOL_END,
  HISTORICAL_POOL_START,
  PRACTICE_BENCHMARK,
  PRACTICE_END_DATE,
  PRACTICE_ENGLISH_TEXT,
  PRACTICE_START_DATE,
  PRACTICE_SYMBOLS,
} from './constants';
import type { StrategyDefinition } from './types';

function clonePolicy(id: keyof typeof EXECUTION_PROFILES) {
  return { ...EXECUTION_PROFILES[id].policy };
}

export function createPracticeExampleStrategy(): StrategyDefinition {
  return {
    id: 'strat_practice_example',
    name: 'Practice Momentum Top-2',
    description:
      'Editable practice example demonstrating monthly cross-sectional ranking with an absolute positive-return filter on deterministic synthetic data.',
    workspace: 'practice',
    status: 'active',
    version: 1,
    familyId: 'fam_practice',
    tags: ['practice', 'momentum', 'dual-momentum'],
    folder: 'Practice',
    favorite: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    englishText: PRACTICE_ENGLISH_TEXT,
    universe: [...PRACTICE_SYMBOLS],
    benchmarkSymbol: PRACTICE_BENCHMARK,
    defensiveSymbol: 'CASH',
    schedule: {
      frequency: 'monthly',
      anchor: 'last_trading_day',
      offsetDays: 0,
      rebalanceMode: 'full',
      bandPct: 5,
      minHoldSessions: 0,
    },
    ranking: {
      enabled: true,
      indicator: { id: 'price_return', lookback: 126 },
      direction: 'desc',
      tieBreaker: 'alphabetical',
    },
    entryFilter: {
      id: 'grp_entry_1',
      combinator: 'AND',
      conditions: [
        {
          id: 'c_pos_126',
          left: { id: 'price_return', lookback: 126 },
          op: '>',
          rightType: 'constant',
          rightValue: 0,
          enabled: true,
        },
      ],
    },
    exitFilter: {
      id: 'grp_exit_1',
      combinator: 'AND',
      conditions: [],
    },
    regimeFilter: {
      id: 'grp_regime_1',
      combinator: 'AND',
      conditions: [],
    },
    rulesTree: [
      {
        id: 'rn_1',
        kind: 'IF',
        label: 'Positive 126-session return',
        enabled: true,
        when: {
          id: 'rn_1_w',
          combinator: 'AND',
          conditions: [
            {
              id: 'rn_1_c1',
              left: { id: 'price_return', lookback: 126 },
              op: '>',
              rightType: 'constant',
              rightValue: 0,
              enabled: true,
            },
          ],
        },
        action: 'include',
      },
      {
        id: 'rn_2',
        kind: 'ELSE',
        label: 'Otherwise hold cash',
        enabled: true,
        action: 'hold_cash',
      },
    ],
    portfolio: {
      maxHoldings: 2,
      minHoldings: 0,
      weighting: 'equal',
      customWeights: {},
      maxWeightPct: 100,
      minWeightPct: 0,
      volLookback: 63,
      otherwiseAction: 'cash',
      bufferRank: 0,
      wholeShareSizingMode: 'floor_target_over_close',
    },
    risk: {
      stopLossPct: null,
      trailingStopPct: null,
      takeProfitPct: null,
      maxDrawdownCashPct: null,
      cooldownSessions: 0,
    },
    cashFlows: [],
    dateRange: {
      start: PRACTICE_START_DATE,
      end: PRACTICE_END_DATE,
    },
    execution: clonePolicy('standard_retail'),
  };
}

export function createOriginalPlaceholderStrategy(): StrategyDefinition {
  return {
    id: 'strat_original_owner',
    name: 'Original Investment Strategy',
    description:
      'Reserved slot for your personal strategy. Left untouched and Awaiting rules until you supply and explicitly approve its specification.',
    workspace: 'research',
    status: 'awaiting_rules',
    version: 0,
    familyId: 'fam_original',
    tags: ['original', 'awaiting-rules'],
    folder: 'Research',
    favorite: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    englishText: '',
    universe: [],
    benchmarkSymbol: 'SPY',
    defensiveSymbol: 'CASH',
    schedule: {
      frequency: 'monthly',
      anchor: 'last_trading_day',
      offsetDays: 0,
      rebalanceMode: 'full',
      bandPct: 5,
      minHoldSessions: 0,
    },
    ranking: {
      enabled: false,
      indicator: { id: 'price_return', lookback: 126 },
      direction: 'desc',
      tieBreaker: 'alphabetical',
    },
    entryFilter: { id: 'orig_e', combinator: 'AND', conditions: [] },
    exitFilter: { id: 'orig_x', combinator: 'AND', conditions: [] },
    regimeFilter: { id: 'orig_r', combinator: 'AND', conditions: [] },
    rulesTree: [],
    portfolio: {
      maxHoldings: 1,
      minHoldings: 0,
      weighting: 'equal',
      customWeights: {},
      maxWeightPct: 100,
      minWeightPct: 0,
      volLookback: 63,
      otherwiseAction: 'cash',
      bufferRank: 0,
      wholeShareSizingMode: 'floor_target_over_close',
    },
    risk: {
      stopLossPct: null,
      trailingStopPct: null,
      takeProfitPct: null,
      maxDrawdownCashPct: null,
      cooldownSessions: 0,
    },
    cashFlows: [],
    dateRange: {
      start: HISTORICAL_POOL_START,
      end: HISTORICAL_POOL_END,
    },
    execution: clonePolicy('standard_retail'),
  };
}

export function createRealMarketMomentumStrategy(): StrategyDefinition {
  return {
    id: 'strat_etf_momentum',
    name: 'US Multi-Asset ETF Momentum',
    description:
      'Monthly dual-momentum rotation across real US, international, Treasury, and gold ETFs (2005–2016) with SPY benchmark and SHY defensive fallback.',
    workspace: 'research',
    status: 'active',
    version: 1,
    familyId: 'fam_etf_momentum',
    tags: ['etf', 'momentum', 'dual-momentum', 'multi-asset'],
    folder: 'Research',
    favorite: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    englishText:
      "At each month's last trading close, rank QQQ, IWM, EFA, EEM, TLT, IEF, and GLD by 126-session price return. Keep only ETFs with positive 126-session return and hold the top 2 equally weighted, breaking ties alphabetically. Otherwise hold SHY. Trade at the next session's open with 5 bp all-in per side.",
    universe: ['QQQ', 'IWM', 'EFA', 'EEM', 'TLT', 'IEF', 'GLD'],
    benchmarkSymbol: 'SPY',
    defensiveSymbol: 'SHY',
    schedule: {
      frequency: 'monthly',
      anchor: 'last_trading_day',
      offsetDays: 0,
      rebalanceMode: 'full',
      bandPct: 5,
      minHoldSessions: 0,
    },
    ranking: {
      enabled: true,
      indicator: { id: 'price_return', lookback: 126 },
      direction: 'desc',
      tieBreaker: 'alphabetical',
    },
    entryFilter: {
      id: 'etf_entry_1',
      combinator: 'AND',
      conditions: [
        {
          id: 'etf_pos_126',
          left: { id: 'price_return', lookback: 126 },
          op: '>',
          rightType: 'constant',
          rightValue: 0,
          enabled: true,
        },
      ],
    },
    exitFilter: { id: 'etf_exit_1', combinator: 'AND', conditions: [] },
    regimeFilter: { id: 'etf_regime_1', combinator: 'AND', conditions: [] },
    rulesTree: [
      {
        id: 'etf_rn_1',
        kind: 'IF',
        label: 'Positive 126-session return',
        enabled: true,
        when: {
          id: 'etf_rn_1_w',
          combinator: 'AND',
          conditions: [
            {
              id: 'etf_rn_1_c1',
              left: { id: 'price_return', lookback: 126 },
              op: '>',
              rightType: 'constant',
              rightValue: 0,
              enabled: true,
            },
          ],
        },
        action: 'include',
      },
      {
        id: 'etf_rn_2',
        kind: 'ELSE',
        label: 'Otherwise hold SHY',
        enabled: true,
        action: 'defensive_allocation',
        targetSymbol: 'SHY',
      },
    ],
    portfolio: {
      maxHoldings: 2,
      minHoldings: 0,
      weighting: 'equal',
      customWeights: {},
      maxWeightPct: 100,
      minWeightPct: 0,
      volLookback: 63,
      otherwiseAction: 'defensive',
      bufferRank: 0,
      wholeShareSizingMode: 'floor_target_over_close',
    },
    risk: {
      stopLossPct: null,
      trailingStopPct: null,
      takeProfitPct: null,
      maxDrawdownCashPct: null,
      cooldownSessions: 0,
    },
    cashFlows: [],
    dateRange: {
      start: '2005-01-03',
      end: HISTORICAL_POOL_END,
    },
    execution: clonePolicy('standard_retail'),
  };
}

export interface StrategyTemplateItem {
  id: string;
  name: string;
  category: string;
  summary: string;
  risks: string;
  dataNeeds: string;
  build: (workspace: 'practice' | 'research') => StrategyDefinition;
}

function makeTemplateStrategy(
  id: string,
  name: string,
  description: string,
  workspace: 'practice' | 'research',
  overrides: Partial<StrategyDefinition>
): StrategyDefinition {
  const base = createPracticeExampleStrategy();
  return {
    ...base,
    id: `${id}_${Date.now().toString(36)}`,
    name,
    description,
    workspace,
    status: 'draft',
    version: 1,
    familyId: workspace === 'practice' ? 'fam_practice' : `fam_${id}`,
    tags: ['template', ...(overrides.tags ?? [])],
    favorite: false,
    universe: workspace === 'practice' ? [...PRACTICE_SYMBOLS] : ['SPY', 'QQQ', 'IWM', 'TLT'],
    benchmarkSymbol: workspace === 'practice' ? PRACTICE_BENCHMARK : 'SPY',
    dateRange:
      workspace === 'practice'
        ? { start: PRACTICE_START_DATE, end: PRACTICE_END_DATE }
        : { start: '2005-01-03', end: HISTORICAL_POOL_END },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

export const STRATEGY_TEMPLATES: StrategyTemplateItem[] = [
  {
    id: 'tpl_blank',
    name: 'Blank Strategy',
    category: 'Starter',
    summary: 'Empty declarative template with no entry filters or ranking.',
    risks: 'Depends entirely on user-defined rules.',
    dataNeeds: 'Daily OHLCV for chosen universe.',
    build: (ws) =>
      makeTemplateStrategy('tpl_blank', 'Untitled Strategy', 'Blank strategy.', ws, {
        englishText: '',
        ranking: { enabled: false, indicator: { id: 'price_return', lookback: 126 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 'b_e', combinator: 'AND', conditions: [] },
        rulesTree: [],
      }),
  },
  {
    id: 'tpl_buy_hold',
    name: 'Buy and Hold (Single Asset)',
    category: 'Passive',
    summary: 'Allocates 100% to the first asset at the start and holds through the end.',
    risks: 'Full equity drawdown and single-asset concentration risk.',
    dataNeeds: 'Daily OHLCV + distributions for target instrument.',
    build: (ws) =>
      makeTemplateStrategy('tpl_buy_hold', 'Buy and Hold', 'Hold primary instrument continuously.', ws, {
        englishText: ws === 'practice' ? 'Hold SIM_BENCH continuously.' : 'Hold SPY continuously.',
        universe: ws === 'practice' ? [PRACTICE_BENCHMARK] : ['SPY'],
        ranking: { enabled: false, indicator: { id: 'price_return', lookback: 126 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 'bh_e', combinator: 'AND', conditions: [] },
        schedule: { frequency: 'annual', anchor: 'first_trading_day', offsetDays: 0, rebalanceMode: 'signal_only', bandPct: 0, minHoldSessions: 0 },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 1, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_equal_weight',
    name: 'Equal Weight Rebalanced',
    category: 'Allocation',
    summary: 'Allocates equally across all instruments in the universe and rebalances quarterly.',
    risks: 'Full market exposure during broad downturns; turnover from rebalancing.',
    dataNeeds: 'Daily OHLCV for universe.',
    build: (ws) =>
      makeTemplateStrategy('tpl_equal_weight', 'Equal Weight Quarterly', 'Equal allocation rebalanced quarterly.', ws, {
        englishText: 'Quarterly on the last trading day, allocate equally across all instruments in the universe. Trade at next open.',
        ranking: { enabled: false, indicator: { id: 'price_return', lookback: 126 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 'ew_e', combinator: 'AND', conditions: [] },
        schedule: { frequency: 'quarterly', anchor: 'last_trading_day', offsetDays: 0, rebalanceMode: 'full', bandPct: 0, minHoldSessions: 0 },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 4, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_60_40',
    name: 'Fixed 60/40 Allocation',
    category: 'Allocation',
    summary: 'Classic 60% risk / 40% defensive fixed weights rebalanced quarterly.',
    risks: 'Correlated drawdowns when equities and bonds fall together (e.g. rising-rate shocks).',
    dataNeeds: 'Daily OHLCV for two assets plus dividend/coupon distributions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_60_40', 'Fixed 60/40', '60% growth / 40% defensive, quarterly rebalance.', ws, {
        englishText: 'Allocate 60% to the primary equity asset and 40% to the defensive bond asset, rebalanced quarterly.',
        universe: ws === 'practice' ? ['SIM_A', 'SIM_D'] : ['SPY', 'IEF'],
        ranking: { enabled: false, indicator: { id: 'price_return', lookback: 126 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 's60_e', combinator: 'AND', conditions: [] },
        schedule: { frequency: 'quarterly', anchor: 'last_trading_day', offsetDays: 0, rebalanceMode: 'full', bandPct: 0, minHoldSessions: 0 },
        portfolio: {
          ...createPracticeExampleStrategy().portfolio,
          maxHoldings: 2,
          weighting: 'custom',
          customWeights: ws === 'practice' ? { SIM_A: 60, SIM_D: 40 } : { SPY: 60, IEF: 40 },
        },
      }),
  },
  {
    id: 'tpl_sma_crossover',
    name: '200-Day SMA Trend Filter',
    category: 'Trend',
    summary: 'Holds assets only when closing price is above their 200-session SMA; otherwise holds cash.',
    risks: 'Whipsaw losses in sideways markets; delayed entry after sharp V-shaped recoveries.',
    dataNeeds: 'At least 200 prior sessions of daily closes for warm-up.',
    build: (ws) =>
      makeTemplateStrategy('tpl_sma_crossover', 'SMA 200 Trend Filter', 'Hold when Close > SMA(200), else cash.', ws, {
        englishText: "On each month's last trading close, hold instruments above their 200-session SMA equally. Otherwise hold cash. Trade at the next session's open.",
        ranking: { enabled: false, indicator: { id: 'price_return', lookback: 200 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: {
          id: 'sma_e',
          combinator: 'AND',
          conditions: [
            {
              id: 'c_sma200',
              left: { id: 'close', lookback: 1 },
              op: '>',
              rightType: 'indicator',
              rightIndicator: { id: 'sma', lookback: 200 },
              enabled: true,
            },
          ],
        },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 4, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_dual_mom',
    name: 'Dual Momentum (126-Day)',
    category: 'Momentum',
    summary: 'Ranks universe by trailing 6-month return, requires positive return, selects top 2.',
    risks: 'Momentum crashes during abrupt regime reversals; concentration in 2 assets.',
    dataNeeds: '126 prior trading sessions for warm-up.',
    build: (ws) =>
      makeTemplateStrategy('tpl_dual_mom', 'Dual Momentum 126D', 'Top 2 positive 126-session return, monthly.', ws, {
        englishText: PRACTICE_ENGLISH_TEXT,
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_rel_mom',
    name: 'Relative Momentum (Always Invested)',
    category: 'Momentum',
    summary: 'Ranks universe by 252-day return and holds top 2 without a cash filter.',
    risks: 'Remains invested during broad bear markets.',
    dataNeeds: '252 prior trading sessions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_rel_mom', 'Relative Momentum 252D', 'Top 2 by 252-session return, no cash filter.', ws, {
        englishText: "Monthly on the last trading day, rank by 252-session price return and select top 2 equally. Trade at next open.",
        ranking: { enabled: true, indicator: { id: 'price_return', lookback: 252 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 'rm_e', combinator: 'AND', conditions: [] },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_abs_mom',
    name: 'Absolute Momentum (Time-Series)',
    category: 'Momentum',
    summary: 'Includes every asset whose 12-month return is positive; unused weight stays in cash.',
    risks: 'Whipsaws near zero return threshold.',
    dataNeeds: '252 prior sessions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_abs_mom', 'Absolute Momentum', 'Hold all assets with positive 252D return.', ws, {
        englishText: 'Monthly, hold every asset with positive 252-session return equally; otherwise cash.',
        ranking: { enabled: false, indicator: { id: 'price_return', lookback: 252 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: {
          id: 'am_e',
          combinator: 'AND',
          conditions: [{ id: 'c_am', left: { id: 'price_return', lookback: 252 }, op: '>', rightType: 'constant', rightValue: 0, enabled: true }],
        },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 4, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_skip_mom',
    name: '12-1 Skipped-Month Momentum',
    category: 'Momentum',
    summary: 'Ranks by 252-session return skipping the most recent 21 sessions to avoid short-term reversal.',
    risks: 'Slower reaction to sudden trend breaks.',
    dataNeeds: '252 prior sessions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_skip_mom', '12-1 Momentum', 'Rank by 252D return skipping last 21D.', ws, {
        ranking: { enabled: true, indicator: { id: 'skip_return', lookback: 252, skip: 21 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 'sm_e', combinator: 'AND', conditions: [] },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_low_vol',
    name: 'Low Volatility (Minimum-Vol Proxy)',
    category: 'Factor',
    summary: 'Selects the 2 lowest 63-session volatility instruments, rebalanced monthly.',
    risks: 'Interest-rate sensitivity and lag in strong cyclical bull markets.',
    dataNeeds: '63 prior sessions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_low_vol', 'Low Volatility Top-2', 'Select lowest 63D volatility instruments.', ws, {
        englishText: 'Monthly, rank by 63-session volatility lowest first and select top 2 equally. Trade at next open.',
        ranking: { enabled: true, indicator: { id: 'volatility', lookback: 63 }, direction: 'asc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 'lv_e', combinator: 'AND', conditions: [] },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_risk_parity',
    name: 'Naive Risk Parity (Inverse Volatility)',
    category: 'Allocation',
    summary: 'Weights all universe assets inversely to their trailing 63-session volatility.',
    risks: 'Ignores cross-asset correlations; heavy tilt toward low-volatility fixed income.',
    dataNeeds: '63 prior sessions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_risk_parity', 'Inverse Volatility', 'Weight universe by 1 / Vol(63), monthly.', ws, {
        englishText: 'Monthly, allocate across all universe instruments using inverse volatility weighting.',
        ranking: { enabled: false, indicator: { id: 'volatility', lookback: 63 }, direction: 'asc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 'rp_e', combinator: 'AND', conditions: [] },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 4, weighting: 'inverse_vol', volLookback: 63 },
      }),
  },
  {
    id: 'tpl_vol_adj_mom',
    name: 'Volatility-Adjusted Momentum',
    category: 'Momentum',
    summary: 'Ranks by trailing 126-day return divided by 126-day annualized volatility.',
    risks: 'Can over-concentrate in calm low-return assets.',
    dataNeeds: '126 prior sessions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_vol_adj_mom', 'Vol-Adjusted Momentum', 'Top 2 by Return(126)/Vol(126).', ws, {
        ranking: { enabled: true, indicator: { id: 'vol_adj_momentum', lookback: 126 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: {
          id: 'vam_e',
          combinator: 'AND',
          conditions: [{ id: 'c_vam', left: { id: 'price_return', lookback: 126 }, op: '>', rightType: 'constant', rightValue: 0, enabled: true }],
        },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, weighting: 'inverse_vol' },
      }),
  },
  {
    id: 'tpl_tactical_regime',
    name: 'Tactical Regime Allocation',
    category: 'Tactical',
    summary: 'Rotates to SIM_D / defensive bond when benchmark is below its 200-session SMA.',
    risks: 'Regime false signals and defensive asset drawdown risk.',
    dataNeeds: '200 sessions of benchmark history.',
    build: (ws) =>
      makeTemplateStrategy('tpl_tactical_regime', 'Tactical Regime', 'Risk-on when benchmark > SMA(200), else defensive.', ws, {
        defensiveSymbol: ws === 'practice' ? 'SIM_D' : 'TLT',
        regimeFilter: {
          id: 'tr_r',
          combinator: 'AND',
          conditions: [
            {
              id: 'c_tr_sma',
              left: { id: 'close', lookback: 1, symbol: ws === 'practice' ? PRACTICE_BENCHMARK : 'SPY' },
              op: '>',
              rightType: 'indicator',
              rightIndicator: { id: 'sma', lookback: 200, symbol: ws === 'practice' ? PRACTICE_BENCHMARK : 'SPY' },
              enabled: true,
            },
          ],
        },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, otherwiseAction: 'defensive' },
      }),
  },
  {
    id: 'tpl_golden_cross',
    name: 'SMA 50 / 200 Golden Cross',
    category: 'Trend',
    summary: 'Includes assets where SMA(50) exceeds SMA(200); otherwise holds cash.',
    risks: 'Significant lag at major market turning points.',
    dataNeeds: '200 prior sessions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_golden_cross', 'SMA 50/200 Crossover', 'Hold when SMA(50) > SMA(200).', ws, {
        ranking: { enabled: false, indicator: { id: 'sma', lookback: 50 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: {
          id: 'gc_e',
          combinator: 'AND',
          conditions: [
            {
              id: 'c_gc',
              left: { id: 'sma', lookback: 50 },
              op: '>',
              rightType: 'indicator',
              rightIndicator: { id: 'sma', lookback: 200 },
              enabled: true,
            },
          ],
        },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 4, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_sector_rotation',
    name: 'ETF / Sector Rotation (Top 3)',
    category: 'Rotation',
    summary: 'Selects top 3 instruments by 63-day return with monthly rebalancing.',
    risks: 'Higher turnover and transaction-cost drag.',
    dataNeeds: '63 prior sessions across sector/ETF universe.',
    build: (ws) =>
      makeTemplateStrategy('tpl_sector_rotation', 'Sector Rotation Top-3', 'Monthly top 3 by 63D return.', ws, {
        ranking: { enabled: true, indicator: { id: 'price_return', lookback: 63 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 'sr_e', combinator: 'AND', conditions: [] },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 3, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_defensive_rotation',
    name: 'Defensive Rotation (To Bonds)',
    category: 'Tactical',
    summary: 'Ranks by 126-day return; rotates into defensive asset instead of cash when returns are negative.',
    risks: 'Defensive asset can lose value during inflationary shocks.',
    dataNeeds: '126 prior sessions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_defensive_rotation', 'Defensive Rotation', 'Dual momentum with bond fallback.', ws, {
        defensiveSymbol: ws === 'practice' ? 'SIM_D' : 'IEF',
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, otherwiseAction: 'defensive' },
      }),
  },
  {
    id: 'tpl_rsi_pullback',
    name: 'RSI Oversold in Uptrend',
    category: 'Mean Reversion',
    summary: 'Weekly check: buys assets above SMA(200) with RSI(14) below 40.',
    risks: 'Catching falling knives during structural regime breaks.',
    dataNeeds: '200 prior sessions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_rsi_pullback', 'RSI Pullback', 'Close > SMA(200) and RSI(14) < 40.', ws, {
        schedule: { frequency: 'weekly', anchor: 'friday', offsetDays: 0, rebalanceMode: 'full', bandPct: 0, minHoldSessions: 0 },
        ranking: { enabled: true, indicator: { id: 'rsi', lookback: 14 }, direction: 'asc', tieBreaker: 'alphabetical' },
        entryFilter: {
          id: 'rsi_e',
          combinator: 'AND',
          conditions: [
            { id: 'c_r1', left: { id: 'close', lookback: 1 }, op: '>', rightType: 'indicator', rightIndicator: { id: 'sma', lookback: 200 }, enabled: true },
            { id: 'c_r2', left: { id: 'rsi', lookback: 14 }, op: '<', rightType: 'constant', rightValue: 40, enabled: true },
          ],
        },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_reg_trend',
    name: 'Linear Regression Trend Slope',
    category: 'Trend',
    summary: 'Ranks by annualized 90-day log regression slope; requires positive slope.',
    risks: 'Sensitive to sudden volatility spikes.',
    dataNeeds: '90 prior sessions.',
    build: (ws) =>
      makeTemplateStrategy('tpl_reg_trend', 'Regression Slope Trend', 'Top 2 by 90D OLS log-slope.', ws, {
        ranking: { enabled: true, indicator: { id: 'reg_slope', lookback: 90 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: {
          id: 'reg_e',
          combinator: 'AND',
          conditions: [{ id: 'c_reg', left: { id: 'reg_slope', lookback: 90 }, op: '>', rightType: 'constant', rightValue: 0, enabled: true }],
        },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_dividends',
    name: 'Dividend & Income Tilt (Requires Fundamentals)',
    category: 'Factor',
    summary: 'Educational placeholder for dividend-yield screening. Requires imported point-in-time distribution data.',
    risks: 'Value traps, dividend cuts, sector concentration.',
    dataNeeds: 'Point-in-time dividend history and OHLCV.',
    build: (ws) =>
      makeTemplateStrategy('tpl_dividends', 'Dividend Tilt (Template)', 'Requires point-in-time dividend records for yield screening.', ws, {
        englishText: 'Equal-weight defensive income instruments (import dividend data for yield filtering).',
        ranking: { enabled: false, indicator: { id: 'total_return', lookback: 252 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 'div_e', combinator: 'AND', conditions: [] },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, weighting: 'equal' },
      }),
  },
  {
    id: 'tpl_multifactor',
    name: 'Value / Quality / Momentum (Requires Fundamentals)',
    category: 'Factor',
    summary: 'Educational composite template combining momentum with point-in-time fundamental factors when imported.',
    risks: 'Factor crowding, restatement lag, extended underperformance.',
    dataNeeds: 'Point-in-time SEC EDGAR fundamentals + OHLCV (not bundled).',
    build: (ws) =>
      makeTemplateStrategy('tpl_multifactor', 'Multifactor (Template)', 'Momentum proxy; import point-in-time fundamentals to enable Value/Quality.', ws, {
        ranking: { enabled: true, indicator: { id: 'rolling_sharpe', lookback: 126 }, direction: 'desc', tieBreaker: 'alphabetical' },
        entryFilter: { id: 'mf_e', combinator: 'AND', conditions: [] },
        portfolio: { ...createPracticeExampleStrategy().portfolio, maxHoldings: 2, weighting: 'inverse_vol' },
      }),
  },
];
