import type {
  IndicatorSpec,
  RuleCondition,
  RuleConditionGroup,
  StrategyDefinition,
} from './types';

export interface StrategyExplanationStep {
  label: string;
  text: string;
}

export interface StrategyExplanation {
  familyLabel: string | null;
  headline: string;
  steps: StrategyExplanationStep[];
  costNote: string;
}

export interface ExplainStrategyOptions {
  familyLabel?: string;
  familyDescription?: string;
}

/**
 * Converts a trading-session count into a natural time span (e.g. 126 -> "6 months (126 sessions)").
 */
export function formatLookbackHuman(sessions: number): string {
  if (!Number.isFinite(sessions) || sessions <= 0) return 'recent sessions';
  if (sessions === 1) return 'the last session';
  if (sessions >= 4 && sessions <= 6) return 'about 1 week';
  if (sessions >= 9 && sessions <= 12) return 'about 2 weeks';
  if (sessions >= 19 && sessions <= 23) return 'about 1 month';
  if (sessions >= 40 && sessions <= 45) return 'about 2 months';
  if (sessions >= 60 && sessions <= 66) return 'about 3 months';
  if (sessions >= 84 && sessions <= 95) return 'about 4 months';
  if (sessions >= 120 && sessions <= 132) return 'about 6 months';
  if (sessions >= 145 && sessions <= 155) return 'about 7 months';
  if (sessions >= 182 && sessions <= 195) return 'about 9 months';
  if (sessions >= 196 && sessions <= 205) return 'about 9.5 months';
  if (sessions >= 245 && sessions <= 260) return 'about 1 year';
  const months = sessions / 21;
  if (months < 1) return `${sessions} trading days`;
  if (months < 18) {
    const rounded = Math.round(months * 2) / 2;
    return `about ${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} month${rounded === 1 ? '' : 's'}`;
  }
  const years = Math.round((sessions / 252) * 10) / 10;
  return `about ${years} year${years === 1 ? '' : 's'}`;
}

function describeFrequencyWords(freq: string): { adverb: string; cadence: string } {
  switch (freq) {
    case 'daily':
      return { adverb: 'Every trading day', cadence: 'once each trading day' };
    case 'weekly':
      return { adverb: 'Every week', cadence: 'once a week' };
    case 'biweekly':
      return { adverb: 'Every two weeks', cadence: 'once every two weeks' };
    case 'monthly':
      return { adverb: 'Every month', cadence: 'once a month' };
    case 'bimonthly':
      return { adverb: 'Every two months', cadence: 'once every two months' };
    case 'quarterly':
      return { adverb: 'Every quarter', cadence: 'once a quarter' };
    case 'semiannual':
      return { adverb: 'Every six months', cadence: 'twice a year' };
    case 'annual':
      return { adverb: 'Every year', cadence: 'once a year' };
    default:
      return { adverb: 'On each rebalance date', cadence: `on a ${freq} schedule` };
  }
}

