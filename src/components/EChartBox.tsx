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
      className={`w-full ${className}`}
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
  gridLine: string;
  surface: string;
  border: string;
  textMain: string;
  s1: string;
  sBench: string;
  s3: string;
  pos: string;
  neg: string;
}

export function readChartTheme(): ChartTheme {
  return {
    textSec: readCssVar('--ql-text-secondary', '#9CA3AF'),
    gridLine: readCssVar('--ql-grid-line', 'rgba(255, 255, 255, 0.055)'),
    surface: readCssVar('--ql-surface', '#111318'),
    border: readCssVar('--ql-border', 'rgba(255, 255, 255, 0.09)'),
    textMain: readCssVar('--ql-text', '#F1F5F9'),
    s1: readCssVar('--ql-series-1', '#5B93F5'),
    sBench: readCssVar('--ql-series-bench', '#6B7280'),
    s3: readCssVar('--ql-series-3', '#2DD4BF'),
    pos: readCssVar('--ql-positive', '#34D399'),
    neg: readCssVar('--ql-negative', '#F87171'),
  };
}

export function exportChartImage(chart: echarts.ECharts | null, filename: string, type: 'png' | 'svg' = 'png'): void {
  if (!chart) return;
  const url = chart.getDataURL({
    type: type === 'svg' ? 'svg' : 'png',
    pixelRatio: 2,
    backgroundColor: readCssVar('--ql-surface', '#14171C'),
  });
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => document.body.removeChild(a), 100);
}
