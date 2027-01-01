import { mean, quantile, sampleStd } from './analytics';
import { TRADING_DAYS_PER_YEAR } from './constants';
import { runBacktest } from './engine';
import { createRng } from './rng';
import type {
  BacktestRun,
  Dataset,
  MonteCarloConfig,
  MonteCarloResult,
  RegimeEpisodeStats,
  StrategyDefinition,
  StressScenarioRow,
  WalkForwardFold,
} from './types';

/**
 * Walk-forward validation (Section 15).
 * Default: 10Y initial train, 2Y validation, 2Y step, comparing expanding vs rolling.
 */
export function runWalkForward(
  _strategy: StrategyDefinition,
  _dataset: Dataset,
  baseRun: BacktestRun,
  opts?: { trainYears?: number; valYears?: number; stepYears?: number }
): {
  folds: WalkForwardFold[];
  unavailableReason: string | null;
} {
  const trainY = opts?.trainYears ?? 10;
  const valY = opts?.valYears ?? 2;
  const stepY = opts?.stepYears ?? 2;

  const daily = baseRun.daily;
  if (daily.length < 252 * (trainY + valY) * 0.9) {
    return {
      folds: [],
      unavailableReason: `Requires at least ${trainY + valY} years of eligible history (${Math.round(
        252 * (trainY + valY)
      )} sessions); current run has ${daily.length} sessions (~${(daily.length / 252).toFixed(1)} years). Try a shorter predeclared design such as 5Y/2Y or 3Y/1Y.`,
    };
  }

  const folds: WalkForwardFold[] = [];
  const trainDays = Math.round(trainY * 252);
  const valDays = Math.round(valY * 252);
  const stepDays = Math.round(stepY * 252);

  for (const design of ['expanding', 'rolling'] as const) {
    let foldIdx = 1;
    for (let cursor = trainDays; cursor + valDays <= daily.length; cursor += stepDays) {
      const trStartIdx = design === 'expanding' ? 0 : Math.max(0, cursor - trainDays);
      const trEndIdx = cursor - 1;
      const vaStartIdx = cursor;
      const vaEndIdx = Math.min(daily.length - 1, cursor + valDays - 1);

      const slice = daily.slice(vaStartIdx, vaEndIdx + 1);
      const prevTwr = daily[trEndIdx].twrIndex;
      const prevBTwr = daily[trEndIdx].benchmarkTwrIndex;
      const endPt = slice[slice.length - 1];
      const sRet = endPt.twrIndex / prevTwr - 1;
      const bRet = endPt.benchmarkTwrIndex / prevBTwr - 1;

      let pk = prevTwr;
      let mdd = 0;
      const rets: number[] = [];
      for (const p of slice) {
        if (p.twrIndex > pk) pk = p.twrIndex;
        const dd = p.twrIndex / pk - 1;
        if (dd < mdd) mdd = dd;
        rets.push(p.dailyReturn);
      }
      const sd = sampleStd(rets);
      const sharpe = sd && sd > 1e-12 ? (mean(rets) / sd) * Math.sqrt(252) : null;

      folds.push({
        foldIndex: foldIdx++,
        design,
        trainStart: daily[trStartIdx].date,
        trainEnd: daily[trEndIdx].date,
        valStart: slice[0].date,
        valEnd: endPt.date,
        trainSessions: trEndIdx - trStartIdx + 1,
        valSessions: slice.length,
        strategyReturn: sRet,
        benchmarkReturn: bRet,
        diffPp: (sRet - bRet) * 100,
        maxDrawdown: mdd,
        sharpe,
        selectedParamNote: 'Fixed rule (no invented fitting; development evidence)',
      });
    }
  }

  return { folds, unavailableReason: null };
}

/**
 * Predefined retrospective market regime decomposition (Section 15).
 * Explicitly tagged retrospective: true so it is never confused with tradable signals.
 */
