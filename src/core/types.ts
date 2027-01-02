export type WorkspaceId = 'practice' | 'research' | 'results' | 'locked' | 'forward';

export type NavRoute =
  | 'overview'
  | 'builder'
  | 'discovery'
  | 'compare'
  | 'trust'
  | 'performance'
  | 'rolling'
  | 'risk'
  | 'portfolio'
  | 'trades'
  | 'validation'
  | 'regimes'
  | 'robustness'
  | 'optimization'
  | 'montecarlo'
  | 'factors'
  | 'forward'
  | 'strategies'
  | 'templates'
  | 'experiments'
  | 'data'
  | 'reports'
  | 'audit'
  | 'settings'
  | 'help';

export type RunType = 'original' | 'variant' | 'control' | 'diagnostic' | 'simulation' | 'forward' | 'practice';

export type ScheduleFrequency =
  | 'daily'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'bimonthly'
  | 'quarterly'
  | 'semiannual'
  | 'annual';

export type ScheduleAnchor = 'last_trading_day' | 'first_trading_day' | 'monday' | 'friday' | 'offset';

export type ExecutionTiming = 'next_open' | 'next_close';

export type WeightingMethod = 'equal' | 'custom' | 'inverse_vol' | 'rank' | 'momentum';

export type TieBreaker = 'alphabetical' | 'reverse_alphabetical' | 'prior_weight';

export type InsufficientCashPolicy = 'cap_affordable' | 'reject' | 'partial_fill';

export type RebalanceMode = 'full' | 'band' | 'signal_only';

export type DividendPolicy = 'reinvest_after_payment' | 'hold_cash';

export type ExecutionProfileId =
  | 'theoretical'
  | 'standard_retail'
  | 'conservative_retail'
  | 'whole_shares'
  | 'delayed'
  | 'custom';

export type ComparisonOp = '>' | '>=' | '<' | '<=' | '==' | '!=' | 'crosses_above' | 'crosses_below' | 'between';

export type IndicatorId =
  | 'price_return'
  | 'total_return'
  | 'skip_return'
  | 'sma'
  | 'ema'
  | 'wma'
  | 'rsi'
  | 'macd_line'
  | 'macd_signal'
  | 'macd_hist'
  | 'atr'
  | 'volatility'
  | 'bollinger_upper'
  | 'bollinger_lower'
  | 'bollinger_pctb'
  | 'stochastic_k'
  | 'cci'
  | 'roc'
  | 'avg_volume'
  | 'rel_volume'
  | 'obv'
  | 'high_52w_dist'
  | 'low_52w_dist'
  | 'donchian_upper'
  | 'donchian_lower'
  | 'drawdown'
  | 'downside_vol'
  | 'rolling_sharpe'
  | 'vol_adj_momentum'
  | 'reg_slope'
  | 'r_squared'
  | 'momentum_consistency'
  | 'close'
  | 'open'
  | 'beta'
  | 'correlation';

export interface OHLCVBar {
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  adjClose?: number;
  stale?: boolean;
  suspended?: boolean;
  availableAt?: string; // ISO timestamp for point-in-time gate
}

export interface SplitEvent {
  symbol: string;
  exDate: string; // YYYY-MM-DD
  ratio: number; // e.g., 2 means 2-for-1 split (1 share -> 2 shares)
  availableAt?: string;
}

export interface DividendEvent {
  symbol: string;
  exDate: string; // YYYY-MM-DD
  payDate: string; // YYYY-MM-DD
  amount: number; // cash per share on ex-date
  currency?: string;
  availableAt?: string;
}

export interface InstrumentData {
  symbol: string;
  name: string;
  assetClass: 'equity' | 'etf' | 'bond' | 'cash' | 'commodity' | 'index' | 'synthetic';
  currency: string;
  exchange: string;
  tradable: boolean;
  sector?: string;
  bars: OHLCVBar[];
  splits: SplitEvent[];
  dividends: DividendEvent[];
}

export type DatasetReadinessStatus = 'verified' | 'limited' | 'exploratory' | 'unavailable' | 'invalid';