function describeIndicatorNoun(spec: IndicatorSpec, benchmark: string, defaultSymbol?: string): string {
  const span = formatLookbackHuman(spec.lookback);
  const shortSpan = span.replace(/^about /, '').replace(/(\d+(?:\.\d+)?)\s+(week|month|year|day)s?\b/, '$1-$2');
  const effSym = spec.symbol || defaultSymbol;
  const sym = effSym ? `${effSym}'s ` : '';
  switch (spec.id) {
    case 'price_return':
      return `${sym}trailing ${shortSpan} price return (${spec.lookback}d)`;
    case 'total_return':
      return `${sym}trailing ${shortSpan} total return including dividends (${spec.lookback}d)`;
    case 'skip_return': {
      const skip = spec.skip ?? 21;
      const skipSpan = formatLookbackHuman(skip).replace(/^about /, '');
      return `${sym}${shortSpan} return skipping the last ${skipSpan} (${spec.lookback}d, skip ${skip}d)`;
    }
    case 'roc':
      return `${sym}${shortSpan} rate of change (${spec.lookback}d)`;
    case 'sma':
      return `${sym}${spec.lookback}-session simple moving average (~${span.replace(/^about /, '')})`;
    case 'ema':
      return `${sym}${spec.lookback}-session exponential moving average (~${span.replace(/^about /, '')})`;
    case 'wma':
      return `${sym}${spec.lookback}-session weighted moving average (~${span.replace(/^about /, '')})`;
    case 'rsi':
      return `${sym}${spec.lookback}-session RSI`;
    case 'macd_line':
      return `${sym}MACD line (${spec.lookback}/${spec.lookback2 ?? 26})`;
    case 'macd_signal':
      return `${sym}MACD signal line (${spec.lookback}/${spec.lookback2 ?? 26})`;
    case 'macd_hist':
      return `${sym}MACD histogram (${spec.lookback}/${spec.lookback2 ?? 26})`;
    case 'atr':
      return `${sym}${spec.lookback}-session average true range`;
    case 'volatility':
      return `${sym}trailing ${shortSpan} volatility (${spec.lookback}d)`;
    case 'downside_vol':
      return `${sym}trailing ${shortSpan} downside volatility (${spec.lookback}d)`;
    case 'bollinger_upper':
      return `${sym}upper Bollinger Band (${spec.lookback}d)`;
    case 'bollinger_lower':
      return `${sym}lower Bollinger Band (${spec.lookback}d)`;
    case 'bollinger_pctb':
      return `${sym}position inside its ${spec.lookback}-session Bollinger Band (%B)`;
    case 'stochastic_k':
      return `${sym}${spec.lookback}-session Stochastic %K`;
    case 'cci':
      return `${sym}${spec.lookback}-session CCI`;
    case 'avg_volume':
      return `${sym}${spec.lookback}-session average volume`;
    case 'rel_volume':
      return `${sym}volume relative to its ${spec.lookback}-session average`;
    case 'obv':
      return `${sym}on-balance volume (${spec.lookback}d)`;
    case 'high_52w_dist':
      return `${sym}distance from its ${shortSpan} high (${spec.lookback}d)`;
    case 'low_52w_dist':
      return `${sym}distance above its ${shortSpan} low (${spec.lookback}d)`;
    case 'donchian_upper':
      return `${sym}${spec.lookback}-session high channel`;
    case 'donchian_lower':
      return `${sym}${spec.lookback}-session low channel`;
    case 'drawdown':
      return `${sym}drawdown from its ${shortSpan} peak (${spec.lookback}d)`;
    case 'rolling_sharpe':
      return `${sym}trailing ${shortSpan} risk-adjusted return (rolling Sharpe, ${spec.lookback}d)`;
    case 'vol_adj_momentum':
      return `${sym}trailing ${shortSpan} volatility-adjusted return (${spec.lookback}d)`;
    case 'reg_slope':
      return `${sym}trailing ${shortSpan} price trend slope (${spec.lookback}d)`;
    case 'r_squared':
      return `${sym}trailing ${shortSpan} trend smoothness / R² (${spec.lookback}d)`;
    case 'momentum_consistency':
      return `${sym}share of up days over ${span} (${spec.lookback}d)`;
    case 'beta':
      return `${sym}${shortSpan} sensitivity (beta) to ${benchmark} (${spec.lookback}d)`;
    case 'correlation':
      return `${sym}${shortSpan} correlation with ${benchmark} (${spec.lookback}d)`;
    case 'close':
      return effSym ? `${effSym}'s closing price` : 'its closing price';
    case 'open':
      return effSym ? `${effSym}'s opening price` : 'its opening price';
    default: {
      const idText = String(spec.id).replace(/_/g, ' ');
      return `${sym}${idText} (${spec.lookback}d)`;
    }
  }
}

