import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { evaluateTrustEvidence } from '../core/checks';
import { StatusLabel } from '../components/StatusLabel';
import { useApp } from '../store/AppContext';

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Can I Trust This?</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Deterministic, three-part evidence assessment. Missing evidence always starts Unverified. No confidence meters or success percentages.
          </p>
        </div>
        {engineChecks === null && (
          <button type="button" onClick={triggerEngineChecks} className="ql-btn ql-btn-primary ql-btn-sm">
            Run Engine Check Now
          </button>
        )}
      </div>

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
