import { daysBetween, yearsBetween } from './calendar';
import { TRADING_DAYS_PER_YEAR } from './constants';
import type {
  AnnualReturnRow,
  DailyEquityPoint,
  DrawdownEpisode,
  FillRecord,
  MetricSummary,
  MonthlyReturnCell,
  OrderRecord,
  RollingHorizonSummary,
  RollingWindowRow,
  TradeRecord,
} from './types';

export interface MetricDefinition {
  key: string;
  name: string;
  formula: string;
  unit: string;
  scope: string;
  betterDirection: 'higher' | 'lower' | 'neutral';
  description: string;
  limitations: string;
}

export const METRIC_REGISTRY: Record<string, MetricDefinition> = {
  endingWealth: {
    key: 'endingWealth',
    name: 'Ending Wealth',
    formula: 'Cash_T + Positions_T + Receivables_T − Liabilities_T',
    unit: 'USD ($)',
    scope: 'Run or selected period',
    betterDirection: 'higher',
    description: 'Total marked-to-market portfolio equity at the final session close.',
    limitations: 'Sensitive to initial capital and external cash flows; check TWR/CAGR for growth rate.',
  },
  cagr: {
    key: 'cagr',
    name: 'CAGR (TWR)',
    formula: '(TWR_T / TWR_0)^(365.25 / Δdays) − 1',
    unit: 'Percent (%)',
    scope: 'Annualized geometric',
    betterDirection: 'higher',
    description: 'Compound annual growth rate using time-weighted return index and actual elapsed calendar days.',
    limitations: 'Unavailable or unstable for very short spans; does not reflect path volatility.',
  },
  cagrDiffPp: {
    key: 'cagrDiffPp',
    name: 'Net CAGR Difference',
    formula: '(CAGR_strategy − CAGR_benchmark) × 100',
    unit: 'Percentage points (pp)',
    scope: 'Contemporaneous vs benchmark',
    betterDirection: 'higher',
    description: 'Arithmetic spread between net strategy CAGR and contemporaneous benchmark CAGR.',
    limitations: 'A +2.00 pp advantage is an aspiration only, not a guarantee or tuning target.',
  },
  maxDrawdown: {
    key: 'maxDrawdown',
    name: 'Maximum Drawdown',
    formula: 'min_t (Equity_t / max_{s≤t} Equity_s − 1)',
    unit: 'Percent (%)',
    scope: 'Close-to-close peak to trough',
    betterDirection: 'higher', // closer to 0 is better (since stored negative)
    description: 'Largest peak-to-trough percentage decline in closing portfolio equity.',
    limitations: 'Single historical extreme; intraday drawdowns can be deeper.',
  },
  sharpe: {
    key: 'sharpe',
    name: 'Sharpe Ratio (Rf=0)',
    formula: '(mean(r_daily) / std_sample(r_daily)) × √252',
    unit: 'Ratio',
    scope: 'Annualized daily returns',
    betterDirection: 'higher',
    description: 'Annualized return per unit of total volatility assuming a 0% risk-free rate unless specified.',
    limitations: 'Assumes roughly symmetric, IID returns; ignores autocorrelation and fat tails.',
  },
  volatility: {
    key: 'volatility',
    name: 'Annualized Volatility',
    formula: 'std_sample(r_daily) × √252',
    unit: 'Percent (%)',
    scope: 'Annualized daily returns',
    betterDirection: 'lower',
    description: 'Sample standard deviation of daily returns scaled by √252.',
    limitations: 'Treats upside and downside dispersion identically.',
  },
  sortino: {
    key: 'sortino',
    name: 'Sortino Ratio',
    formula: '(mean(r) × 252) / DownsideDev_ann',
    unit: 'Ratio',
    scope: 'Annualized (MAR=0)',
    betterDirection: 'higher',
    description: 'Annualized return divided by annualized downside deviation below 0%.',
    limitations: 'Sensitive to small counts of negative sessions.',
  },
  calmar: {
    key: 'calmar',
    name: 'Calmar Ratio',
    formula: 'CAGR / |MaxDrawdown|',
    unit: 'Ratio',
    scope: 'Full run',
    betterDirection: 'higher',
    description: 'Compound annual growth rate divided by absolute maximum drawdown.',
    limitations: 'Undefined when maximum drawdown is zero.',
  },
  informationRatio: {
    key: 'informationRatio',
    name: 'Information Ratio',
    formula: '(mean(r_s − r_b) / std(r_s − r_b)) × √252',
    unit: 'Ratio',
    scope: 'Annualized active return',
    betterDirection: 'higher',
    description: 'Annualized active return divided by tracking error.',
    limitations: 'Requires comparable benchmark and sufficient independent observations.',
  },
  trackingError: {
    key: 'trackingError',
    name: 'Tracking Error',
    formula: 'std_sample(r_s − r_b) × √252',
    unit: 'Percent (%)',
    scope: 'Annualized',
    betterDirection: 'neutral',
    description: 'Volatility of daily active return differences versus benchmark.',
    limitations: 'High tracking error reflects divergence, not necessarily risk of loss.',
  },
  beta: {
    key: 'beta',
    name: 'Beta',
    formula: 'cov(r_s, r_b) / var(r_b)',
    unit: 'Ratio',
    scope: 'Daily returns',
    betterDirection: 'neutral',
    description: 'Linear sensitivity of strategy daily returns to benchmark daily returns.',
    limitations: 'Dynamic strategies have time-varying beta.',
  },
  alpha: {
    key: 'alpha',
    name: 'Jensen Alpha (ann.)',
    formula: '(mean(r_s) − β × mean(r_b)) × 252',
    unit: 'Percent (%)',
    scope: 'Annualized (Rf=0)',
    betterDirection: 'higher',
    description: 'Annualized CAPM intercept relative to the benchmark.',
    limitations: 'Sensitive to benchmark choice and estimation noise.',
  },
  var95: {
    key: 'var95',
    name: 'Historical VaR (95%)',
    formula: '5th percentile of daily returns',
    unit: 'Percent (%)',
    scope: 'Daily (negative = loss)',
    betterDirection: 'higher',
    description: 'Daily return threshold exceeded downward on 5% of historical sessions.',
    limitations: 'Does not measure severity beyond the 5th percentile.',
  },
  cvar95: {
    key: 'cvar95',
    name: 'Historical CVaR / ES (95%)',
    formula: 'mean(r_daily | r_daily ≤ VaR_95)',
    unit: 'Percent (%)',
    scope: 'Daily (negative = loss)',
    betterDirection: 'higher',
    description: 'Average daily return in the worst 5% of sessions (expected shortfall).',
    limitations: 'Depends on tail sample size.',
  },
  ulcerIndex: {
    key: 'ulcerIndex',
    name: 'Ulcer Index',
    formula: 'sqrt(mean((DD_t × 100)^2))',
    unit: 'Points',
    scope: 'Daily close-to-close',
    betterDirection: 'lower',
    description: 'Root-mean-square depth of percentage drawdowns across all sessions.',
    limitations: 'Reflects historical drawdown duration and depth combined.',
  },
  annualTurnover: {
    key: 'annualTurnover',
    name: 'Annual Turnover',
    formula: '(min(Buys, Sells) or 0.5 × TotalTraded) / AvgEquity / Years',
    unit: 'Multiple / %',
    scope: 'One-way annualized',
    betterDirection: 'lower',
    description: 'Estimated annualized one-way portfolio turnover (0.5 × gross traded value / average equity / years).',
    limitations: 'Excludes implicit market impact.',
  },
  profitFactor: {
    key: 'profitFactor',
    name: 'Profit Factor',
    formula: 'Σ(winning trade net PnL) / |Σ(losing trade net PnL)|',
    unit: 'Ratio',
    scope: 'Closed FIFO trades',
    betterDirection: 'higher',
    description: 'Ratio of gross winning trade dollars to gross losing trade dollars after fees.',
    limitations: 'Undefined if there are zero losing trades.',
  },
};

