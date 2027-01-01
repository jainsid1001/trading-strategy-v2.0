import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import { fmtCurrency, fmtPct, fmtPp, fmtRatio } from '../core/format';
import { diffStrategies } from '../core/parser';
import { EChartBox, buildCrosshairConfig, readChartTheme, readCssVar } from '../components/EChartBox';
import { useApp } from '../store/AppContext';

const SERIES_VARS = ['--ql-series-1', '--ql-series-2', '--ql-series-3', '--ql-series-4'];
const SERIES_FALLBACKS = ['#C79246', '#5B8CA8', '#4BA37E', '#9E82B3'];

export function CompareView() {
  const { workspaceRuns, compareRunIds, toggleCompareRun, resolvedTheme, selectRun, setRoute } = useApp();

  const selected = useMemo(
    () => compareRunIds.map((id) => workspaceRuns.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => Boolean(r)),
    [compareRunIds, workspaceRuns]
  );

  const mixedVersions = useMemo(() => {
    if (selected.length < 2) return false;
    const engines = new Set(selected.map((r) => r.provenance.engineVersion));
    const datasets = new Set(selected.map((r) => r.provenance.datasetFingerprint));
    return engines.size > 1 || datasets.size > 1;
  }, [selected]);

  const overlayOption = useMemo<EChartsOption>(() => {
    void resolvedTheme;
    if (selected.length === 0) return {};
    const theme = readChartTheme();
    const { textSec, gridLine, surface, border, textMain, sBench } = theme;
    const crosshair = buildCrosshairConfig(theme);

    const base = selected[0];
    const step = Math.max(1, Math.floor(base.daily.length / 450));
    const dates = base.daily.filter((_, i) => i % step === 0 || i === base.daily.length - 1).map((d) => d.date);
    const benchByDate = new Map(base.daily.map((d) => [d.date, d.benchmarkTwrIndex]));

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
      ...selected.map((run, idx) => {
        const color = readCssVar(SERIES_VARS[idx % 4], SERIES_FALLBACKS[idx % 4]);
        const map = new Map(run.daily.map((d) => [d.date, d.twrIndex]));
        return {
          name: run.name,
          type: 'line' as const,
          showSymbol: false,
          lineStyle: { color, width: 2 },
          itemStyle: { color },
          data: dates.map((dt) => {
            const v = map.get(dt);
            return v !== undefined ? Number((v * 100).toFixed(2)) : null;
          }),
        };
      }),
    ];

    return {
      animation: false,
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: surface,
        borderColor: border,
        borderWidth: 1,
        textStyle: { color: textMain, fontSize: 12 },
        axisPointer: crosshair,
        valueFormatter: (v) => (typeof v === 'number' ? v.toFixed(2) : '—'),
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

  const ruleDiffs = useMemo(() => {
    if (selected.length < 2) return [];
    return diffStrategies(selected[0].strategySnapshot, selected[1].strategySnapshot);
  }, [selected]);

  const metricRows = [
    { label: 'Ending Wealth', get: (r: typeof selected[number]) => fmtCurrency(r.metrics.endingWealth) },
    { label: 'CAGR (TWR)', get: (r: typeof selected[number]) => fmtPct(r.metrics.cagr) },
    { label: 'Net CAGR Diff vs Bench', get: (r: typeof selected[number]) => fmtPp(r.metrics.cagrDiffPp) },
    { label: 'Max Drawdown', get: (r: typeof selected[number]) => fmtPct(r.metrics.maxDrawdown) },
    { label: 'Sharpe (Rf=0)', get: (r: typeof selected[number]) => fmtRatio(r.metrics.sharpe) },
    { label: 'Sortino', get: (r: typeof selected[number]) => fmtRatio(r.metrics.sortino) },
    { label: 'Calmar', get: (r: typeof selected[number]) => fmtRatio(r.metrics.calmar) },
    { label: 'Volatility (ann.)', get: (r: typeof selected[number]) => fmtPct(r.metrics.volatility) },
    { label: 'Avg Exposure', get: (r: typeof selected[number]) => fmtPct(r.metrics.avgExposure, 1) },
    { label: 'Annual Turnover', get: (r: typeof selected[number]) => fmtRatio(r.metrics.annualTurnover, 2, '×') },
    { label: 'Closed Trades', get: (r: typeof selected[number]) => String(r.metrics.closedTradeCount) },
    { label: 'Win Rate', get: (r: typeof selected[number]) => fmtPct(r.metrics.winRate, 1) },
    { label: 'Total Fees', get: (r: typeof selected[number]) => fmtCurrency(r.metrics.totalFees, { decimals: 2 }) },
    { label: 'Sessions', get: (r: typeof selected[number]) => String(r.metrics.sessions) },
    { label: 'Accounting Check', get: (r: typeof selected[number]) => (r.accounting.passed ? 'Passed' : 'Failed') },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Compare Runs</h1>
        <p className="text-[13px] text-[var(--ql-text-secondary)]">
          Select up to four saved runs to compare normalized wealth (TWR = 100), risk-adjusted metrics, and exact parameter differences.
        </p>
      </div>

      {/* Run picker */}
      <div className="ql-surface rounded-[8px] p-3.5">
        <div className="text-[12px] font-medium text-[var(--ql-text-secondary)] mb-2">
          Saved Runs ({workspaceRuns.length})
        </div>
        {workspaceRuns.length === 0 ? (
          <div className="text-[13px] text-[var(--ql-text-muted)]">No saved runs in this workspace yet.</div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {workspaceRuns.map((r) => {
              const idx = compareRunIds.indexOf(r.id);
              const checked = idx >= 0;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => toggleCompareRun(r.id)}
                  className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] border text-[12px] transition-colors ${
                    checked
                      ? 'border-[var(--ql-accent)] bg-[var(--ql-accent-soft)] text-[var(--ql-text)] font-medium'
                      : 'border-[var(--ql-border)] bg-[var(--ql-canvas)] text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)]'
                  }`}
                >
                  {checked && (
                    <span
                      className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                      style={{ backgroundColor: `var(${SERIES_VARS[idx % 4]})` }}
                    />
                  )}
                  <span className="max-w-[200px] truncate">{r.name}</span>
                  <span className="font-mono-id text-[11px] text-[var(--ql-text-muted)]">{fmtPct(r.metrics.cagr)}</span>
                </button>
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
          <div className="ql-surface rounded-[8px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">Normalized Growth Index (Start = 100)</h2>
              <div className="flex flex-wrap items-center gap-3 text-[12px] text-[var(--ql-text-secondary)]">
                {selected.map((r, idx) => (
                  <span key={r.id} className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5" style={{ backgroundColor: `var(${SERIES_VARS[idx % 4]})` }} />
                    {r.name}
                  </span>
                ))}
              </div>
            </div>
            <div className="p-2">
              <EChartBox option={overlayOption} height={320} />
            </div>
          </div>

          <div className="ql-surface rounded-[8px] overflow-x-auto">
            <table className="w-full text-[13px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                  <th className="px-4 py-2 text-left font-medium">Metric</th>
                  {selected.map((r) => (
                    <th key={r.id} className="px-4 py-2 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => {
                          selectRun(r.id);
                          setRoute('overview');
                        }}
                        className="hover:text-[var(--ql-accent)] hover:underline"
                      >
                        {r.name}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {metricRows.map((row) => (
                  <tr key={row.label} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                    <td className="px-4 py-2 text-[var(--ql-text-secondary)]">{row.label}</td>
                    {selected.map((r) => (
                      <td key={r.id} className="px-4 py-2 text-right font-medium text-[var(--ql-text)]">
                        {row.get(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selected.length >= 2 && (
            <div className="ql-surface rounded-[8px] p-4 space-y-2">
              <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">
                Parameter Differences: {selected[0].name} vs {selected[1].name}
              </h2>
              {ruleDiffs.length === 0 ? (
                <div className="text-[13px] text-[var(--ql-text-muted)]">Identical strategy parameters.</div>
              ) : (
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="border-b border-[var(--ql-border)] text-[var(--ql-text-secondary)]">
                      <th className="py-1.5 text-left font-medium">Field</th>
                      <th className="py-1.5 text-left font-medium">{selected[0].name}</th>
                      <th className="py-1.5 text-left font-medium">{selected[1].name}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ruleDiffs.map((d) => (
                      <tr key={d.field} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                        <td className="py-1.5 text-[var(--ql-text-secondary)]">{d.field}</td>
                        <td className="py-1.5 font-mono-id text-[var(--ql-text)]">{d.before}</td>
                        <td className="py-1.5 font-mono-id text-[var(--ql-accent)]">{d.after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
