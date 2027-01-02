import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, BookOpen, Check, Plus, ShieldCheck, X } from 'lucide-react';
import type { TrustScoreSummary } from '../core/checks';
import { buildRunProfile } from '../core/compare';
import { describeStrategyInPlainEnglish } from '../core/explain';
import { fmtCurrency, fmtPct, fmtRatio } from '../core/format';
import type { BacktestRun } from '../core/types';

interface StrategyPreviewDrawerProps {
  run: BacktestRun | null;
  accentColor?: string;
  familyLabel?: string;
  baselineRun?: BacktestRun | null;
  trustScore?: TrustScoreSummary | null;
  isSelectedForCompare: boolean;
  canAddToCompare: boolean;
  onToggleCompare: () => void;
  onOpenOverview: () => void;
  onOpenTrust: () => void;
  onClose: () => void;
}

/**
 * Sleek right-edge slide-over panel displaying a run's full 8-category strategy
 * specification, KPI summary, and diffs against the baseline comparison run.
 * Intentionally non-modal (no screen-blocking backdrop) so users can click
 * between runs directly to swap the preview in place.
 */
export function StrategyPreviewDrawer({
  run,
  accentColor = 'var(--ql-accent)',
  familyLabel,
  baselineRun = null,
  trustScore = null,
  isSelectedForCompare,
  canAddToCompare,
  onToggleCompare,
  onOpenOverview,
  onOpenTrust,
  onClose,
}: StrategyPreviewDrawerProps) {
  const [diffsOnly, setDiffsOnly] = useState(false);

  useEffect(() => {
    if (!run) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [run, onClose]);

  const explanation = useMemo(
    () => (run ? describeStrategyInPlainEnglish(run.strategySnapshot, { familyLabel }) : null),
    [run, familyLabel]
  );
  const profile = useMemo(() => (run ? buildRunProfile(run) : []), [run]);
  const compareBase = baselineRun && run && baselineRun.id !== run.id ? baselineRun : null;
  const baselineProfile = useMemo(() => (compareBase ? buildRunProfile(compareBase) : null), [compareBase]);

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

  useEffect(() => {
    if (diffKeys.size === 0 && diffsOnly) setDiffsOnly(false);
  }, [diffKeys.size, diffsOnly]);

  const visibleCategories = useMemo(() => {
    if (!diffsOnly || !compareBase) return profile;
    return profile
      .map((cat) => ({
        ...cat,
        fields: cat.fields.filter((f) => diffKeys.has(`${cat.id}:${f.label}`)),
      }))
      .filter((cat) => cat.fields.length > 0);
  }, [profile, diffsOnly, compareBase, diffKeys]);

  if (!run) return null;

  return (
    <aside
      role="dialog"
      aria-label="Strategy preview"
      aria-modal="false"
      className="fixed inset-y-0 right-0 z-50 w-full max-w-[410px] bg-[var(--ql-surface)] border-l border-[var(--ql-border)] shadow-2xl flex flex-col no-print"
    >
      {/* Top color accent bar matching the run's chart series */}
      <div className="h-[3px] w-full shrink-0" style={{ backgroundColor: accentColor }} />

      {/* Header */}
      <div className="px-4 py-3 border-b border-[var(--ql-border)] flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0 space-y-0.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ql-text-muted)]">
            Strategy Preview
          </div>
          <h2 className="text-[14px] font-semibold text-[var(--ql-text)] leading-snug break-words">
            {run.name}
          </h2>
          <div className="text-[11px] font-mono-id text-[var(--ql-text-muted)]">
            {run.provenance.startDate} → {run.provenance.endDate} · v{run.strategySnapshot.version}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ql-btn ql-btn-xs ql-btn-ghost p-1 shrink-0 mt-0.5"
          aria-label="Close preview"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
        {/* Compact KPI strip */}
        <div className="grid grid-cols-5 gap-1.5 text-[11px] tabular-nums">
          <div className="rounded-[5px] bg-[var(--ql-raised)] px-2 py-1.5">
            <div className="text-[9.5px] text-[var(--ql-text-muted)]">Ending</div>
            <div className="font-semibold text-[var(--ql-text)]">{fmtCurrency(run.metrics.endingWealth, { compact: true })}</div>
          </div>
          <div className="rounded-[5px] bg-[var(--ql-raised)] px-2 py-1.5">
            <div className="text-[9.5px] text-[var(--ql-text-muted)]">CAGR</div>
            <div className="font-semibold text-[var(--ql-text)]">{fmtPct(run.metrics.cagr)}</div>
          </div>
          <div className="rounded-[5px] bg-[var(--ql-raised)] px-2 py-1.5">
            <div className="text-[9.5px] text-[var(--ql-text-muted)]">Max DD</div>
            <div className="font-semibold text-[var(--ql-negative)]">{fmtPct(run.metrics.maxDrawdown)}</div>
          </div>
          <div className="rounded-[5px] bg-[var(--ql-raised)] px-2 py-1.5">
            <div className="text-[9.5px] text-[var(--ql-text-muted)]">Sharpe</div>
            <div className="font-semibold text-[var(--ql-text)]">{fmtRatio(run.metrics.sharpe)}</div>
          </div>
          <div className="rounded-[5px] bg-[var(--ql-raised)] px-2 py-1.5">
            <div className="text-[9.5px] text-[var(--ql-text-muted)]">Trades</div>
            <div className="font-semibold text-[var(--ql-text)]">{run.metrics.closedTradeCount}</div>
          </div>
        </div>

        {/* Trust score bar */}
        {trustScore && (() => {
          const trustColor =
            trustScore.tier === 'Strong'
              ? 'var(--ql-positive)'
              : trustScore.tier === 'Moderate'
              ? 'var(--ql-accent)'
              : trustScore.tier === 'Weak' || trustScore.tier === 'Critical'
              ? 'var(--ql-negative)'
              : 'var(--ql-caution)';
          return (
            <div className="rounded-[6px] border border-[var(--ql-border-subtle)] bg-[var(--ql-canvas)] px-3 py-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: trustColor }} />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[var(--ql-text)] tabular-nums">
                    Trust Score:{' '}
                    <span className="font-semibold" style={{ color: trustColor }}>
                      {trustScore.score} / 100
                    </span>{' '}
                    <span className="text-[var(--ql-text-muted)] font-normal">
                      · {trustScore.tier}
                      {trustScore.penalties.length > 0 ? ` (${trustScore.penalties.length} flags)` : ''}
                    </span>
                  </div>
                  <div className="h-1 w-36 rounded-full bg-[var(--ql-raised)] overflow-hidden mt-1">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${trustScore.score}%`,
                        backgroundColor: trustColor,
                      }}
                    />
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenTrust}
                className="text-[11px] font-medium text-[var(--ql-accent)] hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-0.5"
              >
                Can I Trust This?
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          );
        })()}

        {/* Plain-English explanation of what the strategy actually does */}
        {explanation && (
          <section
            aria-label="What this strategy does"
            className="rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] px-3.5 py-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ql-accent)]">
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                What This Strategy Does
              </div>
              {explanation.familyLabel && (
                <span className="text-[10px] font-mono-id text-[var(--ql-text-muted)]">
                  {explanation.familyLabel}
                </span>
              )}
            </div>
            <p className="text-[12.5px] leading-relaxed text-[var(--ql-text)]">
              {explanation.headline}
            </p>
            <div className="space-y-1.5 pt-2 border-t border-[var(--ql-border-subtle)]">
              {explanation.steps.map((step) => (
                <div key={step.label} className="text-[11.5px] leading-snug">
                  <span className="font-semibold text-[var(--ql-text-secondary)]">{step.label}: </span>
                  <span className="text-[var(--ql-text-muted)]">{step.text}</span>
                </div>
              ))}
            </div>
            <div className="text-[10.5px] text-[var(--ql-text-muted)] pt-1.5 border-t border-[var(--ql-border-subtle)]">
              {explanation.costNote}
            </div>
          </section>
        )}

        {/* Diff toggle vs baseline */}
        {compareBase && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--ql-border-subtle)] pb-2.5">
            <div className="text-[11px] text-[var(--ql-text-muted)] min-w-0 truncate">
              {diffKeys.size > 0 ? (
                <>
                  <span className="font-semibold text-[var(--ql-accent)]">{diffKeys.size}</span>{' '}
                  {diffKeys.size === 1 ? 'diff' : 'diffs'} vs{' '}
                  <span className="text-[var(--ql-text-secondary)]">{compareBase.name}</span>
                </>
              ) : (
                <>Matches {compareBase.name}</>
              )}
            </div>
            {diffKeys.size > 0 && (
              <div className="flex items-center gap-0.5 border border-[var(--ql-border)] rounded-[5px] p-0.5 text-[10.5px] shrink-0">
                <button
                  type="button"
                  onClick={() => setDiffsOnly(false)}
                  className={`px-1.5 py-0.5 rounded-[3px] ${!diffsOnly ? 'bg-[var(--ql-raised)] text-[var(--ql-text)] font-medium' : 'text-[var(--ql-text-muted)]'}`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setDiffsOnly(true)}
                  className={`px-1.5 py-0.5 rounded-[3px] ${diffsOnly ? 'bg-[var(--ql-accent-soft)] text-[var(--ql-accent)] font-medium' : 'text-[var(--ql-text-muted)]'}`}
                >
                  Diffs ({diffKeys.size})
                </button>
              </div>
            )}
          </div>
        )}

        {/* All 8 categorized specification sections */}
        <div className="space-y-2.5">
          {visibleCategories.map((cat) => (
            <section
              key={cat.id}
              className="rounded-[6px] border border-[var(--ql-border-subtle)] bg-[var(--ql-canvas)] px-3 py-2 space-y-1"
            >
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ql-accent)] pb-0.5">
                {cat.category}
              </h3>
              <div className="space-y-1 text-[11.5px]">
                {cat.fields.map((f) => {
                  const isDiff = diffKeys.has(`${cat.id}:${f.label}`);
                  return (
                    <div
                      key={f.label}
                      className={`flex items-start justify-between gap-3 rounded-[4px] px-1.5 py-0.5 ${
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
            </section>
          ))}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="px-4 py-3 border-t border-[var(--ql-border)] bg-[var(--ql-raised)] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleCompare}
          disabled={!isSelectedForCompare && !canAddToCompare}
          className={`ql-btn ql-btn-sm flex-1 justify-center gap-1.5 ${
            isSelectedForCompare ? 'ql-btn-secondary' : 'ql-btn-primary'
          } disabled:opacity-50`}
        >
          {isSelectedForCompare ? (
            <>
              <Check className="w-3.5 h-3.5" />
              In comparison
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" />
              Add to compare
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onOpenTrust}
          className="ql-btn ql-btn-sm ql-btn-secondary justify-center gap-1.5 shrink-0"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Trust
        </button>
        <button
          type="button"
          onClick={onOpenOverview}
          className="ql-btn ql-btn-sm ql-btn-secondary justify-center gap-1.5 shrink-0"
        >
          Overview
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
}
