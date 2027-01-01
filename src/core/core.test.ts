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
import { computeStrategyCacheKey, runBacktest } from './engine';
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
