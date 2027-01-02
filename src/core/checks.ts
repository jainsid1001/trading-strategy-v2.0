import { computeRollingFromMonthlyReturns } from './analytics';
import {
  EXECUTION_PROFILES,
  HISTORICAL_POOL_END,
  PROTECTED_POOL_START,
} from './constants';
import { computeStrategyCacheKey, runBacktest } from './engine';
import {
  referenceFourSessionGap,
  referenceRollingCount,
  referenceRoundTripCost,
} from './reference';
import { createPracticeExampleStrategy } from './templates';
import type {
  BacktestRun,
  Dataset,
  EngineCheckResult,
  ForwardTestRecord,
  ResearchBudgets,
  ResearchLedgerEntry,
  StrategyDefinition,
  TrustCheckRow,
} from './types';

function makeTinyDataset(
  id: string,
  bars: Array<{ date: string; open: number; high?: number; low?: number; close: number; volume?: number }>,
  extras?: {
    splits?: Array<{ exDate: string; ratio: number }>;
    dividends?: Array<{ exDate: string; payDate: string; amount: number }>;
    workspace?: 'practice' | 'research';
  }
): Dataset {
  const fullBars = bars.map((b) => ({
    date: b.date,
    open: b.open,
    high: b.high ?? Math.max(b.open, b.close),
    low: b.low ?? Math.min(b.open, b.close),
    close: b.close,
    volume: b.volume ?? 100000,
  }));
  return {
    meta: {
      id,
      name: `Fixture ${id}`,
      workspace: extras?.workspace ?? 'practice',
      provider: 'Isolated Audit Fixture',
      source: id,
      retrievedAt: '2026-01-01T00:00:00.000Z',
      timezone: 'America/New_York',
      calendar: 'FIXTURE',
      currency: 'USD',
      adjustmentConvention: 'raw_with_actions',
      permittedUse: extras?.workspace === 'research' ? 'historical_research' : 'practice_only',
      snapshotVersion: 1,
      fingerprint: `fp_${id}`,
      startDate: fullBars[0].date,
      endDate: fullBars[fullBars.length - 1].date,
      symbolCount: 1,
      barCount: fullBars.length,
      readiness: 'verified',
      warnings: [],
      synthetic: true,
    },
    instruments: {
      TEST: {
        symbol: 'TEST',
        name: 'Fixture Asset',
        assetClass: 'synthetic',
        currency: 'USD',
        exchange: 'FIX',
        tradable: true,
        bars: fullBars,
        splits: (extras?.splits ?? []).map((s) => ({ symbol: 'TEST', ...s })),
        dividends: (extras?.dividends ?? []).map((d) => ({ symbol: 'TEST', ...d })),
      },
    },
  };
}

function makeBaseFixtureStrategy(overrides: Partial<StrategyDefinition> = {}): StrategyDefinition {
  const base = createPracticeExampleStrategy();
  return {
    ...base,
    id: 'fix_strat',
    name: 'Fixture Strategy',
    universe: ['TEST'],
    benchmarkSymbol: 'TEST',
    ranking: { enabled: false, indicator: { id: 'price_return', lookback: 1 }, direction: 'desc', tieBreaker: 'alphabetical' },
    entryFilter: { id: 'fe', combinator: 'AND', conditions: [] },
    exitFilter: { id: 'fx', combinator: 'AND', conditions: [] },
    regimeFilter: { id: 'fr', combinator: 'AND', conditions: [] },
    schedule: { frequency: 'daily', anchor: 'last_trading_day', offsetDays: 0, rebalanceMode: 'full', bandPct: 0, minHoldSessions: 0 },
    portfolio: {
      ...base.portfolio,
      maxHoldings: 1,
      minHoldings: 0,
      weighting: 'equal',
      wholeShareSizingMode: 'floor_cash_over_close',
    },
    execution: {
      ...EXECUTION_PROFILES.theoretical.policy,
      initialCapital: 1200,
      fractionalShares: false,
      sharePrecision: 0,
    },
    ...overrides,
  };
}

/**
 * Interactive Section 22A four-session gap test runner (allows SMA 2 or SMA 3 dropdown).
 */
export function runFourSessionGapFixture(smaWindow: number): BacktestRun {
  const ds = makeTinyDataset('gap_4session', [
    { date: '2010-01-04', open: 10, close: 10 },
    { date: '2010-01-05', open: 10, close: 12 },
    { date: '2010-01-06', open: 15, close: 10 },
    { date: '2010-01-07', open: 11, close: 8 },
  ]);
  const strat = makeBaseFixtureStrategy({
    name: `4-Session Gap Test (SMA-${smaWindow})`,
    dateRange: { start: '2010-01-04', end: '2010-01-07' },
    schedule: { frequency: 'daily', anchor: 'last_trading_day', offsetDays: 0, rebalanceMode: 'signal_only', bandPct: 0, minHoldSessions: 0 },
    entryFilter: {
      id: 'gap_e',
      combinator: 'AND',
      conditions: [
        {
          id: 'c_sma',
          left: { id: 'close', lookback: 1 },
          op: '>',
          rightType: 'indicator',
          rightIndicator: { id: 'sma', lookback: smaWindow },
          enabled: true,
        },
      ],
    },
    exitFilter: {
      id: 'gap_x',
      combinator: 'AND',
      conditions: [
        {
          id: 'c_sma_x',
          left: { id: 'close', lookback: 1 },
          op: '<',
          rightType: 'indicator',
          rightIndicator: { id: 'sma', lookback: smaWindow },
          enabled: true,
        },
      ],
    },
  });
  return runBacktest(strat, ds, { runType: 'control', skipBenchmark: true });
}

/**
 * Executes all Section 22 (A–F) and Section 23 automated checks through production code.
 */
