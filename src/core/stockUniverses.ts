import { HISTORICAL_POOL_END, HISTORICAL_POOL_START } from './constants';
import { canonicalJson, syncHash } from './rng';
import type { Dataset, DividendEvent, InstrumentData, OHLCVBar, SplitEvent } from './types';

export const US_STOCKS_DATASET_ID = 'ds_us_largecap_stocks_1995_2016';
export const US_STOCKS_DATA_URL = '/data/us_stocks_1995_2016.json';
export const CUSTOM_STOCKS_DATASET_PREFIX = 'ds_custom_stocks_';

type IndexedBarTuple = [
  dateIdx: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume: number,
  adjClose?: number,
];

type CompactDivTuple = [exDate: string, payDate: string, amount: number];
type CompactSplitTuple = [exDate: string, ratio: number];

interface CompactIndexedInstrument {
  symbol: string;
  name: string;
  issuer: string;
  assetClass: InstrumentData['assetClass'];
  currency: string;
  exchange: string;
  sector?: string;
  bars: IndexedBarTuple[];
  dividends: CompactDivTuple[];
  splits: CompactSplitTuple[];
}

export interface CompactUsStocksFile {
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
  missingSymbols?: Array<{ ticker: string; reason: string }>;
  dates: string[];
  instruments: Record<string, CompactIndexedInstrument>;
}

export interface StockBasketPreset {
  id: string;
  label: string;
  description: string;
  sectors?: string[];
  symbols?: string[];
}

export const STOCK_BASKETS: StockBasketPreset[] = [
  {
    id: 'all',
    label: 'All 120 Stocks',
    description: 'Full S&P 500 / Nasdaq-100 / DJIA curated individual equity universe.',
  },
  {
    id: 'tech_growth',
    label: 'Tech & Semis',
    description: 'Software, internet, hardware, and semiconductor leaders.',
    sectors: ['Technology'],
  },
  {
    id: 'nasdaq_leaders',
    label: 'Growth Leaders',
    description: 'High-beta secular compounders (AAPL, MSFT, NVDA, AMZN, GOOGL, NFLX, CRM, etc.).',
    symbols: [
      'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'INTC', 'CSCO', 'ORCL', 'ADBE',
      'QCOM', 'TXN', 'AMAT', 'MU', 'AMD', 'INTU', 'CRM', 'NFLX', 'EBAY', 'BKNG',
      'GILD', 'BIIB', 'AMGN', 'REGN', 'SBUX', 'NKE', 'COST', 'V', 'MA',
    ],
  },
  {
    id: 'healthcare',
    label: 'Healthcare',
    description: 'Pharma, biotech, medical devices, and managed care.',
    sectors: ['Healthcare'],
  },
  {
    id: 'financials',
    label: 'Financials',
    description: 'Banks, brokers, payments, insurers, and ratings agencies.',
    sectors: ['Financials'],
  },
  {
    id: 'consumer',
    label: 'Consumer',
    description: 'Consumer staples, retail, restaurants, and media.',
    sectors: ['Consumer Staples', 'Consumer Discretionary', 'Communication Services'],
  },
  {
    id: 'industrials',
    label: 'Industrials',
    description: 'Aerospace, defense, machinery, rails, and logistics.',
    sectors: ['Industrials'],
  },
  {
    id: 'energy_materials',
    label: 'Energy & Mat.',
    description: 'Integrated oil, E&P, oilfield services, chemicals, and metals.',
    sectors: ['Energy', 'Materials'],
  },
  {
    id: 'defensives',
    label: 'Utilities & REITs',
    description: 'Regulated utilities, telecom, real estate, and staples blue-chips.',
    symbols: [
      'NEE', 'DUK', 'SO', 'D', 'AEP', 'SPG', 'PSA', 'AMT', 'VZ', 'T',
      'PG', 'KO', 'PEP', 'CL', 'JNJ', 'KMB', 'GIS', 'WMT', 'MCD', 'MO',
    ],
  },
];

/**
 * Filters a stock dataset down to tradable individual equity tickers matching a basket preset.
 * Always excludes benchmark/defensive ETFs (SPY, SHY).
 */
export function resolveStockBasketSymbols(dataset: Dataset, basketId: string): string[] {
  const equities = Object.values(dataset.instruments)
    .filter((inst) => inst.assetClass === 'equity' && inst.tradable && inst.bars.length > 0)
    .sort((a, b) => a.symbol.localeCompare(b.symbol));

  const preset = STOCK_BASKETS.find((b) => b.id === basketId);
  if (!preset || preset.id === 'all') return equities.map((e) => e.symbol);
  if (preset.symbols && preset.symbols.length > 0) {
    const allowed = new Set(preset.symbols.map((s) => s.toUpperCase()));
    return equities.filter((e) => allowed.has(e.symbol.toUpperCase())).map((e) => e.symbol);
  }
  if (preset.sectors && preset.sectors.length > 0) {
    const sectorSet = new Set(preset.sectors.map((s) => s.toLowerCase()));
    return equities
      .filter((e) => e.sector && sectorSet.has(e.sector.toLowerCase()))
      .map((e) => e.symbol);
  }
  return equities.map((e) => e.symbol);
}