export function computeRegimeStats(run: BacktestRun): RegimeEpisodeStats[] {
  const daily = run.daily;
  if (daily.length < 30) return [];

  const labels: Array<{
    key: string;
    label: string;
    description: string;
    match: (i: number) => boolean;
  }> = [
    {
      key: 'bull',
      label: 'Bull Trend (Retrospective)',
      description: 'Benchmark drawdown > −10% and trailing 63-session benchmark return > +3%.',
      match: (i) => {
        if (i < 63) return false;
        const br = daily[i].benchmarkTwrIndex / daily[i - 63].benchmarkTwrIndex - 1;
        return daily[i].benchmarkDrawdown > -0.1 && br > 0.03;
      },
    },
    {
      key: 'bear',
      label: 'Bear / Deep Drawdown',
      description: 'Benchmark trading at least 15% below its prior closing peak.',
      match: (i) => daily[i].benchmarkDrawdown <= -0.15,
    },
    {
      key: 'sideways',
      label: 'Sideways / Choppy',
      description: 'Benchmark drawdown > −15% and trailing 63-session return within ±3%.',
      match: (i) => {
        if (i < 63) return false;
        const br = daily[i].benchmarkTwrIndex / daily[i - 63].benchmarkTwrIndex - 1;
        return daily[i].benchmarkDrawdown > -0.15 && Math.abs(br) <= 0.03;
      },
    },
    {
      key: 'high_vol',
      label: 'High Volatility (>20% ann.)',
      description: 'Trailing 21-session annualized benchmark volatility above 20%.',
      match: (i) => {
        if (i < 22) return false;
        const r = daily.slice(i - 20, i + 1).map((d) => d.benchmarkReturn);
        const sd = sampleStd(r);
        return sd !== null && sd * Math.sqrt(252) > 0.2;
      },
    },
    {
      key: 'low_vol',
      label: 'Low Volatility (≤12% ann.)',
      description: 'Trailing 21-session annualized benchmark volatility at or below 12%.',
      match: (i) => {
        if (i < 22) return false;
        const r = daily.slice(i - 20, i + 1).map((d) => d.benchmarkReturn);
        const sd = sampleStd(r);
        return sd !== null && sd * Math.sqrt(252) <= 0.12;
      },
    },
  ];

  return labels.map((def) => {
    const sRets: number[] = [];
    const bRets: number[] = [];
    let episodes = 0;
    let inEp = false;
    let minDd = 0;

    for (let i = 1; i < daily.length; i++) {
      if (def.match(i)) {
        sRets.push(daily[i].dailyReturn);
        bRets.push(daily[i].benchmarkReturn);
        if (daily[i].drawdown < minDd) minDd = daily[i].drawdown;
        if (!inEp) {
          episodes++;
          inEp = true;
        }
      } else {
        inEp = false;
      }
    }

    const sessions = sRets.length;
    const sAnn = sessions >= 10 ? mean(sRets) * TRADING_DAYS_PER_YEAR : null;
    const bAnn = sessions >= 10 ? mean(bRets) * TRADING_DAYS_PER_YEAR : null;
    return {
      regime: def.key,
      label: def.label,
      description: def.description,
      sessions,
      pctOfSample: daily.length > 1 ? sessions / (daily.length - 1) : 0,
      episodes,
      strategyAnnualized: sAnn,
      benchmarkAnnualized: bAnn,
      diffPp: sAnn !== null && bAnn !== null ? (sAnn - bAnn) * 100 : null,
      strategyMaxDd: sessions > 0 ? minDd : null,
      retrospective: true,
    };
  });
}

/**
 * Cost, execution delay, share mode, and schedule stress suite (Section 17).
 * Varies only one declared dimension at a time against the base run.
 */