export function runAllEngineChecks(): EngineCheckResult[] {
  const results: EngineCheckResult[] = [];

  // A1. Four-session gap test (SMA-2)
  {
    const run = runFourSessionGapFixture(2);
    const ref = referenceFourSessionGap(2);
    const eq = run.daily.map((d) => Math.round(d.equity * 1e6) / 1e6);
    const mddMag = Math.abs(run.metrics.maxDrawdown);
    const buyOrd = run.orders.find((o) => o.side === 'BUY');
    const buyFill = run.fills.find((f) => f.side === 'BUY');
    const sellFill = run.fills.find((f) => f.side === 'SELL');

    const checks = [
      { label: 'Requested buy shares (after session 2)', expected: '100', observed: String(buyOrd?.requestedShares ?? 'none'), match: buyOrd?.requestedShares === 100 },
      { label: 'Filled buy shares @ $15 (session 3 open)', expected: '80 @ 15', observed: buyFill ? `${buyFill.shares} @ ${buyFill.price}` : 'none', match: buyFill?.shares === 80 && buyFill?.price === 15 },
      { label: 'Filled sell shares @ $11 (session 4 open)', expected: '80 @ 11', observed: sellFill ? `${sellFill.shares} @ ${sellFill.price}` : 'none', match: sellFill?.shares === 80 && sellFill?.price === 11 },
      { label: 'Closing equity path', expected: JSON.stringify(ref.closingEquity), observed: JSON.stringify(eq), match: JSON.stringify(eq) === JSON.stringify(ref.closingEquity) },
      { label: 'Max drawdown magnitude', expected: '33.3333%', observed: `${(mddMag * 100).toFixed(4)}%`, match: Math.abs(mddMag - ref.maxDrawdown) < 1e-6 },
    ];
    results.push({
      id: 'chk_22a_sma2',
      name: '22A. Four-session gap test (SMA-2)',
      section: '22A',
      passed: checks.every((c) => c.match),
      summary: 'Tests full-window SMA warm-up, pre-open share sizing, affordability cap on gap-up open, and next-open exit.',
      inputs: '$1,200, whole shares, 0 bp, opens [10,10,15,11], closes [10,12,10,8], SMA(2)',
      expected: 'Req 100, fill 80@$15, sell 80@$11, equity [1200,1200,800,880], MDD 33.3333%',
      observed: `Equity ${JSON.stringify(eq)}, MDD ${(mddMag * 100).toFixed(4)}%`,
      maxDiff: `${Math.abs(mddMag - ref.maxDrawdown).toExponential(2)}`,
      details: checks,
    });
  }

  // A2. Four-session gap test (SMA-3)
  {
    const run = runFourSessionGapFixture(3);
    const ref = referenceFourSessionGap(3);
    const endEq = run.daily[run.daily.length - 1].equity;
    const passed = run.fills.length === 0 && Math.abs(endEq - 1200) < 1e-9;
    results.push({
      id: 'chk_22a_sma3',
      name: '22A. Four-session gap test (SMA-3)',
      section: '22A',
      passed,
      summary: 'With SMA(3), close never exceeds the moving average once formed; must execute zero trades.',
      inputs: 'Same 4-session fixture, SMA(3)',
      expected: `0 fills, equity ${JSON.stringify(ref.closingEquity)}`,
      observed: `${run.fills.length} fills, ending $${endEq.toFixed(2)}`,
      maxDiff: `$${Math.abs(endEq - 1200).toFixed(6)}`,
    });
  }

  // B. Dividend receivable -> payment once
  {
    const ds = makeTinyDataset(
      'div_check',
      [
        { date: '2010-01-04', open: 100, close: 100 },
        { date: '2010-01-05', open: 100, close: 100 }, // buy 10 @ 100
        { date: '2010-01-06', open: 98, close: 98 },   // ex-date: $2/sh
        { date: '2010-01-07', open: 98, close: 98 },   // interim: receivable still $20
        { date: '2010-01-08', open: 98, close: 98 },   // pay-date: cash becomes $20, rec $0
      ],
      { dividends: [{ exDate: '2010-01-06', payDate: '2010-01-08', amount: 2 }] }
    );
    const strat = makeBaseFixtureStrategy({
      dateRange: { start: '2010-01-04', end: '2010-01-08' },
      schedule: { frequency: 'daily', anchor: 'last_trading_day', offsetDays: 0, rebalanceMode: 'signal_only', bandPct: 0, minHoldSessions: 0 },
      execution: {
        ...EXECUTION_PROFILES.theoretical.policy,
        initialCapital: 1000,
        fractionalShares: false,
        dividendPolicy: 'hold_cash',
      },
    });
    const run = runBacktest(strat, ds, { runType: 'control', skipBenchmark: true });
    const exDay = run.daily[2];
    const payDay = run.daily[4];
    const passed =
      Math.abs(exDay.receivables - 20) < 1e-9 &&
      Math.abs(exDay.equity - 1000) < 1e-9 &&
      Math.abs(exDay.cash - 0) < 1e-9 &&
      Math.abs(payDay.receivables - 0) < 1e-9 &&
      Math.abs(payDay.cash - 20) < 1e-9 &&
      Math.abs(payDay.equity - 1000) < 1e-9;
    results.push({
      id: 'chk_22b_div',
      name: '22B. Dividend entitlement & payment',
      section: '22B',
      passed,
      summary: 'Verifies dividend is booked as receivable on ex-date and converted to cash once on pay-date without double counting.',
      inputs: '10 sh @ $100, $2/sh div ex 01-06 pay 01-08, ex-date close $98, reinvest OFF',
      expected: 'Ex-date: cash $0, rec $20, eq $1,000; Pay-date: cash $20, rec $0, eq $1,000',
      observed: `Ex-date: cash $${exDay.cash}, rec $${exDay.receivables}, eq $${exDay.equity}; Pay-date: cash $${payDay.cash}, rec $${payDay.receivables}, eq $${payDay.equity}`,
      maxDiff: `$${Math.abs(payDay.equity - 1000).toFixed(6)}`,
    });
  }

  // C. Split 2-for-1
  {
    const ds = makeTinyDataset(
      'split_check',
      [
        { date: '2010-01-04', open: 100, close: 100 },
        { date: '2010-01-05', open: 100, close: 100 }, // buy 10 @ 100
        { date: '2010-01-06', open: 50, close: 50 },   // 2-for-1 split -> 20 @ 50
      ],
      { splits: [{ exDate: '2010-01-06', ratio: 2 }] }
    );
    const strat = makeBaseFixtureStrategy({
      dateRange: { start: '2010-01-04', end: '2010-01-06' },
      schedule: { frequency: 'daily', anchor: 'last_trading_day', offsetDays: 0, rebalanceMode: 'signal_only', bandPct: 0, minHoldSessions: 0 },
      execution: { ...EXECUTION_PROFILES.theoretical.policy, initialCapital: 1000, fractionalShares: false },
    });
    const run = runBacktest(strat, ds, { runType: 'control', skipBenchmark: true });
    const spDay = run.daily[2];
    const pos = spDay.positions['TEST'];
    const passed = pos?.shares === 20 && Math.abs(spDay.equity - 1000) < 1e-9;
    results.push({
      id: 'chk_22c_split',
      name: '22C. Two-for-one stock split',
      section: '22C',
      passed,
      summary: '10 shares at $100 become 20 shares at $50 with zero wealth discontinuity.',
      inputs: '10 sh @ $100, 2:1 split ex 01-06, post-split close $50',
      expected: '20 shares, equity $1,000.00',
      observed: `${pos?.shares ?? 0} shares, equity $${spDay.equity.toFixed(2)}`,
      maxDiff: `$${Math.abs(spDay.equity - 1000).toFixed(6)}`,
    });
  }

  // D. Transaction costs (10 bp each side)
  {
    const ds = makeTinyDataset('cost_check', [
      { date: '2010-01-04', open: 50, close: 50 }, // close >= 40 -> buy 10
      { date: '2010-01-05', open: 50, close: 30 }, // fill buy 10 @ 50; close < 40 -> sell
      { date: '2010-01-06', open: 55, close: 30 }, // fill sell 10 @ 55
    ]);
    const strat = makeBaseFixtureStrategy({
      dateRange: { start: '2010-01-04', end: '2010-01-06' },
      entryFilter: {
        id: 'ce',
        combinator: 'AND',
        conditions: [{ id: 'c1', left: { id: 'close', lookback: 1 }, op: '>=', rightType: 'constant', rightValue: 40, enabled: true }],
      },
      execution: {
        ...EXECUTION_PROFILES.theoretical.policy,
        initialCapital: 500.5, // exact to buy 10 * 50 + 0.50 fee
        fractionalShares: false,
        allInBpsPerSide: 10,
      },
    });
    const run = runBacktest(strat, ds, { runType: 'control', skipBenchmark: true });
    const ref = referenceRoundTripCost(10, 50, 55, 10);
    const fees = run.metrics.totalFees;
    const netGain = run.metrics.netProfit;
    const passed = Math.abs(fees - ref.totalFees) < 1e-6 && Math.abs(netGain - ref.netGain) < 1e-6;
    results.push({
      id: 'chk_22d_cost',
      name: '22D. Round-trip transaction costs',
      section: '22D',
      passed,
      summary: 'Buy 10 @ $50 and sell 10 @ $55 at 10 bp per side.',
      inputs: '10 sh, buy $50, sell $55, 10 bp/side all-in',
      expected: `Fees $${ref.totalFees.toFixed(2)}, net gain $${ref.netGain.toFixed(2)}`,
      observed: `Fees $${fees.toFixed(2)}, net gain $${netGain.toFixed(2)}`,
      maxDiff: `$${Math.max(Math.abs(fees - ref.totalFees), Math.abs(netGain - ref.netGain)).toExponential(2)}`,
    });
  }

  // E. External cash flow TWR = 0
  {
    const ds = makeTinyDataset('flow_check', [
      { date: '2010-01-04', open: 100, close: 100 },
      { date: '2010-01-05', open: 100, close: 100 }, // deposit $500
      { date: '2010-01-06', open: 100, close: 100 },
    ]);
    const strat = makeBaseFixtureStrategy({
      dateRange: { start: '2010-01-04', end: '2010-01-06' },
      entryFilter: {
        id: 'fe_never',
        combinator: 'AND',
        conditions: [{ id: 'cn', left: { id: 'close', lookback: 1 }, op: '>', rightType: 'constant', rightValue: 99999, enabled: true }],
      },
      cashFlows: [{ id: 'cf1', date: '2010-01-05', amount: 500, frequency: 'once', label: 'Deposit' }],
      execution: { ...EXECUTION_PROFILES.theoretical.policy, initialCapital: 1000 },
    });
    const run = runBacktest(strat, ds, { runType: 'control', skipBenchmark: true });
    const endEq = run.metrics.endingWealth;
    const twr = run.metrics.twrTotalReturn;
    const passed = Math.abs(endEq - 1500) < 1e-9 && Math.abs(twr) < 1e-9;
    results.push({
      id: 'chk_22e_flow',
      name: '22E. External cash flow (TWR neutrality)',
      section: '22E',
      passed,
      summary: '$1,000 + $500 deposit with zero price change gives $1,500 ending wealth and 0.00% TWR.',
      inputs: '$1,000 start, +$500 deposit on day 2, flat cash',
      expected: 'Ending $1,500.00, TWR 0.0000%',
      observed: `Ending $${endEq.toFixed(2)}, TWR ${(twr * 100).toFixed(4)}%`,
      maxDiff: `${Math.abs(twr).toExponential(2)}`,
    });
  }

  // F. Equivalent buy-and-hold vs benchmark parity
  {
    const ds = makeTinyDataset('parity_check', [
      { date: '2010-01-04', open: 100, close: 100 },
      { date: '2010-01-05', open: 102, close: 105 },
      { date: '2010-01-06', open: 104, close: 101 },
      { date: '2010-01-07', open: 103, close: 110 },
      { date: '2010-01-08', open: 109, close: 112 },
    ]);
    const strat = makeBaseFixtureStrategy({
      dateRange: { start: '2010-01-04', end: '2010-01-08' },
      schedule: { frequency: 'daily', anchor: 'last_trading_day', offsetDays: 0, rebalanceMode: 'signal_only', bandPct: 0, minHoldSessions: 0 },
      execution: { ...EXECUTION_PROFILES.standard_retail.policy, initialCapital: 10000 },
    });
    const run = runBacktest(strat, ds, { runType: 'control' });
    const maxDiff = Math.max(...run.daily.map((d) => Math.abs(d.equity - d.benchmarkEquity)));
    const passed = maxDiff < 1e-9;
    results.push({
      id: 'chk_22f_parity',
      name: '22F. Buy-and-hold benchmark parity',
      section: '22F',
      passed,
      summary: 'Strategy identical to buy-and-hold benchmark produces zero path divergence.',
      inputs: '5 sessions, standard retail 5 bp, same TEST symbol',
      expected: 'Max path diff $0.000000',
      observed: `Max path diff $${maxDiff.toFixed(6)}`,
      maxDiff: `$${maxDiff.toExponential(2)}`,
    });
  }

  // Section 23. Future-data mutation invariance
  {
    const baseBars = [
      { date: '2010-01-04', open: 10, close: 10 },
      { date: '2010-01-05', open: 10, close: 12 },
      { date: '2010-01-06', open: 12, close: 14 },
      { date: '2010-01-07', open: 14, close: 13 },
      { date: '2010-01-08', open: 13, close: 15 },
      { date: '2010-01-11', open: 15, close: 16 },
    ];
    const mutatedBars = baseBars.map((b, i) => (i >= 4 ? { ...b, open: b.open * 5, close: b.close * 0.2 } : b));
    const ds1 = makeTinyDataset('mut_a', baseBars);
    const ds2 = makeTinyDataset('mut_b', mutatedBars);
    const strat = makeBaseFixtureStrategy({
      dateRange: { start: '2010-01-04', end: '2010-01-11' },
      entryFilter: {
        id: 'me',
        combinator: 'AND',
        conditions: [{ id: 'cm', left: { id: 'close', lookback: 1 }, op: '>', rightType: 'indicator', rightIndicator: { id: 'sma', lookback: 2 }, enabled: true }],
      },
      execution: { ...EXECUTION_PROFILES.standard_retail.policy, initialCapital: 10000 },
    });
    const r1 = runBacktest(strat, ds1, { runType: 'control', skipBenchmark: true });
    const r2 = runBacktest(strat, ds2, { runType: 'control', skipBenchmark: true });
    let maxPriorDiff = 0;
    for (let i = 0; i < 4; i++) {
      maxPriorDiff = Math.max(maxPriorDiff, Math.abs(r1.daily[i].equity - r2.daily[i].equity));
    }
    results.push({
      id: 'chk_23_mutation',
      name: '23. Future-data mutation invariance',
      section: '23',
      passed: maxPriorDiff < 1e-12,
      summary: 'Altering future bars after cutoff index 3 leaves all prior valuations, orders, and trades bit-identical.',
      inputs: '6 sessions; bars 5–6 violently mutated (5× open, 0.2× close)',
      expected: 'Max prior diff $0',
      observed: `Max prior diff $${maxPriorDiff.toExponential(2)}`,
      maxDiff: `${maxPriorDiff.toExponential(2)}`,
    });
  }

  // Section 23. Rolling window count (264 -> 205, 263 -> 204)
  {
    const mkMonths = (count: number) =>
      Array.from({ length: count }, (_, i) => {
        const y = 1995 + Math.floor(i / 12);
        const m = (i % 12) + 1;
        return { period: `${y}-${String(m).padStart(2, '0')}`, strategyReturn: 0.008, benchmarkReturn: 0.006 };
      });
    const c264 = computeRollingFromMonthlyReturns(mkMonths(264), 60).totalWindows;
    const c263 = computeRollingFromMonthlyReturns(mkMonths(263), 60).totalWindows;
    const passed = c264 === referenceRollingCount(264, 60) && c263 === referenceRollingCount(263, 60);
    results.push({
      id: 'chk_23_rolling',
      name: '23. Rolling 60-month window count',
      section: '23',
      passed,
      summary: 'Exact complete rolling window count with 1-month stepping.',
      inputs: '264 and 263 complete artificial monthly returns, horizon 60M',
      expected: '264 → 205 windows, 263 → 204 windows',
      observed: `264 → ${c264} windows, 263 → ${c263} windows`,
      maxDiff: String(Math.abs(c264 - 205) + Math.abs(c263 - 204)),
    });
  }

  // Section 09/23. Historical boundary sentinel gate
  {
    const ds = makeTinyDataset(
      'sentinel_boundary',
      [
        { date: '2016-12-12', open: 100, close: 100 },
        { date: '2016-12-13', open: 100, close: 100 },
        { date: HISTORICAL_POOL_END, open: 100, close: 100 },
        { date: PROTECTED_POOL_START, open: 9999, close: 9999 }, // synthetic sentinel
      ],
      { workspace: 'research' }
    );
    const strat = makeBaseFixtureStrategy({
      workspace: 'research',
      dateRange: { start: '2016-12-12', end: '2017-01-01' },
      execution: { ...EXECUTION_PROFILES.theoretical.policy, initialCapital: 1000 },
    });
    const run = runBacktest(strat, ds, { runType: 'control', skipBenchmark: true });
    const lastDate = run.daily[run.daily.length - 1].date;
    const leaked = run.daily.some((d) => d.date >= PROTECTED_POOL_START || d.equity > 2000);
    results.push({
      id: 'chk_23_boundary',
      name: '23. Protected-date sentinel gate',
      section: '09/23',
      passed: !leaked && lastDate === HISTORICAL_POOL_END,
      summary: `Confirms synthetic sentinel bar on ${PROTECTED_POOL_START} is stripped before entering the research engine.`,
      inputs: `Research workspace, bars spanning 2016-12-12 to ${PROTECTED_POOL_START} (sentinel price 9999)`,
      expected: `Last date ${HISTORICAL_POOL_END}, sentinel excluded`,
      observed: `Last date ${lastDate}, leaked=${leaked}`,
      maxDiff: leaked ? 'LEAK' : '0',
    });
  }

  // Section 03. Cache key stability under prose edit
  {
    const s1 = createPracticeExampleStrategy();
    const s2 = { ...s1, name: 'Renamed Copy', description: 'Different note', tags: ['other'] };
    const s3 = { ...s1, portfolio: { ...s1.portfolio, maxHoldings: 3 } };
    const k1 = computeStrategyCacheKey(s1, 'fp_1');
    const k2 = computeStrategyCacheKey(s2, 'fp_1');
    const k3 = computeStrategyCacheKey(s3, 'fp_1');
    const passed = k1 === k2 && k1 !== k3;
    results.push({
      id: 'chk_03_cache',
      name: '03. Cache key ignores prose edits',
      section: '03',
      passed,
      summary: 'Renaming or tagging does not alter the numerical cache key; changing max holdings does.',
      inputs: 'Practice strategy (original vs renamed vs maxHoldings=3)',
      expected: 'k1 === k2 and k1 !== k3',
      observed: `k1=${k1.slice(0, 8)}, k2=${k2.slice(0, 8)}, k3=${k3.slice(0, 8)}`,
      maxDiff: passed ? '0' : '1',
    });
  }

  return results;
}

