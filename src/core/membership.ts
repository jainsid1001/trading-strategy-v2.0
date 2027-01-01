import { HISTORICAL_POOL_END, HISTORICAL_POOL_START } from './constants';
import { canonicalJson, syncHash } from './rng';
import type { CompactMarketDatasetFile } from './realMarketData';
import type { Dataset, InstrumentData, OHLCVBar } from './types';

export type PitIndexId = 'SP500' | 'DJIA' | 'NASDAQ100';

export const PIT_MEMBERSHIP_URL = '/data/pit_membership.json';
export const DJIA_STOCKS_URL = '/data/djia_stocks_1995_2016.json';
export const DJIA_DATASET_ID = 'ds_djia_pit_1995_2016';

export type PitIntervalTuple = [ticker: string, name: string, start: string, end: string];

export interface PitMemberEntry {
  ticker: string;
  name: string;
  start: string;
  end: string;
}

export interface PitIndexRecord {
  id: PitIndexId;
  name: string;
  shortName: string;
  startDate: string;
  endDate: string;
  source: string;
  sourceUrl: string;
  license: string;
  coverageNote: string;
  uniqueTickers: number;
  intervals: PitIntervalTuple[];
}

export interface PitMembershipFile {
  schemaVersion: number;
  generatedAt: string;
  historicalPoolStart: string;
  historicalPoolEnd: string;
  indices: Record<PitIndexId, PitIndexRecord>;
}

export interface PitCoverageReport {
  indexId: PitIndexId;
  date: string;
  indexStartDate: string;
  beforeCoverageStart: boolean;
  totalMembers: number;
  coveredMembers: number;
  missingMembers: number;
  coveragePct: number;
  covered: PitMemberEntry[];
  missing: PitMemberEntry[];
}

export interface DjiaMissingSymbol {
  ticker: string;
  name: string;
  reason: string;
}

export interface CompactDjiaDatasetFile extends CompactMarketDatasetFile {
  aliases?: Record<string, string>;
  missingSymbols?: DjiaMissingSymbol[];
}

/**
 * Returns every constituent active in `indexId` on `date` (inclusive [start, end]).
 * Strictly enforces point-in-time boundaries — no look-ahead additions.
 */
export function getPitMembersOnDate(
  pit: PitMembershipFile,
  indexId: PitIndexId,
  date: string
): PitMemberEntry[] {
  const idx = pit.indices[indexId];
  if (!idx) return [];
  const seen = new Set<string>();
  const out: PitMemberEntry[] = [];
  for (const [ticker, name, start, end] of idx.intervals) {
    if (start <= date && date <= end && !seen.has(ticker)) {
      seen.add(ticker);
      out.push({ ticker, name, start, end });
    }
  }
  out.sort((a, b) => a.ticker.localeCompare(b.ticker));
  return out;
}

export function getPitMemberSetOnDate(
  pit: PitMembershipFile,
  indexId: PitIndexId,
  date: string
): Set<string> {
  const idx = pit.indices[indexId];
  const set = new Set<string>();
  if (!idx) return set;
  for (const [ticker, , start, end] of idx.intervals) {
    if (start <= date && date <= end) set.add(ticker);
  }
  return set;
}

/**
 * Measures exact point-in-time price coverage & survivorship gaps for a given index and date.
 */
export function getPitCoverageReport(
  pit: PitMembershipFile,
  indexId: PitIndexId,
  date: string,
  availableSymbols: Iterable<string>
): PitCoverageReport {
  const idx = pit.indices[indexId];
  const avail = new Set<string>();
  for (const s of availableSymbols) avail.add(s.toUpperCase());

  const beforeCoverageStart = date < idx.startDate;
  const members = beforeCoverageStart ? [] : getPitMembersOnDate(pit, indexId, date);
  const covered: PitMemberEntry[] = [];
  const missing: PitMemberEntry[] = [];

  for (const m of members) {
    if (avail.has(m.ticker.toUpperCase())) covered.push(m);
    else missing.push(m);
  }

  return {
    indexId,
    date,
    indexStartDate: idx.startDate,
    beforeCoverageStart,
    totalMembers: members.length,
    coveredMembers: covered.length,
    missingMembers: missing.length,
    coveragePct: members.length > 0 ? Math.round((covered.length / members.length) * 1000) / 10 : 0,
    covered,
    missing,
  };
}

