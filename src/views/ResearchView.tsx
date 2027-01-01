import { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { Lock, Play } from 'lucide-react';
import { fmtCurrency, fmtDeltaColor, fmtPct, fmtPp, fmtRatio } from '../core/format';
import {
  computeComplexityProfile,
  computeRegimeStats,
  runPairedBlockBootstrap,
  runWalkForward,
  type GridSearchCell,
} from '../core/research';
import { makeId } from '../core/rng';
import type { ForwardTestRecord, MonteCarloConfig, MonteCarloResult, StressScenarioRow } from '../core/types';
import { EChartBox, buildCrosshairConfig, readChartTheme } from '../components/EChartBox';
import { useApp } from '../store/AppContext';

export function ResearchView() {
  const {
    route,
    activeRun,
    activeStrategy,
    datasets,
    resolvedTheme,
    runStressJob,
    runGridJob,
    runMonteCarloJob,
    forwardTests,
    saveForwardTest,
    showToast,
  } = useApp();

  // Walk-forward settings
  const [wfDesign, setWfDesign] = useState<'10_2' | '5_2' | '3_1'>('10_2');

  // Stress state
  const [stressResult, setStressResult] = useState<{ rows: StressScenarioRow[]; breakEvenBps: number | null } | null>(null);
  const [bootstrapResult, setBootstrapResult] = useState<ReturnType<typeof runPairedBlockBootstrap>>(null);

  // Grid search state
  const [gridCells, setGridCells] = useState<GridSearchCell[] | null>(null);

  // Monte Carlo state
  const [mcConfig, setMcConfig] = useState<MonteCarloConfig>({
    method: 'moving_block',
    blockLength: 63,
    paths: 5000,
    horizonYears: 10,
    initialCapital: 100000,
    annualContribution: 0,
    annualWithdrawal: 0,
    inflationPct: 0,
    targetWealth: 200000,
    excessRetentionPct: 100,
    seed: 2026,
  });
  const [mcResult, setMcResult] = useState<MonteCarloResult | null>(null);

  // Forward testing form
  const [expectedRisks, setExpectedRisks] = useState('Momentum reversals, whipsaws in sideways markets, extended trailing periods.');
  const [failureConditions, setFailureConditions] = useState('Unexplained accounting discrepancy, or persistent underperformance beyond 2× historical max drawdown.');

  const activeDs = useMemo(
    () => (activeRun ? datasets.find((d) => d.meta.id === activeRun.provenance.datasetId) ?? null : null),
    [activeRun, datasets]
  );

  const mcChartOpt = useMemo<EChartsOption>(() => {
    void resolvedTheme;
    if (!mcResult) return {};
    const theme = readChartTheme();
    const { textSec, gridLine, surface, border, textMain, s1, sBench } = theme;
    const crosshair = buildCrosshairConfig(theme);

    const yrs = mcResult.percentilesByYear.map((p) => `Y${p.year}`);
    return {
      animation: false,
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: surface,
        borderColor: border,
        borderWidth: 1,
        textStyle: { color: textMain, fontSize: 12 },
        axisPointer: crosshair,
        valueFormatter: (v) => (typeof v === 'number' ? fmtCurrency(v, { compact: true }) : '—'),
      },
      grid: { left: 60, right: 16, top: 20, bottom: 28 },
      xAxis: { type: 'category', data: yrs, axisLine: { lineStyle: { color: gridLine } }, axisLabel: { color: textSec, fontSize: 11 } },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: gridLine } },
        axisPointer: {
          label: {
            formatter: (p) => {
              const v = Number(p.value);
              return Number.isFinite(v) ? fmtCurrency(v, { compact: true, decimals: 1 }) : '';
            },
          },
        },
        axisLabel: { color: textSec, fontSize: 11, formatter: (v: number) => fmtCurrency(v, { compact: true, decimals: 0 }) },
      },
      series: [
        { name: 'P90', type: 'line', showSymbol: false, data: mcResult.percentilesByYear.map((p) => Math.round(p.p90)), lineStyle: { color: s1, width: 1, opacity: 0.45, type: 'dotted' } },
        { name: 'P75', type: 'line', showSymbol: false, data: mcResult.percentilesByYear.map((p) => Math.round(p.p75)), lineStyle: { color: s1, width: 1, opacity: 0.65 } },
        { name: 'Median (P50)', type: 'line', showSymbol: false, data: mcResult.percentilesByYear.map((p) => Math.round(p.p50)), lineStyle: { color: s1, width: 2.2 } },
        { name: 'P25', type: 'line', showSymbol: false, data: mcResult.percentilesByYear.map((p) => Math.round(p.p25)), lineStyle: { color: s1, width: 1, opacity: 0.65 } },
        { name: 'P10', type: 'line', showSymbol: false, data: mcResult.percentilesByYear.map((p) => Math.round(p.p10)), lineStyle: { color: s1, width: 1, opacity: 0.45, type: 'dotted' } },
        { name: 'Benchmark Median', type: 'line', showSymbol: false, data: mcResult.percentilesByYear.map((p) => Math.round(p.benchP50)), lineStyle: { color: sBench, width: 1.5, type: 'dashed' } },
      ],
    };
  }, [mcResult, resolvedTheme]);

  if (route === 'forward') {
    const handleFreeze = async () => {
      if (!activeStrategy || activeStrategy.status === 'awaiting_rules') {
        showToast('Configure and approve a strategy before freezing.', 'error');
        return;
      }
      const record: ForwardTestRecord = {
        id: makeId('fwd'),
        strategyId: activeStrategy.id,
        strategyName: activeStrategy.name,
        strategyVersion: activeStrategy.version,
        frozenSnapshot: JSON.parse(JSON.stringify(activeStrategy)),
        registeredAt: new Date().toISOString(),
        engineVersion: '1.0.0-det',
        benchmarkSymbol: activeStrategy.benchmarkSymbol,
        initialCapital: activeStrategy.execution.initialCapital,
        expectedRisks,
        failureConditions,
        feedEnabled: false,
        status: 'registered_waiting',
        simulatedDate: new Date().toISOString().slice(0, 10),
        observations: [],
      };
      await saveForwardTest(record);
      showToast(`Frozen "${activeStrategy.name}" (v${activeStrategy.version}) in forward register.`, 'success');
    };

    const handleRecordSimulatedTick = async (ft: ForwardTestRecord) => {
      const next: ForwardTestRecord = {
        ...ft,
        status: 'simulated_clock',
        observations: [
          ...ft.observations,
          {
            id: makeId('obs'),
            date: new Date().toISOString().slice(0, 10),
            recordedAt: new Date().toISOString(),
            kind: 'simulated_clock',
            signalSummary: 'Simulated clock checkpoint (no live feed connected)',
            equity: ft.observations[ft.observations.length - 1]?.equity ?? ft.initialCapital,
            benchmarkEquity: ft.observations[ft.observations.length - 1]?.benchmarkEquity ?? ft.initialCapital,
            note: 'Marked as simulated clock — not a genuine live prospective observation.',
          },
        ],
      };
      await saveForwardTest(next);
      showToast('Recorded simulated-clock checkpoint.');
    };

    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Forward Testing Register</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Immutable prospective paper tracking. Automated feeds start disabled. Never backfills historical gaps or opens the protected holdout. No brokerage connections.
          </p>
        </div>

        <div className="ql-surface rounded-[8px] p-4 space-y-3">
          <h2 className="text-[14px] font-semibold text-[var(--ql-text)]">Freeze Strategy & Begin Forward Test</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px]">
            <div>
              <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Expected Risks</label>
              <textarea rows={2} value={expectedRisks} onChange={(e) => setExpectedRisks(e.target.value)} className="ql-input w-full" />
            </div>
            <div>
              <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Predeclared Failure Conditions</label>
              <textarea rows={2} value={failureConditions} onChange={(e) => setFailureConditions(e.target.value)} className="ql-input w-full" />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] text-[var(--ql-text-muted)]">
              Live prospective feed: <strong>Disabled (isolated)</strong> · Strategy: {activeStrategy?.name ?? 'None'}
            </span>
            <button type="button" onClick={handleFreeze} className="ql-btn ql-btn-primary ql-btn-sm">
              <Lock className="w-3.5 h-3.5" /> Freeze Strategy & Begin Forward Test
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {forwardTests.length === 0 ? (
            <div className="ql-surface rounded-[8px] p-6 text-sm text-[var(--ql-text-muted)]">
              No frozen forward tests registered yet.
            </div>
          ) : (
            forwardTests.map((ft) => (
              <div key={ft.id} className="ql-surface rounded-[8px] p-4 space-y-2 text-[13px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[var(--ql-text)]">{ft.strategyName}</span>
                    <span className="text-[12px] text-[var(--ql-text-muted)] ml-2 font-mono-id">
                      v{ft.strategyVersion} · Registered {ft.registeredAt.slice(0, 10)} · Feed OFF
                    </span>
                  </div>
                  <button type="button" onClick={() => handleRecordSimulatedTick(ft)} className="ql-btn ql-btn-xs">
                    Log Simulated Clock Check
                  </button>
                </div>
                <div className="text-[12px] text-[var(--ql-text-secondary)]">
                  <strong>Risks:</strong> {ft.expectedRisks} · <strong>Failure criteria:</strong> {ft.failureConditions}
                </div>
                <div className="text-[12px] text-[var(--ql-text-muted)]">
                  Observations: {ft.observations.length} (timely: {ft.observations.filter((o) => o.kind === 'timely').length}, simulated clock: {ft.observations.filter((o) => o.kind === 'simulated_clock').length})
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (!activeRun) {
    return (
      <div className="ql-surface rounded-[8px] p-6 text-sm text-[var(--ql-text-muted)]">
        Select or execute a backtest run to open this research module.
      </div>
    );
  }

  if (route === 'validation') {
    const [trY, vaY] = wfDesign === '10_2' ? [10, 2] : wfDesign === '5_2' ? [5, 2] : [3, 1];
    const wf = activeDs ? runWalkForward(activeRun.strategySnapshot, activeDs, activeRun, { trainYears: trY, valYears: vaY, stepYears: vaY }) : { folds: [], unavailableReason: 'Dataset not loaded.' };
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Walk-Forward Validation</h1>
            <p className="text-[13px] text-[var(--ql-text-secondary)]">
              Preregistered chronological expanding vs rolling folds. Repeatedly consulted validation results remain development evidence.
            </p>
          </div>
          <select value={wfDesign} onChange={(e) => setWfDesign(e.target.value as '10_2' | '5_2' | '3_1')} className="ql-input text-[12px]">
            <option value="10_2">10Y train / 2Y val / 2Y step (primary)</option>
            <option value="5_2">5Y train / 2Y val / 2Y step</option>
            <option value="3_1">3Y train / 1Y val / 1Y step</option>
          </select>
        </div>

        {wf.unavailableReason ? (
          <div className="ql-surface rounded-[8px] p-4 text-[13px] text-[var(--ql-caution)]">{wf.unavailableReason}</div>
        ) : (
          <div className="ql-surface rounded-[8px] overflow-x-auto">
            <table className="w-full text-[12px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                  <th className="px-3 py-2 text-left font-medium">Design</th>
                  <th className="px-3 py-2 text-left font-medium">Fold</th>
                  <th className="px-3 py-2 text-left font-medium">Train Window</th>
                  <th className="px-3 py-2 text-left font-medium">Validation Window</th>
                  <th className="px-3 py-2 text-right font-medium">Strategy</th>
                  <th className="px-3 py-2 text-right font-medium">Benchmark</th>
                  <th className="px-3 py-2 text-right font-medium">Diff (pp)</th>
                  <th className="px-3 py-2 text-right font-medium">Max DD</th>
                  <th className="px-3 py-2 text-right font-medium">Sharpe</th>
                  <th className="px-3 py-2 text-left font-medium">Note</th>
                </tr>
              </thead>
              <tbody>
                {wf.folds.map((f) => (
                  <tr key={`${f.design}_${f.foldIndex}`} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                    <td className="px-3 py-1.5 capitalize">{f.design}</td>
                    <td className="px-3 py-1.5 font-mono-id">#{f.foldIndex}</td>
                    <td className="px-3 py-1.5 font-mono-id text-[var(--ql-text-secondary)]">{f.trainStart} → {f.trainEnd}</td>
                    <td className="px-3 py-1.5 font-mono-id">{f.valStart} → {f.valEnd}</td>
                    <td className={`px-3 py-1.5 text-right ${fmtDeltaColor(f.strategyReturn)}`}>{fmtPct(f.strategyReturn, 2, true)}</td>
                    <td className="px-3 py-1.5 text-right text-[var(--ql-text-secondary)]">{fmtPct(f.benchmarkReturn, 2, true)}</td>
                    <td className={`px-3 py-1.5 text-right font-medium ${fmtDeltaColor(f.diffPp)}`}>{fmtPp(f.diffPp)}</td>
                    <td className="px-3 py-1.5 text-right text-[var(--ql-negative)]">{fmtPct(f.maxDrawdown)}</td>
                    <td className="px-3 py-1.5 text-right">{fmtRatio(f.sharpe)}</td>
                    <td className="px-3 py-1.5 text-[var(--ql-text-muted)]">{f.selectedParamNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (route === 'regimes') {
    const regimes = computeRegimeStats(activeRun);
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Market Regimes</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Predefined <strong>retrospective</strong> regime decomposition. Retrospective labels are descriptive only and cannot be used as live tradable signals.
          </p>
        </div>
        <div className="ql-surface rounded-[8px] overflow-x-auto">
          <table className="w-full text-[13px] tabular-nums">
            <thead>
              <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                <th className="px-4 py-2 text-left font-medium">Regime</th>
                <th className="px-4 py-2 text-right font-medium">Sessions</th>
                <th className="px-4 py-2 text-right font-medium">% Sample</th>
                <th className="px-4 py-2 text-right font-medium">Episodes</th>
                <th className="px-4 py-2 text-right font-medium">Strategy (ann.)</th>
                <th className="px-4 py-2 text-right font-medium">Benchmark (ann.)</th>
                <th className="px-4 py-2 text-right font-medium">Diff (pp)</th>
                <th className="px-4 py-2 text-right font-medium">Min DD</th>
              </tr>
            </thead>
            <tbody>
              {regimes.map((r) => (
                <tr key={r.regime} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                  <td className="px-4 py-2">
                    <div className="font-medium text-[var(--ql-text)]">{r.label}</div>
                    <div className="text-[11px] text-[var(--ql-text-muted)]">{r.description}</div>
                  </td>
                  <td className="px-4 py-2 text-right">{r.sessions}</td>
                  <td className="px-4 py-2 text-right">{fmtPct(r.pctOfSample, 1)}</td>
                  <td className="px-4 py-2 text-right">{r.episodes}</td>
                  <td className={`px-4 py-2 text-right ${fmtDeltaColor(r.strategyAnnualized)}`}>{fmtPct(r.strategyAnnualized, 2, true)}</td>
                  <td className="px-4 py-2 text-right text-[var(--ql-text-secondary)]">{fmtPct(r.benchmarkAnnualized, 2, true)}</td>
                  <td className={`px-4 py-2 text-right font-medium ${fmtDeltaColor(r.diffPp)}`}>{fmtPp(r.diffPp)}</td>
                  <td className="px-4 py-2 text-right text-[var(--ql-negative)]">{fmtPct(r.strategyMaxDd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (route === 'robustness') {
    const complexity = computeComplexityProfile(activeRun.strategySnapshot);
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Robustness & Inference</h1>
            <p className="text-[13px] text-[var(--ql-text-secondary)]">
              Single-dimension stress tests (costs 0–100 bp, delays, schedule anchor, whole shares, capital), paired moving-block bootstrap 95% CI, and complexity count.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBootstrapResult(runPairedBlockBootstrap(activeRun, { blockLength: 21, iterations: 1000, seed: 4201 }))}
              className="ql-btn ql-btn-sm"
            >
              Run Block Bootstrap
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await runStressJob(activeRun);
                if (res) setStressResult(res);
              }}
              className="ql-btn ql-btn-primary ql-btn-sm"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Run Stress Suite
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="ql-surface rounded-[8px] p-4 space-y-2 text-[13px]">
            <h2 className="text-[14px] font-semibold">Paired Moving-Block Bootstrap (95% CI)</h2>
            {bootstrapResult ? (
              <div className="space-y-1.5 tabular-nums">
                <div>Observed ann. excess: <strong>{fmtPp(bootstrapResult.observedAnnExcessPp)}</strong></div>
                <div>95% interval: <strong className="font-mono-id">[{fmtPp(bootstrapResult.ciLowPp)}, {fmtPp(bootstrapResult.ciHighPp)}]</strong></div>
                <div>Bootstrap share &gt; 0: <strong>{fmtPct(bootstrapResult.probPositive, 1)}</strong> (block {bootstrapResult.blockLength}d, {bootstrapResult.iterations} draws, seed {bootstrapResult.seed})</div>
                <p className="text-[11px] text-[var(--ql-text-muted)] pt-1">{bootstrapResult.note}</p>
              </div>
            ) : (
              <div className="text-[12px] text-[var(--ql-text-muted)]">
                Click “Run Block Bootstrap” to compute a seeded 95% interval on aligned net active returns. Advanced gated tests (Deflated Sharpe, PBO, White&apos;s Reality Check, Hansen&apos;s SPA) remain withheld until full selection-history trials are recorded — never placeholder p-values.
              </div>
            )}
          </div>

          <div className="ql-surface rounded-[8px] p-4 space-y-2 text-[13px]">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold">Simplification Laboratory — Complexity</h2>
              <span className="font-mono-id text-[12px] text-[var(--ql-accent)]">Score: {complexity.totalScore}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[12px]">
              {complexity.items.map((it) => (
                <div key={it.label} className="flex justify-between py-1 border-b border-[var(--ql-border-subtle)]">
                  <span className="text-[var(--ql-text-secondary)]">{it.label}</span>
                  <span className="font-mono-id font-medium">{it.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {stressResult && (
          <div className="ql-surface rounded-[8px] overflow-x-auto">
            <div className="px-4 py-2.5 border-b border-[var(--ql-border)] flex items-center justify-between">
              <h2 className="text-[14px] font-semibold">Stress Scenario Results</h2>
              <span className="text-[12px] text-[var(--ql-text-secondary)]">
                Approx. break-even cost vs benchmark:{' '}
                <strong className="font-mono-id">
                  {stressResult.breakEvenBps !== null ? `${stressResult.breakEvenBps.toFixed(1)} bp/side` : 'Not crossed in 0–100 bp sweep'}
                </strong>
              </span>
            </div>
            <table className="w-full text-[12px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                  <th className="px-3 py-2 text-left font-medium">Scenario</th>
                  <th className="px-3 py-2 text-left font-medium">Value</th>
                  <th className="px-3 py-2 text-right font-medium">CAGR</th>
                  <th className="px-3 py-2 text-right font-medium">vs Base (pp)</th>
                  <th className="px-3 py-2 text-right font-medium">vs Bench (pp)</th>
                  <th className="px-3 py-2 text-right font-medium">Max DD</th>
                  <th className="px-3 py-2 text-right font-medium">Sharpe</th>
                  <th className="px-3 py-2 text-right font-medium">Total Fees</th>
                </tr>
              </thead>
              <tbody>
                {stressResult.rows.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                    <td className="px-3 py-1.5">{r.label}</td>
                    <td className="px-3 py-1.5 font-mono-id text-[var(--ql-text-secondary)]">{r.parameterValue}</td>
                    <td className="px-3 py-1.5 text-right">{fmtPct(r.cagr)}</td>
                    <td className={`px-3 py-1.5 text-right ${fmtDeltaColor(r.diffVsBasePp)}`}>{fmtPp(r.diffVsBasePp)}</td>
                    <td className={`px-3 py-1.5 text-right ${fmtDeltaColor(r.diffVsBenchPp)}`}>{fmtPp(r.diffVsBenchPp)}</td>
                    <td className="px-3 py-1.5 text-right text-[var(--ql-negative)]">{fmtPct(r.maxDrawdown)}</td>
                    <td className="px-3 py-1.5 text-right">{fmtRatio(r.sharpe)}</td>
                    <td className="px-3 py-1.5 text-right">{fmtCurrency(r.totalFees, { decimals: 0 })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (route === 'optimization') {
    const maxN = Math.min(4, Math.max(2, activeRun.strategySnapshot.universe.length));
    const holdingsVals = Array.from({ length: maxN }, (_, i) => i + 1);
    const lookbackVals = [42, 63, 126, 189, 252];
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Bounded Parameter Search</h1>
            <p className="text-[13px] text-[var(--ql-text-secondary)]">
              Inspect neighborhood stability across Max Holdings × Lookback ({holdingsVals.length * lookbackVals.length} configurations). Prefer stable plateaus over isolated maxima.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const res = await runGridJob(activeRun, holdingsVals, lookbackVals);
              if (res) setGridCells(res);
            }}
            className="ql-btn ql-btn-primary ql-btn-sm"
          >
            <Play className="w-3.5 h-3.5 fill-current" /> Run Bounded Grid ({holdingsVals.length * lookbackVals.length})
          </button>
        </div>

        {gridCells && (
          <div className="ql-surface rounded-[8px] overflow-x-auto">
            <table className="w-full text-[12px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--ql-border)] bg-[var(--ql-raised)] text-[var(--ql-text-secondary)]">
                  <th className="px-3 py-2 text-right font-medium">Holdings</th>
                  <th className="px-3 py-2 text-right font-medium">Lookback</th>
                  <th className="px-3 py-2 text-right font-medium">CAGR</th>
                  <th className="px-3 py-2 text-right font-medium">vs Bench (pp)</th>
                  <th className="px-3 py-2 text-right font-medium">Sharpe</th>
                  <th className="px-3 py-2 text-right font-medium">Max DD</th>
                  <th className="px-3 py-2 text-right font-medium">Trades</th>
                  <th className="px-3 py-2 text-right font-medium">Fees</th>
                </tr>
              </thead>
              <tbody>
                {gridCells.map((c) => (
                  <tr key={`${c.maxHoldings}_${c.lookback}`} className="border-b border-[var(--ql-border-subtle)] last:border-b-0">
                    <td className="px-3 py-1.5 text-right font-mono-id">{c.maxHoldings}</td>
                    <td className="px-3 py-1.5 text-right font-mono-id">{c.lookback}d</td>
                    <td className="px-3 py-1.5 text-right">{fmtPct(c.cagr)}</td>
                    <td className={`px-3 py-1.5 text-right font-medium ${fmtDeltaColor(c.cagrDiffPp)}`}>{fmtPp(c.cagrDiffPp)}</td>
                    <td className="px-3 py-1.5 text-right">{fmtRatio(c.sharpe)}</td>
                    <td className="px-3 py-1.5 text-right text-[var(--ql-negative)]">{fmtPct(c.maxDrawdown)}</td>
                    <td className="px-3 py-1.5 text-right">{c.trades}</td>
                    <td className="px-3 py-1.5 text-right">{fmtCurrency(c.fees, { decimals: 0 })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (route === 'montecarlo') {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Monte Carlo Laboratory</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Seeded paired moving-block and stationary bootstrap preserving strategy/benchmark correlation and autocorrelation. Projections are distinct from observed performance.
          </p>
        </div>

        <div className="ql-surface rounded-[8px] p-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 text-[12px]">
          <div>
            <label className="block text-[var(--ql-text-secondary)] mb-1">Method</label>
            <select value={mcConfig.method} onChange={(e) => setMcConfig({ ...mcConfig, method: e.target.value as 'moving_block' | 'stationary' })} className="ql-input w-full">
              <option value="moving_block">Moving block</option>
              <option value="stationary">Stationary</option>
            </select>
          </div>
          <div>
            <label className="block text-[var(--ql-text-secondary)] mb-1">Paths</label>
            <select value={mcConfig.paths} onChange={(e) => setMcConfig({ ...mcConfig, paths: Number(e.target.value) })} className="ql-input w-full">
              <option value={1000}>1,000</option>
              <option value={5000}>5,000</option>
              <option value={10000}>10,000 (serious)</option>
              <option value={25000}>25,000</option>
            </select>
          </div>
          <div>
            <label className="block text-[var(--ql-text-secondary)] mb-1">Horizon (years)</label>
            <select value={mcConfig.horizonYears} onChange={(e) => setMcConfig({ ...mcConfig, horizonYears: Number(e.target.value) })} className="ql-input w-full">
              {[1, 3, 5, 10, 15, 20, 30].map((y) => <option key={y} value={y}>{y}Y</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[var(--ql-text-secondary)] mb-1">Excess retention</label>
            <select value={mcConfig.excessRetentionPct} onChange={(e) => setMcConfig({ ...mcConfig, excessRetentionPct: Number(e.target.value) })} className="ql-input w-full">
              {[125, 100, 75, 50, 25, 0, -25, -50].map((r) => <option key={r} value={r}>{r}%</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[var(--ql-text-secondary)] mb-1">Block (sessions)</label>
            <input type="number" min={21} max={252} step={21} value={mcConfig.blockLength} onChange={(e) => setMcConfig({ ...mcConfig, blockLength: Number(e.target.value) || 63 })} className="ql-input w-full text-right tabular-nums" />
          </div>
          <div>
            <label className="block text-[var(--ql-text-secondary)] mb-1">Seed</label>
            <input type="number" value={mcConfig.seed} onChange={(e) => setMcConfig({ ...mcConfig, seed: Number(e.target.value) || 2026 })} className="ql-input w-full text-right tabular-nums" />
          </div>
          <div className="col-span-full flex justify-end">
            <button
              type="button"
              onClick={async () => {
                const res = await runMonteCarloJob(activeRun, mcConfig);
                if (res) setMcResult(res);
              }}
              className="ql-btn ql-btn-primary ql-btn-sm"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Run Simulation
            </button>
          </div>
        </div>

        {mcResult && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-[13px] tabular-nums">
              <div className="ql-surface rounded-[6px] p-3"><div className="text-[11px] text-[var(--ql-text-muted)]">Median Ending</div><div className="text-[18px] font-semibold mt-0.5">{fmtCurrency(mcResult.ending.median)}</div></div>
              <div className="ql-surface rounded-[6px] p-3"><div className="text-[11px] text-[var(--ql-text-muted)]">P10 / P90</div><div className="text-[14px] font-medium mt-1">{fmtCurrency(mcResult.ending.p10, { compact: true })} / {fmtCurrency(mcResult.ending.p90, { compact: true })}</div></div>
              <div className="ql-surface rounded-[6px] p-3"><div className="text-[11px] text-[var(--ql-text-muted)]">Beat Benchmark</div><div className="text-[18px] font-semibold mt-0.5">{fmtPct(mcResult.ending.probBeatBenchmark, 1)}</div></div>
              <div className="ql-surface rounded-[6px] p-3"><div className="text-[11px] text-[var(--ql-text-muted)]">Loss vs Start</div><div className="text-[18px] font-semibold mt-0.5">{fmtPct(mcResult.ending.probLoss, 1)}</div></div>
              <div className="ql-surface rounded-[6px] p-3"><div className="text-[11px] text-[var(--ql-text-muted)]">Convergence Δ</div><div className="text-[18px] font-semibold mt-0.5">{mcResult.convergenceHalfDiffPct.toFixed(2)}%</div></div>
            </div>
            <div className="ql-surface rounded-[8px] p-2">
              <EChartBox option={mcChartOpt} height={320} />
            </div>
          </>
        )}
      </div>
    );
  }

  // Factor analysis
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Factor Analysis & Attribution</h1>
        <p className="text-[13px] text-[var(--ql-text-secondary)]">
          Single-factor market regression and cash/exposure breakdown. Multi-factor attribution (SMB, HML, MOM, RMW, CMA) requires importing authorized Kenneth French factor series (≤ 2016-12-14).
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px] tabular-nums">
        <div className="ql-surface rounded-[8px] p-4 space-y-1">
          <div className="text-[12px] text-[var(--ql-text-muted)]">Market Beta ({activeRun.strategySnapshot.benchmarkSymbol})</div>
          <div className="text-[24px] font-semibold">{fmtRatio(activeRun.metrics.beta, 3)}</div>
          <div className="text-[12px] text-[var(--ql-text-secondary)]">Correlation: {fmtRatio(activeRun.metrics.correlation, 3)}</div>
        </div>
        <div className="ql-surface rounded-[8px] p-4 space-y-1">
          <div className="text-[12px] text-[var(--ql-text-muted)]">Annualized CAPM Alpha</div>
          <div className={`text-[24px] font-semibold ${fmtDeltaColor(activeRun.metrics.alpha)}`}>{fmtPct(activeRun.metrics.alpha, 2, true)}</div>
          <div className="text-[12px] text-[var(--ql-text-secondary)]">Assumes Rf = 0%</div>
        </div>
        <div className="ql-surface rounded-[8px] p-4 space-y-1">
          <div className="text-[12px] text-[var(--ql-text-muted)]">Average Market Exposure</div>
          <div className="text-[24px] font-semibold">{fmtPct(activeRun.metrics.avgExposure, 1)}</div>
          <div className="text-[12px] text-[var(--ql-text-secondary)]">Cash drag/buffer: {fmtPct(1 - activeRun.metrics.avgExposure, 1)}</div>
        </div>
      </div>
    </div>
  );
}