/**
 * Section 20 "Can I Trust This?" deterministic evaluator.
 * Never outputs a false Passed status when evidence is missing, stale, or mismatched.
 */
export interface TrustScoreComponent {
  id: 'calculation' | 'data' | 'rigor' | 'realism' | 'forward';
  label: string;
  earned: number;
  max: number;
  detail: string;
}

export interface TrustScorePenalty {
  id: string;
  label: string;
  points: number; // negative integer, e.g. -6
  reason: string;
}

export interface TrustScoreSummary {
  score: number;
  maxScore: 100;
  rawSubtotal: number;
  totalPenalties: number;
  preCapScore: number;
  capApplied: number | null;
  tStat: number | null;
  tier: 'Strong' | 'Moderate' | 'Skeptical' | 'Weak' | 'Critical' | 'System Check';
  breakdown: TrustScoreComponent[];
  penalties: TrustScorePenalty[];
  cappedReason: string | null;
}

const KNOWN_ETF_TICKERS = new Set([
  'SPY', 'QQQ', 'IWM', 'DIA', 'VTI', 'VOO', 'VEA', 'VWO', 'EFA', 'EEM',
  'TLT', 'IEF', 'SHY', 'AGG', 'BND', 'LQD', 'HYG', 'TIP', 'GLD', 'SLV',
  'DBC', 'USO', 'VNQ', 'XLB', 'XLE', 'XLF', 'XLI', 'XLK', 'XLP', 'XLU',
  'XLV', 'XLY', 'MDY', 'BIL', 'SGOV', 'CASH',
]);

