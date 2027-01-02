import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ShieldCheck } from 'lucide-react';
import { evaluateTrustEvidence, type TrustScoreSummary } from '../core/checks';
import { StatusLabel } from '../components/StatusLabel';
import { useApp } from '../store/AppContext';

function getTierColor(tier: TrustScoreSummary['tier']): string {
  if (tier === 'Strong') return 'var(--ql-positive)';
  if (tier === 'Moderate') return 'var(--ql-accent)';
  if (tier === 'Skeptical') return 'var(--ql-caution)';
  if (tier === 'Weak' || tier === 'Critical') return 'var(--ql-negative)';
  return 'var(--ql-caution)';
}

export function TrustView() {
  const { activeRun, datasets, engineChecks, ledger, budgets, forwardTests, setRoute, triggerEngineChecks } = useApp();
  const [expanded, setExpanded] = useState<string | null>(null);

  const ds = useMemo(
    () => (activeRun ? datasets.find((d) => d.meta.id === activeRun.provenance.datasetId) ?? null : null),
    [activeRun, datasets]
  );

  const trust = useMemo(
    () => evaluateTrustEvidence(activeRun, ds, engineChecks, ledger, budgets, forwardTests),
    [activeRun, ds, engineChecks, ledger, budgets, forwardTests]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Can I Trust This?</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Realistic 0–100 score weighing execution, data quality, statistical rigor, fragility, and forward proof. Backtests cap at 72 until backed by live post-freeze results.
          </p>
        </div>
        {engineChecks === null && (
          <button type="button" onClick={triggerEngineChecks} className="ql-btn ql-btn-primary ql-btn-sm shrink-0">
            Run Engine Check Now
          </button>
        )}
      </div>

      {/* Realistic Trust Score (0–100) + 5-pillar breakdown + explicit deductions */}
      {activeRun && (
        <div className="ql-surface rounded-[8px] p-4 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 items-start">
            <div className="space-y-2.5 lg:border-r lg:border-[var(--ql-border-subtle)] lg:pr-5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--ql-text-muted)]">
                <ShieldCheck className="w-3.5 h-3.5" style={{ color: getTierColor(trust.trustScore.tier) }} />
                Trust Score
              </div>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span
                  className="text-[40px] font-semibold leading-none tracking-tight"
                  style={{ color: getTierColor(trust.trustScore.tier) }}
                >
                  {trust.trustScore.score}
                </span>
                <span className="text-[14px] text-[var(--ql-text-muted)] font-mono-id">/ 100</span>
              </div>
              <div className="h-2 w-full rounded-full bg-[var(--ql-raised)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${trust.trustScore.score}%`,
                    backgroundColor: getTierColor(trust.trustScore.tier),
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold uppercase tracking-wide" style={{ color: getTierColor(trust.trustScore.tier) }}>
                  {trust.trustScore.tier}
                </span>
                <span className="text-[var(--ql-text-muted)] font-mono-id tabular-nums">
                  {trust.trustScore.rawSubtotal}
                  {trust.trustScore.totalPenalties < 0 ? ` ${trust.trustScore.totalPenalties}` : ''}
                  {trust.trustScore.preCapScore !== trust.trustScore.score ? ` → cap ${trust.trustScore.score}` : ` = ${trust.trustScore.score}`}
                </span>
              </div>
              <div className="text-[11px] text-[var(--ql-text-muted)] leading-snug">
                {activeRun.name}
              </div>
              {trust.trustScore.cappedReason && (
                <div className="rounded-[5px] border border-[var(--ql-negative)]/40 bg-[var(--ql-negative)]/10 px-2.5 py-1.5 text-[11px] text-[var(--ql-negative)] leading-snug">
                  {trust.trustScore.cappedReason}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              {trust.trustScore.breakdown.map((b) => {
                const pct = b.max > 0 ? Math.round((b.earned / b.max) * 100) : 0;
                const barColor =
                  pct >= 75 ? 'var(--ql-positive)' : pct >= 45 ? 'var(--ql-accent)' : 'var(--ql-negative)';
                return (
                  <div key={b.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-medium text-[var(--ql-text)] whitespace-nowrap">{b.label}</span>
                      <span className="font-mono-id text-[var(--ql-text-secondary)] tabular-nums shrink-0">
                        <span className="text-[var(--ql-text)] font-semibold">{b.earned}</span> / {b.max}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--ql-raised)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: barColor }}
                      />
                    </div>
                    <div className="text-[10.5px] text-[var(--ql-text-muted)] font-mono-id leading-snug">{b.detail}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {trust.trustScore.penalties.length > 0 && (
            <div className="border-t border-[var(--ql-border-subtle)] pt-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--ql-negative)]">
                  Active Deductions ({trust.trustScore.penalties.length})
                </span>
                <span className="text-[11px] font-mono-id font-semibold text-[var(--ql-negative)] tabular-nums">
                  {trust.trustScore.totalPenalties} pts
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                {trust.trustScore.penalties.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-[5px] border border-[var(--ql-border-subtle)] bg-[var(--ql-canvas)] px-2.5 py-2 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-medium text-[var(--ql-text)]">{p.label}</div>
                      <div className="text-[10.5px] text-[var(--ql-text-muted)] leading-snug">{p.reason}</div>
                    </div>
                    <span className="font-mono-id text-[11.5px] font-semibold text-[var(--ql-negative)] tabular-nums shrink-0">
                      {p.points}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {trust.isSystemCheckOnly && (
        <div className="p-3 rounded-[6px] border border-[var(--ql-caution)] bg-[var(--ql-caution-soft)] text-[13px] text-[var(--ql-text)]">
          <strong>System check only. No investment strategy evaluated.</strong> This run uses synthetic practice or control fixture data.
        </div>
      )}

      {/* Three separate conclusions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[trust.conclusions.software, trust.conclusions.historical, trust.conclusions.forward].map((c) => (
          <div key={c.title} className="ql-surface rounded-[8px] p-4 space-y-2">
            <StatusLabel status={c.status} />
            <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">{c.title}</h2>
            <p className="text-[13px] text-[var(--ql-text-secondary)] leading-relaxed">{c.text}</p>
          </div>
        ))}
      </div>

      {/* Expandable evidence rows */}
      <div className="ql-surface rounded-[8px] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">Evidence Checklist</h2>
          <span className="text-[12px] text-[var(--ql-text-muted)]">Click any row to inspect method and limitations</span>
        </div>
        <div className="divide-y divide-[var(--ql-border-subtle)]">
          {trust.rows.map((row) => {
            const isOpen = expanded === row.id;
            return (
              <div key={row.id}>
                <button
                  type="button"
                  onClick={() => setExpanded(isOpen ? null : row.id)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--ql-raised)] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-[var(--ql-text-muted)] shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[var(--ql-text-muted)] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[var(--ql-text)]">{row.title}</div>
                      <div className="text-[12px] text-[var(--ql-text-secondary)] truncate">{row.summary}</div>
                    </div>
                  </div>
                  <StatusLabel status={row.status} />
                </button>
                {isOpen && (
                  <div className="px-10 pb-3.5 pt-1 bg-[var(--ql-canvas)] text-[12px] space-y-2 border-t border-[var(--ql-border-subtle)]">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <span className="text-[var(--ql-text-muted)]">Method: </span>
                        <span className="text-[var(--ql-text)]">{row.method}</span>
                      </div>
                      <div>
                        <span className="text-[var(--ql-text-muted)]">Expected: </span>
                        <span className="font-mono-id text-[var(--ql-text)]">{row.expected}</span>
                      </div>
                      <div>
                        <span className="text-[var(--ql-text-muted)]">Observed: </span>
                        <span className="font-mono-id text-[var(--ql-text)]">{row.observed}</span>
                      </div>
                      <div>
                        <span className="text-[var(--ql-text-muted)]">Limitations: </span>
                        <span className="text-[var(--ql-text-secondary)]">{row.limitations}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[var(--ql-text-secondary)]">
                        <strong className="text-[var(--ql-text)]">Next step:</strong> {row.correction}
                      </span>
                      {row.linkedRoute && (
                        <button
                          type="button"
                          onClick={() => setRoute(row.linkedRoute!)}
                          className="ql-btn ql-btn-xs"
                        >
                          Open view
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Balanced synthesis */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="ql-surface rounded-[8px] p-4 space-y-2 text-[13px]">
          <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">Strongest Supporting Observation</h3>
          <p className="text-[var(--ql-text-secondary)]">{trust.strongestFor}</p>
          <h3 className="text-[14px] font-semibold text-[var(--ql-text)] pt-2">Strongest Counterargument</h3>
          <p className="text-[var(--ql-text-secondary)]">{trust.strongestAgainst}</p>
        </div>
        <div className="ql-surface rounded-[8px] p-4 space-y-2 text-[13px]">
          <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">Fragile Assumptions</h3>
          <ul className="list-disc pl-4 space-y-1 text-[12px] text-[var(--ql-text-secondary)]">
            {trust.fragileAssumptions.map((a, i) => <li key={i}>{a}</li>)}
          </ul>
          <h3 className="text-[14px] font-semibold text-[var(--ql-text)] pt-2">Missing Evidence</h3>
          <ul className="list-disc pl-4 space-y-1 text-[12px] text-[var(--ql-text-secondary)]">
            {trust.missingEvidence.map((m, i) => <li key={i}>{m}</li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}