export function runStressSuite(
  strategy: StrategyDefinition,
  dataset: Dataset,
  baseRun: BacktestRun
): { rows: StressScenarioRow[]; breakEvenBps: number | null } {
  const baseCagr = baseRun.metrics.cagr;
  const rows: StressScenarioRow[] = [];

  const extBench = baseRun.daily.map((d) => ({
    date: d.date,
    equity: d.benchmarkEquity,
    twrIndex: d.benchmarkTwrIndex,
    drawdown: d.benchmarkDrawdown,
    dailyReturn: d.benchmarkReturn,
  }));

  const evalVariant = (
    id: string,
    category: StressScenarioRow['category'],
    label: string,
    parameterValue: string,
    mut: (s: StrategyDefinition) => void
  ) => {
    const clone: StrategyDefinition = JSON.parse(JSON.stringify(strategy));
    mut(clone);
    const r = runBacktest(clone, dataset, {
      runType: 'diagnostic',
      skipBenchmark: true,
      externalBenchmarkDaily: extBench,
    });
    rows.push({
      id,
      category,
      label,
      parameterValue,
      cagr: r.metrics.cagr,
      diffVsBasePp: r.metrics.cagr !== null && baseCagr !== null ? (r.metrics.cagr - baseCagr) * 100 : null,
      diffVsBenchPp: r.metrics.cagrDiffPp,
      maxDrawdown: r.metrics.maxDrawdown,
      sharpe: r.metrics.sharpe,
      totalFees: r.metrics.totalFees,
      endingWealth: r.metrics.endingWealth,
    });
    return r;
  };

  // Cost sweep
  const costPoints: Array<{ bps: number; diff: number | null }> = [];
  for (const bps of [0, 1, 5, 10, 15, 25, 50, 100]) {
    const r = evalVariant(`cost_${bps}`, 'cost', `All-in cost ${bps} bp/side`, `${bps} bp`, (s) => {
      s.execution.feeMode = 'all_in_bps';
      s.execution.allInBpsPerSide = bps;
    });
    costPoints.push({ bps, diff: r.metrics.cagrDiffPp });
  }

  // Approximate break-even bps where cagrDiffPp crosses 0
  let breakEvenBps: number | null = null;
  for (let i = 1; i < costPoints.length; i++) {
    const a = costPoints[i - 1];
    const b = costPoints[i];
    if (a.diff !== null && b.diff !== null && a.diff >= 0 && b.diff < 0) {
      const frac = a.diff / (a.diff - b.diff);
      breakEvenBps = a.bps + frac * (b.bps - a.bps);
      break;
    }
  }

  // Delay sweep
  for (const d of [1, 2, 5]) {
    evalVariant(`delay_${d}`, 'delay', `Execution delay +${d} session${d > 1 ? 's' : ''}`, `+${d}d`, (s) => {
      s.execution.delaySessions = d;
    });
  }

  // Whole shares
  evalVariant('whole_sh', 'share_mode', 'Whole shares only', 'Integer', (s) => {
    s.execution.fractionalShares = false;
    s.execution.sharePrecision = 0;
  });

  // Next close
  evalVariant('next_close', 'delay', 'Fill at next session close', 'Next close', (s) => {
    s.execution.timing = 'next_close';
  });

  // Alternate rebalance anchor
  evalVariant('first_day', 'schedule', 'First trading day of period', 'First day', (s) => {
    s.schedule.anchor = 'first_trading_day';
  });

  // Capital size sensitivity
  evalVariant('cap_10k', 'capital', 'Account size $10,000 (whole)', '$10K', (s) => {
    s.execution.initialCapital = 10000;
    s.execution.fractionalShares = false;
  });
  evalVariant('cap_1m', 'capital', 'Account size $1,000,000', '$1M', (s) => {
    s.execution.initialCapital = 1000000;
  });

  return { rows, breakEvenBps };
}

/**
 * Paired moving-block bootstrap 95% CI on aligned net daily excess returns (Section 17).
 */