export function quantile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / arr.length;
}

export function sampleStd(arr: number[]): number | null {
  if (arr.length < 2) return null;
  const m = mean(arr);
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += Math.pow(arr[i] - m, 2);
  return Math.sqrt(s / (arr.length - 1));
}

export function computeDrawdownEpisodes(daily: DailyEquityPoint[]): DrawdownEpisode[] {
  const episodes: DrawdownEpisode[] = [];
  if (daily.length === 0) return episodes;

  let peakIdx = 0;
  let peakVal = daily[0].twrIndex;
  let inDd = false;
  let troughIdx = 0;
  let troughVal = peakVal;
  let epId = 1;

  for (let i = 1; i < daily.length; i++) {
    const val = daily[i].twrIndex;
    if (val >= peakVal) {
      if (inDd && troughVal < peakVal) {
        episodes.push({
          id: epId++,
          peakDate: daily[peakIdx].date,
          peakEquity: daily[peakIdx].equity,
          troughDate: daily[troughIdx].date,
          troughEquity: daily[troughIdx].equity,
          recoveryDate: daily[i].date,
          depth: troughVal / peakVal - 1,
          peakToTroughSessions: troughIdx - peakIdx,
          troughToRecoverySessions: i - troughIdx,
          totalUnderwaterSessions: i - peakIdx,
          recovered: true,
        });
      }
      peakIdx = i;
      peakVal = val;
      inDd = false;
      troughIdx = i;
      troughVal = val;
    } else {
      if (!inDd) {
        inDd = true;
        troughIdx = i;
        troughVal = val;
      } else if (val < troughVal) {
        troughIdx = i;
        troughVal = val;
      }
    }
  }

  if (inDd && troughVal < peakVal) {
    episodes.push({
      id: epId++,
      peakDate: daily[peakIdx].date,
      peakEquity: daily[peakIdx].equity,
      troughDate: daily[troughIdx].date,
      troughEquity: daily[troughIdx].equity,
      recoveryDate: null,
      depth: troughVal / peakVal - 1,
      peakToTroughSessions: troughIdx - peakIdx,
      troughToRecoverySessions: null,
      totalUnderwaterSessions: daily.length - 1 - peakIdx,
      recovered: false,
    });
  }

  return episodes.sort((a, b) => a.depth - b.depth);
}

