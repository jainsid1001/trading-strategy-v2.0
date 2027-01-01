import type {
  AppSettings,
  DashboardWidget,
  ExecutionPolicy,
  ExecutionProfileId,
  LayoutPreset,
  ResearchBudgets,
} from './types';

export const ENGINE_VERSION = '1.0.0-det';
export const ANALYTICS_VERSION = '1.0.0';
export const SCHEMA_VERSION = '1.0.0';
export const UI_VERSION = '1.0.0';
export const REPORT_VERSION = '1.0.0';

// Section 09: Strict historical research pool boundary (inclusive)
export const HISTORICAL_POOL_START = '1995-01-03';
export const HISTORICAL_POOL_END = '2016-12-14';
export const PROTECTED_POOL_START = '2016-12-15';

// Section 02: Practice banner required on every practice view and export
export const PRACTICE_BANNER = 'Synthetic practice data • No investment evidence';

// Practice fixed seed (never tuned for performance)
export const PRACTICE_SEED = 20260101;
export const PRACTICE_SYMBOLS = ['SIM_A', 'SIM_B', 'SIM_C', 'SIM_D'] as const;
export const PRACTICE_BENCHMARK = 'SIM_BENCH';
export const PRACTICE_START_DATE = '2001-01-02';
export const PRACTICE_END_DATE = '2015-12-31';

export const PRACTICE_ENGLISH_TEXT =
  "On each month's last trading close, rank SIM_A, SIM_B, SIM_C and SIM_D by 126-session price return. Among those with positive returns, select up to two, breaking ties alphabetically. Allocate equally among those selected. Otherwise hold cash. Trade at the next session's open.";

export const TRADING_DAYS_PER_YEAR = 252;
export const ACCOUNTING_TOLERANCE = 1e-4;

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const EXECUTION_PROFILES: Record<ExecutionProfileId, { label: string; description: string; policy: ExecutionPolicy }> = {
  theoretical: {
    label: 'Theoretical diagnostic',
    description: 'Zero fees, fractional shares, next-open execution. Diagnostic baseline only.',
    policy: {
      profileId: 'theoretical',
      initialCapital: 100000,
      fractionalShares: true,
      sharePrecision: 6,
      timing: 'next_open',
      delaySessions: 0,
      feeMode: 'all_in_bps',
      allInBpsPerSide: 0,
      commissionPerTrade: 0,
      spreadBps: 0,
      slippageBps: 0,
      minTradeValue: 0,
      cashReservePct: 0,
      idleCashAnnualYieldPct: 0,
      insufficientCashPolicy: 'cap_affordable',
      dividendPolicy: 'reinvest_after_payment',
      settlementDays: 1,
    },
  },
  standard_retail: {
    label: 'Standard retail',
    description: '5 bp all-in per side, fractional shares, next tradable open, zero idle cash yield.',
    policy: {
      profileId: 'standard_retail',
      initialCapital: 100000,
      fractionalShares: true,
      sharePrecision: 6,
      timing: 'next_open',
      delaySessions: 0,
      feeMode: 'all_in_bps',
      allInBpsPerSide: 5,
      commissionPerTrade: 0,
      spreadBps: 0,
      slippageBps: 0,
      minTradeValue: 1,
      cashReservePct: 0,
      idleCashAnnualYieldPct: 0,
      insufficientCashPolicy: 'cap_affordable',
      dividendPolicy: 'reinvest_after_payment',
      settlementDays: 1,
    },
  },
  conservative_retail: {
    label: 'Conservative retail',
    description: '15 bp all-in per side, fractional shares, next open, 0.25% cash buffer.',
    policy: {
      profileId: 'conservative_retail',
      initialCapital: 100000,
      fractionalShares: true,
      sharePrecision: 6,
      timing: 'next_open',
      delaySessions: 0,
      feeMode: 'all_in_bps',
      allInBpsPerSide: 15,
      commissionPerTrade: 0,
      spreadBps: 0,
      slippageBps: 0,
      minTradeValue: 10,
      cashReservePct: 0.25,
      idleCashAnnualYieldPct: 0,
      insufficientCashPolicy: 'cap_affordable',
      dividendPolicy: 'reinvest_after_payment',
      settlementDays: 1,
    },
  },
  whole_shares: {
    label: 'Whole shares',
    description: 'Integer share quantities floored to affordable size, 5 bp all-in per side.',
    policy: {
      profileId: 'whole_shares',
      initialCapital: 100000,
      fractionalShares: false,
      sharePrecision: 0,
      timing: 'next_open',
      delaySessions: 0,
      feeMode: 'all_in_bps',
      allInBpsPerSide: 5,
      commissionPerTrade: 0,
      spreadBps: 0,
      slippageBps: 0,
      minTradeValue: 0,
      cashReservePct: 0,
      idleCashAnnualYieldPct: 0,
      insufficientCashPolicy: 'cap_affordable',
      dividendPolicy: 'reinvest_after_payment',
      settlementDays: 1,
    },
  },
  delayed: {
    label: 'Delayed (+1 session)',
    description: '1 extra session delay after signal before filling at open, 10 bp per side.',
    policy: {
      profileId: 'delayed',
      initialCapital: 100000,
      fractionalShares: true,
      sharePrecision: 6,
      timing: 'next_open',
      delaySessions: 1,
      feeMode: 'all_in_bps',
      allInBpsPerSide: 10,
      commissionPerTrade: 0,
      spreadBps: 0,
      slippageBps: 0,
      minTradeValue: 1,
      cashReservePct: 0,
      idleCashAnnualYieldPct: 0,
      insufficientCashPolicy: 'cap_affordable',
      dividendPolicy: 'reinvest_after_payment',
      settlementDays: 1,
    },
  },
  custom: {
    label: 'Custom',
    description: 'User-configured execution, slippage, commission, and share policy.',
    policy: {
      profileId: 'custom',
      initialCapital: 100000,
      fractionalShares: true,
      sharePrecision: 6,
      timing: 'next_open',
      delaySessions: 0,
      feeMode: 'all_in_bps',
      allInBpsPerSide: 5,
      commissionPerTrade: 0,
      spreadBps: 2,
      slippageBps: 3,
      minTradeValue: 1,
      cashReservePct: 0,
      idleCashAnnualYieldPct: 0,
      insufficientCashPolicy: 'cap_affordable',
      dividendPolicy: 'reinvest_after_payment',
      settlementDays: 1,
    },
  },
};