export function runPairedBlockBootstrap(
  run: BacktestRun,
  opts?: { blockLength?: number; iterations?: number; seed?: number }
): {
  blockLength: number;
  iterations: number;
  seed: number;
  observedAnnExcessPp: number;
  ciLowPp: number;
  ciHighPp: number;
  medianPp: number;
  probPositive: number;
  note: string;
} | null {
  const daily = run.daily;
  if (daily.length < 60) return null;
  const blockLength = opts?.blockLength ?? 21;
  const iterations = Math.min(2000, Math.max(200, opts?.iterations ?? 1000));
  const seed = opts?.seed ?? 4201;
  const rng = createRng(seed);

  const sRets = daily.slice(1).map((d) => d.dailyReturn);
  const bRets = daily.slice(1).map((d) => d.benchmarkReturn);
  const n = sRets.length;
  const maxStart = Math.max(1, n - blockLength);
  const samples: number[] = [];

  for (let it = 0; it < iterations; it++) {
    let sSum = 0;
    let bSum = 0;
    let count = 0;
    while (count < n) {
      const start = Math.floor(rng() * maxStart);
      for (let k = 0; k < blockLength && count < n; k++) {
        sSum += sRets[start + k];
        bSum += bRets[start + k];
        count++;
      }
    }
    samples.push(((sSum - bSum) / n) * 252 * 100);
  }

  samples.sort((a, b) => a - b);
  const obs = ((mean(sRets) - mean(bRets)) * 252) * 100;
  return {
    blockLength,
    iterations,
    seed,
    observedAnnExcessPp: obs,
    ciLowPp: quantile(samples, 0.025) ?? obs,
    ciHighPp: quantile(samples, 0.975) ?? obs,
    medianPp: quantile(samples, 0.5) ?? obs,
    probPositive: samples.filter((v) => v > 0).length / samples.length,
    note: 'Paired moving-block bootstrap preserves contemporaneous strategy/benchmark pairing and short-run autocorrelation. Resampling does not create new independent historical evidence.',
  };
}

/**
 * Bounded 2D grid optimization (maxHoldings × lookback) (Section 16).
 */
export interface GridSearchCell {
  maxHoldings: number;
  lookback: number;
  cagr: number | null;
  cagrDiffPp: number | null;
  sharpe: number | null;
  maxDrawdown: number;
  trades: number;
  fees: number;
}

export function runBoundedGridSearch(
  strategy: StrategyDefinition,
  dataset: Dataset,
  baseRun: BacktestRun,
  holdingsValues: number[],
  lookbackValues: number[]
): GridSearchCell[] {
  const extBench = baseRun.daily.map((d) => ({
    date: d.date,
    equity: d.benchmarkEquity,
    twrIndex: d.benchmarkTwrIndex,
    drawdown: d.benchmarkDrawdown,
    dailyReturn: d.benchmarkReturn,
  }));

  const cells: GridSearchCell[] = [];
  for (const h of holdingsValues) {
    for (const lb of lookbackValues) {
      const clone: StrategyDefinition = JSON.parse(JSON.stringify(strategy));
      clone.portfolio.maxHoldings = h;
      clone.ranking.enabled = true;
      clone.ranking.indicator.lookback = lb;
      for (const c of clone.entryFilter.conditions) {
        if (c.left.id === clone.ranking.indicator.id) c.left.lookback = lb;
      }
      const r = runBacktest(clone, dataset, {
        runType: 'diagnostic',
        skipBenchmark: true,
        externalBenchmarkDaily: extBench,
      });
      cells.push({
        maxHoldings: h,
        lookback: lb,
        cagr: r.metrics.cagr,
        cagrDiffPp: r.metrics.cagrDiffPp,
        sharpe: r.metrics.sharpe,
        maxDrawdown: r.metrics.maxDrawdown,
        trades: r.metrics.closedTradeCount,
        fees: r.metrics.totalFees,
      });
    }
  }
  return cells;
}

/**
 * Complexity count for Simplification Laboratory (Section 16).
 */
