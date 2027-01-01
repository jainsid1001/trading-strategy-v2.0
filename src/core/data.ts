import * as XLSX from 'xlsx';
import { HISTORICAL_POOL_END, MAX_UPLOAD_BYTES, PROTECTED_POOL_START } from './constants';
import { makeId, syncHash } from './rng';
import { ohlcvBarSchema } from './schemas';
import type { Dataset, DatasetReadinessStatus, InstrumentData, OHLCVBar, WorkspaceId } from './types';

/**
 * Escapes cells starting with formula triggers (=, +, -, @, \t, \r) to prevent spreadsheet injection.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const needsPrefix = /^[=+\-@\t\r]/.test(raw);
  const safe = needsPrefix ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function generateCsvTemplate(): string {
  const header = 'date,symbol,open,high,low,close,volume,adj_close';
  const rows = [
    '2015-01-02,FIX_ETF_A,100.00,101.20,99.50,100.80,1250000,100.80',
    '2015-01-05,FIX_ETF_A,100.60,101.00,98.90,99.40,1420000,99.40',
    '2015-01-06,FIX_ETF_A,99.30,99.90,97.80,98.50,1610000,98.50',
    '2015-01-02,FIX_BENCH,200.00,201.50,199.10,200.90,95000000,200.90',
    '2015-01-05,FIX_BENCH,200.50,201.10,197.80,198.20,112000000,198.20',
    '2015-01-06,FIX_BENCH,198.00,199.00,196.20,196.90,120000000,196.90',
  ];
  return [header, ...rows].join('\n');
}

export interface ImportPreflightResult {
  valid: boolean;
  dataset: Dataset | null;
  rowCount: number;
  acceptedRows: number;
  rejectedBoundaryRows: number;
  errors: Array<{ row: number; message: string }>;
  warnings: string[];
  symbols: string[];
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseCsvToRows(text: string): Array<Record<string, string>> {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = cols[c] ?? '';
    }
    rows.push(obj);
  }
  return rows;
}

export function validateAndBuildDatasetFromRows(
  rawRows: Array<Record<string, unknown>>,
  opts: {
    name: string;
    workspace: WorkspaceId;
    provider?: string;
    source?: string;
    defaultSymbol?: string;
    rejectOutOfScope?: boolean;
  }
): ImportPreflightResult {
  const errors: Array<{ row: number; message: string }> = [];
  const warnings: string[] = [];
  const enforceBoundary = opts.workspace === 'research';
  const rejectOutOfScope = opts.rejectOutOfScope ?? true;

  const grouped = new Map<string, Map<string, OHLCVBar>>();
  let acceptedRows = 0;
  let rejectedBoundaryRows = 0;
  let duplicateCount = 0;

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const rowNum = i + 2;
    const dateRaw = String(r.date ?? r.Date ?? r.timestamp ?? '').trim().slice(0, 10);
    const symRaw = String(r.symbol ?? r.Symbol ?? r.ticker ?? opts.defaultSymbol ?? 'IMPORTED')
      .trim()
      .toUpperCase();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
      errors.push({ row: rowNum, message: `Invalid date "${dateRaw}" (expected YYYY-MM-DD).` });
      continue;
    }

    if (enforceBoundary && dateRaw >= PROTECTED_POOL_START) {
      rejectedBoundaryRows++;
      if (rejectOutOfScope && errors.length < 50) {
        errors.push({
          row: rowNum,
          message: `Date ${dateRaw} is in the protected period (${PROTECTED_POOL_START} onward). Rejected by historical boundary gate.`,
        });
      }
      continue;
    }

    const barCandidate: OHLCVBar = {
      date: dateRaw,
      open: Number(r.open ?? r.Open),
      high: Number(r.high ?? r.High),
      low: Number(r.low ?? r.Low),
      close: Number(r.close ?? r.Close),
      volume: Number(r.volume ?? r.Volume ?? 0),
    };
    const adj = r.adj_close ?? r.adjclose ?? r['Adj Close'];
    if (adj !== undefined && adj !== '' && Number.isFinite(Number(adj))) {
      barCandidate.adjClose = Number(adj);
    }

    const parsed = ohlcvBarSchema.safeParse(barCandidate);
    if (!parsed.success) {
      if (errors.length < 50) {
        errors.push({ row: rowNum, message: parsed.error.issues[0]?.message ?? 'Invalid OHLCV values.' });
      }
      continue;
    }

    let symMap = grouped.get(symRaw);
    if (!symMap) {
      symMap = new Map<string, OHLCVBar>();
      grouped.set(symRaw, symMap);
    }
    if (symMap.has(dateRaw)) {
      duplicateCount++;
      continue;
    }
    symMap.set(dateRaw, parsed.data);
    acceptedRows++;
  }

  if (duplicateCount > 0) {
    warnings.push(`Skipped ${duplicateCount} duplicate (symbol, date) row(s).`);
  }
  if (rejectedBoundaryRows > 0 && rejectOutOfScope) {
    return {
      valid: false,
      dataset: null,
      rowCount: rawRows.length,
      acceptedRows: 0,
      rejectedBoundaryRows,
      errors,
      warnings: [
        `Import rejected: ${rejectedBoundaryRows} row(s) fell on or after ${PROTECTED_POOL_START}. Prefilter files to ≤ ${HISTORICAL_POOL_END}.`,
      ],
      symbols: [],
    };
  }
  if (acceptedRows === 0) {
    return {
      valid: false,
      dataset: null,
      rowCount: rawRows.length,
      acceptedRows: 0,
      rejectedBoundaryRows,
      errors: errors.length > 0 ? errors : [{ row: 1, message: 'No valid OHLCV rows found.' }],
      warnings,
      symbols: [],
    };
  }

  const instruments: Record<string, InstrumentData> = {};
  let minDate = '9999-12-31';
  let maxDate = '0000-01-01';
  const fpParts: string[] = [];

  for (const [sym, map] of grouped.entries()) {
    const bars = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
    if (bars[0].date < minDate) minDate = bars[0].date;
    if (bars[bars.length - 1].date > maxDate) maxDate = bars[bars.length - 1].date;
    fpParts.push(`${sym}:${bars.length}:${bars[0].close}:${bars[bars.length - 1].close}`);
    instruments[sym] = {
      symbol: sym,
      name: sym,
      assetClass: 'equity',
      currency: 'USD',
      exchange: 'IMPORT',
      tradable: true,
      bars,
      splits: [],
      dividends: [],
    };
  }

  const readiness: DatasetReadinessStatus =
    errors.length > 0 ? 'limited' : warnings.length > 0 ? 'exploratory' : 'exploratory';

  warnings.push(
    'Imported dataset marked "Exploratory" until cross-checked against an independent price feed and official distribution records.'
  );

  const dataset: Dataset = {
    meta: {
      id: makeId('ds'),
      name: opts.name,
      workspace: opts.workspace,
      provider: opts.provider ?? 'Manual Import',
      source: opts.source ?? 'User file',
      retrievedAt: new Date().toISOString(),
      timezone: 'America/New_York',
      calendar: 'IMPORTED',
      currency: 'USD',
      adjustmentConvention: 'raw_with_actions',
      permittedUse: opts.workspace === 'practice' ? 'practice_only' : 'exploratory',
      snapshotVersion: 1,
      fingerprint: syncHash(fpParts.sort().join('|')),
      startDate: minDate,
      endDate: maxDate,
      symbolCount: Object.keys(instruments).length,
      barCount: acceptedRows,
      readiness,
      warnings,
      synthetic: false,
    },
    instruments,
  };

  return {
    valid: true,
    dataset,
    rowCount: rawRows.length,
    acceptedRows,
    rejectedBoundaryRows,
    errors,
    warnings,
    symbols: Object.keys(instruments).sort(),
  };
}

export async function parseUploadedMarketFile(
  file: File,
  workspace: WorkspaceId
): Promise<ImportPreflightResult> {
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      dataset: null,
      rowCount: 0,
      acceptedRows: 0,
      rejectedBoundaryRows: 0,
      errors: [{ row: 0, message: `File exceeds ${(MAX_UPLOAD_BYTES / 1024 / 1024).toFixed(0)} MB safety limit.` }],
      warnings: [],
      symbols: [],
    };
  }

  const lower = file.name.toLowerCase();
  const baseName = file.name.replace(/\.[^.]+$/, '');
  const defaultSym = baseName.toUpperCase().replace(/[^A-Z0-9._-]/g, '').slice(0, 12) || 'IMPORTED';

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = await file.text();
    const rows = parseCsvToRows(text);
    return validateAndBuildDatasetFromRows(rows, { name: baseName, workspace, source: file.name, defaultSymbol: defaultSym });
  }

  if (lower.endsWith('.json')) {
    const text = await file.text();
    const json = JSON.parse(text);
    let rows: Array<Record<string, unknown>> = [];
    if (Array.isArray(json)) {
      rows = json;
    } else if (json && Array.isArray(json.date)) {
      // Column-oriented JSON
      const len = json.date.length;
      for (let i = 0; i < len; i++) {
        const obj: Record<string, unknown> = {};
        for (const k of Object.keys(json)) obj[k] = json[k][i];
        rows.push(obj);
      }
    }
    return validateAndBuildDatasetFromRows(rows, { name: baseName, workspace, source: file.name, defaultSymbol: defaultSym });
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheet = wb.SheetNames[0];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet]);
    return validateAndBuildDatasetFromRows(rows, { name: baseName, workspace, source: file.name, defaultSymbol: defaultSym });
  }

  return {
    valid: false,
    dataset: null,
    rowCount: 0,
    acceptedRows: 0,
    rejectedBoundaryRows: 0,
    errors: [{ row: 0, message: 'Unsupported file extension. Supported: .csv, .json, .xlsx.' }],
    warnings: [],
    symbols: [],
  };
}