/**
 * Decodes the bundled date-indexed US Large-Cap Individual Stocks panel into a strict Dataset.
 */
export function buildUsStocksDataset(raw: CompactUsStocksFile): Dataset {
  const dates = raw.dates ?? [];
  const instruments: Record<string, InstrumentData> = {};
  let totalBars = 0;
  let minDate = HISTORICAL_POOL_END;
  let maxDate = HISTORICAL_POOL_START;

  for (const [sym, item] of Object.entries(raw.instruments)) {
    const bars: OHLCVBar[] = [];
    for (const row of item.bars) {
      const [dateIdx, open, high, low, close, volume, adjClose] = row;
      const date = dates[dateIdx];
      if (!date || date < HISTORICAL_POOL_START || date > HISTORICAL_POOL_END) continue;
      if (date < minDate) minDate = date;
      if (date > maxDate) maxDate = date;
      const bar: OHLCVBar = { date, open, high, low, close, volume };
      if (typeof adjClose === 'number' && Number.isFinite(adjClose) && adjClose > 0) {
        bar.adjClose = adjClose;
      }
      bars.push(bar);
    }

    const dividends: DividendEvent[] = (item.dividends ?? [])
      .filter(([exDate, , amount]) => exDate >= HISTORICAL_POOL_START && exDate <= HISTORICAL_POOL_END && amount > 0)
      .map(([exDate, payDate, amount]) => ({
        symbol: sym,
        exDate,
        payDate,
        amount,
        currency: item.currency || 'USD',
      }));

    const splits: SplitEvent[] = (item.splits ?? [])
      .filter(([exDate, ratio]) => exDate >= HISTORICAL_POOL_START && exDate <= HISTORICAL_POOL_END && ratio > 0)
      .map(([exDate, ratio]) => ({ symbol: sym, exDate, ratio }));

    totalBars += bars.length;
    instruments[sym] = {
      symbol: sym,
      name: item.name,
      assetClass: item.assetClass,
      currency: item.currency || 'USD',
      exchange: item.exchange || 'US',
      tradable: true,
      sector: item.sector,
      bars,
      splits,
      dividends,
    };
  }

  const symbolCount = Object.keys(instruments).length;
  const equityCount = Object.values(instruments).filter((i) => i.assetClass === 'equity').length;
  const fingerprintPayload = {
    id: US_STOCKS_DATASET_ID,
    provider: raw.provider,
    retrievedAt: raw.retrievedAt,
    startDate: minDate,
    endDate: maxDate,
    symbolCount,
    barCount: totalBars,
  };

  return {
    meta: {
      id: US_STOCKS_DATASET_ID,
      name: raw.name || `US Large-Cap Individual Stocks (${equityCount} tickers, 1995–2016)`,
      workspace: 'research',
      provider: raw.provider || 'Yahoo Finance',
      source: raw.source || 'Yahoo Finance v8 Chart API',
      retrievedAt: raw.retrievedAt,
      timezone: raw.timezone || 'America/New_York',
      calendar: raw.calendar || 'NYSE',
      currency: raw.currency || 'USD',
      adjustmentConvention: 'split_adjusted',
      permittedUse: 'historical_research',
      snapshotVersion: raw.schemaVersion || 2,
      fingerprint: syncHash(canonicalJson(fingerprintPayload)),
      startDate: minDate,
      endDate: maxDate,
      symbolCount,
      barCount: totalBars,
      // Honestly flagged 'limited' because curated large-cap panel excludes delisted/bankrupt companies
      readiness: 'limited',
      warnings: [
        raw.attribution,
        'Prices and dividends are split-adjusted from Yahoo Finance; split events are stored for auditability and not re-applied.',
        'Dividend payment dates are approximated as ex-date + 3 calendar days.',
      ],
      synthetic: false,
    },
    instruments,
  };
}

let cachedUsStocksPromise: Promise<Dataset> | null = null;