function describeRankingPhrase(spec: IndicatorSpec, dir: 'asc' | 'desc', benchmark: string, plural: boolean): {
  shortClause: string;
  detailText: string;
} {
  const span = formatLookbackHuman(spec.lookback);
  const item = plural ? 'picks' : 'pick';
  const high = dir === 'desc';

  switch (spec.id) {
    case 'price_return':
    case 'total_return': {
      const kind = spec.id === 'total_return' ? 'total return (including dividends)' : 'price gain';
      return {
        shortClause: high ? `gained the most over ${span}` : `fell the most (or gained least) over ${span}`,
        detailText: high
          ? `Ranks candidates by highest ${kind} over ${span} (${spec.lookback} trading days) and keeps the strongest winners.`
          : `Ranks candidates by lowest ${kind} over ${span} (${spec.lookback} trading days), looking for beaten-down laggards.`,
      };
    }
    case 'skip_return': {
      const skip = spec.skip ?? 21;
      const skipSpan = formatLookbackHuman(skip);
      return {
        shortClause: high
          ? `gained the most over ${span} (ignoring the last ${skipSpan})`
          : `lagged the most over ${span} (ignoring the last ${skipSpan})`,
        detailText: `Measures return over ${span} (${spec.lookback}d) while skipping the most recent ${skipSpan} (${skip}d) to avoid short-term snapbacks, keeping the ${high ? 'strongest' : 'weakest'} names.`,
      };
    }
    case 'roc':
      return {
        shortClause: high ? `rose fastest over ${span}` : `dropped fastest over ${span}`,
        detailText: `Ranks candidates by ${high ? 'highest' : 'lowest'} percentage rate of change over ${span} (${spec.lookback}d).`,
      };
    case 'rolling_sharpe':
      return {
        shortClause: high ? `had the best return for their volatility over ${span}` : `had the worst risk-adjusted return over ${span}`,
        detailText: `Scores each asset by return divided by day-to-day swings over ${span} (${spec.lookback}d), favoring ${high ? 'steady climbers over erratic spikes' : 'weak risk-adjusted names'}.`,
      };
    case 'vol_adj_momentum':
      return {
        shortClause: high ? `delivered the steadiest momentum over ${span}` : `showed the weakest momentum per unit of risk over ${span}`,
        detailText: `Divides trailing ${span} return by trailing volatility (${spec.lookback}d) so smooth uptrends beat wild winners.`,
      };
    case 'momentum_consistency':
      return {
        shortClause: high ? `closed green most often over ${span}` : `closed down most often over ${span}`,
        detailText: `Counts how many trading days finished higher over ${span} (${spec.lookback}d) and selects the ${high ? 'most consistently rising' : 'least consistent'} names.`,
      };
    case 'high_52w_dist':
      return {
        shortClause: high ? `are trading closest to their ${span} highs` : `are trading farthest below their ${span} highs`,
        detailText: high
          ? `Favors breakout leaders sitting closest to their highest price of ${span} (${spec.lookback}d).`
          : `Targets pullbacks sitting farthest below their highest price of ${span} (${spec.lookback}d).`,
      };
    case 'low_52w_dist':
      return {
        shortClause: high ? `rebounded farthest above their ${span} lows` : `are sitting closest to their ${span} lows`,
        detailText: `Ranks by distance above the ${span} low (${spec.lookback}d), choosing the ${high ? 'strongest rebounds' : 'closest to multi-month lows'}.`,
      };
    case 'reg_slope':
      return {
        shortClause: high ? `are in the steepest upward trend over ${span}` : `are in the steepest downward trend over ${span}`,
        detailText: `Fits a straight trend line to log prices over ${span} (${spec.lookback}d) and favors the ${high ? 'steepest rising' : 'steepest falling'} trends.`,
      };
    case 'r_squared':
      return {
        shortClause: high ? `followed the straightest, smoothest trend over ${span}` : `had the choppiest price path over ${span}`,
        detailText: `Measures how cleanly price follows a straight line over ${span} (${spec.lookback}d), picking the ${high ? 'smoothest, least noisy trends' : 'noisiest movers'}.`,
      };
    case 'volatility':
      return {
        shortClause: high ? `had the biggest price swings over ${span}` : `were the calmest with the smallest swings over ${span}`,
        detailText: `Measures annualized daily volatility over ${span} (${spec.lookback}d) and favors the ${high ? 'most volatile' : 'calmest, lowest-volatility'} choices.`,
      };
    case 'downside_vol':
      return {
        shortClause: high ? `had the sharpest down days over ${span}` : `had the mildest down days over ${span}`,
        detailText: `Focuses only on losing days over ${span} (${spec.lookback}d), selecting the ${high ? 'roughest' : 'best-protected, lowest-downside'} names.`,
      };
    case 'beta':
      return {
        shortClause: high ? `amplified ${benchmark}'s moves the most over ${span}` : `moved the least when ${benchmark} swung over ${span}`,
        detailText: `Calculates sensitivity (beta) to ${benchmark} over ${span} (${spec.lookback}d) and keeps the ${high ? 'highest-beta, most aggressive' : 'lowest-beta, most defensive'} names.`,
      };
    case 'correlation':
      return {
        shortClause: high ? `moved most closely with ${benchmark} over ${span}` : `moved least like ${benchmark} over ${span}`,
        detailText: `Measures how closely daily moves track ${benchmark} over ${span} (${spec.lookback}d), choosing the ${high ? 'most tightly linked' : 'most independent / diversifying'} names.`,
      };
    case 'rsi':
      return {
        shortClause: high ? `showed the strongest recent RSI (${spec.lookback}d)` : `were the most oversold by ${spec.lookback}-day RSI`,
        detailText: high
          ? `Uses the ${spec.lookback}-session Relative Strength Index (RSI) to favor strong upward momentum.`
          : `Uses the ${spec.lookback}-session Relative Strength Index (RSI) to buy recent dips and oversold pullbacks.`,
      };
    case 'bollinger_pctb':
      return {
        shortClause: high ? `pushed highest in their ${spec.lookback}-day Bollinger Band` : `dipped lowest in their ${spec.lookback}-day Bollinger Band`,
        detailText: high
          ? `Looks for assets breaking near or above the top of their ${spec.lookback}-session Bollinger Band.`
          : `Buys assets pressed near the bottom of their ${spec.lookback}-session Bollinger Band, betting on a rebound.`,
      };
    case 'stochastic_k':
      return {
        shortClause: high ? `closed near the top of their ${spec.lookback}-day range` : `closed near the bottom of their ${spec.lookback}-day range`,
        detailText: high
          ? `Ranks by ${spec.lookback}-session Stochastic %K, favoring prices closing near recent highs.`
          : `Ranks by ${spec.lookback}-session Stochastic %K, buying oversold prices closing near recent lows.`,
      };
    case 'drawdown':
      return {
        shortClause: high ? `held up best relative to their ${span} peak` : `were farthest down from their ${span} peak`,
        detailText: high
          ? `Ranks by trailing ${span} drawdown (${spec.lookback}d), favoring names sitting closest to their highs.`
          : `Ranks by trailing ${span} drawdown (${spec.lookback}d), targeting deep pullbacks to bounce back.`,
      };
    default: {
      const noun = describeIndicatorNoun(spec, benchmark);
      return {
        shortClause: `scored ${high ? 'highest' : 'lowest'} on ${noun}`,
        detailText: `Sorts candidates by ${high ? 'highest' : 'lowest'} ${noun} and keeps the top ${item}.`,
      };
    }
  }
}

