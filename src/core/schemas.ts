import { z } from 'zod';

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');

export const ohlcvBarSchema = z
  .object({
    date: isoDateSchema,
    open: z.number().finite().positive(),
    high: z.number().finite().positive(),
    low: z.number().finite().positive(),
    close: z.number().finite().positive(),
    volume: z.number().finite().nonnegative(),
    adjClose: z.number().finite().positive().optional(),
    stale: z.boolean().optional(),
    suspended: z.boolean().optional(),
    availableAt: z.string().optional(),
  })
  .refine((b) => b.high >= b.low && b.high >= b.open && b.high >= b.close && b.low <= b.open && b.low <= b.close, {
    message: 'Impossible OHLC bar: high must be >= open/close/low and low <= open/close/high',
  });

export const indicatorSpecSchema = z.object({
  id: z.string().min(1),
  lookback: z.number().int().min(1).max(2000),
  lookback2: z.number().int().min(1).max(2000).optional(),
  skip: z.number().int().min(0).max(500).optional(),
  lag: z.number().int().min(0).max(500).optional(),
  symbol: z.string().min(1).max(32).optional(),
});

export const executionPolicySchema = z.object({
  profileId: z.enum(['theoretical', 'standard_retail', 'conservative_retail', 'whole_shares', 'delayed', 'custom']),
  initialCapital: z.number().finite().positive().max(1e12),
  fractionalShares: z.boolean(),
  sharePrecision: z.number().int().min(0).max(8),
  timing: z.enum(['next_open', 'next_close']),
  delaySessions: z.number().int().min(0).max(20),
  feeMode: z.enum(['all_in_bps', 'components']),
  allInBpsPerSide: z.number().finite().min(0).max(1000),
  commissionPerTrade: z.number().finite().min(0).max(10000),
  spreadBps: z.number().finite().min(0).max(1000),
  slippageBps: z.number().finite().min(0).max(1000),
  minTradeValue: z.number().finite().min(0).max(1e9),
  cashReservePct: z.number().finite().min(0).max(99),
  idleCashAnnualYieldPct: z.number().finite().min(0).max(50),
  insufficientCashPolicy: z.enum(['cap_affordable', 'reject', 'partial_fill']),
  dividendPolicy: z.enum(['reinvest_after_payment', 'hold_cash']),
  settlementDays: z.number().int().min(0).max(10),
});

export const backupEnvelopeSchema = z.object({
  format: z.literal('quantlab-backup'),
  version: z.number().int().min(1),
  exportedAt: z.string(),
  checksum: z.string().min(8),
  payload: z.object({
    strategies: z.array(z.any()),
    runs: z.array(z.any()),
    datasets: z.array(z.any()),
    ledger: z.array(z.any()),
    forwardTests: z.array(z.any()),
    budgets: z.any().optional(),
    settings: z.any().optional(),
    layouts: z.array(z.any()).optional(),
  }),
});

export const layoutExportSchema = z.object({
  format: z.literal('quantlab-layout'),
  version: z.number().int().min(1),
  preset: z.object({
    id: z.string(),
    name: z.string().min(1).max(80),
    density: z.enum(['compact', 'comfortable']),
    widgets: z.array(
      z.object({
        id: z.string(),
        type: z.enum([
          'kpis',
          'wealth_dd',
          'relative_wealth',
          'rolling_excess',
          'annual_bars',
          'monthly_heatmap',
          'summary_note',
          'recent_trades',
        ]),
        title: z.string(),
        visible: z.boolean(),
        colSpan: z.union([z.literal(1), z.literal(2)]),
        order: z.number().int(),
      })
    ),
  }),
});

export const providerFetchRequestSchema = z.object({
  provider: z.enum(['stooq', 'tiingo', 'fred', 'fixture']),
  symbol: z
    .string()
    .trim()
    .min(1)
    .max(24)
    .regex(/^[A-Za-z0-9._-]+$/, 'Invalid symbol format'),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  workspace: z.enum(['practice', 'research']),
});

export const geminiParseRequestSchema = z.object({
  englishText: z.string().trim().min(5).max(4000),
  universe: z.array(z.string().max(24)).max(50).optional(),
  availableSymbols: z.array(z.string().max(24)).max(100).optional(),
  benchmarkSymbol: z.string().max(24).optional(),
  optInConfirmed: z.literal(true),
});

export const VALID_INDICATOR_IDS = [
  'price_return',
  'total_return',
  'skip_return',
  'sma',
  'ema',
  'wma',
  'rsi',
  'macd_line',
  'macd_signal',
  'macd_hist',
  'atr',
  'volatility',
  'bollinger_upper',
  'bollinger_lower',
  'bollinger_pctb',
  'stochastic_k',
  'cci',
  'roc',
  'avg_volume',
  'rel_volume',
  'obv',
  'high_52w_dist',
  'low_52w_dist',
  'donchian_upper',
  'donchian_lower',
  'drawdown',
  'downside_vol',
  'rolling_sharpe',
  'vol_adj_momentum',
  'reg_slope',
  'r_squared',
  'momentum_consistency',
  'close',
  'open',
  'beta',
  'correlation',
] as const;

export const geminiConditionSchema = z.object({
  leftId: z.enum(VALID_INDICATOR_IDS),
  leftLookback: z.number().int().min(1).max(1000),
  leftLookback2: z.number().int().min(1).max(1000).optional(),
  leftSkip: z.number().int().min(0).max(500).optional(),
  op: z.enum(['>', '>=', '<', '<=', '==', '!=', 'crosses_above', 'crosses_below']),
  rightType: z.enum(['constant', 'indicator']),
  rightValue: z.number().finite().optional(),
  rightId: z.enum(VALID_INDICATOR_IDS).optional(),
  rightLookback: z.number().int().min(1).max(1000).optional(),
  rightLookback2: z.number().int().min(1).max(1000).optional(),
});

