import { formatIndicatorLabel } from './indicators';
import type { GeminiExtractedStrategy } from './schemas';
import type {
  ExecutionTiming,
  IndicatorId,
  ParsedEnglishResult,
  RuleCondition,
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

export function describeCondition(c: RuleCondition): string {
  const rhs =
    c.rightType === 'indicator' && c.rightIndicator
      ? formatIndicatorLabel(c.rightIndicator)
      : c.left.id.includes('return') || c.left.id === 'drawdown' || c.left.id === 'volatility' || c.left.id === 'downside_vol'
      ? `${((c.rightValue ?? 0) * 100).toFixed(2)}%`
      : String(c.rightValue ?? 0);
  return `${formatIndicatorLabel(c.left)} ${c.op} ${rhs}`;
}

function parseCapitalToken(text: string): number | null {
  const m = text.match(/\$\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|m|million|thousand)?\b/i);
  if (!m) return null;
  const raw = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(raw) || raw <= 0) return null;
  const unit = (m[2] ?? '').toLowerCase();
  if (unit === 'k' || unit === 'thousand') return Math.round(raw * 1000);
  if (unit === 'm' || unit === 'million') return Math.round(raw * 1_000_000);
  return raw >= 100 ? raw : null;
}

export interface ParseOptions {
  replaceUnspecified?: boolean;
}

/**
 * Deterministic local English-to-StrategySchema parser.
 * Handles the full Practice example plus common momentum, trend, regime, stop-loss, weighting, and schedule variations.
 * Never executes arbitrary expressions or calls an external model.
 */
