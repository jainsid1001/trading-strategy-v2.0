import { X, RotateCcw, Save } from 'lucide-react';
import { METRIC_REGISTRY } from '../core/analytics';
import { EXECUTION_PROFILES, WORKSPACE_LABELS } from '../core/constants';
import { fmtCurrency, fmtPct, fmtShares } from '../core/format';
import { formatIndicatorLabel } from '../core/indicators';
import type { ExecutionProfileId } from '../core/types';
import { useApp } from '../store/AppContext';

export function Inspector() {
  const {
    workspace,
    settings,
    updateSettings,
    inspector,
    setInspector,
    draftStrategy,
    updateDraftStrategy,
    pendingDiffs,
    discardDraft,
    commitDraftAsVersion,
    activeRun,
    executeBacktest,
  } = useApp();

  if (!settings.showInspector) return null;

  const isReadOnly = WORKSPACE_LABELS[workspace].readOnly;

  const selectedDecision = activeRun
    ? inspector.selectedDate
      ? activeRun.decisions.find((d) => d.date === inspector.selectedDate) ??
        [...activeRun.decisions].reverse().find((d) => d.date <= inspector.selectedDate!) ??
        activeRun.decisions[activeRun.decisions.length - 1]
      : activeRun.decisions[activeRun.decisions.length - 1]
    : null;

  const selectedDaily = activeRun && inspector.selectedDate
    ? activeRun.daily.find((d) => d.date === inspector.selectedDate) ?? null
    : activeRun?.daily[activeRun.daily.length - 1] ?? null;

  const selectedTrade = activeRun
    ? activeRun.trades.find((t) => t.id === inspector.selectedTradeId) ?? activeRun.trades[activeRun.trades.length - 1] ?? null
    : null;

  const selectedMetric = inspector.selectedMetricKey ? METRIC_REGISTRY[inspector.selectedMetricKey] : METRIC_REGISTRY.cagrDiffPp;

  const tabs: Array<{ id: typeof inspector.tab; label: string }> = [
    { id: 'rule', label: 'Rules' },
    { id: 'decision', label: 'Decision' },
    { id: 'trade', label: 'Trade' },
    { id: 'metric', label: 'Formula' },
  ];

  return (
    <aside
      aria-label="Inspector panel"
      className="hidden lg:flex flex-col w-[320px] shrink-0 h-full bg-[var(--ql-surface)] border-l border-[var(--ql-border)] no-print"
    >
      {/* Tab bar */}
      <div className="h-[44px] px-3 flex items-center justify-between border-b border-[var(--ql-border)] shrink-0">
        <div className="flex items-center gap-4 h-full" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={inspector.tab === t.id}
              onClick={() => setInspector({ tab: t.id })}
              className={`h-full relative inline-flex items-center text-[12px] transition-colors whitespace-nowrap border-b-2 -mb-px ${
                inspector.tab === t.id
                  ? 'border-[var(--ql-accent)] text-[var(--ql-text)] font-medium'
                  : 'border-transparent text-[var(--ql-text-muted)] hover:text-[var(--ql-text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => updateSettings({ showInspector: false })}
          className="ql-btn ql-btn-xs ql-btn-ghost p-1"
          aria-label="Close inspector"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-[13px]">
        {inspector.tab === 'rule' && draftStrategy && (
          <>
            <div>
              <div className="text-[12px] font-medium text-[var(--ql-text)] mb-0.5">Quick Rule Controls</div>
              <p className="text-[12px] text-[var(--ql-text-muted)]">
                Edit a parameter, review the diff, then click Run Backtest.
              </p>
            </div>

            {draftStrategy.status === 'awaiting_rules' ? (
              <div className="p-3 rounded-[6px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] text-[12px] text-[var(--ql-text-secondary)]">
                This strategy is <strong>Awaiting rules</strong>. Open Strategy Builder to describe or configure it.
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label htmlFor="insp-max-holdings" className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">
                    Max holdings (select up to)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="insp-max-holdings"
                      type="number"
                      min={1}
                      max={Math.max(1, draftStrategy.universe.length)}
                      disabled={isReadOnly}
                      value={draftStrategy.portfolio.maxHoldings}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(50, Number(e.target.value) || 1));
                        updateDraftStrategy((s) => {
                          s.portfolio.maxHoldings = v;
                          return s;
                        });
                      }}
                      className="ql-input w-20 text-right tabular-nums"
                    />
                    <input
                      type="range"
                      min={1}
                      max={Math.max(1, draftStrategy.universe.length)}
                      disabled={isReadOnly}
                      aria-label="Max holdings slider"
                      value={draftStrategy.portfolio.maxHoldings}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        updateDraftStrategy((s) => {
                          s.portfolio.maxHoldings = v;
                          return s;
                        });
                      }}
                      className="flex-1 accent-[var(--ql-accent)]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="insp-lookback" className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">
                    Ranking lookback (sessions)
                  </label>
                  <input
                    id="insp-lookback"
                    type="number"
                    min={5}
                    max={504}
                    disabled={isReadOnly}
                    value={draftStrategy.ranking.indicator.lookback}
                    onChange={(e) => {
                      const v = Math.max(5, Math.min(504, Number(e.target.value) || 126));
                      updateDraftStrategy((s) => {
                        s.ranking.indicator.lookback = v;
                        for (const c of s.entryFilter.conditions) {
                          if (c.left.id === s.ranking.indicator.id) c.left.lookback = v;
                        }
                        return s;
                      });
                    }}
                    className="ql-input w-full tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="insp-freq" className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">
                    Rebalance schedule
                  </label>
                  <select
                    id="insp-freq"
                    disabled={isReadOnly}
                    value={draftStrategy.schedule.frequency}
                    onChange={(e) =>
                      updateDraftStrategy((s) => {
                        s.schedule.frequency = e.target.value as typeof s.schedule.frequency;
                        return s;
                      })
                    }
                    className="ql-input w-full"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="biweekly">Biweekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annual">Annual</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="insp-weight" className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">
                    Weighting method
                  </label>
                  <select
                    id="insp-weight"
                    disabled={isReadOnly}
                    value={draftStrategy.portfolio.weighting}
                    onChange={(e) =>
                      updateDraftStrategy((s) => {
                        s.portfolio.weighting = e.target.value as typeof s.portfolio.weighting;
                        return s;
                      })
                    }
                    className="ql-input w-full"
                  >
                    <option value="equal">Equal weight</option>
                    <option value="inverse_vol">Inverse volatility</option>
                    <option value="rank">Rank weighted</option>
                    <option value="momentum">Momentum weighted</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="insp-profile" className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">
                    Execution profile
                  </label>
                  <select
                    id="insp-profile"
                    disabled={isReadOnly}
                    value={draftStrategy.execution.profileId}
                    onChange={(e) => {
                      const pid = e.target.value as ExecutionProfileId;
                      updateDraftStrategy((s) => {
                        s.execution = { ...EXECUTION_PROFILES[pid].policy, initialCapital: s.execution.initialCapital };
                        return s;
                      });
                    }}
                    className="ql-input w-full"
                  >
                    {(Object.keys(EXECUTION_PROFILES) as ExecutionProfileId[]).map((pid) => (
                      <option key={pid} value={pid}>
                        {EXECUTION_PROFILES[pid].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="insp-cost" className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">
                      Cost (bp/side)
                    </label>
                    <input
                      id="insp-cost"
                      type="number"
                      min={0}
                      max={200}
                      step={1}
                      disabled={isReadOnly}
                      value={draftStrategy.execution.allInBpsPerSide}
                      onChange={(e) =>
                        updateDraftStrategy((s) => {
                          s.execution.feeMode = 'all_in_bps';
                          s.execution.allInBpsPerSide = Math.max(0, Number(e.target.value) || 0);
                          s.execution.profileId = 'custom';
                          return s;
                        })
                      }
                      className="ql-input w-full text-right tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="insp-cap" className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">
                      Capital ($)
                    </label>
                    <input
                      id="insp-cap"
                      type="number"
                      min={100}
                      step={1000}
                      disabled={isReadOnly}
                      value={draftStrategy.execution.initialCapital}
                      onChange={(e) =>
                        updateDraftStrategy((s) => {
                          s.execution.initialCapital = Math.max(100, Number(e.target.value) || 100000);
                          return s;
                        })
                      }
                      className="ql-input w-full text-right tabular-nums"
                    />
                  </div>
                </div>

                {/* Rule diff preview */}
                {pendingDiffs.length > 0 && (
                  <div className="pt-3 border-t border-[var(--ql-border)] space-y-2">
                    <div className="text-[12px] font-medium text-[var(--ql-caution)]">
                      Pending Rule Differences ({pendingDiffs.length})
                    </div>
                    <div className="space-y-1.5 text-[12px]">
                      {pendingDiffs.map((d) => (
                        <div key={d.field} className="flex items-start justify-between gap-2 py-1 border-b border-[var(--ql-border-subtle)] last:border-b-0">
                          <span className="text-[var(--ql-text-secondary)]">{d.field}</span>
                          <span className="font-mono-id text-right">
                            <span className="text-[var(--ql-text-muted)] line-through mr-1">{d.before}</span>
                            <span className="text-[var(--ql-accent)]">{d.after}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => executeBacktest()}
                        className="ql-btn ql-btn-primary ql-btn-xs flex-1"
                      >
                        Run & Compare
                      </button>
                      <button
                        type="button"
                        onClick={() => commitDraftAsVersion()}
                        className="ql-btn ql-btn-xs"
                        title="Save as new strategy version"
                      >
                        <Save className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={discardDraft}
                        className="ql-btn ql-btn-xs ql-btn-ghost"
                        title="Discard pending changes"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}

                {activeRun && (
                  <div className="pt-3 border-t border-[var(--ql-border)] text-[11px] text-[var(--ql-text-muted)] space-y-1">
                    <div>Active run: <span className="font-mono-id text-[var(--ql-text-secondary)]">{activeRun.id}</span></div>
                    <div>Dataset FP: <span className="font-mono-id">{activeRun.provenance.datasetFingerprint.slice(0, 10)}</span></div>
                    <div>Engine: <span className="font-mono-id">{activeRun.provenance.engineVersion}</span> · {activeRun.accounting.passed ? 'Accounting OK' : 'Accounting FAIL'}</div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {inspector.tab === 'decision' && (
          <>
            {selectedDaily && (
              <div className="space-y-2 pb-3 border-b border-[var(--ql-border)]">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[var(--ql-text)]">Session Snapshot</span>
                  <span className="font-mono-id text-[12px] text-[var(--ql-accent)]">{selectedDaily.date}</span>
                </div>
                <div className="grid grid-cols-2 gap-y-1 text-[12px] tabular-nums">
                  <span className="text-[var(--ql-text-secondary)]">Equity</span>
                  <span className="text-right font-medium">{fmtCurrency(selectedDaily.equity)}</span>
                  <span className="text-[var(--ql-text-secondary)]">Cash</span>
                  <span className="text-right">{fmtCurrency(selectedDaily.cash)}</span>
                  <span className="text-[var(--ql-text-secondary)]">Drawdown</span>
                  <span className="text-right text-[var(--ql-negative)]">{fmtPct(selectedDaily.drawdown)}</span>
                  <span className="text-[var(--ql-text-secondary)]">Exposure</span>
                  <span className="text-right">{fmtPct(selectedDaily.exposure, 1)}</span>
                </div>
                {Object.keys(selectedDaily.positions).length > 0 && (
                  <div className="pt-1 space-y-1">
                    {Object.entries(selectedDaily.positions).map(([sym, p]) => (
                      <div key={sym} className="flex justify-between text-[11px] tabular-nums text-[var(--ql-text-secondary)]">
                        <span className="font-mono-id text-[var(--ql-text)]">{sym}</span>
                        <span>{fmtShares(p.shares)} sh · {fmtCurrency(p.value)} ({((p.value / selectedDaily.equity) * 100).toFixed(1)}%)</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {selectedDecision ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[var(--ql-text)]">Nearest Decision Trace</span>
                  <span className="font-mono-id text-[11px] text-[var(--ql-text-secondary)]">{selectedDecision.date}</span>
                </div>
                <div className="text-[11px] text-[var(--ql-text-muted)]">
                  Fills on: <span className="font-mono-id">{selectedDecision.nextFillDate ?? 'End of sample'}</span> · Target cash: {fmtPct(selectedDecision.targetCashWeight, 1)}
                </div>
                <div className="space-y-2">
                  {selectedDecision.candidates.map((c) => (
                    <div key={c.symbol} className="p-2 rounded-[5px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] text-[12px]">
                      <div className="flex items-center justify-between">
                        <span className="font-mono-id font-medium text-[var(--ql-text)]">
                          {c.symbol} {c.rank ? `#${c.rank}` : ''}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            c.selected ? 'text-[var(--ql-positive)]' : 'text-[var(--ql-text-muted)]'
                          }`}
                        >
                          {c.selected ? `Target ${fmtPct(c.targetWeight, 1)}` : c.outcome.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--ql-text-secondary)] mt-0.5 tabular-nums">
                        Close {c.closePrice !== null ? `$${c.closePrice.toFixed(2)}` : '—'}
                        {c.rankValue !== null && activeRun
                          ? ` · ${formatIndicatorLabel(activeRun.strategySnapshot.ranking.indicator)}: ${
                              activeRun.strategySnapshot.ranking.indicator.id.includes('return')
                                ? fmtPct(c.rankValue, 2, true)
                                : c.rankValue.toFixed(3)
                            }`
                          : ''}
                      </div>
                      <div className="text-[11px] text-[var(--ql-text-muted)] mt-0.5">{c.explanation}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-[12px] text-[var(--ql-text-muted)]">Click any point on the chart to inspect its decision trace.</div>
            )}
          </>
        )}

        {inspector.tab === 'trade' && (
          selectedTrade ? (
            <div className="space-y-3 text-[12px]">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--ql-border)]">
                <span className="font-mono-id font-semibold text-[14px] text-[var(--ql-text)]">{selectedTrade.symbol}</span>
                <span className={`font-medium tabular-nums ${selectedTrade.netPnl >= 0 ? 'text-[var(--ql-positive)]' : 'text-[var(--ql-negative)]'}`}>
                  {fmtCurrency(selectedTrade.netPnl, { signed: true, decimals: 2 })} ({fmtPct(selectedTrade.returnPct, 2, true)})
                </span>
              </div>
              <div className="grid grid-cols-2 gap-y-1.5 tabular-nums">
                <span className="text-[var(--ql-text-secondary)]">Trade ID</span>
                <span className="text-right font-mono-id">{selectedTrade.id}</span>
                <span className="text-[var(--ql-text-secondary)]">Shares</span>
                <span className="text-right">{fmtShares(selectedTrade.shares)}</span>
                <span className="text-[var(--ql-text-secondary)]">Entry Signal</span>
                <span className="text-right font-mono-id">{selectedTrade.entrySignalDate}</span>
                <span className="text-[var(--ql-text-secondary)]">Entry Fill</span>
                <span className="text-right font-mono-id">{selectedTrade.entryDate} @ ${selectedTrade.entryPrice.toFixed(2)}</span>
                <span className="text-[var(--ql-text-secondary)]">Exit Signal</span>
                <span className="text-right font-mono-id">{selectedTrade.exitSignalDate ?? 'Open'}</span>
                <span className="text-[var(--ql-text-secondary)]">Exit Fill</span>
                <span className="text-right font-mono-id">
                  {selectedTrade.exitDate ? `${selectedTrade.exitDate} @ $${selectedTrade.exitPrice?.toFixed(2)}` : 'Open'}
                </span>
                <span className="text-[var(--ql-text-secondary)]">Holding</span>
                <span className="text-right">{selectedTrade.holdingSessions} sessions</span>
                <span className="text-[var(--ql-text-secondary)]">Total Fees</span>
                <span className="text-right">{fmtCurrency(selectedTrade.entryFee + selectedTrade.exitFee, { decimals: 2 })}</span>
              </div>
              <div className="pt-2 border-t border-[var(--ql-border)] space-y-2">
                <div>
                  <div className="text-[11px] text-[var(--ql-text-muted)]">Entry reason</div>
                  <div className="text-[var(--ql-text)] mt-0.5">{selectedTrade.entryReason}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--ql-text-muted)]">Exit reason</div>
                  <div className="text-[var(--ql-text)] mt-0.5">{selectedTrade.exitReason}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspector({ tab: 'decision', selectedDate: selectedTrade.entrySignalDate })}
                className="ql-btn ql-btn-xs w-full"
              >
                Inspect Entry Signal ({selectedTrade.entrySignalDate})
              </button>
            </div>
          ) : (
            <div className="text-[12px] text-[var(--ql-text-muted)]">Select a trade row to inspect its fill, lot math, and reasons.</div>
          )
        )}

        {inspector.tab === 'metric' && selectedMetric && (
          <div className="space-y-3 text-[12px]">
            <div>
              <div className="text-[14px] font-semibold text-[var(--ql-text)]">{selectedMetric.name}</div>
              <div className="text-[11px] text-[var(--ql-text-muted)]">{selectedMetric.scope} · Unit: {selectedMetric.unit}</div>
            </div>
            <div className="p-2.5 rounded-[5px] bg-[var(--ql-canvas)] border border-[var(--ql-border)] font-mono-id text-[12px] text-[var(--ql-accent)] break-words">
              {selectedMetric.formula}
            </div>
            <div>
              <div className="text-[11px] text-[var(--ql-text-muted)]">Definition</div>
              <p className="text-[var(--ql-text)] mt-0.5">{selectedMetric.description}</p>
            </div>
            <div>
              <div className="text-[11px] text-[var(--ql-text-muted)]">Limitations</div>
              <p className="text-[var(--ql-text-secondary)] mt-0.5">{selectedMetric.limitations}</p>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