export function computeAnnualAndMonthly(daily: DailyEquityPoint[]): {
  annual: AnnualReturnRow[];
  monthly: MonthlyReturnCell[];
} {
  if (daily.length === 0) return { annual: [], monthly: [] };

  const byYear = new Map<number, DailyEquityPoint[]>();
  const byMonth = new Map<string, DailyEquityPoint[]>();

  for (const pt of daily) {
    const y = Number(pt.date.slice(0, 4));
    const ym = pt.date.slice(0, 7);
    let ya = byYear.get(y);
    if (!ya) {
      ya = [];
      byYear.set(y, ya);
    }
    ya.push(pt);
    let ma = byMonth.get(ym);
    if (!ma) {
      ma = [];
      byMonth.set(ym, ma);
    }
    ma.push(pt);
  }

  const years = Array.from(byYear.keys()).sort((a, b) => a - b);
  const annual: AnnualReturnRow[] = [];
  let prevYearEndTwr = 1;
  let prevYearEndBenchTwr = 1;

  for (const y of years) {
    const pts = byYear.get(y)!;
    const end = pts[pts.length - 1];
    const startTwr = prevYearEndTwr;
    const startBenchTwr = prevYearEndBenchTwr;
    const sRet = end.twrIndex / startTwr - 1;
    const bRet = end.benchmarkTwrIndex / startBenchTwr - 1;

    let pk = startTwr;
    let mdd = 0;
    for (const p of pts) {
      if (p.twrIndex > pk) pk = p.twrIndex;
      const dd = p.twrIndex / pk - 1;
      if (dd < mdd) mdd = dd;
    }

    annual.push({
      year: y,
      strategyReturn: sRet,
      benchmarkReturn: bRet,
      diffPp: (sRet - bRet) * 100,
      strategyEndEquity: end.equity,
      benchmarkEndEquity: end.benchmarkEquity,
      maxDrawdown: mdd,
      partial: pts.length < 230,
      sessions: pts.length,
    });

    prevYearEndTwr = end.twrIndex;
    prevYearEndBenchTwr = end.benchmarkTwrIndex;
  }

  const months = Array.from(byMonth.keys()).sort();
  const monthly: MonthlyReturnCell[] = [];
  let prevMonthEndTwr = 1;
  let prevMonthEndBenchTwr = 1;

  for (const ym of months) {
    const pts = byMonth.get(ym)!;
    const end = pts[pts.length - 1];
    const sRet = end.twrIndex / prevMonthEndTwr - 1;
    const bRet = end.benchmarkTwrIndex / prevMonthEndBenchTwr - 1;
    monthly.push({
      year: Number(ym.slice(0, 4)),
      month: Number(ym.slice(5, 7)),
      period: ym,
      strategyReturn: sRet,
      benchmarkReturn: bRet,
      diffPp: (sRet - bRet) * 100,
      partial: pts.length < 15,
    });
    prevMonthEndTwr = end.twrIndex;
    prevMonthEndBenchTwr = end.benchmarkTwrIndex;
  }

  return { annual, monthly };
}

/**
 * Newton-Raphson XIRR for dated cash flows (negative = contribution, positive = withdrawal/terminal value).
 */
