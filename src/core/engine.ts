import {
  computeAnnualAndMonthly,
  computeDrawdownEpisodes,
  computeMetrics,
} from './analytics';
import { computeScheduleDates } from './calendar';
import {
  ACCOUNTING_TOLERANCE,
  ANALYTICS_VERSION,
  ENGINE_VERSION,
  HISTORICAL_POOL_END,
  HISTORICAL_POOL_START,
  REPORT_VERSION,
  SCHEMA_VERSION,
  UI_VERSION,
} from './constants';
import { evaluateIndicatorAt, formatIndicatorLabel } from './indicators';
import { getPitMemberSetOnDate, type PitMembershipFile } from './membership';
import { canonicalJson, makeId, syncHash } from './rng';
import { validateStrategyStructure } from './schemas';
import type {
  BacktestRun,
  CashLedgerEntry,
  DailyEquityPoint,
  Dataset,
  DecisionTrace,
  ExecutionPolicy,
  FillRecord,
  OHLCVBar,
  OrderRecord,
  RuleCondition,
  RuleConditionGroup,
  RunType,
  StrategyDefinition,
  SymbolDecisionTrace,
  TradeRecord,
} from './types';

interface PendingOrder {
  order: OrderRecord;
  targetFillIdx: number;
}

interface PendingDividend {
  symbol: string;
  exDate: string;
  payDate: string;
  shares: number;
  perShare: number;
  total: number;
}

interface PositionLot {
  shares: number;
  entryPrice: number;
  entryFeePerShare: number;
  entryDate: string;
  entrySignalDate: string;
  entryReason: string;
  entryOrderId: string;
  entrySessionIdx: number;
}

interface HoldingState {
  shares: number;
  totalCost: number;
  highSinceEntry: number;
  lastEntryIdx: number;
  lots: PositionLot[];
}

export interface RunBacktestOptions {
  runType?: RunType;
  parentRunId?: string | null;
  runName?: string;
  skipBenchmark?: boolean;
  externalBenchmarkDaily?: Array<{ date: string; equity: number; twrIndex: number; drawdown: number; dailyReturn: number }>;
  pitMembership?: PitMembershipFile;
  onProgress?: (pct: number, stage: string) => void;
  shouldCancel?: () => boolean;
}

function roundShares(val: number, policy: ExecutionPolicy): number {
  if (!policy.fractionalShares) return Math.floor(val + 1e-9);
  const factor = Math.pow(10, policy.sharePrecision);
  return Math.floor(val * factor + 1e-9) / factor;
}

function computeFee(grossValue: number, policy: ExecutionPolicy): number {
  if (grossValue <= 0) return 0;
  if (policy.feeMode === 'all_in_bps') {
    return (grossValue * policy.allInBpsPerSide) / 10000;
  }
  const bps = policy.spreadBps + policy.slippageBps;
  return policy.commissionPerTrade + (grossValue * bps) / 10000;
}

function effectiveBpsRate(policy: ExecutionPolicy): number {
  if (policy.feeMode === 'all_in_bps') return policy.allInBpsPerSide / 10000;
  return (policy.spreadBps + policy.slippageBps) / 10000;
}

function compareOp(
  left: number,
  op: RuleCondition['op'],
  right: number,
  right2?: number,
  prevLeft?: number | null,
  prevRight?: number | null
): boolean {
  switch (op) {
    case '>':
      return left > right;
    case '>=':
      return left >= right;
    case '<':
      return left < right;
    case '<=':
      return left <= right;
    case '==':
      return Math.abs(left - right) < 1e-10;
    case '!=':
      return Math.abs(left - right) >= 1e-10;
    case 'between':
      return right2 !== undefined ? left >= right && left <= right2 : left >= right;
    case 'crosses_above':
      return prevLeft != null && prevRight != null && prevLeft <= prevRight && left > right;
    case 'crosses_below':
      return prevLeft != null && prevRight != null && prevLeft >= prevRight && left < right;
    default:
      return false;
  }
}

export function computeStrategyCacheKey(strategy: StrategyDefinition, datasetFingerprint: string): string {
  // Excludes prose/name/tags/description/theme so cosmetic edits do not invalidate numerical replay
  const material = {
    engineVersion: ENGINE_VERSION,
    datasetFingerprint,
    workspace: strategy.workspace,
    universe: strategy.universe,
    benchmarkSymbol: strategy.benchmarkSymbol,
    defensiveSymbol: strategy.defensiveSymbol,
    schedule: strategy.schedule,
    ranking: strategy.ranking,
    entryFilter: strategy.entryFilter,
    exitFilter: strategy.exitFilter,
    regimeFilter: strategy.regimeFilter,
    portfolio: strategy.portfolio,
    risk: strategy.risk,
    cashFlows: strategy.cashFlows,
    dateRange: strategy.dateRange,
    execution: strategy.execution,
  };
  return syncHash(canonicalJson(material));
}

function expandExternalFlows(
  strategy: StrategyDefinition,
  evalDates: string[]
): Map<string, Array<{ amount: number; label: string }>> {
  const map = new Map<string, Array<{ amount: number; label: string }>>();
  if (!strategy.cashFlows || strategy.cashFlows.length === 0 || evalDates.length === 0) return map;

  const add = (date: string, amount: number, label: string) => {
    let arr = map.get(date);
    if (!arr) {
      arr = [];
      map.set(date, arr);
    }
    arr.push({ amount, label });
  };

  for (const cf of strategy.cashFlows) {
    if (!Number.isFinite(cf.amount) || cf.amount === 0) continue;
    const freq = cf.frequency ?? 'once';
    const label = cf.label || (cf.amount > 0 ? 'Scheduled deposit' : 'Scheduled withdrawal');
    if (freq === 'once') {
      if (cf.date) {
        // Place on exact date or next available eval date
        const target = evalDates.find((d) => d >= cf.date!);
        if (target) add(target, cf.amount, label);
      }
    } else {
      const s = cf.startDate ?? evalDates[0];
      const e = cf.endDate ?? evalDates[evalDates.length - 1];
      const scoped = evalDates.filter((d) => d >= s && d <= e);
      const sched = computeScheduleDates(scoped, freq, 'first_trading_day', 0);
      for (const d of sched) add(d, cf.amount, label);
    }
  }
  return map;
}

/**
 * Core deterministic backtest engine.
 * Single production implementation used for Practice, Research, Controls, and Audit Engine Checks.
 * Never switches logic based on fixture identity.
 */
