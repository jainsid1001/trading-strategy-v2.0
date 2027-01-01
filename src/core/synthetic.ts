import { generateTradingDates } from './calendar';
import { PRACTICE_BENCHMARK, PRACTICE_END_DATE, PRACTICE_SEED } from './constants';
import { createNormalRng, createRng, syncHash } from './rng';
import type { Dataset, DividendEvent, InstrumentData, OHLCVBar } from './types';

interface RegimePhase {
  endFrac: number;
  drift: number; // annualized
  vol: number; // annualized
}

interface SynthProfile {
  symbol: string;
  name: string;
  sector: string;
  startPrice: number;
  beta: number;
  baseDrift: number;
  baseVol: number;
  gapVol: number;
  dividendYield: number;
  phases: RegimePhase[];
}

const PROFILES: SynthProfile[] = [
  {
    symbol: 'SIM_A',
    name: 'Synthetic Growth Factor A',
    sector: 'Fictional Tech',
    startPrice: 48,
    beta: 1.15,
    baseDrift: 0.085,
    baseVol: 0.21,
    gapVol: 0.008,
    dividendYield: 0.006,
    phases: [
      { endFrac: 0.2, drift: -0.14, vol: 0.29 },
      { endFrac: 0.48, drift: 0.19, vol: 0.16 },
      { endFrac: 0.59, drift: -0.32, vol: 0.36 },
      { endFrac: 0.82, drift: 0.21, vol: 0.17 },
      { endFrac: 1.0, drift: 0.06, vol: 0.19 },
    ],
  },
  {
    symbol: 'SIM_B',
    name: 'Synthetic Cyclical Basket B',
    sector: 'Fictional Industrials',
    startPrice: 62,
    beta: 1.05,
    baseDrift: 0.075,
    baseVol: 0.19,
    gapVol: 0.0065,
    dividendYield: 0.018,
    phases: [
      { endFrac: 0.18, drift: 0.04, vol: 0.21 },
      { endFrac: 0.46, drift: 0.16, vol: 0.15 },
      { endFrac: 0.58, drift: -0.38, vol: 0.38 },
      { endFrac: 0.78, drift: 0.17, vol: 0.18 },
      { endFrac: 1.0, drift: 0.02, vol: 0.2 },
    ],
  },
  {
    symbol: 'SIM_C',
    name: 'Synthetic Defensive Basket C',
    sector: 'Fictional Utilities',
    startPrice: 36,
    beta: 0.55,
    baseDrift: 0.062,
    baseVol: 0.125,
    gapVol: 0.004,
    dividendYield: 0.032,
    phases: [
      { endFrac: 0.22, drift: 0.09, vol: 0.13 },
      { endFrac: 0.5, drift: 0.05, vol: 0.11 },
      { endFrac: 0.62, drift: -0.11, vol: 0.2 },
      { endFrac: 0.85, drift: 0.1, vol: 0.11 },
      { endFrac: 1.0, drift: 0.07, vol: 0.12 },
    ],
  },
  {
    symbol: 'SIM_D',
    name: 'Synthetic Treasury Proxy D',
    sector: 'Fictional Fixed Income',
    startPrice: 80,
    beta: -0.22,
    baseDrift: 0.048,
    baseVol: 0.095,
    gapVol: 0.003,
    dividendYield: 0.035,
    phases: [
      { endFrac: 0.22, drift: 0.11, vol: 0.09 },
      { endFrac: 0.48, drift: 0.01, vol: 0.085 },
      { endFrac: 0.6, drift: 0.18, vol: 0.13 },
      { endFrac: 0.8, drift: 0.03, vol: 0.09 },
      { endFrac: 1.0, drift: 0.04, vol: 0.095 },
    ],
  },
];

function roundPrice(v: number): number {
  return Math.max(1.0, Math.round(v * 100) / 100);
}

/**
 * Generates 15 complete years (2001-01-02 to 2015-12-31) plus ~18 months warm-up
 * (from 1999-07-01) of deterministic fictional daily OHLCV for SIM_A..D and SIM_BENCH.
 * Uses a fixed seed (never tuned for attractive performance).
 */