export function computeXirr(flows: Array<{ date: string; amount: number }>): number | null {
  if (flows.length < 2) return null;
  const hasNeg = flows.some((f) => f.amount < 0);
  const hasPos = flows.some((f) => f.amount > 0);
  if (!hasNeg || !hasPos) return null;
  const t0 = flows[0].date;
  const yrs = flows.map((f) => daysBetween(t0, f.date) / 365.25);
  if (yrs[yrs.length - 1] <= 0.01) return null;

  const npv = (r: number) =>
    flows.reduce((sum, f, i) => sum + f.amount / Math.pow(1 + r, yrs[i]), 0);
  const dnpv = (r: number) =>
    flows.reduce((sum, f, i) => sum - (yrs[i] * f.amount) / Math.pow(1 + r, yrs[i] + 1), 0);

  let rate = 0.08;
  for (let iter = 0; iter < 60; iter++) {
    const f = npv(rate);
    const df = dnpv(rate);
    if (Math.abs(df) < 1e-12) break;
    const next = rate - f / df;
    if (!Number.isFinite(next) || next <= -0.999 || next > 100) return null;
    if (Math.abs(next - rate) < 1e-7) return next;
    rate = next;
  }
  return Number.isFinite(rate) && Math.abs(npv(rate)) < 1 ? rate : null;
}

