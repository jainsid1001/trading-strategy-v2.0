import { useState } from 'react';
import { Copy, Download, FileSpreadsheet, FileText, Plus, Printer, Trash2, Upload } from 'lucide-react';
import { HISTORICAL_POOL_END, HISTORICAL_POOL_START } from '../core/constants';
import {
  generateCsvTemplate,
  parseUploadedMarketFile,
  validateAndBuildDatasetFromRows,
  type ImportPreflightResult,
} from '../core/data';
import {
  buildOfflineHtmlReport,
  downloadText,
  exportDailyCsv,
  exportExcelWorkbook,
  exportLedgerCsv,
  exportTradesCsv,
} from '../core/export';
import { fmtDateShort, fmtInt } from '../core/format';
import { REAL_MARKET_ATTRIBUTION, REAL_MARKET_DATASET_ID } from '../core/realMarketData';
import { generateScalableSyntheticUniverse } from '../core/synthetic';
import { STRATEGY_TEMPLATES } from '../core/templates';
import { StatusLabel } from '../components/StatusLabel';
import { PitMembershipPanel } from '../components/PitMembershipPanel';
import { useApp } from '../store/AppContext';

export function LibraryView() {
  const {
    route,
    workspace,
    setRoute,
    strategies,
    selectStrategy,
    createStrategy,
    duplicateStrategy,
    archiveStrategy,
    activeRun,
    datasets,
    activeDataset,
    setActiveDatasetId,
    saveDataset,
    removeDataset,
    ledger,
    addLedgerEntry,
    budgets,
    updateBudgets,
    serverHealth,
    showToast,
  } = useApp();

  // Data Manager state
  const [preflight, setPreflight] = useState<ImportPreflightResult | null>(null);
  const [provider, setProvider] = useState<'fixture' | 'stooq' | 'tiingo' | 'fred'>('fixture');
  const [fetchSymbol, setFetchSymbol] = useState('SPY');
  const [fetchStart, setFetchStart] = useState('2010-01-01');
  const [fetchEnd, setFetchEnd] = useState(HISTORICAL_POOL_END);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [scaleStats, setScaleStats] = useState<string | null>(null);

  // Experiments hypothesis form
  const [hypTitle, setHypTitle] = useState('');
  const [hypDetail, setHypDetail] = useState('');

  if (route === 'strategies') {
    const visible = strategies.filter((s) => s.status !== 'archived');
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Strategy Library</h1>
            <p className="text-[13px] text-[var(--ql-text-secondary)]">
              Saved strategies across Practice and Research workspaces. Your original investment strategy remains Awaiting rules until you supply it.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const blank = STRATEGY_TEMPLATES[0].build(workspace === 'research' ? 'research' : 'practice');
              createStrategy(blank);
              setRoute('builder');
            }}
            className="ql-btn ql-btn-primary ql-btn-sm"
          >
            <Plus className="w-3.5 h-3.5" /> New Blank Strategy
          </button>
        </div>

        <div className="ql-surface rounded-[8px] overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                <th className="px-4 py-2 text-left font-medium">Name</th>
                <th className="px-4 py-2 text-left font-medium">Workspace</th>
                <th className="px-4 py-2 text-left font-medium">Status</th>
                <th className="px-4 py-2 text-left font-medium">Universe</th>
                <th className="px-4 py-2 text-right font-medium">Version</th>
                <th className="px-4 py-2 text-right font-medium">Updated</th>
                <th className="px-4 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => (
                <tr key={s.id} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        selectStrategy(s.id);
                        setRoute('builder');
                      }}
                      className="font-medium text-[var(--ql-text)] hover:text-[var(--ql-accent)] hover:underline text-left"
                    >
                      {s.name}
                    </button>
                    <div className="text-[11px] text-[var(--ql-text-muted)] truncate max-w-md">{s.description}</div>
                  </td>
                  <td className="px-4 py-2.5 capitalize text-[var(--ql-text-secondary)]">{s.workspace}</td>
                  <td className="px-4 py-2.5">
                    <span className={s.status === 'awaiting_rules' ? 'text-[var(--ql-caution)] font-medium text-[12px]' : 'text-[12px] text-[var(--ql-text-secondary)] capitalize'}>
                      {s.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono-id text-[12px] text-[var(--ql-text-secondary)]">
                    {s.universe.length > 0 ? s.universe.join(', ') : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-id">v{s.version}</td>
                  <td className="px-4 py-2.5 text-right font-mono-id text-[12px] text-[var(--ql-text-muted)]">{fmtDateShort(s.updatedAt)}</td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => duplicateStrategy(s)} className="ql-btn ql-btn-xs ql-btn-ghost" title="Duplicate">
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {s.id !== 'strat_practice_example' && s.id !== 'strat_original_owner' && s.id !== 'strat_etf_momentum' && (
                        <button type="button" onClick={() => archiveStrategy(s.id)} className="ql-btn ql-btn-xs ql-btn-ghost text-[var(--ql-negative)]" title="Archive">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (route === 'templates') {
    const targetWs: 'practice' | 'research' = workspace === 'research' ? 'research' : 'practice';
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Educational Templates ({STRATEGY_TEMPLATES.length})</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Software templates do not consume research families and are never auto-tested or labeled profitable.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {STRATEGY_TEMPLATES.map((tpl) => (
            <div key={tpl.id} className="ql-surface rounded-[8px] p-4 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[11px] text-[var(--ql-text-muted)]">{tpl.category}</div>
                <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">{tpl.name}</h2>
                <p className="text-[12px] text-[var(--ql-text-secondary)]">{tpl.summary}</p>
                <div className="text-[11px] text-[var(--ql-text-muted)] pt-1">
                  <strong>Risks:</strong> {tpl.risks}
                </div>
                <div className="text-[11px] text-[var(--ql-text-muted)]">
                  <strong>Data:</strong> {tpl.dataNeeds}
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const built = tpl.build(targetWs);
                  await createStrategy(built);
                  setRoute('builder');
                }}
                className="ql-btn ql-btn-sm w-full"
              >
                Use in {targetWs === 'practice' ? 'Practice' : 'Research'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (route === 'experiments') {
    const researchRuns = ledger.filter((e) => e.workspace === 'research' && e.kind === 'run');
    const distinctConfigs = new Set(researchRuns.map((e) => e.configHash).filter(Boolean)).size;
    const distinctFamilies = new Set(researchRuns.map((e) => e.familyId).filter(Boolean)).size;

    const handleAddHypothesis = async () => {
      if (!hypTitle.trim()) return;
      await addLedgerEntry({
        workspace: workspace === 'results' ? 'research' : workspace,
        kind: 'hypothesis',
        title: hypTitle.trim(),
        detail: hypDetail.trim(),
      });
      setHypTitle('');
      setHypDetail('');
      showToast('Hypothesis logged to append-only ledger.', 'success');
    };

    const handleExportManifest = () => {
      const manifest = {
        format: 'quantlab-final-evaluation-manifest',
        version: 1,
        generatedAt: new Date().toISOString(),
        releaseAuthorized: false,
        historicalPoolEnd: HISTORICAL_POOL_END,
        budgets,
        loggedDistinctConfigs: distinctConfigs,
        loggedDistinctFamilies: distinctFamilies,
        primaryCandidateRunId: activeRun?.id ?? null,
        primaryCandidateFingerprint: activeRun?.provenance.resultFingerprint ?? null,
      };
      downloadText(JSON.stringify(manifest, null, 2), 'quantlab-frozen-manifest.json', 'application/json');
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Experiments & Research Ledger</h1>
            <p className="text-[13px] text-[var(--ql-text-secondary)]">
              Append-only trial accounting and hypothesis journal. Practice runs never count toward research budgets.
            </p>
          </div>
          <button type="button" onClick={handleExportManifest} className="ql-btn ql-btn-sm">
            <Download className="w-3.5 h-3.5" /> Export Frozen Manifest
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[13px] tabular-nums">
          <div className="ql-surface rounded-[6px] p-3">
            <div className="text-[11px] text-[var(--ql-text-muted)]">Research Families</div>
            <div className="text-[20px] font-semibold">{distinctFamilies} / {budgets.maxFamilies}</div>
          </div>
          <div className="ql-surface rounded-[6px] p-3">
            <div className="text-[11px] text-[var(--ql-text-muted)]">Distinct Configs</div>
            <div className="text-[20px] font-semibold">{distinctConfigs} / {budgets.maxDistinctConfigs}</div>
          </div>
          <div className="ql-surface rounded-[6px] p-3">
            <div className="text-[11px] text-[var(--ql-text-muted)]">Final Evaluations</div>
            <div className="text-[20px] font-semibold">0 / {budgets.maxFinalEvaluations}</div>
          </div>
          <div className="ql-surface rounded-[6px] p-3">
            <div className="text-[11px] text-[var(--ql-text-muted)]">Prior External Usage</div>
            <div className="text-[13px] font-medium mt-1">
              {budgets.priorExternalUsageReconciled ? 'Reconciled' : 'Unknown (unreconciled)'}
            </div>
            {!budgets.priorExternalUsageReconciled && (
              <button type="button" onClick={() => updateBudgets({ priorExternalUsageReconciled: true })} className="text-[11px] text-[var(--ql-accent)] hover:underline mt-0.5">
                Mark reconciled
              </button>
            )}
          </div>
        </div>

        <div className="ql-surface rounded-[8px] p-4 space-y-2">
          <h2 className="text-[14px] font-semibold">Log Pre-Run Hypothesis / Note</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <input type="text" value={hypTitle} onChange={(e) => setHypTitle(e.target.value)} placeholder="Hypothesis title" className="ql-input" />
            <input type="text" value={hypDetail} onChange={(e) => setHypDetail(e.target.value)} placeholder="Economic mechanism, null hypothesis, rejection criteria" className="ql-input md:col-span-2" />
          </div>
          <button type="button" disabled={!hypTitle.trim()} onClick={handleAddHypothesis} className="ql-btn ql-btn-sm">
            Record Entry
          </button>
        </div>

        <div className="ql-surface rounded-[8px] overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                <th className="px-3 py-2 text-left font-medium">Timestamp</th>
                <th className="px-3 py-2 text-left font-medium">Workspace</th>
                <th className="px-3 py-2 text-left font-medium">Kind</th>
                <th className="px-3 py-2 text-left font-medium">Title</th>
                <th className="px-3 py-2 text-left font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {ledger.length === 0 ? (
                <tr><td colSpan={5} className="px-3 py-6 text-center text-[var(--ql-text-muted)]">No research ledger entries yet.</td></tr>
              ) : (
                ledger.map((e) => (
                  <tr key={e.id} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                    <td className="px-3 py-1.5 font-mono-id text-[var(--ql-text-muted)]">{e.timestamp.slice(0, 19).replace('T', ' ')}</td>
                    <td className="px-3 py-1.5 capitalize">{e.workspace}</td>
                    <td className="px-3 py-1.5 capitalize">{e.kind}</td>
                    <td className="px-3 py-1.5 font-medium">{e.title}</td>
                    <td className="px-3 py-1.5 text-[var(--ql-text-secondary)]">{e.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (route === 'data') {
    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const targetWs = workspace === 'practice' ? 'practice' : 'research';
      const res = await parseUploadedMarketFile(file, targetWs);
      setPreflight(res);
      e.target.value = '';
    };

    const handleProviderFetch = async () => {
      setFetching(true);
      setFetchError(null);
      try {
        const targetWs = workspace === 'practice' ? 'practice' : 'research';
        const resp = await fetch('/api/provider/fetch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider,
            symbol: fetchSymbol,
            startDate: fetchStart,
            endDate: fetchEnd,
            workspace: targetWs,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setFetchError(data.error || 'Provider fetch failed.');
          return;
        }
        const pre = validateAndBuildDatasetFromRows(data.rows, {
          name: `${fetchSymbol.toUpperCase()} (${provider})`,
          workspace: targetWs,
          provider: `${provider}${data.liveVerified ? ' (live)' : ' (fixture)'}`,
          source: `${provider}:${fetchSymbol}:${fetchStart}..${fetchEnd}`,
        });
        setPreflight(pre);
      } catch (err) {
        setFetchError(err instanceof Error ? err.message : 'Network error.');
      } finally {
        setFetching(false);
      }
    };

    const handleScaleTest = () => {
      const t0 = performance.now();
      const ds = generateScalableSyntheticUniverse(510, 260);
      const ms = Math.round(performance.now() - t0);
      setScaleStats(`Generated & validated ${ds.meta.symbolCount} fictional instruments (${fmtInt(ds.meta.barCount)} bars) in ${ms} ms (in-memory check; not persisted).`);
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Data Manager</h1>
            <p className="text-[13px] text-[var(--ql-text-secondary)]">
              Manual CSV/JSON/XLSX imports and date-bounded provider connectors. Historical research pool is strictly gated to {HISTORICAL_POOL_START} → {HISTORICAL_POOL_END}.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadText(generateCsvTemplate(), 'quantlab-ohlcv-template.csv', 'text/csv;charset=utf-8')}
              className="ql-btn ql-btn-sm"
            >
              <Download className="w-3.5 h-3.5" /> CSV Template
            </button>
            <button type="button" onClick={handleScaleTest} className="ql-btn ql-btn-sm">
              Test 510 Instruments
            </button>
          </div>
        </div>

        {scaleStats && (
          <div className="p-2.5 rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-surface)] text-[12px] text-[var(--ql-positive)]">
            {scaleStats}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="ql-surface rounded-[8px] p-4 space-y-3">
            <h2 className="text-[14px] font-semibold">Manual File Import (CSV, JSON, XLSX)</h2>
            <p className="text-[12px] text-[var(--ql-text-muted)]">
              Required columns: <span className="font-mono-id">date, open, high, low, close</span> (optional: <span className="font-mono-id">symbol, volume, adj_close</span>). Files with rows ≥ 2016-12-15 are rejected in Research workspace.
            </p>
            <label className="ql-btn ql-btn-sm w-fit cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Choose Market File
              <input type="file" accept=".csv,.json,.xlsx,.xls" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <div className="ql-surface rounded-[8px] p-4 space-y-3">
            <h2 className="text-[14px] font-semibold">Date-Bounded Provider Connector</h2>
            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <select value={provider} onChange={(e) => setProvider(e.target.value as typeof provider)} className="ql-input">
                <option value="fixture">Fixture (offline)</option>
                <option value="stooq">Stooq (public CSV)</option>
                <option value="tiingo" disabled={!serverHealth?.integrations.tiingoConfigured}>
                  Tiingo {!serverHealth?.integrations.tiingoConfigured ? '(no key)' : ''}
                </option>
                <option value="fred" disabled={!serverHealth?.integrations.fredConfigured}>
                  FRED {!serverHealth?.integrations.fredConfigured ? '(no key)' : ''}
                </option>
              </select>
              <input type="text" value={fetchSymbol} onChange={(e) => setFetchSymbol(e.target.value.toUpperCase())} placeholder="Symbol" className="ql-input font-mono-id" />
              <input type="date" value={fetchStart} onChange={(e) => setFetchStart(e.target.value)} className="ql-input font-mono-id" />
              <input type="date" value={fetchEnd} max={workspace === 'research' ? HISTORICAL_POOL_END : undefined} onChange={(e) => setFetchEnd(e.target.value)} className="ql-input font-mono-id" />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[var(--ql-text-muted)]">Server-side boundary enforced before rows reach the browser.</span>
              <button type="button" disabled={fetching} onClick={handleProviderFetch} className="ql-btn ql-btn-primary ql-btn-xs">
                {fetching ? 'Fetching...' : 'Fetch & Preflight'}
              </button>
            </div>
            {fetchError && <div className="text-[12px] text-[var(--ql-negative)]">{fetchError}</div>}
          </div>
        </div>

        {preflight && (
          <div className={`ql-surface rounded-[8px] p-4 space-y-2 text-[12px] ${preflight.valid ? 'border-[var(--ql-positive)]' : 'border-[var(--ql-negative)]'}`}>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[13px]">
                Import Preflight: {preflight.valid ? 'Ready to Save' : 'Rejected'}
              </span>
              {preflight.valid && preflight.dataset && (
                <button
                  type="button"
                  onClick={async () => {
                    await saveDataset(preflight.dataset!);
                    setPreflight(null);
                  }}
                  className="ql-btn ql-btn-primary ql-btn-xs"
                >
                  Save to IndexedDB
                </button>
              )}
            </div>
            <div className="text-[var(--ql-text-secondary)]">
              Rows scanned: {preflight.rowCount} · Accepted: {preflight.acceptedRows} · Rejected boundary: {preflight.rejectedBoundaryRows} · Symbols: {preflight.symbols.join(', ') || 'None'}
            </div>
            {preflight.warnings.map((w, i) => <div key={i} className="text-[var(--ql-caution)]">• {w}</div>)}
            {preflight.errors.slice(0, 8).map((e, i) => <div key={i} className="text-[var(--ql-negative)]">Row {e.row}: {e.message}</div>)}
          </div>
        )}

        <div className="ql-surface rounded-[8px] overflow-x-auto">
          <table className="w-full text-[12px] tabular-nums">
            <thead>
              <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                <th className="px-3 py-2 text-left font-medium">Dataset</th>
                <th className="px-3 py-2 text-left font-medium">Workspace</th>
                <th className="px-3 py-2 text-left font-medium">Provider</th>
                <th className="px-3 py-2 text-left font-medium">Coverage</th>
                <th className="px-3 py-2 text-right font-medium">Symbols</th>
                <th className="px-3 py-2 text-right font-medium">Bars</th>
                <th className="px-3 py-2 text-left font-medium">Readiness</th>
                <th className="px-3 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {datasets.map((d) => (
                <tr key={d.meta.id} className={`border-b border-[var(--ql-border-subtle)] last:border-b-0 ${activeDataset?.meta.id === d.meta.id ? 'bg-[var(--ql-accent-soft)]' : ''}`}>
                  <td className="px-3 py-2 font-medium">{d.meta.name}</td>
                  <td className="px-3 py-2 capitalize">{d.meta.workspace}</td>
                  <td className="px-3 py-2 text-[var(--ql-text-secondary)]">{d.meta.provider}</td>
                  <td className="px-3 py-2 font-mono-id">{d.meta.startDate} → {d.meta.endDate}</td>
                  <td className="px-3 py-2 text-right">{d.meta.symbolCount}</td>
                  <td className="px-3 py-2 text-right">{fmtInt(d.meta.barCount)}</td>
                  <td className="px-3 py-2">
                    <StatusLabel status={d.meta.readiness === 'verified' ? 'passed' : d.meta.readiness === 'invalid' ? 'failed' : 'warning'} customLabel={d.meta.readiness} />
                  </td>
                  <td className="px-3 py-2 text-right space-x-1">
                    <button type="button" onClick={() => setActiveDatasetId(d.meta.id)} className="ql-btn ql-btn-xs">
                      {activeDataset?.meta.id === d.meta.id ? 'Active' : 'Use'}
                    </button>
                    {d.meta.id !== 'ds_practice_default' && d.meta.id !== REAL_MARKET_DATASET_ID && (
                      <button type="button" onClick={() => removeDataset(d.meta.id)} className="ql-btn ql-btn-xs ql-btn-ghost text-[var(--ql-negative)]">
                        Delete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <PitMembershipPanel />

        <div className="ql-surface rounded-[8px] p-4 space-y-2 text-[12px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">Market Data Sources & Attribution</h2>
            <span className="font-mono-id text-[11px] text-[var(--ql-text-muted)]">{REAL_MARKET_ATTRIBUTION.coverage}</span>
          </div>
          <p className="text-[var(--ql-text-secondary)]">
            <strong>Primary price provider:</strong> {REAL_MARKET_ATTRIBUTION.provider} — {REAL_MARKET_ATTRIBUTION.apiNote}. Bundled ETF panel (<span className="font-mono-id">/public/data/market_data_1995_2016.json</span>) and lazy Dow Jones 30 panel (<span className="font-mono-id">/public/data/djia_stocks_1995_2016.json</span>).
          </p>
          <p className="text-[var(--ql-text-secondary)]">
            <strong>Point-in-time membership:</strong> S&amp;P 500 via <span className="font-mono-id">fja05680/sp500</span> (MIT, 1996+) · Dow Jones 30 via Wikipedia (CC BY-SA 4.0, 1995+) · Nasdaq-100 via <span className="font-mono-id">louissll/nasdaq100-historical-constituents</span> (CC BY-SA 4.0, 2007+).
          </p>
          <p className="text-[var(--ql-text-secondary)]">
            <strong>ETF sponsors:</strong> {REAL_MARKET_ATTRIBUTION.issuers.join(' · ')}.
          </p>
          <p className="text-[var(--ql-text-muted)]">
            {REAL_MARKET_ATTRIBUTION.disclaimer} Full documentation &amp; survivorship notes: <span className="font-mono-id">{REAL_MARKET_ATTRIBUTION.attributionFile}</span>.
          </p>
        </div>
      </div>
    );
  }

  // Reports
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Reports & Exports</h1>
        <p className="text-[13px] text-[var(--ql-text-secondary)]">
          Export saved runs with provenance metadata, typed spreadsheet cells, formula-injection escaping, and practice disclosures.
        </p>
      </div>

      {!activeRun ? (
        <div className="ql-surface rounded-[8px] p-6 text-sm text-[var(--ql-text-muted)]">Select a run to generate exports.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="ql-surface rounded-[8px] p-4 space-y-2">
            <FileSpreadsheet className="w-5 h-5 text-[var(--ql-accent)]" />
            <h2 className="text-[14px] font-semibold">Excel Workbook (.xlsx)</h2>
            <p className="text-[12px] text-[var(--ql-text-secondary)]">Multi-sheet workbook: Summary, Rules, Annual, Monthly, Daily Equity, Trades, Drawdowns, Cash.</p>
            <button type="button" onClick={() => exportExcelWorkbook(activeRun)} className="ql-btn ql-btn-primary ql-btn-sm">
              Download XLSX
            </button>
          </div>
          <div className="ql-surface rounded-[8px] p-4 space-y-2">
            <FileText className="w-5 h-5 text-[var(--ql-accent)]" />
            <h2 className="text-[14px] font-semibold">Offline Interactive HTML</h2>
            <p className="text-[12px] text-[var(--ql-text-secondary)]">Self-contained read-only report with zero external network requests and linear/log toggle.</p>
            <button
              type="button"
              onClick={() => downloadText(buildOfflineHtmlReport(activeRun), `quantlab-report-${activeRun.id}.html`, 'text/html;charset=utf-8')}
              className="ql-btn ql-btn-sm"
            >
              Download HTML
            </button>
          </div>
          <div className="ql-surface rounded-[8px] p-4 space-y-2">
            <Printer className="w-5 h-5 text-[var(--ql-accent)]" />
            <h2 className="text-[14px] font-semibold">Print / PDF Summary</h2>
            <p className="text-[12px] text-[var(--ql-text-secondary)]">Uses the browser&apos;s print-to-PDF layout with navigation hidden.</p>
            <button type="button" onClick={() => window.print()} className="ql-btn ql-btn-sm">
              Print / Save PDF
            </button>
          </div>
          <div className="ql-surface rounded-[8px] p-4 space-y-2">
            <Download className="w-5 h-5 text-[var(--ql-text-secondary)]" />
            <h2 className="text-[14px] font-semibold">CSV Tables</h2>
            <p className="text-[12px] text-[var(--ql-text-secondary)]">Escaped CSV tables for daily values, FIFO trades, and cash ledger.</p>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => downloadText(exportDailyCsv(activeRun), `quantlab-daily-${activeRun.id}.csv`, 'text/csv')} className="ql-btn ql-btn-xs">Daily</button>
              <button type="button" onClick={() => downloadText(exportTradesCsv(activeRun), `quantlab-trades-${activeRun.id}.csv`, 'text/csv')} className="ql-btn ql-btn-xs">Trades</button>
              <button type="button" onClick={() => downloadText(exportLedgerCsv(activeRun), `quantlab-cash-${activeRun.id}.csv`, 'text/csv')} className="ql-btn ql-btn-xs">Cash</button>
            </div>
          </div>
          <div className="ql-surface rounded-[8px] p-4 space-y-2">
            <Download className="w-5 h-5 text-[var(--ql-text-secondary)]" />
            <h2 className="text-[14px] font-semibold">Run JSON Snapshot</h2>
            <p className="text-[12px] text-[var(--ql-text-secondary)]">Complete reproducible run payload including provenance, metrics, and strategy snapshot.</p>
            <button
              type="button"
              onClick={() => downloadText(JSON.stringify(activeRun, null, 2), `quantlab-run-${activeRun.id}.json`, 'application/json')}
              className="ql-btn ql-btn-xs"
            >
              Download JSON
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
