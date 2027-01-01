import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Play, Search } from 'lucide-react';
import { HISTORICAL_POOL_END, HISTORICAL_POOL_START } from '../core/constants';
import {
  DJIA_DATASET_ID,
  getPitCoverageReport,
  loadDjiaStockDataset,
  loadPitMembership,
  type PitIndexId,
  type PitMembershipFile,
} from '../core/membership';
import { canonicalJson, makeId, syncHash } from '../core/rng';
import { createRealMarketMomentumStrategy } from '../core/templates';
import type { Dataset, InstrumentData, StrategyDefinition } from '../core/types';
import { useApp } from '../store/AppContext';

const INDEX_ORDER: PitIndexId[] = ['DJIA', 'SP500', 'NASDAQ100'];

const QUICK_DATES: Array<{ label: string; date: string }> = [
  { label: '1995-01-03', date: '1995-01-03' },
  { label: '1996-01-02', date: '1996-01-02' },
  { label: '2000-03-10', date: '2000-03-10' },
  { label: '2008-09-15', date: '2008-09-15' },
  { label: '2016-12-14', date: '2016-12-14' },
];

export function PitMembershipPanel() {
  const {
    activeDataset,
    datasets,
    saveDataset,
    setActiveDatasetId,
    createStrategy,
    setRoute,
    showToast,
  } = useApp();

  const [pit, setPit] = useState<PitMembershipFile | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [indexId, setIndexId] = useState<PitIndexId>('DJIA');
  const [asOfDate, setAsOfDate] = useState('2008-09-15');
  const [search, setSearch] = useState('');
  const [loadingDjia, setLoadingDjia] = useState(false);
  const [fetchingBatch, setFetchingBatch] = useState(false);
  const [batchNote, setBatchNote] = useState<string | null>(null);

  useEffect(() => {
    loadPitMembership()
      .then((data) => setPit(data))
      .catch((err) => setLoadErr(err instanceof Error ? err.message : 'Unable to load membership file.'));
  }, []);

  const hasDjiaLoaded = useMemo(
    () => datasets.some((d) => d.meta.id === DJIA_DATASET_ID),
    [datasets]
  );

  // Union of all symbols present across the active dataset (or DJIA dataset if loaded)
  const availableSymbols = useMemo(() => {
    const set = new Set<string>();
    if (activeDataset) {
      for (const s of Object.keys(activeDataset.instruments)) set.add(s.toUpperCase());
    }
    return set;
  }, [activeDataset]);

  const idxMeta = pit?.indices[indexId] ?? null;

  const coverage = useMemo(() => {
    if (!pit) return null;
    return getPitCoverageReport(pit, indexId, asOfDate, availableSymbols);
  }, [pit, indexId, asOfDate, availableSymbols]);

  const filteredMembers = useMemo(() => {
    if (!coverage) return [];
    const all = [
      ...coverage.covered.map((m) => ({ ...m, loaded: true })),
      ...coverage.missing.map((m) => ({ ...m, loaded: false })),
    ].sort((a, b) => a.ticker.localeCompare(b.ticker));
    const q = search.trim().toUpperCase();
    if (!q) return all;
    return all.filter((m) => m.ticker.includes(q) || m.name.toUpperCase().includes(q));
  }, [coverage, search]);

  const handleLoadDjia = async () => {
    setLoadingDjia(true);
    setBatchNote(null);
    try {
      const { dataset } = await loadDjiaStockDataset();
      await saveDataset(dataset);
      setActiveDatasetId(dataset.meta.id);
      setIndexId('DJIA');
      showToast(`Loaded Dow Jones 30 panel (${dataset.meta.symbolCount} symbols, ${dataset.meta.barCount.toLocaleString()} bars).`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load Dow Jones 30 panel.', 'error');
    } finally {
      setLoadingDjia(false);
    }
  };

  const handleCreateDjiaPitStrategy = async () => {
    setLoadingDjia(true);
    try {
      let djiaDs = datasets.find((d) => d.meta.id === DJIA_DATASET_ID) ?? null;
      if (!djiaDs) {
        const loaded = await loadDjiaStockDataset();
        djiaDs = loaded.dataset;
        await saveDataset(djiaDs);
      }
      setActiveDatasetId(djiaDs.meta.id);

      const base = createRealMarketMomentumStrategy();
      const stockUniverse = Object.keys(djiaDs.instruments)
        .filter((s) => s !== 'SPY')
        .sort();
      const strat: StrategyDefinition = {
        ...base,
        id: `strat_djia_pit_${makeId('s').slice(-6)}`,
        name: 'Dow Jones 30 PIT Momentum',
        description:
          'Monthly dual-momentum across historical Dow Jones Industrial Average members using point-in-time index membership (1995–2016). Excludes 9 delisted/reused/re-IPO names (BS, EK, GM, S, SBC, TX, UK, WX, Z) — NOT survivorship-bias-free.',
        tags: ['djia', 'point-in-time', 'equities', 'momentum'],
        englishText:
          "At each month's last trading close, evaluate only the active Dow Jones Industrial Average members on that date. Keep stocks with positive 126-session return and hold the top 5 equally weighted, breaking ties alphabetically. Otherwise hold cash. Trade at next open with 5 bp per side.",
        universe: stockUniverse,
        benchmarkSymbol: 'SPY',
        defensiveSymbol: 'CASH',
        pitMembership: { enabled: true, index: 'DJIA' },
        portfolio: {
          ...base.portfolio,
          maxHoldings: 5,
          otherwiseAction: 'cash',
        },
        dateRange: {
          start: '1996-01-02',
          end: HISTORICAL_POOL_END,
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await createStrategy(strat);
      setRoute('builder');
      showToast('Created Dow Jones 30 PIT Momentum strategy. Click Run Backtest to simulate.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create PIT strategy.', 'error');
    } finally {
      setLoadingDjia(false);
    }
  };

  const handleFetchMissingBatch = async () => {
    if (!coverage || coverage.missing.length === 0) return;
    setFetchingBatch(true);
    setBatchNote(null);
    const batchSymbols = coverage.missing.slice(0, 25).map((m) => m.ticker);
    try {
      const resp = await fetch('/api/market-data/fetch-symbols', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbols: batchSymbols,
          startDate: HISTORICAL_POOL_START,
          endDate: HISTORICAL_POOL_END,
        }),
      });
      const json = (await resp.json()) as {
        loadedCount?: number;
        missing?: Array<{ symbol: string; reason: string }>;
        instruments?: Record<string, InstrumentData>;
        error?: string;
      };
      if (!resp.ok || !json.instruments) {
        setBatchNote(json.error || 'Batch fetch failed.');
        return;
      }

      const fetchedEntries = Object.entries(json.instruments);
      if (fetchedEntries.length === 0) {
        setBatchNote(`0 of ${batchSymbols.length} tickers resolved on Yahoo Finance (delisted or unavailable).`);
        return;
      }

      // Merge into a dedicated custom PIT stock dataset (or existing custom one for this index)
      const targetId = `ds_pit_${indexId.toLowerCase()}_custom`;
      const existingCustom = datasets.find((d) => d.meta.id === targetId);
      const mergedInstruments: Record<string, InstrumentData> = {
        ...(existingCustom?.instruments ?? {}),
      };
      // Copy SPY benchmark from active dataset if available
      if (!mergedInstruments.SPY && activeDataset?.instruments.SPY) {
        mergedInstruments.SPY = activeDataset.instruments.SPY;
      }
      for (const [sym, inst] of fetchedEntries) {
        mergedInstruments[sym] = inst;
      }

      let totalBars = 0;
      let minDate = HISTORICAL_POOL_END;
      let maxDate = HISTORICAL_POOL_START;
      for (const inst of Object.values(mergedInstruments)) {
        totalBars += inst.bars.length;
        if (inst.bars[0]?.date && inst.bars[0].date < minDate) minDate = inst.bars[0].date;
        const last = inst.bars[inst.bars.length - 1]?.date;
        if (last && last > maxDate) maxDate = last;
      }

      const mergedDataset: Dataset = {
        meta: {
          id: targetId,
          name: `${idxMeta?.shortName ?? indexId} Sampled Stocks (1995–2016, Yahoo Finance)`,
          workspace: 'research',
          provider: 'Yahoo Finance',
          source: `Yahoo Finance v8 Chart API + ${idxMeta?.source ?? 'PIT Membership'}`,
          retrievedAt: new Date().toISOString(),
          timezone: 'America/New_York',
          calendar: 'NYSE',
          currency: 'USD',
          adjustmentConvention: 'split_adjusted',
          permittedUse: 'historical_research',
          snapshotVersion: 1,
          fingerprint: syncHash(canonicalJson({ id: targetId, symbols: Object.keys(mergedInstruments).sort(), totalBars })),
          startDate: minDate,
          endDate: maxDate,
          symbolCount: Object.keys(mergedInstruments).length,
          barCount: totalBars,
          readiness: 'limited',
          warnings: [
            `Partial surviving sample fetched on demand for ${idxMeta?.shortName ?? indexId}. Delisted/acquired tickers return 404 on Yahoo Finance — NOT survivorship-bias-free.`,
          ],
          synthetic: false,
        },
        instruments: mergedInstruments,
      };
      await saveDataset(mergedDataset);
      setActiveDatasetId(mergedDataset.meta.id);
      const missCount = json.missing?.length ?? 0;
      setBatchNote(
        `Fetched ${fetchedEntries.length} of ${batchSymbols.length} tickers from Yahoo Finance (saved to IndexedDB). ${
          missCount > 0 ? `${missCount} missing/delisted: ${json.missing!.map((m) => m.symbol).slice(0, 12).join(', ')}.` : ''
        }`
      );
    } catch (err) {
      setBatchNote(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setFetchingBatch(false);
    }
  };

  if (loadErr) {
    return (
      <div className="ql-surface rounded-[8px] p-4 text-[12px] text-[var(--ql-negative)]">
        Point-in-time membership unavailable: {loadErr}
      </div>
    );
  }

  if (!pit || !idxMeta || !coverage) {
    return (
      <div className="ql-surface rounded-[8px] p-4 text-[12px] text-[var(--ql-text-muted)]">
        Loading point-in-time index membership...
      </div>
    );
  }

  return (
    <div className="ql-surface rounded-[8px] p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--ql-text)]">
            Point-in-Time Index Membership (1995–2016)
          </h2>
          <p className="text-[12px] text-[var(--ql-text-secondary)]">
            Inspect historical constituents for Dow Jones 30 (1995+), S&amp;P 500 (1996+), and Nasdaq-100 (2007+) with explicit survivorship-gap audits.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingDjia}
            onClick={handleLoadDjia}
            className="ql-btn ql-btn-sm"
          >
            {loadingDjia ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            {hasDjiaLoaded ? 'Reload DJIA 30 Panel' : 'Load DJIA 30 Panel (1995–2016)'}
          </button>
          <button
            type="button"
            disabled={loadingDjia}
            onClick={handleCreateDjiaPitStrategy}
            className="ql-btn ql-btn-primary ql-btn-sm"
          >
            <Play className="w-3.5 h-3.5" /> New DJIA PIT Strategy
          </button>
        </div>
      </div>

      {/* Index selector & date picker */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[var(--ql-border-subtle)]">
        <div className="flex flex-wrap items-center gap-1.5">
          {INDEX_ORDER.map((id) => {
            const rec = pit.indices[id];
            const active = id === indexId;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setIndexId(id);
                  if (asOfDate < rec.startDate) setAsOfDate(rec.startDate);
                }}
                className={`px-2.5 py-1 rounded-[5px] text-[12px] border transition-colors ${
                  active
                    ? 'bg-[var(--ql-accent-soft)] border-[var(--ql-accent)] text-[var(--ql-text)] font-medium'
                    : 'border-[var(--ql-border)] text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)]'
                }`}
              >
                {rec.shortName}{' '}
                <span className="font-mono-id text-[10px] text-[var(--ql-text-muted)]">
                  ({rec.startDate.slice(0, 4)}+)
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[var(--ql-text-muted)]">As of:</span>
          <input
            type="date"
            value={asOfDate}
            min={HISTORICAL_POOL_START}
            max={HISTORICAL_POOL_END}
            onChange={(e) => setAsOfDate(e.target.value)}
            className="ql-input font-mono-id text-[12px] py-1"
          />
          {QUICK_DATES.map((qd) => (
            <button
              key={qd.date}
              type="button"
              onClick={() => setAsOfDate(qd.date)}
              className="px-1.5 py-1 rounded-[4px] border border-[var(--ql-border)] text-[var(--ql-text-muted)] hover:text-[var(--ql-text)] font-mono-id"
            >
              {qd.date.slice(0, 4)}
            </button>
          ))}
        </div>
      </div>

      {/* Honest coverage & scope summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[12px] tabular-nums">
        <div className="rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] px-3 py-2">
          <div className="text-[11px] text-[var(--ql-text-muted)]">Active Members ({asOfDate})</div>
          <div className="text-[16px] font-semibold">
            {coverage.beforeCoverageStart ? '—' : coverage.totalMembers}
          </div>
        </div>
        <div className="rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] px-3 py-2">
          <div className="text-[11px] text-[var(--ql-text-muted)]">In Active Dataset</div>
          <div className="text-[16px] font-semibold text-[var(--ql-positive)]">
            {coverage.beforeCoverageStart ? '—' : `${coverage.coveredMembers} (${coverage.coveragePct}%)`}
          </div>
        </div>
        <div className="rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] px-3 py-2">
          <div className="text-[11px] text-[var(--ql-text-muted)]">Missing / Delisted</div>
          <div className="text-[16px] font-semibold text-[var(--ql-caution)]">
            {coverage.beforeCoverageStart ? '—' : coverage.missingMembers}
          </div>
        </div>
        <div className="rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] px-3 py-2">
          <div className="text-[11px] text-[var(--ql-text-muted)]">Unique Tickers (Archive)</div>
          <div className="text-[16px] font-semibold">{idxMeta.uniqueTickers.toLocaleString()}</div>
        </div>
      </div>

      <div className="rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-raised)] px-3 py-2 text-[11px] text-[var(--ql-text-secondary)] space-y-1">
        <div>
          <strong>Source &amp; License:</strong> {idxMeta.source} ({idxMeta.license}) · Coverage:{' '}
          <span className="font-mono-id">{idxMeta.startDate} → {idxMeta.endDate}</span>
        </div>
        <div className="text-[var(--ql-text-muted)]">{idxMeta.coverageNote}</div>
      </div>

      {coverage.beforeCoverageStart ? (
        <div className="text-[12px] text-[var(--ql-caution)]">
          Selected date ({asOfDate}) is earlier than the {idxMeta.shortName} archive start ({idxMeta.startDate}). Choose a date on or after {idxMeta.startDate}.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--ql-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter ticker or company..."
                className="ql-input pl-8 text-[12px] w-60"
              />
            </div>
            {coverage.missingMembers > 0 && (
              <button
                type="button"
                disabled={fetchingBatch}
                onClick={handleFetchMissingBatch}
                className="ql-btn ql-btn-xs"
              >
                {fetchingBatch ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                Fetch Next {Math.min(25, coverage.missingMembers)} Missing{' '}
                {Math.min(25, coverage.missingMembers) === 1 ? 'Ticker' : 'Tickers'} (Yahoo)
              </button>
            )}
          </div>

          {batchNote && (
            <div className="text-[11px] text-[var(--ql-text-secondary)] bg-[var(--ql-canvas)] border border-[var(--ql-border)] rounded-[5px] px-2.5 py-1.5">
              {batchNote}
            </div>
          )}

          <div className="max-h-60 overflow-y-auto border border-[var(--ql-border)] rounded-[6px]">
            <table className="w-full text-[12px] tabular-nums">
              <thead className="sticky top-0 bg-[var(--ql-raised)] border-b border-[var(--ql-border)] text-[var(--ql-text-secondary)]">
                <tr>
                  <th className="px-3 py-1.5 text-left font-medium">Ticker</th>
                  <th className="px-3 py-1.5 text-left font-medium">Company</th>
                  <th className="px-3 py-1.5 text-left font-medium">Interval</th>
                  <th className="px-3 py-1.5 text-right font-medium">Price Data</th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.slice(0, 150).map((m) => (
                  <tr key={m.ticker} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                    <td className="px-3 py-1 font-mono-id font-medium">{m.ticker}</td>
                    <td className="px-3 py-1 text-[var(--ql-text-secondary)] truncate max-w-[260px]">{m.name}</td>
                    <td className="px-3 py-1 font-mono-id text-[11px] text-[var(--ql-text-muted)]">
                      {m.start} → {m.end}
                    </td>
                    <td className="px-3 py-1 text-right">
                      <span className={m.loaded ? 'text-[var(--ql-positive)] text-[11px]' : 'text-[var(--ql-caution)] text-[11px]'}>
                        {m.loaded ? 'Loaded' : 'Missing / Delisted'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredMembers.length > 150 && (
              <div className="px-3 py-1.5 text-[11px] text-[var(--ql-text-muted)] bg-[var(--ql-raised)] border-t border-[var(--ql-border)]">
                Showing first 150 of {filteredMembers.length} members. Use the search box to filter.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