export function computeComplexityProfile(s: StrategyDefinition): {
  totalScore: number;
  items: Array<{ label: string; count: number }>;
} {
  const entryC = s.entryFilter.conditions.filter((c) => c.enabled).length;
  const exitC = s.exitFilter.conditions.filter((c) => c.enabled).length;
  const regimeC = s.regimeFilter.conditions.filter((c) => c.enabled).length;
  const riskC =
    (s.risk.stopLossPct !== null ? 1 : 0) +
    (s.risk.trailingStopPct !== null ? 1 : 0) +
    (s.risk.takeProfitPct !== null ? 1 : 0) +
    (s.risk.maxDrawdownCashPct !== null ? 1 : 0) +
    (s.risk.cooldownSessions > 0 ? 1 : 0);
  const rankC = s.ranking.enabled ? 2 : 0; // indicator + lookback
  const items = [
    { label: 'Universe instruments', count: s.universe.length },
    { label: 'Ranking parameters', count: rankC },
    { label: 'Active entry conditions', count: entryC },
    { label: 'Active exit conditions', count: exitC },
    { label: 'Active regime conditions', count: regimeC },
    { label: 'Risk overrides / stops', count: riskC },
    { label: 'Portfolio weight params', count: s.portfolio.weighting === 'equal' ? 1 : 2 },
  ];
  return {
    totalScore: items.reduce((a, i) => a + i.count, 0),
    items,
  };
}

/**
 * Monte Carlo Laboratory — paired moving-block & stationary bootstrap (Section 18).
 */
