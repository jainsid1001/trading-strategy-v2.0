import { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { computeStandardRollingSuite } from '../core/analytics';
import { fmtCurrency, fmtDeltaColor, fmtInt, fmtPct, fmtPp, fmtRatio, fmtShares } from '../core/format';
import { formatIndicatorLabel } from '../core/indicators';
import { DataTable, type ColumnDef } from '../components/DataTable';
import { EChartBox, buildCrosshairConfig, readChartTheme } from '../components/EChartBox';
import { MonthlyHeatmap } from '../components/charts/HeatmapChart';
import { useApp } from '../store/AppContext';
import type { CashLedgerEntry, DrawdownEpisode, FillRecord, TradeRecord } from '../core/types';

export function AnalyticsView() {
  const { route, activeRun, resolvedTheme, settings, inspectTrade, inspectMetric } = useApp();
  const [tradeTab, setTradeTab] = useState<'trades' | 'fills' | 'ledger'>('trades');
  const [selectedHorizon, setSelectedHorizon] = useState<number>(36);
  const [rollingStep, setRollingStep] = useState<number>(1);
  const [dateIdx, setDateIdx] = useState<number>(-1);
  const [decisionIdx, setDecisionIdx] = useState<number>(-1);

  const rollingSuite = useMemo(
    () => (activeRun ? computeStandardRollingSuite(activeRun.monthly, rollingStep) : []),
    [activeRun, rollingStep]
  );

  const activeRolling = useMemo(
    () => rollingSuite.find((r) => r.horizonMonths === selectedHorizon) ?? rollingSuite.find((r) => r.available) ?? null,
    [rollingSuite, selectedHorizon]
  );

  const rollingChartOpt = useMemo<EChartsOption>(() => {
    void resolvedTheme;
    if (!activeRolling || !activeRolling.available) return {};
    const theme = readChartTheme();
    const { textSec, gridLine, surface, border, textMain, pos, neg } = theme;
    const crosshair = buildCrosshairConfig(theme);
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
        valueFormatter: (v) => (typeof v === 'number' ? `${v >= 0 ? '+' : ''}${v.toFixed(2)} ${activeRolling.isAnnualized ? 'pp/yr' : 'pp'}` : '—'),
      },
      grid: { left: 54, right: 16, top: 18, bottom: 28 },
      xAxis: {
        type: 'category',
        data: activeRolling.windows.map((w) => w.startDate),
        axisLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: textSec, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: gridLine } },
        axisPointer: {
          label: {
            formatter: (p) => {
              const v = Number(p.value);
              return Number.isFinite(v)
                ? `${v >= 0 ? '+' : ''}${v.toFixed(1)} ${activeRolling.isAnnualized ? 'pp/yr' : 'pp'}`
                : '';
            },
          },
        },
        axisLabel: { color: textSec, fontSize: 11, formatter: (v: number) => `${v}pp` },
      },
      series: [
        {
          name: `Excess (${activeRolling.label})`,
          type: 'bar',
          data: activeRolling.windows.map((w) => ({
            value: Number((w.excessReturn * 100).toFixed(2)),
            itemStyle: { color: w.excessReturn >= 0 ? pos : neg, opacity: 0.85 },
          })),
        },
      ],
    };
  }, [activeRolling, resolvedTheme]);

  if (!activeRun) {
    return (
      <div className="ql-surface rounded-[8px] p-6 text-sm text-[var(--ql-text-muted)]">
        No active run selected. Run a backtest first to view analytics.
      </div>
    );
  }

  const m = activeRun.metrics;
  const bench = activeRun.strategySnapshot.benchmarkSymbol;
  const prec = settings.precision;

  if (route === 'performance') {
    const rows = [
      { label: 'Beginning Wealth', strat: fmtCurrency(m.beginningWealth), bench: fmtCurrency(m.beginningWealth), key: 'endingWealth' },
      { label: 'Ending Wealth', strat: fmtCurrency(m.endingWealth), bench: fmtCurrency(m.benchmarkEndingWealth), key: 'endingWealth' },
      { label: 'Net Profit (after fees)', strat: fmtCurrency(m.netProfit, { signed: true }), bench: fmtCurrency(m.benchmarkEndingWealth - m.beginningWealth, { signed: true }), key: 'endingWealth' },
      { label: 'Total Return (TWR)', strat: fmtPct(m.twrTotalReturn, prec, true), bench: fmtPct(m.benchmarkTotalReturn, prec, true), key: 'cagr' },
      { label: 'CAGR (TWR)', strat: fmtPct(m.cagr, prec), bench: fmtPct(m.benchmarkCagr, prec), key: 'cagr' },
      { label: 'Net CAGR Difference', strat: fmtPp(m.cagrDiffPp, prec), bench: '—', key: 'cagrDiffPp' },
      { label: 'XIRR (Money-Weighted)', strat: fmtPct(m.xirr, prec), bench: '—', key: 'cagr' },
      { label: 'Arithmetic Annual Return', strat: fmtPct(m.arithmeticAnnualReturn, prec), bench: '—', key: 'cagr' },
      { label: 'Relative Wealth Multiple', strat: fmtRatio(m.relativeWealthRatio, 3, '×'), bench: '1.000×', key: 'cagrDiffPp' },
      { label: 'Total Dividends Received', strat: fmtCurrency(m.totalDividends, { decimals: 2 }), bench: '—', key: 'endingWealth' },
      { label: 'Total Modeled Fees', strat: fmtCurrency(m.totalFees, { decimals: 2 }), bench: '—', key: 'annualTurnover' },
      { label: 'Positive Months', strat: fmtPct(m.positiveMonthsPct, 1), bench: '—', key: 'cagr' },
      { label: 'Positive Years', strat: fmtPct(m.positiveYearsPct, 1), bench: '—', key: 'cagr' },
      { label: 'Best Month', strat: m.bestMonth ? `${m.bestMonth.period} (${fmtPct(m.bestMonth.ret, 2, true)})` : '—', bench: '—', key: 'cagr' },
      { label: 'Worst Month', strat: m.worstMonth ? `${m.worstMonth.period} (${fmtPct(m.worstMonth.ret, 2, true)})` : '—', bench: '—', key: 'cagr' },
      { label: 'Worst Relative Year', strat: m.worstRelativeYear ? `${m.worstRelativeYear.year} (${fmtPp(m.worstRelativeYear.diffPp)})` : '—', bench: '—', key: 'cagrDiffPp' },
    ];
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Performance</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Full-run return decomposition for {activeRun.name} ({activeRun.provenance.startDate} → {activeRun.provenance.endDate}).
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="ql-surface rounded-[8px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--ql-border)] text-[14px] font-semibold">Return Summary</div>
            <table className="w-full text-[13px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                  <th className="px-4 py-2 text-left font-medium">Metric</th>
                  <th className="px-4 py-2 text-right font-medium">Strategy</th>
                  <th className="px-4 py-2 text-right font-medium">{bench}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.label}
                    onClick={() => inspectMetric(r.key)}
                    className="border-b border-[var(--ql-border-subtle)] last:border-b-0 hover:bg-[var(--ql-raised)] cursor-pointer"
                  >
                    <td className="px-4 py-1.5 text-[var(--ql-text-secondary)]">{r.label}</td>
                    <td className="px-4 py-1.5 text-right font-medium text-[var(--ql-text)]">{r.strat}</td>
                    <td className="px-4 py-1.5 text-right text-[var(--ql-text-secondary)]">{r.bench}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="ql-surface rounded-[8px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--ql-border)] text-[14px] font-semibold">Calendar Year Comparison</div>
            <div className="overflow-auto max-h-[540px]">
              <table className="w-full text-[12px] tabular-nums">
                <thead className="sticky top-0 bg-[var(--ql-raised)] border-b border-[var(--ql-border)] text-[var(--ql-text-secondary)]">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Year</th>
                    <th className="px-3 py-2 text-right font-medium">Strategy</th>
                    <th className="px-3 py-2 text-right font-medium">{bench}</th>
                    <th className="px-3 py-2 text-right font-medium">Diff (pp)</th>
                    <th className="px-3 py-2 text-right font-medium">Max DD</th>
                    <th className="px-3 py-2 text-right font-medium">End Wealth</th>
                  </tr>
                </thead>
                <tbody>
                  {[...activeRun.annual].reverse().map((a) => (
                    <tr key={a.year} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                      <td className="px-3 py-1.5 font-mono-id">{a.year}{a.partial ? '*' : ''}</td>
                      <td className={`px-3 py-1.5 text-right ${fmtDeltaColor(a.strategyReturn)}`}>{fmtPct(a.strategyReturn, 2, true)}</td>
                      <td className="px-3 py-1.5 text-right text-[var(--ql-text-secondary)]">{fmtPct(a.benchmarkReturn, 2, true)}</td>
                      <td className={`px-3 py-1.5 text-right font-medium ${fmtDeltaColor(a.diffPp)}`}>{fmtPp(a.diffPp)}</td>
                      <td className="px-3 py-1.5 text-right text-[var(--ql-negative)]">{fmtPct(a.maxDrawdown)}</td>
                      <td className="px-3 py-1.5 text-right">{fmtCurrency(a.strategyEndEquity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="ql-surface rounded-[8px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--ql-border)] text-[14px] font-semibold">Monthly Returns</div>
          <div className="p-2">
            <MonthlyHeatmap monthly={activeRun.monthly} annual={activeRun.annual} mode="strategy" />
          </div>
        </div>
      </div>
    );
  }

  if (route === 'rolling') {
    const thresholds = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.0];
    const availableHorizons = rollingSuite.filter((r) => r.available);
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Rolling Investor Experience</h1>
            <p className="text-[13px] text-[var(--ql-text-secondary)]">
              Complete-month rolling holding periods (cumulative &lt; 1Y, annualized ≥ 1Y). Overlapping windows do not create independent history; frequencies are historical, not future probabilities.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[12px]">
            <label htmlFor="roll-step" className="text-[var(--ql-text-secondary)]">Start spacing:</label>
            <select
              id="roll-step"
              value={rollingStep}
              onChange={(e) => setRollingStep(Number(e.target.value))}
              className="ql-input text-[12px]"
            >
              <option value={1}>Monthly (every start)</option>
              <option value={3}>Quarterly</option>
              <option value={6}>Semiannual</option>
              <option value={12}>Annual</option>
            </select>
          </div>
        </div>

        <div className="ql-surface rounded-[8px] overflow-x-auto">
          <table className="w-full text-[12px] tabular-nums">
            <thead>
              <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                <th className="px-3 py-2 text-left font-medium">Horizon</th>
                <th className="px-3 py-2 text-right font-medium">Windows</th>
                <th className="px-3 py-2 text-right font-medium">Disjoint</th>
                <th className="px-3 py-2 text-right font-medium">Win vs {bench}</th>
                <th className="px-3 py-2 text-right font-medium">Abs Loss Freq</th>
                <th className="px-3 py-2 text-right font-medium">Median Strat</th>
                <th className="px-3 py-2 text-right font-medium">Mean Excess</th>
                <th className="px-3 py-2 text-right font-medium">Median Excess</th>
                <th className="px-3 py-2 text-right font-medium">Worst Excess</th>
                <th className="px-3 py-2 text-right font-medium">Best Excess</th>
              </tr>
            </thead>
            <tbody>
              {rollingSuite.map((r) => (
                <tr
                  key={r.horizonMonths}
                  onClick={() => r.available && setSelectedHorizon(r.horizonMonths)}
                  className={`border-b border-[var(--ql-border-subtle)] last:border-b-0 ${
                    r.available ? 'cursor-pointer hover:bg-[var(--ql-raised)]' : 'opacity-55'
                  } ${activeRolling?.horizonMonths === r.horizonMonths ? 'bg-[var(--ql-accent-soft)]' : ''}`}
                >
                  <td className="px-3 py-1.5 font-medium">{r.label}</td>
                  {!r.available ? (
                    <td colSpan={9} className="px-3 py-1.5 text-left text-[var(--ql-text-muted)]">
                      Unavailable — {r.reason}
                    </td>
                  ) : (
                    <>
                      <td className="px-3 py-1.5 text-right">{r.totalWindows}</td>
                      <td className="px-3 py-1.5 text-right">{r.disjointCount}</td>
                      <td className="px-3 py-1.5 text-right font-medium">{fmtPct(r.winRate, 1)}</td>
                      <td className="px-3 py-1.5 text-right">{fmtPct(r.absoluteLossRate, 1)}</td>
                      <td className="px-3 py-1.5 text-right">{fmtPct(r.medianStrategy, 2, true)}</td>
                      <td className={`px-3 py-1.5 text-right ${fmtDeltaColor(r.meanExcess)}`}>
                        {r.meanExcess !== null ? fmtPp(r.meanExcess * 100) : '—'}
                      </td>
                      <td className={`px-3 py-1.5 text-right ${fmtDeltaColor(r.medianExcess)}`}>
                        {r.medianExcess !== null ? fmtPp(r.medianExcess * 100) : '—'}
                      </td>
                      <td className="px-3 py-1.5 text-right text-[var(--ql-negative)]">
                        {r.worstExcess ? `${fmtPp(r.worstExcess.value * 100)} (${r.worstExcess.date})` : '—'}
                      </td>
                      <td className="px-3 py-1.5 text-right text-[var(--ql-positive)]">
                        {r.bestExcess ? `${fmtPp(r.bestExcess.value * 100)} (${r.bestExcess.date})` : '—'}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {activeRolling && activeRolling.available && (
          <div className="ql-surface rounded-[8px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex items-center justify-between">
              <h2 className="text-[14px] font-semibold">
                {activeRolling.label} Rolling Excess Return by Start Month ({activeRolling.totalWindows} windows)
              </h2>
              <span className="text-[12px] text-[var(--ql-text-muted)]">
                {activeRolling.firstStart} → {activeRolling.lastStart} · {activeRolling.isAnnualized ? 'Annualized pp/yr' : 'Cumulative pp'}
              </span>
            </div>
            <div className="p-2">
              <EChartBox option={rollingChartOpt} height={260} />
            </div>
          </div>
        )}

        <div className="ql-surface rounded-[8px] p-4 space-y-2">
          <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">Earliest Evaluated Horizon by Win Frequency</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-[12px] tabular-nums">
            {thresholds.map((th) => {
              const firstIdx = availableHorizons.findIndex((h) => (h.winRate ?? 0) >= th);
              const first = firstIdx >= 0 ? availableHorizons[firstIdx] : null;
              const persists =
                firstIdx >= 0 && availableHorizons.slice(firstIdx).every((h) => (h.winRate ?? 0) >= th);
              return (
                <div key={th} className="p-2 rounded-[5px] border border-[var(--ql-border)] bg-[var(--ql-canvas)]">
                  <div className="text-[var(--ql-text-muted)]">≥ {Math.round(th * 100)}% win</div>
                  <div className="font-semibold text-[var(--ql-text)] mt-0.5">{first ? first.label : 'Not reached'}</div>
                  <div className="text-[11px] text-[var(--ql-text-secondary)]">
                    {first ? (persists ? 'Persists' : 'Does not persist') : 'In eligible sample'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (route === 'risk') {
    const riskRows = [
      { label: 'Annualized Volatility', val: fmtPct(m.volatility, prec), key: 'volatility' },
      { label: 'Downside Deviation (MAR=0)', val: fmtPct(m.downsideDeviation, prec), key: 'sortino' },
      { label: 'Sharpe Ratio (Rf=0)', val: fmtRatio(m.sharpe, prec), key: 'sharpe' },
      { label: 'Sortino Ratio', val: fmtRatio(m.sortino, prec), key: 'sortino' },
      { label: 'Calmar Ratio', val: fmtRatio(m.calmar, prec), key: 'calmar' },
      { label: 'Information Ratio', val: fmtRatio(m.informationRatio, prec), key: 'informationRatio' },
      { label: 'Tracking Error (ann.)', val: fmtPct(m.trackingError, prec), key: 'trackingError' },
      { label: `Beta vs ${bench}`, val: fmtRatio(m.beta, prec), key: 'beta' },
      { label: `Jensen Alpha (ann.)`, val: fmtPct(m.alpha, prec, true), key: 'alpha' },
      { label: 'Treynor Ratio', val: fmtRatio(m.treynor, prec), key: 'beta' },
      { label: `Correlation vs ${bench}`, val: fmtRatio(m.correlation, prec), key: 'beta' },
      { label: 'Omega Ratio (0%)', val: fmtRatio(m.omega, prec), key: 'sharpe' },
      { label: 'Upside Capture', val: fmtPct(m.upsideCapture, 1), key: 'beta' },
      { label: 'Downside Capture', val: fmtPct(m.downsideCapture, 1), key: 'beta' },
      { label: 'Skewness (daily)', val: fmtRatio(m.skewness, prec), key: 'volatility' },
      { label: 'Excess Kurtosis (daily)', val: fmtRatio(m.excessKurtosis, prec), key: 'volatility' },
      { label: 'Historical VaR (95%, daily)', val: fmtPct(m.var95, prec), key: 'var95' },
      { label: 'Historical CVaR / ES (95%)', val: fmtPct(m.cvar95, prec), key: 'cvar95' },
      { label: 'Ulcer Index', val: fmtRatio(m.ulcerIndex, prec), key: 'ulcerIndex' },
      { label: 'Longest Underwater (sessions)', val: fmtInt(m.longestUnderwaterSessions), key: 'maxDrawdown' },
      { label: 'Longest Below Rel Peak', val: fmtInt(m.longestBelowRelPeakSessions), key: 'cagrDiffPp' },
      { label: 'Annual Turnover (1-way)', val: fmtRatio(m.annualTurnover, 2, '×'), key: 'annualTurnover' },
    ];

    const ddCols: ColumnDef<DrawdownEpisode>[] = [
      { key: 'peak', label: 'Peak Date', mono: true, sortValue: (d) => d.peakDate, render: (d) => d.peakDate },
      { key: 'trough', label: 'Trough Date', mono: true, sortValue: (d) => d.troughDate, render: (d) => d.troughDate },
      { key: 'rec', label: 'Recovery', mono: true, sortValue: (d) => d.recoveryDate ?? '9999', render: (d) => d.recoveryDate ?? 'Unrecovered' },
      {
        key: 'depth',
        label: 'Depth',
        align: 'right',
        sortValue: (d) => d.depth,
        render: (d) => <span className="text-[var(--ql-negative)] font-medium">{fmtPct(d.depth, prec)}</span>,
      },
      { key: 'p2t', label: 'Peak→Trough', align: 'right', sortValue: (d) => d.peakToTroughSessions, render: (d) => `${d.peakToTroughSessions}d` },
      { key: 'uw', label: 'Total Underwater', align: 'right', sortValue: (d) => d.totalUnderwaterSessions, render: (d) => `${d.totalUnderwaterSessions}d` },
    ];

    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Risk & Drawdowns</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Tail risk, benchmark sensitivity, and major peak-to-trough drawdown episodes. Click any metric row to view its formula.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-[var(--ql-border)] border border-[var(--ql-border)] rounded-[8px] overflow-hidden">
          {riskRows.map((r) => (
            <button
              key={r.label}
              type="button"
              onClick={() => inspectMetric(r.key)}
              className="flex items-center justify-between px-4 py-2.5 bg-[var(--ql-surface)] hover:bg-[var(--ql-raised)] text-left text-[13px]"
            >
              <span className="text-[var(--ql-text-secondary)]">{r.label}</span>
              <span className="font-medium tabular-nums text-[var(--ql-text)]">{r.val}</span>
            </button>
          ))}
        </div>

        <div className="ql-surface rounded-[8px] p-4 space-y-2">
          <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">Drawdown Episodes ({activeRun.drawdowns.length})</h2>
          <DataTable
            rows={activeRun.drawdowns.slice(0, 50)}
            columns={ddCols}
            rowKey={(d) => String(d.id)}
            compact
            exportFilename={`quantlab-drawdowns-${activeRun.id}.csv`}
          />
        </div>
      </div>
    );
  }

  if (route === 'portfolio') {
    const safeDateIdx = dateIdx < 0 || dateIdx >= activeRun.daily.length ? activeRun.daily.length - 1 : dateIdx;
    const snap = activeRun.daily[safeDateIdx];
    const safeDecIdx =
      decisionIdx < 0 || decisionIdx >= activeRun.decisions.length
        ? Math.max(0, activeRun.decisions.length - 1)
        : decisionIdx;
    const decision = activeRun.decisions[safeDecIdx];

    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Portfolio & Decision Inspector</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Inspect historical holdings on any session and examine exact production decision traces (“Why was this bought, sold, or excluded?”).
          </p>
        </div>

        {/* Date slider snapshot */}
        <div className="ql-surface rounded-[8px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">Holdings Snapshot</h2>
            <div className="font-mono-id text-[13px] text-[var(--ql-accent)]">{snap?.date}</div>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, activeRun.daily.length - 1)}
            value={safeDateIdx}
            aria-label="Select session date"
            onChange={(e) => setDateIdx(Number(e.target.value))}
            className="w-full accent-[var(--ql-accent)]"
          />
          {snap && (
            <>
              <div className="flex flex-wrap gap-6 text-[13px] tabular-nums">
                <span><span className="text-[var(--ql-text-secondary)]">Equity:</span> <strong>{fmtCurrency(snap.equity)}</strong></span>
                <span><span className="text-[var(--ql-text-secondary)]">Cash:</span> <strong>{fmtCurrency(snap.cash)}</strong> ({fmtPct(snap.equity > 0 ? snap.cash / snap.equity : 1, 1)})</span>
                <span><span className="text-[var(--ql-text-secondary)]">Invested:</span> <strong>{fmtCurrency(snap.positionsValue)}</strong> ({fmtPct(snap.exposure, 1)})</span>
                <span><span className="text-[var(--ql-text-secondary)]">Receivables:</span> <strong>{fmtCurrency(snap.receivables, { decimals: 2 })}</strong></span>
              </div>
              <table className="w-full text-[13px] tabular-nums border-t border-[var(--ql-border)]">
                <thead>
                  <tr className="border-b border-[var(--ql-border)] text-[var(--ql-text-secondary)]">
                    <th className="py-2 text-left font-medium">Symbol</th>
                    <th className="py-2 text-right font-medium">Shares</th>
                    <th className="py-2 text-right font-medium">Close Price</th>
                    <th className="py-2 text-right font-medium">Avg Cost</th>
                    <th className="py-2 text-right font-medium">Market Value</th>
                    <th className="py-2 text-right font-medium">Weight</th>
                    <th className="py-2 text-right font-medium">Unrealized P&L</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(snap.positions).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-4 text-center text-[var(--ql-text-muted)]">100% Cash on {snap.date}.</td>
                    </tr>
                  ) : (
                    Object.entries(snap.positions).map(([sym, p]) => {
                      const upnl = p.value - p.shares * p.avgCost;
                      return (
                        <tr key={sym} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                          <td className="py-2 font-mono-id font-medium">{sym}</td>
                          <td className="py-2 text-right">{fmtShares(p.shares, activeRun.strategySnapshot.execution.fractionalShares)}</td>
                          <td className="py-2 text-right">${p.price.toFixed(2)}</td>
                          <td className="py-2 text-right">${p.avgCost.toFixed(2)}</td>
                          <td className="py-2 text-right">{fmtCurrency(p.value)}</td>
                          <td className="py-2 text-right">{fmtPct(snap.equity > 0 ? p.value / snap.equity : 0, 2)}</td>
                          <td className={`py-2 text-right ${fmtDeltaColor(upnl)}`}>{fmtCurrency(upnl, { signed: true, decimals: 0 })}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </>
          )}
        </div>

        {/* Decision Inspector */}
        <div className="ql-surface rounded-[8px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">Decision Inspector (Point-in-Time Trace)</h2>
              <p className="text-[12px] text-[var(--ql-text-muted)]">
                Only inputs known at the decision close are shown. Subsequent fills execute on the next eligible open.
              </p>
            </div>
            <select
              aria-label="Select decision date"
              value={safeDecIdx}
              onChange={(e) => setDecisionIdx(Number(e.target.value))}
              className="ql-input font-mono-id text-[12px]"
            >
              {activeRun.decisions.map((d, i) => (
                <option key={d.date} value={i}>
                  {d.date} ({d.ordersGenerated.length} orders)
                </option>
              ))}
            </select>
          </div>

          {decision ? (
            <div className="overflow-x-auto">
              <div className="text-[12px] text-[var(--ql-text-secondary)] mb-2">
                Signal close: <span className="font-mono-id">{decision.date}</span> · Fill date: <span className="font-mono-id">{decision.nextFillDate ?? 'End'}</span> · Target cash: {fmtPct(decision.targetCashWeight, 1)} · {decision.regimeNote}
              </div>
              <table className="w-full text-[12px] tabular-nums">
                <thead>
                  <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                    <th className="px-3 py-2 text-left font-medium">Symbol</th>
                    <th className="px-3 py-2 text-right font-medium">Close</th>
                    <th className="px-3 py-2 text-right font-medium">{formatIndicatorLabel(activeRun.strategySnapshot.ranking.indicator)}</th>
                    <th className="px-3 py-2 text-center font-medium">Rank</th>
                    <th className="px-3 py-2 text-right font-medium">Prior Wt</th>
                    <th className="px-3 py-2 text-right font-medium">Target Wt</th>
                    <th className="px-3 py-2 text-left font-medium">Outcome & Exact Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {decision.candidates.map((c) => (
                    <tr key={c.symbol} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                      <td className="px-3 py-2 font-mono-id font-medium">{c.symbol}</td>
                      <td className="px-3 py-2 text-right">{c.closePrice !== null ? `$${c.closePrice.toFixed(2)}` : '—'}</td>
                      <td className="px-3 py-2 text-right">
                        {c.rankValue !== null
                          ? activeRun.strategySnapshot.ranking.indicator.id.includes('return')
                            ? fmtPct(c.rankValue, 2, true)
                            : c.rankValue.toFixed(3)
                          : 'Warm-up'}
                      </td>
                      <td className="px-3 py-2 text-center font-mono-id">{c.rank ? `#${c.rank}` : '—'}</td>
                      <td className="px-3 py-2 text-right">{fmtPct(c.priorWeight, 1)}</td>
                      <td className={`px-3 py-2 text-right font-medium ${c.selected ? 'text-[var(--ql-positive)]' : ''}`}>
                        {fmtPct(c.targetWeight, 1)}
                      </td>
                      <td className="px-3 py-2 text-[var(--ql-text-secondary)]">{c.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-[13px] text-[var(--ql-text-muted)]">No decision traces recorded for this run.</div>
          )}
        </div>
      </div>
    );
  }

  // Trades & Cash
  const tradeCols: ColumnDef<TradeRecord>[] = [
    { key: 'symbol', label: 'Symbol', mono: true, sortValue: (t) => t.symbol, render: (t) => <span className="font-medium">{t.symbol}</span> },
    { key: 'entry', label: 'Entry Date', mono: true, sortValue: (t) => t.entryDate, render: (t) => t.entryDate },
    { key: 'ep', label: 'Entry Px', align: 'right', sortValue: (t) => t.entryPrice, render: (t) => `$${t.entryPrice.toFixed(2)}` },
    { key: 'exit', label: 'Exit Date', mono: true, sortValue: (t) => t.exitDate ?? '9999', render: (t) => t.exitDate ?? 'OPEN' },
    { key: 'xp', label: 'Exit Px', align: 'right', sortValue: (t) => t.exitPrice, render: (t) => (t.exitPrice !== null ? `$${t.exitPrice.toFixed(2)}` : '—') },
    { key: 'sh', label: 'Shares', align: 'right', sortValue: (t) => t.shares, render: (t) => fmtShares(t.shares) },
    { key: 'fees', label: 'Fees', align: 'right', sortValue: (t) => t.entryFee + t.exitFee, render: (t) => fmtCurrency(t.entryFee + t.exitFee, { decimals: 2 }) },
    {
      key: 'pnl',
      label: 'Net P&L',
      align: 'right',
      sortValue: (t) => t.netPnl,
      render: (t) => <span className={`font-medium ${fmtDeltaColor(t.netPnl)}`}>{fmtCurrency(t.netPnl, { signed: true, decimals: 2 })}</span>,
    },
    {
      key: 'ret',
      label: 'Return',
      align: 'right',
      sortValue: (t) => t.returnPct,
      render: (t) => <span className={fmtDeltaColor(t.returnPct)}>{fmtPct(t.returnPct, 2, true)}</span>,
    },
    { key: 'hold', label: 'Days', align: 'right', sortValue: (t) => t.holdingSessions, render: (t) => `${t.holdingSessions}` },
    { key: 'reason', label: 'Entry Reason', render: (t) => <span className="text-[var(--ql-text-secondary)] truncate block max-w-[220px]" title={t.entryReason}>{t.entryReason}</span> },
  ];

  const fillCols: ColumnDef<FillRecord>[] = [
    { key: 'date', label: 'Fill Date', mono: true, sortValue: (f) => f.date, render: (f) => f.date },
    { key: 'sig', label: 'Signal Date', mono: true, sortValue: (f) => f.signalDate, render: (f) => f.signalDate },
    { key: 'sym', label: 'Symbol', mono: true, sortValue: (f) => f.symbol, render: (f) => f.symbol },
    {
      key: 'side',
      label: 'Side',
      sortValue: (f) => f.side,
      render: (f) => <span className={f.side === 'BUY' ? 'text-[var(--ql-positive)] font-medium' : 'text-[var(--ql-negative)] font-medium'}>{f.side}</span>,
    },
    { key: 'sh', label: 'Shares', align: 'right', sortValue: (f) => f.shares, render: (f) => fmtShares(f.shares) },
    { key: 'px', label: 'Price', align: 'right', sortValue: (f) => f.price, render: (f) => `$${f.price.toFixed(2)}` },
    { key: 'gross', label: 'Gross', align: 'right', sortValue: (f) => f.grossValue, render: (f) => fmtCurrency(f.grossValue, { decimals: 2 }) },
    { key: 'fee', label: 'Fee', align: 'right', sortValue: (f) => f.fee, render: (f) => fmtCurrency(f.fee, { decimals: 2 }) },
    { key: 'gap', label: 'Gap', align: 'right', sortValue: (f) => f.gapPct, render: (f) => fmtPct(f.gapPct, 2, true) },
    { key: 'cap', label: 'Capped', render: (f) => (f.wasCapped ? 'Yes (affordability)' : 'No') },
  ];

  const ledgerCols: ColumnDef<CashLedgerEntry>[] = [
    { key: 'date', label: 'Date', mono: true, sortValue: (l) => l.date, render: (l) => l.date },
    { key: 'type', label: 'Type', sortValue: (l) => l.type, render: (l) => l.type.replace('_', ' ') },
    { key: 'sym', label: 'Symbol', mono: true, render: (l) => l.symbol ?? '—' },
    {
      key: 'amt',
      label: 'Amount',
      align: 'right',
      sortValue: (l) => l.amount,
      render: (l) => <span className={fmtDeltaColor(l.amount)}>{fmtCurrency(l.amount, { signed: true, decimals: 2 })}</span>,
    },
    { key: 'bal', label: 'Cash After', align: 'right', render: (l) => fmtCurrency(l.balanceAfter, { decimals: 2 }) },
    { key: 'rec', label: 'Receivable', align: 'right', render: (l) => fmtCurrency(l.receivableAfter, { decimals: 2 }) },
    { key: 'note', label: 'Note', render: (l) => <span className="text-[var(--ql-text-secondary)]">{l.note}</span> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Trades & Cash Ledger</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            FIFO lot-matched trades, fills, and double-checked cash movements. Click any trade to inspect entry/exit reasons and signal trace.
          </p>
        </div>
        <div className="flex items-center gap-4 text-[12px] tabular-nums text-[var(--ql-text-secondary)]">
          <span>Closed: <strong className="text-[var(--ql-text)]">{m.closedTradeCount}</strong></span>
          <span>Win rate: <strong className="text-[var(--ql-text)]">{fmtPct(m.winRate, 1)}</strong></span>
          <span>Profit factor: <strong className="text-[var(--ql-text)]">{fmtRatio(m.profitFactor, 2)}</strong></span>
          <span>Expectancy: <strong className="text-[var(--ql-text)]">{fmtCurrency(m.expectancy, { signed: true, decimals: 0 })}</strong></span>
          <span>Capped fills: <strong className="text-[var(--ql-text)]">{m.cappedFillCount}</strong></span>
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-[var(--ql-surface)] border border-[var(--ql-border)] rounded-[7px] w-fit">
        {(['trades', 'fills', 'ledger'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTradeTab(t)}
            className={`px-3 py-1 text-[12px] rounded-[5px] ${
              tradeTab === t ? 'bg-[var(--ql-raised)] text-[var(--ql-text)] font-medium' : 'text-[var(--ql-text-secondary)]'
            }`}
          >
            {t === 'trades' ? `Trades (${activeRun.trades.length})` : t === 'fills' ? `Fills (${activeRun.fills.length})` : `Cash Ledger (${activeRun.ledger.length})`}
          </button>
        ))}
      </div>

      <div className="ql-surface rounded-[8px] p-4">
        {tradeTab === 'trades' && (
          <DataTable
            rows={activeRun.trades}
            columns={tradeCols}
            rowKey={(t) => t.id}
            onRowClick={(t) => inspectTrade(t.id)}
            searchable
            searchPlaceholder="Search trades by symbol or reason..."
            exportFilename={`quantlab-trades-${activeRun.id}.csv`}
            compact
          />
        )}
        {tradeTab === 'fills' && (
          <DataTable
            rows={activeRun.fills}
            columns={fillCols}
            rowKey={(f) => f.id}
            searchable
            searchPlaceholder="Search fills..."
            exportFilename={`quantlab-fills-${activeRun.id}.csv`}
            compact
          />
        )}
        {tradeTab === 'ledger' && (
          <DataTable
            rows={activeRun.ledger}
            columns={ledgerCols}
            rowKey={(l) => l.id}
            searchable
            searchPlaceholder="Search cash ledger..."
            exportFilename={`quantlab-ledger-${activeRun.id}.csv`}
            compact
          />
        )}
      </div>
    </div>
  );
}