function describeOpWords(op: RuleCondition['op']): string {
  switch (op) {
    case '>':
      return 'is above';
    case '>=':
      return 'is at or above';
    case '<':
      return 'is below';
    case '<=':
      return 'is at or below';
    case 'crosses_above':
      return 'crosses above';
    case 'crosses_below':
      return 'crosses below';
    default:
      return op;
  }
}

function describeConditionPlain(c: RuleCondition, benchmark: string, defaultSymbol?: string): string {
  const left = describeIndicatorNoun(c.left, benchmark, defaultSymbol);
  const op = describeOpWords(c.op);
  if (c.rightType === 'indicator' && c.rightIndicator) {
    const useIts =
      !c.rightIndicator.symbol &&
      ((c.left.symbol && c.left.symbol === defaultSymbol) || (!c.left.symbol && Boolean(defaultSymbol)));
    const right = useIts
      ? `its ${describeIndicatorNoun(c.rightIndicator, benchmark)}`
      : describeIndicatorNoun(c.rightIndicator, benchmark, defaultSymbol);
    return `${left} ${op} ${right}`;
  }
  const val = c.rightValue ?? 0;
  let rhs: string;
  if (
    c.left.id.includes('return') ||
    c.left.id === 'drawdown' ||
    c.left.id === 'high_52w_dist' ||
    c.left.id === 'low_52w_dist' ||
    c.left.id === 'volatility' ||
    c.left.id === 'downside_vol' ||
    c.left.id === 'momentum_consistency'
  ) {
    rhs = `${Number((val * 100).toFixed(1))}%`;
  } else {
    rhs = String(val);
  }
  return `${left} ${op} ${rhs}`;
}