export function runMonteCarlo(
  run: BacktestRun,
  config: MonteCarloConfig,
  onProgress?: (pct: number) => void,
  shouldCancel?: () => boolean
): MonteCarloResult {
  const daily = run.daily;
  const sRets = daily.slice(1).map((d) => d.dailyReturn);
  const bRets = daily.slice(1).map((d) => d.benchmarkReturn);
  const n = sRets.length;
  if (n < 30) {
    throw new Error('At least 30 daily return observations are required for Monte Carlo resampling.');
  }

  // Convert to monthly blocks for fast, high-fidelity multi-decade simulation
  const step = 21;
  const mStrat: number[] = [];
  const mBench: number[] = [];
  for (let i = 0; i + step <= n; i += step) {
    let sc = 1;
    let bc = 1;
    for (let j = i; j < i + step; j++) {
      sc *= 1 + sRets[j];
      bc *= 1 + bRets[j];
    }
    mStrat.push(sc - 1);
    mBench.push(bc - 1);
  }
  const mn = Math.max(1, mStrat.length);
  const mBlock = Math.max(1, Math.min(mn, Math.round(config.blockLength / 21) || 3));
  const totalMonths = config.horizonYears * 12;
  const paths = Math.min(50000, Math.max(100, config.paths));
  const retention = config.excessRetentionPct / 100;
  const mInflation = Math.pow(1 + config.inflationPct / 100, 1 / 12) - 1;
  const mFlow = (config.annualContribution - config.annualWithdrawal) / 12;
  const rng = createRng(config.seed);

  const yearlyStrat: Float64Array[] = Array.from({ length: config.horizonYears + 1 }, () => new Float64Array(paths));
  const yearlyBench: Float64Array[] = Array.from({ length: config.horizonYears + 1 }, () => new Float64Array(paths));
  const maxDds = new Float64Array(paths);

  for (let p = 0; p < paths; p++) {
    if (shouldCancel?.()) throw new Error('CANCELLED');
    if (onProgress && p % 1000 === 0) onProgress(Math.round((p / paths) * 90));

    let sw = config.initialCapital;
    let bw = config.initialCapital;
    let peak = sw;
    let mdd = 0;
    yearlyStrat[0][p] = sw;
    yearlyBench[0][p] = bw;

    let idx = Math.floor(rng() * mn);
    let inBlock = 0;

    for (let m = 1; m <= totalMonths; m++) {
      if (config.method === 'stationary') {
        if (rng() < 1 / mBlock) idx = Math.floor(rng() * mn);
        else idx = (idx + 1) % mn;
      } else {
        if (inBlock >= mBlock) {
          idx = Math.floor(rng() * mn);
          inBlock = 0;
        } else {
          idx = (idx + 1) % mn;
        }
        inBlock++;
      }

      const br = mBench[idx];
      const srRaw = mStrat[idx];
      const excess = srRaw - br;
      const sr = br + excess * retention;

      sw = Math.max(0, (sw + mFlow) * (1 + sr) / (1 + mInflation));
      bw = Math.max(0, (bw + mFlow) * (1 + br) / (1 + mInflation));

      if (sw > peak) peak = sw;
      const dd = peak > 0 ? sw / peak - 1 : 0;
      if (dd < mdd) mdd = dd;

      if (m % 12 === 0) {
        const y = m / 12;
        yearlyStrat[y][p] = sw;
        yearlyBench[y][p] = bw;
      }
    }
    maxDds[p] = mdd;
  }

  onProgress?.(95);

  const percentilesByYear = [];
  for (let y = 0; y <= config.horizonYears; y++) {
    const arr = Array.from(yearlyStrat[y]).sort((a, b) => a - b);
    const barr = Array.from(yearlyBench[y]).sort((a, b) => a - b);
    percentilesByYear.push({
      year: y,
      p5: quantile(arr, 0.05) ?? 0,
      p10: quantile(arr, 0.1) ?? 0,
      p25: quantile(arr, 0.25) ?? 0,
      p50: quantile(arr, 0.5) ?? 0,
      p75: quantile(arr, 0.75) ?? 0,
      p90: quantile(arr, 0.9) ?? 0,
      p95: quantile(arr, 0.95) ?? 0,
      benchP50: quantile(barr, 0.5) ?? 0,
    });
  }

  const endStratRaw = Array.from(yearlyStrat[config.horizonYears]);
  const endBenchRaw = Array.from(yearlyBench[config.horizonYears]);
  const half = Math.floor(paths / 2);
  const firstHalfMed = quantile(endStratRaw.slice(0, half).sort((a, b) => a - b), 0.5) ?? 1;
  const secondHalfMed = quantile(endStratRaw.slice(half).sort((a, b) => a - b), 0.5) ?? 1;
  const convergenceHalfDiffPct = firstHalfMed > 0 ? (Math.abs(secondHalfMed - firstHalfMed) / firstHalfMed) * 100 : 0;

  const endSorted = [...endStratRaw].sort((a, b) => a - b);
  const ddSorted = Array.from(maxDds).sort((a, b) => a - b);

  let beatCount = 0;
  let lossCount = 0;
  let targetCount = 0;
  for (let p = 0; p < paths; p++) {
    if (endStratRaw[p] > endBenchRaw[p]) beatCount++;
    if (endStratRaw[p] < config.initialCapital) lossCount++;
    if (endStratRaw[p] >= config.targetWealth) targetCount++;
  }

  const warnings: string[] = [
    'Simulation projections are distinct from observed historical performance. Additional paths do not create independent historical evidence.',
  ];
  if (config.excessRetentionPct !== 100) {
    warnings.push(`Historical excess returns scaled by ${config.excessRetentionPct}% relative to benchmark.`);
  }
  if (run.provenance.synthetic) {
    warnings.push('Source run uses synthetic practice data. No investment evidence.');
  }

  onProgress?.(100);

  return {
    config: { ...config, paths },
    sourceRunId: run.id,
    sourceSessions: n,
    percentilesByYear,
    ending: {
      mean: mean(endSorted),
      median: quantile(endSorted, 0.5) ?? 0,
      p1: quantile(endSorted, 0.01) ?? 0,
      p5: quantile(endSorted, 0.05) ?? 0,
      p10: quantile(endSorted, 0.1) ?? 0,
      p25: quantile(endSorted, 0.25) ?? 0,
      p75: quantile(endSorted, 0.75) ?? 0,
      p90: quantile(endSorted, 0.9) ?? 0,
      p95: quantile(endSorted, 0.95) ?? 0,
      p99: quantile(endSorted, 0.99) ?? 0,
      probLoss: lossCount / paths,
      probBeatBenchmark: beatCount / paths,
      probHitTarget: targetCount / paths,
      medianMaxDrawdown: quantile(ddSorted, 0.5) ?? 0,
      p95MaxDrawdown: quantile(ddSorted, 0.05) ?? 0,
    },
    convergenceHalfDiffPct,
    warnings,
  };
}