export interface DatasetMetadata {
  id: string;
  name: string;
  workspace: WorkspaceId;
  provider: string;
  source: string;
  retrievedAt: string;
  timezone: string;
  calendar: string;
  currency: string;
  adjustmentConvention: 'raw_with_actions' | 'split_adjusted' | 'total_return_adjusted' | 'synthetic';
  permittedUse: 'practice_only' | 'historical_research' | 'exploratory' | 'forward_isolated';
  snapshotVersion: number;
  fingerprint: string;
  startDate: string;
  endDate: string;
  symbolCount: number;
  barCount: number;
  readiness: DatasetReadinessStatus;
  warnings: string[];
  synthetic: boolean;
  seed?: number;
}

export interface Dataset {
  meta: DatasetMetadata;
  instruments: Record<string, InstrumentData>;
}

export interface IndicatorSpec {
  id: IndicatorId;
  lookback: number;
  lookback2?: number;
  skip?: number;
  lag?: number;
  symbol?: string; // optional override (e.g. benchmark/index signal)
}

export interface RuleCondition {
  id: string;
  left: IndicatorSpec;
  op: ComparisonOp;
  rightType: 'constant' | 'indicator';
  rightValue?: number;
  rightValue2?: number;
  rightIndicator?: IndicatorSpec;
  enabled: boolean;
}

export interface RuleConditionGroup {
  id: string;
  combinator: 'AND' | 'OR';
  not?: boolean;
  conditions: RuleCondition[];
  groups?: RuleConditionGroup[];
}

export interface StrategyRuleNode {
  id: string;
  kind: 'IF' | 'ELSE_IF' | 'ELSE';
  label: string;
  enabled: boolean;
  when?: RuleConditionGroup;
  action: 'include' | 'exclude' | 'buy_all' | 'sell_all' | 'hold_cash' | 'defensive_allocation';
  targetSymbol?: string;
}

export interface ExternalCashFlow {
  id: string;
  date?: string; // one-time YYYY-MM-DD
  amount: number; // positive = deposit, negative = withdrawal
  frequency?: 'once' | 'monthly' | 'quarterly' | 'annual';
  startDate?: string;
  endDate?: string;
  label?: string;
}

export interface ExecutionPolicy {
  profileId: ExecutionProfileId;
  initialCapital: number;
  fractionalShares: boolean;
  sharePrecision: number;
  timing: ExecutionTiming;
  delaySessions: number;
  feeMode: 'all_in_bps' | 'components';
  allInBpsPerSide: number;
  commissionPerTrade: number;
  spreadBps: number;
  slippageBps: number;
  minTradeValue: number;
  cashReservePct: number;
  idleCashAnnualYieldPct: number;
  insufficientCashPolicy: InsufficientCashPolicy;
  dividendPolicy: DividendPolicy;
  settlementDays: number;
}

export interface StrategyDefinition {
  id: string;
  name: string;
  description: string;
  workspace: WorkspaceId;
  status: 'active' | 'draft' | 'awaiting_rules' | 'archived' | 'template' | 'frozen';
  version: number;
  parentId?: string;
  familyId: string;
  tags: string[];
  folder?: string;
  favorite?: boolean;
  createdAt: string;
  updatedAt: string;

  englishText: string;

  // Declarative strategy parameters (single source of truth)
  universe: string[];
  benchmarkSymbol: string;
  defensiveSymbol: string; // 'CASH' or ticker
  pitMembership?: {
    enabled: boolean;
    index: 'SP500' | 'DJIA' | 'NASDAQ100';
  };

  schedule: {
    frequency: ScheduleFrequency;
    anchor: ScheduleAnchor;
    offsetDays: number;
    rebalanceMode: RebalanceMode;
    bandPct: number;
    minHoldSessions: number;
  };

  ranking: {
    enabled: boolean;
    indicator: IndicatorSpec;
    direction: 'desc' | 'asc';
    tieBreaker: TieBreaker;
  };

  entryFilter: RuleConditionGroup;
  exitFilter: RuleConditionGroup;
  regimeFilter: RuleConditionGroup; // evaluated at portfolio level (e.g. benchmark > SMA200)
  rulesTree: StrategyRuleNode[];