export function computeMetrics(
  daily: DailyEquityPoint[],
  orders: OrderRecord[],
  fills: FillRecord[],
  trades: TradeRecord[],
  annual: AnnualReturnRow[],
  monthly: MonthlyReturnCell[],
  drawdowns: DrawdownEpisode[],
  extras: {
    initialCapital: number;
    totalDividends: number;
    totalInterest: number;
    rebalanceCount: number;
  }
): MetricSummary {
  const empty: MetricSummary = {
    endingWealth: extras.initialCapital,
    cagr: null,
    benchmarkCagr: null,
    cagrDiffPp: null,
    maxDrawdown: 0,
    benchmarkMaxDrawdown: 0,
    sharpe: null,
    benchmarkSharpe: null,
    volatility: null,
    benchmarkVolatility: null,
    beginningWealth: extras.initialCapital,
    benchmarkEndingWealth: extras.initialCapital,
    totalDeposits: 0,
    totalWithdrawals: 0,
    netProfit: 0,
    totalReturn: 0,
    benchmarkTotalReturn: 0,
    twrTotalReturn: 0,
    xirr: null,
    arithmeticAnnualReturn: null,
    relativeWealthRatio: 1,
    excessWealth: 0,
    totalDividends: extras.totalDividends,
    totalFees: 0,
    totalInterest: extras.totalInterest,
    downsideDeviation: null,
    sortino: null,
    calmar: null,
    informationRatio: null,
    treynor: null,
    trackingError: null,
    beta: null,
    alpha: null,
    omega: null,
    upsideCapture: null,
    downsideCapture: null,
    correlation: null,
    skewness: null,
    excessKurtosis: null,
    var95: null,
    cvar95: null,
    ulcerIndex: null,
    longestUnderwaterSessions: 0,
    longestBelowRelPeakSessions: 0,
    sessions: 0,
    yearsElapsed: 0,
    rebalanceCount: extras.rebalanceCount,
    orderCount: orders.length,
    fillCount: fills.length,
    cappedFillCount: fills.filter((f) => f.wasCapped).length,
    rejectedOrderCount: orders.filter((o) => o.status === 'rejected').length,
    closedTradeCount: 0,
    winRate: null,
    profitFactor: null,
    expectancy: null,
    avgHoldingSessions: null,
    annualTurnover: null,
    avgExposure: 0,
    avgHoldings: 0,
    effectiveHoldings: null,
    maxConsecutiveWins: 0,
    maxConsecutiveLosses: 0,
    bestDay: null,
    worstDay: null,
    bestMonth: null,
    worstMonth: null,
    positiveMonthsPct: null,
    positiveYearsPct: null,
    worstRelativeYear: null,
  };

  if (daily.length === 0) return empty;

  const first = daily[0];
  const last = daily[daily.length - 1];
  const beginningWealth = extras.initialCapital;
  const endingWealth = last.equity;
  const benchmarkEndingWealth = last.benchmarkEquity;

  let totalDeposits = 0;
  let totalWithdrawals = 0;
  for (const d of daily) {
    if (d.externalFlow > 0) totalDeposits += d.externalFlow;
    else if (d.externalFlow < 0) totalWithdrawals += -d.externalFlow;
  }

  const netProfit = endingWealth - beginningWealth - totalDeposits + totalWithdrawals;
  const twrTotalReturn = last.twrIndex - 1;
  const benchmarkTotalReturn = last.benchmarkTwrIndex - 1;
  const totalReturn = beginningWealth > 0 ? endingWealth / beginningWealth - 1 : 0;

  const yearsElapsed = Math.max(0, yearsBetween(first.date, last.date));
  const cagr = yearsElapsed >= 0.08 && last.twrIndex > 0 ? Math.pow(last.twrIndex, 1 / yearsElapsed) - 1 : null;
  const benchmarkCagr =
    yearsElapsed >= 0.08 && last.benchmarkTwrIndex > 0
      ? Math.pow(last.benchmarkTwrIndex, 1 / yearsElapsed) - 1
      : null;
  const cagrDiffPp = cagr !== null && benchmarkCagr !== null ? (cagr - benchmarkCagr) * 100 : null;

  // Daily returns (skip day 0 if it's purely initialization with 0)
  const sRets = daily.slice(1).map((d) => d.dailyReturn);
  const bRets = daily.slice(1).map((d) => d.benchmarkReturn);
  const activeRets = sRets.map((r, i) => r - bRets[i]);

  const sMean = mean(sRets);
  const bMean = mean(bRets);
  const sSd = sampleStd(sRets);
  const bSd = sampleStd(bRets);
  const aSd = sampleStd(activeRets);

  const volatility = sSd !== null ? sSd * Math.sqrt(TRADING_DAYS_PER_YEAR) : null;
  const benchmarkVolatility = bSd !== null ? bSd * Math.sqrt(TRADING_DAYS_PER_YEAR) : null;
  const sharpe = sSd !== null && sSd > 1e-12 ? (sMean / sSd) * Math.sqrt(TRADING_DAYS_PER_YEAR) : null;
  const benchmarkSharpe = bSd !== null && bSd > 1e-12 ? (bMean / bSd) * Math.sqrt(TRADING_DAYS_PER_YEAR) : null;
  const arithmeticAnnualReturn = sRets.length > 0 ? sMean * TRADING_DAYS_PER_YEAR : null;

  const downsideSq = sRets.length > 0 ? mean(sRets.map((r) => Math.pow(Math.min(0, r), 2))) : 0;
  const downsideDeviation = sRets.length > 0 ? Math.sqrt(downsideSq) * Math.sqrt(TRADING_DAYS_PER_YEAR) : null;
  const sortino =
    downsideDeviation !== null && downsideDeviation > 1e-12 && arithmeticAnnualReturn !== null
      ? arithmeticAnnualReturn / downsideDeviation
      : null;

  let maxDrawdown = 0;
  let benchmarkMaxDrawdown = 0;
  let ddSqSum = 0;
  let relPeak = 0;
  let curBelowRel = 0;
  let longestBelowRelPeakSessions = 0;

  for (const d of daily) {
    if (d.drawdown < maxDrawdown) maxDrawdown = d.drawdown;
    if (d.benchmarkDrawdown < benchmarkMaxDrawdown) benchmarkMaxDrawdown = d.benchmarkDrawdown;
    ddSqSum += Math.pow(d.drawdown * 100, 2);
    const rel = d.benchmarkTwrIndex > 0 ? d.twrIndex / d.benchmarkTwrIndex : 1;
    if (rel >= relPeak) {
      relPeak = rel;
      curBelowRel = 0;
    } else {
      curBelowRel++;
      if (curBelowRel > longestBelowRelPeakSessions) longestBelowRelPeakSessions = curBelowRel;
    }
  }

  const ulcerIndex = Math.sqrt(ddSqSum / daily.length);
  const calmar = cagr !== null && Math.abs(maxDrawdown) > 1e-9 ? cagr / Math.abs(maxDrawdown) : null;
  const trackingError = aSd !== null ? aSd * Math.sqrt(TRADING_DAYS_PER_YEAR) : null;
  const informationRatio =
    aSd !== null && aSd > 1e-12 ? (mean(activeRets) / aSd) * Math.sqrt(TRADING_DAYS_PER_YEAR) : null;

  let beta: number | null = null;
  let correlation: number | null = null;
  let alpha: number | null = null;
  let treynor: number | null = null;

  if (sRets.length >= 2 && sSd !== null && bSd !== null) {
    let cov = 0;
    for (let i = 0; i < sRets.length; i++) cov += (sRets[i] - sMean) * (bRets[i] - bMean);
    cov /= sRets.length - 1;
    const bVar = bSd * bSd;
    if (bVar > 1e-14) {
      beta = cov / bVar;
      alpha = (sMean - beta * bMean) * TRADING_DAYS_PER_YEAR;
      if (Math.abs(beta) > 1e-9 && arithmeticAnnualReturn !== null) {
        treynor = arithmeticAnnualReturn / beta;
      }
    }
    if (sSd > 1e-14 && bSd > 1e-14) {
      correlation = cov / (sSd * bSd);
    }
  }

  // Omega ratio (threshold = 0)
  const posSum = sRets.reduce((a, r) => a + Math.max(0, r), 0);
  const negSum = sRets.reduce((a, r) => a + Math.max(0, -r), 0);
  const omega = negSum > 1e-12 ? posSum / negSum : null;

  // Up/down capture
  const upIdx = bRets.map((r, i) => (r > 0 ? i : -1)).filter((i) => i >= 0);
  const dnIdx = bRets.map((r, i) => (r < 0 ? i : -1)).filter((i) => i >= 0);
  const upsideCapture =
    upIdx.length > 0 ? mean(upIdx.map((i) => sRets[i])) / mean(upIdx.map((i) => bRets[i])) : null;
  const downsideCapture =
    dnIdx.length > 0 ? mean(dnIdx.map((i) => sRets[i])) / mean(dnIdx.map((i) => bRets[i])) : null;

  // Skewness & excess kurtosis
  let skewness: number | null = null;
  let excessKurtosis: number | null = null;
  if (sRets.length >= 4 && sSd !== null && sSd > 1e-12) {
    const m3 = mean(sRets.map((r) => Math.pow(r - sMean, 3)));
    const m4 = mean(sRets.map((r) => Math.pow(r - sMean, 4)));
    skewness = m3 / Math.pow(sSd, 3);
    excessKurtosis = m4 / Math.pow(sSd, 4) - 3;
  }

  // Historical VaR & CVaR 95%
  const sortedRets = [...sRets].sort((a, b) => a - b);
  const var95 = quantile(sortedRets, 0.05);
  const tail = var95 !== null ? sortedRets.filter((r) => r <= var95) : [];
  const cvar95 = tail.length > 0 ? mean(tail) : null;

  // Activity & turnover
  const totalFees = fills.reduce((a, f) => a + f.fee, 0);
  const grossTraded = fills.reduce((a, f) => a + f.grossValue, 0);
  const avgEquity = mean(daily.map((d) => d.equity));
  const annualTurnover =
    avgEquity > 0 && yearsElapsed >= 0.08 ? (0.5 * grossTraded) / avgEquity / yearsElapsed : null;

  const avgExposure = mean(daily.map((d) => d.exposure));
  const avgHoldings = mean(daily.map((d) => d.holdingsCount));
  const hhiVals = daily
    .filter((d) => d.positionsValue > 0)
    .map((d) => {
      const weights = Object.values(d.positions).map((p) => p.value / d.positionsValue);
      const hhi = weights.reduce((a, w) => a + w * w, 0);
      return hhi > 0 ? 1 / hhi : 0;
    });
  const effectiveHoldings = hhiVals.length > 0 ? mean(hhiVals) : null;

  // Closed trades stats
  const closed = trades.filter((t) => t.exitDate !== null);
  const winners = closed.filter((t) => t.netPnl > 0);
  const losers = closed.filter((t) => t.netPnl < 0);
  const winRate = closed.length > 0 ? winners.length / closed.length : null;
  const grossWin = winners.reduce((a, t) => a + t.netPnl, 0);
  const grossLoss = Math.abs(losers.reduce((a, t) => a + t.netPnl, 0));
  const profitFactor = grossLoss > 1e-9 ? grossWin / grossLoss : null;
  const expectancy = closed.length > 0 ? mean(closed.map((t) => t.netPnl)) : null;
  const avgHoldingSessions = closed.length > 0 ? mean(closed.map((t) => t.holdingSessions)) : null;

  let curW = 0;
  let curL = 0;
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  for (const t of closed) {
    if (t.netPnl > 0) {
      curW++;
      curL = 0;
      if (curW > maxConsecutiveWins) maxConsecutiveWins = curW;
    } else if (t.netPnl < 0) {
      curL++;
      curW = 0;
      if (curL > maxConsecutiveLosses) maxConsecutiveLosses = curL;
    }
  }

  let bestDay: { date: string; ret: number } | null = null;
  let worstDay: { date: string; ret: number } | null = null;
  for (let i = 1; i < daily.length; i++) {
    const r = daily[i].dailyReturn;
    if (!bestDay || r > bestDay.ret) bestDay = { date: daily[i].date, ret: r };
    if (!worstDay || r < worstDay.ret) worstDay = { date: daily[i].date, ret: r };
  }

  let bestMonth: { period: string; ret: number } | null = null;
  let worstMonth: { period: string; ret: number } | null = null;
  for (const m of monthly) {
    if (!bestMonth || m.strategyReturn > bestMonth.ret) bestMonth = { period: m.period, ret: m.strategyReturn };
    if (!worstMonth || m.strategyReturn < worstMonth.ret) worstMonth = { period: m.period, ret: m.strategyReturn };
  }

  const positiveMonthsPct =
    monthly.length > 0 ? monthly.filter((m) => m.strategyReturn > 0).length / monthly.length : null;
  const fullYears = annual.filter((a) => !a.partial);
  const yearPool = fullYears.length > 0 ? fullYears : annual;
  const positiveYearsPct =
    yearPool.length > 0 ? yearPool.filter((a) => a.strategyReturn > 0).length / yearPool.length : null;

  let worstRelativeYear: { year: number; diffPp: number } | null = null;
  for (const a of yearPool) {
    if (!worstRelativeYear || a.diffPp < worstRelativeYear.diffPp) {
      worstRelativeYear = { year: a.year, diffPp: a.diffPp };
    }
  }

  const longestUnderwaterSessions =
    drawdowns.length > 0 ? Math.max(...drawdowns.map((d) => d.totalUnderwaterSessions)) : 0;

  // XIRR cash flows
  const xirrFlows: Array<{ date: string; amount: number }> = [
    { date: first.date, amount: -beginningWealth },
  ];
  for (const d of daily) {
    if (Math.abs(d.externalFlow) > 1e-9) {
      xirrFlows.push({ date: d.date, amount: -d.externalFlow });
    }
  }
  xirrFlows.push({ date: last.date, amount: endingWealth });
  const xirr = computeXirr(xirrFlows);

  return {
    endingWealth,
    cagr,
    benchmarkCagr,
    cagrDiffPp,
    maxDrawdown,
    benchmarkMaxDrawdown,
    sharpe,
    benchmarkSharpe,
    volatility,
    benchmarkVolatility,
    beginningWealth,
    benchmarkEndingWealth,
    totalDeposits,
    totalWithdrawals,
    netProfit,
    totalReturn,
    benchmarkTotalReturn,
    twrTotalReturn,
    xirr,
    arithmeticAnnualReturn,
    relativeWealthRatio: benchmarkEndingWealth > 0 ? endingWealth / benchmarkEndingWealth : 1,
    excessWealth: endingWealth - benchmarkEndingWealth,
    totalDividends: extras.totalDividends,
    totalFees,
    totalInterest: extras.totalInterest,
    downsideDeviation,
    sortino,
    calmar,
    informationRatio,
    treynor,
    trackingError,
    beta,
    alpha,
    omega,
    upsideCapture,
    downsideCapture,
    correlation,
    skewness,
    excessKurtosis,
    var95,
    cvar95,
    ulcerIndex,
    longestUnderwaterSessions,
    longestBelowRelPeakSessions,
    sessions: daily.length,
    yearsElapsed,
    rebalanceCount: extras.rebalanceCount,
    orderCount: orders.length,
    fillCount: fills.length,
    cappedFillCount: fills.filter((f) => f.wasCapped).length,
    rejectedOrderCount: orders.filter((o) => o.status === 'rejected').length,
    closedTradeCount: closed.length,
    winRate,
    profitFactor,
    expectancy,
    avgHoldingSessions,
    annualTurnover,
    avgExposure,
    avgHoldings,
    effectiveHoldings,
    maxConsecutiveWins,
    maxConsecutiveLosses,
    bestDay,
    worstDay,
    bestMonth,
    worstMonth,
    positiveMonthsPct,
    positiveYearsPct,
    worstRelativeYear,
  };
}

