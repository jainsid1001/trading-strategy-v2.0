import type { IndicatorId, IndicatorSpec, OHLCVBar } from './types';

export interface IndicatorMeta {
  id: IndicatorId;
  name: string;
  shortName: string;
  category: 'momentum' | 'trend' | 'oscillator' | 'volatility' | 'volume' | 'price' | 'relative';
  formula: string;
  unit: 'decimal' | 'price' | 'points' | 'ratio' | 'volume' | 'slope';
  defaultLookback: number;
  defaultLookback2?: number;
  defaultSkip?: number;
  requiredFields: Array<'open' | 'high' | 'low' | 'close' | 'volume'>;
  description: string;
}

export const INDICATOR_REGISTRY: Record<IndicatorId, IndicatorMeta> = {
  price_return: {
    id: 'price_return',
    name: 'Price Return',
    shortName: 'Ret',
    category: 'momentum',
    formula: '(C_t / C_{t-n}) - 1',
    unit: 'decimal',
    defaultLookback: 126,
    requiredFields: ['close'],
    description: 'Simple trailing price return over n trading sessions.',
  },
  total_return: {
    id: 'total_return',
    name: 'Total Return (Adjusted)',
    shortName: 'TotRet',
    category: 'momentum',
    formula: '(AdjC_t / AdjC_{t-n}) - 1',
    unit: 'decimal',
    defaultLookback: 126,
    requiredFields: ['close'],
    description: 'Trailing total return using split- and dividend-adjusted close when available.',
  },
  skip_return: {
    id: 'skip_return',
    name: 'Skipped-Period Momentum',
    shortName: 'SkipRet',
    category: 'momentum',
    formula: '(C_{t-k} / C_{t-n}) - 1',
    unit: 'decimal',
    defaultLookback: 252,
    defaultSkip: 21,
    requiredFields: ['close'],
    description: 'Trailing return from t-n to t-k, skipping the most recent k sessions (e.g. 12-1 momentum).',
  },
  roc: {
    id: 'roc',
    name: 'Rate of Change',
    shortName: 'ROC',
    category: 'momentum',
    formula: '((C_t - C_{t-n}) / C_{t-n}) * 100',
    unit: 'points',
    defaultLookback: 20,
    requiredFields: ['close'],
    description: 'Percentage rate of change over n sessions.',
  },
  sma: {
    id: 'sma',
    name: 'Simple Moving Average',
    shortName: 'SMA',
    category: 'trend',
    formula: 'mean(C_{t-n+1 .. t})',
    unit: 'price',
    defaultLookback: 200,
    requiredFields: ['close'],
    description: 'Arithmetic mean of the last n closing prices including the current session.',
  },
  ema: {
    id: 'ema',
    name: 'Exponential Moving Average',
    shortName: 'EMA',
    category: 'trend',
    formula: 'EMA_t = α*C_t + (1-α)*EMA_{t-1}, α = 2/(n+1)',
    unit: 'price',
    defaultLookback: 50,
    requiredFields: ['close'],
    description: 'Exponentially weighted moving average initialized with the first n-session SMA.',
  },
  wma: {
    id: 'wma',
    name: 'Weighted Moving Average',
    shortName: 'WMA',
    category: 'trend',
    formula: 'Σ(i * C_{t-n+i}) / (n*(n+1)/2)',
    unit: 'price',
    defaultLookback: 20,
    requiredFields: ['close'],
    description: 'Linearly weighted moving average emphasizing recent closes.',
  },
  rsi: {
    id: 'rsi',
    name: 'Relative Strength Index (RSI)',
    shortName: 'RSI',
    category: 'oscillator',
    formula: '100 - 100 / (1 + AvgGain / AvgLoss)',
    unit: 'points',
    defaultLookback: 14,
    requiredFields: ['close'],
    description: 'Wilder-smoothed relative strength index bounded between 0 and 100.',
  },
  macd_line: {
    id: 'macd_line',
    name: 'MACD Line',
    shortName: 'MACD',
    category: 'oscillator',
    formula: 'EMA(12) - EMA(26)',
    unit: 'price',
    defaultLookback: 12,
    defaultLookback2: 26,
    requiredFields: ['close'],
    description: 'Difference between fast and slow exponential moving averages.',
  },
  macd_signal: {
    id: 'macd_signal',
    name: 'MACD Signal',
    shortName: 'MACDSig',
    category: 'oscillator',
    formula: 'EMA(MACD, 9)',
    unit: 'price',
    defaultLookback: 12,
    defaultLookback2: 26,
    requiredFields: ['close'],
    description: '9-session exponential moving average of the MACD line.',
  },
  macd_hist: {
    id: 'macd_hist',
    name: 'MACD Histogram',
    shortName: 'MACDHist',
    category: 'oscillator',
    formula: 'MACD - MACDSig',
    unit: 'price',
    defaultLookback: 12,
    defaultLookback2: 26,
    requiredFields: ['close'],
    description: 'Spread between MACD line and its 9-session signal line.',
  },
  atr: {
    id: 'atr',
    name: 'Average True Range (ATR)',
    shortName: 'ATR',
    category: 'volatility',
    formula: 'WilderMean(max(H-L, |H-C_{-1}|, |L-C_{-1}|), n)',
    unit: 'price',
    defaultLookback: 14,
    requiredFields: ['high', 'low', 'close'],
    description: 'Smoothed measure of session price range including overnight gaps.',
  },
  volatility: {
    id: 'volatility',
    name: 'Annualized Volatility',
    shortName: 'Vol',
    category: 'volatility',
    formula: 'std_sample(r_{t-n+1..t}) * sqrt(252)',
    unit: 'decimal',
    defaultLookback: 63,
    requiredFields: ['close'],
    description: 'Sample standard deviation of daily returns annualized by sqrt(252).',
  },
  downside_vol: {
    id: 'downside_vol',
    name: 'Downside Volatility',
    shortName: 'DownVol',
    category: 'volatility',
    formula: 'sqrt(mean(min(r, 0)^2)) * sqrt(252)',
    unit: 'decimal',
    defaultLookback: 63,
    requiredFields: ['close'],
    description: 'Annualized semi-deviation below 0% over n daily returns.',
  },
  bollinger_upper: {
    id: 'bollinger_upper',
    name: 'Bollinger Upper Band',
    shortName: 'BBUp',
    category: 'volatility',
    formula: 'SMA(n) + 2 * std(C, n)',
    unit: 'price',
    defaultLookback: 20,
    requiredFields: ['close'],
    description: 'Upper Bollinger Band at +2 standard deviations.',
  },
  bollinger_lower: {
    id: 'bollinger_lower',
    name: 'Bollinger Lower Band',
    shortName: 'BBLow',
    category: 'volatility',
    formula: 'SMA(n) - 2 * std(C, n)',
    unit: 'price',
    defaultLookback: 20,
    requiredFields: ['close'],
    description: 'Lower Bollinger Band at -2 standard deviations.',
  },
  bollinger_pctb: {
    id: 'bollinger_pctb',
    name: 'Bollinger %B',
    shortName: 'BB%B',
    category: 'oscillator',
    formula: '(C - BBLow) / (BBUp - BBLow)',
    unit: 'ratio',
    defaultLookback: 20,
    requiredFields: ['close'],
    description: 'Normalized position of close within Bollinger Bands.',
  },
  stochastic_k: {
    id: 'stochastic_k',
    name: 'Stochastic %K',
    shortName: 'StochK',
    category: 'oscillator',
    formula: '100 * (C - Low_n) / (High_n - Low_n)',
    unit: 'points',
    defaultLookback: 14,
    requiredFields: ['high', 'low', 'close'],
    description: 'Close position relative to the n-session high-low range.',
  },
  cci: {
    id: 'cci',
    name: 'Commodity Channel Index',
    shortName: 'CCI',
    category: 'oscillator',
    formula: '(TP - SMA(TP, n)) / (0.015 * MeanDev)',
    unit: 'points',
    defaultLookback: 20,
    requiredFields: ['high', 'low', 'close'],
    description: 'Deviation of typical price (H+L+C)/3 from its n-session average.',
  },
  avg_volume: {
    id: 'avg_volume',
    name: 'Average Volume',
    shortName: 'AvgVol',
    category: 'volume',
    formula: 'mean(V_{t-n+1..t})',
    unit: 'volume',
    defaultLookback: 20,
    requiredFields: ['volume'],
    description: 'Simple moving average of daily share volume.',
  },
  rel_volume: {
    id: 'rel_volume',
    name: 'Relative Volume',
    shortName: 'RelVol',
    category: 'volume',
    formula: 'V_t / AvgVol(n)',
    unit: 'ratio',
    defaultLookback: 20,
    requiredFields: ['volume'],
    description: 'Current volume divided by trailing n-session average volume.',
  },
  obv: {
    id: 'obv',
    name: 'On-Balance Volume',
    shortName: 'OBV',
    category: 'volume',
    formula: 'Σ sign(C_t - C_{t-1}) * V_t',
    unit: 'volume',
    defaultLookback: 20,
    requiredFields: ['close', 'volume'],
    description: 'Cumulative volume signed by daily close direction.',
  },
  high_52w_dist: {
    id: 'high_52w_dist',
    name: 'Distance from 52W High',
    shortName: 'Dist52H',
    category: 'price',
    formula: '(C_t / max(H_{t-251..t})) - 1',
    unit: 'decimal',
    defaultLookback: 252,
    requiredFields: ['high', 'close'],
    description: 'Percentage drawdown from trailing n-session high.',
  },
  low_52w_dist: {
    id: 'low_52w_dist',
    name: 'Distance from 52W Low',
    shortName: 'Dist52L',
    category: 'price',
    formula: '(C_t / min(L_{t-251..t})) - 1',
    unit: 'decimal',
    defaultLookback: 252,
    requiredFields: ['low', 'close'],
    description: 'Percentage gain above trailing n-session low.',
  },
  donchian_upper: {
    id: 'donchian_upper',
    name: 'Donchian Upper Channel',
    shortName: 'DonUp',
    category: 'trend',
    formula: 'max(H_{t-n+1..t})',
    unit: 'price',
    defaultLookback: 20,
    requiredFields: ['high'],
    description: 'Highest high over the trailing n sessions.',
  },
  donchian_lower: {
    id: 'donchian_lower',
    name: 'Donchian Lower Channel',
    shortName: 'DonLow',
    category: 'trend',
    formula: 'min(L_{t-n+1..t})',
    unit: 'price',
    defaultLookback: 20,
    requiredFields: ['low'],
    description: 'Lowest low over the trailing n sessions.',
  },
  drawdown: {
    id: 'drawdown',
    name: 'Trailing Drawdown',
    shortName: 'DD',
    category: 'volatility',
    formula: '(C_t / max(C_{t-n+1..t})) - 1',
    unit: 'decimal',
    defaultLookback: 252,
    requiredFields: ['close'],
    description: 'Close-to-close drawdown from trailing n-session closing peak.',
  },
  rolling_sharpe: {
    id: 'rolling_sharpe',
    name: 'Rolling Sharpe (Rf=0)',
    shortName: 'RollSharpe',
    category: 'relative',
    formula: '(mean(r) / std(r)) * sqrt(252)',
    unit: 'ratio',
    defaultLookback: 126,
    requiredFields: ['close'],
    description: 'Annualized return-to-volatility ratio assuming zero risk-free rate.',
  },
  vol_adj_momentum: {
    id: 'vol_adj_momentum',
    name: 'Volatility-Adjusted Momentum',
    shortName: 'VolAdjMom',
    category: 'momentum',
    formula: 'PriceReturn(n) / Volatility(n)',
    unit: 'ratio',
    defaultLookback: 126,
    requiredFields: ['close'],
    description: 'Trailing return scaled by trailing annualized volatility.',
  },
  reg_slope: {
    id: 'reg_slope',
    name: 'Log Regression Slope',
    shortName: 'RegSlope',
    category: 'trend',
    formula: 'OLS slope(ln(C), t) * 252',
    unit: 'slope',
    defaultLookback: 90,
    requiredFields: ['close'],
    description: 'Annualized OLS slope of log closing price over n sessions.',
  },
  r_squared: {
    id: 'r_squared',
    name: 'Log Regression R-Squared',
    shortName: 'R2',
    category: 'trend',
    formula: 'corr(ln(C), t)^2',
    unit: 'ratio',
    defaultLookback: 90,
    requiredFields: ['close'],
    description: 'Linearity of log price trend (0 to 1) over n sessions.',
  },
  momentum_consistency: {
    id: 'momentum_consistency',
    name: 'Momentum Consistency',
    shortName: 'MomCons',
    category: 'momentum',
    formula: 'count(r_i > 0) / n',
    unit: 'decimal',
    defaultLookback: 126,
    requiredFields: ['close'],
    description: 'Fraction of positive daily sessions over trailing n days.',
  },
  beta: {
    id: 'beta',
    name: 'Rolling Beta vs Benchmark',
    shortName: 'Beta',
    category: 'relative',
    formula: 'cov(r, r_b) / var(r_b)',
    unit: 'ratio',
    defaultLookback: 126,
    requiredFields: ['close'],
    description: 'Slope of daily returns against benchmark over trailing n sessions.',
  },
  correlation: {
    id: 'correlation',
    name: 'Rolling Correlation vs Benchmark',
    shortName: 'Corr',
    category: 'relative',
    formula: 'cov(r, r_b) / (std(r) * std(r_b))',
    unit: 'ratio',
    defaultLookback: 126,
    requiredFields: ['close'],
    description: 'Pearson correlation of daily returns against benchmark.',
  },
  close: {
    id: 'close',
    name: 'Close Price',
    shortName: 'Close',
    category: 'price',
    formula: 'C_t',
    unit: 'price',
    defaultLookback: 1,
    requiredFields: ['close'],
    description: 'Session closing price.',
  },
  open: {
    id: 'open',
    name: 'Open Price',
    shortName: 'Open',
    category: 'price',
    formula: 'O_t',
    unit: 'price',
    defaultLookback: 1,
    requiredFields: ['open'],
    description: 'Session opening price.',
  },
};

