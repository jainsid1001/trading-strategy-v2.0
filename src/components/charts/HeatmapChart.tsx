import { useMemo } from 'react';
import type { AnnualReturnRow, MonthlyReturnCell } from '../../core/types';
import { fmtPct } from '../../core/format';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface MonthlyHeatmapProps {
  monthly: MonthlyReturnCell[];
  annual: AnnualReturnRow[];
  mode?: 'strategy' | 'excess';
  onSelectPeriod?: (period: string) => void;
}

function cellBg(val: number): string {
  // Subtle restrained diverging tint centered at zero
  const clamped = Math.max(-0.12, Math.min(0.12, val));
  const alpha = Math.min(0.42, (Math.abs(clamped) / 0.12) * 0.42 + 0.04);
  if (Math.abs(val) < 0.0005) return 'transparent';
  return val > 0 ? `rgba(57, 188, 145, ${alpha.toFixed(3)})` : `rgba(239, 112, 120, ${alpha.toFixed(3)})`;
}

export function MonthlyHeatmap({ monthly, annual, mode = 'strategy', onSelectPeriod }: MonthlyHeatmapProps) {
  const { years, lookup, annualLookup } = useMemo(() => {
    const map = new Map<string, MonthlyReturnCell>();
    const ySet = new Set<number>();
    for (const m of monthly) {
      map.set(`${m.year}-${m.month}`, m);
      ySet.add(m.year);
    }
    const aMap = new Map<number, AnnualReturnRow>();
    for (const a of annual) aMap.set(a.year, a);
    return {
      years: Array.from(ySet).sort((a, b) => b - a),
      lookup: map,
      annualLookup: aMap,
    };
  }, [monthly, annual]);

  if (years.length === 0) {
    return <div className="p-4 text-sm text-[var(--ql-text-muted)]">No monthly return data available.</div>;
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full text-[12px] tabular-nums border-collapse">
        <thead>
          <tr className="border-b border-[var(--ql-border)] text-[var(--ql-text-secondary)]">
            <th className="py-1.5 px-2 text-left font-medium">Year</th>
            {MONTH_NAMES.map((mn) => (
              <th key={mn} className="py-1.5 px-1.5 text-right font-medium">
                {mn}
              </th>
            ))}
            <th className="py-1.5 px-2 text-right font-medium border-l border-[var(--ql-border)]">
              {mode === 'strategy' ? 'Year' : 'Diff'}
            </th>
          </tr>
        </thead>
        <tbody>
          {years.map((y) => {
            const ann = annualLookup.get(y);
            const annVal = ann ? (mode === 'strategy' ? ann.strategyReturn : ann.diffPp / 100) : null;
            return (
              <tr key={y} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                <td className="py-1.5 px-2 font-mono-id font-medium text-[var(--ql-text)]">
                  {y}
                  {ann?.partial ? '*' : ''}
                </td>
                {MONTH_NAMES.map((_, idx) => {
                  const cell = lookup.get(`${y}-${idx + 1}`);
                  if (!cell) {
                    return (
                      <td key={idx} className="py-1.5 px-1.5 text-right text-[var(--ql-text-muted)]">
                        —
                      </td>
                    );
                  }
                  const val = mode === 'strategy' ? cell.strategyReturn : cell.diffPp / 100;
                  return (
                    <td
                      key={idx}
                      style={{ backgroundColor: cellBg(val) }}
                      className="py-1.5 px-1.5 text-right text-[var(--ql-text)]"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPeriod?.(cell.period)}
                        className="w-full text-right hover:underline"
                        title={`${cell.period}: Strategy ${fmtPct(cell.strategyReturn, 2, true)} · Bench ${fmtPct(cell.benchmarkReturn, 2, true)}`}
                      >
                        {(val * 100).toFixed(1)}%
                      </button>
                    </td>
                  );
                })}
                <td
                  className={`py-1.5 px-2 text-right font-medium border-l border-[var(--ql-border)] ${
                    annVal === null
                      ? 'text-[var(--ql-text-muted)]'
                      : annVal >= 0
                      ? 'text-[var(--ql-positive)]'
                      : 'text-[var(--ql-negative)]'
                  }`}
                >
                  {annVal !== null ? `${annVal >= 0 ? '+' : ''}${(annVal * 100).toFixed(1)}%` : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
