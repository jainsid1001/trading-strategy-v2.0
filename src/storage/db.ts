import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_RESEARCH_BUDGETS, DEFAULT_SETTINGS, LAYOUT_PRESETS } from '../core/constants';
import { canonicalJson, syncHash } from '../core/rng';
import { backupEnvelopeSchema } from '../core/schemas';
import type {
  AppSettings,
  BacktestRun,
  Dataset,
  ForwardTestRecord,
  LayoutPreset,
  ResearchBudgets,
  ResearchLedgerEntry,
  StrategyDefinition,
  WorkspaceId,
} from '../core/types';

const DB_NAME = 'quantlab_workstation_db';
const DB_VERSION = 1;

interface QuantlabDB extends DBSchema {
  datasets: { key: string; value: Dataset };
  strategies: { key: string; value: StrategyDefinition };
  runs: { key: string; value: BacktestRun };
  drafts: { key: string; value: { id: string; strategy: StrategyDefinition; englishDraft: string; updatedAt: string } };
  ledger: { key: string; value: ResearchLedgerEntry };
  forwardTests: { key: string; value: ForwardTestRecord };
  layouts: { key: string; value: LayoutPreset };
  kv: { key: string; value: { key: string; value: unknown } };
}

let dbPromise: Promise<IDBPDatabase<QuantlabDB>> | null = null;
const memoryFallback = new Map<string, Map<string, unknown>>();

function getMemStore(name: string): Map<string, unknown> {
  let s = memoryFallback.get(name);
  if (!s) {
    s = new Map();
    memoryFallback.set(name, s);
  }
  return s;
}

export async function getDb(): Promise<IDBPDatabase<QuantlabDB> | null> {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB<QuantlabDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('datasets')) db.createObjectStore('datasets', { keyPath: 'meta.id' });
        if (!db.objectStoreNames.contains('strategies')) db.createObjectStore('strategies', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('runs')) db.createObjectStore('runs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('ledger')) db.createObjectStore('ledger', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('forwardTests')) db.createObjectStore('forwardTests', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('layouts')) db.createObjectStore('layouts', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
      },
    });
  }
  try {
    return await dbPromise;
  } catch {
    return null;
  }
}

export function broadcastChange(entity: string): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('quantlab_sync');
      ch.postMessage({ entity, ts: Date.now() });
      ch.close();
    }
  } catch {
    // ignore in restricted environments
  }
}

export async function getStorageEstimate(): Promise<{ usageBytes: number; quotaBytes: number } | null> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      return { usageBytes: est.usage ?? 0, quotaBytes: est.quota ?? 0 };
    }
  } catch {
    // ignore
  }
  return null;
}

export async function putDataset(ds: Dataset): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('datasets').set(ds.meta.id, ds);
    return;
  }
  await db.put('datasets', ds);
  broadcastChange('datasets');
}

export async function getAllDatasets(): Promise<Dataset[]> {
  const db = await getDb();
  if (!db) return Array.from(getMemStore('datasets').values()) as Dataset[];
  return db.getAll('datasets');
}

export async function deleteDataset(id: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('datasets').delete(id);
    return;
  }
  await db.delete('datasets', id);
  broadcastChange('datasets');
}

export async function putStrategy(s: StrategyDefinition): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('strategies').set(s.id, s);
    return;
  }
  await db.put('strategies', s);
  broadcastChange('strategies');
}

export async function getAllStrategies(): Promise<StrategyDefinition[]> {
  const db = await getDb();
  if (!db) return Array.from(getMemStore('strategies').values()) as StrategyDefinition[];
  return db.getAll('strategies');
}

export async function deleteStrategy(id: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('strategies').delete(id);
    return;
  }
  await db.delete('strategies', id);
  broadcastChange('strategies');
}

export async function putRun(run: BacktestRun): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('runs').set(run.id, run);
    return;
  }
  await db.put('runs', run);
  broadcastChange('runs');
}

