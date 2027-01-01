import { useMemo, useRef, useState } from 'react';
import type * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';
import { Download, Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import type { BacktestRun } from '../../core/types';
import { fmtCurrency, fmtPct } from '../../core/format';
import { EChartBox, buildCrosshairConfig, exportChartImage, readChartTheme } from '../EChartBox';

interface WealthDrawdownChartProps {
  run: BacktestRun;
  themeKey: string;
  compactCurrency?: boolean;
  onSelectDate?: (date: string) => void;
  height?: number;
}

const PERIOD_PRESETS = ['1M', '3M', '6M', 'YTD', '1Y', '3Y', '5Y', '10Y', '15Y', 'MAX'] as const;
type PeriodPreset = (typeof PERIOD_PRESETS)[number];

function sliceByPreset(run: BacktestRun, preset: PeriodPreset) {
  const daily = run.daily;
  if (daily.length === 0 || preset === 'MAX') return daily;
  const endStr = daily[daily.length - 1].date;
  const end = new Date(endStr + 'T00:00:00Z');
  const start = new Date(end.getTime());
  if (preset === 'YTD') {
    start.setUTCMonth(0, 1);
  } else if (preset.endsWith('M')) {
    start.setUTCMonth(start.getUTCMonth() - Number(preset.slice(0, -1)));
  } else if (preset.endsWith('Y')) {
    start.setUTCFullYear(start.getUTCFullYear() - Number(preset.slice(0, -1)));
  }
  const cutoff = start.toISOString().slice(0, 10);
  const sliced = daily.filter((d) => d.date >= cutoff);
  return sliced.length >= 2 ? sliced : daily;
}

export function WealthDrawdownChart({
  run,
  themeKey,
  compactCurrency = false,
  onSelectDate,
  height = 420,
}: WealthDrawdownChartProps) {
  const chartRef = useRef<echarts.ECharts | null>(null);
  const [preset, setPreset] = useState<PeriodPreset>('MAX');
  const [mode, setMode] = useState<'dollar' | 'pct'>('dollar');
  const [scale, setScale] = useState<'linear' | 'log'>('linear');
  const [showTrades, setShowTrades] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const visible = useMemo(() => sliceByPreset(run, preset), [run, preset]);

  const option = useMemo<EChartsOption>(() => {
    void themeKey;
    const theme = readChartTheme();
    const { textSec, gridLine, surface, border, textMain, s1, sBench, neg, pos } = theme;
    const crosshair = buildCrosshairConfig(theme);

    if (visible.length === 0) return {};

    const baseS = visible[0].equity;
    const baseB = visible[0].benchmarkEquity;
    const dates = visible.map((d) => d.date);
    const stratVals = visible.map((d) =>
      mode === 'dollar' ? d.equity : baseS > 0 ? (d.equity / baseS - 1) * 100 : 0
    );
    const benchVals = visible.map((d) =>
      mode === 'dollar' ? d.benchmarkEquity : baseB > 0 ? (d.benchmarkEquity / baseB - 1) * 100 : 0
    );
    const ddVals = visible.map((d) => Number((d.drawdown * 100).toFixed(3)));
    const benchDdVals = visible.map((d) => Number((d.benchmarkDrawdown * 100).toFixed(3)));

    const canLog = scale === 'log' && mode === 'dollar' && stratVals.every((v) => v > 0) && benchVals.every((v) => v > 0);

    const markPoints: Array<{ coord: [string, number]; itemStyle: { color: string }; symbol: string; symbolSize: number; name: string }> = [];
    if (showTrades) {
      const dateSet = new Map<string, number>();
      dates.forEach((d, i) => dateSet.set(d, stratVals[i]));
      for (const f of run.fills.slice(0, 400)) {
        const y = dateSet.get(f.date);
        if (y !== undefined) {
          markPoints.push({
            name: `${f.side} ${f.symbol}`,
            coord: [f.date, y],
            symbol: f.side === 'BUY' ? 'triangle' : 'pin',
            symbolSize: f.side === 'BUY' ? 7 : 8,
            itemStyle: { color: f.side === 'BUY' ? pos : neg },
          });
        }
      }
    }

    return {
      animation: false,
      backgroundColor: 'transparent',
      axisPointer: {
        link: [{ xAxisIndex: 'all' }],
        lineStyle: crosshair.lineStyle,
        label: crosshair.label,
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: surface,
        borderColor: border,
        borderWidth: 1,
        textStyle: { color: textMain, fontSize: 12, fontFamily: 'Public Sans, sans-serif' },
        axisPointer: crosshair,
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [];
          if (list.length === 0) return '';
          const idx = list[0].dataIndex as number;
          const pt = visible[idx];
          if (!pt) return '';
          const holdings = Object.keys(pt.positions);
          const sDisp = mode === 'dollar' ? fmtCurrency(pt.equity, { compact: compactCurrency }) : fmtPct(baseS > 0 ? pt.equity / baseS - 1 : 0, 2, true);
          const bDisp = mode === 'dollar' ? fmtCurrency(pt.benchmarkEquity, { compact: compactCurrency }) : fmtPct(baseB > 0 ? pt.benchmarkEquity / baseB - 1 : 0, 2, true);
          return `
            <div style="min-width:200px;font-variant-numeric:tabular-nums;">
              <div style="font-weight:600;margin-bottom:4px;font-family:JetBrains Mono,monospace;">${pt.date}</div>
              <div style="display:flex;justify-content:space-between;gap:12px;">
                <span style="color:${s1}">Strategy</span><span>${sDisp}</span>
              </div>
              <div style="display:flex;justify-content:space-between;gap:12px;">
                <span style="color:${sBench}">${run.strategySnapshot.benchmarkSymbol}</span><span>${bDisp}</span>
              </div>
              <div style="display:flex;justify-content:space-between;gap:12px;margin-top:3px;padding-top:3px;border-top:1px solid ${border};">
                <span style="color:${neg}">Drawdown</span><span>${fmtPct(pt.drawdown)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;gap:12px;">
                <span style="color:${textSec}">Exposure</span><span>${fmtPct(pt.exposure, 1)} (${holdings.length ? holdings.join(', ') : 'Cash'})</span>
              </div>
              <div style="font-size:11px;color:${textSec};margin-top:4px;">Click to inspect holdings</div>
            </div>
          `;
        },
      },
      grid: [
        { left: 68, right: 18, top: 18, height: '62%' },
        { left: 68, right: 18, top: '72%', height: '20%' },
      ],
      xAxis: [
        {
          type: 'category',
          data: dates,
          boundaryGap: false,
          axisLine: { lineStyle: { color: gridLine } },
          axisTick: { show: false },
          axisLabel: { show: false },
          splitLine: { show: false },
          axisPointer: { label: { show: false } },
        },
        {
          type: 'category',
          gridIndex: 1,
          data: dates,
          boundaryGap: false,
          axisLine: { lineStyle: { color: gridLine } },
          axisTick: { show: false },
          axisLabel: { color: textSec, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { show: false },
        },
      ],
      yAxis: [
        {
          type: canLog ? 'log' : 'value',
          scale: true,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: gridLine, width: 1 } },
          axisPointer: {
            label: {
              formatter: (p) => {
                const v = Number(p.value);
                if (!Number.isFinite(v)) return '';
                return mode === 'dollar'
                  ? fmtCurrency(v, { compact: true, decimals: 1 })
                  : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
              },
            },
          },
          axisLabel: {
            color: textSec,
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: (v: number) =>
              mode === 'dollar' ? fmtCurrency(v, { compact: true, decimals: v >= 1e6 ? 1 : 0 }) : `${v >= 0 ? '+' : ''}${v.toFixed(0)}%`,
          },
        },
        {
          type: 'value',
          gridIndex: 1,
          max: 0,
          splitNumber: 2,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: gridLine, width: 1 } },
          axisPointer: {
            label: {
              formatter: (p) => {
                const v = Number(p.value);
                return Number.isFinite(v) ? `${v.toFixed(1)}%` : '';
              },
            },
          },
          axisLabel: {
            color: textSec,
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: (v: number) => `${v.toFixed(0)}%`,
          },
        },
      ],
      dataZoom: [
        { type: 'inside', xAxisIndex: [0, 1], filterMode: 'none' },
      ],
      series: [
        {
          name: run.strategySnapshot.benchmarkSymbol,
          type: 'line',
          data: benchVals,
          showSymbol: false,
          sampling: 'lttb',
          lineStyle: { color: sBench, width: 1.5, type: 'dashed' },
          itemStyle: { color: sBench },
        },
        {
          name: run.provenance.strategyName,
          type: 'line',
          data: stratVals,
          showSymbol: false,
          sampling: 'lttb',
          lineStyle: { color: s1, width: 2 },
          itemStyle: { color: s1 },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: `${s1}28` },
                { offset: 1, color: `${s1}00` },
              ],
            },
          },
          markPoint: showTrades ? { data: markPoints, label: { show: false } } : undefined,
        },
        {
          name: `${run.strategySnapshot.benchmarkSymbol} DD`,
          type: 'line',
          xAxisIndex: 1,
          yAxisIndex: 1,
          data: benchDdVals,
          showSymbol: false,
          sampling: 'lttb',
          lineStyle: { color: sBench, width: 1, type: 'dashed' },
        },
        {
          name: 'Drawdown',
          type: 'line',
          xAxisIndex: 1,
          yAxisIndex: 1,
          data: ddVals,
          showSymbol: false,
          sampling: 'lttb',
          lineStyle: { color: neg, width: 1.3 },
          areaStyle: { color: neg, opacity: 0.16 },
        },
      ],
    };
  }, [visible, mode, scale, showTrades, run, themeKey, compactCurrency]);

  const handleResetZoom = () => {
    chartRef.current?.dispatchAction({ type: 'dataZoom', start: 0, end: 100 });
  };

  const wrapperCls = fullscreen
    ? 'fixed inset-0 z-50 bg-[var(--ql-canvas)] p-5 flex flex-col'
    : 'ql-surface rounded-[10px] flex flex-col';

  return (
    <div className={wrapperCls}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--ql-border)]">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--ql-text)] whitespace-nowrap">
            Portfolio Wealth & Drawdown
          </h2>
          <div className="flex items-center gap-3 text-[12px] text-[var(--ql-text-muted)]">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-block w-3 h-[2px] rounded-full bg-[var(--ql-series-1)]" />
              Strategy
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-block w-3 h-0 border-t-[1.5px] border-dashed border-[var(--ql-series-bench)]" />
              {run.strategySnapshot.benchmarkSymbol}
            </span>
          </div>
          {preset !== 'MAX' && (
            <span className="text-[11px] text-[var(--ql-text-muted)] whitespace-nowrap">
              · View window: {preset} (full-run metrics unchanged)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center bg-[var(--ql-raised)] rounded-[6px] p-0.5">
            {PERIOD_PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPreset(p)}
                className={`px-2 py-0.5 text-[11px] rounded-[4px] whitespace-nowrap transition-colors ${
                  preset === p
                    ? 'bg-[var(--ql-surface)] text-[var(--ql-text)] font-medium shadow-xs'
                    : 'text-[var(--ql-text-muted)] hover:text-[var(--ql-text)]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="flex items-center bg-[var(--ql-raised)] rounded-[6px] p-0.5">
            <button
              type="button"
              onClick={() => setMode('dollar')}
              className={`px-2 py-0.5 text-[11px] rounded-[4px] transition-colors ${mode === 'dollar' ? 'bg-[var(--ql-surface)] text-[var(--ql-text)] font-medium shadow-xs' : 'text-[var(--ql-text-muted)] hover:text-[var(--ql-text)]'}`}
            >
              $
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('pct');
                setScale('linear');
              }}
              className={`px-2 py-0.5 text-[11px] rounded-[4px] transition-colors ${mode === 'pct' ? 'bg-[var(--ql-surface)] text-[var(--ql-text)] font-medium shadow-xs' : 'text-[var(--ql-text-muted)] hover:text-[var(--ql-text)]'}`}
            >
              %
            </button>
          </div>

          {mode === 'dollar' && (
            <button
              type="button"
              onClick={() => setScale((s) => (s === 'linear' ? 'log' : 'linear'))}
              className="ql-btn ql-btn-xs ql-btn-ghost"
              aria-label="Toggle linear or logarithmic scale"
            >
              {scale === 'linear' ? 'Linear' : 'Log'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowTrades((v) => !v)}
            className={`ql-btn ql-btn-xs ${showTrades ? 'border-[var(--ql-accent)] text-[var(--ql-accent)]' : 'ql-btn-ghost'}`}
          >
            Trades
          </button>

          <button type="button" onClick={handleResetZoom} className="ql-btn ql-btn-xs ql-btn-ghost" aria-label="Reset zoom">
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => exportChartImage(chartRef.current, `quantlab-wealth-${run.id}.png`)}
            className="ql-btn ql-btn-xs ql-btn-ghost"
            aria-label="Export chart PNG"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className="ql-btn ql-btn-xs ql-btn-ghost"
            aria-label={fullscreen ? 'Exit full screen' : 'Full screen chart'}
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div className="p-2 flex-1 min-h-0">
        <EChartBox
          testId="wealth-drawdown-chart"
          option={option}
          height={fullscreen ? '100%' : height}
          onChartReady={(c) => {
            chartRef.current = c;
          }}
          onClickPoint={(params) => {
            const p = params as { dataIndex?: number };
            if (typeof p.dataIndex === 'number' && visible[p.dataIndex]) {
              onSelectDate?.(visible[p.dataIndex].date);
            }
          }}
        />
      </div>
    </div>
  );
}