/**
 * Pure helper for counting/evaluating complete rolling windows on monthly return series.
 * Section 23 exact test: 264 complete months -> 205 complete 60-month windows; 263 -> 204.
 */
export function computeRollingFromMonthlyReturns(
  months: Array<{ period: string; strategyReturn: number; benchmarkReturn: number }>,
  horizonMonths: number,
  stepMonths = 1
): RollingHorizonSummary {
  const label = horizonMonths < 12 ? `${horizonMonths}M` : `${horizonMonths / 12}Y`;
  const isAnnualized = horizonMonths >= 12;

  if (months.length < horizonMonths) {
    return {
      horizonMonths,
      label,
      available: false,
      reason: `Requires ${horizonMonths} complete months; only ${months.length} available.`,
      isAnnualized,
      totalWindows: 0,
      disjointCount: 0,
      firstStart: null,
      lastStart: null,
      winRate: null,
      lossRate: null,
      tieRate: null,
      absoluteLossRate: null,
      meanStrategy: null,
      medianStrategy: null,
      meanBenchmark: null,
      meanExcess: null,
      medianExcess: null,
      bestExcess: null,
      worstExcess: null,
      percentilesExcess: {},
      windows: [],
    };
  }

  const windows: RollingWindowRow[] = [];
  const step = Math.max(1, stepMonths);

  for (let i = 0; i <= months.length - horizonMonths; i += step) {
    let sCum = 1;
    let bCum = 1;
    let pk = 1;
    let mdd = 0;
    for (let j = i; j < i + horizonMonths; j++) {
      sCum *= 1 + months[j].strategyReturn;
      bCum *= 1 + months[j].benchmarkReturn;
      if (sCum > pk) pk = sCum;
      const dd = sCum / pk - 1;
      if (dd < mdd) mdd = dd;
    }
    const strategyCumulative = sCum - 1;
    const benchmarkCumulative = bCum - 1;
    const strategyReturn = isAnnualized ? Math.pow(sCum, 12 / horizonMonths) - 1 : strategyCumulative;
    const benchmarkReturn = isAnnualized ? Math.pow(bCum, 12 / horizonMonths) - 1 : benchmarkCumulative;
    const excessReturn = strategyReturn - benchmarkReturn;
    const tie = Math.abs(excessReturn) < 1e-10;
    windows.push({
      startDate: months[i].period,
      endDate: months[i + horizonMonths - 1].period,
      horizonMonths,
      strategyReturn,
      benchmarkReturn,
      strategyCumulative,
      benchmarkCumulative,
      excessReturn,
      excessWealthOn100k: (sCum - bCum) * 100000,
      won: !tie && excessReturn > 0,
      tie,
      maxDrawdown: mdd,
    });
  }

  const sVals = windows.map((w) => w.strategyReturn).sort((a, b) => a - b);
  const bVals = windows.map((w) => w.benchmarkReturn);
  const eVals = windows.map((w) => w.excessReturn).sort((a, b) => a - b);

  const wins = windows.filter((w) => w.won).length;
  const ties = windows.filter((w) => w.tie).length;
  const losses = windows.length - wins - ties;
  const absLosses = windows.filter((w) => w.strategyCumulative < 0).length;

  let best = windows[0];
  let worst = windows[0];
  for (const w of windows) {
    if (w.excessReturn > best.excessReturn) best = w;
    if (w.excessReturn < worst.excessReturn) worst = w;
  }

  const pctKeys = [1, 5, 10, 25, 50, 75, 90, 95, 99];
  const percentilesExcess: Record<string, number | null> = {};
  for (const p of pctKeys) {
    percentilesExcess[`p${p}`] = quantile(eVals, p / 100);
  }

  return {
    horizonMonths,
    label,
    available: true,
    isAnnualized,
    totalWindows: windows.length,
    disjointCount: Math.floor(months.length / horizonMonths),
    firstStart: windows[0].startDate,
    lastStart: windows[windows.length - 1].startDate,
    winRate: wins / windows.length,
    lossRate: losses / windows.length,
    tieRate: ties / windows.length,
    absoluteLossRate: absLosses / windows.length,
    meanStrategy: mean(sVals),
    medianStrategy: quantile(sVals, 0.5),
    meanBenchmark: mean(bVals),
    meanExcess: mean(eVals),
    medianExcess: quantile(eVals, 0.5),
    bestExcess: { date: best.startDate, value: best.excessReturn },
    worstExcess: { date: worst.startDate, value: worst.excessReturn },
    percentilesExcess,
    windows,
  };
}

export const STANDARD_ROLLING_HORIZONS = [1, 3, 6, 12, 24, 36, 60, 84, 120, 180, 240, 300, 360];

export function computeStandardRollingSuite(
  monthly: MonthlyReturnCell[],
  stepMonths = 1
): RollingHorizonSummary[] {
  const complete = monthly.filter((m) => !m.partial);
  return STANDARD_ROLLING_HORIZONS.map((h) => computeRollingFromMonthlyReturns(complete, h, stepMonths));
}