  portfolio: {
    maxHoldings: number;
    minHoldings: number;
    weighting: WeightingMethod;
    customWeights: Record<string, number>;
    maxWeightPct: number;
    minWeightPct: number;
    volLookback: number;
    otherwiseAction: 'cash' | 'defensive';
    bufferRank: number;
    wholeShareSizingMode: 'floor_cash_over_close' | 'floor_target_over_close';
  };

  risk: {
    stopLossPct: number | null;
    trailingStopPct: number | null;
    takeProfitPct: number | null;
    maxDrawdownCashPct: number | null;
    cooldownSessions: number;
  };

  cashFlows: ExternalCashFlow[];
  dateRange: {
    start: string;
    end: string;
  };
  execution: ExecutionPolicy;
  originalSnapshot?: string; // JSON string for diffing against original
}

export interface OrderRecord {
  id: string;
  signalDate: string;
  submitDate: string;
  targetFillDate: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  requestedShares: number;
  referencePrice: number;
  estimatedNotional: number;
  reason: string;
  status: 'filled' | 'partial' | 'capped' | 'rejected' | 'cancelled';
  statusNote?: string;
}

export interface FillRecord {
  id: string;
  orderId: string;
  date: string;
  signalDate: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  shares: number;
  price: number;
  grossValue: number;
  fee: number;
  netValue: number;
  wasCapped: boolean;
  gapPct: number;
  reason: string;
}

export interface TradeRecord {
  id: string;
  symbol: string;
  entryDate: string;
  exitDate: string | null; // null if still open at end of run
  entrySignalDate: string;
  exitSignalDate: string | null;
  entryPrice: number;
  exitPrice: number | null;
  shares: number;
  entryFee: number;
  exitFee: number;
  grossPnl: number;
  netPnl: number;
  returnPct: number;
  holdingSessions: number;
  entryReason: string;
  exitReason: string;
  entryOrderId: string;
  exitOrderId: string | null;
}

export interface PositionSnapshot {
  symbol: string;
  shares: number;
  price: number;
  marketValue: number;
  avgCost: number;
  unrealizedPnl: number;
  weight: number;
  stale?: boolean;
}

export interface CashLedgerEntry {
  id: string;
  date: string;
  type:
    | 'initial'
    | 'buy'
    | 'sell'
    | 'fee'
    | 'dividend_entitlement'
    | 'dividend_payment'
    | 'interest'
    | 'deposit'
    | 'withdrawal'
    | 'split_memo';
  symbol?: string;
  amount: number;
  balanceAfter: number;
  receivableAfter: number;
  note: string;
}

export interface SymbolDecisionTrace {
  symbol: string;
  tradable: boolean;
  closePrice: number | null;
  rankValue: number | null;
  rank: number | null;
  passedFilter: boolean;
  filterReasons: string[];
  selected: boolean;
  targetWeight: number;
  priorWeight: number;
  outcome: 'buy' | 'sell' | 'hold' | 'rebalance' | 'excluded_filter' | 'excluded_rank' | 'excluded_data' | 'excluded_regime' | 'excluded_cooldown' | 'not_selected';
  explanation: string;
  indicators: Record<string, number | null>;
}

export interface DecisionTrace {
  date: string;
  nextFillDate: string | null;
  isRebalanceDate: boolean;
  regimePassed: boolean;
  regimeNote: string;
  portfolioEquity: number;
  cashBefore: number;
  targetCashWeight: number;
  candidates: SymbolDecisionTrace[];
  ordersGenerated: string[];
  warnings: string[];
}

export interface DailyEquityPoint {
  date: string;
  equity: number;
  cash: number;
  positionsValue: number;
  receivables: number;
  liabilities: number;
  drawdown: number; // negative decimal e.g. -0.3333
  benchmarkEquity: number;
  benchmarkDrawdown: number;
  dailyReturn: number;
  benchmarkReturn: number;
  twrIndex: number;
  benchmarkTwrIndex: number;
  externalFlow: number;
  exposure: number; // 0..1
  holdingsCount: number;
  positions: Record<string, { shares: number; price: number; value: number; avgCost: number }>;
}