export const geminiExtractedStrategySchema = z.object({
  strategyName: z.string().max(120).optional(),
  summary: z.string().max(600).optional(),
  universe: z.array(z.string().min(1).max(24)).max(50).optional(),
  benchmarkSymbol: z.string().min(1).max(24).optional(),
  defensiveSymbol: z.string().min(1).max(24).optional(),
  frequency: z
    .enum(['daily', 'weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual'])
    .optional(),
  anchor: z.enum(['last_trading_day', 'first_trading_day', 'monday', 'friday']).optional(),
  rebalanceMode: z.enum(['full', 'band', 'signal_only']).optional(),
  bandPct: z.number().finite().min(0).max(50).optional(),
  rankingEnabled: z.boolean().optional(),
  rankingIndicator: z.enum(VALID_INDICATOR_IDS).optional(),
  lookback: z.number().int().min(1).max(1000).optional(),
  lookback2: z.number().int().min(1).max(1000).optional(),
  skip: z.number().int().min(0).max(500).optional(),
  direction: z.enum(['desc', 'asc']).optional(),
  tieBreaker: z.enum(['alphabetical', 'reverse_alphabetical', 'prior_weight']).optional(),
  entryCombinator: z.enum(['AND', 'OR']).optional(),
  entryConditions: z.array(geminiConditionSchema).max(12).optional(),
  exitCombinator: z.enum(['AND', 'OR']).optional(),
  exitConditions: z.array(geminiConditionSchema).max(12).optional(),
  regimeCombinator: z.enum(['AND', 'OR']).optional(),
  regimeConditions: z.array(geminiConditionSchema).max(8).optional(),
  maxHoldings: z.number().int().min(1).max(500).optional(),
  weighting: z.enum(['equal', 'inverse_vol', 'rank', 'momentum']).optional(),
  maxWeightPct: z.number().finite().min(1).max(100).optional(),
  volLookback: z.number().int().min(5).max(500).optional(),
  otherwiseAction: z.enum(['cash', 'defensive']).optional(),
  stopLossPct: z.number().finite().min(1).max(95).nullable().optional(),
  trailingStopPct: z.number().finite().min(1).max(95).nullable().optional(),
  takeProfitPct: z.number().finite().min(1).max(1000).nullable().optional(),
  timing: z.enum(['next_open', 'next_close']).optional(),
  delaySessions: z.number().int().min(0).max(20).optional(),
  fractionalShares: z.boolean().optional(),
  allInBpsPerSide: z.number().finite().min(0).max(500).optional(),
  initialCapital: z.number().finite().positive().max(1e12).optional(),
  cashReservePct: z.number().finite().min(0).max(99).optional(),
  idleCashAnnualYieldPct: z.number().finite().min(0).max(50).optional(),
  recognizedClauses: z
    .array(
      z.object({
        clause: z.string().max(240),
        mappedTo: z.string().max(240),
      })
    )
    .max(30)
    .optional(),
  ambiguities: z.array(z.string().max(300)).max(15).optional(),
  conflicts: z.array(z.string().max(300)).max(15).optional(),
  unsupported: z.array(z.string().max(300)).max(15).optional(),
});

export type GeminiExtractedStrategy = z.infer<typeof geminiExtractedStrategySchema>;

export function validateStrategyStructure(strategy: {
  universe: string[];
  portfolio: {
    maxHoldings: number;
    minHoldings: number;
    maxWeightPct: number;
    minWeightPct: number;
    weighting: string;
    customWeights: Record<string, number>;
  };
  dateRange: { start: string; end: string };
  execution: { initialCapital: number; allInBpsPerSide: number; cashReservePct: number };
}): string[] {
  const errors: string[] = [];
  if (!strategy.universe || strategy.universe.length === 0) {
    errors.push('Universe must contain at least one instrument.');
  }
  if (strategy.portfolio.maxHoldings < 1) {
    errors.push('Max holdings must be at least 1.');
  }
  if (strategy.portfolio.minHoldings > strategy.portfolio.maxHoldings) {
    errors.push('Min holdings cannot exceed max holdings.');
  }
  if (strategy.portfolio.maxWeightPct <= 0 || strategy.portfolio.maxWeightPct > 100) {
    errors.push('Max position weight must be between 0% and 100%.');
  }
  if (strategy.portfolio.minWeightPct < 0 || strategy.portfolio.minWeightPct > strategy.portfolio.maxWeightPct) {
    errors.push('Min position weight cannot exceed max position weight.');
  }
  if (strategy.portfolio.weighting === 'custom') {
    const sum = Object.values(strategy.portfolio.customWeights).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
    if (sum > 100.0001) {
      errors.push(`Custom weights sum to ${sum.toFixed(2)}%, which exceeds 100% (unleveraged only).`);
    }
    if (Object.values(strategy.portfolio.customWeights).some((v) => v < 0)) {
      errors.push('Custom weights cannot be negative (long-only only).');
    }
  }
  if (strategy.dateRange.start && strategy.dateRange.end && strategy.dateRange.start >= strategy.dateRange.end) {
    errors.push('Start date must precede end date.');
  }
  if (strategy.execution.initialCapital <= 0) {
    errors.push('Initial capital must be positive.');
  }
  if (strategy.execution.allInBpsPerSide < 0) {
    errors.push('Transaction cost cannot be negative.');
  }
  if (strategy.execution.cashReservePct < 0 || strategy.execution.cashReservePct >= 100) {
    errors.push('Cash reserve must be between 0% and 99%.');
  }
  return errors;
}