export function generatePracticeDataset(seed = PRACTICE_SEED): Dataset {
  const dates = generateTradingDates('1999-07-01', PRACTICE_END_DATE);
  const n = dates.length;
  const dt = 1 / 252;
  const sqrtDt = Math.sqrt(dt);

  const norm = createNormalRng(seed);
  const uni = createRng(seed ^ 0x9e3779b9);

  // Market factor with varied cycles, drawdowns, and recoveries
  const mktShocks: number[] = new Array(n);
  const mktBars: OHLCVBar[] = new Array(n);
  const mktDivs: DividendEvent[] = [];
  let mktClose = 100;

  for (let i = 0; i < n; i++) {
    const frac = i / n;
    let drift = 0.075;
    let vol = 0.15;
    if (frac < 0.19) {
      drift = -0.1;
      vol = 0.22;
    } else if (frac < 0.49) {
      drift = 0.13;
      vol = 0.125;
    } else if (frac < 0.59) {
      drift = -0.34;
      vol = 0.33;
    } else if (frac < 0.84) {
      drift = 0.16;
      vol = 0.135;
    } else {
      drift = 0.05;
      vol = 0.145;
    }

    const z = norm();
    mktShocks[i] = z;
    const gapZ = norm();
    const gap = gapZ * 0.0045;
    const open = i === 0 ? mktClose : roundPrice(mktClose * (1 + gap));
    const ret = (drift - 0.5 * vol * vol) * dt + vol * sqrtDt * z;
    const close = roundPrice(mktClose * Math.exp(ret));
    const spread = Math.abs(norm()) * vol * sqrtDt * 0.75 + 0.002;
    const high = roundPrice(Math.max(open, close) * (1 + spread * 0.65));
    const low = roundPrice(Math.min(open, close) * Math.max(0.5, 1 - spread * 0.65));
    const volume = Math.round(12_000_000 * (0.65 + uni() * 0.9) * (1 + Math.abs(z) * 0.35));

    mktBars[i] = {
      date: dates[i],
      open,
      high,
      low,
      close,
      volume,
      adjClose: close,
    };
    mktClose = close;
  }

  const instruments: Record<string, InstrumentData> = {
    [PRACTICE_BENCHMARK]: {
      symbol: PRACTICE_BENCHMARK,
      name: 'Synthetic Market Benchmark',
      assetClass: 'synthetic',
      currency: 'USD',
      exchange: 'SYNTH',
      tradable: true,
      sector: 'Broad Synthetic',
      bars: mktBars,
      splits: [],
      dividends: mktDivs,
    },
  };

  for (let pIdx = 0; pIdx < PROFILES.length; pIdx++) {
    const p = PROFILES[pIdx];
    const pNorm = createNormalRng(seed + (pIdx + 1) * 7919);
    const pUni = createRng(seed + (pIdx + 1) * 104729);
    const bars: OHLCVBar[] = new Array(n);
    const divs: DividendEvent[] = [];
    let prevClose = p.startPrice;

    for (let i = 0; i < n; i++) {
      const frac = i / n;
      const phase = p.phases.find((ph) => frac <= ph.endFrac) ?? p.phases[p.phases.length - 1];
      const idio = pNorm();
      const shock = p.beta * 0.65 * mktShocks[i] + Math.sqrt(Math.max(0.1, 1 - Math.pow(p.beta * 0.65, 2))) * idio;
      const gap = pNorm() * p.gapVol;
      const open = i === 0 ? prevClose : roundPrice(prevClose * (1 + gap));
      const ret = (phase.drift - 0.5 * phase.vol * phase.vol) * dt + phase.vol * sqrtDt * shock;
      const close = roundPrice(prevClose * Math.exp(ret));
      const intra = Math.abs(pNorm()) * phase.vol * sqrtDt * 0.8 + 0.0025;
      const high = roundPrice(Math.max(open, close) * (1 + intra * 0.6));
      const low = roundPrice(Math.min(open, close) * Math.max(0.5, 1 - intra * 0.6));
      const volume = Math.round(1_500_000 * (0.5 + pUni() * 1.2) * (1 + Math.abs(shock) * 0.4));

      bars[i] = {
        date: dates[i],
        open,
        high,
        low,
        close,
        volume,
        adjClose: close,
      };
      prevClose = close;
    }

    instruments[p.symbol] = {
      symbol: p.symbol,
      name: p.name,
      assetClass: 'synthetic',
      currency: 'USD',
      exchange: 'SYNTH',
      tradable: true,
      sector: p.sector,
      bars,
      splits: [],
      dividends: divs,
    };
  }

  const totalBars = Object.values(instruments).reduce((acc, inst) => acc + inst.bars.length, 0);
  const fingerprint = syncHash(
    `practice:${seed}:${n}:${Object.keys(instruments)
      .sort()
      .map((s) => `${s}:${instruments[s].bars[0].close}:${instruments[s].bars[n - 1].close}`)
      .join('|')}`
  );

  return {
    meta: {
      id: 'ds_practice_default',
      name: 'Synthetic Practice Dataset (15Y + Warm-up)',
      workspace: 'practice',
      provider: 'QUANTLAB Deterministic Generator',
      source: `seed:${seed}`,
      retrievedAt: '2026-01-01T00:00:00.000Z',
      timezone: 'America/New_York',
      calendar: 'SYNTH_US_EQUITY',
      currency: 'USD',
      adjustmentConvention: 'synthetic',
      permittedUse: 'practice_only',
      snapshotVersion: 1,
      fingerprint,
      startDate: dates[0],
      endDate: dates[n - 1],
      symbolCount: Object.keys(instruments).length,
      barCount: totalBars,
      readiness: 'verified',
      warnings: [
        'Synthetic practice data generated with a fixed seed. Contains no real market prices or investment evidence.',
      ],
      synthetic: true,
      seed,
    },
    instruments,
  };
}

