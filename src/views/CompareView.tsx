import { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { ArrowUpRight, Check, PanelRightOpen, ShieldCheck } from 'lucide-react';
import { evaluateTrustEvidence, type TrustScoreSummary } from '../core/checks';
import {
  buildComparisonMatrix,
  escapeTooltipHtml,
  getRunQuickTag,
} from '../core/compare';
import { fmtCurrency, fmtPct, fmtPp, fmtRatio } from '../core/format';
import type { BacktestRun } from '../core/types';
import { EChartBox, buildCrosshairConfig, readChartTheme, readCssVar } from '../components/EChartBox';
import { StrategyPreviewDrawer } from '../components/StrategyPreviewDrawer';
import { useApp } from '../store/AppContext';

const SERIES_VARS = ['--ql-series-1', '--ql-series-2', '--ql-series-3', '--ql-series-4'];
const SERIES_FALLBACKS = ['#C79246', '#5B8CA8', '#4BA37E', '#9E82B3'];

interface MetricRowDef {
  label: string;
  render: (r: BacktestRun) => string;
  score?: (r: BacktestRun) => number | null;
  higherIsBetter?: boolean;
}

interface MetricGroupDef {
  title: string;
  rows: MetricRowDef[];
}

const METRIC_GROUPS: MetricGroupDef[] = [
  {
    title: 'Returns & Growth',
    rows: [
      { label: 'Ending Wealth', render: (r) => fmtCurrency(r.metrics.endingWealth), score: (r) => r.metrics.endingWealth, higherIsBetter: true },
      { label: 'CAGR (TWR)', render: (r) => fmtPct(r.metrics.cagr), score: (r) => r.metrics.cagr, higherIsBetter: true },
      { label: 'Net CAGR Diff vs Bench', render: (r) => fmtPp(r.metrics.cagrDiffPp), score: (r) => r.metrics.cagrDiffPp, higherIsBetter: true },
      { label: 'Total Dividends', render: (r) => fmtCurrency(r.metrics.totalDividends, { decimals: 0 }), score: (r) => r.metrics.totalDividends, higherIsBetter: true },
    ],
  },
  {
    title: 'Risk & Drawdown',
    rows: [
      { label: 'Max Drawdown', render: (r) => fmtPct(r.metrics.maxDrawdown), score: (r) => r.metrics.maxDrawdown, higherIsBetter: true },
      { label: 'Sharpe (Rf=0)', render: (r) => fmtRatio(r.metrics.sharpe), score: (r) => r.metrics.sharpe, higherIsBetter: true },
      { label: 'Sortino', render: (r) => fmtRatio(r.metrics.sortino), score: (r) => r.metrics.sortino, higherIsBetter: true },
      { label: 'Calmar', render: (r) => fmtRatio(r.metrics.calmar), score: (r) => r.metrics.calmar, higherIsBetter: true },
      { label: 'Volatility (ann.)', render: (r) => fmtPct(r.metrics.volatility), score: (r) => r.metrics.volatility, higherIsBetter: false },
    ],
  },
  {
    title: 'Trading & Activity',
    rows: [
      { label: 'Avg Exposure', render: (r) => fmtPct(r.metrics.avgExposure, 1) },
      { label: 'Annual Turnover', render: (r) => fmtRatio(r.metrics.annualTurnover, 2, '×') },
      { label: 'Closed Trades', render: (r) => String(r.metrics.closedTradeCount) },
      { label: 'Win Rate', render: (r) => fmtPct(r.metrics.winRate, 1), score: (r) => r.metrics.winRate, higherIsBetter: true },
      { label: 'Total Fees', render: (r) => fmtCurrency(r.metrics.totalFees, { decimals: 2 }), score: (r) => r.metrics.totalFees, higherIsBetter: false },
    ],
  },
  {
    title: 'Data & Verification',
    rows: [
      { label: 'Date Range', render: (r) => `${r.provenance.startDate} → ${r.provenance.endDate}` },
      { label: 'Sessions', render: (r) => String(r.metrics.sessions) },
      { label: 'Accounting Check', render: (r) => (r.accounting.passed ? 'Passed' : 'Failed') },
    ],
  },
];

export function CompareView() {
  const {
    workspaceRuns,
    compareRunIds,
    toggleCompareRun,
    resolvedTheme,
    selectRun,
    setRoute,
    datasets,
    engineChecks,
    ledger,
    budgets,
    forwardTests,
  } = useApp();
  const [diffsOnly, setDiffsOnly] = useState(false);
  const [previewRunId, setPreviewRunId] = useState<string | null>(null);

  const selected = useMemo(
    () =>
      compareRunIds
        .map((id) => workspaceRuns.find((r) => r.id === id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r)),
    [compareRunIds, workspaceRuns]
  );

  const trustScoresByRunId = useMemo(() => {
    const map = new Map<string, TrustScoreSummary>();
    for (const run of workspaceRuns) {
      const ds = datasets.find((d) => d.meta.id === run.provenance.datasetId) ?? null;
      const ev = evaluateTrustEvidence(run, ds, engineChecks, ledger, budgets, forwardTests);
      map.set(run.id, ev.trustScore);
    }
    return map;
  }, [workspaceRuns, datasets, engineChecks, ledger, budgets, forwardTests]);

  const previewRun = useMemo(
    () => (previewRunId ? workspaceRuns.find((r) => r.id === previewRunId) ?? null : null),
    [previewRunId, workspaceRuns]
  );

  const previewIdx = previewRun ? compareRunIds.indexOf(previewRun.id) : -1;
  const previewColor = previewIdx >= 0 ? `var(${SERIES_VARS[previewIdx % 4]})` : 'var(--ql-accent)';
  const baselineRun = selected[0] ?? null;

  const openTrustForRun = (runId: string) => {
    selectRun(runId);
    setRoute('trust');
  };

  const mixedVersions = useMemo(() => {
    if (selected.length < 2) return false;
    const engines = new Set(selected.map((r) => r.provenance.engineVersion));
    const datasets = new Set(selected.map((r) => r.provenance.datasetFingerprint));
    return engines.size > 1 || datasets.size > 1;
  }, [selected]);

  const matrixCategories = useMemo(() => buildComparisonMatrix(selected), [selected]);
  const totalDiffCount = useMemo(
    () => matrixCategories.reduce((acc, c) => acc + c.diffCount, 0),
    [matrixCategories]
  );

  const visibleCategories = useMemo(() => {
    if (!diffsOnly || selected.length < 2) return matrixCategories;
    return matrixCategories
      .map((cat) => ({ ...cat, rows: cat.rows.filter((r) => r.differs) }))
      .filter((cat) => cat.rows.length > 0);
  }, [matrixCategories, diffsOnly, selected.length]);

  const overlayOption = useMemo<EChartsOption>(() => {
    void resolvedTheme;
    if (selected.length === 0) return {};
    const theme = readChartTheme();
    const { textSec, gridLine, surface, border, textMain, textMuted, sBench } = theme;
    const crosshair = buildCrosshairConfig(theme);

    const base = selected[0];
    const step = Math.max(1, Math.floor(base.daily.length / 450));
    const dates = base.daily
      .filter((_, i) => i % step === 0 || i === base.daily.length - 1)
      .map((d) => d.date);

    const benchByDate = new Map(base.daily.map((d) => [d.date, d.benchmarkTwrIndex]));
    const runMaps = selected.map((run, idx) => ({
      run,
      color: readCssVar(SERIES_VARS[idx % 4], SERIES_FALLBACKS[idx % 4]),
      tag: getRunQuickTag(run),
      byDate: new Map(run.daily.map((d) => [d.date, d])),
    }));

    const series: EChartsOption['series'] = [
      {
        name: `${base.strategySnapshot.benchmarkSymbol} (Benchmark)`,
        type: 'line',
        showSymbol: false,
        lineStyle: { color: sBench, width: 1.4, type: 'dashed' },
        data: dates.map((dt) => {
          const v = benchByDate.get(dt);
          return v !== undefined ? Number((v * 100).toFixed(2)) : null;
        }),
      },
      ...runMaps.map((entry) => ({
        name: entry.run.name,
        type: 'line' as const,
        showSymbol: false,
        lineStyle: { color: entry.color, width: 2 },
        itemStyle: { color: entry.color },
        data: dates.map((dt) => {
          const pt = entry.byDate.get(dt);
          return pt ? Number((pt.twrIndex * 100).toFixed(2)) : null;
        }),
      })),
    ];

    return {
      animation: false,
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: surface,
        borderColor: border,
        borderWidth: 1,
        padding: [10, 12],
        textStyle: { color: textMain, fontSize: 12 },
        axisPointer: crosshair,
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [];
          if (arr.length === 0) return '';
          const dt = String((arr[0] as { axisValueLabel?: string }).axisValueLabel ?? '');
          const benchIdx = benchByDate.get(dt);
          const benchPct = benchIdx !== undefined ? (benchIdx - 1) * 100 : null;

          let html = `<div style="min-width:340px;max-width:460px;font-family:inherit;">`;
          html += `<div style="font-size:11px;font-family:monospace;color:${textMuted};margin-bottom:6px;border-bottom:1px solid ${border};padding-bottom:4px;">${escapeTooltipHtml(dt)} · Normalized Growth (Start = 100)</div>`;

          if (benchIdx !== undefined && benchPct !== null) {
            const bSign = benchPct >= 0 ? '+' : '';
            html += `<div style="display:flex;justify-content:space-between;align-items:center;gap:14px;margin-bottom:6px;font-size:11px;color:${textSec};">`;
            html += `<span><span style="display:inline-block;width:10px;border-top:2px dashed ${sBench};margin-right:6px;vertical-align:middle;"></span>${escapeTooltipHtml(base.strategySnapshot.benchmarkSymbol)} (Benchmark)</span>`;
            html += `<span style="font-family:monospace;">${(benchIdx * 100).toFixed(1)} (${bSign}${benchPct.toFixed(1)}%)</span>`;
            html += `</div>`;
          }

          for (const entry of runMaps) {
            const pt = entry.byDate.get(dt);
            if (!pt) continue;
            const idxVal = pt.twrIndex * 100;
            const retPct = (pt.twrIndex - 1) * 100;
            const ddPct = pt.drawdown * 100;
            const diffBench = benchPct !== null ? retPct - benchPct : null;
            html += `<div style="padding:5px 0;border-top:1px solid ${border};">`;
            html += `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">`;
            html += `<span style="font-weight:600;color:${textMain};max-width:295px;white-space:normal;line-height:1.25;"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${entry.color};margin-right:6px;vertical-align:middle;"></span>${escapeTooltipHtml(entry.run.name)}</span>`;
            html += `<span style="font-family:monospace;font-weight:600;color:${textMain};white-space:nowrap;">${idxVal.toFixed(1)} <span style="font-weight:400;color:${textSec};">(${retPct >= 0 ? '+' : ''}${retPct.toFixed(1)}%)</span></span>`;
            html += `</div>`;
            html += `<div style="display:flex;justify-content:space-between;gap:10px;font-size:10px;color:${textMuted};margin-top:2px;font-family:monospace;">`;
            html += `<span>${escapeTooltipHtml(entry.tag)}</span>`;
            html += `<span style="white-space:nowrap;">DD ${ddPct.toFixed(1)}%${diffBench !== null ? ` · vsB ${diffBench >= 0 ? '+' : ''}${diffBench.toFixed(1)}pp` : ''}</span>`;
            html += `</div>`;
            html += `</div>`;
          }

          html += `</div>`;
          return html;
        },
      },
      grid: { left: 52, right: 16, top: 20, bottom: 28 },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: textSec, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        scale: true,
        splitLine: { lineStyle: { color: gridLine } },
        axisPointer: {
          label: {
            formatter: (p) => {
              const v = Number(p.value);
              return Number.isFinite(v) ? v.toFixed(1) : '';
            },
          },
        },
        axisLabel: { color: textSec, fontSize: 11 },
      },
      series,
    };
  }, [selected, resolvedTheme]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Compare Runs</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Compare up to four saved runs side by side. Click any run to open its full 8-category specification preview on the right.
          </p>
        </div>
        <span className="text-[11px] text-[var(--ql-text-muted)] font-mono-id">
          {selected.length} / 4 selected
        </span>
      </div>

      {/* Run picker: checkbox toggles comparison, card click opens side preview */}
      <div className="ql-surface rounded-[8px] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12px] font-medium text-[var(--ql-text-secondary)]">
            Saved Runs ({workspaceRuns.length})
          </div>
          <div className="inline-flex items-center gap-1 text-[11px] text-[var(--ql-text-muted)]">
            <PanelRightOpen className="w-3 h-3" /> Click a run to preview on the side · check box to compare
          </div>
        </div>
        {workspaceRuns.length === 0 ? (
          <div className="text-[13px] text-[var(--ql-text-muted)]">No saved runs in this workspace yet.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-2">
            {workspaceRuns.map((r) => {
              const idx = compareRunIds.indexOf(r.id);
              const checked = idx >= 0;
              const isPreviewing = previewRunId === r.id;
              const colorVar = checked ? `var(${SERIES_VARS[idx % 4]})` : undefined;
              const tag = getRunQuickTag(r);
              return (
                <div
                  key={r.id}
                  className={`group rounded-[6px] border transition-colors flex items-stretch ${
                    isPreviewing
                      ? 'border-[var(--ql-accent)] ring-1 ring-[var(--ql-accent)]/40 bg-[var(--ql-accent-soft)]'
                      : checked
                      ? 'border-[var(--ql-accent)]/60 bg-[var(--ql-accent-soft)]'
                      : 'border-[var(--ql-border)] bg-[var(--ql-canvas)] hover:border-[var(--ql-text-muted)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleCompareRun(r.id)}
                    aria-label={checked ? `Remove ${r.name} from comparison` : `Add ${r.name} to comparison`}
                    aria-pressed={checked}
                    className="px-2.5 flex items-center justify-center border-r border-[var(--ql-border-subtle)] shrink-0 hover:bg-[var(--ql-raised)]/60 rounded-l-[5px]"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center transition-colors"
                      style={{
                        backgroundColor: colorVar ?? 'transparent',
                        borderColor: colorVar ?? 'var(--ql-border)',
                      }}
                    >
                      {checked && <Check className="w-2.5 h-2.5 text-[#111] stroke-[3]" />}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewRunId((prev) => (prev === r.id ? null : r.id))}
                    className="flex-1 min-w-0 text-left px-3 py-2 flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className={`text-[12px] truncate ${checked || isPreviewing ? 'font-semibold text-[var(--ql-text)]' : 'font-medium text-[var(--ql-text-secondary)] group-hover:text-[var(--ql-text)]'}`}>
                        {r.name}
                      </span>
                      <span className="font-mono-id text-[11px] font-medium text-[var(--ql-text)] shrink-0">
                        {fmtPct(r.metrics.cagr)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono-id text-[var(--ql-text-muted)]">
                      <span className="truncate">{tag}</span>
                      <span className="shrink-0 inline-flex items-center gap-1.5">
                        {trustScoresByRunId.has(r.id) && (() => {
                          const ts = trustScoresByRunId.get(r.id)!;
                          const badgeColor =
                            ts.tier === 'Strong'
                              ? 'var(--ql-positive)'
                              : ts.tier === 'Moderate'
                              ? 'var(--ql-accent)'
                              : ts.tier === 'Weak' || ts.tier === 'Critical'
                              ? 'var(--ql-negative)'
                              : 'var(--ql-caution)';
                          return (
                            <span className="inline-flex items-center gap-0.5 font-medium" style={{ color: badgeColor }}>
                              <ShieldCheck className="w-2.5 h-2.5" />
                              {ts.score}/100
                            </span>
                          );
                        })()}
                        <span>
                          {r.provenance.startDate.slice(0, 4)}–{r.provenance.endDate.slice(0, 4)}
                        </span>
                      </span>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {mixedVersions && (
        <div className="p-3 rounded-[6px] border border-[var(--ql-caution)] bg-[var(--ql-caution-soft)] text-[12px] text-[var(--ql-text)]">
          Mixed-version comparison: selected runs use different engine versions or dataset fingerprints. Excluded from corroboration counts.
        </div>
      )}

      {selected.length > 0 && (
        <>
          {/* Overlay Growth Chart */}
          <div className="ql-surface rounded-[8px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">Normalized Growth Index (Start = 100)</h2>
              <div className="flex flex-wrap items-center gap-3 text-[12px] text-[var(--ql-text-secondary)]">
                {selected.map((r, idx) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setPreviewRunId(r.id)}
                    className={`inline-flex items-center gap-1.5 hover:text-[var(--ql-text)] transition-colors ${
                      previewRunId === r.id ? 'underline decoration-[var(--ql-accent)] underline-offset-4' : ''
                    }`}
                  >
                    <span className="w-3 h-0.5 shrink-0" style={{ backgroundColor: `var(${SERIES_VARS[idx % 4]})` }} />
                    <span className="text-[var(--ql-text)] font-medium">{r.name}</span>
                    <span className="hidden lg:inline font-mono-id text-[10px] text-[var(--ql-text-muted)]">
                      ({getRunQuickTag(r).split(' · ').slice(0, 2).join(' · ')})
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="p-2">
              <EChartBox option={overlayOption} height={330} />
            </div>
          </div>

          {/* Categorized Metrics Table */}
          <div className="ql-surface rounded-[8px] overflow-x-auto">
            <table className="w-full text-[13px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                  <th className="px-4 py-2.5 text-left font-medium w-[220px]">Metric</th>
                  {selected.map((r, idx) => (
                    <th key={r.id} className="px-4 py-2.5 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => setPreviewRunId(r.id)}
                        className="ml-auto flex flex-col items-end gap-0.5 text-right hover:text-[var(--ql-accent)] transition-colors"
                      >
                        <span className={`text-[var(--ql-text)] leading-tight max-w-[260px] ${previewRunId === r.id ? 'underline decoration-[var(--ql-accent)] underline-offset-2' : 'hover:underline'}`}>
                          <span
                            className="inline-block w-2 h-2 rounded-[2px] mr-1.5 align-middle"
                            style={{ backgroundColor: `var(${SERIES_VARS[idx % 4]})` }}
                          />
                          {r.name}
                        </span>
                        <span className="text-[10px] font-normal font-mono-id text-[var(--ql-text-muted)]">
                          {getRunQuickTag(r)}
                        </span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {METRIC_GROUPS.map((group) => (
                  <GroupRows key={group.title} group={group} selected={selected} />
                ))}
                <tr className="border-b border-[var(--ql-border-subtle)] bg-[var(--ql-canvas)]/50">
                  <td className="px-4 py-2.5 text-[var(--ql-text-secondary)]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ql-text)]">
                      <ShieldCheck className="w-3.5 h-3.5 text-[var(--ql-accent)]" />
                      Trust Score
                    </span>
                  </td>
                  {selected.map((r) => {
                    const ts = trustScoresByRunId.get(r.id);
                    const scoreColor = !ts
                      ? 'var(--ql-text)'
                      : ts.tier === 'Strong'
                      ? 'var(--ql-positive)'
                      : ts.tier === 'Moderate'
                      ? 'var(--ql-accent)'
                      : ts.tier === 'Weak' || ts.tier === 'Critical'
                      ? 'var(--ql-negative)'
                      : 'var(--ql-caution)';
                    return (
                      <td key={r.id} className="px-4 py-2.5 text-right">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="font-semibold font-mono-id" style={{ color: scoreColor }}>
                            {ts ? `${ts.score} / 100` : '—'}
                            {ts && (
                              <span className="ml-1.5 text-[10px] font-normal font-sans text-[var(--ql-text-muted)]">
                                {ts.tier}
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => openTrustForRun(r.id)}
                            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--ql-accent)] hover:underline"
                          >
                            Can I Trust This?
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Side-by-side 8-category Strategy Configuration Matrix (all 1-4 runs) */}
          <div className="ql-surface rounded-[8px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--ql-border)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">
                  Strategy Configuration Matrix ({selected.length} {selected.length === 1 ? 'run' : 'runs'})
                </h2>
                <p className="text-[11px] text-[var(--ql-text-muted)]">
                  Side-by-side breakdown of every rule, asset, filter, risk control, cost setting, and data source.
                  {selected.length >= 2 && ` ${totalDiffCount} setting${totalDiffCount === 1 ? '' : 's'} differ across selected runs.`}
                </p>
              </div>
              {selected.length >= 2 && (
                <div className="flex items-center gap-1 border border-[var(--ql-border)] rounded-[5px] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDiffsOnly(false)}
                    className={`px-2 py-0.5 rounded-[3px] ${!diffsOnly ? 'bg-[var(--ql-raised)] text-[var(--ql-text)] font-medium' : 'text-[var(--ql-text-muted)]'}`}
                  >
                    All settings
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiffsOnly(true)}
                    className={`px-2 py-0.5 rounded-[3px] ${diffsOnly ? 'bg-[var(--ql-accent-soft)] text-[var(--ql-accent)] font-medium' : 'text-[var(--ql-text-muted)]'}`}
                  >
                    Differences only ({totalDiffCount})
                  </button>
                </div>
              )}
            </div>

            {visibleCategories.length === 0 ? (
              <div className="px-4 py-6 text-[13px] text-[var(--ql-text-muted)] text-center">
                All selected runs share identical strategy settings and dataset provenance.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                      <th className="px-4 py-2 text-left font-medium w-[200px]">Category / Setting</th>
                      {selected.map((r, idx) => (
                        <th key={r.id} className="px-4 py-2 text-left font-medium min-w-[180px]">
                          <button
                            type="button"
                            onClick={() => setPreviewRunId(r.id)}
                            className="inline-flex items-center gap-1.5 text-[var(--ql-text)] hover:underline text-left"
                          >
                            <span
                              className="w-2 h-2 rounded-[2px] shrink-0"
                              style={{ backgroundColor: `var(${SERIES_VARS[idx % 4]})` }}
                            />
                            <span className="truncate max-w-[230px]">{r.name}</span>
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleCategories.map((cat) => (
                      <MatrixCategoryRows key={cat.id} category={cat} colCount={selected.length} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Sleek click-to-preview slide-over drawer */}
      <StrategyPreviewDrawer
        run={previewRun}
        accentColor={previewColor}
        baselineRun={baselineRun}
        trustScore={previewRun ? trustScoresByRunId.get(previewRun.id) ?? null : null}
        isSelectedForCompare={previewRun ? compareRunIds.includes(previewRun.id) : false}
        canAddToCompare={compareRunIds.length < 4}
        onToggleCompare={() => previewRun && toggleCompareRun(previewRun.id)}
        onOpenOverview={() => {
          if (!previewRun) return;
          selectRun(previewRun.id);
          setRoute('overview');
        }}
        onOpenTrust={() => {
          if (!previewRun) return;
          openTrustForRun(previewRun.id);
        }}
        onClose={() => setPreviewRunId(null)}
      />
    </div>
  );
}

function GroupRows({ group, selected }: { group: MetricGroupDef; selected: BacktestRun[] }) {
  return (
    <>
      <tr className="bg-[var(--ql-canvas)] border-b border-[var(--ql-border)]">
        <td
          colSpan={selected.length + 1}
          className="px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ql-text-muted)]"
        >
          {group.title}
        </td>
      </tr>
      {group.rows.map((row) => {
        let bestIdx = -1;
        if (selected.length >= 2 && row.score) {
          const vals = selected.map((r) => row.score!(r));
          const finite = vals.filter((v): v is number => v !== null && Number.isFinite(v));
          if (finite.length >= 2 && new Set(finite).size > 1) {
            const target = row.higherIsBetter ? Math.max(...finite) : Math.min(...finite);
            bestIdx = vals.findIndex((v) => v === target);
          }
        }
        return (
          <tr key={row.label} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
            <td className="px-4 py-2 text-[var(--ql-text-secondary)]">{row.label}</td>
            {selected.map((r, i) => (
              <td
                key={r.id}
                className={`px-4 py-2 text-right font-medium ${
                  i === bestIdx ? 'text-[var(--ql-positive)]' : 'text-[var(--ql-text)]'
                }`}
              >
                {row.render(r)}
              </td>
            ))}
          </tr>
        );
      })}
    </>
  );
}

function MatrixCategoryRows({
  category,
  colCount,
}: {
  category: ReturnType<typeof buildComparisonMatrix>[number];
  colCount: number;
}) {
  return (
    <>
      <tr className="bg-[var(--ql-canvas)] border-b border-[var(--ql-border)]">
        <td
          colSpan={colCount + 1}
          className="px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ql-accent)]"
        >
          {category.category}
          {category.diffCount > 0 && (
            <span className="ml-2 font-mono-id text-[10px] text-[var(--ql-text-muted)] font-normal normal-case tracking-normal">
              ({category.diffCount} {category.diffCount === 1 ? 'diff' : 'diffs'})
            </span>
          )}
        </td>
      </tr>
      {category.rows.map((row) => (
        <tr
          key={`${category.id}:${row.label}`}
          className={`border-b border-[var(--ql-border-subtle)] last:border-b-0 ${
            row.differs ? 'bg-[var(--ql-accent-soft)]' : ''
          }`}
        >
          <td className="px-4 py-2 text-[var(--ql-text-secondary)] whitespace-nowrap">
            {row.label}
            {row.differs && (
              <span className="ml-1.5 text-[9px] uppercase tracking-wide text-[var(--ql-accent)] font-semibold">
                diff
              </span>
            )}
          </td>
          {row.values.map((val, i) => (
            <td
              key={i}
              className={`px-4 py-2 font-mono-id break-words max-w-[260px] ${
                row.differs ? 'text-[var(--ql-text)] font-medium' : 'text-[var(--ql-text-secondary)]'
              }`}
            >
              {val}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