function describeGroupPlain(
  group: RuleConditionGroup | undefined,
  benchmark: string,
  defaultSymbol?: string
): string | null {
  if (!group) return null;
  const active = group.conditions.filter((c) => c.enabled);
  if (active.length === 0) return null;
  const joiner = group.combinator === 'OR' ? ' or ' : ' and ';
  return active.map((c) => describeConditionPlain(c, benchmark, defaultSymbol)).join(joiner);
}

function describeWeightingClause(s: StrategyDefinition): { short: string; detail: string } {
  const p = s.portfolio;
  if (p.maxHoldings === 1) {
    return {
      short: 'putting 100% into that single pick',
      detail: 'Allocates 100% of invested capital to the single top-ranked pick.',
    };
  }
  switch (p.weighting) {
    case 'equal':
      return {
        short: 'in equal amounts',
        detail: `Splits money evenly across the ${p.maxHoldings} positions (capped between ${p.minWeightPct}% and ${p.maxWeightPct}% each).`,
      };
    case 'inverse_vol':
      return {
        short: 'giving more weight to calmer ones',
        detail: `Uses inverse-volatility weighting (${p.volLookback}d) so steadier positions get larger slices and choppier ones get smaller slices.`,
      };
    case 'rank':
      return {
        short: 'giving the largest slice to the #1 pick',
        detail: 'Weights holdings by rank so higher-ranked leaders receive proportionally bigger positions.',
      };
    case 'momentum':
      return {
        short: 'tilting more money toward stronger movers',
        detail: 'Scales position sizes by signal strength so the strongest leaders carry more weight.',
      };
    case 'custom': {
      const entries = Object.entries(p.customWeights)
        .filter(([, w]) => w > 0)
        .map(([sym, w]) => `${sym} (${w}%)`);
      return {
        short: 'using fixed custom target weights',
        detail: entries.length > 0 ? `Applies fixed custom weights: ${entries.join(', ')}.` : 'Uses fixed custom weights.',
      };
    }
    default:
      return { short: `using ${p.weighting} weights`, detail: `Uses ${p.weighting} position sizing.` };
  }
}