export async function getAllRuns(): Promise<BacktestRun[]> {
  const db = await getDb();
  const list = db ? await db.getAll('runs') : (Array.from(getMemStore('runs').values()) as BacktestRun[]);
  return list.sort((a, b) => b.provenance.createdAt.localeCompare(a.provenance.createdAt));
}

export async function deleteRun(id: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('runs').delete(id);
    return;
  }
  await db.delete('runs', id);
  broadcastChange('runs');
}

export async function putDraft(id: string, strategy: StrategyDefinition, englishDraft: string): Promise<void> {
  const record = { id, strategy, englishDraft, updatedAt: new Date().toISOString() };
  const db = await getDb();
  if (!db) {
    getMemStore('drafts').set(id, record);
    return;
  }
  await db.put('drafts', record);
}

export async function getDraft(id: string): Promise<{ strategy: StrategyDefinition; englishDraft: string; updatedAt: string } | null> {
  const db = await getDb();
  if (!db) return (getMemStore('drafts').get(id) as { strategy: StrategyDefinition; englishDraft: string; updatedAt: string }) ?? null;
  const r = await db.get('drafts', id);
  return r ?? null;
}

export async function deleteDraft(id: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('drafts').delete(id);
    return;
  }
  await db.delete('drafts', id);
}

export async function putLedgerEntry(entry: ResearchLedgerEntry): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('ledger').set(entry.id, entry);
    return;
  }
  await db.put('ledger', entry);
  broadcastChange('ledger');
}

export async function getAllLedgerEntries(): Promise<ResearchLedgerEntry[]> {
  const db = await getDb();
  const list = db ? await db.getAll('ledger') : (Array.from(getMemStore('ledger').values()) as ResearchLedgerEntry[]);
  return list.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function putForwardTest(ft: ForwardTestRecord): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('forwardTests').set(ft.id, ft);
    return;
  }
  await db.put('forwardTests', ft);
  broadcastChange('forwardTests');
}

export async function getAllForwardTests(): Promise<ForwardTestRecord[]> {
  const db = await getDb();
  if (!db) return Array.from(getMemStore('forwardTests').values()) as ForwardTestRecord[];
  return db.getAll('forwardTests');
}

export async function putLayout(preset: LayoutPreset): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('layouts').set(preset.id, preset);
    return;
  }
  await db.put('layouts', preset);
}

export async function getAllLayouts(): Promise<LayoutPreset[]> {
  const db = await getDb();
  const saved = db ? await db.getAll('layouts') : (Array.from(getMemStore('layouts').values()) as LayoutPreset[]);
  const map = new Map<string, LayoutPreset>();
  for (const p of LAYOUT_PRESETS) map.set(p.id, p);
  for (const s of saved) map.set(s.id, s);
  return Array.from(map.values());
}

export async function getKv<T>(key: string, fallback: T): Promise<T> {
  const db = await getDb();
  if (!db) return (getMemStore('kv').get(key) as T | undefined) ?? fallback;
  const r = await db.get('kv', key);
  return r ? (r.value as T) : fallback;
}

export async function setKv(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  if (!db) {
    getMemStore('kv').set(key, value);
    return;
  }
  await db.put('kv', { key, value });
}

export async function loadSettings(): Promise<AppSettings> {
  const s = await getKv<Partial<AppSettings>>('settings', {});
  return { ...DEFAULT_SETTINGS, ...s };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await setKv('settings', settings);
}

export async function loadBudgets(): Promise<ResearchBudgets> {
  return getKv<ResearchBudgets>('budgets', DEFAULT_RESEARCH_BUDGETS);
}

export async function saveBudgets(budgets: ResearchBudgets): Promise<void> {
  await setKv('budgets', budgets);
}

export async function loadLastWorkspace(): Promise<WorkspaceId> {
  const ws = await getKv<WorkspaceId>('lastWorkspace', 'research');
  return ws === 'locked' ? 'research' : ws;
}

