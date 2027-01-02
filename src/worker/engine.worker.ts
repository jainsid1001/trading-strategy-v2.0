import { runDiscoverySimulation, type DiscoveryConfig } from '../core/discovery';
import { runBacktest } from '../core/engine';
import type { PitMembershipFile } from '../core/membership';
import { runBoundedGridSearch, runMonteCarlo, runStressSuite } from '../core/research';
import type {
  BacktestRun,
  Dataset,
  EngineCheckResult,
  ForwardTestRecord,
  MonteCarloConfig,
  ResearchBudgets,
  ResearchLedgerEntry,
  RunType,
  StrategyDefinition,
} from '../core/types';

export type WorkerRequest =
  | {
      id: string;
      kind: 'backtest';
      strategy: StrategyDefinition;
      dataset: Dataset;
      runType?: RunType;
      parentRunId?: string | null;
      runName?: string;
      pitMembership?: PitMembershipFile;
    }
  | {
      id: string;
      kind: 'stress';
      strategy: StrategyDefinition;
      dataset: Dataset;
      baseRun: BacktestRun;
    }
  | {
      id: string;
      kind: 'grid';
      strategy: StrategyDefinition;
      dataset: Dataset;
      baseRun: BacktestRun;
      holdingsValues: number[];
      lookbackValues: number[];
    }
  | {
      id: string;
      kind: 'montecarlo';
      run: BacktestRun;
      config: MonteCarloConfig;
    }
  | {
      id: string;
      kind: 'discovery';
      baseStrategy: StrategyDefinition;
      dataset: Dataset;
      config: DiscoveryConfig;
      pitMembership?: PitMembershipFile;
      engineChecks?: EngineCheckResult[] | null;
      ledger?: ResearchLedgerEntry[];
      budgets?: ResearchBudgets;
      forwardTests?: ForwardTestRecord[];
    }
  | {
      id: string;
      kind: 'cancel';
    };

export type WorkerResponse =
  | { id: string; kind: 'progress'; pct: number; stage: string }
  | { id: string; kind: 'result'; data: unknown }
  | { id: string; kind: 'error'; message: string; cancelled?: boolean };

const cancelledIds = new Set<string>();

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.kind === 'cancel') {
    cancelledIds.add(msg.id);
    return;
  }

  const shouldCancel = () => cancelledIds.has(msg.id);
  const post = (res: WorkerResponse) => self.postMessage(res);

  try {
    if (msg.kind === 'backtest') {
      const result = runBacktest(msg.strategy, msg.dataset, {
        runType: msg.runType,
        parentRunId: msg.parentRunId,
        runName: msg.runName,
        pitMembership: msg.pitMembership,
        onProgress: (pct, stage) => post({ id: msg.id, kind: 'progress', pct, stage }),
        shouldCancel,
      });
      post({ id: msg.id, kind: 'result', data: result });
    } else if (msg.kind === 'stress') {
      post({ id: msg.id, kind: 'progress', pct: 15, stage: 'Running cost and delay stress scenarios' });
      const result = runStressSuite(msg.strategy, msg.dataset, msg.baseRun);
      post({ id: msg.id, kind: 'result', data: result });
    } else if (msg.kind === 'grid') {
      post({ id: msg.id, kind: 'progress', pct: 15, stage: 'Evaluating bounded parameter grid' });
      const result = runBoundedGridSearch(
        msg.strategy,
        msg.dataset,
        msg.baseRun,
        msg.holdingsValues,
        msg.lookbackValues
      );
      post({ id: msg.id, kind: 'result', data: result });
    } else if (msg.kind === 'montecarlo') {
      const result = runMonteCarlo(
        msg.run,
        msg.config,
        (pct) => post({ id: msg.id, kind: 'progress', pct, stage: 'Simulating paired bootstrap paths' }),
        shouldCancel
      );
      post({ id: msg.id, kind: 'result', data: result });
    } else if (msg.kind === 'discovery') {
      const result = runDiscoverySimulation(msg.baseStrategy, msg.dataset, msg.config, {
        pitMembership: msg.pitMembership,
        engineChecks: msg.engineChecks,
        ledger: msg.ledger,
        budgets: msg.budgets,
        forwardTests: msg.forwardTests,
        onProgress: (pct, stage) => post({ id: msg.id, kind: 'progress', pct, stage }),
        shouldCancel,
      });
      post({ id: msg.id, kind: 'result', data: result });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Worker calculation failed';
    post({ id: msg.id, kind: 'error', message, cancelled: message === 'CANCELLED' });
  } finally {
    cancelledIds.delete(msg.id);
  }
};