function describeFallbackTarget(s: StrategyDefinition): string {
  if (s.portfolio.otherwiseAction === 'defensive' && s.defensiveSymbol && s.defensiveSymbol !== 'CASH') {
    if (s.defensiveSymbol === 'SHY') return 'short-term Treasury bonds (SHY)';
    if (s.defensiveSymbol === 'IEF') return 'intermediate Treasury bonds (IEF)';
    if (s.defensiveSymbol === 'TLT') return 'long-term Treasury bonds (TLT)';
    if (s.defensiveSymbol === 'GLD') return 'gold (GLD)';
    return `${s.defensiveSymbol}`;
  }
  return 'cash';
}

function describeUniverseClause(s: StrategyDefinition): { short: string; detail: string } {
  const count = s.universe.length;
  if (s.pitMembership?.enabled) {
    const idxName =
      s.pitMembership.index === 'DJIA'
        ? 'Dow Jones 30'
        : s.pitMembership.index === 'SP500'
        ? 'S&P 500'
        : 'Nasdaq-100';
    return {
      short: `actual ${idxName} members on that date`,
      detail: `Scans only the stocks that were genuinely inside the ${idxName} on each trading date (point-in-time membership gating avoids hindsight bias).`,
    };
  }
  if (count === 0) {
    return { short: 'its configured assets', detail: 'No universe tickers are currently configured.' };
  }
  const preview = s.universe.slice(0, 6).join(', ');
  const more = count > 6 ? `, and ${count - 6} more` : '';
  const assetWord = count <= 10 ? 'assets' : 'tickers';
  return {
    short: `${count} ${assetWord}`,
    detail: `Scans ${count} ${assetWord} (${preview}${more}) and compares performance against ${s.benchmarkSymbol || 'the benchmark'}.`,
  };
}

/**
 * Generates a clear, plain-English explanation of what a strategy actually does:
 * a one-sentence headline summary, ordered plain-language step-by-step rules,
 * and an execution/cost note. Pure and deterministic for UI and unit tests.
 */