export function parseEnglishStrategy(
  text: string,
  base: StrategyDefinition,
  options: ParseOptions = {}
): ParsedEnglishResult {
  const replaceUnspecified = options.replaceUnspecified ?? false;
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
  if (/\b(p\/e|pe ratio|earnings|ebitda|book value|news sentiment|tweets?)\b/i.test(text)) {
    unsupported.push('Fundamental ratios and news/sentiment data are not available in daily OHLCV bars.');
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
  } else if (/\bsemiannually?\b|every six months|twice a year/i.test(text)) {
    frequency = 'semiannual';
    anchor = 'last_trading_day';
    foundSchedule = true;
    recognized.push({ clause: 'semiannual', mappedTo: 'Schedule: Semiannual, last trading day' });
  } else if (/\bbimonthly\b|every two months/i.test(text)) {
    frequency = 'bimonthly';
    anchor = 'last_trading_day';
    foundSchedule = true;
    recognized.push({ clause: 'bimonthly', mappedTo: 'Schedule: Bimonthly, last trading day' });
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
    'ONLY', 'WHEN', 'BELOW', 'ABOVE', 'HOLD', 'BUY', 'SELL', 'NEXT', 'OPEN', 'CLOSE', 'LOW',
    'HIGH', 'VOL', 'MAX', 'MIN', 'RANK', 'STOP', 'LOSS', 'PCT', 'BPS', 'YTD', 'ETF', 'ETFS',
  ]);
  const extractedSymbols = Array.from(
    new Set(
      tickerMatches.filter((t) => !stopWords.has(t) && t !== 'SIM_BENCH' && (t.startsWith('SIM_') || /^[A-Z]{2,5}$/.test(t)))
    )
  );

  // Detect defensive fallback symbol like "otherwise move to TLT" / "else hold SIM_D"
  const defMatch = text.match(/(?:otherwise|else)\s+(?:rotate|move|switch|allocate|hold)\s+(?:to|into)?\s*(SIM_[A-Z0-9]+|[A-Z]{2,5})\b/i);
  const defensiveSym = defMatch && defMatch[1].toUpperCase() !== 'CASH' ? defMatch[1].toUpperCase() : null;

  // Exclude SPY / benchmark symbol from universe if phrased as benchmark/regime gate
  const filteredSymbols = extractedSymbols.filter((sym) => {
    if (sym === defensiveSym) return false;
    if (new RegExp(`\\b(against|vs\\.?|versus|benchmark)\\s+${sym}\\b`, 'i').test(text)) return false;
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
  const skipMomMatch = text.match(/\b(\d+)[- ](\d+)\s+(?:month\s+)?momentum\b/i);
  const retMatch = text.match(/(\d+)[- ]?(session|day|trading day)s?\s+(price|total)?\s*return/i);
  const monthRetMatch = text.match(/(\d+)[- ]?months?\s+(price|total)?\s*(return|momentum)/i);
  const casualGainMatch = text.match(/(?:went up|gained|rose|best performer|top performer|strongest)[^.]{0,30}?(?:last|past)\s+(\d+)\s+(month|week|day|session|year)s?/i);
  const smaMatch = text.match(/(\d+)[- ]?(session|day|trading day)?\s*(sma|ema|wma|simple moving average|exponential moving average|moving average)/i);
  const volMatch = text.match(/(\d+)[- ]?(session|day|month)?\s*vol(?:atility)?|least volatile(?:\s+\w+){0,3}\s+over\s+(\d+)\s*(session|day|month)s?|lowest vol(?:atility)?(?:\s+\w+){0,3}\s+over\s+(\d+)\s*(session|day|month)s?/i);
  const rsiMatch = text.match(/(\d+)[- ]?(?:session|day)?\s*rsi\b|\brsi\s*\(\s*(\d+)\s*\)/i);
  const sharpeMatch = text.match(/(\d+)[- ]?(session|day|month)?\s*(?:rolling\s+)?sharpe/i);
  const volAdjMatch = text.match(/vol(?:atility)?[- ]adj(?:usted)?\s+momentum/i);

  if (skipMomMatch) {
    const lbMonths = Math.max(2, Number(skipMomMatch[1]));
    const skipMonths = Math.max(1, Number(skipMomMatch[2]));
    const lb = lbMonths * 21;
    const skip = skipMonths * 21;
    ranking.enabled = true;
    ranking.indicator = { id: 'skip_return', lookback: lb, skip };
    ranking.direction = 'desc';
    deps.add(`${lb} sessions for ${lbMonths}-${skipMonths} skipped momentum`);
    recognized.push({
      clause: skipMomMatch[0],
      mappedTo: `Rank by skipped momentum (${lb}d lookback, skip ${skip}d)`,
    });
  } else if (volAdjMatch) {
    const lb = monthRetMatch ? Math.max(21, Number(monthRetMatch[1]) * 21) : retMatch ? Math.max(10, Number(retMatch[1])) : 126;
    ranking.enabled = true;
    ranking.indicator = { id: 'vol_adj_momentum', lookback: lb };
    ranking.direction = 'desc';
    deps.add(`${lb} sessions for volatility-adjusted momentum`);
    recognized.push({ clause: volAdjMatch[0], mappedTo: `Rank by volatility-adjusted momentum (${lb} sessions)` });
  } else if (sharpeMatch) {
    const raw = Number(sharpeMatch[1]);
    const lb = (sharpeMatch[2] ?? '').toLowerCase() === 'month' ? raw * 21 : raw;
    ranking.enabled = true;
    ranking.indicator = { id: 'rolling_sharpe', lookback: Math.max(5, lb) };
    ranking.direction = 'desc';
    deps.add(`${lb} sessions for rolling Sharpe`);
    recognized.push({ clause: sharpeMatch[0], mappedTo: `Rank by rolling Sharpe (${lb} sessions)` });
  } else if (retMatch) {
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
    ranking.direction = /\b(lowest|bottom|worst|ascending)\b/i.test(text) ? 'asc' : 'desc';
    deps.add(`${lb} sessions (~${months} months) warm-up history`);
    recognized.push({
      clause: monthRetMatch[0],
      mappedTo: `Rank by price return (~${lb} sessions / ${months}M), ${ranking.direction === 'desc' ? 'highest first' : 'lowest first'}`,
    });
  } else if (casualGainMatch) {
    const raw = Math.max(1, Number(casualGainMatch[1]));
    const unit = casualGainMatch[2].toLowerCase();
    const lb = unit === 'year' ? raw * 252 : unit === 'month' ? raw * 21 : unit === 'week' ? raw * 5 : raw;
    ranking.enabled = true;
    ranking.indicator = { id: 'price_return', lookback: lb };
    ranking.direction = 'desc';
    deps.add(`${lb} sessions warm-up history`);
    recognized.push({
      clause: casualGainMatch[0],
      mappedTo: `Rank by price return (${lb} sessions), highest first`,
    });
  } else if (volMatch && /rank|lowest vol|low vol|least volatile/i.test(text)) {
    const raw = Number(volMatch[1] || volMatch[3] || volMatch[5]);
    const unit = (volMatch[2] || volMatch[4] || volMatch[6] || '').toLowerCase();
    const lb = unit === 'month' ? raw * 21 : raw;
    ranking.enabled = true;
    ranking.indicator = { id: 'volatility', lookback: Math.max(5, lb) };
    ranking.direction = 'asc';
    deps.add(`${lb} sessions of returns for volatility`);
    recognized.push({ clause: volMatch[0], mappedTo: `Rank by ${lb}-session volatility (lowest first)` });
  } else if (rsiMatch && /rank/i.test(text)) {
    const lb = Math.max(2, Number(rsiMatch[1] || rsiMatch[2]));
    ranking.enabled = true;
    ranking.indicator = { id: 'rsi', lookback: lb };
    ranking.direction = /oversold|lowest|weakest/i.test(text) ? 'asc' : 'desc';
    deps.add(`${lb + 1} sessions for RSI`);
    recognized.push({ clause: rsiMatch[0], mappedTo: `Rank by RSI(${lb}), ${ranking.direction === 'asc' ? 'lowest first' : 'highest first'}` });
  }

  // Tie breaker
  let tieBreaker: TieBreaker = ranking.tieBreaker;
  if (/tie[s]?\s+alphabetically|alphabetical/i.test(text)) {
    tieBreaker = 'alphabetical';
    recognized.push({ clause: 'breaking ties alphabetically', mappedTo: 'Tie breaker: Alphabetical (A→Z)' });
  }
  ranking.tieBreaker = tieBreaker;
  patch.ranking = ranking;

  // 4. Entry filters & Regime gate
  const entryConditions: RuleCondition[] = [];
  const regimeConditions: RuleCondition[] = [];

  if (/positive\s+(?:(?:\d+|one|three|six|twelve)[-\s]?(?:day|session|week|month|year|d|m)?\s+)?(?:price\s+|total\s+|trailing\s+|abs(?:olute)?\s+)?returns?|return\s*(?:>|greater than|above)\s*0/i.test(text)) {
    entryConditions.push({
      id: 'cond_pos_ret',
      left: { ...ranking.indicator },
      op: '>',
      rightType: 'constant',
      rightValue: 0,
      enabled: true,
    });
    recognized.push({
      clause: 'positive return filter',
      mappedTo: `Filter: ${formatIndicatorLabel(ranking.indicator)} > 0%`,
    });
  }

  // RSI threshold filter (e.g. "RSI below 30", "14-day RSI under 40", "RSI(14) > 50")
  const rsiFilterMatch = text.match(/(?:(\d+)[- ]?(?:session|day)?\s*)?rsi(?:\s*\(\s*(\d+)\s*\))?\s*(below|under|less than|<|above|over|greater than|>)\s*(\d+(?:\.\d+)?)/i);
  if (rsiFilterMatch) {
    const lb = Math.max(2, Number(rsiFilterMatch[1] || rsiFilterMatch[2] || 14));
    const isLt = /below|under|less than|</i.test(rsiFilterMatch[3]);
    const thresh = Number(rsiFilterMatch[4]);
    entryConditions.push({
      id: 'cond_rsi_thresh',
      left: { id: 'rsi', lookback: lb },
      op: isLt ? '<' : '>',
      rightType: 'constant',
      rightValue: thresh,
      enabled: true,
    });
    deps.add(`${lb + 1} sessions for RSI filter`);
    recognized.push({
      clause: rsiFilterMatch[0],
      mappedTo: `Filter: RSI(${lb}) ${isLt ? '<' : '>'} ${thresh}`,
    });
  }

  // Moving average filter: distinguish benchmark regime gate vs instrument filter
  if (smaMatch && /above|greater than|>|below|under|</i.test(text)) {
    const lb = Number(smaMatch[1]);
    const kindToken = smaMatch[3].toLowerCase();
    const maId: IndicatorId = kindToken.startsWith('ema') || kindToken.includes('exponential')
      ? 'ema'
      : kindToken.startsWith('wma')
      ? 'wma'
      : 'sma';
    const isBelow = new RegExp(`(?:below|under|<)\\s+(?:its\\s+)?${smaMatch[1]}`, 'i').test(text);
    const isRegime = /\b(when|only invest when|if)\s+(?:the\s+)?(?:benchmark|market|index|sim_bench|spy)\b/i.test(text);
    const cond: RuleCondition = {
      id: isRegime ? 'cond_regime_ma' : 'cond_above_ma',
      left: { id: 'close', lookback: 1 },
      op: isBelow ? '<' : '>',
      rightType: 'indicator',
      rightIndicator: { id: maId, lookback: lb },
      enabled: true,
    };
    deps.add(`${lb} sessions for ${maId.toUpperCase()}(${lb})`);
    if (isRegime) {
      regimeConditions.push(cond);
      recognized.push({
        clause: `benchmark ${isBelow ? 'below' : 'above'} ${smaMatch[0]}`,
        mappedTo: `Regime gate: Benchmark Close ${isBelow ? '<' : '>'} ${maId.toUpperCase()}(${lb})`,
      });
    } else {
      entryConditions.push(cond);
      recognized.push({
        clause: `${isBelow ? 'below' : 'above'} ${smaMatch[0]}`,
        mappedTo: `Filter: Close ${isBelow ? '<' : '>'} ${maId.toUpperCase()}(${lb})`,
      });
    }
  }

  if (entryConditions.length > 0 || replaceUnspecified) {
    patch.entryFilter = { id: 'grp_entry', combinator: 'AND', conditions: entryConditions };
  }
  if (replaceUnspecified) {
    patch.exitFilter = { id: 'grp_exit', combinator: 'OR', conditions: [] };
  }
  if (regimeConditions.length > 0 || replaceUnspecified) {
    patch.regimeFilter = { id: 'grp_regime', combinator: 'AND', conditions: regimeConditions };
  }

  // 5. Max holdings
  const portfolio = { ...base.portfolio };
  const holdMatch = text.match(/(?:select|hold|buy|pick|top)\s+(?:up to\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\b/i);
  const singleHoldMatch = text.match(/\b(?:buy|hold|pick|select)\s+the\s+(?:single\s+)?(?:stock|asset|etf|fund|security|winner|best performer|top performer)\b/i);
  if (holdMatch) {
    const count = parseSmallNumber(holdMatch[1]);
    if (count !== null) {
      portfolio.maxHoldings = count;
      recognized.push({ clause: holdMatch[0], mappedTo: `Max holdings: ${count}` });
    }
  } else if (singleHoldMatch) {
    portfolio.maxHoldings = 1;
    recognized.push({ clause: singleHoldMatch[0], mappedTo: 'Max holdings: 1' });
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
  } else if (/momentum[- ]weight/i.test(text)) {
    weighting = 'momentum';
    recognized.push({ clause: 'momentum weighted', mappedTo: 'Weighting: Momentum weighted' });
  }
  portfolio.weighting = weighting;

  // Otherwise action & defensive symbol
  if (defensiveSym) {
    portfolio.otherwiseAction = 'defensive';
    patch.defensiveSymbol = defensiveSym;
    recognized.push({ clause: defMatch![0], mappedTo: `Fallback: Allocate to ${defensiveSym}` });
  } else if (/otherwise hold cash|else cash|hold cash|to cash|move to cash/i.test(text)) {
    portfolio.otherwiseAction = 'cash';
    recognized.push({ clause: 'otherwise hold cash', mappedTo: 'Fallback: Hold cash' });
  }
  patch.portfolio = portfolio;

  // 6. Risk controls (stop loss, trailing stop, take profit)
  const risk = replaceUnspecified
    ? { ...base.risk, stopLossPct: null, trailingStopPct: null, takeProfitPct: null }
    : { ...base.risk };
  let riskChanged = replaceUnspecified;
  const stopMatch = text.match(/(\d+(?:\.\d+)?)\s*%\s*stop[- ]?loss|stop[- ]?loss\s*(?:of|at)?\s*(\d+(?:\.\d+)?)\s*%|(?:drops?|falls?|down|loses?)\s+(?:by\s+)?(\d+(?:\.\d+)?)\s*%/i);
  if (stopMatch) {
    const pct = Number(stopMatch[1] || stopMatch[2] || stopMatch[3]);
    if (pct >= 1 && pct <= 95) {
      risk.stopLossPct = pct;
      riskChanged = true;
      recognized.push({ clause: stopMatch[0], mappedTo: `Risk: ${pct}% stop loss` });
    }
  }
  const trailMatch = text.match(/(\d+(?:\.\d+)?)\s*%\s*trailing\s*stop|trailing\s*stop\s*(?:of|at)?\s*(\d+(?:\.\d+)?)\s*%/i);
  if (trailMatch) {
    const pct = Number(trailMatch[1] || trailMatch[2]);
    if (pct >= 1 && pct <= 95) {
      risk.trailingStopPct = pct;
      riskChanged = true;
      recognized.push({ clause: trailMatch[0], mappedTo: `Risk: ${pct}% trailing stop` });
    }
  }
  const tpMatch = text.match(/(\d+(?:\.\d+)?)\s*%\s*take[- ]?profit|take[- ]?profit\s*(?:of|at)?\s*(\d+(?:\.\d+)?)\s*%/i);
  if (tpMatch) {
    const pct = Number(tpMatch[1] || tpMatch[2]);
    if (pct >= 1 && pct <= 1000) {
      risk.takeProfitPct = pct;
      riskChanged = true;
      recognized.push({ clause: tpMatch[0], mappedTo: `Risk: ${pct}% take profit` });
    }
  }
  if (riskChanged) patch.risk = risk;

  // 7. Execution timing, costs, capital, cash yield, delay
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

  const bpsMatch = text.match(/(\d+(?:\.\d+)?)\s*(bp|bps|basis points?)/i);
  if (bpsMatch) {
    execution.allInBpsPerSide = Number(bpsMatch[1]);
    execution.feeMode = 'all_in_bps';
    recognized.push({ clause: bpsMatch[0], mappedTo: `Cost: ${bpsMatch[1]} bp per side` });
  }

  if (/whole shares?/i.test(text)) {
    execution.fractionalShares = false;
    execution.sharePrecision = 0;
    recognized.push({ clause: 'whole shares', mappedTo: 'Share mode: Whole shares only' });
  }

  const delayMatch = text.match(/delay(?:ed)?\s*(?:by\s*)?(\d+)\s*(?:session|day)s?|(\d+)[- ]?(?:session|day)\s+delay/i);
  if (delayMatch) {
    const d = Math.min(20, Math.max(0, Number(delayMatch[1] || delayMatch[2])));
    execution.delaySessions = d;
    recognized.push({ clause: delayMatch[0], mappedTo: `Execution delay: +${d} session(s)` });
  }

  const capital = parseCapitalToken(text);
  if (capital !== null) {
    execution.initialCapital = capital;
    recognized.push({ clause: `$${capital.toLocaleString('en-US')}`, mappedTo: `Initial capital: $${capital.toLocaleString('en-US')}` });
  }

  const cashYieldMatch = text.match(/(\d+(?:\.\d+)?)\s*%\s*(?:annual\s*)?(?:cash|t-?bill|idle cash)\s*yield/i);
  if (cashYieldMatch) {
    const y = Math.min(50, Math.max(0, Number(cashYieldMatch[1])));
    execution.idleCashAnnualYieldPct = y;
    recognized.push({ clause: cashYieldMatch[0], mappedTo: `Idle cash yield: ${y}% p.a.` });
  }

  patch.execution = execution;

  const merged: StrategyDefinition = { ...base, ...patch };
  return {
    success: conflicts.length === 0 && recognized.length > 0,
    source: 'local',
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

function mapGeminiConditions(
  raw: GeminiExtractedStrategy['entryConditions'],
  prefix: string
): RuleCondition[] {
  if (!raw || raw.length === 0) return [];
  return raw.map((c, idx) => ({
    id: `${prefix}_${idx + 1}`,
    left: {
      id: c.leftId,
      lookback: Math.max(1, Math.min(1000, Math.round(c.leftLookback))),
      ...(c.leftLookback2 !== undefined ? { lookback2: Math.max(1, Math.round(c.leftLookback2)) } : {}),
      ...(c.leftSkip !== undefined ? { skip: Math.max(0, Math.round(c.leftSkip)) } : {}),
    },
    op: c.op,
    rightType: c.rightType === 'indicator' && c.rightId ? 'indicator' : 'constant',
    ...(c.rightType === 'indicator' && c.rightId
      ? {
          rightIndicator: {
            id: c.rightId,
            lookback: Math.max(1, Math.min(1000, Math.round(c.rightLookback ?? 200))),
            ...(c.rightLookback2 !== undefined ? { lookback2: Math.max(1, Math.round(c.rightLookback2)) } : {}),
          },
        }
      : { rightValue: c.rightValue ?? 0 }),
    enabled: true,
  }));
}

/**
 * Pure mapper converting a Zod-validated Gemini strategy extraction into a reviewable ParsedEnglishResult.
 * Never mutates `base`; never masks conflicts or unsupported rules.
 */
export function buildParsedResultFromGemini(
  extracted: GeminiExtractedStrategy,
  modelName: string,
  base: StrategyDefinition,
  rawText: string,
  options: ParseOptions = {}
): ParsedEnglishResult {
  const replaceUnspecified = options.replaceUnspecified ?? false;
  const deps = new Set<string>(['Daily OHLCV bars']);
  const patch: Partial<StrategyDefinition> = {
    englishText: rawText,
  };

  if (extracted.strategyName && extracted.strategyName.trim()) {
    patch.name = extracted.strategyName.trim();
  }
  if (extracted.universe && extracted.universe.length > 0) {
    patch.universe = Array.from(new Set(extracted.universe.map((s) => s.trim().toUpperCase()).filter(Boolean)));
  }
  if (extracted.benchmarkSymbol && extracted.benchmarkSymbol.trim()) {
    patch.benchmarkSymbol = extracted.benchmarkSymbol.trim().toUpperCase();
  }
  if (extracted.defensiveSymbol && extracted.defensiveSymbol.trim()) {
    patch.defensiveSymbol = extracted.defensiveSymbol.trim().toUpperCase();
  }

  if (extracted.frequency || extracted.anchor || extracted.rebalanceMode || extracted.bandPct !== undefined) {
    patch.schedule = {
      ...base.schedule,
      ...(extracted.frequency ? { frequency: extracted.frequency } : {}),
      ...(extracted.anchor ? { anchor: extracted.anchor } : {}),
      ...(extracted.rebalanceMode ? { rebalanceMode: extracted.rebalanceMode } : {}),
      ...(extracted.bandPct !== undefined ? { bandPct: extracted.bandPct } : {}),
    };
  }

  if (
    extracted.rankingEnabled !== undefined ||
    extracted.rankingIndicator ||
    extracted.lookback !== undefined ||
    extracted.lookback2 !== undefined ||
    extracted.skip !== undefined ||
    extracted.direction ||
    extracted.tieBreaker
  ) {
    const lb = extracted.lookback ?? base.ranking.indicator.lookback;
    deps.add(`${lb} sessions warm-up for ranking indicator`);
    patch.ranking = {
      ...base.ranking,
      enabled: extracted.rankingEnabled ?? true,
      indicator: {
        ...base.ranking.indicator,
        ...(extracted.rankingIndicator ? { id: extracted.rankingIndicator } : {}),
        lookback: lb,
        ...(extracted.lookback2 !== undefined ? { lookback2: extracted.lookback2 } : {}),
        ...(extracted.skip !== undefined ? { skip: extracted.skip } : {}),
      },
      ...(extracted.direction ? { direction: extracted.direction } : {}),
      ...(extracted.tieBreaker ? { tieBreaker: extracted.tieBreaker } : {}),
    };
  }

  const entryConds = mapGeminiConditions(extracted.entryConditions, 'gem_entry');
  if (entryConds.length > 0 || replaceUnspecified) {
    patch.entryFilter = {
      id: 'grp_entry',
      combinator: extracted.entryCombinator ?? 'AND',
      conditions: entryConds,
    };
    entryConds.forEach((c) => {
      deps.add(`${c.left.lookback} sessions for ${formatIndicatorLabel(c.left)}`);
      if (c.rightIndicator) deps.add(`${c.rightIndicator.lookback} sessions for ${formatIndicatorLabel(c.rightIndicator)}`);
    });
  }

  const exitConds = mapGeminiConditions(extracted.exitConditions, 'gem_exit');
  if (exitConds.length > 0 || replaceUnspecified) {
    patch.exitFilter = {
      id: 'grp_exit',
      combinator: extracted.exitCombinator ?? 'OR',
      conditions: exitConds,
    };
  }

  const regimeConds = mapGeminiConditions(extracted.regimeConditions, 'gem_regime');
  if (regimeConds.length > 0 || replaceUnspecified) {
    patch.regimeFilter = {
      id: 'grp_regime',
      combinator: extracted.regimeCombinator ?? 'AND',
      conditions: regimeConds,
    };
    regimeConds.forEach((c) => {
      if (c.rightIndicator) deps.add(`${c.rightIndicator.lookback} sessions for regime ${formatIndicatorLabel(c.rightIndicator)}`);
    });
  }

  if (
    extracted.maxHoldings !== undefined ||
    extracted.weighting ||
    extracted.maxWeightPct !== undefined ||
    extracted.volLookback !== undefined ||
    extracted.otherwiseAction
  ) {
    patch.portfolio = {
      ...base.portfolio,
      ...(extracted.maxHoldings !== undefined ? { maxHoldings: extracted.maxHoldings } : {}),
      ...(extracted.weighting ? { weighting: extracted.weighting } : {}),
      ...(extracted.maxWeightPct !== undefined ? { maxWeightPct: extracted.maxWeightPct } : {}),
      ...(extracted.volLookback !== undefined ? { volLookback: extracted.volLookback } : {}),
      ...(extracted.otherwiseAction ? { otherwiseAction: extracted.otherwiseAction } : {}),
    };
  }

  if (
    replaceUnspecified ||
    extracted.stopLossPct !== undefined ||
    extracted.trailingStopPct !== undefined ||
    extracted.takeProfitPct !== undefined
  ) {
    patch.risk = {
      ...base.risk,
      stopLossPct: extracted.stopLossPct !== undefined ? extracted.stopLossPct : replaceUnspecified ? null : base.risk.stopLossPct,
      trailingStopPct:
        extracted.trailingStopPct !== undefined ? extracted.trailingStopPct : replaceUnspecified ? null : base.risk.trailingStopPct,
      takeProfitPct:
        extracted.takeProfitPct !== undefined ? extracted.takeProfitPct : replaceUnspecified ? null : base.risk.takeProfitPct,
    };
  }

  if (
    extracted.timing ||
    extracted.delaySessions !== undefined ||
    extracted.fractionalShares !== undefined ||
    extracted.allInBpsPerSide !== undefined ||
    extracted.initialCapital !== undefined ||
    extracted.cashReservePct !== undefined ||
    extracted.idleCashAnnualYieldPct !== undefined
  ) {
    patch.execution = {
      ...base.execution,
      ...(extracted.timing ? { timing: extracted.timing } : {}),
      ...(extracted.delaySessions !== undefined ? { delaySessions: extracted.delaySessions } : {}),
      ...(extracted.fractionalShares !== undefined
        ? { fractionalShares: extracted.fractionalShares, sharePrecision: extracted.fractionalShares ? 6 : 0 }
        : {}),
      ...(extracted.allInBpsPerSide !== undefined ? { allInBpsPerSide: extracted.allInBpsPerSide, feeMode: 'all_in_bps' as const } : {}),
      ...(extracted.initialCapital !== undefined ? { initialCapital: extracted.initialCapital } : {}),
      ...(extracted.cashReservePct !== undefined ? { cashReservePct: extracted.cashReservePct } : {}),
      ...(extracted.idleCashAnnualYieldPct !== undefined ? { idleCashAnnualYieldPct: extracted.idleCashAnnualYieldPct } : {}),
    };
  }

  const conflicts = extracted.conflicts ?? [];
  const unsupported = extracted.unsupported ?? [];
  const ambiguities = extracted.ambiguities ?? [];
  const recognized = extracted.recognizedClauses ?? [];
  const merged: StrategyDefinition = { ...base, ...patch };

  return {
    success: conflicts.length === 0,
    source: 'gemini',
    model: modelName,
    summary: extracted.summary,
    strategyPatch: patch,
    recognizedClauses: recognized,
    unansweredDecisions: ambiguities,
    conflicts,
    dataDependencies: Array.from(deps),
    unsupportedWording: unsupported,
    plainEnglishSheet: generatePlainEnglishSheet(merged),
    lossyWarning: unsupported.length > 0,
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
    const filterText = activeFilters.map(describeCondition).join(` ${s.entryFilter.combinator} `);
    lines.push(`Eligibility filter: Keep instruments where ${filterText}.`);
  } else {
    lines.push('Eligibility filter: None (all tradable instruments in universe with valid history are eligible).');
  }

  const activeExits = s.exitFilter.conditions.filter((c) => c.enabled);
  if (activeExits.length > 0) {
    lines.push(`Exit override: Exit held positions when ${activeExits.map(describeCondition).join(` ${s.exitFilter.combinator} `)}.`);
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

  const activeRegime = s.regimeFilter.conditions.filter((c) => c.enabled);
  if (activeRegime.length > 0) {
    lines.push(`Portfolio regime gate: Invest only when benchmark satisfies ${activeRegime.map(describeCondition).join(` ${s.regimeFilter.combinator} `)}.`);
  }

  const riskParts: string[] = [];
  if (s.risk.stopLossPct !== null) riskParts.push(`${s.risk.stopLossPct}% stop loss`);
  if (s.risk.trailingStopPct !== null) riskParts.push(`${s.risk.trailingStopPct}% trailing stop`);
  if (s.risk.takeProfitPct !== null) riskParts.push(`${s.risk.takeProfitPct}% take profit`);
  if (riskParts.length > 0) {
    lines.push(`Risk controls: ${riskParts.join(', ')}.`);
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
  push('Defensive Symbol', a.defensiveSymbol, b.defensiveSymbol);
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
  push('Exit Filters', a.exitFilter.conditions.filter((c) => c.enabled).length, b.exitFilter.conditions.filter((c) => c.enabled).length);
  push('Regime Filters', a.regimeFilter.conditions.filter((c) => c.enabled).length, b.regimeFilter.conditions.filter((c) => c.enabled).length);
  push('Execution Timing', a.execution.timing, b.execution.timing);
  push('Delay Sessions', a.execution.delaySessions, b.execution.delaySessions);
  push('Fractional Shares', a.execution.fractionalShares, b.execution.fractionalShares);
  push('All-In Cost (bp)', a.execution.allInBpsPerSide, b.execution.allInBpsPerSide);
  push('Initial Capital', a.execution.initialCapital, b.execution.initialCapital);
  push('Cash Reserve %', `${a.execution.cashReservePct}%`, `${b.execution.cashReservePct}%`);
  push('Idle Cash Yield %', `${a.execution.idleCashAnnualYieldPct}%`, `${b.execution.idleCashAnnualYieldPct}%`);
  push('Dividend Policy', a.execution.dividendPolicy, b.execution.dividendPolicy);
  push('Stop Loss %', a.risk.stopLossPct ?? 'None', b.risk.stopLossPct ?? 'None');
  push('Trailing Stop %', a.risk.trailingStopPct ?? 'None', b.risk.trailingStopPct ?? 'None');
  push('Take Profit %', a.risk.takeProfitPct ?? 'None', b.risk.takeProfitPct ?? 'None');

  return diffs;
}