export interface DrawdownEpisode {
  id: number;
  peakDate: string;
  peakEquity: number;
  troughDate: string;
  troughEquity: number;
  recoveryDate: string | null;
  depth: number; // negative decimal
  peakToTroughSessions: number;
  troughToRecoverySessions: number | null;
  totalUnderwaterSessions: number;
  recovered: boolean;
}

export interface MetricSummary {
  // Primary 6
  endingWealth: number;
  cagr: number | null;
  benchmarkCagr: number | null;
  cagrDiffPp: number | null; // percentage points
  maxDrawdown: number; // negative decimal
  benchmarkMaxDrawdown: number;
  sharpe: number | null;
  benchmarkSharpe: number | null;
  volatility: number | null;
  benchmarkVolatility: number | null;

  // Extended return
  beginningWealth: number;
  benchmarkEndingWealth: number;
  totalDeposits: number;
  totalWithdrawals: number;
  netProfit: number;
  totalReturn: number;
  benchmarkTotalReturn: number;
  twrTotalReturn: number;
  xirr: number | null;
  arithmeticAnnualReturn: number | null;
  relativeWealthRatio: number;
  excessWealth: number;
  totalDividends: number;
  totalFees: number;
  totalInterest: number;

  // Risk
  downsideDeviation: number | null;
  sortino: number | null;
  calmar: number | null;
  informationRatio: number | null;
  treynor: number | null;
  trackingError: number | null;
  beta: number | null;
  alpha: number | null;
  omega: number | null;
  upsideCapture: number | null;
  downsideCapture: number | null;
  correlation: number | null;
  skewness: number | null;
  excessKurtosis: number | null;
  var95: number | null;
  cvar95: number | null;
  ulcerIndex: number | null;
  longestUnderwaterSessions: number;
  longestBelowRelPeakSessions: number;

  // Activity / Portfolio
  sessions: number;
  yearsElapsed: number;
  rebalanceCount: number;
  orderCount: number;
  fillCount: number;
  cappedFillCount: number;
  rejectedOrderCount: number;
  closedTradeCount: number;
  winRate: number | null;
  profitFactor: number | null;
  expectancy: number | null;
  avgHoldingSessions: number | null;
  annualTurnover: number | null;
  avgExposure: number;
  avgHoldings: number;
  effectiveHoldings: number | null;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  bestDay: { date: string; ret: number } | null;
  worstDay: { date: string; ret: number } | null;
  bestMonth: { period: string; ret: number } | null;
  worstMonth: { period: string; ret: number } | null;
  positiveMonthsPct: number | null;
  positiveYearsPct: number | null;
  worstRelativeYear: { year: number; diffPp: number } | null;
}

export interface AnnualReturnRow {
  year: number;
  strategyReturn: number;
  benchmarkReturn: number;
  diffPp: number;
  strategyEndEquity: number;
  benchmarkEndEquity: number;
  maxDrawdown: number;
  partial: boolean;
  sessions: number;
}

export interface MonthlyReturnCell {
  year: number;
  month: number; // 1..12
  period: string; // YYYY-MM
  strategyReturn: number;
  benchmarkReturn: number;
  diffPp: number;
  partial: boolean;
}

export interface AccountingCheckResult {
  passed: boolean;
  maxAbsDiscrepancy: number;
  checkedDays: number;
  firstFailureDate: string | null;
  notes: string[];
}

export interface RunProvenance {
  runId: string;
  parentRunId: string | null;
  familyId: string;
  runType: RunType;
  workspace: WorkspaceId;
  strategyId: string;
  strategyName: string;
  strategyVersion: number;
  datasetId: string;
  datasetFingerprint: string;
  datasetVersion: number;
  synthetic: boolean;
  cacheKey: string;
  resultFingerprint: string;
  createdAt: string;
  elapsedMs: number;
  timezone: string;
  calendar: string;
  engineVersion: string;
  analyticsVersion: string;
  schemaVersion: string;
  uiVersion: string;
  reportVersion: string;
  seed?: number;
  startDate: string;
  endDate: string;
  requestedStartDate: string;
  requestedEndDate: string;
  warmupSessions: number;
}

