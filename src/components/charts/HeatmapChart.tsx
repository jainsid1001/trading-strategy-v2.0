import { useMemo, useState } from 'react';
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
  return val > 0 ? `rgba(75, 163, 126, ${alpha.toFixed(3)})` : `rgba(207, 96, 96, ${alpha.toFixed(3)})`;
}

export function MonthlyHeatmap({ monthly, annual, mode = 'strategy', onSelectPeriod }: MonthlyHeatmapProps) {
  const [hovered, setHovered] = useState<{ year: number; month: number } | null>(null);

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

  const hoveredCell = hovered ? lookup.get(`${hovered.year}-${hovered.month}`) : null;

  return (
    <div className="w-full space-y-1.5" onMouseLeave={() => setHovered(null)}>
      <div className="min-h-[18px] px-2 flex items-center justify-end text-[11px] font-mono-id tabular-nums text-[var(--ql-text-muted)]">
        {hoveredCell ? (
          <span>
            {hoveredCell.period} · Strategy{' '}
            <span className={hoveredCell.strategyReturn >= 0 ? 'text-[var(--ql-positive)]' : 'text-[var(--ql-negative)]'}>
              {fmtPct(hoveredCell.strategyReturn, 2, true)}
            </span>{' '}
            · Bench {fmtPct(hoveredCell.benchmarkReturn, 2, true)} · Diff{' '}
            <span className={hoveredCell.diffPp >= 0 ? 'text-[var(--ql-positive)]' : 'text-[var(--ql-negative)]'}>
              {hoveredCell.diffPp >= 0 ? '+' : ''}
              {hoveredCell.diffPp.toFixed(2)} pp
            </span>
          </span>
        ) : (
          <span>Hover any month to inspect row &amp; column</span>
        )}
      </div>
      <div className="w-full overflow-x-auto">
        <table className="w-full text-[12px] tabular-nums border-collapse">
          <thead>
            <tr className="border-b border-[var(--ql-border)] text-[var(--ql-text-secondary)]">
              <th className="py-1.5 px-2 text-left font-medium">Year</th>
              {MONTH_NAMES.map((mn, idx) => {
                const isCol = hovered?.month === idx + 1;
                return (
                  <th
                    key={mn}
                    className={`py-1.5 px-1.5 text-right font-medium transition-colors ${
                      isCol ? 'bg-[var(--ql-raised)] text-[var(--ql-text)]' : ''
                    }`}
                  >
                    {mn}
                  </th>
                );
              })}
              <th className="py-1.5 px-2 text-right font-medium border-l border-[var(--ql-border)]">
                {mode === 'strategy' ? 'Year' : 'Diff'}
              </th>
            </tr>
          </thead>
          <tbody>
            {years.map((y) => {
              const ann = annualLookup.get(y);
              const annVal = ann ? (mode === 'strategy' ? ann.strategyReturn : ann.diffPp / 100) : null;
              const isRow = hovered?.year === y;
              return (
                <tr key={y} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                  <td
                    className={`py-1.5 px-2 font-mono-id font-medium transition-colors ${
                      isRow ? 'bg-[var(--ql-raised)] text-[var(--ql-text)]' : 'text-[var(--ql-text)]'
                    }`}
                  >
                    {y}
                    {ann?.partial ? '*' : ''}
                  </td>
                  {MONTH_NAMES.map((_, idx) => {
                    const month = idx + 1;
                    const cell = lookup.get(`${y}-${month}`);
                    const isCol = hovered?.month === month;
                    const isActive = isRow && isCol;
                    const bandClass = isActive
                      ? 'ring-1 ring-inset ring-[var(--ql-text-muted)]'
                      : isRow || isCol
                      ? 'brightness-110'
                      : '';
                    if (!cell) {
                      return (
                        <td
                          key={idx}
                          onMouseEnter={() => setHovered({ year: y, month })}
                          className={`py-1.5 px-1.5 text-right text-[var(--ql-text-muted)] cursor-crosshair ${
                            isRow || isCol ? 'bg-[var(--ql-raised)]/60' : ''
                          } ${isActive ? 'ring-1 ring-inset ring-[var(--ql-text-muted)]' : ''}`}
                        >
                          —
                        </td>
                      );
                    }
                    const val = mode === 'strategy' ? cell.strategyReturn : cell.diffPp / 100;
                    return (
                      <td
                        key={idx}
                        style={{ backgroundColor: cellBg(val) }}
                        onMouseEnter={() => setHovered({ year: y, month })}
                        className={`py-1.5 px-1.5 text-right text-[var(--ql-text)] cursor-crosshair transition-[box-shadow,filter] duration-75 ${bandClass}`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectPeriod?.(cell.period)}
                          onFocus={() => setHovered({ year: y, month })}
                          onBlur={() => setHovered(null)}
                          className="w-full text-right cursor-crosshair hover:underline"
                          title={`${cell.period}: Strategy ${fmtPct(cell.strategyReturn, 2, true)} · Bench ${fmtPct(cell.benchmarkReturn, 2, true)}`}
                        >
                          {(val * 100).toFixed(1)}%
                        </button>
                      </td>
                    );
                  })}
                  <td
                    className={`py-1.5 px-2 text-right font-medium border-l border-[var(--ql-border)] transition-colors ${
                      isRow ? 'bg-[var(--ql-raised)]' : ''
                    } ${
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
    </div>
  );
}
