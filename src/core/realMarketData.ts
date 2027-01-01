import { HISTORICAL_POOL_END, HISTORICAL_POOL_START } from './constants';
import { canonicalJson, syncHash } from './rng';
import type { Dataset, InstrumentData, OHLCVBar } from './types';

export const REAL_MARKET_DATASET_ID = 'ds_market_etf_1995_2016';
export const REAL_MARKET_DATA_URL = '/data/market_data_1995_2016.json';

export const REAL_MARKET_ATTRIBUTION = {
  provider: 'Yahoo Finance',
  sourceUrl: 'https://finance.yahoo.com/',
  apiNote: 'Yahoo Finance v8 Chart API (split-adjusted daily OHLCV, adjusted close, dividends & splits)',
  issuers: [
    'State Street Global Advisors (SPY, GLD)',
    'Invesco (QQQ)',
    'BlackRock iShares (IWM, EFA, EEM, TLT, IEF, SHY)',
  ],
  coverage: `${HISTORICAL_POOL_START} → ${HISTORICAL_POOL_END}`,
  shortBanner: 'Historical ETF market data (1995–2016) • Source: Yahoo Finance',
  disclaimer:
    'Data provided for private quantitative research and education only. No endorsement by Yahoo Finance, State Street Global Advisors, Invesco, or BlackRock iShares is implied. Dividend pay dates are approximated as ex-date + 3 calendar days.',
  attributionFile: 'src/data/DATA_ATTRIBUTION.md',
} as const;

type CompactBarTuple = [
  date: string,
  open: number,
  high: number,
  low: number,
  close: number,
  volume: number,
  adjClose?: number,
];

type CompactDivTuple = [exDate: string, payDate: string, amount: number];
type CompactSplitTuple = [exDate: string, ratio: number];

interface CompactInstrument {
  symbol: string;
  name: string;
  issuer: string;
  assetClass: InstrumentData['assetClass'];
  currency: string;
  exchange: string;
  sector?: string;
  bars: CompactBarTuple[];
  dividends: CompactDivTuple[];
  splits: CompactSplitTuple[];
}

export interface CompactMarketDatasetFile {
  schemaVersion: number;
  datasetId: string;
  name: string;
  provider: string;
  source: string;
  attribution: string;
  retrievedAt: string;
  timezone: string;
  calendar: string;
  currency: string;
  startDate: string;
  endDate: string;
  historicalPoolEnd: string;
  symbolCount: number;
  barCount: number;
  dividendCount: number;
  splitCount: number;
  instruments: Record<string, CompactInstrument>;
}

/**
 * Decodes the bundled compact JSON snapshot into a strict QUANTLAB Dataset.
 * Strictly enforces the historical pool boundary [HISTORICAL_POOL_START, HISTORICAL_POOL_END].
 */
export function buildRealMarketDataset(raw: CompactMarketDatasetFile): Dataset {
  const instruments: Record<string, InstrumentData> = {};
  let totalBars = 0;
  let minDate = HISTORICAL_POOL_END;
  let maxDate = HISTORICAL_POOL_START;

  for (const [sym, item] of Object.entries(raw.instruments)) {
    const bars: OHLCVBar[] = [];
    for (const row of item.bars) {
      const [date, open, high, low, close, volume, adjClose] = row;
      if (date < HISTORICAL_POOL_START || date > HISTORICAL_POOL_END) continue;
      if (date < minDate) minDate = date;
      if (date > maxDate) maxDate = date;
      const bar: OHLCVBar = { date, open, high, low, close, volume };
      if (typeof adjClose === 'number' && Number.isFinite(adjClose) && adjClose > 0) {
        bar.adjClose = adjClose;
      }
      bars.push(bar);
    }

    const dividends = (item.dividends ?? [])
      .filter(([exDate, , amount]) => exDate >= HISTORICAL_POOL_START && exDate <= HISTORICAL_POOL_END && amount > 0)
      .map(([exDate, payDate, amount]) => ({
        symbol: sym,
        exDate,
        payDate,
        amount,
        currency: item.currency || 'USD',
      }));

    const splits = (item.splits ?? [])
      .filter(([exDate, ratio]) => exDate >= HISTORICAL_POOL_START && exDate <= HISTORICAL_POOL_END && ratio > 0)
      .map(([exDate, ratio]) => ({
        symbol: sym,
        exDate,
        ratio,
      }));

    totalBars += bars.length;
    instruments[sym] = {
      symbol: sym,
      name: item.name,
      assetClass: item.assetClass,
      currency: item.currency || 'USD',
      exchange: item.exchange,
      tradable: true,
      sector: item.sector ? `${item.sector} (${item.issuer})` : item.issuer,
      bars,
      splits,
      dividends,
    };
  }

  const symbolCount = Object.keys(instruments).length;
  const fingerprintPayload = {
    id: REAL_MARKET_DATASET_ID,
    provider: raw.provider,
    retrievedAt: raw.retrievedAt,
    startDate: minDate,
    endDate: maxDate,
    symbolCount,
    barCount: totalBars,
    dividendCount: raw.dividendCount,
    splitCount: raw.splitCount,
    firstCloses: Object.entries(instruments)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([sym, inst]) => [sym, inst.bars[0]?.close ?? 0, inst.bars[inst.bars.length - 1]?.close ?? 0]),
  };

  return {
    meta: {
      id: REAL_MARKET_DATASET_ID,
      name: raw.name || 'US Multi-Asset ETF Historical Panel (1995–2016)',
      workspace: 'research',
      provider: raw.provider || 'Yahoo Finance',
      source: raw.source || REAL_MARKET_ATTRIBUTION.apiNote,
      retrievedAt: raw.retrievedAt,
      timezone: raw.timezone || 'America/New_York',
      calendar: raw.calendar || 'NYSE',
      currency: raw.currency || 'USD',
      // Yahoo Finance OHLCV and dividend amounts are already split-adjusted.
      // Setting 'split_adjusted' prevents the engine from double-applying splits.
      adjustmentConvention: 'split_adjusted',
      permittedUse: 'historical_research',
      snapshotVersion: raw.schemaVersion || 1,
      fingerprint: syncHash(canonicalJson(fingerprintPayload)),
      startDate: minDate,
      endDate: maxDate,
      symbolCount,
      barCount: totalBars,
      readiness: 'verified',
      warnings: [
        raw.attribution || REAL_MARKET_ATTRIBUTION.disclaimer,
        'Prices and dividend amounts are split-adjusted from Yahoo Finance; split events are stored for auditability and not re-applied.',
        'Dividend payment dates are approximated as ex-date + 3 calendar days.',
      ],
      synthetic: false,
    },
    instruments,
  };
}

let cachedPromise: Promise<Dataset> | null = null;

/**
 * Fetches and decodes the bundled static ETF dataset from /data/market_data_1995_2016.json.
 */
export function loadRealMarketDataset(): Promise<Dataset> {
  if (!cachedPromise) {
    cachedPromise = fetch(REAL_MARKET_DATA_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load bundled market data (HTTP ${res.status})`);
        return res.json() as Promise<CompactMarketDatasetFile>;
      })
      .then((raw) => buildRealMarketDataset(raw))
      .catch((err) => {
        cachedPromise = null;
        throw err;
      });
  }
  return cachedPromise;
}