/**
 * Decodes the bundled Dow Jones 30 historical price panel (1995-01-03 -> 2016-12-14).
 * Resolves continuing ticker aliases (ALD->HON, CHV->CVX, XON->XOM) without duplicating JSON bars.
 * Marks readiness='limited' honestly because 9 delisted/reused/re-IPO names are absent.
 */
export function buildDjiaStockDataset(raw: CompactDjiaDatasetFile): Dataset {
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

  // Attach continuing ticker aliases (same corporate entity, renamed ticker)
  const aliases = raw.aliases ?? {};
  for (const [legacySym, canonicalSym] of Object.entries(aliases)) {
    const target = instruments[canonicalSym];
    if (!target || instruments[legacySym]) continue;
    instruments[legacySym] = {
      ...target,
      symbol: legacySym,
      name: `${target.name} (historical ticker ${legacySym}→${canonicalSym})`,
      sector: `DJIA Historical Alias (${legacySym}→${canonicalSym})`,
    };
  }

  const missingList = raw.missingSymbols ?? [];
  const symbolCount = Object.keys(instruments).length;
  const fingerprintPayload = {
    id: DJIA_DATASET_ID,
    provider: raw.provider,
    retrievedAt: raw.retrievedAt,
    startDate: minDate,
    endDate: maxDate,
    symbolCount,
    barCount: totalBars,
    missing: missingList.map((m) => m.ticker).sort(),
  };

  return {
    meta: {
      id: DJIA_DATASET_ID,
      name: raw.name || 'Dow Jones 30 Historical Stocks (1995–2016, Point-in-Time)',
      workspace: 'research',
      provider: raw.provider || 'Yahoo Finance',
      source: raw.source || 'Yahoo Finance v8 Chart API + Wikipedia DJIA PIT Membership (CC BY-SA 4.0)',
      retrievedAt: raw.retrievedAt,
      timezone: raw.timezone || 'America/New_York',
      calendar: raw.calendar || 'NYSE',
      currency: raw.currency || 'USD',
      adjustmentConvention: 'split_adjusted',
      permittedUse: 'historical_research',
      snapshotVersion: raw.schemaVersion || 1,
      fingerprint: syncHash(canonicalJson(fingerprintPayload)),
      startDate: minDate,
      endDate: maxDate,
      symbolCount,
      barCount: totalBars,
      // Honestly flagged 'limited' due to 9 delisted/reused/re-IPO names absent from Yahoo Finance
      readiness: 'limited',
      warnings: [
        raw.attribution,
        missingList.length > 0
          ? `Missing/excluded delisted, bankrupt, or ticker-reused DJIA components (${missingList.length}): ${missingList.map((m) => m.ticker).join(', ')}. Results are NOT survivorship-bias-free.`
          : 'All DJIA components resolved.',
        'Continuing ticker aliases mapped in-memory without duplicating JSON bars: ALD→HON, CHV→CVX, XON→XOM.',
        'Prices and dividends are split-adjusted from Yahoo Finance; dividend pay dates approximated as ex-date + 3 calendar days.',
      ],
      synthetic: false,
    },
    instruments,
  };
}

let cachedPitPromise: Promise<PitMembershipFile> | null = null;
export function loadPitMembership(): Promise<PitMembershipFile> {
  if (!cachedPitPromise) {
    cachedPitPromise = fetch(PIT_MEMBERSHIP_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load PIT membership (HTTP ${res.status})`);
        return res.json() as Promise<PitMembershipFile>;
      })
      .catch((err) => {
        cachedPitPromise = null;
        throw err;
      });
  }
  return cachedPitPromise;
}

let cachedDjiaPromise: Promise<{ dataset: Dataset; missingSymbols: DjiaMissingSymbol[] }> | null = null;
export function loadDjiaStockDataset(): Promise<{ dataset: Dataset; missingSymbols: DjiaMissingSymbol[] }> {
  if (!cachedDjiaPromise) {
    cachedDjiaPromise = fetch(DJIA_STOCKS_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load DJIA stock panel (HTTP ${res.status})`);
        return res.json() as Promise<CompactDjiaDatasetFile>;
      })
      .then((raw) => ({
        dataset: buildDjiaStockDataset(raw),
        missingSymbols: raw.missingSymbols ?? [],
      }))
      .catch((err) => {
        cachedDjiaPromise = null;
        throw err;
      });
  }
  return cachedDjiaPromise;
}
