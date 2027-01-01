import { EXECUTION_PROFILES } from './constants';
import { fmtCurrency } from './format';
import { formatIndicatorLabel } from './indicators';
import { describeCondition } from './parser';
import type { BacktestRun, RuleConditionGroup } from './types';

export interface RunSpecField {
  label: string;
  value: string;
}

export interface RunSpecCategory {
  id: string;
  category: string;
  fields: RunSpecField[];
}

export interface ComparisonMatrixRow {
  label: string;
  values: string[];
  differs: boolean;
}

export interface ComparisonMatrixCategory {
  id: string;
  category: string;
  rows: ComparisonMatrixRow[];
  diffCount: number;
}

function summarizeGroup(group: RuleConditionGroup | undefined): string {
  if (!group) return 'None';
  const active = group.conditions.filter((c) => c.enabled);
  if (active.length === 0) return 'None';
  const joiner = ` ${group.combinator} `;
  return active.map((c) => describeCondition(c)).join(joiner);
}

function formatFrequency(freq: string, anchor: string, offsetDays: number): string {
  const f = freq.charAt(0).toUpperCase() + freq.slice(1);
  const a = anchor.replace(/_/g, ' ');
  return offsetDays ? `${f} · ${a} (${offsetDays > 0 ? '+' : ''}${offsetDays}d)` : `${f} · ${a}`;
}

function formatWeighting(run: BacktestRun): string {
  const p = run.strategySnapshot.portfolio;
  if (p.weighting === 'equal') return 'Equal weight';
  if (p.weighting === 'inverse_vol') return `Inverse volatility (${p.volLookback}d)`;
  if (p.weighting === 'rank') return 'Rank weighted';
  if (p.weighting === 'momentum') return 'Momentum weighted';
  if (p.weighting === 'custom') {
    const entries = Object.entries(p.customWeights)
      .filter(([, w]) => w > 0)
      .map(([sym, w]) => `${sym} ${w}%`);
    return entries.length > 0 ? `Custom (${entries.join(', ')})` : 'Custom';
  }
  return p.weighting;
}

function formatFeeSummary(run: BacktestRun): string {
  const ex = run.strategySnapshot.execution;
  if (ex.feeMode === 'all_in_bps') return `${ex.allInBpsPerSide} bp all-in / side`;
  return `$${ex.commissionPerTrade} + ${ex.spreadBps}bp spread + ${ex.slippageBps}bp slip`;
}

function formatTiming(run: BacktestRun): string {
  const ex = run.strategySnapshot.execution;
  const base = ex.timing === 'next_open' ? 'Next open' : 'Next close';
  return ex.delaySessions > 0 ? `${base} (+${ex.delaySessions} session delay)` : base;
}

function formatPitLabel(run: BacktestRun): string {
  const pit = run.strategySnapshot.pitMembership;
  if (!pit?.enabled) return 'Static universe list';
  if (pit.index === 'DJIA') return 'Dow Jones 30 (PIT)';
  if (pit.index === 'SP500') return 'S&P 500 (PIT)';
  return 'Nasdaq-100 (PIT)';
}

/**
 * Concise 1-line rule signature displayed directly on run chips and chart tooltips
 * so runs with similar names are immediately distinguishable even before hovering.
 */
export function getRunQuickTag(run: BacktestRun): string {
  const s = run.strategySnapshot;
  const parts: string[] = [];
  parts.push(`Top ${s.portfolio.maxHoldings}`);
  if (s.ranking.enabled) {
    const dir = s.ranking.direction === 'asc' ? '↑' : '↓';
    parts.push(`${formatIndicatorLabel(s.ranking.indicator)}${dir}`);
  } else {
    parts.push('No rank');
  }
  parts.push(s.schedule.frequency.charAt(0).toUpperCase() + s.schedule.frequency.slice(1));
  if (s.portfolio.otherwiseAction === 'defensive' && s.defensiveSymbol && s.defensiveSymbol !== 'CASH') {
    parts.push(s.defensiveSymbol);
  }
  if (s.risk.trailingStopPct !== null) parts.push(`${s.risk.trailingStopPct}% TSL`);
  else if (s.risk.stopLossPct !== null) parts.push(`${s.risk.stopLossPct}% SL`);
  parts.push(s.execution.feeMode === 'all_in_bps' ? `${s.execution.allInBpsPerSide}bp` : 'comp. fee');
  return parts.join(' · ');
}

/**
 * Full 8-category breakdown of every rule, asset, filter, risk control, execution assumption,
 * and dataset provenance used by a saved backtest run.
 */
