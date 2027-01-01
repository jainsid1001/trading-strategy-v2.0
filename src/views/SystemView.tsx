import { useEffect, useMemo, useState } from 'react';
import { Download, Play, Upload } from 'lucide-react';
import { METRIC_REGISTRY } from '../core/analytics';
import { runFourSessionGapFixture } from '../core/checks';
import { downloadText } from '../core/export';
import { fmtCurrency, fmtDateTime, fmtPct } from '../core/format';
import { INDICATOR_LIST } from '../core/indicators';
import { StatusLabel } from '../components/StatusLabel';
import {
  applyBackupRestore,
  exportFullBackupJson,
  getStorageEstimate,
  previewBackupJson,
  type BackupRestorePreview,
} from '../storage/db';
import { useApp } from '../store/AppContext';

export function SystemView() {
  const {
    route,
    engineChecks,
    engineChecksRanAt,
    triggerEngineChecks,
    settings,
    updateSettings,
    serverHealth,
    reloadFromStorage,
    showToast,
  } = useApp();

  const [gapSma, setGapSma] = useState<number>(2);
  const [backupPreview, setBackupPreview] = useState<BackupRestorePreview | null>(null);
  const [quota, setQuota] = useState<{ usageBytes: number; quotaBytes: number } | null>(null);
  const [glossaryTab, setGlossaryTab] = useState<'indicators' | 'metrics' | 'shortcuts'>('metrics');

  const gapRun = useMemo(() => runFourSessionGapFixture(gapSma), [gapSma]);

  useEffect(() => {
    if (route === 'settings' || route === 'audit') {
      getStorageEstimate().then(setQuota);
    }
  }, [route]);

  if (route === 'audit') {
    const handleExportBackup = async () => {
      const json = await exportFullBackupJson();
      downloadText(json, `quantlab-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
      showToast('Portable backup exported with integrity checksum.', 'success');
    };

    const handleBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      setBackupPreview(previewBackupJson(text));
      e.target.value = '';
    };

    const handleRestore = async (mode: 'merge' | 'replace') => {
      if (!backupPreview?.valid) return;
      await applyBackupRestore(backupPreview, mode);
      await reloadFromStorage();
      setBackupPreview(null);
      showToast(`Backup restored (${mode}).`, 'success');
    };

    const passedCount = engineChecks ? engineChecks.filter((c) => c.passed).length : 0;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Audit & Engine Verification</h1>
            <p className="text-[13px] text-[var(--ql-text-secondary)]">
              Run isolated fixtures (Sections 22A–F & 23) through the exact production engine and compare against independent reference arithmetic.
            </p>
          </div>
          <button type="button" onClick={triggerEngineChecks} className="ql-btn ql-btn-primary">
            <Play className="w-4 h-4 fill-current" /> Run Engine Check
          </button>
        </div>

        {/* Engine checks results */}
        <div className="ql-surface rounded-[8px] overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold">Exact Engine & Regression Checks</h2>
            <span className="text-[12px] text-[var(--ql-text-muted)]">
              {engineChecks
                ? `${passedCount}/${engineChecks.length} passed · Ran ${fmtDateTime(engineChecksRanAt)}`
                : 'Not executed yet in this session (Unverified)'}
            </span>
          </div>
          {!engineChecks ? (
            <div className="p-6 text-center text-[13px] text-[var(--ql-text-muted)]">
              Click <strong>Run Engine Check</strong> to verify the production engine against all isolated reference fixtures.
            </div>
          ) : (
            <table className="w-full text-[12px]">
              <thead>
                <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                  <th className="px-3 py-2 text-left font-medium">Check</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                  <th className="px-3 py-2 text-left font-medium">Expected</th>
                  <th className="px-3 py-2 text-left font-medium">Observed</th>
                  <th className="px-3 py-2 text-right font-medium">Max Diff</th>
                </tr>
              </thead>
              <tbody>
                {engineChecks.map((c) => (
                  <tr key={c.id} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                    <td className="px-3 py-2">
                      <div className="font-medium text-[var(--ql-text)]">{c.name}</div>
                      <div className="text-[11px] text-[var(--ql-text-muted)]">{c.summary}</div>
                    </td>
                    <td className="px-3 py-2">
                      <StatusLabel status={c.passed ? 'passed' : 'failed'} />
                    </td>
                    <td className="px-3 py-2 font-mono-id text-[11px] text-[var(--ql-text-secondary)]">{c.expected}</td>
                    <td className="px-3 py-2 font-mono-id text-[11px] text-[var(--ql-text)]">{c.observed}</td>
                    <td className="px-3 py-2 text-right font-mono-id text-[11px]">{c.maxDiff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Interactive Section 22A Four-Session Gap Test */}
        <div className="ql-surface rounded-[8px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold">Interactive 4-Session Gap Test (Section 22A)</h2>
              <p className="text-[12px] text-[var(--ql-text-muted)]">
                $1,200 start, whole shares, 0 bp, opens [10, 10, 15, 11], closes [10, 12, 10, 8]. Switch SMA window to inspect both runs.
              </p>
            </div>
            <select
              aria-label="Four-session gap SMA window"
              value={gapSma}
              onChange={(e) => setGapSma(Number(e.target.value))}
              className="ql-input text-[12px]"
            >
              <option value={2}>2-session SMA (expect 2 fills, MDD 33.3333%)</option>
              <option value={3}>3-session SMA (expect 0 trades, $1,200)</option>
            </select>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-[12px] tabular-nums">
            <div>
              <div className="font-medium text-[var(--ql-text-secondary)] mb-1">Daily Closing Equity</div>
              <table className="w-full border border-[var(--ql-border)]">
                <thead>
                  <tr className="bg-[var(--ql-raised)] border-b border-[var(--ql-border)] text-[var(--ql-text-secondary)]">
                    <th className="px-2 py-1 text-left">Session</th>
                    <th className="px-2 py-1 text-right">Cash</th>
                    <th className="px-2 py-1 text-right">Positions</th>
                    <th className="px-2 py-1 text-right">Equity</th>
                    <th className="px-2 py-1 text-right">Drawdown</th>
                  </tr>
                </thead>
                <tbody>
                  {gapRun.daily.map((d, i) => (
                    <tr key={d.date} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                      <td className="px-2 py-1 font-mono-id">Day {i + 1}</td>
                      <td className="px-2 py-1 text-right">{fmtCurrency(d.cash, { decimals: 2 })}</td>
                      <td className="px-2 py-1 text-right">{fmtCurrency(d.positionsValue, { decimals: 2 })}</td>
                      <td className="px-2 py-1 text-right font-medium">{fmtCurrency(d.equity, { decimals: 2 })}</td>
                      <td className="px-2 py-1 text-right text-[var(--ql-negative)]">{fmtPct(d.drawdown, 4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <div className="font-medium text-[var(--ql-text-secondary)] mb-1">Orders & Fills</div>
              {gapRun.orders.length === 0 ? (
                <div className="p-4 border border-[var(--ql-border)] text-[var(--ql-text-muted)] text-center">Zero orders generated.</div>
              ) : (
                <table className="w-full border border-[var(--ql-border)]">
                  <thead>
                    <tr className="bg-[var(--ql-raised)] border-b border-[var(--ql-border)] text-[var(--ql-text-secondary)]">
                      <th className="px-2 py-1 text-left">Side</th>
                      <th className="px-2 py-1 text-right">Requested</th>
                      <th className="px-2 py-1 text-right">Filled</th>
                      <th className="px-2 py-1 text-right">Fill Px</th>
                      <th className="px-2 py-1 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gapRun.orders.map((o) => {
                      const f = gapRun.fills.find((x) => x.orderId === o.id);
                      return (
                        <tr key={o.id} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                          <td className="px-2 py-1 font-medium">{o.side}</td>
                          <td className="px-2 py-1 text-right">{o.requestedShares}</td>
                          <td className="px-2 py-1 text-right">{f?.shares ?? 0}</td>
                          <td className="px-2 py-1 text-right">{f ? `$${f.price}` : '—'}</td>
                          <td className="px-2 py-1 capitalize">{o.status}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* Backup & Restore */}
        <div className="ql-surface rounded-[8px] p-4 space-y-3">
          <div>
            <h2 className="text-[14px] font-semibold">Portable Backup & Verified Restore</h2>
            <p className="text-[12px] text-[var(--ql-text-muted)]">
              Browser IndexedDB storage is local to this origin and is not permanent or tamper-proof. Clearing browser data removes local records. Export verified backups periodically (no credentials are ever included).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleExportBackup} className="ql-btn ql-btn-sm">
              <Download className="w-3.5 h-3.5" /> Export Backup JSON
            </button>
            <label className="ql-btn ql-btn-sm cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Preview / Restore Backup
              <input type="file" accept=".json" onChange={handleBackupFile} className="hidden" />
            </label>
          </div>
          {backupPreview && (
            <div className={`p-3 rounded-[6px] border text-[12px] space-y-2 ${backupPreview.valid ? 'border-[var(--ql-positive)] bg-[var(--ql-canvas)]' : 'border-[var(--ql-negative)] bg-[var(--ql-negative-soft)]'}`}>
              {backupPreview.valid && backupPreview.counts ? (
                <>
                  <div className="font-medium text-[var(--ql-positive)]">Checksum verified · Exported {fmtDateTime(backupPreview.exportedAt)}</div>
                  <div className="text-[var(--ql-text-secondary)]">
                    Strategies: {backupPreview.counts.strategies} · Runs: {backupPreview.counts.runs} · Datasets: {backupPreview.counts.datasets} · Ledger: {backupPreview.counts.ledger} · Forward tests: {backupPreview.counts.forwardTests}
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => handleRestore('merge')} className="ql-btn ql-btn-primary ql-btn-xs">Merge into Local DB</button>
                    <button type="button" onClick={() => handleRestore('replace')} className="ql-btn ql-btn-xs text-[var(--ql-negative)]">Replace All Local Data</button>
                    <button type="button" onClick={() => setBackupPreview(null)} className="ql-btn ql-btn-xs ql-btn-ghost">Cancel</button>
                  </div>
                </>
              ) : (
                <div className="text-[var(--ql-negative)]">{backupPreview.error}</div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (route === 'settings') {
    const usedMb = quota ? (quota.usageBytes / 1024 / 1024).toFixed(2) : '—';
    const quotaMb = quota ? (quota.quotaBytes / 1024 / 1024).toFixed(0) : '—';
    return (
      <div className="space-y-4 max-w-3xl">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Settings</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Display preferences, number formatting, and local workstation health.
          </p>
        </div>

        <div className="ql-surface rounded-[8px] p-4 space-y-4 text-[13px]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-theme" className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Theme</label>
              <select id="set-theme" value={settings.theme} onChange={(e) => updateSettings({ theme: e.target.value as 'dark' | 'light' | 'system' })} className="ql-input w-full">
                <option value="dark">Dark (Graphite)</option>
                <option value="light">Light</option>
                <option value="system">System</option>
              </select>
            </div>
            <div>
              <label htmlFor="set-prec" className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Decimal Precision</label>
              <select id="set-prec" value={settings.precision} onChange={(e) => updateSettings({ precision: Number(e.target.value) })} className="ql-input w-full">
                <option value={1}>1 decimal</option>
                <option value={2}>2 decimals (default)</option>
                <option value={3}>3 decimals</option>
                <option value={4}>4 decimals</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.compactCurrency} onChange={(e) => updateSettings({ compactCurrency: e.target.checked })} />
            <span>Use compact currency formatting (e.g. $245.2K instead of $245,200)</span>
          </label>
        </div>

        <div className="ql-surface rounded-[8px] p-4 space-y-2 text-[13px]">
          <h2 className="text-[14px] font-semibold">First-Run Health Check</h2>
          <div className="grid grid-cols-2 gap-y-2 text-[12px]">
            <span className="text-[var(--ql-text-secondary)]">IndexedDB Storage</span>
            <span className="text-right font-mono-id">{typeof indexedDB !== 'undefined' ? `Available (${usedMb} MB / ${quotaMb} MB)` : 'Fallback memory'}</span>
            <span className="text-[var(--ql-text-secondary)]">Web Workers</span>
            <span className="text-right font-mono-id">{typeof Worker !== 'undefined' ? 'Available' : 'Main-thread fallback'}</span>
            <span className="text-[var(--ql-text-secondary)]">Server API</span>
            <span className="text-right font-mono-id">{serverHealth?.ok ? 'Connected' : 'Unreachable / Offline'}</span>
            <span className="text-[var(--ql-text-secondary)]">Optional Gemini Parser</span>
            <span className="text-right font-mono-id">{serverHealth?.integrations.geminiConfigured ? 'Key configured (opt-in)' : 'Not configured (local parser active)'}</span>
            <span className="text-[var(--ql-text-secondary)]">Optional Tiingo / FRED</span>
            <span className="text-right font-mono-id">
              {serverHealth?.integrations.tiingoConfigured ? 'Tiingo OK' : 'Tiingo unset'} · {serverHealth?.integrations.fredConfigured ? 'FRED OK' : 'FRED unset'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Help & Metric Glossary
  const shortcuts = [
    { key: 'Ctrl / Cmd + K', action: 'Open command palette' },
    { key: '[', action: 'Toggle sidebar collapse' },
    { key: 'Escape', action: 'Close palette or mobile menu' },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Help & Metric Glossary</h1>
        <p className="text-[13px] text-[var(--ql-text-secondary)]">
          Formulas, units, and registered indicators ({INDICATOR_LIST.length} available).
        </p>
      </div>

      <div className="flex items-center gap-1 p-1 bg-[var(--ql-surface)] border border-[var(--ql-border)] rounded-[7px] w-fit">
        {(['metrics', 'indicators', 'shortcuts'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setGlossaryTab(t)}
            className={`px-3 py-1 text-[12px] rounded-[5px] capitalize ${glossaryTab === t ? 'bg-[var(--ql-raised)] text-[var(--ql-text)] font-medium' : 'text-[var(--ql-text-secondary)]'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {glossaryTab === 'metrics' && (
        <div className="ql-surface rounded-[8px] overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                <th className="px-3 py-2 text-left font-medium">Metric</th>
                <th className="px-3 py-2 text-left font-medium">Formula</th>
                <th className="px-3 py-2 text-left font-medium">Unit</th>
                <th className="px-3 py-2 text-left font-medium">Limitations</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(METRIC_REGISTRY).map((m) => (
                <tr key={m.key} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                  <td className="px-3 py-2 font-medium">{m.name}</td>
                  <td className="px-3 py-2 font-mono-id text-[11px] text-[var(--ql-accent)]">{m.formula}</td>
                  <td className="px-3 py-2 text-[var(--ql-text-secondary)]">{m.unit}</td>
                  <td className="px-3 py-2 text-[var(--ql-text-muted)]">{m.limitations}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {glossaryTab === 'indicators' && (
        <div className="ql-surface rounded-[8px] overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                <th className="px-3 py-2 text-left font-medium">Indicator</th>
                <th className="px-3 py-2 text-left font-medium">Category</th>
                <th className="px-3 py-2 text-left font-medium">Formula</th>
                <th className="px-3 py-2 text-right font-medium">Default Lookback</th>
                <th className="px-3 py-2 text-left font-medium">Description</th>
              </tr>
            </thead>
            <tbody>
              {INDICATOR_LIST.map((ind) => (
                <tr key={ind.id} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                  <td className="px-3 py-1.5 font-medium">{ind.name}</td>
                  <td className="px-3 py-1.5 capitalize text-[var(--ql-text-secondary)]">{ind.category}</td>
                  <td className="px-3 py-1.5 font-mono-id text-[11px] text-[var(--ql-accent)]">{ind.formula}</td>
                  <td className="px-3 py-1.5 text-right font-mono-id">{ind.defaultLookback}</td>
                  <td className="px-3 py-1.5 text-[var(--ql-text-muted)]">{ind.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {glossaryTab === 'shortcuts' && (
        <div className="ql-surface rounded-[8px] p-4 max-w-md space-y-2 text-[13px]">
          {shortcuts.map((s) => (
            <div key={s.key} className="flex items-center justify-between py-1.5 border-b border-[var(--ql-border-subtle)] last:border-b-0">
              <span className="text-[var(--ql-text-secondary)]">{s.action}</span>
              <kbd className="font-mono-id text-[12px] px-2 py-0.5 rounded-[4px] border border-[var(--ql-border)] bg-[var(--ql-canvas)]">{s.key}</kbd>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