export function runBacktest(
  strategy: StrategyDefinition,
  dataset: Dataset,
  options: RunBacktestOptions = {}
): BacktestRun {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const runId = makeId('run');
  const warnings: string[] = [];

  const structErrors = validateStrategyStructure(strategy);
  if (structErrors.length > 0) {
    throw new Error(`Invalid strategy configuration: ${structErrors.join(' ')}`);
  }

  // Enforce Section 09 historical research pool boundary BEFORE engine loop
  const enforceHistoricalBoundary = strategy.workspace === 'research';
  const requestedStart = strategy.dateRange.start || dataset.meta.startDate;
  const requestedEnd = strategy.dateRange.end || dataset.meta.endDate;

  let effectiveEnd = requestedEnd;
  if (enforceHistoricalBoundary && effectiveEnd > HISTORICAL_POOL_END) {
    effectiveEnd = HISTORICAL_POOL_END;
    warnings.push(
      `End date clipped to historical research pool boundary (${HISTORICAL_POOL_END}). Protected dates (${HISTORICAL_POOL_END} onward) are excluded.`
    );
  }
  if (enforceHistoricalBoundary && requestedStart < HISTORICAL_POOL_START) {
    warnings.push(
      `Dates prior to ${HISTORICAL_POOL_START} are permitted for warm-up only; evaluation starts at ${HISTORICAL_POOL_START}.`
    );
  }
  const effectiveStart =
    enforceHistoricalBoundary && requestedStart < HISTORICAL_POOL_START
      ? HISTORICAL_POOL_START
      : requestedStart;

  // Build filtered bar maps (strictly stripping any protected dates if research workspace)
  const requiredSymbols = new Set<string>([
    ...strategy.universe,
    ...(strategy.benchmarkSymbol ? [strategy.benchmarkSymbol] : []),
    ...(strategy.defensiveSymbol && strategy.defensiveSymbol !== 'CASH' ? [strategy.defensiveSymbol] : []),
  ]);
  for (const cond of [
    ...strategy.entryFilter.conditions,
    ...strategy.exitFilter.conditions,
    ...strategy.regimeFilter.conditions,
  ]) {
    if (cond.left.symbol) requiredSymbols.add(cond.left.symbol);
    if (cond.rightIndicator?.symbol) requiredSymbols.add(cond.rightIndicator.symbol);
  }

  const symbolBars = new Map<string, OHLCVBar[]>();
  const symbolDateToIdx = new Map<string, Map<string, number>>();
  const dateSet = new Set<string>();

  for (const sym of requiredSymbols) {
    const inst = dataset.instruments[sym];
    if (!inst) {
      if (strategy.universe.includes(sym)) {
        warnings.push(`Instrument ${sym} is missing from dataset "${dataset.meta.name}".`);
      }
      continue;
    }
    const cleanBars = inst.bars
      .filter((b) => {
        if (enforceHistoricalBoundary && b.date > HISTORICAL_POOL_END) return false;
        if (b.date > effectiveEnd) return false;
        if (enforceHistoricalBoundary && b.availableAt && b.availableAt.slice(0, 10) > HISTORICAL_POOL_END) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    symbolBars.set(sym, cleanBars);
    const idxMap = new Map<string, number>();
    for (let i = 0; i < cleanBars.length; i++) {
      idxMap.set(cleanBars[i].date, i);
      dateSet.add(cleanBars[i].date);
    }
    symbolDateToIdx.set(sym, idxMap);
  }

  const allDates = Array.from(dateSet).sort();
  if (allDates.length === 0) {
    throw new Error('No eligible trading sessions available for the selected strategy and date range.');
  }

  const evalStartIdx = allDates.findIndex((d) => d >= effectiveStart);
  if (evalStartIdx < 0) {
    throw new Error(`No trading sessions found on or after ${effectiveStart}.`);
  }
  const evalDates = allDates.slice(evalStartIdx);
  const warmupSessions = evalStartIdx;

  // Aligned benchmark closes for beta/correlation indicators
  const benchBars = symbolBars.get(strategy.benchmarkSymbol) ?? [];
  const benchDateToIdx = symbolDateToIdx.get(strategy.benchmarkSymbol) ?? new Map<string, number>();

  const evalConditionGroup = (
    group: RuleConditionGroup,
    defaultSymbol: string,
    date: string,
    indicatorBag: Record<string, number | null>,
    reasons: string[]
  ): { passed: boolean; missingData: boolean } => {
    const active = group.conditions.filter((c) => c.enabled);
    if (active.length === 0) return { passed: true, missingData: false };

    const results: boolean[] = [];
    let anyMissing = false;

    for (const cond of active) {
      const lSym = cond.left.symbol ?? defaultSymbol;
      const lBars = symbolBars.get(lSym);
      const lIdx = symbolDateToIdx.get(lSym)?.get(date);
      if (!lBars || lIdx === undefined) {
        anyMissing = true;
        results.push(false);
        reasons.push(`${formatIndicatorLabel(cond.left)} unavailable (missing bar)`);
        continue;
      }

      let benchAligned: (number | null)[] | undefined;
      if (cond.left.id === 'beta' || cond.left.id === 'correlation') {
        benchAligned = lBars.map((b) => {
          const bi = benchDateToIdx.get(b.date);
          return bi !== undefined ? benchBars[bi].close : null;
        });
      }

      const lVal = evaluateIndicatorAt(lBars, lIdx, cond.left, benchAligned);
      const lLabel = formatIndicatorLabel(cond.left);
      indicatorBag[lLabel] = lVal;

      let rVal: number | null = null;
      let rLabel = '';
      if (cond.rightType === 'constant') {
        rVal = cond.rightValue ?? 0;
        rLabel = cond.left.id.includes('return') ? `${(rVal * 100).toFixed(2)}%` : String(rVal);
      } else if (cond.rightIndicator) {
        const rSym = cond.rightIndicator.symbol ?? defaultSymbol;
        const rBars = symbolBars.get(rSym);
        const rIdx = symbolDateToIdx.get(rSym)?.get(date);
        rLabel = formatIndicatorLabel(cond.rightIndicator);
        if (rBars && rIdx !== undefined) {
          rVal = evaluateIndicatorAt(rBars, rIdx, cond.rightIndicator);
        }
        indicatorBag[rLabel] = rVal;
      }

      if (lVal === null || rVal === null) {
        anyMissing = true;
        results.push(false);
        reasons.push(`${lLabel} insufficient warm-up`);
        continue;
      }

      let prevL: number | null = null;
      let prevR: number | null = null;
      if (cond.op === 'crosses_above' || cond.op === 'crosses_below') {
        if (lIdx > 0) prevL = evaluateIndicatorAt(lBars, lIdx - 1, cond.left);
        if (cond.rightType === 'constant') prevR = rVal;
        else if (cond.rightIndicator) {
          const rSym = cond.rightIndicator.symbol ?? defaultSymbol;
          const rBars = symbolBars.get(rSym);
          const rIdx = symbolDateToIdx.get(rSym)?.get(date);
          if (rBars && rIdx !== undefined && rIdx > 0) {
            prevR = evaluateIndicatorAt(rBars, rIdx - 1, cond.rightIndicator);
          }
        }
      }

      const ok = compareOp(lVal, cond.op, rVal, cond.rightValue2, prevL, prevR);
      results.push(ok);
      if (!ok) {
        const fmtL = cond.left.id.includes('return') ? `${(lVal * 100).toFixed(2)}%` : lVal.toFixed(3);
        reasons.push(`Failed ${lLabel} (${fmtL}) ${cond.op} ${rLabel}`);
      }
    }

    let combined = group.combinator === 'AND' ? results.every(Boolean) : results.some(Boolean);
    if (group.not) combined = !combined;
    return { passed: combined, missingData: anyMissing };
  };

  // Run independent buy-and-hold benchmark via exact same policy (Section 11 & 22F)
  let benchmarkMap = new Map<string, { equity: number; twrIndex: number; drawdown: number; dailyReturn: number }>();
  if (options.externalBenchmarkDaily) {
    for (const pt of options.externalBenchmarkDaily) {
      benchmarkMap.set(pt.date, pt);
    }
  } else if (!options.skipBenchmark && strategy.benchmarkSymbol && symbolBars.has(strategy.benchmarkSymbol)) {
    const benchStrategy: StrategyDefinition = {
      ...strategy,
      id: `${strategy.id}_bench`,
      name: `Benchmark (${strategy.benchmarkSymbol})`,
      universe: [strategy.benchmarkSymbol],
      defensiveSymbol: 'CASH',
      schedule: {
        frequency: 'daily',
        anchor: 'last_trading_day',
        offsetDays: 0,
        rebalanceMode: 'signal_only',
        bandPct: 0,
        minHoldSessions: 0,
      },
      ranking: { enabled: false, indicator: { id: 'price_return', lookback: 1 }, direction: 'desc', tieBreaker: 'alphabetical' },
      entryFilter: { id: 'b_e', combinator: 'AND', conditions: [] },
      exitFilter: { id: 'b_x', combinator: 'AND', conditions: [] },
      regimeFilter: { id: 'b_r', combinator: 'AND', conditions: [] },
      rulesTree: [],
      portfolio: {
        ...strategy.portfolio,
        maxHoldings: 1,
        minHoldings: 1,
        weighting: 'equal',
        otherwiseAction: 'cash',
      },
      risk: {
        stopLossPct: null,
        trailingStopPct: null,
        takeProfitPct: null,
        maxDrawdownCashPct: null,
        cooldownSessions: 0,
      },
    };
    const benchRun = runBacktest(benchStrategy, dataset, { skipBenchmark: true, runType: 'control' });
    for (const pt of benchRun.daily) {
      benchmarkMap.set(pt.date, {
        equity: pt.equity,
        twrIndex: pt.twrIndex,
        drawdown: pt.drawdown,
        dailyReturn: pt.dailyReturn,
      });
    }
  }

  // Rebalance schedule over evalDates
  const scheduleDates = computeScheduleDates(
    evalDates,
    strategy.schedule.frequency,
    strategy.schedule.anchor,
    strategy.schedule.offsetDays
  );

  // External cash flows
  const flowsByDate = expandExternalFlows(strategy, evalDates);

  // Portfolio state
  const policy = strategy.execution;
  let cash = policy.initialCapital;
  const holdings = new Map<string, HoldingState>();
  const lastKnownClose = new Map<string, number>();
  const cooldownUntilIdx = new Map<string, number>();
  const pendingOrders: PendingOrder[] = [];
  const pendingDividends: PendingDividend[] = [];

  const orders: OrderRecord[] = [];
  const fills: FillRecord[] = [];
  const trades: TradeRecord[] = [];
  const ledger: CashLedgerEntry[] = [];
  const decisions: DecisionTrace[] = [];
  const daily: DailyEquityPoint[] = [];

  let orderSeq = 1;
  let fillSeq = 1;
  let tradeSeq = 1;
  let ledgerSeq = 1;
  let rebalanceCount = 0;
  let totalDividends = 0;
  let totalInterest = 0;

  let twrIndex = 1;
  let peakTwr = 1;
  let prevCloseEquity = policy.initialCapital;
  let maxAbsDiscrepancy = 0;
  let firstFailureDate: string | null = null;
  let needsDividendReinvest = false;

  const totalReceivables = () => pendingDividends.reduce((a, d) => a + d.total, 0);

  const pushLedger = (
    date: string,
    type: CashLedgerEntry['type'],
    amount: number,
    note: string,
    symbol?: string
  ) => {
    ledger.push({
      id: `led_${ledgerSeq++}`,
      date,
      type,
      symbol,
      amount,
      balanceAfter: cash,
      receivableAfter: totalReceivables(),
      note,
    });
  };

  pushLedger(evalDates[0], 'initial', policy.initialCapital, 'Initial starting capital');

  // Pre-seed lastKnownClose from warmup
  for (const sym of requiredSymbols) {
    const bars = symbolBars.get(sym);
    if (!bars) continue;
    for (let i = bars.length - 1; i >= 0; i--) {
      if (bars[i].date < evalDates[0]) {
        lastKnownClose.set(sym, bars[i].close);
        break;
      }
    }
  }

  // Main chronological simulation loop
  for (let i = 0; i < evalDates.length; i++) {
    if (options.shouldCancel?.()) {
      throw new Error('CANCELLED');
    }
    if (options.onProgress && i % 250 === 0) {
      options.onProgress(Math.round((i / evalDates.length) * 85), `Simulating ${evalDates[i]}`);
    }

    const date = evalDates[i];
    const dayWarnings: string[] = [];

    // 1. Pre-open corporate actions: Splits & Dividend Ex-Date entitlements
    for (const [sym, h] of holdings.entries()) {
      const inst = dataset.instruments[sym];
      if (!inst || h.shares <= 0) continue;

      // Apply split adjustments only to raw unadjusted series so split-adjusted feeds are never double-adjusted.
      const applySplits =
        dataset.meta.adjustmentConvention !== 'split_adjusted' &&
        dataset.meta.adjustmentConvention !== 'total_return_adjusted';
      if (applySplits) {
        for (const sp of inst.splits) {
          if (sp.exDate === date && sp.ratio > 0) {
            const oldShares = h.shares;
            h.shares *= sp.ratio;
            for (const lot of h.lots) {
              lot.shares *= sp.ratio;
              lot.entryPrice /= sp.ratio;
              lot.entryFeePerShare /= sp.ratio;
            }
            h.highSinceEntry /= sp.ratio;
            // Adjust pending orders on same symbol
            for (const po of pendingOrders) {
              if (po.order.symbol === sym) {
                po.order.requestedShares *= sp.ratio;
                po.order.referencePrice /= sp.ratio;
              }
            }
            pushLedger(
              date,
              'split_memo',
              0,
              `${sp.ratio}:1 split applied (${oldShares} → ${h.shares} shares; no cash change)`,
              sym
            );
          }
        }
      }

      if (dataset.meta.adjustmentConvention !== 'total_return_adjusted') {
        for (const div of inst.dividends) {
          if (div.exDate === date && div.amount > 0) {
            const entitlement = h.shares * div.amount;
            pendingDividends.push({
              symbol: sym,
              exDate: div.exDate,
              payDate: div.payDate,
              shares: h.shares,
              perShare: div.amount,
              total: entitlement,
            });
            totalDividends += entitlement;
            pushLedger(
              date,
              'dividend_entitlement',
              entitlement,
              `Dividend receivable: ${h.shares.toFixed(4)} sh × $${div.amount.toFixed(4)} (pay ${div.payDate})`,
              sym
            );
          }
        }
      }
    }

    // 2. Dividend payments converting receivable -> cash once
    for (let dIdx = pendingDividends.length - 1; dIdx >= 0; dIdx--) {
      const pd = pendingDividends[dIdx];
      if (pd.payDate <= date) {
        pendingDividends.splice(dIdx, 1);
        cash += pd.total;
        pushLedger(
          date,
          'dividend_payment',
          pd.total,
          `Dividend paid (ex ${pd.exDate}): receivable converted to cash`,
          pd.symbol
        );
        if (policy.dividendPolicy === 'reinvest_after_payment') {
          needsDividendReinvest = true;
        }
      }
    }

    // 3. Idle cash yield (simple ACT/365 daily accrual if > 0)
    if (policy.idleCashAnnualYieldPct > 0 && cash > 0 && i > 0) {
      const interest = cash * (policy.idleCashAnnualYieldPct / 100 / 252);
      cash += interest;
      totalInterest += interest;
      pushLedger(date, 'interest', interest, `Idle cash yield (${policy.idleCashAnnualYieldPct}% p.a.)`);
    }

    // 4. External cash flows at start of session
    let dayExternalFlow = 0;
    const dayFlows = flowsByDate.get(date);
    if (dayFlows) {
      for (const fl of dayFlows) {
        if (fl.amount < 0 && cash + fl.amount < 0) {
          dayWarnings.push(`Withdrawal shortfall on ${date}: requested $${(-fl.amount).toFixed(2)}, cash $${cash.toFixed(2)}.`);
          const actual = -cash;
          cash = 0;
          dayExternalFlow += actual;
          pushLedger(date, 'withdrawal', actual, `${fl.label} (capped to available cash)`);
        } else {
          cash += fl.amount;
          dayExternalFlow += fl.amount;
          pushLedger(date, fl.amount > 0 ? 'deposit' : 'withdrawal', fl.amount, fl.label);
        }
      }
    }

    // Helper to execute due orders at open or close
    const executeDueOrders = (phase: 'next_open' | 'next_close') => {
      if (policy.timing !== phase) return;
      const dueIdx: number[] = [];
      for (let p = 0; p < pendingOrders.length; p++) {
        if (pendingOrders[p].targetFillIdx === i) dueIdx.push(p);
      }
      if (dueIdx.length === 0) return;

      // Extract due orders; process SELLs before BUYs so proceeds settle for buying
      const due = dueIdx
        .reverse()
        .map((idx) => pendingOrders.splice(idx, 1)[0])
        .sort((a, b) => {
          if (a.order.side === b.order.side) return a.order.symbol.localeCompare(b.order.symbol);
          return a.order.side === 'SELL' ? -1 : 1;
        });

      for (const po of due) {
        const ord = po.order;
        const bars = symbolBars.get(ord.symbol);
        const bIdx = symbolDateToIdx.get(ord.symbol)?.get(date);
        const bar = bars && bIdx !== undefined ? bars[bIdx] : undefined;

        if (!bar || bar.suspended || bar.stale) {
          ord.status = 'rejected';
          ord.statusNote = !bar ? 'No tradable bar on fill date' : bar.suspended ? 'Suspended' : 'Stale mark (untradable)';
          dayWarnings.push(`Order ${ord.id} (${ord.symbol}) rejected on ${date}: ${ord.statusNote}.`);
          continue;
        }

        const fillPrice = phase === 'next_open' ? bar.open : bar.close;
        if (!Number.isFinite(fillPrice) || fillPrice <= 0) {
          ord.status = 'rejected';
          ord.statusNote = 'Invalid execution price';
          continue;
        }

        const gapPct = ord.referencePrice > 0 ? fillPrice / ord.referencePrice - 1 : 0;

        if (ord.side === 'SELL') {
          const h = holdings.get(ord.symbol);
          if (!h || h.shares <= 1e-10) {
            ord.status = 'rejected';
            ord.statusNote = 'No shares held to sell';
            continue;
          }
          const sellShares = Math.min(h.shares, ord.requestedShares);
          const gross = sellShares * fillPrice;
          const fee = computeFee(gross, policy);
          const net = gross - fee;

          cash += net;
          // FIFO lot closing
          let rem = sellShares;
          let removedCost = 0;
          const feePerShare = sellShares > 0 ? fee / sellShares : 0;
          while (rem > 1e-10 && h.lots.length > 0) {
            const lot = h.lots[0];
            const take = Math.min(rem, lot.shares);
            const entryGross = take * lot.entryPrice;
            const exitGross = take * fillPrice;
            const entryFee = take * lot.entryFeePerShare;
            const exitFee = take * feePerShare;
            const netPnl = exitGross - entryGross - entryFee - exitFee;
            trades.push({
              id: `trd_${tradeSeq++}`,
              symbol: ord.symbol,
              entryDate: lot.entryDate,
              exitDate: date,
              entrySignalDate: lot.entrySignalDate,
              exitSignalDate: ord.signalDate,
              entryPrice: lot.entryPrice,
              exitPrice: fillPrice,
              shares: take,
              entryFee,
              exitFee,
              grossPnl: exitGross - entryGross,
              netPnl,
              returnPct: entryGross + entryFee > 0 ? netPnl / (entryGross + entryFee) : 0,
              holdingSessions: Math.max(0, i - lot.entrySessionIdx),
              entryReason: lot.entryReason,
              exitReason: ord.reason,
              entryOrderId: lot.entryOrderId,
              exitOrderId: ord.id,
            });
            removedCost += entryGross + entryFee;
            lot.shares -= take;
            rem -= take;
            if (lot.shares <= 1e-10) h.lots.shift();
          }

          h.shares -= sellShares;
          h.totalCost = Math.max(0, h.totalCost - removedCost);
          if (h.shares <= 1e-9) holdings.delete(ord.symbol);

          ord.status = Math.abs(sellShares - ord.requestedShares) > 1e-6 ? 'partial' : 'filled';
          fills.push({
            id: `fil_${fillSeq++}`,
            orderId: ord.id,
            date,
            signalDate: ord.signalDate,
            symbol: ord.symbol,
            side: 'SELL',
            shares: sellShares,
            price: fillPrice,
            grossValue: gross,
            fee,
            netValue: net,
            wasCapped: false,
            gapPct,
            reason: ord.reason,
          });
          pushLedger(date, 'sell', gross, `Sell ${sellShares.toFixed(policy.fractionalShares ? 4 : 0)} ${ord.symbol} @ $${fillPrice.toFixed(2)}`, ord.symbol);
          if (fee > 0) pushLedger(date, 'fee', -fee, `Fee on sell ${ord.symbol}`, ord.symbol);
        } else {
          // BUY
          const reqShares = roundShares(ord.requestedShares, policy);
          if (reqShares <= 0) {
            ord.status = 'rejected';
            ord.statusNote = 'Rounded share quantity is zero';
            continue;
          }
          const reqGross = reqShares * fillPrice;
          const reqFee = computeFee(reqGross, policy);
          let fillShares = reqShares;
          let wasCapped = false;

          if (reqGross + reqFee > cash + 1e-9) {
            if (policy.insufficientCashPolicy === 'reject') {
              ord.status = 'rejected';
              ord.statusNote = `Insufficient cash (need $${(reqGross + reqFee).toFixed(2)}, have $${cash.toFixed(2)})`;
              dayWarnings.push(`Buy ${ord.symbol} rejected on ${date}: insufficient cash.`);
              continue;
            }
            // Cap to affordable quantity including fees (explicit modeling assumption)
            const fixedComm = policy.feeMode === 'components' ? policy.commissionPerTrade : 0;
            const availForNotional = Math.max(0, cash - fixedComm);
            const rate = effectiveBpsRate(policy);
            const maxShares = availForNotional / (fillPrice * (1 + rate));
            fillShares = roundShares(maxShares, policy);
            // Safety loop against tiny rounding overflow
            while (fillShares > 0 && fillShares * fillPrice + computeFee(fillShares * fillPrice, policy) > cash + 1e-9) {
              const step = policy.fractionalShares ? Math.pow(10, -policy.sharePrecision) : 1;
              fillShares = Math.max(0, fillShares - step);
            }
            wasCapped = true;
            if (fillShares <= 0) {
              ord.status = 'rejected';
              ord.statusNote = 'Insufficient cash after gap/fee affordability cap';
              continue;
            }
          }

          const gross = fillShares * fillPrice;
          const fee = computeFee(gross, policy);
          const totalOut = gross + fee;
          if (gross < policy.minTradeValue && !wasCapped) {
            ord.status = 'rejected';
            ord.statusNote = `Below minimum trade value ($${policy.minTradeValue})`;
            continue;
          }

          cash = Math.max(0, cash - totalOut);
          let h = holdings.get(ord.symbol);
          if (!h) {
            h = { shares: 0, totalCost: 0, highSinceEntry: fillPrice, lastEntryIdx: i, lots: [] };
            holdings.set(ord.symbol, h);
          }
          h.shares += fillShares;
          h.totalCost += totalOut;
          if (fillPrice > h.highSinceEntry) h.highSinceEntry = fillPrice;
          h.lastEntryIdx = i;
          h.lots.push({
            shares: fillShares,
            entryPrice: fillPrice,
            entryFeePerShare: fillShares > 0 ? fee / fillShares : 0,
            entryDate: date,
            entrySignalDate: ord.signalDate,
            entryReason: ord.reason,
            entryOrderId: ord.id,
            entrySessionIdx: i,
          });

          ord.status = wasCapped ? 'capped' : 'filled';
          if (wasCapped) {
            ord.statusNote = `Affordability cap: requested ${reqShares}, filled ${fillShares} @ $${fillPrice.toFixed(2)} (gap ${(gapPct * 100).toFixed(2)}%)`;
          }
          fills.push({
            id: `fil_${fillSeq++}`,
            orderId: ord.id,
            date,
            signalDate: ord.signalDate,
            symbol: ord.symbol,
            side: 'BUY',
            shares: fillShares,
            price: fillPrice,
            grossValue: gross,
            fee,
            netValue: totalOut,
            wasCapped,
            gapPct,
            reason: ord.reason,
          });
          pushLedger(date, 'buy', -gross, `Buy ${fillShares.toFixed(policy.fractionalShares ? 4 : 0)} ${ord.symbol} @ $${fillPrice.toFixed(2)}`, ord.symbol);
          if (fee > 0) pushLedger(date, 'fee', -fee, `Fee on buy ${ord.symbol}`, ord.symbol);
        }
      }
    };

    // Execute open orders
    executeDueOrders('next_open');

    // Update last known close prices for today
    for (const sym of requiredSymbols) {
      const bars = symbolBars.get(sym);
      const bIdx = symbolDateToIdx.get(sym)?.get(date);
      if (bars && bIdx !== undefined) {
        lastKnownClose.set(sym, bars[bIdx].close);
      }
    }

    // Execute close orders if policy timing is next_close
    executeDueOrders('next_close');

    // 5. Mark-to-market end-of-day valuation
    let positionsValue = 0;
    const posSnap: DailyEquityPoint['positions'] = {};
    for (const [sym, h] of holdings.entries()) {
      if (h.shares <= 1e-10) continue;
      const price = lastKnownClose.get(sym) ?? 0;
      const val = h.shares * price;
      positionsValue += val;
      if (price > h.highSinceEntry) h.highSinceEntry = price;
      posSnap[sym] = {
        shares: h.shares,
        price,
        value: val,
        avgCost: h.shares > 0 ? h.totalCost / h.shares : 0,
      };
    }

    const receivables = totalReceivables();
    const liabilities = 0;
    const equity = cash + positionsValue + receivables - liabilities;

    // Accounting identity check
    const recomputed = cash + Object.values(posSnap).reduce((a, p) => a + p.value, 0) + receivables - liabilities;
    const disc = Math.abs(equity - recomputed);
    if (disc > maxAbsDiscrepancy) maxAbsDiscrepancy = disc;
    if (disc > ACCOUNTING_TOLERANCE && !firstFailureDate) firstFailureDate = date;

    // Daily TWR return isolating external cash flow (added at start of session)
    const startBase = prevCloseEquity + dayExternalFlow;
    const dailyReturn = i === 0
      ? (policy.initialCapital + dayExternalFlow > 0 ? equity / (policy.initialCapital + dayExternalFlow) - 1 : 0)
      : startBase > 1e-9
      ? equity / startBase - 1
      : 0;

    if (i > 0 || Math.abs(dailyReturn) > 0) {
      twrIndex *= 1 + dailyReturn;
    }
    if (twrIndex > peakTwr) peakTwr = twrIndex;
    const drawdown = peakTwr > 0 ? twrIndex / peakTwr - 1 : 0;

    const bPt = benchmarkMap.get(date);
    daily.push({
      date,
      equity,
      cash,
      positionsValue,
      receivables,
      liabilities,
      drawdown,
      benchmarkEquity: bPt ? bPt.equity : equity,
      benchmarkDrawdown: bPt ? bPt.drawdown : drawdown,
      dailyReturn,
      benchmarkReturn: bPt ? bPt.dailyReturn : dailyReturn,
      twrIndex,
      benchmarkTwrIndex: bPt ? bPt.twrIndex : twrIndex,
      externalFlow: dayExternalFlow,
      exposure: equity > 1e-9 ? positionsValue / equity : 0,
      holdingsCount: Object.keys(posSnap).length,
      positions: posSnap,
    });

    prevCloseEquity = equity;

    // 6. Post-close risk stops (evaluated daily on close, fill at next open)
    const nextFillIdx = i + 1 + policy.delaySessions;
    const nextFillDate = nextFillIdx < evalDates.length ? evalDates[nextFillIdx] : null;
    const stopTriggeredSymbols = new Set<string>();

    if (nextFillDate && (strategy.risk.stopLossPct || strategy.risk.trailingStopPct || strategy.risk.takeProfitPct)) {
      for (const [sym, h] of holdings.entries()) {
        const price = lastKnownClose.get(sym);
        if (!price || h.shares <= 1e-10) continue;
        const avgCost = h.totalCost / h.shares;
        const pnlPct = avgCost > 0 ? (price / avgCost - 1) * 100 : 0;
        const ddFromHigh = h.highSinceEntry > 0 ? (price / h.highSinceEntry - 1) * 100 : 0;
        let reason: string | null = null;
        if (strategy.risk.stopLossPct !== null && pnlPct <= -Math.abs(strategy.risk.stopLossPct)) {
          reason = `Stop-loss triggered (${pnlPct.toFixed(2)}% ≤ -${strategy.risk.stopLossPct}%)`;
        } else if (strategy.risk.trailingStopPct !== null && ddFromHigh <= -Math.abs(strategy.risk.trailingStopPct)) {
          reason = `Trailing stop triggered (${ddFromHigh.toFixed(2)}% ≤ -${strategy.risk.trailingStopPct}%)`;
        } else if (strategy.risk.takeProfitPct !== null && pnlPct >= Math.abs(strategy.risk.takeProfitPct)) {
          reason = `Take-profit triggered (+${pnlPct.toFixed(2)}% ≥ +${strategy.risk.takeProfitPct}%)`;
        }
        if (reason) {
          stopTriggeredSymbols.add(sym);
          if (strategy.risk.cooldownSessions > 0) {
            cooldownUntilIdx.set(sym, i + strategy.risk.cooldownSessions);
          }
          const ord: OrderRecord = {
            id: `ord_${orderSeq++}`,
            signalDate: date,
            submitDate: date,
            targetFillDate: nextFillDate,
            symbol: sym,
            side: 'SELL',
            requestedShares: h.shares,
            referencePrice: price,
            estimatedNotional: h.shares * price,
            reason,
            status: 'filled',
          };
          orders.push(ord);
          pendingOrders.push({ order: ord, targetFillIdx: nextFillIdx });
        }
      }
    }

    // 7. Post-close scheduled decision (cannot fill at same close!)
    const isScheduled = scheduleDates.has(date) || needsDividendReinvest;
    const hasPendingBuy = pendingOrders.some((p) => p.order.side === 'BUY');

    if (isScheduled && nextFillDate && !hasPendingBuy) {
      const triggeredByDiv = needsDividendReinvest && !scheduleDates.has(date);
      needsDividendReinvest = false;

      // Evaluate portfolio-level regime filter
      const regimeReasons: string[] = [];
      const regimeIndicators: Record<string, number | null> = {};
      let regimePassed = true;
      if (strategy.regimeFilter.conditions.some((c) => c.enabled)) {
        const res = evalConditionGroup(
          strategy.regimeFilter,
          strategy.benchmarkSymbol || strategy.universe[0],
          date,
          regimeIndicators,
          regimeReasons
        );
        regimePassed = res.passed;
      }

      // Max drawdown cash switch
      if (
        strategy.risk.maxDrawdownCashPct !== null &&
        Math.abs(drawdown) * 100 >= Math.abs(strategy.risk.maxDrawdownCashPct)
      ) {
        regimePassed = false;
        regimeReasons.push(`Portfolio drawdown ${(drawdown * 100).toFixed(2)}% breached limit`);
      }

      const candidates: SymbolDecisionTrace[] = [];
      const pitMemberSet =
        strategy.pitMembership?.enabled && options.pitMembership
          ? getPitMemberSetOnDate(options.pitMembership, strategy.pitMembership.index, date)
          : null;

      if (regimePassed) {
        for (const sym of strategy.universe) {
          const inst = dataset.instruments[sym];
          const bars = symbolBars.get(sym);
          const bIdx = symbolDateToIdx.get(sym)?.get(date);
          const bar = bars && bIdx !== undefined ? bars[bIdx] : undefined;
          const priorVal = posSnap[sym]?.value ?? 0;
          const priorWeight = equity > 0 ? priorVal / equity : 0;
          const indBag: Record<string, number | null> = {};
          const reasons: string[] = [];

          if (pitMemberSet && !pitMemberSet.has(sym.toUpperCase())) {
            candidates.push({
              symbol: sym,
              tradable: false,
              closePrice: bar?.close ?? null,
              rankValue: null,
              rank: null,
              passedFilter: false,
              filterReasons: [`Not a ${strategy.pitMembership!.index} member on ${date}`],
              selected: false,
              targetWeight: 0,
              priorWeight,
              outcome: 'excluded_data',
              explanation: `Excluded: not a point-in-time member of ${strategy.pitMembership!.index} on ${date}.`,
              indicators: indBag,
            });
            continue;
          }

          if (!inst || !inst.tradable || !bars || bIdx === undefined || !bar || bar.stale || bar.suspended) {
            candidates.push({
              symbol: sym,
              tradable: false,
              closePrice: bar?.close ?? null,
              rankValue: null,
              rank: null,
              passedFilter: false,
              filterReasons: ['Unavailable or untradable on decision date'],
              selected: false,
              targetWeight: 0,
              priorWeight,
              outcome: 'excluded_data',
              explanation: 'Excluded: no valid tradable bar on decision date.',
              indicators: indBag,
            });
            continue;
          }

          if (stopTriggeredSymbols.has(sym) || (cooldownUntilIdx.get(sym) ?? -1) > i) {
            candidates.push({
              symbol: sym,
              tradable: true,
              closePrice: bar.close,
              rankValue: null,
              rank: null,
              passedFilter: false,
              filterReasons: ['In post-stop cooldown'],
              selected: false,
              targetWeight: 0,
              priorWeight,
              outcome: 'excluded_cooldown',
              explanation: 'Excluded: symbol is in post-stop cooldown.',
              indicators: indBag,
            });
            continue;
          }

          // Entry / eligibility filter
          const entryRes = evalConditionGroup(strategy.entryFilter, sym, date, indBag, reasons);

          // Optional exit filter if currently held
          const currentlyHeld = priorWeight > 1e-6;
          if (currentlyHeld && strategy.exitFilter.conditions.some((c) => c.enabled)) {
            const exitReasons: string[] = [];
            const exitRes = evalConditionGroup(strategy.exitFilter, sym, date, indBag, exitReasons);
            if (exitRes.passed) {
              entryRes.passed = false;
              reasons.push('Exit condition triggered');
            }
          }

          // Ranking indicator
          let rankValue: number | null = null;
          if (strategy.ranking.enabled) {
            let benchAligned: (number | null)[] | undefined;
            if (strategy.ranking.indicator.id === 'beta' || strategy.ranking.indicator.id === 'correlation') {
              benchAligned = bars.map((b) => {
                const bi = benchDateToIdx.get(b.date);
                return bi !== undefined ? benchBars[bi].close : null;
              });
            }
            rankValue = evaluateIndicatorAt(bars, bIdx!, strategy.ranking.indicator, benchAligned);
            indBag[formatIndicatorLabel(strategy.ranking.indicator)] = rankValue;
            if (rankValue === null) {
              reasons.push(`Ranking metric ${formatIndicatorLabel(strategy.ranking.indicator)} needs warm-up`);
            }
          }

          const passed = entryRes.passed && (!strategy.ranking.enabled || rankValue !== null);
          candidates.push({
            symbol: sym,
            tradable: true,
            closePrice: bar.close,
            rankValue,
            rank: null,
            passedFilter: passed,
            filterReasons: reasons,
            selected: false,
            targetWeight: 0,
            priorWeight,
            outcome: passed ? 'not_selected' : 'excluded_filter',
            explanation: passed ? 'Passed eligibility filter.' : `Excluded: ${reasons.join('; ') || 'filter not met'}.`,
            indicators: indBag,
          });
        }
      }

      // Rank eligible candidates
      const eligible = candidates.filter((c) => c.passedFilter);
      if (strategy.ranking.enabled) {
        eligible.sort((a, b) => {
          const av = a.rankValue ?? -Infinity;
          const bv = b.rankValue ?? -Infinity;
          if (Math.abs(av - bv) > 1e-12) {
            return strategy.ranking.direction === 'desc' ? bv - av : av - bv;
          }
          if (strategy.ranking.tieBreaker === 'reverse_alphabetical') {
            return b.symbol.localeCompare(a.symbol);
          }
          if (strategy.ranking.tieBreaker === 'prior_weight' && Math.abs(b.priorWeight - a.priorWeight) > 1e-9) {
            return b.priorWeight - a.priorWeight;
          }
          return a.symbol.localeCompare(b.symbol);
        });
        eligible.forEach((c, idx) => {
          c.rank = idx + 1;
        });
      } else {
        eligible.forEach((c, idx) => {
          c.rank = idx + 1;
        });
      }

      // Select top maxHoldings
      const selected = regimePassed ? eligible.slice(0, strategy.portfolio.maxHoldings) : [];
      const selectedSet = new Set(selected.map((c) => c.symbol));
      for (const c of eligible) {
        if (selectedSet.has(c.symbol)) {
          c.selected = true;
        } else {
          c.outcome = 'excluded_rank';
          c.explanation = `Passed filter (rank #${c.rank}), outside top ${strategy.portfolio.maxHoldings}.`;
        }
      }

      // Compute target weights
      const investableFraction = Math.max(0, 1 - policy.cashReservePct / 100);
      const targetWeights = new Map<string, number>();

      if (selected.length > 0 && selected.length >= strategy.portfolio.minHoldings) {
        const rawWeights: number[] = selected.map((c, idx) => {
          switch (strategy.portfolio.weighting) {
            case 'custom':
              return Math.max(0, strategy.portfolio.customWeights[c.symbol] ?? 0);
            case 'rank':
              return selected.length - idx;
            case 'momentum':
              return Math.max(0.0001, c.rankValue ?? 0);
            case 'inverse_vol': {
              const bars = symbolBars.get(c.symbol);
              const bIdx = symbolDateToIdx.get(c.symbol)?.get(date);
              const vol =
                bars && bIdx !== undefined
                  ? evaluateIndicatorAt(bars, bIdx, { id: 'volatility', lookback: strategy.portfolio.volLookback })
                  : null;
              return vol && vol > 0.005 ? 1 / vol : 1;
            }
            case 'equal':
            default:
              return 1;
          }
        });

        if (strategy.portfolio.weighting === 'custom') {
          const sum = rawWeights.reduce((a, b) => a + b, 0);
          selected.forEach((c, idx) => {
            const w = sum > 0 ? Math.min(rawWeights[idx] / 100, strategy.portfolio.maxWeightPct / 100) : 0;
            targetWeights.set(c.symbol, w);
          });
        } else {
          const sum = rawWeights.reduce((a, b) => a + b, 0);
          let assigned = 0;
          selected.forEach((c, idx) => {
            const w = sum > 0 ? Math.min((rawWeights[idx] / sum) * investableFraction, strategy.portfolio.maxWeightPct / 100) : 0;
            targetWeights.set(c.symbol, w);
            assigned += w;
          });
          // Re-normalize if no cap binding or keep excess in cash if capped
          if (assigned > investableFraction && assigned > 0) {
            for (const [k, v] of targetWeights.entries()) targetWeights.set(k, (v / assigned) * investableFraction);
          }
        }
      } else if (
        strategy.portfolio.otherwiseAction === 'defensive' &&
        strategy.defensiveSymbol &&
        strategy.defensiveSymbol !== 'CASH' &&
        symbolDateToIdx.get(strategy.defensiveSymbol)?.has(date)
      ) {
        targetWeights.set(strategy.defensiveSymbol, investableFraction);
      }

      // Generate orders comparing current holdings vs target weights
      const allTouched = new Set<string>([...holdings.keys(), ...targetWeights.keys()]);
      const createdOrderIds: string[] = [];
      let anyOrder = false;

      // For signal_only mode, skip if membership didn't change and no new dividend reinvest
      for (const sym of allTouched) {
        if (stopTriggeredSymbols.has(sym)) continue;
        const h = holdings.get(sym);
        const curShares = h ? h.shares : 0;
        const refPrice = lastKnownClose.get(sym);
        if (!refPrice || refPrice <= 0) continue;

        const targetW = targetWeights.get(sym) ?? 0;
        const curW = equity > 0 ? (curShares * refPrice) / equity : 0;

        if (
          strategy.schedule.rebalanceMode === 'signal_only' &&
          !triggeredByDiv &&
          ((curShares > 0 && targetW > 0) || (curShares === 0 && targetW === 0))
        ) {
          continue;
        }
        if (
          strategy.schedule.rebalanceMode === 'band' &&
          curShares > 0 &&
          targetW > 0 &&
          Math.abs(curW - targetW) * 100 < strategy.schedule.bandPct
        ) {
          continue;
        }

        // Minimum hold session guard for exits
        if (
          targetW === 0 &&
          h &&
          strategy.schedule.minHoldSessions > 0 &&
          i - h.lastEntryIdx < strategy.schedule.minHoldSessions
        ) {
          continue;
        }

        const cand = candidates.find((c) => c.symbol === sym);

        if (targetW === 0 && curShares > 0) {
          const reason = cand
            ? cand.explanation
            : !regimePassed
            ? `Regime exit: ${regimeReasons.join('; ')}`
            : 'Exited position (0% target weight)';
          const ord: OrderRecord = {
            id: `ord_${orderSeq++}`,
            signalDate: date,
            submitDate: date,
            targetFillDate: nextFillDate,
            symbol: sym,
            side: 'SELL',
            requestedShares: curShares,
            referencePrice: refPrice,
            estimatedNotional: curShares * refPrice,
            reason,
            status: 'filled',
          };
          orders.push(ord);
          pendingOrders.push({ order: ord, targetFillIdx: nextFillIdx });
          createdOrderIds.push(ord.id);
          anyOrder = true;
          if (cand) {
            cand.outcome = 'sell';
            cand.targetWeight = 0;
          }
        } else if (targetW > 0) {
          const targetDollars = equity * targetW;
          let targetShares = targetDollars / refPrice;
          if (!policy.fractionalShares) {
            if (strategy.portfolio.wholeShareSizingMode === 'floor_cash_over_close' && curShares === 0 && targetW >= 0.99) {
              targetShares = Math.floor(cash / refPrice);
            } else {
              targetShares = Math.floor(targetDollars / refPrice);
            }
          } else {
            targetShares = roundShares(targetShares, policy);
          }

          const deltaShares = targetShares - curShares;
          const deltaDollars = Math.abs(deltaShares) * refPrice;
          if (Math.abs(deltaShares) <= 1e-8 || (deltaDollars < policy.minTradeValue && curShares > 0)) {
            if (cand) {
              cand.outcome = 'hold';
              cand.targetWeight = targetW;
              cand.explanation = `Held at ${(targetW * 100).toFixed(1)}% target weight (rank #${cand.rank ?? '—'}).`;
            }
            continue;
          }

          const side: 'BUY' | 'SELL' = deltaShares > 0 ? 'BUY' : 'SELL';
          const reason =
            curShares === 0
              ? cand
                ? `Selected rank #${cand.rank ?? '—'} (score ${cand.rankValue !== null ? cand.rankValue.toFixed(4) : '—'}), target ${(targetW * 100).toFixed(1)}%`
                : triggeredByDiv
                ? 'Dividend reinvestment allocation'
                : `Defensive allocation ${(targetW * 100).toFixed(1)}%`
              : `Rebalance ${(curW * 100).toFixed(1)}% → ${(targetW * 100).toFixed(1)}%`;

          const ord: OrderRecord = {
            id: `ord_${orderSeq++}`,
            signalDate: date,
            submitDate: date,
            targetFillDate: nextFillDate,
            symbol: sym,
            side,
            requestedShares: Math.abs(deltaShares),
            referencePrice: refPrice,
            estimatedNotional: Math.abs(deltaShares) * refPrice,
            reason,
            status: 'filled',
          };
          orders.push(ord);
          pendingOrders.push({ order: ord, targetFillIdx: nextFillIdx });
          createdOrderIds.push(ord.id);
          anyOrder = true;
          if (cand) {
            cand.outcome = curShares === 0 ? 'buy' : 'rebalance';
            cand.targetWeight = targetW;
            cand.explanation = reason;
          }
        }
      }

      if (anyOrder) rebalanceCount++;

      // Record decision trace (for daily strategies keep traces when orders happen or on month-end or <= 200 days)
      const keepTrace =
        strategy.schedule.frequency !== 'daily' ||
        evalDates.length <= 200 ||
        anyOrder ||
        i === 0 ||
        i === evalDates.length - 1 ||
        date.slice(0, 7) !== (evalDates[i + 1]?.slice(0, 7) ?? '');

      if (keepTrace && !options.skipBenchmark) {
        const assignedSum = Array.from(targetWeights.values()).reduce((a, b) => a + b, 0);
        decisions.push({
          date,
          nextFillDate,
          isRebalanceDate: scheduleDates.has(date),
          regimePassed,
          regimeNote: regimePassed ? 'Regime filter passed' : regimeReasons.join('; '),
          portfolioEquity: equity,
          cashBefore: cash,
          targetCashWeight: Math.max(0, 1 - assignedSum),
          candidates,
          ordersGenerated: createdOrderIds,
          warnings: dayWarnings,
        });
      }
    }

    if (dayWarnings.length > 0 && warnings.length < 100) {
      warnings.push(...dayWarnings);
    }
  }

  // Record remaining open lots as open TradeRecords
  const lastDate = evalDates[evalDates.length - 1];
  for (const [sym, h] of holdings.entries()) {
    const lastPrice = lastKnownClose.get(sym) ?? 0;
    for (const lot of h.lots) {
      if (lot.shares <= 1e-10) continue;
      const entryGross = lot.shares * lot.entryPrice;
      const curGross = lot.shares * lastPrice;
      const entryFee = lot.shares * lot.entryFeePerShare;
      const netPnl = curGross - entryGross - entryFee;
      trades.push({
        id: `trd_${tradeSeq++}`,
        symbol: sym,
        entryDate: lot.entryDate,
        exitDate: null,
        entrySignalDate: lot.entrySignalDate,
        exitSignalDate: null,
        entryPrice: lot.entryPrice,
        exitPrice: null,
        shares: lot.shares,
        entryFee,
        exitFee: 0,
        grossPnl: curGross - entryGross,
        netPnl,
        returnPct: entryGross + entryFee > 0 ? netPnl / (entryGross + entryFee) : 0,
        holdingSessions: evalDates.length - 1 - lot.entrySessionIdx,
        entryReason: lot.entryReason,
        exitReason: 'Open at end of run',
        entryOrderId: lot.entryOrderId,
        exitOrderId: null,
      });
    }
  }

  options.onProgress?.(92, 'Computing analytics');

  const drawdowns = computeDrawdownEpisodes(daily);
  const { annual, monthly } = computeAnnualAndMonthly(daily);
  const metrics = computeMetrics(daily, orders, fills, trades, annual, monthly, drawdowns, {
    initialCapital: policy.initialCapital,
    totalDividends,
    totalInterest,
    rebalanceCount,
  });

  const elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
  const cacheKey = computeStrategyCacheKey(strategy, dataset.meta.fingerprint);
  const resultFingerprint = syncHash(
    `${cacheKey}:${daily.length}:${daily[daily.length - 1].equity.toFixed(6)}:${fills.length}:${metrics.maxDrawdown.toFixed(8)}`
  );

  const accounting = {
    passed: maxAbsDiscrepancy <= ACCOUNTING_TOLERANCE,
    maxAbsDiscrepancy,
    checkedDays: daily.length,
    firstFailureDate,
    notes:
      maxAbsDiscrepancy <= ACCOUNTING_TOLERANCE
        ? [`Verified Equity = Cash + Positions + Receivables − Liabilities across ${daily.length} sessions (max diff $${maxAbsDiscrepancy.toExponential(2)}).`]
        : [`Accounting discrepancy of $${maxAbsDiscrepancy.toFixed(6)} detected on ${firstFailureDate}.`],
  };

  options.onProgress?.(100, 'Complete');

  return {
    id: runId,
    name: options.runName ?? `${strategy.name} (${effectiveStart.slice(0, 4)}–${lastDate.slice(0, 4)})`,
    notes: '',
    tags: [...strategy.tags],
    favorite: false,
    archived: false,
    status: 'completed',
    provenance: {
      runId,
      parentRunId: options.parentRunId ?? null,
      familyId: strategy.familyId,
      runType: options.runType ?? (strategy.workspace === 'practice' ? 'practice' : 'original'),
      workspace: strategy.workspace,
      strategyId: strategy.id,
      strategyName: strategy.name,
      strategyVersion: strategy.version,
      datasetId: dataset.meta.id,
      datasetFingerprint: dataset.meta.fingerprint,
      datasetVersion: dataset.meta.snapshotVersion,
      synthetic: dataset.meta.synthetic,
      cacheKey,
      resultFingerprint,
      createdAt: new Date().toISOString(),
      elapsedMs,
      timezone: dataset.meta.timezone,
      calendar: dataset.meta.calendar,
      engineVersion: ENGINE_VERSION,
      analyticsVersion: ANALYTICS_VERSION,
      schemaVersion: SCHEMA_VERSION,
      uiVersion: UI_VERSION,
      reportVersion: REPORT_VERSION,
      seed: dataset.meta.seed,
      startDate: evalDates[0],
      endDate: lastDate,
      requestedStartDate: requestedStart,
      requestedEndDate: requestedEnd,
      warmupSessions,
    },
    strategySnapshot: JSON.parse(JSON.stringify(strategy)),
    daily,
    orders,
    fills,
    trades,
    ledger,
    decisions,
    drawdowns,
    metrics,
    annual,
    monthly,
    accounting,
    warnings,
  };
}