export const INDICATOR_LIST = Object.values(INDICATOR_REGISTRY);

export function formatIndicatorLabel(spec: IndicatorSpec): string {
  const meta = INDICATOR_REGISTRY[spec.id];
  const base = meta ? meta.shortName : spec.id;
  if (spec.id === 'close' || spec.id === 'open') return spec.symbol ? `${spec.symbol} ${base}` : base;
  const params =
    spec.id === 'skip_return'
      ? `${spec.lookback}, skip ${spec.skip ?? 21}`
      : spec.lookback2
      ? `${spec.lookback},${spec.lookback2}`
      : `${spec.lookback}`;
  const sym = spec.symbol ? `${spec.symbol} ` : '';
  const lag = spec.lag ? ` [lag ${spec.lag}]` : '';
  return `${sym}${base}(${params})${lag}`;
}

function computeEmaSeries(values: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period < 1) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  let count = 0;
  let prev: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      prev = null;
      sum = 0;
      count = 0;
      continue;
    }
    if (prev === null) {
      sum += v;
      count++;
      if (count === period) {
        prev = sum / period;
        out[i] = prev;
      }
    } else {
      prev = v * k + prev * (1 - k);
      out[i] = prev;
    }
  }
  return out;
}

/**
 * Computes an indicator value strictly at index `rawIdx` using only data <= rawIdx.
 * Returns null if insufficient warm-up history or missing data.
 */