export interface BacktestRun {
  id: string;
  name: string;
  notes: string;
  tags: string[];
  favorite: boolean;
  archived: boolean;
  status: 'completed' | 'failed' | 'cancelled';
  errorMessage?: string;
  provenance: RunProvenance;
  strategySnapshot: StrategyDefinition;
  daily: DailyEquityPoint[];
  orders: OrderRecord[];
  fills: FillRecord[];
  trades: TradeRecord[];
  ledger: CashLedgerEntry[];
  decisions: DecisionTrace[];
  drawdowns: DrawdownEpisode[];
  metrics: MetricSummary;
  annual: AnnualReturnRow[];
  monthly: MonthlyReturnCell[];
  accounting: AccountingCheckResult;
  warnings: string[];
}

export interface RollingWindowRow {
  startDate: string;
  endDate: string;
  horizonMonths: number;
  strategyReturn: number; // cumulative if <12m, annualized if >=12m
  benchmarkReturn: number;
  strategyCumulative: number;
  benchmarkCumulative: number;
  excessReturn: number; // strategyReturn - benchmarkReturn
  excessWealthOn100k: number;
  won: boolean;
  tie: boolean;
  maxDrawdown: number;
}

export interface RollingHorizonSummary {
  horizonMonths: number;
  label: string;
  available: boolean;
  reason?: string;
  isAnnualized: boolean;
  totalWindows: number;
  disjointCount: number;
  firstStart: string | null;
  lastStart: string | null;
  winRate: number | null;
  lossRate: number | null;
  tieRate: number | null;
  absoluteLossRate: number | null;
  meanStrategy: number | null;
  medianStrategy: number | null;
  meanBenchmark: number | null;
  meanExcess: number | null;
  medianExcess: number | null;
  bestExcess: { date: string; value: number } | null;
  worstExcess: { date: string; value: number } | null;
  percentilesExcess: Record<string, number | null>;
  windows: RollingWindowRow[];
}

export interface WalkForwardFold {
  foldIndex: number;
  design: 'expanding' | 'rolling';
  trainStart: string;
  trainEnd: string;
  valStart: string;
  valEnd: string;
  trainSessions: number;
  valSessions: number;
  strategyReturn: number;
  benchmarkReturn: number;
  diffPp: number;
  maxDrawdown: number;
  sharpe: number | null;
  selectedParamNote: string;
}

export interface RegimeEpisodeStats {
  regime: string;
  label: string;
  description: string;
  sessions: number;
  pctOfSample: number;
  episodes: number;
  strategyAnnualized: number | null;
  benchmarkAnnualized: number | null;
  diffPp: number | null;
  strategyMaxDd: number | null;
  retrospective: true;
}

export interface StressScenarioRow {
  id: string;
  category: 'cost' | 'delay' | 'schedule' | 'share_mode' | 'exclusion' | 'capital';
  label: string;
  parameterValue: string;
  cagr: number | null;
  diffVsBasePp: number | null;
  diffVsBenchPp: number | null;
  maxDrawdown: number;
  sharpe: number | null;
  totalFees: number;
  endingWealth: number;
}

export interface MonteCarloConfig {
  method: 'moving_block' | 'stationary';
  blockLength: number;
  paths: number;
  horizonYears: number;
  initialCapital: number;
  annualContribution: number;
  annualWithdrawal: number;
  inflationPct: number;
  targetWealth: number;
  excessRetentionPct: number; // 125, 100, 75, 50, 25, 0, -25, -50
  seed: number;
}

export interface MonteCarloResult {
  config: MonteCarloConfig;
  sourceRunId: string;
  sourceSessions: number;
  percentilesByYear: Array<{
    year: number;
    p5: number;
    p10: number;
    p25: number;
    p50: number;
    p75: number;
    p90: number;
    p95: number;
    benchP50: number;
  }>;
  ending: {
    mean: number;
    median: number;
    p1: number;
    p5: number;
    p10: number;
    p25: number;
    p75: number;
    p90: number;
    p95: number;
    p99: number;
    probLoss: number;
    probBeatBenchmark: number;
    probHitTarget: number;
    medianMaxDrawdown: number;
    p95MaxDrawdown: number;
  };
  convergenceHalfDiffPct: number;
  warnings: string[];
}