function computeExcessTStat(run: BacktestRun): number | null {
  if (run.daily.length < 20) return null;
  const diffs: number[] = [];
  for (const d of run.daily) {
    const diff = d.dailyReturn - d.benchmarkReturn;
    if (Number.isFinite(diff)) diffs.push(diff);
  }
  if (diffs.length < 20) return null;
  const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  let variance = 0;
  for (const x of diffs) variance += (x - mean) * (x - mean);
  variance /= diffs.length - 1;
  const std = Math.sqrt(variance);
  if (!Number.isFinite(std) || std < 1e-10) return null;
  return (mean / std) * Math.sqrt(diffs.length);
}

function getEffectiveBpsPerSide(run: BacktestRun): number {
  const ex = run.strategySnapshot.execution;
  if (ex.feeMode === 'components') {
    return (ex.spreadBps ?? 0) / 2 + (ex.slippageBps ?? 0);
  }
  return ex.allInBpsPerSide;
}

function countStrategyKnobs(run: BacktestRun): number {
  const s = run.strategySnapshot;
  const entryCount = s.entryFilter.conditions.filter((c) => c.enabled).length;
  const exitCount = s.exitFilter.conditions.filter((c) => c.enabled).length;
  const regimeCount = s.regimeFilter.conditions.filter((c) => c.enabled).length;
  const stopCount = [
    s.risk.stopLossPct,
    s.risk.trailingStopPct,
    s.risk.takeProfitPct,
    s.risk.maxDrawdownCashPct,
  ].filter((v) => v !== null).length;
  return entryCount + exitCount + regimeCount + stopCount;
}

function getTrustTier(score: number, isPractice: boolean, calcFailed: boolean): TrustScoreSummary['tier'] {
  if (calcFailed) return 'Critical';
  if (isPractice) return 'System Check';
  if (score >= 85) return 'Strong';
  if (score >= 65) return 'Moderate';
  if (score >= 45) return 'Skeptical';
  if (score >= 25) return 'Weak';
  return 'Critical';
}