export function buildRunProfile(run: BacktestRun): RunSpecCategory[] {
  const s = run.strategySnapshot;
  const ex = s.execution;
  const r = s.risk;
  const p = s.portfolio;
  const profileLabel = EXECUTION_PROFILES[ex.profileId]?.label ?? ex.profileId;

  const stops: string[] = [];
  if (r.stopLossPct !== null) stops.push(`Stop-loss ${r.stopLossPct}%`);
  if (r.trailingStopPct !== null) stops.push(`Trailing stop ${r.trailingStopPct}%`);
  if (r.takeProfitPct !== null) stops.push(`Take-profit ${r.takeProfitPct}%`);
  if (r.maxDrawdownCashPct !== null) stops.push(`DD-to-cash ${r.maxDrawdownCashPct}%`);

  return [
    {
      id: 'universe',
      category: 'Universe & Assets',
      fields: [
        {
          label: 'Universe Tickers',
          value: s.universe.length > 0 ? `${s.universe.length}: ${s.universe.join(', ')}` : 'Empty',
        },
        { label: 'Benchmark', value: s.benchmarkSymbol || '—' },
        { label: 'Defensive Fallback', value: s.defensiveSymbol || 'CASH' },
        { label: 'Membership Gate', value: formatPitLabel(run) },
      ],
    },
    {
      id: 'schedule',
      category: 'Schedule & Timing',
      fields: [
        { label: 'Rebalance Schedule', value: formatFrequency(s.schedule.frequency, s.schedule.anchor, s.schedule.offsetDays) },
        {
          label: 'Rebalance Mode',
          value: s.schedule.rebalanceMode === 'band' ? `Band (${s.schedule.bandPct}%)` : s.schedule.rebalanceMode.replace('_', ' '),
        },
        { label: 'Fill Timing', value: formatTiming(run) },
        { label: 'Min Hold Sessions', value: s.schedule.minHoldSessions > 0 ? `${s.schedule.minHoldSessions} sessions` : 'None' },
      ],
    },
    {
      id: 'ranking',
      category: 'Ranking & Signals',
      fields: [
        {
          label: 'Ranking Indicator',
          value: s.ranking.enabled ? formatIndicatorLabel(s.ranking.indicator) : 'Disabled',
        },
        {
          label: 'Sort Direction',
          value: s.ranking.enabled ? (s.ranking.direction === 'desc' ? 'Highest first' : 'Lowest first') : '—',
        },
        { label: 'Tie Breaker', value: s.ranking.enabled ? s.ranking.tieBreaker.replace('_', ' ') : '—' },
        { label: 'Entry Filters', value: summarizeGroup(s.entryFilter) },
      ],
    },
    {
      id: 'filters',
      category: 'Exit & Regime Gates',
      fields: [
        { label: 'Exit Filters', value: summarizeGroup(s.exitFilter) },
        { label: 'Regime Gate', value: summarizeGroup(s.regimeFilter) },
      ],
    },
    {
      id: 'portfolio',
      category: 'Portfolio & Sizing',
      fields: [
        { label: 'Max Holdings', value: `Top ${p.maxHoldings}${p.minHoldings > 0 ? ` (min ${p.minHoldings})` : ''}` },
        { label: 'Weighting Method', value: formatWeighting(run) },
        { label: 'Position Bounds', value: `${p.minWeightPct}% – ${p.maxWeightPct}%` },
        {
          label: 'Otherwise Action',
          value: p.otherwiseAction === 'defensive' ? `Defensive (${s.defensiveSymbol || 'CASH'})` : 'Hold cash',
        },
        { label: 'Rank Buffer', value: p.bufferRank > 0 ? `${p.bufferRank} ranks` : 'None' },
      ],
    },
    {
      id: 'risk',
      category: 'Risk Controls',
      fields: [
        { label: 'Active Stops', value: stops.length > 0 ? stops.join(' · ') : 'None' },
        { label: 'Cooldown', value: r.cooldownSessions > 0 ? `${r.cooldownSessions} sessions` : 'None' },
        { label: 'Cash Reserve', value: ex.cashReservePct > 0 ? `${ex.cashReservePct}%` : '0%' },
      ],
    },
    {
      id: 'execution',
      category: 'Execution & Costs',
      fields: [
        { label: 'Execution Profile', value: profileLabel },
        { label: 'Initial Capital', value: fmtCurrency(ex.initialCapital, { decimals: 0 }) },
        { label: 'Transaction Costs', value: formatFeeSummary(run) },
        { label: 'Share Sizing', value: ex.fractionalShares ? `Fractional (${ex.sharePrecision} dp)` : 'Whole shares' },
        { label: 'Idle Cash Yield', value: ex.idleCashAnnualYieldPct > 0 ? `${ex.idleCashAnnualYieldPct}% / yr` : '0%' },
        { label: 'Dividend Policy', value: ex.dividendPolicy === 'reinvest_after_payment' ? 'Reinvest on pay date' : 'Hold as cash' },
      ],
    },
    {
      id: 'provenance',
      category: 'Data & Provenance',
      fields: [
        { label: 'Date Range', value: `${run.provenance.startDate} → ${run.provenance.endDate}` },
        { label: 'Dataset', value: run.provenance.datasetId },
        { label: 'Strategy Version', value: `${s.name} (v${s.version})` },
        { label: 'Engine / FP', value: `${run.provenance.engineVersion} · ${run.provenance.datasetFingerprint.slice(0, 8)}` },
        { label: 'Accounting Check', value: run.accounting.passed ? 'Passed' : 'Failed' },
      ],
    },
  ];
}

/**
 * Aligns 1–4 selected runs into a categorized side-by-side configuration matrix
 * and flags every field where at least two selected runs differ.
 */
export function buildComparisonMatrix(runs: BacktestRun[]): ComparisonMatrixCategory[] {
  if (runs.length === 0) return [];
  const profiles = runs.map((r) => buildRunProfile(r));
  const template = profiles[0];

  return template.map((cat, catIdx) => {
    const rows: ComparisonMatrixRow[] = cat.fields.map((field, fieldIdx) => {
      const values = profiles.map((prof) => prof[catIdx]?.fields[fieldIdx]?.value ?? '—');
      const differs = runs.length >= 2 && new Set(values).size > 1;
      return { label: field.label, values, differs };
    });
    return {
      id: cat.id,
      category: cat.category,
      rows,
      diffCount: rows.filter((r) => r.differs).length,
    };
  });
}

export function escapeTooltipHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