export type EvidenceStatus = 'passed' | 'failed' | 'warning' | 'inconclusive' | 'unverified' | 'not_applicable';

export interface TrustCheckRow {
  id: string;
  category: 'calculation' | 'data' | 'historical_evidence' | 'research_integrity' | 'forward';
  title: string;
  status: EvidenceStatus;
  summary: string;
  method: string;
  expected: string;
  observed: string;
  limitations: string;
  correction: string;
  linkedRoute?: NavRoute;
}

export interface EngineCheckResult {
  id: string;
  name: string;
  section: string;
  passed: boolean;
  summary: string;
  inputs: string;
  expected: string;
  observed: string;
  maxDiff: string;
  details?: Array<{ label: string; expected: string; observed: string; match: boolean }>;
}

export interface ResearchLedgerEntry {
  id: string;
  timestamp: string;
  workspace: WorkspaceId;
  kind: 'protocol' | 'hypothesis' | 'run' | 'edit' | 'selection' | 'rejection' | 'budget_change' | 'manifest' | 'note';
  title: string;
  detail: string;
  familyId?: string;
  runId?: string;
  configHash?: string;
  outcomeViewed?: boolean;
}

export interface ResearchBudgets {
  maxFamilies: number;
  maxDistinctConfigs: number;
  maxSeriousCandidates: number;
  maxFinalists: number;
  maxPrimaryRevised: number;
  maxFinalEvaluations: number;
  priorExternalUsageReconciled: boolean;
}

export interface ForwardTestRecord {
  id: string;
  strategyId: string;
  strategyName: string;
  strategyVersion: number;
  frozenSnapshot: StrategyDefinition;
  registeredAt: string;
  engineVersion: string;
  benchmarkSymbol: string;
  initialCapital: number;
  expectedRisks: string;
  failureConditions: string;
  feedEnabled: false; // starts disabled; owner must explicitly wire isolated feed
  status: 'registered_waiting' | 'simulated_clock' | 'paused';
  simulatedDate: string;
  observations: Array<{
    id: string;
    date: string;
    recordedAt: string;
    kind: 'timely' | 'delayed_reconstruction' | 'simulated_clock';
    signalSummary: string;
    equity: number;
    benchmarkEquity: number;
    note: string;
  }>;
}

export interface DashboardWidget {
  id: string;
  type: 'kpis' | 'wealth_dd' | 'relative_wealth' | 'rolling_excess' | 'annual_bars' | 'monthly_heatmap' | 'summary_note' | 'recent_trades';
  title: string;
  visible: boolean;
  colSpan: 1 | 2;
  order: number;
}

export interface LayoutPreset {
  id: string;
  name: string;
  widgets: DashboardWidget[];
  density: 'compact' | 'comfortable';
}

export interface AppSettings {
  theme: 'dark' | 'light' | 'system';
  precision: number;
  compactCurrency: boolean;
  showInspector: boolean;
  sidebarCollapsed: boolean;
  geminiOptIn: boolean;
  geminiModel: string;
  activePresetId: string;
  density: 'compact' | 'comfortable';
}

export interface InspectorState {
  tab: 'rule' | 'decision' | 'trade' | 'metric' | 'chart';
  selectedDate?: string;
  selectedTradeId?: string;
  selectedMetricKey?: string;
}

export interface ParsedEnglishResult {
  success: boolean;
  source?: 'local' | 'gemini';
  model?: string;
  summary?: string;
  strategyPatch: Partial<StrategyDefinition>;
  recognizedClauses: Array<{ clause: string; mappedTo: string }>;
  unansweredDecisions: string[];
  conflicts: string[];
  dataDependencies: string[];
  unsupportedWording: string[];
  plainEnglishSheet: string[];
  lossyWarning: boolean;
}
