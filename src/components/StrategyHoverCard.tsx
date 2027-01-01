import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildRunProfile } from '../core/compare';
import { fmtCurrency, fmtPct, fmtRatio } from '../core/format';
import type { BacktestRun } from '../core/types';

interface StrategyHoverCardProps {
  run: BacktestRun;
  accentColor?: string;
  baselineRun?: BacktestRun | null;
  children: React.ReactNode;
  className?: string;
}

/**
 * Viewport-clamped rich hover popover summarizing every category of a run's
 * strategy specification (universe, schedule, ranking, filters, portfolio,
 * risk controls, execution costs, and data provenance). Highlights fields
 * that differ from `baselineRun` when comparing multiple runs.
 */
export function StrategyHoverCard({
  run,
  accentColor = 'var(--ql-accent)',
  baselineRun = null,
  children,
  className = '',
}: StrategyHoverCardProps) {
  const triggerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number }>({
    top: 12,
    left: 12,
    width: 680,
    maxHeight: 600,
  });
  const timerRef = useRef<number | null>(null);

  const profile = useMemo(() => buildRunProfile(run), [run]);
  const baselineProfile = useMemo(
    () => (baselineRun && baselineRun.id !== run.id ? buildRunProfile(baselineRun) : null),
    [baselineRun, run.id]
  );

  const diffKeys = useMemo(() => {
    const set = new Set<string>();
    if (!baselineProfile) return set;
    profile.forEach((cat, ci) => {
      cat.fields.forEach((f, fi) => {
        const baseVal = baselineProfile[ci]?.fields[fi]?.value;
        if (baseVal !== undefined && baseVal !== f.value) {
          set.add(`${cat.id}:${f.label}`);
        }
      });
    });
    return set;
  }, [profile, baselineProfile]);

  const computePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const cardWidth = Math.min(700, vw - margin * 2);
    const estHeight = Math.min(640, vh - margin * 2);

    let left = rect.left;
    if (left + cardWidth > vw - margin) left = Math.max(margin, vw - cardWidth - margin);
    if (left < margin) left = margin;

    const spaceBelow = vh - rect.bottom - margin - 8;
    const spaceAbove = rect.top - margin - 8;

    let top: number;
    if (spaceBelow >= estHeight) {
      top = rect.bottom + 8;
    } else if (spaceAbove >= estHeight) {
      top = rect.top - estHeight - 8;
    } else {
      top = Math.max(margin, Math.min(rect.bottom + 8, vh - estHeight - margin));
    }

    const maxHeight = Math.max(220, vh - top - margin);
    setPos({ top, left, width: cardWidth, maxHeight });
  };

  const handleEnter = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      computePos();
      setOpen(true);
    }, 110);
  };

  const handleLeave = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setOpen(false), 90);
  };

  useEffect(() => {
    if (!open) return;
    const onScrollOrKey = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key === 'Escape') {
        setOpen(false);
      } else if (e.type === 'resize') {
        computePos();
      }
    };
    window.addEventListener('keydown', onScrollOrKey);
    window.addEventListener('resize', onScrollOrKey);
    return () => {
      window.removeEventListener('keydown', onScrollOrKey);
      window.removeEventListener('resize', onScrollOrKey);
    };
  }, [open]);

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  }, []);

  return (
    <div
      ref={triggerRef}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onFocus={handleEnter}
      onBlur={handleLeave}
      className={`inline-flex ${className}`}
    >
      {children}

      {open && (
        <div
          role="tooltip"
          onMouseEnter={() => {
            if (timerRef.current) window.clearTimeout(timerRef.current);
          }}
          onMouseLeave={handleLeave}
          style={{
            position: 'fixed',
            top: pos.top,
            left: pos.left,
            width: pos.width,
            maxHeight: pos.maxHeight,
          }}
          className="z-50 overflow-y-auto rounded-[8px] border border-[var(--ql-border)] bg-[var(--ql-surface)] shadow-2xl text-left no-print"
        >
          {/* Accent header */}
          <div className="h-[3px] w-full" style={{ backgroundColor: accentColor }} />
          <div className="p-3 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--ql-border-subtle)] pb-2">
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-[var(--ql-text)] truncate">
                  {run.name}
                </div>
                <div className="text-[10.5px] text-[var(--ql-text-muted)] font-mono-id">
                  {run.provenance.startDate} → {run.provenance.endDate} · {run.strategySnapshot.name} (v{run.strategySnapshot.version})
                </div>
              </div>
              {diffKeys.size > 0 && baselineRun && (
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-[4px] bg-[var(--ql-accent-soft)] text-[var(--ql-accent)] border border-[var(--ql-accent)]/40 shrink-0 max-w-[260px] truncate">
                  {diffKeys.size} diff{diffKeys.size > 1 ? 's' : ''} vs {baselineRun.name}
                </span>
              )}
            </div>

            {/* Key stats strip */}
            <div className="grid grid-cols-5 gap-1.5 text-[11px] tabular-nums">
              <div className="rounded-[5px] bg-[var(--ql-raised)] px-2 py-1">
                <div className="text-[10px] text-[var(--ql-text-muted)]">Ending</div>
                <div className="font-semibold text-[var(--ql-text)]">{fmtCurrency(run.metrics.endingWealth, { compact: true })}</div>
              </div>
              <div className="rounded-[5px] bg-[var(--ql-raised)] px-2 py-1">
                <div className="text-[10px] text-[var(--ql-text-muted)]">CAGR</div>
                <div className="font-semibold text-[var(--ql-text)]">{fmtPct(run.metrics.cagr)}</div>
              </div>
              <div className="rounded-[5px] bg-[var(--ql-raised)] px-2 py-1">
                <div className="text-[10px] text-[var(--ql-text-muted)]">Max DD</div>
                <div className="font-semibold text-[var(--ql-negative)]">{fmtPct(run.metrics.maxDrawdown)}</div>
              </div>
              <div className="rounded-[5px] bg-[var(--ql-raised)] px-2 py-1">
                <div className="text-[10px] text-[var(--ql-text-muted)]">Sharpe</div>
                <div className="font-semibold text-[var(--ql-text)]">{fmtRatio(run.metrics.sharpe)}</div>
              </div>
              <div className="rounded-[5px] bg-[var(--ql-raised)] px-2 py-1">
                <div className="text-[10px] text-[var(--ql-text-muted)]">Trades</div>
                <div className="font-semibold text-[var(--ql-text)]">{run.metrics.closedTradeCount}</div>
              </div>
            </div>

            {/* All 8 categorized configuration blocks */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10.5px] leading-snug">
              {profile.map((cat) => (
                <div
                  key={cat.id}
                  className="rounded-[6px] border border-[var(--ql-border-subtle)] bg-[var(--ql-canvas)] px-2 py-1.5 space-y-0.5"
                >
                  <div className="text-[9.5px] font-semibold uppercase tracking-wide text-[var(--ql-accent)] pb-0.5">
                    {cat.category}
                  </div>
                  <div className="space-y-0.5">
                    {cat.fields.map((f) => {
                      const isDiff = diffKeys.has(`${cat.id}:${f.label}`);
                      return (
                        <div
                          key={f.label}
                          className={`flex items-start justify-between gap-2 rounded-[3px] px-1 py-[1px] ${
                            isDiff ? 'bg-[var(--ql-accent-soft)]' : ''
                          }`}
                        >
                          <span className="text-[var(--ql-text-muted)] shrink-0">{f.label}</span>
                          <span
                            className={`text-right font-mono-id break-words max-w-[205px] ${
                              isDiff ? 'text-[var(--ql-accent)] font-medium' : 'text-[var(--ql-text)]'
                            }`}
                          >
                            {f.value}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
