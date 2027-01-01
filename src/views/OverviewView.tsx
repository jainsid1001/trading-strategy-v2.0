import { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { ArrowDown, ArrowUp, Database, Eye, EyeOff, Lock, RotateCcw, Sliders } from 'lucide-react';
import { computeStandardRollingSuite } from '../core/analytics';
import { HISTORICAL_POOL_END, HISTORICAL_POOL_START, PROTECTED_POOL_START, WORKSPACE_LABELS } from '../core/constants';
import { downloadText } from '../core/export';
import { fmtCurrency, fmtDeltaColor, fmtPct, fmtPp, fmtRatio } from '../core/format';
import { layoutExportSchema } from '../core/schemas';
import { EChartBox, buildCrosshairConfig, readChartTheme } from '../components/EChartBox';
import { MonthlyHeatmap } from '../components/charts/HeatmapChart';
import { WealthDrawdownChart } from '../components/charts/WealthDrawdownChart';
import { useApp } from '../store/AppContext';

export function OverviewView() {
  const {
    workspace,
    activeRun,
    activeStrategy,
    resolvedTheme,
    settings,
    setRoute,
    inspectDate,
    inspectTrade,
    inspectMetric,
    customizeMode,
    setCustomizeMode,
    activeWidgets,
    setWidgets,
    layouts,
    applyPreset,
    saveCustomPreset,
    showToast,
  } = useApp();

  const [presetName, setPresetName] = useState('');
  const [heatmapMode, setHeatmapMode] = useState<'strategy' | 'excess'>('strategy');

  // Hooks must always run unconditionally
  const annualOption = useMemo<EChartsOption>(() => {
    void resolvedTheme;
    if (!activeRun || activeRun.annual.length === 0) return {};
    const theme = readChartTheme();
    const { textSec, gridLine, surface, border, textMain, s1, sBench } = theme;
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
        valueFormatter: (v) => (typeof v === 'number' ? `${v.toFixed(2)}%` : '—'),
      },
      grid: { left: 48, right: 14, top: 18, bottom: 26 },
      xAxis: {
        type: 'category',
        data: activeRun.annual.map((a) => String(a.year) + (a.partial ? '*' : '')),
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
              return Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(1)}%` : '';
            },
          },
        },
        axisLabel: { color: textSec, fontSize: 11, formatter: (v: number) => `${v}%` },
      },
      series: [
        {
          name: 'Strategy',
          type: 'bar',
          data: activeRun.annual.map((a) => Number((a.strategyReturn * 100).toFixed(2))),
          itemStyle: { color: s1, borderRadius: [2, 2, 0, 0] },
          barMaxWidth: 14,
        },
        {
          name: activeRun.strategySnapshot.benchmarkSymbol,
          type: 'bar',
          data: activeRun.annual.map((a) => Number((a.benchmarkReturn * 100).toFixed(2))),
          itemStyle: { color: sBench, opacity: 0.7, borderRadius: [2, 2, 0, 0] },
          barMaxWidth: 14,
        },
      ],
    };
  }, [activeRun, resolvedTheme]);

  const relWealthOption = useMemo<EChartsOption>(() => {
    void resolvedTheme;
    if (!activeRun || activeRun.daily.length === 0) return {};
    const theme = readChartTheme();
    const { textSec, gridLine, surface, border, textMain, s3 } = theme;
    const crosshair = buildCrosshairConfig(theme);

    const step = Math.max(1, Math.floor(activeRun.daily.length / 400));
    const pts = activeRun.daily.filter((_, i) => i % step === 0 || i === activeRun.daily.length - 1);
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
        valueFormatter: (v) => (typeof v === 'number' ? `${v.toFixed(3)}×` : '—'),
      },
      grid: { left: 48, right: 14, top: 18, bottom: 26 },
      xAxis: {
        type: 'category',
        data: pts.map((p) => p.date),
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
              return Number.isFinite(v) ? `${v.toFixed(2)}×` : '';
            },
          },
        },
        axisLabel: { color: textSec, fontSize: 11, formatter: (v: number) => `${v.toFixed(2)}×` },
      },
      series: [
        {
          name: `Strategy / ${activeRun.strategySnapshot.benchmarkSymbol}`,
          type: 'line',
          showSymbol: false,
          data: pts.map((p) => Number((p.benchmarkTwrIndex > 0 ? p.twrIndex / p.benchmarkTwrIndex : 1).toFixed(4))),
          lineStyle: { color: s3, width: 1.8 },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: textSec, type: 'dashed', width: 1 },
            label: { show: false },
            data: [{ yAxis: 1 }],
          },
        },
      ],
    };
  }, [activeRun, resolvedTheme]);

  const rolling12Option = useMemo<EChartsOption>(() => {
    void resolvedTheme;
    if (!activeRun || activeRun.monthly.length < 13) return {};
    const suite = computeStandardRollingSuite(activeRun.monthly, 1);
    const r12 = suite.find((s) => s.horizonMonths === 12);
    if (!r12 || !r12.available) return {};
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
        valueFormatter: (v) => (typeof v === 'number' ? `${v >= 0 ? '+' : ''}${v.toFixed(2)} pp` : '—'),
      },
      grid: { left: 52, right: 14, top: 18, bottom: 26 },
      xAxis: {
        type: 'category',
        data: r12.windows.map((w) => w.endDate),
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
              return Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(1)} pp` : '';
            },
          },
        },
        axisLabel: { color: textSec, fontSize: 11, formatter: (v: number) => `${v}pp` },
      },
      series: [
        {
          name: 'Rolling 12M Excess',
          type: 'bar',
          data: r12.windows.map((w) => ({
            value: Number((w.excessReturn * 100).toFixed(2)),
            itemStyle: { color: w.excessReturn >= 0 ? pos : neg, opacity: 0.8 },
          })),
        },
      ],
    };
  }, [activeRun, resolvedTheme]);

  // Locked Evaluation workspace screen
  if (workspace === 'locked') {
    return (
      <div className="max-w-3xl space-y-4">
        <div className="ql-surface rounded-[8px] p-6 space-y-3">
          <div className="flex items-center gap-2 text-[var(--ql-caution)]">
            <Lock className="w-5 h-5" />
            <h1 className="text-[20px] font-semibold text-[var(--ql-text)]">Locked Evaluation Workspace</h1>
          </div>
          <p className="text-[14px] text-[var(--ql-text-secondary)]">
            The protected out-of-sample evaluation pool ({PROTECTED_POOL_START} onward) is permanently closed in this build.
            No real release is authorized, and no protected observations are stored or accessible here.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-[13px]">
            <div className="p-3 rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)]">
              <div className="text-[11px] text-[var(--ql-text-muted)]">Historical Research Pool</div>
              <div className="font-mono-id mt-0.5 text-[var(--ql-text)]">{HISTORICAL_POOL_START} → {HISTORICAL_POOL_END}</div>
            </div>
            <div className="p-3 rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)]">
              <div className="text-[11px] text-[var(--ql-text-muted)]">Release State</div>
              <div className="font-medium mt-0.5 text-[var(--ql-caution)]">Closed · 0 / 1 final evaluation events</div>
            </div>
          </div>
          <p className="text-[12px] text-[var(--ql-text-muted)] pt-1">
            To prepare a frozen evaluation manifest, use the Experiments ledger in the Research workspace.
            To verify boundary enforcement with isolated synthetic sentinels, run Audit → Engine Check.
          </p>
        </div>
      </div>
    );
  }

  // Empty state (e.g. Research workspace before user imports data or supplies rules)
  if (!activeRun) {
    return (
      <div className="max-w-3xl space-y-4">
        <div className="ql-surface rounded-[8px] p-6 space-y-4">
          <div>
            <h1 className="text-[20px] font-semibold text-[var(--ql-text)]">
              {WORKSPACE_LABELS[workspace].name} Workspace
            </h1>
            <p className="text-[13px] text-[var(--ql-text-secondary)] mt-1">
              {WORKSPACE_LABELS[workspace].description}
            </p>
          </div>

          {activeStrategy?.status === 'awaiting_rules' && (
            <div className="p-3.5 rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] text-[13px]">
              <div className="font-medium text-[var(--ql-text)]">Original Investment Strategy — Awaiting rules</div>
              <p className="text-[var(--ql-text-secondary)] mt-1">
                Your personal investment strategy has not been supplied yet. QUANTLAB will not invent rules or run candidate searches automatically.
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setRoute('data')} className="ql-btn ql-btn-primary">
              <Database className="w-4 h-4" />
              Import Eligible Data (≤ {HISTORICAL_POOL_END})
            </button>
            <button type="button" onClick={() => setRoute('builder')} className="ql-btn">
              <Sliders className="w-4 h-4" />
              Open Strategy Builder
            </button>
            <button type="button" onClick={() => setRoute('templates')} className="ql-btn">
              Browse Templates
            </button>
          </div>
        </div>
      </div>
    );
  }

  const m = activeRun.metrics;
  const bench = activeRun.strategySnapshot.benchmarkSymbol;
  const prec = settings.precision;

  const kpis = [
    {
      key: 'endingWealth',
      label: 'Ending Wealth',
      value: fmtCurrency(m.endingWealth, { compact: settings.compactCurrency }),
      sub: `Bench: ${fmtCurrency(m.benchmarkEndingWealth, { compact: settings.compactCurrency })}`,
      delta: fmtCurrency(m.excessWealth, { compact: settings.compactCurrency, signed: true }),
      deltaCls: fmtDeltaColor(m.excessWealth),
    },
    {
      key: 'cagr',
      label: 'CAGR (TWR)',
      value: fmtPct(m.cagr, prec),
      sub: `Bench: ${fmtPct(m.benchmarkCagr, prec)}`,
      delta: `${m.yearsElapsed.toFixed(1)} yrs`,
      deltaCls: 'text-[var(--ql-text-muted)]',
    },
    {
      key: 'cagrDiffPp',
      label: 'Net Diff vs Bench',
      value: fmtPp(m.cagrDiffPp, prec),
      sub: `Rel wealth: ${fmtRatio(m.relativeWealthRatio, 2, '×')}`,
      delta: m.cagrDiffPp !== null ? (m.cagrDiffPp >= 0 ? 'Ahead' : 'Trailing') : '—',
      deltaCls: fmtDeltaColor(m.cagrDiffPp),
    },
    {
      key: 'maxDrawdown',
      label: 'Max Drawdown',
      value: fmtPct(m.maxDrawdown, prec),
      sub: `Bench: ${fmtPct(m.benchmarkMaxDrawdown, prec)}`,
      delta: fmtPp((m.maxDrawdown - m.benchmarkMaxDrawdown) * 100, prec),
      deltaCls: fmtDeltaColor(m.maxDrawdown - m.benchmarkMaxDrawdown),
    },
    {
      key: 'sharpe',
      label: 'Sharpe (Rf=0)',
      value: fmtRatio(m.sharpe, prec),
      sub: `Bench: ${fmtRatio(m.benchmarkSharpe, prec)}`,
      delta: `Sortino ${fmtRatio(m.sortino, prec)}`,
      deltaCls: 'text-[var(--ql-text-muted)]',
    },
    {
      key: 'volatility',
      label: 'Volatility (ann.)',
      value: fmtPct(m.volatility, prec),
      sub: `Bench: ${fmtPct(m.benchmarkVolatility, prec)}`,
      delta: `Exp ${fmtPct(m.avgExposure, 0)}`,
      deltaCls: 'text-[var(--ql-text-muted)]',
    },
  ];

  const moveWidget = (idx: number, dir: -1 | 1) => {
    const ordered = [...activeWidgets].sort((a, b) => a.order - b.order);
    const target = idx + dir;
    if (target < 0 || target >= ordered.length) return;
    [ordered[idx], ordered[target]] = [ordered[target], ordered[idx]];
    setWidgets(ordered.map((w, i) => ({ ...w, order: i })));
  };

  const toggleWidget = (id: string) => {
    setWidgets(activeWidgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)));
  };

  const handleExportLayout = () => {
    const current = layouts.find((l) => l.id === settings.activePresetId) ?? layouts[0];
    downloadText(
      JSON.stringify({ format: 'quantlab-layout', version: 1, preset: { ...current, widgets: activeWidgets } }, null, 2),
      `quantlab-layout-${current.id}.json`,
      'application/json'
    );
  };

  const handleImportLayout = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      const parsed = layoutExportSchema.safeParse(json);
      if (!parsed.success) {
        showToast('Invalid layout JSON file.', 'error');
        return;
      }
      setWidgets(parsed.data.preset.widgets);
      showToast(`Imported layout "${parsed.data.preset.name}".`, 'success');
    } catch {
      showToast('Could not read layout JSON.', 'error');
    }
    e.target.value = '';
  };

  const orderedWidgets = [...activeWidgets].sort((a, b) => a.order - b.order);
  const recentTrades = [...activeRun.trades].filter((t) => t.exitDate !== null).slice(-8).reverse();

  return (
    <div className="space-y-4">
      {/* Customize bar */}
      {customizeMode && (
        <div className="ql-surface rounded-[8px] p-3.5 space-y-3 border-[var(--ql-accent)] no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[13px] font-medium text-[var(--ql-text)]">Customize Dashboard Layout</div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Layout preset"
                value={settings.activePresetId}
                onChange={(e) => applyPreset(e.target.value)}
                className="ql-input text-[12px]"
              >
                {layouts.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="New preset name"
                className="ql-input text-[12px] w-36"
              />
              <button
                type="button"
                onClick={() => {
                  saveCustomPreset(presetName);
                  setPresetName('');
                }}
                disabled={!presetName.trim()}
                className="ql-btn ql-btn-xs"
              >
                Save Preset
              </button>
              <button type="button" onClick={handleExportLayout} className="ql-btn ql-btn-xs">
                Export JSON
              </button>
              <label className="ql-btn ql-btn-xs cursor-pointer">
                Import JSON
                <input type="file" accept=".json" onChange={handleImportLayout} className="hidden" />
              </label>
              <button type="button" onClick={() => applyPreset('executive')} className="ql-btn ql-btn-xs ql-btn-ghost">
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
              <button type="button" onClick={() => setCustomizeMode(false)} className="ql-btn ql-btn-primary ql-btn-xs">
                Done
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {orderedWidgets.map((w, idx) => (
              <div
                key={w.id}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[5px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] text-[12px]"
              >
                <button type="button" onClick={() => toggleWidget(w.id)} aria-label={`Toggle ${w.title}`}>
                  {w.visible ? <Eye className="w-3.5 h-3.5 text-[var(--ql-accent)]" /> : <EyeOff className="w-3.5 h-3.5 text-[var(--ql-text-muted)]" />}
                </button>
                <span className={w.visible ? 'text-[var(--ql-text)]' : 'text-[var(--ql-text-muted)] line-through'}>{w.title}</span>
                <button type="button" disabled={idx === 0} onClick={() => moveWidget(idx, -1)} aria-label={`Move ${w.title} up`}>
                  <ArrowUp className="w-3 h-3 text-[var(--ql-text-muted)]" />
                </button>
                <button type="button" disabled={idx === orderedWidgets.length - 1} onClick={() => moveWidget(idx, 1)} aria-label={`Move ${w.title} down`}>
                  <ArrowDown className="w-3 h-3 text-[var(--ql-text-muted)]" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Grid of widgets */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {orderedWidgets
          .filter((w) => w.visible)
          .map((w) => {
            const spanCls = w.colSpan === 2 ? 'xl:col-span-2' : 'xl:col-span-1';

            if (w.type === 'kpis') {
              return (
                <section
                  key={w.id}
                  aria-label="Full-run summary metrics"
                  className={`${spanCls} grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-px bg-[var(--ql-border)] border border-[var(--ql-border)] rounded-[10px] overflow-hidden shadow-[var(--ql-shadow-sm)]`}
                >
                  {kpis.map((k) => (
                    <button
                      key={k.key}
                      type="button"
                      onClick={() => inspectMetric(k.key)}
                      className="text-left bg-[var(--ql-surface)] hover:bg-[var(--ql-raised)]/80 transition-colors px-4 py-3.5 flex flex-col justify-between min-w-0"
                    >
                      <span className="text-[12px] font-medium text-[var(--ql-text-muted)] truncate">{k.label}</span>
                      <span className="font-display text-[22px] lg:text-[24px] font-semibold tracking-[-0.025em] text-[var(--ql-text)] tabular-nums leading-tight mt-1.5 truncate">
                        {k.value}
                      </span>
                      <div className="flex flex-col gap-0.5 text-[11px] tabular-nums mt-2 min-w-0">
                        <span className={`font-medium truncate ${k.deltaCls}`}>{k.delta}</span>
                        <span className="text-[var(--ql-text-muted)] truncate">{k.sub}</span>
                      </div>
                    </button>
                  ))}
                </section>
              );
            }

            if (w.type === 'wealth_dd') {
              return (
                <section key={w.id} className={spanCls}>
                  <WealthDrawdownChart
                    run={activeRun}
                    themeKey={resolvedTheme}
                    compactCurrency={settings.compactCurrency}
                    onSelectDate={inspectDate}
                    height={400}
                  />
                </section>
              );
            }

            if (w.type === 'summary_note') {
              return (
                <section key={w.id} className={`${spanCls} ql-surface rounded-[10px] px-4 py-3.5 text-[13px] text-[var(--ql-text-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
                  <div className="leading-relaxed min-w-0 flex-1">
                    <span className="text-[var(--ql-text)] font-medium">Run Summary ({activeRun.provenance.startDate} → {activeRun.provenance.endDate}): </span>
                    <span>
                      Incremental wealth vs {bench} was{' '}
                      <strong className={`tabular-nums ${fmtDeltaColor(m.excessWealth)}`}>
                        {fmtCurrency(m.excessWealth, { signed: true })}
                      </strong>{' '}
                      ({fmtPp(m.cagrDiffPp, prec)} CAGR). Maximum drawdown reached{' '}
                      <strong className="text-[var(--ql-negative)] tabular-nums">{fmtPct(m.maxDrawdown, prec)}</strong>{' '}
                      (longest underwater: {m.longestUnderwaterSessions} sessions).{' '}
                      {m.closedTradeCount} closed trades, {fmtCurrency(m.totalFees, { decimals: 2 })} modeled fees.{' '}
                      {activeRun.provenance.synthetic
                        ? 'Synthetic practice data provides no investment evidence.'
                        : 'Historical results do not guarantee future performance.'}
                    </span>
                  </div>
                  <button type="button" onClick={() => setRoute('trust')} className="ql-btn ql-btn-sm">
                    Open Can I Trust This?
                  </button>
                </section>
              );
            }

            if (w.type === 'annual_bars') {
              return (
                <section key={w.id} className={`${spanCls} ql-surface rounded-[10px] overflow-hidden`}>
                  <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex items-center justify-between">
                    <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">Annual Returns (%)</h3>
                    <span className="text-[11px] text-[var(--ql-text-muted)]">* denotes partial year</span>
                  </div>
                  <div className="p-2">
                    <EChartBox option={annualOption} height={220} />
                  </div>
                </section>
              );
            }

            if (w.type === 'relative_wealth') {
              return (
                <section key={w.id} className={`${spanCls} ql-surface rounded-[10px] overflow-hidden`}>
                  <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex items-center justify-between">
                    <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">Relative Wealth vs {bench}</h3>
                    <span className="text-[11px] text-[var(--ql-text-muted)]">Rising = outperforming</span>
                  </div>
                  <div className="p-2">
                    <EChartBox option={relWealthOption} height={220} />
                  </div>
                </section>
              );
            }

            if (w.type === 'monthly_heatmap') {
              return (
                <section key={w.id} className={`${spanCls} ql-surface rounded-[10px] overflow-hidden`}>
                  <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">Monthly Returns Heatmap</h3>
                    <div className="flex items-center bg-[var(--ql-raised)] rounded-[6px] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setHeatmapMode('strategy')}
                        className={`px-2 py-0.5 rounded-[4px] transition-colors ${heatmapMode === 'strategy' ? 'bg-[var(--ql-surface)] text-[var(--ql-text)] font-medium shadow-xs' : 'text-[var(--ql-text-muted)] hover:text-[var(--ql-text)]'}`}
                      >
                        Strategy
                      </button>
                      <button
                        type="button"
                        onClick={() => setHeatmapMode('excess')}
                        className={`px-2 py-0.5 rounded-[4px] transition-colors ${heatmapMode === 'excess' ? 'bg-[var(--ql-surface)] text-[var(--ql-text)] font-medium shadow-xs' : 'text-[var(--ql-text-muted)] hover:text-[var(--ql-text)]'}`}
                      >
                        Excess vs {bench}
                      </button>
                    </div>
                  </div>
                  <div className="p-2">
                    <MonthlyHeatmap
                      monthly={activeRun.monthly}
                      annual={activeRun.annual}
                      mode={heatmapMode}
                      onSelectPeriod={(period) => {
                        const match = activeRun.daily.find((d) => d.date.startsWith(period));
                        if (match) inspectDate(match.date);
                      }}
                    />
                  </div>
                </section>
              );
            }

            if (w.type === 'rolling_excess') {
              return (
                <section key={w.id} className={`${spanCls} ql-surface rounded-[10px] overflow-hidden`}>
                  <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex items-center justify-between">
                    <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">Rolling 12-Month Excess (pp)</h3>
                    <button type="button" onClick={() => setRoute('rolling')} className="text-[11px] text-[var(--ql-accent)] hover:underline">
                      Full rolling suite
                    </button>
                  </div>
                  <div className="p-2">
                    <EChartBox option={rolling12Option} height={220} />
                  </div>
                </section>
              );
            }

            if (w.type === 'recent_trades') {
              return (
                <section key={w.id} className={`${spanCls} ql-surface rounded-[10px] overflow-hidden`}>
                  <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex items-center justify-between">
                    <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">Recent Closed Trades</h3>
                    <button type="button" onClick={() => setRoute('trades')} className="text-[11px] text-[var(--ql-accent)] hover:underline">
                      All {activeRun.trades.length} trades
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[12px] tabular-nums">
                      <thead>
                        <tr className="border-b border-[var(--ql-border)] text-[var(--ql-text-secondary)]">
                          <th className="px-3 py-1.5 text-left font-medium">Symbol</th>
                          <th className="px-3 py-1.5 text-left font-medium">Entry</th>
                          <th className="px-3 py-1.5 text-left font-medium">Exit</th>
                          <th className="px-3 py-1.5 text-right font-medium">Net P&L</th>
                          <th className="px-3 py-1.5 text-right font-medium">Return</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentTrades.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-3 py-6 text-center text-[var(--ql-text-muted)]">
                              No closed trades yet.
                            </td>
                          </tr>
                        ) : (
                          recentTrades.map((t) => (
                            <tr
                              key={t.id}
                              onClick={() => inspectTrade(t.id)}
                              className="border-b border-[var(--ql-border-subtle)] last:border-b-0 hover:bg-[var(--ql-raised)] cursor-pointer"
                            >
                              <td className="px-3 py-1.5 font-mono-id font-medium">{t.symbol}</td>
                              <td className="px-3 py-1.5 font-mono-id text-[var(--ql-text-secondary)]">{t.entryDate}</td>
                              <td className="px-3 py-1.5 font-mono-id text-[var(--ql-text-secondary)]">{t.exitDate}</td>
                              <td className={`px-3 py-1.5 text-right ${fmtDeltaColor(t.netPnl)}`}>
                                {fmtCurrency(t.netPnl, { signed: true, decimals: 0 })}
                              </td>
                              <td className={`px-3 py-1.5 text-right ${fmtDeltaColor(t.returnPct)}`}>
                                {fmtPct(t.returnPct, 2, true)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            }

            return null;
          })}
      </div>
    </div>
  );
}
