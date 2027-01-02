import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { computeRollingFromMonthlyReturns } from './analytics';
import { runAllEngineChecks, runFourSessionGapFixture, evaluateTrustEvidence } from './checks';
import { buildComparisonMatrix, buildRunProfile, escapeTooltipHtml, getRunQuickTag } from './compare';
import {
  DEFAULT_RESEARCH_BUDGETS,
  HISTORICAL_POOL_END,
  HISTORICAL_POOL_START,
  PRACTICE_ENGLISH_TEXT,
  PRACTICE_SEED,
  PROTECTED_POOL_START,
} from './constants';
import { escapeCsvCell, parseCsvToRows, validateAndBuildDatasetFromRows } from './data';
import {
  ALL_DISCOVERY_ARCHETYPES,
  debugRunFastKernel,
  generateDiscoveryCandidates,
  runDiscoverySimulation,
  sortDiscoveryCandidates,
} from './discovery';
import { computeStrategyCacheKey, runBacktest } from './engine';
import { describeStrategyInPlainEnglish, formatLookbackHuman } from './explain';
import { evaluateIndicatorAt, INDICATOR_LIST } from './indicators';
import { buildParsedResultFromGemini, diffStrategies, parseEnglishStrategy } from './parser';
import { buildOfflineHtmlReport } from './export';
import {
  buildDjiaStockDataset,
  getPitCoverageReport,
  getPitMembersOnDate,
  type CompactDjiaDatasetFile,
  type PitMembershipFile,
} from './membership';
import { buildRealMarketDataset, type CompactMarketDatasetFile } from './realMarketData';
import {
  buildUsStocksDataset,
  resolveStockBasketSymbols,
  STOCK_BASKETS,
  type CompactUsStocksFile,
} from './stockUniverses';
import { runMonteCarlo, runPairedBlockBootstrap } from './research';
import { canonicalJson, syncHash } from './rng';
import { generatePracticeDataset, generateScalableSyntheticUniverse } from './synthetic';
import {
  createPracticeExampleStrategy,
  createRealMarketMomentumStrategy,
  STRATEGY_TEMPLATES,
} from './templates';

test('Section 22 A–F and Section 23 all automated engine checks pass', () => {
  const results = runAllEngineChecks();
  assert.ok(results.length >= 10, `Expected at least 10 checks, got ${results.length}`);
  for (const r of results) {
    assert.equal(r.passed, true, `Check failed: ${r.name} — expected ${r.expected}, observed ${r.observed}`);
  }
});

test('Section 22A interactive four-session gap test exact numbers (SMA-2 and SMA-3)', () => {
  const r2 = runFourSessionGapFixture(2);
  assert.deepEqual(
    r2.daily.map((d) => d.equity),
    [1200, 1200, 800, 880]
  );
  assert.ok(Math.abs(Math.abs(r2.metrics.maxDrawdown) - 1 / 3) < 1e-10);
  assert.equal(r2.orders[0].requestedShares, 100);
  assert.equal(r2.fills[0].shares, 80);
  assert.equal(r2.fills[0].price, 15);
  assert.equal(r2.fills[1].shares, 80);
  assert.equal(r2.fills[1].price, 11);

  const r3 = runFourSessionGapFixture(3);
  assert.equal(r3.fills.length, 0);
  assert.equal(r3.metrics.endingWealth, 1200);
});

test('Section 23 deliberately leaky negative control is detected by mutation test', () => {
  const closes = [10, 12, 14, 13, 15, 16];
  const mutated = [10, 12, 14, 13, 100, 200];
  // A deliberately leaky function peeks at future index i+2
  const leakySignal = (arr: number[], i: number) => (arr[i + 2] ?? arr[i]) > arr[i];
  assert.notEqual(leakySignal(closes, 2), leakySignal(mutated, 2) === false && true);
  // Specifically on index 2: closes[4]=15 > 14 (true); mutate closes[4]=5 -> false
  const mutatedDown = [10, 12, 14, 13, 5, 2];
  assert.notEqual(leakySignal(closes, 2), leakySignal(mutatedDown, 2));
});

test('Section 02 synthetic practice dataset is deterministic and coherent', () => {
  const ds1 = generatePracticeDataset(PRACTICE_SEED);
  const ds2 = generatePracticeDataset(PRACTICE_SEED);
  assert.equal(ds1.meta.fingerprint, ds2.meta.fingerprint);
  assert.equal(ds1.meta.synthetic, true);
  for (const sym of ['SIM_A', 'SIM_B', 'SIM_C', 'SIM_D', 'SIM_BENCH']) {
    const inst = ds1.instruments[sym];
    assert.ok(inst, `Missing ${sym}`);
    assert.ok(inst.bars.length > 3800, `Expected 15Y + warmup bars for ${sym}, got ${inst.bars.length}`);
    for (const b of inst.bars) {
      assert.ok(b.high >= b.low && b.high >= b.open && b.high >= b.close && b.low <= b.open && b.low <= b.close);
      assert.ok(b.open > 0 && b.close > 0);
    }
  }
});

test('Section 02 practice example runs deterministically and changing holdings 2 -> 3 changes output', () => {
  const ds = generatePracticeDataset(PRACTICE_SEED);
  const s2 = createPracticeExampleStrategy();
  const r2a = runBacktest(s2, ds);
  const r2b = runBacktest(s2, ds);
  assert.equal(r2a.provenance.resultFingerprint, r2b.provenance.resultFingerprint);
  assert.equal(r2a.accounting.passed, true);
  assert.ok(r2a.fills.length > 20, 'Expected active monthly rebalancing fills');

  const s3 = { ...s2, portfolio: { ...s2.portfolio, maxHoldings: 3 } };
  const diffs = diffStrategies(s2, s3);
  assert.ok(diffs.some((d) => d.field === 'Max Holdings' && d.before === '2' && d.after === '3'));
  const r3 = runBacktest(s3, ds);
  assert.notEqual(r2a.provenance.resultFingerprint, r3.provenance.resultFingerprint);
  assert.equal(r3.accounting.passed, true);
});