export function describeStrategyInPlainEnglish(
  s: StrategyDefinition,
  options: ExplainStrategyOptions = {}
): StrategyExplanation {
  const benchmark = s.benchmarkSymbol || 'SPY';
  const freq = describeFrequencyWords(s.schedule.frequency);
  const k = s.portfolio.maxHoldings;
  const plural = k !== 1;
  const universe = describeUniverseClause(s);
  const fallbackTarget = describeFallbackTarget(s);
  const weighting = describeWeightingClause(s);

  const regimeText = describeGroupPlain(s.regimeFilter, benchmark, benchmark);
  const entryText = describeGroupPlain(s.entryFilter, benchmark);
  const exitText = describeGroupPlain(s.exitFilter, benchmark);

  const rankPhrase = s.ranking.enabled
    ? describeRankingPhrase(s.ranking.indicator, s.ranking.direction, benchmark, plural)
    : null;

  const pickPhrase = plural ? `up to ${k}` : 'the #1';
  const noun = universe.short.includes('tickers') ? (plural ? 'stocks' : 'stock') : plural ? 'assets' : 'asset';

  // One-sentence headline
  let headline: string;
  if (rankPhrase) {
    headline = `${freq.adverb}, this strategy checks ${universe.short} and holds ${pickPhrase} ${noun} that ${rankPhrase.shortClause}, ${weighting.short}.`;
  } else {
    headline = `${freq.adverb}, this strategy reviews ${universe.short} and holds ${pickPhrase} qualifying ${noun} ${weighting.short}.`;
  }
  if (regimeText) {
    headline += ` When the market filter isn't met, it shifts into ${fallbackTarget}.`;
  } else if (entryText && fallbackTarget !== 'cash') {
    headline += ` Any unused slots sit in ${fallbackTarget}.`;
  }

  // Ordered plain-language steps
  const steps: StrategyExplanationStep[] = [];

  // 1. Schedule & execution timing
  const anchorLabel = s.schedule.anchor.replace(/_/g, ' ');
  const fillWords =
    s.execution.timing === 'next_open' ? 'the next market open' : 'the next market close';
  const delayNote =
    s.execution.delaySessions > 0 ? ` (after an extra ${s.execution.delaySessions}-session delay)` : '';
  const bandNote =
    s.schedule.rebalanceMode === 'band'
      ? ` Only rebalances positions that drift more than ${s.schedule.bandPct}% from target.`
      : '';
  steps.push({
    label: 'When it trades',
    text: `Reviews signals ${freq.cadence} (${anchorLabel}) and places orders at ${fillWords}${delayNote} so it never trades on future prices.${bandNote}`,
  });

  // 2. Universe
  steps.push({
    label: 'What it scans',
    text: universe.detail,
  });

  // 3. Regime gate (only when active)
  if (regimeText) {
    steps.push({
      label: 'Market safety check',
      text: `Before buying, it checks whether ${regimeText}. If not, it steps aside into ${fallbackTarget} to try to avoid major downturns.`,
    });
  }

  // 4. Entry filters & ranking
  if (entryText && rankPhrase) {
    steps.push({
      label: 'How it picks',
      text: `First keeps only candidates where ${entryText}. Then ${rankPhrase.detailText.charAt(0).toLowerCase()}${rankPhrase.detailText.slice(1)}`,
    });
  } else if (rankPhrase) {
    steps.push({
      label: 'How it picks',
      text: rankPhrase.detailText,
    });
  } else if (entryText) {
    steps.push({
      label: 'How it picks',
      text: `Buys any eligible candidate where ${entryText}.`,
    });
  }

  // 5. Sizing & fallback
  const bufferNote =
    s.portfolio.bufferRank > 0
      ? ` Current holdings get a ${s.portfolio.bufferRank}-spot cushion before being sold to reduce unnecessary churn.`
      : '';
  const fallbackNote =
    s.portfolio.otherwiseAction === 'defensive' && s.defensiveSymbol && s.defensiveSymbol !== 'CASH'
      ? ` Any leftover money parks in ${fallbackTarget}.`
      : ' Any leftover money stays in cash.';
  steps.push({
    label: 'Sizing & fallback',
    text: `${weighting.detail}${bufferNote}${fallbackNote}`,
  });

  // 6. Exits, stops & risk limits
  const riskParts: string[] = [];
  if (exitText) riskParts.push(`exits if ${exitText}`);
  if (s.risk.trailingStopPct !== null) {
    riskParts.push(`uses a ${s.risk.trailingStopPct}% trailing stop to lock in gains and cut reversals`);
  }
  if (s.risk.stopLossPct !== null) {
    riskParts.push(`sells any position that drops ${s.risk.stopLossPct}% from its entry price`);
  }
  if (s.risk.takeProfitPct !== null) {
    riskParts.push(`takes profits after a ${s.risk.takeProfitPct}% gain`);
  }
  if (s.risk.maxDrawdownCashPct !== null) {
    riskParts.push(`moves to cash if the portfolio falls ${s.risk.maxDrawdownCashPct}% from its peak`);
  }
  if (s.risk.cooldownSessions > 0) {
    riskParts.push(`waits ${s.risk.cooldownSessions} sessions after a stop-out before re-entering`);
  }
  if (riskParts.length > 0) {
    const joined = riskParts.join('; ');
    steps.push({
      label: 'Exits & protection',
      text: `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`,
    });
  }

  const costNote =
    s.execution.feeMode === 'all_in_bps'
      ? `Assumes ${s.execution.allInBpsPerSide} bp (${(s.execution.allInBpsPerSide / 100).toFixed(2)}%) all-in trading cost per side.`
      : `Assumes $${s.execution.commissionPerTrade} commission + ${s.execution.spreadBps} bp spread + ${s.execution.slippageBps} bp slippage per trade.`;

  return {
    familyLabel: options.familyLabel ?? null,
    headline,
    steps,
    costNote,
  };
}
