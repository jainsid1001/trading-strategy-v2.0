import { formatIndicatorLabel } from './indicators';
import type {
  ExecutionTiming,
  ParsedEnglishResult,
  ScheduleAnchor,
  ScheduleFrequency,
  StrategyDefinition,
  TieBreaker,
  WeightingMethod,
} from './types';

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
};

function parseSmallNumber(token: string): number | null {
  const clean = token.toLowerCase().trim();
  if (WORD_NUMBERS[clean] !== undefined) return WORD_NUMBERS[clean];
  const n = Number(clean);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Deterministic local English-to-StrategySchema parser.
 * Handles the full Practice example plus common momentum, trend, weighting, and schedule variations.
 * Never executes arbitrary expressions or calls an external model.
 */
export function parseEnglishStrategy(text: string, base: StrategyDefinition): ParsedEnglishResult {
  const recognized: Array<{ clause: string; mappedTo: string }> = [];
  const unanswered: string[] = [];
  const conflicts: string[] = [];
  const unsupported: string[] = [];
  const deps = new Set<string>(['Daily OHLCV bars']);

  const lower = text.toLowerCase();
  const patch: Partial<StrategyDefinition> = {
    englishText: text,
  };

  // Check forbidden concepts (short selling, leverage, crypto, intraday)
  if (/\b(short|shorting|inverse leverage|2x|3x|margin|leverage)\b/i.test(text)) {
    conflicts.push('Short selling and leverage are unsupported; QUANTLAB is strictly long-only and unleveraged.');
  }
  if (/\b(same[- ]day close|at the same close|same close)\b/i.test(text)) {
    conflicts.push('A closing signal cannot fill at that same close. Execution will use next tradable open.');
  }
  if (/\b(bitcoin|btc|ethereum|eth|crypto|solana)\b/i.test(text)) {
    unsupported.push('Cryptocurrency assets are outside the supported traditional-asset scope.');
  }

  // 1. Schedule
  let frequency: ScheduleFrequency = base.schedule.frequency;
  let anchor: ScheduleAnchor = base.schedule.anchor;
  let foundSchedule = false;

  if (/each month'?s last trading (close|day)|month[- ]?end|end of (each )?month/i.test(text)) {
    frequency = 'monthly';
    anchor = 'last_trading_day';
    foundSchedule = true;
    recognized.push({ clause: "month's last trading close", mappedTo: 'Schedule: Monthly, last trading day' });
  } else if (/each month'?s first trading (close|day)|start of (each )?month|first trading day of the month/i.test(text)) {
    frequency = 'monthly';
    anchor = 'first_trading_day';
    foundSchedule = true;
    recognized.push({ clause: 'first trading day of month', mappedTo: 'Schedule: Monthly, first trading day' });
  } else if (/\bquarterly\b/i.test(text)) {
    frequency = 'quarterly';
    anchor = 'last_trading_day';
    foundSchedule = true;
    recognized.push({ clause: 'quarterly', mappedTo: 'Schedule: Quarterly, last trading day' });
  } else if (/\bweekly\b|each friday|end of week/i.test(text)) {
    frequency = 'weekly';
    anchor = 'friday';
    foundSchedule = true;
    recognized.push({ clause: 'weekly', mappedTo: 'Schedule: Weekly (Friday / last session)' });
  } else if (/\bbiweekly\b|every two weeks/i.test(text)) {
    frequency = 'biweekly';
    anchor = 'last_trading_day';
    foundSchedule = true;
    recognized.push({ clause: 'biweekly', mappedTo: 'Schedule: Biweekly' });
  } else if (/\bannually\b|\byearly\b/i.test(text)) {
    frequency = 'annual';
    anchor = 'last_trading_day';
    foundSchedule = true;
    recognized.push({ clause: 'annually', mappedTo: 'Schedule: Annual, last trading day' });
  } else if (/\bdaily\b|each day|every session|every trading day/i.test(text)) {
    frequency = 'daily';
    anchor = 'last_trading_day';
    foundSchedule = true;
    recognized.push({ clause: 'daily', mappedTo: 'Schedule: Daily' });
  } else if (/\bmonthly\b/i.test(text)) {
    frequency = 'monthly';
    anchor = 'last_trading_day';
    foundSchedule = true;
    recognized.push({ clause: 'monthly', mappedTo: 'Schedule: Monthly (default last trading day)' });
  }

  if (!foundSchedule) {
    unanswered.push('Rebalance frequency not explicitly specified; retaining current setting.');
  }

  patch.schedule = { ...base.schedule, frequency, anchor };

  // 2. Universe tickers
  const tickerMatches = text.match(/\b(SIM_[A-Z0-9]+|[A-Z]{2,5})\b/g) ?? [];
  const stopWords = new Set([
    'ON', 'IN', 'BY', 'OR', 'TO', 'IF', 'OF', 'AT', 'AN', 'AS', 'UP', 'THE', 'AND', 'FOR',
    'NOT', 'ALL', 'ANY', 'EACH', 'WITH', 'FROM', 'INTO', 'OVER', 'THAN', 'CASH', 'SMA',
    'EMA', 'WMA', 'RSI', 'MACD', 'ATR', 'CCI', 'ROC', 'OBV', 'USD', 'ELSE', 'THEN', 'TOP',
  ]);
  const extractedSymbols = Array.from(
    new Set(
      tickerMatches.filter((t) => !stopWords.has(t) && t !== 'SIM_BENCH' && (t.startsWith('SIM_') || /^[A-Z]{2,5}$/.test(t)))
    )
  );

  // Exclude SPY from universe only if phrase says "against SPY" or "vs SPY"
  const filteredSymbols = extractedSymbols.filter((sym) => {
    if (sym === 'SPY' && /\b(against|vs\.?|versus|benchmark)\s+SPY\b/i.test(text)) return false;
    return true;
  });

  if (filteredSymbols.length > 0) {
    patch.universe = filteredSymbols;
    recognized.push({
      clause: filteredSymbols.join(', '),
      mappedTo: `Universe: ${filteredSymbols.join(', ')}`,
    });
  } else {
    unanswered.push('No instrument tickers detected; retaining current universe.');
  }

  // 3. Ranking indicator & lookback
  const ranking = { ...base.ranking, indicator: { ...base.ranking.indicator } };
  const retMatch = text.match(/(\d+)[- ]?(session|day|trading day)s?\s+(price|total)?\s*return/i);
  const monthRetMatch = text.match(/(\d+)[- ]?months?\s+(price|total)?\s*(return|momentum)/i);
  const smaMatch = text.match(/(\d+)[- ]?(session|day|trading day)?\s*(sma|simple moving average|moving average)/i);
  const volMatch = text.match(/(\d+)[- ]?(session|day)?\s*volatility/i);
  const rsiMatch = text.match(/(\d+)[- ]?(session|day)?\s*rsi/i);

  if (retMatch) {
    const lb = Math.max(1, Number(retMatch[1]));
    const isTotal = (retMatch[3] ?? '').toLowerCase() === 'total';
    ranking.enabled = true;
    ranking.indicator = { id: isTotal ? 'total_return' : 'price_return', lookback: lb };
    ranking.direction = /\b(lowest|bottom|worst|ascending)\b/i.test(text) ? 'asc' : 'desc';
    deps.add(`${lb} sessions of prior closing prices for warm-up`);
    recognized.push({
      clause: retMatch[0],
      mappedTo: `Rank by ${isTotal ? 'total' : 'price'} return (${lb} sessions), ${ranking.direction === 'desc' ? 'highest first' : 'lowest first'}`,
    });
  } else if (monthRetMatch) {
    const months = Number(monthRetMatch[1]);
    const lb = Math.max(1, months * 21);
    ranking.enabled = true;
    ranking.indicator = { id: (monthRetMatch[2] ?? '').toLowerCase() === 'total' ? 'total_return' : 'price_return', lookback: lb };
    deps.add(`${lb} sessions (~${months} months) warm-up history`);
    recognized.push({
      clause: monthRetMatch[0],
      mappedTo: `Rank by price return (~${lb} sessions / ${months}M)`,
    });
  } else if (volMatch && /rank|lowest volatility|low vol/i.test(text)) {
    const lb = Number(volMatch[1]);
    ranking.enabled = true;
    ranking.indicator = { id: 'volatility', lookback: lb };
    ranking.direction = 'asc';
    deps.add(`${lb} sessions of returns for volatility`);
    recognized.push({ clause: volMatch[0], mappedTo: `Rank by ${lb}-session volatility (lowest first)` });
  } else if (rsiMatch) {
    const lb = Number(rsiMatch[1]);
    ranking.enabled = true;
    ranking.indicator = { id: 'rsi', lookback: lb };
    ranking.direction = /oversold|lowest/i.test(text) ? 'asc' : 'desc';
    deps.add(`${lb + 1} sessions for RSI`);
    recognized.push({ clause: rsiMatch[0], mappedTo: `Rank by RSI(${lb})` });
  }

  // Tie breaker
  let tieBreaker: TieBreaker = ranking.tieBreaker;
  if (/tie[s]?\s+alphabetically|alphabetical/i.test(text)) {
    tieBreaker = 'alphabetical';
    recognized.push({ clause: 'breaking ties alphabetically', mappedTo: 'Tie breaker: Alphabetical (A→Z)' });
  }
  ranking.tieBreaker = tieBreaker;
  patch.ranking = ranking;

  // 4. Entry filter
  const entryConditions = [];
  if (/positive returns?|return\s*(>|greater than|above)\s*0/i.test(text)) {
    entryConditions.push({
      id: 'cond_pos_ret',
      left: { ...ranking.indicator },
      op: '>' as const,
      rightType: 'constant' as const,
      rightValue: 0,
      enabled: true,
    });
    recognized.push({
      clause: 'positive returns',
      mappedTo: `Filter: ${formatIndicatorLabel(ranking.indicator)} > 0%`,
    });
  }
  if (smaMatch && /above|greater than|>/i.test(text)) {
    const lb = Number(smaMatch[1]);
    entryConditions.push({
      id: 'cond_above_sma',
      left: { id: 'close' as const, lookback: 1 },
      op: '>' as const,
      rightType: 'indicator' as const,
      rightIndicator: { id: 'sma' as const, lookback: lb },
      enabled: true,
    });
    deps.add(`${lb} sessions for SMA filter`);
    recognized.push({
      clause: `above ${smaMatch[0]}`,
      mappedTo: `Filter: Close > SMA(${lb})`,
    });
  }
  if (entryConditions.length > 0) {
    patch.entryFilter = { id: 'grp_entry', combinator: 'AND', conditions: entryConditions };
  }

  // 5. Max holdings
  const portfolio = { ...base.portfolio };
  const holdMatch = text.match(/(?:select|hold|buy|pick|top)\s+(?:up to\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\b/i);
  if (holdMatch) {
    const count = parseSmallNumber(holdMatch[1]);
    if (count !== null) {
      portfolio.maxHoldings = count;
      recognized.push({ clause: holdMatch[0], mappedTo: `Max holdings: ${count}` });
    }
  } else {
    unanswered.push('Number of holdings not detected; retaining current max holdings.');
  }

  // Weighting
  let weighting: WeightingMethod = portfolio.weighting;
  if (/equal(ly)?|equal[- ]weight/i.test(text)) {
    weighting = 'equal';
    recognized.push({ clause: 'allocate equally', mappedTo: 'Weighting: Equal weight among selected' });
  } else if (/inverse[- ]vol(atility)?|risk parity/i.test(text)) {
    weighting = 'inverse_vol';
    recognized.push({ clause: 'inverse volatility', mappedTo: 'Weighting: Inverse volatility' });
  } else if (/rank[- ]weight/i.test(text)) {
    weighting = 'rank';
    recognized.push({ clause: 'rank weighted', mappedTo: 'Weighting: Rank weighted' });
  }
  portfolio.weighting = weighting;

  // Otherwise action
  if (/otherwise hold cash|else cash|hold cash/i.test(text)) {
    portfolio.otherwiseAction = 'cash';
    recognized.push({ clause: 'otherwise hold cash', mappedTo: 'Fallback: Hold cash' });
  }
  patch.portfolio = portfolio;

  // 6. Execution timing
  const execution = { ...base.execution };
  let timing: ExecutionTiming = execution.timing;
  if (/next (session'?s |trading day'?s |day'?s )?open/i.test(text)) {
    timing = 'next_open';
    recognized.push({ clause: "next session's open", mappedTo: 'Execution: Next tradable session open' });
  } else if (/next (session'?s |trading day'?s |day'?s )?close/i.test(text)) {
    timing = 'next_close';
    recognized.push({ clause: "next session's close", mappedTo: 'Execution: Next tradable session close' });
  } else if (!lower.includes('open') && !lower.includes('close')) {
    unanswered.push('Execution timing not specified; defaulting to next tradable open.');
  }
  execution.timing = timing;

  // Optional bps cost detection
  const bpsMatch = text.match(/(\d+(?:\.\d+)?)\s*(bp|bps|basis points?)/i);
  if (bpsMatch) {
    execution.allInBpsPerSide = Number(bpsMatch[1]);
    execution.feeMode = 'all_in_bps';
    recognized.push({ clause: bpsMatch[0], mappedTo: `Cost: ${bpsMatch[1]} bp per side` });
  }

  // Optional whole shares
  if (/whole shares?/i.test(text)) {
    execution.fractionalShares = false;
    execution.sharePrecision = 0;
    recognized.push({ clause: 'whole shares', mappedTo: 'Share mode: Whole shares only' });
  }

  patch.execution = execution;

  const merged: StrategyDefinition = { ...base, ...patch };
  return {
    success: conflicts.length === 0 && recognized.length > 0,
    strategyPatch: patch,
    recognizedClauses: recognized,
    unansweredDecisions: unanswered,
    conflicts,
    dataDependencies: Array.from(deps),
    unsupportedWording: unsupported,
    plainEnglishSheet: generatePlainEnglishSheet(merged),
    lossyWarning: unsupported.length > 0 || recognized.length === 0,
  };
}

export function generatePlainEnglishSheet(s: StrategyDefinition): string[] {
  const lines: string[] = [];
  const freqLabel = s.schedule.frequency.charAt(0).toUpperCase() + s.schedule.frequency.slice(1);
  const anchorLabel =
    s.schedule.anchor === 'last_trading_day'
      ? 'last trading close'
      : s.schedule.anchor === 'first_trading_day'
      ? 'first trading close'
      : s.schedule.anchor;

  lines.push(`Universe: ${s.universe.length > 0 ? s.universe.join(', ') : 'None selected'} (benchmark: ${s.benchmarkSymbol}).`);
  lines.push(`Decision schedule: ${freqLabel} at the ${anchorLabel}. Rebalance mode: ${s.schedule.rebalanceMode.replace('_', ' ')}.`);

  const activeFilters = s.entryFilter.conditions.filter((c) => c.enabled);
  if (activeFilters.length > 0) {
    const filterText = activeFilters
      .map((c) => {
        const rhs =
          c.rightType === 'indicator' && c.rightIndicator
            ? formatIndicatorLabel(c.rightIndicator)
            : c.left.id.includes('return')
            ? `${((c.rightValue ?? 0) * 100).toFixed(2)}%`
            : String(c.rightValue ?? 0);
        return `${formatIndicatorLabel(c.left)} ${c.op} ${rhs}`;
      })
      .join(` ${s.entryFilter.combinator} `);
    lines.push(`Eligibility filter: Keep instruments where ${filterText}.`);
  } else {
    lines.push('Eligibility filter: None (all tradable instruments in universe with valid history are eligible).');
  }

  if (s.ranking.enabled) {
    lines.push(
      `Ranking: Sort eligible instruments by ${formatIndicatorLabel(s.ranking.indicator)} (${
        s.ranking.direction === 'desc' ? 'highest first' : 'lowest first'
      }), breaking ties ${s.ranking.tieBreaker.replace('_', ' ')}.`
    );
  } else {
    lines.push('Ranking: Disabled (all eligible instruments retained up to max holdings).');
  }

  lines.push(
    `Selection & weighting: Select up to ${s.portfolio.maxHoldings} holding${
      s.portfolio.maxHoldings === 1 ? '' : 's'
    }, allocate by ${s.portfolio.weighting.replace('_', ' ')} (max position ${s.portfolio.maxWeightPct}%). Otherwise ${
      s.portfolio.otherwiseAction === 'cash' ? 'hold cash' : `allocate to ${s.defensiveSymbol}`
    }.`
  );

  lines.push(
    `Execution: Trade at ${s.execution.timing === 'next_open' ? 'next tradable open' : 'next tradable close'}${
      s.execution.delaySessions > 0 ? ` (+${s.execution.delaySessions} session delay)` : ''
    }. ${s.execution.fractionalShares ? 'Fractional' : 'Whole'} shares, ${
      s.execution.feeMode === 'all_in_bps'
        ? `${s.execution.allInBpsPerSide} bp all-in per side`
        : `$${s.execution.commissionPerTrade} + ${s.execution.spreadBps + s.execution.slippageBps} bp`
    }, initial capital $${s.execution.initialCapital.toLocaleString('en-US')}.`
  );

  if (s.regimeFilter.conditions.some((c) => c.enabled)) {
    lines.push('Portfolio regime gate: Active (goes defensive/cash when regime condition fails).');
  }

  return lines;
}

export interface StrategyDiffItem {
  field: string;
  before: string;
  after: string;
}

export function diffStrategies(a: StrategyDefinition, b: StrategyDefinition): StrategyDiffItem[] {
  const diffs: StrategyDiffItem[] = [];
  const push = (field: string, before: unknown, after: unknown) => {
    const bs = String(before);
    const as = String(after);
    if (bs !== as) diffs.push({ field, before: bs, after: as });
  };

  push('Universe', a.universe.join(', '), b.universe.join(', '));
  push('Benchmark', a.benchmarkSymbol, b.benchmarkSymbol);
  push('Date Range', `${a.dateRange.start} → ${a.dateRange.end}`, `${b.dateRange.start} → ${b.dateRange.end}`);
  push('Frequency', a.schedule.frequency, b.schedule.frequency);
  push('Anchor', a.schedule.anchor, b.schedule.anchor);
  push('Rebalance Mode', a.schedule.rebalanceMode, b.schedule.rebalanceMode);
  push('Ranking Enabled', a.ranking.enabled, b.ranking.enabled);
  push('Ranking Indicator', formatIndicatorLabel(a.ranking.indicator), formatIndicatorLabel(b.ranking.indicator));
  push('Ranking Direction', a.ranking.direction, b.ranking.direction);
  push('Tie Breaker', a.ranking.tieBreaker, b.ranking.tieBreaker);
  push('Max Holdings', a.portfolio.maxHoldings, b.portfolio.maxHoldings);
  push('Weighting', a.portfolio.weighting, b.portfolio.weighting);
  push('Max Weight %', `${a.portfolio.maxWeightPct}%`, `${b.portfolio.maxWeightPct}%`);
  push('Fallback', a.portfolio.otherwiseAction, b.portfolio.otherwiseAction);
  push('Entry Filters', a.entryFilter.conditions.filter((c) => c.enabled).length, b.entryFilter.conditions.filter((c) => c.enabled).length);
  push('Regime Filters', a.regimeFilter.conditions.filter((c) => c.enabled).length, b.regimeFilter.conditions.filter((c) => c.enabled).length);
  push('Execution Timing', a.execution.timing, b.execution.timing);
  push('Delay Sessions', a.execution.delaySessions, b.execution.delaySessions);
  push('Fractional Shares', a.execution.fractionalShares, b.execution.fractionalShares);
  push('All-In Cost (bp)', a.execution.allInBpsPerSide, b.execution.allInBpsPerSide);
  push('Initial Capital', a.execution.initialCapital, b.execution.initialCapital);
  push('Cash Reserve %', `${a.execution.cashReservePct}%`, `${b.execution.cashReservePct}%`);
  push('Dividend Policy', a.execution.dividendPolicy, b.execution.dividendPolicy);
  push('Stop Loss %', a.risk.stopLossPct ?? 'None', b.risk.stopLossPct ?? 'None');

  return diffs;
}