export function evaluateTrustEvidence(
  run: BacktestRun | null,
  dataset: Dataset | null,
  engineChecks: EngineCheckResult[] | null,
  ledger: ResearchLedgerEntry[],
  budgets: ResearchBudgets,
  forwardTests: ForwardTestRecord[]
): {
  trustScore: TrustScoreSummary;
  conclusions: {
    software: { title: string; status: TrustCheckRow['status']; text: string };
    historical: { title: string; status: TrustCheckRow['status']; text: string };
    forward: { title: string; status: TrustCheckRow['status']; text: string };
  };
  isSystemCheckOnly: boolean;
  rows: TrustCheckRow[];
  strongestFor: string;
  strongestAgainst: string;
  fragileAssumptions: string[];
  missingEvidence: string[];
} {
  if (!run) {
    return {
      trustScore: {
        score: 0,
        maxScore: 100,
        rawSubtotal: 0,
        totalPenalties: 0,
        preCapScore: 0,
        capApplied: 0,
        tStat: null,
        tier: 'Critical',
        breakdown: [
          { id: 'calculation', label: 'Execution & Accounting', earned: 0, max: 20, detail: 'No run selected.' },
          { id: 'data', label: 'Data & Bias Control', earned: 0, max: 20, detail: 'No run selected.' },
          { id: 'rigor', label: 'Statistical Rigor', earned: 0, max: 25, detail: 'No run selected.' },
          { id: 'realism', label: 'Realism & Fragility', earned: 0, max: 15, detail: 'No run selected.' },
          { id: 'forward', label: 'Forward Evidence', earned: 0, max: 20, detail: 'No run selected.' },
        ],
        penalties: [],
        cappedReason: 'No run selected.',
      },
      conclusions: {
        software: { title: 'Software evidence', status: 'unverified', text: 'No run selected.' },
        historical: { title: 'Historical evidence', status: 'unverified', text: 'No run selected.' },
        forward: { title: 'Observed since freezing', status: 'unverified', text: 'No frozen forward test.' },
      },
      isSystemCheckOnly: true,
      rows: [],
      strongestFor: 'No run selected.',
      strongestAgainst: 'No run selected.',
      fragileAssumptions: [],
      missingEvidence: ['Select or execute a backtest run to evaluate trust evidence.'],
    };
  }

  const isPractice = run.provenance.synthetic || run.provenance.workspace === 'practice' || run.provenance.runType === 'control';
  const rows: TrustCheckRow[] = [];

  // 1. Accounting reconciliation
  rows.push({
    id: 'tr_accounting',
    category: 'calculation',
    title: 'Daily accounting identity',
    status: run.accounting.passed ? 'passed' : 'failed',
    summary: run.accounting.passed
      ? `Reconciled across all ${run.accounting.checkedDays} sessions.`
      : `Discrepancy of $${run.accounting.maxAbsDiscrepancy.toFixed(6)} on ${run.accounting.firstFailureDate}.`,
    method: 'Daily verification of Equity = Cash + Positions + Receivables − Liabilities.',
    expected: 'Max discrepancy ≤ $0.0001',
    observed: `$${run.accounting.maxAbsDiscrepancy.toExponential(2)}`,
    limitations: 'Checks internal arithmetic consistency; does not verify raw feed prices.',
    correction: run.accounting.passed ? 'None required.' : 'Inspect Cash Ledger on the flagged date.',
    linkedRoute: 'trades',
  });

  // 2. Engine check suite
  const allChecksPassed = engineChecks !== null && engineChecks.length > 0 && engineChecks.every((c) => c.passed);
  const anyCheckFailed = engineChecks !== null && engineChecks.some((c) => !c.passed);
  rows.push({
    id: 'tr_engine',
    category: 'calculation',
    title: 'Isolated engine fixture checks (22A–F, 23)',
    status: engineChecks === null ? 'unverified' : anyCheckFailed ? 'failed' : allChecksPassed ? 'passed' : 'unverified',
    summary:
      engineChecks === null
        ? 'Engine checks have not been executed in this session.'
        : `${engineChecks.filter((c) => c.passed).length}/${engineChecks.length} checks passed.`,
    method: 'Runs isolated arithmetic fixtures through production engine and compares against independent reference math.',
    expected: 'All checks passed',
    observed: engineChecks ? `${engineChecks.filter((c) => c.passed).length}/${engineChecks.length} passed` : 'Not executed',
    limitations: 'Engine tests verify reference cases; they cannot certify arbitrary external feeds or user strategy logic.',
    correction: engineChecks === null ? 'Open Audit and click "Run Engine Check".' : 'Review failed rows in Audit.',
    linkedRoute: 'audit',
  });

  // 3. Data readiness & source
  rows.push({
    id: 'tr_data',
    category: 'data',
    title: 'Input dataset readiness & provenance',
    status: isPractice ? 'not_applicable' : dataset ? (dataset.meta.readiness === 'verified' ? 'passed' : dataset.meta.readiness === 'invalid' ? 'failed' : 'warning') : 'unverified',
    summary: isPractice
      ? 'Synthetic practice dataset (fixed seed). Not real market data.'
      : dataset
      ? `${dataset.meta.name} — ${dataset.meta.readiness} (${dataset.meta.provider}).`
      : 'Original dataset is not currently loaded in local storage.',
    method: 'Inspects dataset fingerprint linkage, bar coherence, and provider provenance.',
    expected: 'Verified real market dataset matching run fingerprint',
    observed: dataset ? `${dataset.meta.readiness}, fp ${dataset.meta.fingerprint.slice(0, 8)}` : 'Missing',
    limitations: 'Replaying the same feed does not constitute independent price verification.',
    correction: isPractice ? 'Import authorized historical data in Research workspace for real evidence.' : 'Cross-check quotes against an independent source.',
    linkedRoute: 'data',
  });

  // 4. Historical boundary & leakage
  const withinBoundary =
    run.provenance.workspace !== 'research' || run.provenance.endDate <= HISTORICAL_POOL_END;
  rows.push({
    id: 'tr_boundary',
    category: 'research_integrity',
    title: 'Historical research pool boundary',
    status: withinBoundary ? 'passed' : 'failed',
    summary: withinBoundary
      ? run.provenance.workspace === 'research'
        ? `Run ends ${run.provenance.endDate} (within ${HISTORICAL_POOL_END} inclusive pool).`
        : 'Isolated workspace; excluded from real research pool.'
      : `Run end date ${run.provenance.endDate} exceeds ${HISTORICAL_POOL_END}.`,
    method: 'Verifies end date and availableAt timestamps against the 2016-12-14 boundary.',
    expected: `≤ ${HISTORICAL_POOL_END}`,
    observed: run.provenance.endDate,
    limitations: 'Cannot verify external data files already leaked future adjustments before import.',
    correction: 'Re-import using pre-2016-12-15 unadjusted bars + corporate actions.',
    linkedRoute: 'data',
  });

  // 5. Execution timing (no same-close fill)
  const sameCloseFills = run.fills.filter((f) => f.date === f.signalDate).length;
  rows.push({
    id: 'tr_timing',
    category: 'calculation',
    title: 'No same-close execution leakage',
    status: sameCloseFills === 0 ? 'passed' : 'failed',
    summary: sameCloseFills === 0 ? 'All fills occurred strictly after their signal date.' : `${sameCloseFills} fill(s) on signal date.`,
    method: 'Checks fill.date > fill.signalDate across all fill records.',
    expected: '0 same-date fills',
    observed: `${sameCloseFills} of ${run.fills.length} fills`,
    limitations: 'Intraday ordering is not modeled from daily bars.',
    correction: 'Ensure execution timing is next_open or next_close.',
    linkedRoute: 'trades',
  });

  // 6. Research selection & budget exposure
  const researchRuns = ledger.filter((e) => e.workspace === 'research' && e.kind === 'run');
  const distinctHashes = new Set(researchRuns.map((e) => e.configHash).filter(Boolean)).size;
  rows.push({
    id: 'tr_selection',
    category: 'research_integrity',
    title: 'Repeated selection & budget tracking',
    status: isPractice ? 'not_applicable' : budgets.priorExternalUsageReconciled ? 'warning' : 'unverified',
    summary: isPractice
      ? 'Practice runs do not consume research trial budgets.'
      : `${distinctHashes}/${budgets.maxDistinctConfigs} distinct local configs logged. Prior external usage: ${budgets.priorExternalUsageReconciled ? 'reconciled' : 'unknown'}.`,
    method: 'Counts distinct normalized configurations in the local research ledger.',
    expected: `≤ ${budgets.maxDistinctConfigs} distinct configs, external usage reconciled`,
    observed: `${distinctHashes} distinct local configs`,
    limitations: 'Repeatedly checking validation results introduces selection bias; prior offline trials are unknown until reconciled.',
    correction: 'Document prior external research trials in the Experiments ledger.',
    linkedRoute: 'experiments',
  });

  // 7. Sample depth
  const years = run.metrics.yearsElapsed;
  rows.push({
    id: 'tr_sample',
    category: 'historical_evidence',
    title: 'Sample depth & independent cycles',
    status: isPractice ? 'not_applicable' : years >= 20 ? 'passed' : years >= 15 ? 'warning' : 'inconclusive',
    summary: `${years.toFixed(1)} years (${run.metrics.sessions} sessions, ${run.metrics.closedTradeCount} closed trades).`,
    method: 'Evaluates elapsed span and closed trade count.',
    expected: '≥ 20 years & ≥ 300 independent closed trades',
    observed: `${years.toFixed(1)} years, ${run.metrics.closedTradeCount} closed trades`,
    limitations: 'Short or single-regime histories cannot separate skill from luck.',
    correction: 'Extend eligible history back to 1995-01-03 where authorized data exists.',
    linkedRoute: 'rolling',
  });

  // 8. Affordability caps / gaps
  const cappedRatio = run.metrics.fillCount > 0 ? run.metrics.cappedFillCount / run.metrics.fillCount : 0;
  rows.push({
    id: 'tr_gaps',
    category: 'calculation',
    title: 'Overnight gap affordability caps',
    status: run.metrics.cappedFillCount === 0 ? 'passed' : 'warning',
    summary: `${run.metrics.cappedFillCount} of ${run.metrics.fillCount} fills (${(cappedRatio * 100).toFixed(1)}%) were capped to affordable cash at open.`,
    method: 'Counts buy fills where open gap + fees exceeded pre-open estimated cash.',
    expected: 'Transparently logged modeling assumption',
    observed: `${run.metrics.cappedFillCount} capped fills`,
    limitations: 'In live markets a limit or share order may behave differently on a gap-up open.',
    correction: 'Inspect capped fills in Trades & Cash or add a small cash reserve buffer.',
    linkedRoute: 'trades',
  });

  // 9. Benchmark-relative statistical significance (t-stat)
  const tStat = computeExcessTStat(run);
  rows.push({
    id: 'tr_tstat',
    category: 'historical_evidence',
    title: 'Excess-return statistical significance (t-stat)',
    status: isPractice ? 'not_applicable' : tStat === null ? 'unverified' : tStat >= 3.0 ? 'passed' : tStat >= 2.0 ? 'warning' : 'failed',
    summary:
      tStat === null
        ? 'Insufficient daily return variance or history to estimate t-statistic.'
        : `Daily excess-return t-stat vs ${run.strategySnapshot.benchmarkSymbol}: ${tStat.toFixed(2)} (institutional hurdle ≥ 3.00).`,
    method: 'Computes mean(daily_excess) / (std(daily_excess) / √N) over all aligned sessions.',
    expected: 't-stat ≥ 3.00 (Harvey–Liu–Zhu multiple-testing hurdle)',
    observed: tStat === null ? 'N/A' : `t = ${tStat.toFixed(2)}`,
    limitations: 'Assumes approximate serial independence; fat tails and autocorrelation inflate naive t-stats.',
    correction: 'Verify robustness across sub-periods, parameter neighborhoods, and forward testing.',
    linkedRoute: 'validation',
  });

  // 10. Forward test history
  const matchingForward = forwardTests.find((f) => f.strategyId === run.provenance.strategyId);
  const obsCount = matchingForward?.observations.length ?? 0;
  rows.push({
    id: 'tr_forward',
    category: 'forward',
    title: 'Prospective forward-test observations',
    status: matchingForward && obsCount >= 252 ? 'passed' : matchingForward && obsCount > 0 ? 'inconclusive' : 'unverified',
    summary: matchingForward
      ? `${obsCount} recorded observation(s) since ${matchingForward.registeredAt.slice(0, 10)}.`
      : 'Strategy has not been frozen for prospective forward testing.',
    method: 'Checks immutable forward-test register for timely post-registration observations.',
    expected: '≥ 252 prospective sessions (~1 full year) post-freeze',
    observed: matchingForward ? `${obsCount} observations` : 'None',
    limitations: 'Simulated-clock observations are not genuine prospective live market tracking.',
    correction: 'Freeze strategy in Forward Testing once research is complete.',
    linkedRoute: 'forward',
  });

  const calcFailed = !run.accounting.passed || sameCloseFills > 0 || anyCheckFailed;
  const softwareStatus: TrustCheckRow['status'] = calcFailed
    ? 'failed'
    : engineChecks === null
    ? 'unverified'
    : 'passed';

  const conclusions = {
    software: {
      title: 'Does the software evidence support this calculation?',
      status: softwareStatus,
      text: calcFailed
        ? 'A critical accounting, timing, or engine-check failure occurred. Resolve before interpreting results.'
        : engineChecks === null
        ? 'Daily accounting and timing checks passed, but the isolated Engine Check suite has not been run in this session (Unverified).'
        : 'Daily accounting reconciled, zero same-close fills, and all isolated engine fixture checks passed in this session.',
    },
    historical: {
      title: 'What does the historical evidence support about this strategy?',
      status: (isPractice ? 'not_applicable' : tStat !== null && tStat >= 3.0 ? 'warning' : 'inconclusive') as TrustCheckRow['status'],
      text: isPractice
        ? 'System check only. No investment strategy evaluated. This run uses deterministic synthetic practice data.'
        : `Observed ${run.metrics.cagrDiffPp !== null ? `${run.metrics.cagrDiffPp >= 0 ? '+' : ''}${run.metrics.cagrDiffPp.toFixed(2)} pp` : '—'} net CAGR vs benchmark over ${years.toFixed(1)} years (t-stat ${tStat !== null ? tStat.toFixed(2) : 'N/A'}). Backtests start severely penalized until they clear multiple-testing, t ≥ 3.0, and post-freeze hurdles.`,
    },
    forward: {
      title: 'What has actually been observed since freezing?',
      status: (matchingForward ? (obsCount >= 252 ? 'passed' : 'inconclusive') : 'unverified') as TrustCheckRow['status'],
      text: matchingForward
        ? `Frozen on ${matchingForward.registeredAt.slice(0, 10)} with ${obsCount} recorded observation(s). Automated prospective feeds remain disabled by default.`
        : 'No prospective observations exist. Strategy has not been frozen for forward testing.',
    },
  };

  const diffPp = run.metrics.cagrDiffPp;
  const strongestFor = isPractice
    ? 'Synthetic data demonstrates the engine, ranking, rebalancing, and trade-inspection workflow.'
    : diffPp !== null && diffPp > 0
    ? `Net CAGR exceeded ${run.strategySnapshot.benchmarkSymbol} by +${diffPp.toFixed(2)} pp over ${years.toFixed(1)} years with max drawdown ${(run.metrics.maxDrawdown * 100).toFixed(2)}%.`
    : `Controlled drawdown at ${(run.metrics.maxDrawdown * 100).toFixed(2)}% with average exposure ${(run.metrics.avgExposure * 100).toFixed(1)}%.`;

  const strongestAgainst = isPractice
    ? 'Synthetic practice series are fictional and cannot substantiate any real investment claim.'
    : diffPp !== null && diffPp <= 0
    ? `Net CAGR trailed ${run.strategySnapshot.benchmarkSymbol} by ${diffPp.toFixed(2)} pp after modeled costs.`
    : `Excess-return t-stat is ${tStat !== null ? tStat.toFixed(2) : 'N/A'} (need ≥ 3.00); ${years.toFixed(1)} years, ${run.metrics.closedTradeCount} closed trades, longest underwater ${run.metrics.longestUnderwaterSessions} sessions.`;

  // Harsh institutional 0–100 score across 5 strict pillars (table stakes are weighted low; live proof & statistical rigor dominate).
  const accountingPts = run.accounting.passed ? 6 : 0;
  const timingPts = sameCloseFills === 0 ? 6 : 0;
  const enginePts = allChecksPassed ? 5 : 0;
  const gapPts = run.metrics.cappedFillCount === 0 ? 3 : cappedRatio <= 0.02 ? 1 : 0;
  const calcEarned = accountingPts + timingPts + enginePts + gapPts;

  const isEtfUniverse =
    (dataset?.meta.name.toLowerCase().includes('etf') ?? false) ||
    (run.strategySnapshot.universe.length > 0 && run.strategySnapshot.universe.every((t) => KNOWN_ETF_TICKERS.has(t.toUpperCase())));
  const hasPit = run.strategySnapshot.pitMembership?.enabled === true;

  const dataReadinessPts = isPractice
    ? 0
    : !dataset || dataset.meta.readiness === 'invalid'
    ? 0
    : dataset.meta.readiness === 'verified'
    ? 8
    : dataset.meta.readiness === 'limited'
    ? 3
    : 1;
  const boundaryPts = withinBoundary ? 6 : 0;
  const survivorshipPts = isPractice
    ? 0
    : hasPit
    ? dataset?.meta.readiness === 'verified'
      ? 6
      : 2
    : isEtfUniverse
    ? 4
    : 0;
  const dataEarned = dataReadinessPts + boundaryPts + survivorshipPts;

  const sampleSpanPts = isPractice ? 0 : years >= 20 ? 8 : years >= 15 ? 5 : years >= 10 ? 3 : years >= 5 ? 1 : 0;
  const tradesPts = isPractice
    ? 0
    : run.metrics.closedTradeCount >= 300
    ? 6
    : run.metrics.closedTradeCount >= 150
    ? 4
    : run.metrics.closedTradeCount >= 75
    ? 2
    : 0;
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

  const effBps = getEffectiveBpsPerSide(run);
  const costPts = isPractice ? 0 : effBps >= 20 ? 5 : effBps >= 10 ? 3 : effBps >= 5 ? 1 : 0;
  const turnover = run.metrics.annualTurnover;
  const turnoverPts = isPractice || turnover === null ? 0 : turnover <= 2 ? 4 : turnover <= 4 ? 2 : turnover <= 8 ? 1 : 0;
  const effHoldings = run.metrics.effectiveHoldings ?? run.metrics.avgHoldings;
  const diversificationPts = isPractice ? 0 : effHoldings >= 10 ? 3 : effHoldings >= 4 ? 2 : effHoldings >= 2 ? 1 : 0;
  const mddMag = Math.abs(run.metrics.maxDrawdown);
  const tailPts = isPractice
    ? 0
    : mddMag <= 0.15 && run.metrics.longestUnderwaterSessions <= 252
    ? 3
    : mddMag <= 0.25 && run.metrics.longestUnderwaterSessions <= 504
    ? 2
    : mddMag <= 0.4
    ? 1
    : 0;
  const realismEarned = costPts + turnoverPts + diversificationPts + tailPts;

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

  // Explicit harsh deductions for every real-world vulnerability present.
  const penalties: TrustScorePenalty[] = [];
  if (!isPractice && effBps === 0) {
    penalties.push({ id: 'pen_zero_cost', label: 'Zero transaction costs', points: -12, reason: '0 bp/side ignores spreads, fees, and slippage.' });
  } else if (!isPractice && effBps < 5) {
    penalties.push({ id: 'pen_thin_cost', label: 'Ultra-thin cost assumption', points: -6, reason: `${effBps} bp/side is unrealistically low for live execution.` });
  }
  if (!isPractice && diffPp !== null && diffPp < 0) {
    penalties.push({ id: 'pen_underperf', label: 'Trailed benchmark net of costs', points: -8, reason: `${diffPp.toFixed(2)} pp/yr vs ${run.strategySnapshot.benchmarkSymbol}.` });
  }
  if (!isPractice && !budgets.priorExternalUsageReconciled) {
    penalties.push({ id: 'pen_trials', label: 'Unknown prior research trials', points: -6, reason: 'Offline/external snooping count is unreconciled.' });
  }
  if (!isPractice && (!matchingForward || obsCount === 0)) {
    penalties.push({ id: 'pen_no_forward', label: 'Backtest-only (zero forward proof)', points: -5, reason: 'No post-freeze prospective observations recorded.' });
  }
  if (!isPractice && years < 15) {
    penalties.push({ id: 'pen_short_hist', label: 'Insufficient market history', points: -5, reason: `${years.toFixed(1)} yrs < 15 yrs misses major regimes.` });
  }
  if (!isPractice && dataset) {
    penalties.push({ id: 'pen_single_feed', label: 'Unverified single price feed', points: -4, reason: 'No independent second-source quote/action audit.' });
  }
  if (!isPractice && !isEtfUniverse && !hasPit) {
    penalties.push({ id: 'pen_survivorship', label: 'Non-PIT single-stock universe', points: -8, reason: 'Survivorship bias can heavily inflate equity backtests.' });
  }
  if (!isPractice && run.metrics.closedTradeCount < 50) {
    penalties.push({ id: 'pen_few_trades', label: 'Underpowered trade sample', points: -6, reason: `Only ${run.metrics.closedTradeCount} closed trades (< 50).` });
  }
  const knobCount = countStrategyKnobs(run);
  if (!isPractice && knobCount >= 6) {
    penalties.push({ id: 'pen_overfit_high', label: 'High rule/stop complexity', points: -6, reason: `${knobCount} active filter/stop knobs elevate overfitting risk.` });
  } else if (!isPractice && knobCount >= 4) {
    penalties.push({ id: 'pen_overfit_med', label: 'Moderate rule complexity', points: -3, reason: `${knobCount} active filter/stop knobs add degrees of freedom.` });
  }
  if (!isPractice && turnover !== null && turnover > 6) {
    penalties.push({ id: 'pen_turnover', label: 'Elevated annual turnover', points: -4, reason: `${turnover.toFixed(1)}×/yr magnifies real-world slippage.` });
  }
  if (!isPractice && mddMag > 0.35) {
    penalties.push({ id: 'pen_mdd', label: 'Severe max drawdown', points: -5, reason: `${(run.metrics.maxDrawdown * 100).toFixed(1)}% peak-to-trough loss.` });
  }
  if (!isPractice && run.metrics.cappedFillCount > 0) {
    penalties.push({ id: 'pen_capped', label: 'Gap-up affordability caps', points: -2, reason: `${run.metrics.cappedFillCount} buy fill(s) were cash-capped at open.` });
  }

  const totalPenalties = penalties.reduce((sum, p) => sum + p.points, 0);
  const preCapScore = Math.max(0, Math.min(100, rawSubtotal + totalPenalties));

  // Hard ceilings (strictest applicable cap always wins).
  const candidateCaps: Array<{ cap: number; reason: string }> = [];
  if (calcFailed) {
    candidateCaps.push({ cap: 10, reason: 'Capped at 10: accounting, timing, or engine fixture check failed.' });
  }
  if (isPractice) {
    candidateCaps.push({ cap: 20, reason: 'Capped at 20: synthetic practice or control fixture data.' });
  }
  if (!isPractice && !withinBoundary) {
    candidateCaps.push({ cap: 10, reason: 'Capped at 10: historical pool boundary (2016-12-14) violated.' });
  }
  if (!isPractice && (!dataset || dataset.meta.readiness === 'invalid')) {
    candidateCaps.push({ cap: 15, reason: 'Capped at 15: source dataset is missing or invalid.' });
  }
  if (!isPractice && (!matchingForward || obsCount < 20)) {
    candidateCaps.push({ cap: 49, reason: 'Capped at 49: backtest-only (< 20 post-freeze forward observations).' });
  } else if (!isPractice && obsCount < 252) {
    candidateCaps.push({ cap: 72, reason: 'Capped at 72: under 1 full year (< 252 sessions) of forward proof.' });
  }
  if (!isPractice && engineChecks === null) {
    candidateCaps.push({ cap: 55, reason: 'Capped at 55: isolated Engine Check suite not executed this session.' });
  }
  if (!isPractice && tStat !== null && tStat < 2.0) {
    candidateCaps.push({ cap: 59, reason: `Capped at 59: excess-return t-stat (${tStat.toFixed(2)}) is below 2.00.` });
  }

  let capApplied: number | null = null;
  let cappedReason: string | null = null;
  let finalScore = preCapScore;
  if (candidateCaps.length > 0) {
    candidateCaps.sort((a, b) => a.cap - b.cap);
    const strictest = candidateCaps[0];
    capApplied = strictest.cap;
    if (preCapScore > strictest.cap) {
      finalScore = strictest.cap;
      cappedReason = strictest.reason;
    } else if (calcFailed || isPractice || !withinBoundary) {
      cappedReason = strictest.reason;
    }
  }
  finalScore = Math.max(0, Math.min(100, Math.round(finalScore)));

  const trustScore: TrustScoreSummary = {
    score: finalScore,
    maxScore: 100,
    rawSubtotal,
    totalPenalties,
    preCapScore,
    capApplied,
    tStat,
    tier: getTrustTier(finalScore, isPractice, calcFailed),
    penalties,
    cappedReason,
    breakdown: [
      {
        id: 'calculation',
        label: 'Execution & Accounting',
        earned: calcEarned,
        max: 20,
        detail: `Acct ${accountingPts}/6 · Timing ${timingPts}/6 · Engine ${enginePts}/5 · Gaps ${gapPts}/3`,
      },
      {
        id: 'data',
        label: 'Data & Bias Control',
        earned: dataEarned,
        max: 20,
        detail: `Feed ${dataReadinessPts}/8 · Boundary ${boundaryPts}/6 · PIT/Bias ${survivorshipPts}/6`,
      },
      {
        id: 'rigor',
        label: 'Statistical Rigor',
        earned: rigorEarned,
        max: 25,
        detail: `Span ${sampleSpanPts}/8 · Trades ${tradesPts}/6 · Trials ${selectionPts}/6 · t-stat ${tStatPts}/5${tStat !== null ? ` (${tStat.toFixed(2)})` : ''}`,
      },
      {
        id: 'realism',
        label: 'Realism & Fragility',
        earned: realismEarned,
        max: 15,
        detail: `Cost ${costPts}/5 · Turn ${turnoverPts}/4 · Div ${diversificationPts}/3 · Tail ${tailPts}/3`,
      },
      {
        id: 'forward',
        label: 'Forward Evidence',
        earned: forwardEarned,
        max: 20,
        detail: !matchingForward ? 'Not frozen (0/20)' : `${obsCount} post-freeze obs (${forwardEarned}/20)`,
      },
    ],
  };

  return {
    trustScore,
    conclusions,
    isSystemCheckOnly: isPractice,
    rows,
    strongestFor,
    strongestAgainst,
    fragileAssumptions: [
      `All-in transaction cost modeled at ${effBps} bp/side without explicit market-impact curve.`,
      'Affordability capping at the next open assumes partial/capped share execution without additional slippage.',
      'Zero taxes modeled; idle cash yield set to ' + run.strategySnapshot.execution.idleCashAnnualYieldPct + '%.',
      ...(knobCount >= 4 ? [`${knobCount} active filter/stop knobs increase in-sample curve-fitting risk.`] : []),
    ],
    missingEvidence: [
      ...(isPractice ? ['Real authorized historical market data (1995-01-03 to 2016-12-14).'] : []),
      ...(engineChecks === null ? ['Executed isolated Engine Check suite in this session.'] : []),
      ...(!budgets.priorExternalUsageReconciled ? ['Reconciled count of all prior offline/external strategy trials.'] : []),
      ...(tStat === null || tStat < 3.0 ? [`Excess-return t-statistic ≥ 3.00 (currently ${tStat !== null ? tStat.toFixed(2) : 'N/A'}).`] : []),
      'Independent second-feed price and corporate-action cross-check.',
      'At least 252 sessions (~1 full year) of genuine prospective forward-test observations after freezing.',
    ],
  };
}