export function loadUsStocksDataset(): Promise<Dataset> {
  if (!cachedUsStocksPromise) {
    cachedUsStocksPromise = fetch(US_STOCKS_DATA_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load US individual stocks dataset (HTTP ${res.status})`);
        return res.json() as Promise<CompactUsStocksFile>;
      })
      .then((raw) => buildUsStocksDataset(raw))
      .catch((err) => {
        cachedUsStocksPromise = null;
        throw err;
      });
  }
  return cachedUsStocksPromise;
}

export interface FetchSymbolsResponse {
  provider: string;
  boundaryApplied: string;
  retrievedAt: string;
  loadedCount: number;
  missing: Array<{ symbol: string; reason: string }>;
  instruments: Record<string, InstrumentData>;
}

/**
 * Fetches arbitrary real US stock tickers from our server-side Yahoo Finance proxy
 * in safe chunks of 25 symbols/request (strictly bounded to 1995-01-03 → 2016-12-14).
 */
export async function fetchCustomTickersBatch(
  rawSymbols: string[],
  startDate = HISTORICAL_POOL_START,
  endDate = HISTORICAL_POOL_END
): Promise<FetchSymbolsResponse> {
  const cleaned = Array.from(
    new Set(
      rawSymbols
        .map((s) => s.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, ''))
        .filter((s) => s.length > 0 && s.length <= 12)
    )
  );
  if (cleaned.length === 0) {
    throw new Error('Enter at least one valid ticker symbol (e.g., AAPL, MSFT, NVDA).');
  }

  const allInstruments: Record<string, InstrumentData> = {};
  const allMissing: Array<{ symbol: string; reason: string }> = [];
  let retrievedAt = new Date().toISOString();

  for (let i = 0; i < cleaned.length; i += 25) {
    const chunk = cleaned.slice(i, i + 25);
    const resp = await fetch('/api/market-data/fetch-symbols', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbols: chunk, startDate, endDate }),
    });
    if (!resp.ok) {
      const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || `Market data fetch failed (HTTP ${resp.status})`);
    }
    const json = (await resp.json()) as FetchSymbolsResponse;
    retrievedAt = json.retrievedAt;
    Object.assign(allInstruments, json.instruments);
    allMissing.push(...(json.missing ?? []));
  }

  return {
    provider: 'Yahoo Finance',
    boundaryApplied: endDate > HISTORICAL_POOL_END ? HISTORICAL_POOL_END : endDate,
    retrievedAt,
    loadedCount: Object.keys(allInstruments).length,
    missing: allMissing,
    instruments: allInstruments,
  };
}

/**
 * Wraps fetched custom individual tickers into a strict QUANTLAB Dataset,
 * automatically attaching SPY benchmark and SHY defensive proxy from reference datasets if needed.
 */
export function buildCustomStockDataset(
  fetched: FetchSymbolsResponse,
  referenceDatasets: Dataset[],
  customLabel?: string
): { dataset: Dataset; symbols: string[] } {
  const instruments: Record<string, InstrumentData> = { ...fetched.instruments };
  const userSymbols = Object.keys(fetched.instruments).sort();

  // Attach SPY benchmark and SHY defensive fallback from local datasets if absent
  for (const refSym of ['SPY', 'SHY']) {
    if (!instruments[refSym]) {
      for (const refDs of referenceDatasets) {
        if (refDs.instruments[refSym]) {
          instruments[refSym] = refDs.instruments[refSym];
          break;
        }
      }
    }
  }

  let totalBars = 0;
  let minDate = HISTORICAL_POOL_END;
  let maxDate = HISTORICAL_POOL_START;
  for (const inst of Object.values(instruments)) {
    totalBars += inst.bars.length;
    if (inst.bars.length > 0) {
      if (inst.bars[0].date < minDate) minDate = inst.bars[0].date;
      const last = inst.bars[inst.bars.length - 1].date;
      if (last > maxDate) maxDate = last;
    }
  }

  const symbolCount = Object.keys(instruments).length;
  const sig = syncHash(userSymbols.join(','));
  const id = `${CUSTOM_STOCKS_DATASET_PREFIX}${sig}`;

  const dataset: Dataset = {
    meta: {
      id,
      name: customLabel || `Custom Stocks (${userSymbols.length} tickers: ${userSymbols.slice(0, 4).join(', ')}${userSymbols.length > 4 ? '…' : ''})`,
      workspace: 'research',
      provider: 'Yahoo Finance',
      source: 'Live fetch via /api/market-data/fetch-symbols (Yahoo Finance v8 Chart API)',
      retrievedAt: fetched.retrievedAt,
      timezone: 'America/New_York',
      calendar: 'NYSE',
      currency: 'USD',
      adjustmentConvention: 'split_adjusted',
      permittedUse: 'historical_research',
      snapshotVersion: 1,
      fingerprint: syncHash(canonicalJson({ id, userSymbols, totalBars, minDate, maxDate })),
      startDate: minDate,
      endDate: maxDate,
      symbolCount,
      barCount: totalBars,
      readiness: 'limited',
      warnings: [
        'Custom user-selected stock universe fetched from Yahoo Finance (1995-01-03 → 2016-12-14). Subject to selection and survivorship bias.',
        fetched.missing.length > 0
          ? `Unavailable tickers (${fetched.missing.length}): ${fetched.missing.map((m) => m.symbol).join(', ')}.`
          : 'All requested tickers loaded successfully.',
      ],
      synthetic: false,
    },
    instruments,
  };

  return { dataset, symbols: userSymbols };
}