test('Section 07 local English parser parses the exact Practice prompt', () => {
  const base = createPracticeExampleStrategy();
  base.portfolio.maxHoldings = 1;
  const parsed = parseEnglishStrategy(PRACTICE_ENGLISH_TEXT, base);
  assert.equal(parsed.success, true);
  assert.equal(parsed.strategyPatch.portfolio?.maxHoldings, 2);
  assert.equal(parsed.strategyPatch.ranking?.indicator.lookback, 126);
  assert.equal(parsed.strategyPatch.schedule?.frequency, 'monthly');
  assert.equal(parsed.strategyPatch.schedule?.anchor, 'last_trading_day');
  assert.equal(parsed.strategyPatch.execution?.timing, 'next_open');
  assert.deepEqual(parsed.strategyPatch.universe, ['SIM_A', 'SIM_B', 'SIM_C', 'SIM_D']);
});

test('Section 07 English parser rejects short selling and same-close execution', () => {
  const base = createPracticeExampleStrategy();
  const parsed = parseEnglishStrategy('Short SPY and fill at the same close with 2x leverage.', base);
  assert.equal(parsed.success, false);
  assert.ok(parsed.conflicts.length >= 2);
});

test('Enhanced local English parser handles skip momentum, regime gate, RSI, stops, defensive asset, and capital', () => {
  const base = createPracticeExampleStrategy();
  const text =
    'Every month-end, only invest when the benchmark is above its 200-day SMA. Rank SIM_A, SIM_B, and SIM_C by 12-1 momentum. Keep assets with 14-day RSI below 45, hold top 2 with inverse volatility, otherwise move to SIM_D. Add a 12% trailing stop, 10% stop loss, $50,000 capital, 4% cash yield, and 2-session delay at next open.';
  const parsed = parseEnglishStrategy(text, base);
  assert.equal(parsed.success, true);
  assert.equal(parsed.strategyPatch.ranking?.indicator.id, 'skip_return');
  assert.equal(parsed.strategyPatch.ranking?.indicator.lookback, 252);
  assert.equal(parsed.strategyPatch.ranking?.indicator.skip, 21);
  assert.equal(parsed.strategyPatch.regimeFilter?.conditions.length, 1);
  assert.equal(parsed.strategyPatch.entryFilter?.conditions[0]?.left.id, 'rsi');
  assert.equal(parsed.strategyPatch.portfolio?.weighting, 'inverse_vol');
  assert.equal(parsed.strategyPatch.portfolio?.otherwiseAction, 'defensive');
  assert.equal(parsed.strategyPatch.defensiveSymbol, 'SIM_D');
  assert.equal(parsed.strategyPatch.risk?.trailingStopPct, 12);
  assert.equal(parsed.strategyPatch.risk?.stopLossPct, 10);
  assert.equal(parsed.strategyPatch.execution?.initialCapital, 50000);
  assert.equal(parsed.strategyPatch.execution?.idleCashAnnualYieldPct, 4);
  assert.equal(parsed.strategyPatch.execution?.delaySessions, 2);
});

test('buildParsedResultFromGemini maps structured rules and enforces conflict guard', () => {
  const base = createPracticeExampleStrategy();
  const ok = buildParsedResultFromGemini(
    {
      strategyName: 'Gemini Dual Mom',
      summary: 'Monthly dual momentum with benchmark trend filter.',
      universe: ['sim_a', 'sim_b', 'sim_c'],
      frequency: 'monthly',
      anchor: 'last_trading_day',
      rankingIndicator: 'skip_return',
      lookback: 252,
      skip: 21,
      direction: 'desc',
      entryCombinator: 'AND',
      entryConditions: [{ leftId: 'price_return', leftLookback: 126, op: '>', rightType: 'constant', rightValue: 0 }],
      regimeConditions: [
        { leftId: 'close', leftLookback: 1, op: '>', rightType: 'indicator', rightId: 'sma', rightLookback: 200 },
      ],
      maxHoldings: 1,
      weighting: 'equal',
      stopLossPct: 10,
      recognizedClauses: [{ clause: '12-1 momentum', mappedTo: 'Skip return (252, skip 21)' }],
      ambiguities: ['Assumed equal weights.'],
      conflicts: [],
      unsupported: [],
    },
    'gemini-helium',
    base,
    'test prompt'
  );
  assert.equal(ok.success, true);
  assert.equal(ok.source, 'gemini');
  assert.deepEqual(ok.strategyPatch.universe, ['SIM_A', 'SIM_B', 'SIM_C']);
  assert.equal(ok.strategyPatch.ranking?.indicator.id, 'skip_return');
  assert.equal(ok.strategyPatch.entryFilter?.conditions.length, 1);
  assert.equal(ok.strategyPatch.regimeFilter?.conditions.length, 1);
  assert.equal(ok.strategyPatch.risk?.stopLossPct, 10);

  const blocked = buildParsedResultFromGemini(
    {
      summary: 'Requests shorting.',
      recognizedClauses: [],
      ambiguities: [],
      conflicts: ['Short selling is not supported.'],
      unsupported: [],
    },
    'gemini-helium',
    base,
    'short everything'
  );
  assert.equal(blocked.success, false);
  assert.equal(blocked.conflicts.length, 1);
});

