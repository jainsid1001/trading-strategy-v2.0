import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';

interface EChartBoxProps {
  option: EChartsOption;
  height?: number | string;
  className?: string;
  onChartReady?: (chart: echarts.ECharts) => void;
  onClickPoint?: (params: unknown) => void;
  testId?: string;
}

export function EChartBox({
  option,
  height = 360,
  className = '',
  onChartReady,
  onClickPoint,
  testId,
}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const onClickRef = useRef(onClickPoint);
  onClickRef.current = onClickPoint;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const instance = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = instance;
    onChartReady?.(instance);

    instance.on('click', (params) => {
      onClickRef.current?.(params);
    });

    const ro = new ResizeObserver(() => {
      instance.resize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.setOption(option, { notMerge: true, lazyUpdate: true });
    }
  }, [option]);

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      className={`w-full cursor-crosshair ${className}`}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
    />
  );
}

export function readCssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

export interface ChartTheme {
  textSec: string;
  textMuted: string;
  gridLine: string;
  surface: string;
  border: string;
  textMain: string;
  pointerBg: string;
  pointerFg: string;
  s1: string;
  sBench: string;
  s3: string;
  pos: string;
  neg: string;
}

export function readChartTheme(): ChartTheme {
  const isDark =
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true;
  return {
    textSec: readCssVar('--ql-text-secondary', '#A3A3A3'),
    textMuted: readCssVar('--ql-text-muted', '#7A7A7A'),
    gridLine: readCssVar('--ql-grid-line', 'rgba(255, 255, 255, 0.06)'),
    surface: readCssVar('--ql-surface', '#1B1B1B'),
    border: readCssVar('--ql-border', 'rgba(255, 255, 255, 0.10)'),
    textMain: readCssVar('--ql-text', '#ECECEC'),
    pointerBg: isDark ? '#2B2B2B' : '#1A1918',
    pointerFg: isDark ? '#F0F0F0' : '#FAF9F6',
    s1: readCssVar('--ql-series-1', '#C79246'),
    sBench: readCssVar('--ql-series-bench', '#7D7D7D'),
    s3: readCssVar('--ql-series-3', '#4BA37E'),
    pos: readCssVar('--ql-positive', '#4BA37E'),
    neg: readCssVar('--ql-negative', '#CF6060'),
  };
}

export function buildCrosshairConfig(theme: ChartTheme, snap = true) {
  return {
    type: 'cross' as const,
    snap,
    lineStyle: {
      color: theme.textMuted,
      width: 1,
      type: 'dashed' as const,
    },
    crossStyle: {
      color: theme.textMuted,
      width: 1,
      type: 'dashed' as const,
    },
    label: {
      show: true,
      backgroundColor: theme.pointerBg,
      color: theme.pointerFg,
      borderColor: theme.border,
      borderWidth: 1,
      borderRadius: 3,
      fontFamily: 'JetBrains Mono, monospace',
      fontSize: 10,
      padding: [3, 6],
    },
  };
}

export function exportChartImage(chart: echarts.ECharts | null, filename: string, type: 'png' | 'svg' = 'png'): void {
  if (!chart) return;
  const url = chart.getDataURL({
    type: type === 'svg' ? 'svg' : 'png',
    pixelRatio: 2,
    backgroundColor: readCssVar('--ql-surface', '#1B1B1B'),
  });
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => document.body.removeChild(a), 100);
}