export async function saveLastWorkspace(ws: WorkspaceId): Promise<void> {
  if (ws !== 'locked') await setKv('lastWorkspace', ws);
}

/**
 * Portable versioned backup with integrity checksum (no credentials stored).
 */
export async function exportFullBackupJson(): Promise<string> {
  const payload = {
    strategies: await getAllStrategies(),
    runs: await getAllRuns(),
    datasets: await getAllDatasets(),
    ledger: await getAllLedgerEntries(),
    forwardTests: await getAllForwardTests(),
    budgets: await loadBudgets(),
    settings: await loadSettings(),
    layouts: await getAllLayouts(),
  };
  const checksum = syncHash(canonicalJson(payload));
  return JSON.stringify(
    {
      format: 'quantlab-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      checksum,
      payload,
    },
    null,
    2
  );
}

export interface BackupRestorePreview {
  valid: boolean;
  error?: string;
  exportedAt?: string;
  counts?: {
    strategies: number;
    runs: number;
    datasets: number;
    ledger: number;
    forwardTests: number;
  };
  parsed?: ReturnType<typeof backupEnvelopeSchema.parse>;
}

export function previewBackupJson(rawText: string): BackupRestorePreview {
  try {
    const json = JSON.parse(rawText);
    const parsed = backupEnvelopeSchema.safeParse(json);
    if (!parsed.success) {
      return { valid: false, error: 'Backup file schema is invalid or incompatible.' };
    }
    const recomputed = syncHash(canonicalJson(parsed.data.payload));
    if (recomputed !== parsed.data.checksum) {
      return {
        valid: false,
        error: `Checksum mismatch (expected ${parsed.data.checksum}, computed ${recomputed}). Backup may be corrupted or modified. Existing records left untouched.`,
      };
    }
    return {
      valid: true,
      exportedAt: parsed.data.exportedAt,
      counts: {
        strategies: parsed.data.payload.strategies.length,
        runs: parsed.data.payload.runs.length,
        datasets: parsed.data.payload.datasets.length,
        ledger: parsed.data.payload.ledger.length,
        forwardTests: parsed.data.payload.forwardTests.length,
      },
      parsed: parsed.data,
    };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Unable to parse JSON backup.' };
  }
}

export async function applyBackupRestore(
  preview: BackupRestorePreview,
  mode: 'merge' | 'replace'
): Promise<void> {
  if (!preview.valid || !preview.parsed) {
    throw new Error('Cannot restore an invalid backup.');
  }
  const db = await getDb();
  const p = preview.parsed.payload;
  if (!db) return;

  const tx = db.transaction(
    ['strategies', 'runs', 'datasets', 'ledger', 'forwardTests', 'layouts', 'kv'],
    'readwrite'
  );
  if (mode === 'replace') {
    await Promise.all([
      tx.objectStore('strategies').clear(),
      tx.objectStore('runs').clear(),
      tx.objectStore('datasets').clear(),
      tx.objectStore('ledger').clear(),
      tx.objectStore('forwardTests').clear(),
      tx.objectStore('layouts').clear(),
    ]);
  }
  for (const s of p.strategies) await tx.objectStore('strategies').put(s);
  for (const r of p.runs) await tx.objectStore('runs').put(r);
  for (const d of p.datasets) await tx.objectStore('datasets').put(d);
  for (const l of p.ledger) await tx.objectStore('ledger').put(l);
  for (const f of p.forwardTests) await tx.objectStore('forwardTests').put(f);
  if (p.layouts) for (const lay of p.layouts) await tx.objectStore('layouts').put(lay);
  if (p.budgets) await tx.objectStore('kv').put({ key: 'budgets', value: p.budgets });
  if (p.settings) await tx.objectStore('kv').put({ key: 'settings', value: p.settings });
  await tx.done;
  broadcastChange('restore');
}