test('replaceUnspecified clears stale filters/stops and casual phrasing parses accurately', () => {
  const base = createPracticeExampleStrategy();
  base.risk = { ...base.risk, stopLossPct: 15, trailingStopPct: 12, takeProfitPct: 30 };
  base.regimeFilter = {
    id: 'grp_regime',
    combinator: 'AND',
    conditions: [
      {
        id: 'old_regime',
        left: { id: 'close', lookback: 1 },
        op: '>',
        rightType: 'indicator',
        rightIndicator: { id: 'sma', lookback: 200 },
        enabled: true,
      },
    ],
  };

  // Casual momentum + drop stop with replaceUnspecified: true
  const casual = parseEnglishStrategy(
    'buy the stock that went up the most in the last 3 months and sell it if it drops 5%',
    base,
    { replaceUnspecified: true }
  );
  assert.equal(casual.strategyPatch.ranking?.indicator.id, 'price_return');
  assert.equal(casual.strategyPatch.ranking?.indicator.lookback, 63);
  assert.equal(casual.strategyPatch.ranking?.direction, 'desc');
  assert.equal(casual.strategyPatch.portfolio?.maxHoldings, 1);
  assert.equal(casual.strategyPatch.risk?.stopLossPct, 5);
  assert.equal(casual.strategyPatch.risk?.trailingStopPct, null);
  assert.equal(casual.strategyPatch.risk?.takeProfitPct, null);
  assert.equal(casual.strategyPatch.entryFilter?.conditions.length, 0);
  assert.equal(casual.strategyPatch.regimeFilter?.conditions.length, 0);

  // Casual low-volatility phrasing
  const lowVol = parseEnglishStrategy(
    'Every month-end, select the 2 least volatile assets over 63 sessions and add a 12% trailing stop.',
    base,
    { replaceUnspecified: true }
  );
  assert.equal(lowVol.strategyPatch.ranking?.indicator.id, 'volatility');
  assert.equal(lowVol.strategyPatch.ranking?.indicator.lookback, 63);
  assert.equal(lowVol.strategyPatch.ranking?.direction, 'asc');
  assert.equal(lowVol.strategyPatch.portfolio?.maxHoldings, 2);
  assert.equal(lowVol.strategyPatch.risk?.trailingStopPct, 12);
  assert.equal(lowVol.strategyPatch.risk?.stopLossPct, null);
  assert.equal(lowVol.strategyPatch.entryFilter?.conditions.length, 0);

  // Gemini mapper with replaceUnspecified: true clears omitted filters & stops
  const gem = buildParsedResultFromGemini(
    {
      summary: 'Simple monthly top-1 momentum.',
      frequency: 'monthly',
      rankingIndicator: 'price_return',
      lookback: 63,
      direction: 'desc',
      maxHoldings: 1,
      recognizedClauses: [],
      ambiguities: [],
      conflicts: [],
      unsupported: [],
    },
    'gemini-helium',
    base,
    'simple momentum',
    { replaceUnspecified: true }
  );
  assert.equal(gem.strategyPatch.entryFilter?.conditions.length, 0);
  assert.equal(gem.strategyPatch.regimeFilter?.conditions.length, 0);
  assert.equal(gem.strategyPatch.risk?.stopLossPct, null);
  assert.equal(gem.strategyPatch.risk?.trailingStopPct, null);
  assert.equal(gem.strategyPatch.risk?.takeProfitPct, null);
});

test('Section 08 indicator registry has >= 22 indicators and computes SMA/RSI/Return accurately', () => {
  assert.ok(INDICATOR_LIST.length >= 22);
  const bars = [10, 12, 14, 16, 18].map((c, i) => ({
    date: `2020-01-0${i + 1}`,
    open: c,
    high: c + 1,
    low: c - 1,
    close: c,
    volume: 1000,
  }));
  assert.equal(evaluateIndicatorAt(bars, 2, { id: 'sma', lookback: 3 }), 12);
  assert.equal(evaluateIndicatorAt(bars, 1, { id: 'sma', lookback: 3 }), null);
  const pr = evaluateIndicatorAt(bars, 2, { id: 'price_return', lookback: 2 });
  assert.ok(pr !== null && Math.abs(pr - 0.4) < 1e-12);
  assert.equal(evaluateIndicatorAt(bars, 4, { id: 'rsi', lookback: 3 }), 100);
});

test('Section 08 template library contains 20+ educational templates including Blank', () => {
  assert.ok(STRATEGY_TEMPLATES.length >= 20);
  assert.ok(STRATEGY_TEMPLATES.some((t) => t.id === 'tpl_blank'));
});

test('Section 09 CSV import boundary gate rejects protected dates in research workspace', () => {
  const csv = [
    'date,symbol,open,high,low,close,volume',
    `${HISTORICAL_POOL_END},SPY,225,226,224,225.5,100000`,
    `${PROTECTED_POOL_START},SPY,226,227,225,226.5,100000`,
  ].join('\n');
  const rows = parseCsvToRows(csv);
  const res = validateAndBuildDatasetFromRows(rows, { name: 'Test', workspace: 'research' });
  assert.equal(res.valid, false);
  assert.equal(res.rejectedBoundaryRows, 1);
  assert.equal(res.dataset, null);
});

test('Section 10 scalability fixture generates >500 fictional instruments', () => {
  const ds = generateScalableSyntheticUniverse(510, 60);
  assert.equal(ds.meta.symbolCount, 510);
  assert.equal(ds.meta.barCount, 510 * 60);
});

test('Section 20 missing engine checks never yield false Passed in Can I Trust This', () => {
  const ds = generatePracticeDataset(PRACTICE_SEED);
  const run = runBacktest(createPracticeExampleStrategy(), ds);
  const trust = evaluateTrustEvidence(run, ds, null, [], DEFAULT_RESEARCH_BUDGETS, []);
  assert.equal(trust.isSystemCheckOnly, true);
  assert.equal(trust.conclusions.software.status, 'unverified');
  assert.ok(trust.conclusions.historical.text.includes('System check only'));
});

test('Section 21 CSV formula-injection escaping and offline HTML report', () => {
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('+1+1'), "'+1+1");
  assert.equal(escapeCsvCell('-10'), "'-10");
  assert.equal(escapeCsvCell('@SUM'), "'@SUM");
  assert.equal(escapeCsvCell('normal'), 'normal');

  const run = runFourSessionGapFixture(2);
  const html = buildOfflineHtmlReport(run);
  assert.ok(html.includes('Synthetic practice data'));
  assert.ok(html.includes(run.id));
  assert.ok(html.includes('Offline Snapshot'));
  assert.ok(!html.includes('https://fonts.googleapis.com'));
});

test('Section 17 & 18 bootstrap and Monte Carlo deterministic seeded replay', () => {
  const ds = generatePracticeDataset(PRACTICE_SEED);
  const run = runBacktest(createPracticeExampleStrategy(), ds);
  const bs = runPairedBlockBootstrap(run, { iterations: 200, seed: 77 });
  assert.ok(bs !== null);
  assert.ok(bs.ciLowPp <= bs.ciHighPp);

  const mc1 = runMonteCarlo(run, {
    method: 'moving_block',
    blockLength: 63,
    paths: 200,
    horizonYears: 10,
    initialCapital: 100000,
    annualContribution: 0,
    annualWithdrawal: 0,
    inflationPct: 0,
    targetWealth: 150000,
    excessRetentionPct: 100,
    seed: 1234,
  });
  const mc2 = runMonteCarlo(run, {
    method: 'moving_block',
    blockLength: 63,
    paths: 200,
    horizonYears: 10,
    initialCapital: 100000,
    annualContribution: 0,
    annualWithdrawal: 0,
    inflationPct: 0,
    targetWealth: 150000,
    excessRetentionPct: 100,
    seed: 1234,
  });
  assert.equal(mc1.ending.median, mc2.ending.median);
});