export function evaluateIndicatorAt(
  bars: OHLCVBar[],
  rawIdx: number,
  spec: IndicatorSpec,
  benchmarkCloses?: (number | null)[]
): number | null {
  const idx = rawIdx - (spec.lag ?? 0);
  if (idx < 0 || idx >= bars.length) return null;
  const n = Math.max(1, Math.floor(spec.lookback));

  switch (spec.id) {
    case 'close':
      return bars[idx].close;
    case 'open':
      return bars[idx].open;

    case 'price_return': {
      if (idx < n) return null;
      const prev = bars[idx - n].close;
      const cur = bars[idx].close;
      return prev > 0 ? cur / prev - 1 : null;
    }

    case 'total_return': {
      if (idx < n) return null;
      const prev = bars[idx - n].adjClose ?? bars[idx - n].close;
      const cur = bars[idx].adjClose ?? bars[idx].close;
      return prev > 0 ? cur / prev - 1 : null;
    }

    case 'skip_return': {
      const skip = Math.max(0, spec.skip ?? 21);
      if (idx < n || idx - skip < 0 || n <= skip) return null;
      const prev = bars[idx - n].close;
      const cur = bars[idx - skip].close;
      return prev > 0 ? cur / prev - 1 : null;
    }

    case 'roc': {
      if (idx < n) return null;
      const prev = bars[idx - n].close;
      return prev > 0 ? ((bars[idx].close - prev) / prev) * 100 : null;
    }

    case 'sma': {
      if (idx < n - 1) return null;
      let sum = 0;
      for (let i = idx - n + 1; i <= idx; i++) sum += bars[i].close;
      return sum / n;
    }

    case 'wma': {
      if (idx < n - 1) return null;
      let sum = 0;
      let wSum = 0;
      for (let i = 0; i < n; i++) {
        const w = i + 1;
        sum += bars[idx - n + 1 + i].close * w;
        wSum += w;
      }
      return sum / wSum;
    }

    case 'ema': {
      if (idx < n - 1) return null;
      const slice = bars.slice(0, idx + 1).map((b) => b.close);
      return computeEmaSeries(slice, n)[idx];
    }

    case 'rsi': {
      if (idx < n) return null;
      let gains = 0;
      let losses = 0;
      for (let i = 1; i <= n; i++) {
        const diff = bars[i].close - bars[i - 1].close;
        if (diff >= 0) gains += diff;
        else losses -= diff;
      }
      let avgGain = gains / n;
      let avgLoss = losses / n;
      for (let i = n + 1; i <= idx; i++) {
        const diff = bars[i].close - bars[i - 1].close;
        const g = diff > 0 ? diff : 0;
        const l = diff < 0 ? -diff : 0;
        avgGain = (avgGain * (n - 1) + g) / n;
        avgLoss = (avgLoss * (n - 1) + l) / n;
      }
      if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
      const rs = avgGain / avgLoss;
      return 100 - 100 / (1 + rs);
    }

    case 'macd_line':
    case 'macd_signal':
    case 'macd_hist': {
      const fast = n;
      const slow = spec.lookback2 ?? 26;
      if (idx < slow - 1) return null;
      const closes = bars.slice(0, idx + 1).map((b) => b.close);
      const emaFast = computeEmaSeries(closes, fast);
      const emaSlow = computeEmaSeries(closes, slow);
      const macd = closes.map((_, i) =>
        emaFast[i] !== null && emaSlow[i] !== null ? (emaFast[i]! - emaSlow[i]!) : null
      );
      if (spec.id === 'macd_line') return macd[idx];
      const sig = computeEmaSeries(macd, 9);
      if (spec.id === 'macd_signal') return sig[idx];
      return macd[idx] !== null && sig[idx] !== null ? macd[idx]! - sig[idx]! : null;
    }

    case 'atr': {
      if (idx < n) return null;
      let sum = 0;
      for (let i = idx - n + 1; i <= idx; i++) {
        const h = bars[i].high;
        const l = bars[i].low;
        const pc = bars[i - 1].close;
        sum += Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
      }
      return sum / n;
    }

    case 'volatility':
    case 'downside_vol':
    case 'rolling_sharpe':
    case 'vol_adj_momentum':
    case 'momentum_consistency': {
      if (idx < n || n < 2) return null;
      const rets: number[] = [];
      for (let i = idx - n + 1; i <= idx; i++) {
        const pc = bars[i - 1].close;
        if (pc <= 0) return null;
        rets.push(bars[i].close / pc - 1);
      }
      if (spec.id === 'momentum_consistency') {
        const pos = rets.filter((r) => r > 0).length;
        return pos / rets.length;
      }
      const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
      if (spec.id === 'downside_vol') {
        const sq = rets.reduce((a, r) => a + Math.pow(Math.min(0, r), 2), 0) / rets.length;
        return Math.sqrt(sq) * Math.sqrt(252);
      }
      const variance = rets.reduce((a, r) => a + Math.pow(r - mean, 2), 0) / (rets.length - 1);
      const sd = Math.sqrt(variance);
      if (spec.id === 'volatility') return sd * Math.sqrt(252);
      if (sd === 0) return null;
      if (spec.id === 'rolling_sharpe') return (mean / sd) * Math.sqrt(252);
      const pr = bars[idx].close / bars[idx - n].close - 1;
      return pr / (sd * Math.sqrt(252));
    }

    case 'bollinger_upper':
    case 'bollinger_lower':
    case 'bollinger_pctb': {
      if (idx < n - 1 || n < 2) return null;
      let sum = 0;
      for (let i = idx - n + 1; i <= idx; i++) sum += bars[i].close;
      const mean = sum / n;
      let vSum = 0;
      for (let i = idx - n + 1; i <= idx; i++) vSum += Math.pow(bars[i].close - mean, 2);
      const sd = Math.sqrt(vSum / n);
      const up = mean + 2 * sd;
      const low = mean - 2 * sd;
      if (spec.id === 'bollinger_upper') return up;
      if (spec.id === 'bollinger_lower') return low;
      return up === low ? 0.5 : (bars[idx].close - low) / (up - low);
    }

    case 'stochastic_k': {
      if (idx < n - 1) return null;
      let hi = -Infinity;
      let lo = Infinity;
      for (let i = idx - n + 1; i <= idx; i++) {
        if (bars[i].high > hi) hi = bars[i].high;
        if (bars[i].low < lo) lo = bars[i].low;
      }
      return hi === lo ? 50 : ((bars[idx].close - lo) / (hi - lo)) * 100;
    }

    case 'cci': {
      if (idx < n - 1) return null;
      const tps: number[] = [];
      for (let i = idx - n + 1; i <= idx; i++) {
        tps.push((bars[i].high + bars[i].low + bars[i].close) / 3);
      }
      const mean = tps.reduce((a, b) => a + b, 0) / n;
      const md = tps.reduce((a, b) => a + Math.abs(b - mean), 0) / n;
      return md === 0 ? 0 : (tps[tps.length - 1] - mean) / (0.015 * md);
    }

    case 'avg_volume':
    case 'rel_volume': {
      if (idx < n - 1) return null;
      let sum = 0;
      for (let i = idx - n + 1; i <= idx; i++) sum += bars[i].volume;
      const avg = sum / n;
      if (spec.id === 'avg_volume') return avg;
      return avg > 0 ? bars[idx].volume / avg : null;
    }

    case 'obv': {
      let obv = 0;
      const start = Math.max(1, idx - 500);
      for (let i = start; i <= idx; i++) {
        if (bars[i].close > bars[i - 1].close) obv += bars[i].volume;
        else if (bars[i].close < bars[i - 1].close) obv -= bars[i].volume;
      }
      return obv;
    }

    case 'high_52w_dist':
    case 'donchian_upper': {
      if (idx < n - 1) return null;
      let hi = -Infinity;
      for (let i = idx - n + 1; i <= idx; i++) if (bars[i].high > hi) hi = bars[i].high;
      if (spec.id === 'donchian_upper') return hi;
      return hi > 0 ? bars[idx].close / hi - 1 : null;
    }

    case 'low_52w_dist':
    case 'donchian_lower': {
      if (idx < n - 1) return null;
      let lo = Infinity;
      for (let i = idx - n + 1; i <= idx; i++) if (bars[i].low < lo) lo = bars[i].low;
      if (spec.id === 'donchian_lower') return lo;
      return lo > 0 ? bars[idx].close / lo - 1 : null;
    }

    case 'drawdown': {
      if (idx < n - 1) return null;
      let peak = -Infinity;
      for (let i = idx - n + 1; i <= idx; i++) if (bars[i].close > peak) peak = bars[i].close;
      return peak > 0 ? bars[idx].close / peak - 1 : null;
    }

    case 'reg_slope':
    case 'r_squared': {
      if (idx < n - 1 || n < 3) return null;
      const xMean = (n - 1) / 2;
      let ySum = 0;
      const ys: number[] = [];
      for (let i = 0; i < n; i++) {
        const c = bars[idx - n + 1 + i].close;
        if (c <= 0) return null;
        const y = Math.log(c);
        ys.push(y);
        ySum += y;
      }
      const yMean = ySum / n;
      let sxx = 0;
      let syy = 0;
      let sxy = 0;
      for (let i = 0; i < n; i++) {
        const dx = i - xMean;
        const dy = ys[i] - yMean;
        sxx += dx * dx;
        syy += dy * dy;
        sxy += dx * dy;
      }
      if (sxx === 0) return null;
      if (spec.id === 'reg_slope') return (sxy / sxx) * 252;
      if (syy === 0) return 0;
      return (sxy * sxy) / (sxx * syy);
    }

    case 'beta':
    case 'correlation': {
      if (!benchmarkCloses || idx < n || n < 5) return null;
      const rs: number[] = [];
      const rb: number[] = [];
      for (let i = idx - n + 1; i <= idx; i++) {
        const c0 = bars[i - 1].close;
        const c1 = bars[i].close;
        const b0 = benchmarkCloses[i - 1];
        const b1 = benchmarkCloses[i];
        if (c0 <= 0 || !b0 || b0 <= 0 || !b1) return null;
        rs.push(c1 / c0 - 1);
        rb.push(b1 / b0 - 1);
      }
      const ms = rs.reduce((a, v) => a + v, 0) / rs.length;
      const mb = rb.reduce((a, v) => a + v, 0) / rb.length;
      let cov = 0;
      let vs = 0;
      let vb = 0;
      for (let i = 0; i < rs.length; i++) {
        cov += (rs[i] - ms) * (rb[i] - mb);
        vs += Math.pow(rs[i] - ms, 2);
        vb += Math.pow(rb[i] - mb, 2);
      }
      if (vb === 0) return null;
      if (spec.id === 'beta') return cov / vb;
      if (vs === 0) return null;
      return cov / Math.sqrt(vs * vb);
    }

    default:
      return null;
  }
}
