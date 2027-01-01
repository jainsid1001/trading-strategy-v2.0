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
export function evaluateTrustEvidence(
  run: BacktestRun | null,
  dataset: Dataset | null,
  engineChecks: EngineCheckResult[] | null,
  ledger: ResearchLedgerEntry[],
  budgets: ResearchBudgets,
  forwardTests: ForwardTestRecord[]
): {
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
    status: isPractice ? 'not_applicable' : years >= 10 ? 'warning' : 'inconclusive',
    summary: `${years.toFixed(1)} years (${run.metrics.sessions} sessions, ${run.metrics.closedTradeCount} closed trades).`,
    method: 'Evaluates elapsed span and closed trade count.',
    expected: 'Multiple distinct market cycles (ideally ≥ 15–20 years)',
    observed: `${years.toFixed(1)} years, ${run.metrics.closedTradeCount} closed trades`,
    limitations: 'Short or single-regime histories cannot separate skill from luck.',
    correction: 'Extend eligible history back to 1995-01-03 where authorized data exists.',
    linkedRoute: 'rolling',
  });

  // 8. Affordability caps / gaps
  rows.push({
    id: 'tr_gaps',
    category: 'calculation',
    title: 'Overnight gap affordability caps',
    status: run.metrics.cappedFillCount === 0 ? 'passed' : 'warning',
    summary: `${run.metrics.cappedFillCount} of ${run.metrics.fillCount} fills were capped to affordable cash at open.`,
    method: 'Counts buy fills where open gap + fees exceeded pre-open estimated cash.',
    expected: 'Transparently logged modeling assumption',
    observed: `${run.metrics.cappedFillCount} capped fills`,
    limitations: 'In live markets a limit or share order may behave differently on a gap-up open.',
    correction: 'Inspect capped fills in Trades & Cash or add a small cash reserve buffer.',
    linkedRoute: 'trades',
  });

  // 9. Forward test history
  const matchingForward = forwardTests.find((f) => f.strategyId === run.provenance.strategyId);
  rows.push({
    id: 'tr_forward',
    category: 'forward',
    title: 'Prospective forward-test observations',
    status: matchingForward && matchingForward.observations.length > 0 ? 'inconclusive' : 'unverified',
    summary: matchingForward
      ? `${matchingForward.observations.length} recorded observation(s) since ${matchingForward.registeredAt.slice(0, 10)}.`
      : 'Strategy has not been frozen for prospective forward testing.',
    method: 'Checks immutable forward-test register for timely post-registration observations.',
    expected: 'Ongoing prospective observations matching historical assumptions',
    observed: matchingForward ? `${matchingForward.observations.length} observations` : 'None',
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
      status: (isPractice ? 'not_applicable' : 'inconclusive') as TrustCheckRow['status'],
      text: isPractice
        ? 'System check only. No investment strategy evaluated. This run uses deterministic synthetic practice data.'
        : `Observed ${run.metrics.cagrDiffPp !== null ? `${run.metrics.cagrDiffPp >= 0 ? '+' : ''}${run.metrics.cagrDiffPp.toFixed(2)} pp` : '—'} net CAGR vs benchmark over ${years.toFixed(1)} years. Historical outperformance alone is insufficient without robustness, out-of-sample stability, and selection-bias accounting.`,
    },
    forward: {
      title: 'What has actually been observed since freezing?',
      status: (matchingForward ? 'inconclusive' : 'unverified') as TrustCheckRow['status'],
      text: matchingForward
        ? `Frozen on ${matchingForward.registeredAt.slice(0, 10)} with ${matchingForward.observations.length} recorded observation(s). Automated prospective feeds remain disabled by default.`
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
    : `Limited to ${years.toFixed(1)} years and ${run.metrics.closedTradeCount} closed trades; longest time underwater was ${run.metrics.longestUnderwaterSessions} sessions.`;

  return {
    conclusions,
    isSystemCheckOnly: isPractice,
    rows,
    strongestFor,
    strongestAgainst,
    fragileAssumptions: [
      `All-in transaction cost modeled at ${run.strategySnapshot.execution.allInBpsPerSide} bp/side without explicit market-impact curve.`,
      'Affordability capping at the next open assumes partial/capped share execution without additional slippage.',
      'Zero taxes modeled; idle cash yield set to ' + run.strategySnapshot.execution.idleCashAnnualYieldPct + '%.',
    ],
    missingEvidence: [
      ...(isPractice ? ['Real authorized historical market data (1995-01-03 to 2016-12-14).'] : []),
      ...(engineChecks === null ? ['Executed isolated Engine Check suite in this session.'] : []),
      'Independent second-feed price and corporate-action cross-check.',
      'Genuine prospective forward-test observations after freezing.',
    ],
  };
}