export const DEFAULT_RESEARCH_BUDGETS: ResearchBudgets = {
  maxFamilies: 5,
  maxDistinctConfigs: 200,
  maxSeriousCandidates: 20,
  maxFinalists: 3,
  maxPrimaryRevised: 1,
  maxFinalEvaluations: 1,
  priorExternalUsageReconciled: false,
};

export const DEFAULT_WIDGETS: DashboardWidget[] = [
  { id: 'w-kpis', type: 'kpis', title: 'Summary Metrics', visible: true, colSpan: 2, order: 0 },
  { id: 'w-wealth', type: 'wealth_dd', title: 'Wealth & Drawdown', visible: true, colSpan: 2, order: 1 },
  { id: 'w-note', type: 'summary_note', title: 'Plain-English Summary', visible: true, colSpan: 2, order: 2 },
  { id: 'w-annual', type: 'annual_bars', title: 'Annual Returns', visible: true, colSpan: 1, order: 3 },
  { id: 'w-rel', type: 'relative_wealth', title: 'Relative Wealth vs Benchmark', visible: true, colSpan: 1, order: 4 },
  { id: 'w-monthly', type: 'monthly_heatmap', title: 'Monthly Returns Heatmap', visible: true, colSpan: 2, order: 5 },
  { id: 'w-rolling', type: 'rolling_excess', title: 'Rolling 12M Excess Return', visible: true, colSpan: 1, order: 6 },
  { id: 'w-trades', type: 'recent_trades', title: 'Recent Closed Trades', visible: true, colSpan: 1, order: 7 },
];

export const LAYOUT_PRESETS: LayoutPreset[] = [
  { id: 'executive', name: 'Executive', density: 'comfortable', widgets: DEFAULT_WIDGETS },
  {
    id: 'minimalist',
    name: 'Minimalist',
    density: 'comfortable',
    widgets: DEFAULT_WIDGETS.map((w) => ({
      ...w,
      visible: ['kpis', 'wealth_dd', 'summary_note'].includes(w.type),
    })),
  },
  {
    id: 'performance',
    name: 'Performance',
    density: 'compact',
    widgets: DEFAULT_WIDGETS.map((w) => ({
      ...w,
      visible: ['kpis', 'wealth_dd', 'annual_bars', 'monthly_heatmap', 'relative_wealth', 'rolling_excess'].includes(w.type),
    })),
  },
  {
    id: 'risk',
    name: 'Risk',
    density: 'compact',
    widgets: DEFAULT_WIDGETS.map((w) => ({
      ...w,
      visible: ['kpis', 'wealth_dd', 'relative_wealth', 'summary_note', 'rolling_excess'].includes(w.type),
    })),
  },
  {
    id: 'research',
    name: 'Research',
    density: 'compact',
    widgets: DEFAULT_WIDGETS.map((w) => ({ ...w, visible: true })),
  },
  {
    id: 'long_term',
    name: 'Long-Term Investor',
    density: 'comfortable',
    widgets: DEFAULT_WIDGETS.map((w) => ({
      ...w,
      visible: ['kpis', 'wealth_dd', 'rolling_excess', 'annual_bars', 'summary_note'].includes(w.type),
    })),
  },
  {
    id: 'trading_costs',
    name: 'Trading Costs',
    density: 'compact',
    widgets: DEFAULT_WIDGETS.map((w) => ({
      ...w,
      visible: ['kpis', 'wealth_dd', 'recent_trades', 'summary_note'].includes(w.type),
    })),
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  precision: 2,
  compactCurrency: false,
  showInspector: true,
  sidebarCollapsed: false,
  geminiOptIn: false,
  geminiModel: 'gemini-helium',
  activePresetId: 'executive',
  density: 'compact',
};

export const WORKSPACE_LABELS = {
  practice: {
    name: 'Practice',
    short: 'Practice',
    description: 'Isolated sandbox using deterministic synthetic data. Never counts toward research trials.',
    readOnly: false,
  },
  research: {
    name: 'Research',
    short: 'Research',
    description: 'Real historical research pool (1995-01-03 to 2016-12-14 inclusive). All configurations logged.',
    readOnly: false,
  },
  results: {
    name: 'Results',
    short: 'Results',
    description: 'Read-only append-only archive of saved runs and evidence.',
    readOnly: true,
  },
  locked: {
    name: 'Locked Evaluation',
    short: 'Locked Eval',
    description: 'Protected holdout (2016-12-15 onward). Closed until explicit owner authorization.',
    readOnly: true,
  },
  forward: {
    name: 'Forward Testing',
    short: 'Forward Test',
    description: 'Prospective immutable paper register. Isolated from historical research.',
    readOnly: false,
  },
} as const;