test('Section 23 cache key and rolling window counts', () => {
  const s = createPracticeExampleStrategy();
  assert.equal(computeStrategyCacheKey(s, 'a'), computeStrategyCacheKey({ ...s, name: 'Other' }, 'a'));
  assert.notEqual(
    computeStrategyCacheKey(s, 'a'),
    computeStrategyCacheKey({ ...s, execution: { ...s.execution, allInBpsPerSide: 25 } }, 'a')
  );
  const mk = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      period: `${1995 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`,
      strategyReturn: 0.01,
      benchmarkReturn: 0.005,
    }));
  assert.equal(computeRollingFromMonthlyReturns(mk(264), 60).totalWindows, 205);
  assert.equal(computeRollingFromMonthlyReturns(mk(263), 60).totalWindows, 204);
  assert.equal(syncHash(canonicalJson({ b: 1, a: 2 })), syncHash(canonicalJson({ a: 2, b: 1 })));
});

test('Bundled real ETF dataset respects holdout boundary, OHLC invariants, and split-adjusted accounting', () => {
  const filePath = path.resolve(process.cwd(), 'public', 'data', 'market_data_1995_2016.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CompactMarketDatasetFile;
  const ds = buildRealMarketDataset(raw);

  assert.equal(ds.meta.synthetic, false);
  assert.equal(ds.meta.adjustmentConvention, 'split_adjusted');
  assert.equal(ds.meta.workspace, 'research');
  assert.equal(ds.meta.provider, 'Yahoo Finance');

  const expectedSymbols = ['SPY', 'QQQ', 'IWM', 'EFA', 'EEM', 'TLT', 'IEF', 'SHY', 'GLD'];
  for (const sym of expectedSymbols) {
    const inst = ds.instruments[sym];
    assert.ok(inst, `Missing ETF symbol ${sym}`);
    assert.ok(inst.bars.length > 2500, `Expected substantial history for ${sym}, got ${inst.bars.length}`);
    for (const bar of inst.bars) {
      assert.ok(bar.date >= HISTORICAL_POOL_START && bar.date <= HISTORICAL_POOL_END, `Out-of-bounds bar ${sym} ${bar.date}`);
      assert.ok(bar.open > 0 && bar.high > 0 && bar.low > 0 && bar.close > 0, `Non-positive OHLC ${sym} ${bar.date}`);
      assert.ok(bar.high >= Math.max(bar.open, bar.close, bar.low), `OHLC high invariant failed for ${sym} ${bar.date}`);
      assert.ok(bar.low <= Math.min(bar.open, bar.close, bar.high), `OHLC low invariant failed for ${sym} ${bar.date}`);
    }
  }

  const strat = createRealMarketMomentumStrategy();
  const run = runBacktest(strat, ds, { runType: 'variant', runName: 'Real ETF Momentum Test' });
  assert.equal(run.accounting.passed, true, `Accounting failed: ${run.accounting.notes.join('; ')}`);
  assert.equal(run.provenance.synthetic, false);
  assert.ok(run.trades.length > 10, `Expected real closed trades, got ${run.trades.length}`);
  assert.ok(run.metrics.totalDividends > 0, 'Expected real ETF dividends credited');
  assert.ok(run.metrics.endingWealth > 0 && run.metrics.cagr !== null && Number.isFinite(run.metrics.cagr));

  // Verify split-adjusted series does NOT double-apply EEM's 3-for-1 split on 2008-07-24
  const eemHold = {
    ...strat,
    universe: ['EEM'],
    entryFilter: { id: 'e', combinator: 'AND' as const, conditions: [] },
    ranking: { enabled: false, indicator: { id: 'price_return' as const, lookback: 126 }, direction: 'desc' as const, tieBreaker: 'alphabetical' as const },
    portfolio: { ...strat.portfolio, maxHoldings: 1 },
    dateRange: { start: '2008-07-01', end: '2008-08-01' },
  };
  const eemRun = runBacktest(eemHold, ds, { runType: 'diagnostic' });
  assert.equal(eemRun.accounting.passed, true);
  assert.equal(
    eemRun.ledger.some((l) => l.type === 'split_memo'),
    false,
    'Split event must not be re-applied to split-adjusted Yahoo Finance bars'
  );
  assert.ok(
    eemRun.metrics.endingWealth < 150000,
    `Unexpected equity spike across EEM split: ${eemRun.metrics.endingWealth}`
  );
});

test('Point-in-time membership (DJIA, S&P 500, Nasdaq-100) prevents look-ahead leakage and passes DJIA backtest accounting', () => {
  const pitPath = path.resolve(process.cwd(), 'public', 'data', 'pit_membership.json');
  const pit = JSON.parse(fs.readFileSync(pitPath, 'utf8')) as PitMembershipFile;

  // Exact DJIA 30 counts across the entire 1995-2016 pool
  for (const dt of ['1995-01-03', '1998-01-02', '2008-10-01', '2016-12-14']) {
    assert.equal(getPitMembersOnDate(pit, 'DJIA', dt).length, 30, `Expected 30 DJIA members on ${dt}`);
  }
  const djia1995 = new Set(getPitMembersOnDate(pit, 'DJIA', '1995-01-03').map((m) => m.ticker));
  const djia2014 = new Set(getPitMembersOnDate(pit, 'DJIA', '2014-12-31').map((m) => m.ticker));
  const djia2015 = new Set(getPitMembersOnDate(pit, 'DJIA', '2015-03-20').map((m) => m.ticker));
  assert.ok(djia1995.has('BS') && djia1995.has('EK') && !djia1995.has('AAPL'));
  assert.ok(!djia2014.has('AAPL') && djia2015.has('AAPL'));

  // S&P 500 starts 1996-01-02 and includes delisted historical names (e.g. LEH on 2008-09-12)
  assert.equal(getPitMembersOnDate(pit, 'SP500', '1996-01-02').length, 500);
  const spLeh = new Set(getPitMembersOnDate(pit, 'SP500', '2008-09-12').map((m) => m.ticker));
  const spPostLeh = new Set(getPitMembersOnDate(pit, 'SP500', '2008-12-01').map((m) => m.ticker));
  assert.ok(spLeh.has('LEH') && !spPostLeh.has('LEH'));

  // Nasdaq-100 starts 2007-02-01
  assert.ok(getPitMembersOnDate(pit, 'NASDAQ100', '2007-02-01').length >= 100);
  assert.equal(getPitCoverageReport(pit, 'NASDAQ100', '2000-01-03', []).beforeCoverageStart, true);

  // Decode DJIA price panel and verify impostors excluded & aliases attached
  const djiaPath = path.resolve(process.cwd(), 'public', 'data', 'djia_stocks_1995_2016.json');
  const rawDjia = JSON.parse(fs.readFileSync(djiaPath, 'utf8')) as CompactDjiaDatasetFile;
  const ds = buildDjiaStockDataset(rawDjia);
  assert.equal(ds.meta.readiness, 'limited');
  assert.equal(ds.meta.adjustmentConvention, 'split_adjusted');
  assert.equal(ds.instruments.TX, undefined, 'Impostor TX (Ternium) must be excluded');
  assert.equal(ds.instruments.Z, undefined, 'Impostor Z (Zillow) must be excluded');
  assert.equal(ds.instruments.GM, undefined, 'Re-IPO GM (2010+) must be excluded');
  assert.ok(ds.instruments.XON && ds.instruments.ALD && ds.instruments.CHV, 'Continuing aliases should resolve');

  // Verify PIT gating inside runBacktest: AAPL must NEVER be bought before 2015-03-19
  const base = createRealMarketMomentumStrategy();
  const pitStrat = {
    ...base,
    universe: ['AAPL', 'MSFT', 'IBM', 'JNJ', 'KO', 'PG', 'WMT', 'DIS'],
    defensiveSymbol: 'CASH',
    pitMembership: { enabled: true, index: 'DJIA' as const },
    portfolio: { ...base.portfolio, maxHoldings: 2, otherwiseAction: 'cash' as const },
    dateRange: { start: '2000-01-03', end: '2016-12-14' },
  };
  const run = runBacktest(pitStrat, ds, { runType: 'variant', pitMembership: pit });
  assert.equal(run.accounting.passed, true, `PIT backtest accounting failed: ${run.accounting.notes.join('; ')}`);
  const earlyAapl = run.fills.filter((f) => f.symbol === 'AAPL' && f.date < '2015-03-19');
  assert.equal(earlyAapl.length, 0, `Look-ahead violation: AAPL traded before joining DJIA: ${earlyAapl[0]?.date}`);
});

test('Comparison profile, quick tag, and 8-category diff matrix accurately highlight differences', () => {
  const filePath = path.resolve(process.cwd(), 'public', 'data', 'market_data_1995_2016.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CompactMarketDatasetFile;
  const ds = buildRealMarketDataset(raw);

  const stratA = createRealMarketMomentumStrategy();
  const stratB = {
    ...stratA,
    name: 'Top-3 Quarterly Def Cash',
    defensiveSymbol: 'CASH',
    schedule: { ...stratA.schedule, frequency: 'quarterly' as const },
    portfolio: { ...stratA.portfolio, maxHoldings: 3, otherwiseAction: 'cash' as const },
    risk: { ...stratA.risk, trailingStopPct: 10 },
    execution: { ...stratA.execution, allInBpsPerSide: 15 },
  };

  const runA = runBacktest(stratA, ds, { runType: 'variant', runName: 'Run A' });
  const runB = runBacktest(stratB, ds, { runType: 'variant', runName: 'Run B' });

  const profileA = buildRunProfile(runA);
  assert.equal(profileA.length, 8);
  assert.deepEqual(
    profileA.map((c) => c.category),
    [
      'Universe & Assets',
      'Schedule & Timing',
      'Ranking & Signals',
      'Exit & Regime Gates',
      'Portfolio & Sizing',
      'Risk Controls',
      'Execution & Costs',
      'Data & Provenance',
    ]
  );
  for (const cat of profileA) {
    assert.ok(cat.fields.length > 0, `Expected non-empty fields in category ${cat.category}`);
  }

  const tagA = getRunQuickTag(runA);
  const tagB = getRunQuickTag(runB);
  assert.ok(tagA.includes('Top 2') && tagA.includes('Monthly') && tagA.includes('5bp'));
  assert.ok(tagB.includes('Top 3') && tagB.includes('Quarterly') && tagB.includes('10% TSL') && tagB.includes('15bp'));

  const matrix = buildComparisonMatrix([runA, runB]);
  assert.equal(matrix.length, 8);
  const flatRows = matrix.flatMap((c) => c.rows.map((r) => ({ cat: c.id, ...r })));
  const maxHoldRow = flatRows.find((r) => r.label === 'Max Holdings');
  const benchRow = flatRows.find((r) => r.label === 'Benchmark');
  const stopRow = flatRows.find((r) => r.label === 'Active Stops');
  const feeRow = flatRows.find((r) => r.label === 'Transaction Costs');
  assert.equal(maxHoldRow?.differs, true);
  assert.equal(stopRow?.differs, true);
  assert.equal(feeRow?.differs, true);
  assert.equal(benchRow?.differs, false);

  assert.equal(escapeTooltipHtml('<script>"x"&y</script>'), '&lt;script&gt;&quot;x&quot;&amp;y&lt;/script&gt;');
});

test('Realistic trust score (0-100) avoids double-counting while keeping strict caps on failures and zero-cost runs', () => {
  const dsPractice = generatePracticeDataset(PRACTICE_SEED);
  const runPractice = runBacktest(createPracticeExampleStrategy(), dsPractice);
  const trustPractice = evaluateTrustEvidence(runPractice, dsPractice, null, [], DEFAULT_RESEARCH_BUDGETS, []);
  assert.equal(trustPractice.trustScore.maxScore, 100);
  assert.ok(trustPractice.trustScore.score <= 20, `Expected synthetic run capped <= 20, got ${trustPractice.trustScore.score}`);
  assert.equal(trustPractice.trustScore.tier, 'System Check');
  assert.ok(trustPractice.trustScore.cappedReason);

  const filePath = path.resolve(process.cwd(), 'public', 'data', 'market_data_1995_2016.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CompactMarketDatasetFile;
  const dsReal = buildRealMarketDataset(raw);
  const runReal = runBacktest(createRealMarketMomentumStrategy(), dsReal, { runType: 'variant' });

  const trustNoChecks = evaluateTrustEvidence(runReal, dsReal, null, [], DEFAULT_RESEARCH_BUDGETS, []);
  const checks = runAllEngineChecks();
  const trustWithChecks = evaluateTrustEvidence(runReal, dsReal, checks, [], DEFAULT_RESEARCH_BUDGETS, []);

  const pillarSum = trustNoChecks.trustScore.breakdown.reduce((a, b) => a + b.earned, 0);
  assert.equal(trustNoChecks.trustScore.rawSubtotal, pillarSum);
  const penaltySum = trustNoChecks.trustScore.penalties.reduce((a, b) => a + b.points, 0);
  assert.equal(trustNoChecks.trustScore.totalPenalties, penaltySum);
  assert.ok(trustNoChecks.trustScore.totalPenalties <= 0, 'Expected non-positive penalties');
  assert.equal(
    trustNoChecks.trustScore.preCapScore,
    Math.max(0, Math.min(100, pillarSum + penaltySum))
  );
  // Backtest-only real ETF run should land in a realistic range without forward proof (capped <= 72).
  assert.ok(
    trustWithChecks.trustScore.score >= 35 && trustWithChecks.trustScore.score <= 72,
    `Expected realistic backtest-only score in [35, 72], got ${trustWithChecks.trustScore.score}`
  );
  assert.equal(trustWithChecks.trustScore.rawSubtotal - trustNoChecks.trustScore.rawSubtotal, 2);

  // Zero-cost assumption incurs a clear penalty and drops the score.
  const zeroCostStrat = {
    ...createRealMarketMomentumStrategy(),
    execution: { ...createRealMarketMomentumStrategy().execution, allInBpsPerSide: 0 },
  };
  const zeroCostRun = runBacktest(zeroCostStrat, dsReal, { runType: 'variant' });
  const trustZeroCost = evaluateTrustEvidence(zeroCostRun, dsReal, checks, [], DEFAULT_RESEARCH_BUDGETS, []);
  assert.ok(
    trustZeroCost.trustScore.penalties.some((p) => p.id === 'pen_zero_cost'),
    'Expected zero-cost penalty flag'
  );
  assert.ok(trustZeroCost.trustScore.score < trustWithChecks.trustScore.score);

  const brokenRun = { ...runReal, accounting: { ...runReal.accounting, passed: false } };
  const trustBroken = evaluateTrustEvidence(brokenRun, dsReal, checks, [], DEFAULT_RESEARCH_BUDGETS, []);
  assert.ok(trustBroken.trustScore.score <= 10, `Expected broken run capped <= 10, got ${trustBroken.trustScore.score}`);
  assert.equal(trustBroken.trustScore.tier, 'Critical');
});

test('Strategy Discovery engine spans 12 archetypes, matches runBacktest parity, and runs ~1,000 sims quickly', () => {
  const filePath = path.resolve(process.cwd(), 'public', 'data', 'market_data_1995_2016.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CompactMarketDatasetFile;
  const dsReal = buildRealMarketDataset(raw);
  const base = createRealMarketMomentumStrategy();

  // 1. Determinism & all 12 archetypes round-robin
  const smallCfg = { candidateCount: 16, seed: 4242, costBpsOverride: 10 };
  const specs1 = generateDiscoveryCandidates(base, smallCfg);
  const specs2 = generateDiscoveryCandidates(base, smallCfg);
  assert.equal(specs1.length, 16);
  assert.deepEqual(
    specs1.map((s) => s.strategy.name),
    specs2.map((s) => s.strategy.name)
  );
  assert.equal(new Set(specs1.map((s) => s.archetype)).size, ALL_DISCOVERY_ARCHETYPES.length);
  assert.ok(specs1.every((s) => s.strategy.execution.allInBpsPerSide === 10));

  // 2. Fast-kernel parity vs real runBacktest on a representative sample
  for (const sample of specs1.slice(0, 6)) {
    const fast = debugRunFastKernel(sample.strategy, dsReal);
    const full = runBacktest(sample.strategy, dsReal, { runType: 'simulation' });
    assert.equal(full.accounting.passed, true, `Accounting failed for ${sample.strategy.name}`);
    const cagrDiff = Math.abs((fast.cagr ?? 0) - (full.metrics.cagr ?? 0));
    const ddDiff = Math.abs(fast.maxDrawdown - full.metrics.maxDrawdown);
    assert.ok(
      cagrDiff < 0.005,
      `Fast kernel CAGR drift ${(cagrDiff * 100).toFixed(2)}pp on ${sample.strategy.name} (fast=${((fast.cagr ?? 0)*100).toFixed(2)}% vs full=${((full.metrics.cagr ?? 0)*100).toFixed(2)}%)`
    );
    assert.ok(
      ddDiff < 0.015,
      `Fast kernel MaxDD drift ${(ddDiff * 100).toFixed(2)}pp on ${sample.strategy.name}`
    );
  }

  // 3. Respects search constraints (frequencies, holdings range, cost, risk mode)
  const constrained = generateDiscoveryCandidates(base, {
    candidateCount: 40,
    seed: 99,
    costBpsOverride: 20,
    includeArchetypes: ['momentum', 'dual_mom'],
    frequencies: ['quarterly', 'annual'],
    minHoldings: 2,
    maxHoldings: 4,
    riskMode: 'none',
    fallbackMode: 'cash',
  });
  assert.equal(constrained.length, 40);
  assert.ok(constrained.every((s) => s.archetype === 'momentum' || s.archetype === 'dual_mom'));
  assert.ok(constrained.every((s) => s.strategy.schedule.frequency === 'quarterly' || s.strategy.schedule.frequency === 'annual'));
  assert.ok(constrained.every((s) => s.strategy.portfolio.maxHoldings >= 2 && s.strategy.portfolio.maxHoldings <= 4));
  assert.ok(constrained.every((s) => s.strategy.risk.trailingStopPct === null && s.strategy.risk.stopLossPct === null));
  assert.ok(constrained.every((s) => s.strategy.portfolio.otherwiseAction === 'cash'));

  // 4. Full 1,000-simulation sweep completes fast and hydrates all 8 champions via real runBacktest
  const t0 = performance.now();
  const res = runDiscoverySimulation(base, dsReal, {
    candidateCount: 1000,
    seed: 2027,
    costBpsOverride: null,
  });
  const elapsed = performance.now() - t0;
  console.log(`1000-sim discovery completed in ${(elapsed / 1000).toFixed(2)}s (${res.candidates.length} unique candidates)`);
  assert.ok(res.candidates.length >= 900, `Expected ~1000 unique candidates, got ${res.candidates.length}`);
  assert.ok(elapsed < 15000, `1000-sim sweep took too long: ${(elapsed / 1000).toFixed(2)}s`);

  const champs = Object.values(res.champions);
  assert.equal(champs.length, 8);
  for (const ch of champs) {
    assert.ok(ch !== null);
    assert.equal(ch!.hydrated, true);
    assert.ok(ch!.run !== null && ch!.run!.accounting.passed);
  }

  const byCagr = sortDiscoveryCandidates(res.candidates, 'pure_return');
  assert.equal(byCagr[0].id, res.champions.pure_return!.id);
  const bySharpe = sortDiscoveryCandidates(res.candidates, 'sharpe');
  assert.equal(bySharpe[0].id, res.champions.sharpe!.id);
  const byTrust = sortDiscoveryCandidates(res.candidates, 'trust');
  assert.equal(byTrust[0].id, res.champions.trust!.id);
  const bySortino = sortDiscoveryCandidates(res.candidates, 'sortino');
  assert.ok(bySortino.length === res.candidates.length);
  assert.ok(res.stats.familyCounts.length === ALL_DISCOVERY_ARCHETYPES.length);

  // 5. Paired Monte Carlo beat-benchmark % computed for every candidate
  assert.equal(res.mcPaths, 500);
  assert.equal(res.mcHorizonYears, 10);
  assert.equal(res.mcBlockMonths, 3);
  for (const c of res.candidates) {
    assert.ok(
      c.metrics.mcBeatBenchPct !== null &&
        Number.isFinite(c.metrics.mcBeatBenchPct) &&
        c.metrics.mcBeatBenchPct >= 0 &&
        c.metrics.mcBeatBenchPct <= 100,
      `Invalid mcBeatBenchPct for ${c.id}: ${c.metrics.mcBeatBenchPct}`
    );
  }
  assert.ok(res.stats.medianMcBeatBenchPct !== null && res.stats.bestMcBeatBenchPct !== null);
  const byMc = sortDiscoveryCandidates(res.candidates, 'mc_beat_bench');
  assert.ok((byMc[0].metrics.mcBeatBenchPct ?? 0) >= (byMc[byMc.length - 1].metrics.mcBeatBenchPct ?? 0));
  assert.equal(byMc[0].metrics.mcBeatBenchPct, res.stats.bestMcBeatBenchPct);

  // Sanity check vs research.ts runMonteCarlo (same seed offset + stationary 3-mo blocks)
  const champRet = res.champions.pure_return!;
  const refMc = runMonteCarlo(champRet.run!, {
    paths: 500,
    horizonYears: 10,
    method: 'stationary',
    blockLength: 63,
    excessRetentionPct: 100,
    inflationPct: 0,
    annualContribution: 0,
    annualWithdrawal: 0,
    initialCapital: champRet.strategy.execution.initialCapital,
    targetWealth: champRet.strategy.execution.initialCapital * 2,
    seed: 2027 + 7919,
  });
  const mcDeltaPp = Math.abs((champRet.metrics.mcBeatBenchPct ?? 0) - refMc.ending.probBeatBenchmark * 100);
  assert.ok(
    mcDeltaPp <= 6,
    `Expected MC beat % near runMonteCarlo (${(refMc.ending.probBeatBenchmark * 100).toFixed(1)}% vs ${(champRet.metrics.mcBeatBenchPct ?? 0).toFixed(1)}%, diff=${mcDeltaPp.toFixed(1)}pp)`
  );
  console.log(
    `MC sanity: pure_return=${champRet.metrics.mcBeatBenchPct!.toFixed(1)}% vs runMonteCarlo=${(refMc.ending.probBeatBenchmark * 100).toFixed(1)}% | median=${res.stats.medianMcBeatBenchPct!.toFixed(1)}% | best=${res.stats.bestMcBeatBenchPct!.toFixed(1)}%`
  );

  // 6. Podium decks contain 3 distinct strategies for each objective, pinned to champions[obj] as #1
  const objKeys = Object.keys(res.champions) as Array<keyof typeof res.champions>;
  assert.equal(Object.keys(res.podiums).length, 8);
  for (const key of objKeys) {
    const deck = res.podiums[key];
    assert.equal(deck.length, 3, `Expected 3 podium slides for ${key}, got ${deck.length}`);
    assert.equal(deck[0].id, res.champions[key]!.id, `Expected podium[0] === champion for ${key}`);
    assert.equal(new Set(deck.map((d) => d.id)).size, 3, `Expected 3 distinct IDs in podium for ${key}`);
    for (const d of deck) {
      assert.ok(
        d.metrics.mcBeatBenchPct !== null &&
          Number.isFinite(d.metrics.mcBeatBenchPct) &&
          d.metrics.mcBeatBenchPct >= 0 &&
          d.metrics.mcBeatBenchPct <= 100,
        `Invalid podium mcBeatBenchPct for ${key}/${d.id}`
      );
    }
  }
  assert.ok((res.podiums.pure_return[0].metrics.cagr ?? -1) >= (res.podiums.pure_return[1].metrics.cagr ?? -1));
  assert.ok((res.podiums.pure_return[1].metrics.cagr ?? -1) >= (res.podiums.pure_return[2].metrics.cagr ?? -1));
  assert.ok((res.podiums.sharpe[0].metrics.sharpe ?? -1) >= (res.podiums.sharpe[1].metrics.sharpe ?? -1));
  assert.ok((res.podiums.sharpe[1].metrics.sharpe ?? -1) >= (res.podiums.sharpe[2].metrics.sharpe ?? -1));
  assert.ok(res.podiums.least_drawdown[0].metrics.maxDrawdown >= res.podiums.least_drawdown[1].metrics.maxDrawdown);
  assert.ok(res.podiums.least_drawdown[1].metrics.maxDrawdown >= res.podiums.least_drawdown[2].metrics.maxDrawdown);
  assert.ok(res.podiums.trust[0].trustScore.score >= res.podiums.trust[1].trustScore.score);
  assert.ok(res.podiums.trust[1].trustScore.score >= res.podiums.trust[2].trustScore.score);
});

test('US Large-Cap individual stock panel (120 real equities) powers Strategy Discovery with accounting & boundary integrity', () => {
  const raw = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'public/data/us_stocks_1995_2016.json'), 'utf8')
  ) as CompactUsStocksFile;
  const ds = buildUsStocksDataset(raw);

  assert.equal(ds.meta.provider, 'Yahoo Finance');
  assert.equal(ds.meta.adjustmentConvention, 'split_adjusted');
  assert.equal(ds.meta.readiness, 'limited');
  assert.ok(ds.meta.warnings.some((w) => w.toLowerCase().includes('survivorship')));
  assert.ok(ds.meta.endDate <= HISTORICAL_POOL_END);

  const equities = Object.values(ds.instruments).filter((i) => i.assetClass === 'equity');
  assert.ok(equities.length >= 100, `Expected >=100 real individual equities, got ${equities.length}`);
  assert.ok(ds.instruments.SPY && ds.instruments.SHY, 'Expected SPY benchmark and SHY defensive proxy');

  // Spot-check OHLC invariants & holdout boundary across all instruments
  for (const inst of Object.values(ds.instruments)) {
    for (const b of inst.bars) {
      assert.ok(b.date >= HISTORICAL_POOL_START && b.date <= HISTORICAL_POOL_END, `Out-of-bounds date ${b.date} for ${inst.symbol}`);
      assert.ok(b.high >= b.low && b.high >= b.open && b.high >= b.close, `Bad high for ${inst.symbol} ${b.date}`);
      assert.ok(b.low <= b.open && b.low <= b.close && b.close > 0, `Bad low/close for ${inst.symbol} ${b.date}`);
    }
  }

  // Every sector basket excludes SPY/SHY and returns valid equities
  for (const basket of STOCK_BASKETS) {
    const syms = resolveStockBasketSymbols(ds, basket.id);
    assert.ok(syms.length >= 5, `Basket ${basket.id} too small: ${syms.length}`);
    assert.ok(!syms.includes('SPY') && !syms.includes('SHY'), `Basket ${basket.id} must not include ETFs`);
  }

  // Full 1,000-sim Strategy Discovery on ALL 120 real individual stocks
  const allSyms = resolveStockBasketSymbols(ds, 'all');
  const stockBase = {
    ...createRealMarketMomentumStrategy(),
    id: 'test_us_stocks_base',
    name: 'US Large-Cap Stocks',
    universe: allSyms,
    benchmarkSymbol: 'SPY',
    defensiveSymbol: 'SHY',
    dateRange: { start: '2005-01-03', end: HISTORICAL_POOL_END },
  };

  const t0 = performance.now();
  const res = runDiscoverySimulation(stockBase, ds, {
    candidateCount: 1000,
    seed: 2027,
    costBpsOverride: null,
    minHoldings: 2,
    maxHoldings: 8,
  });
  const elapsed = performance.now() - t0;
  console.log(
    `1000-sim US Stocks (${allSyms.length} tickers) completed in ${(elapsed / 1000).toFixed(2)}s | top CAGR=${((res.champions.pure_return!.metrics.cagr ?? 0) * 100).toFixed(1)}% (${res.champions.pure_return!.metrics.mcBeatBenchPct!.toFixed(1)}% MC)`
  );
  assert.ok(elapsed < 45000, `Individual stock discovery too slow: ${(elapsed / 1000).toFixed(2)}s`);
  assert.equal(res.candidates.length, 1000);
  for (const ch of Object.values(res.champions)) {
    assert.ok(ch !== null && ch.hydrated && ch.run !== null && ch.run.accounting.passed);
    assert.ok(!ch.strategy.universe.includes('SPY') && !ch.strategy.universe.includes('SHY'));
  }
  assert.equal(res.podiums.pure_return.length, 3);
  assert.equal(res.podiums.sharpe.length, 3);
});

test('Plain-English strategy explainer produces clear readable descriptions for discovery & custom strategies', () => {
  assert.equal(formatLookbackHuman(126), 'about 6 months');
  assert.equal(formatLookbackHuman(189), 'about 9 months');
  assert.equal(formatLookbackHuman(252), 'about 1 year');

  const base = createRealMarketMomentumStrategy();
  const momText = describeStrategyInPlainEnglish(base, { familyLabel: 'Pure Momentum' });
  assert.equal(momText.familyLabel, 'Pure Momentum');
  assert.match(momText.headline, /Every month/i);
  assert.match(momText.headline, /about 6 months/i);
  assert.ok(momText.steps.some((s) => s.label === 'When it trades'));
  assert.ok(momText.steps.some((s) => s.label === 'How it picks'));
  assert.ok(momText.costNote.includes('5 bp'));

  const lowCorrPit = {
    ...base,
    universe: ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'JPM', 'XOM', 'UNH', 'COST', 'NVDA', 'HD', 'V', 'MA'],
    schedule: { ...base.schedule, frequency: 'quarterly' as const },
    portfolio: { ...base.portfolio, maxHoldings: 4, weighting: 'inverse_vol' as const },
    ranking: { ...base.ranking, indicator: { id: 'correlation' as const, lookback: 189 }, direction: 'asc' as const },
    pitMembership: { enabled: true, index: 'DJIA' as const },
    risk: { ...base.risk, trailingStopPct: 12 },
    regimeFilter: {
      id: 'reg_group',
      combinator: 'AND' as const,
      conditions: [
        {
          id: 'reg_test',
          enabled: true,
          left: { id: 'close' as const, lookback: 1, symbol: 'SPY' },
          op: '>' as const,
          rightType: 'indicator' as const,
          rightIndicator: { id: 'sma' as const, lookback: 200, symbol: 'SPY' },
        },
      ],
    },
  };
  const pitText = describeStrategyInPlainEnglish(lowCorrPit, { familyLabel: 'Low-Beta Defensive' });
  assert.match(pitText.headline, /Every quarter/i);
  assert.match(pitText.headline, /Dow Jones 30/i);
  assert.match(pitText.headline, /least like SPY/i);
  assert.ok(pitText.steps.some((s) => s.label === 'Market safety check' && /SPY/.test(s.text)));
  assert.ok(pitText.steps.some((s) => s.label === 'Exits & protection' && /12% trailing stop/.test(s.text)));
  // Ensure no raw internal notation leaks into the headline
  assert.ok(!/Corr\(189\)|asc\b|desc\b/.test(pitText.headline));
});