/**
 * Generates a lightweight scalable benchmark dataset with `count` fictional instruments
 * for ingestion stress testing (Section 10: >500 instruments).
 */
export function generateScalableSyntheticUniverse(count = 510, sessions = 260, seed = 9901): Dataset {
  const dates = generateTradingDates('2010-01-04', '2011-01-14').slice(0, sessions);
  const instruments: Record<string, InstrumentData> = {};
  const rng = createRng(seed);

  for (let i = 0; i < count; i++) {
    const sym = `SYN_${String(i + 1).padStart(4, '0')}`;
    const bars: OHLCVBar[] = new Array(dates.length);
    let c = 20 + rng() * 180;
    for (let d = 0; d < dates.length; d++) {
      const o = roundPrice(c * (1 + (rng() - 0.5) * 0.01));
      const nc = roundPrice(o * (1 + (rng() - 0.495) * 0.03));
      bars[d] = {
        date: dates[d],
        open: o,
        high: roundPrice(Math.max(o, nc) * (1 + rng() * 0.01)),
        low: roundPrice(Math.min(o, nc) * (1 - rng() * 0.01)),
        close: nc,
        volume: Math.round(100000 + rng() * 900000),
      };
      c = nc;
    }
    instruments[sym] = {
      symbol: sym,
      name: `Synthetic Instrument ${i + 1}`,
      assetClass: 'synthetic',
      currency: 'USD',
      exchange: 'SYNTH',
      tradable: true,
      bars,
      splits: [],
      dividends: [],
    };
  }

  return {
    meta: {
      id: `ds_scale_${count}`,
      name: `Scalability Test (${count} synthetic instruments)`,
      workspace: 'practice',
      provider: 'QUANTLAB Scalability Test',
      source: `seed:${seed}`,
      retrievedAt: new Date().toISOString(),
      timezone: 'America/New_York',
      calendar: 'SYNTH_US_EQUITY',
      currency: 'USD',
      adjustmentConvention: 'synthetic',
      permittedUse: 'practice_only',
      snapshotVersion: 1,
      fingerprint: syncHash(`scale:${count}:${sessions}:${seed}`),
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      symbolCount: count,
      barCount: count * dates.length,
      readiness: 'verified',
      warnings: ['Synthetic scalability fixture. Practice only.'],
      synthetic: true,
      seed,
    },
    instruments,
  };
}
