import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Download, Search } from 'lucide-react';
import { escapeCsvCell } from '../core/data';
import { downloadText } from '../core/export';

export interface ColumnDef<T> {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  width?: string;
  sortValue?: (row: T) => string | number | null | undefined;
  render: (row: T) => React.ReactNode;
  csvValue?: (row: T) => string | number | null | undefined;
  mono?: boolean;
}

interface DataTableProps<T> {
  rows: T[];
  columns: ColumnDef<T>[];
  rowKey: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  selectedKey?: string | null;
  searchable?: boolean;
  searchPlaceholder?: string;
  exportFilename?: string;
  pageSize?: number;
  maxHeight?: string;
  emptyMessage?: string;
  compact?: boolean;
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  selectedKey,
  searchable = false,
  searchPlaceholder = 'Filter rows...',
  exportFilename,
  pageSize = 100,
  maxHeight = '480px',
  emptyMessage = 'No records available.',
  compact = false,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(0);
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      columns.some((col) => {
        const v = col.csvValue ? col.csvValue(row) : col.sortValue ? col.sortValue(row) : '';
        return String(v ?? '').toLowerCase().includes(q);
      })
    );
  }, [rows, columns, query]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return filtered;
    const copy = [...filtered];
    copy.sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
      else cmp = String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filtered, columns, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const visible = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const buildCsv = () => {
    const header = columns.map((c) => escapeCsvCell(c.label)).join(',');
    const body = sorted.map((r) =>
      columns.map((c) => escapeCsvCell(c.csvValue ? c.csvValue(r) : c.sortValue ? c.sortValue(r) : '')).join(',')
    );
    return [header, ...body].join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildCsv());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const pad = compact ? 'px-2.5 py-1.5 text-[12px]' : 'px-3 py-2 text-[13px]';

  return (
    <div className="w-full">
      {(searchable || exportFilename) && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
          {searchable ? (
            <div className="relative w-64 max-w-full">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ql-text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="ql-input w-full pl-8"
              />
            </div>
          ) : (
            <div />
          )}
          <div className="flex items-center gap-2 text-xs text-[var(--ql-text-muted)]">
            <span className="tabular-nums">{sorted.length.toLocaleString('en-US')} rows</span>
            <button type="button" onClick={handleCopy} className="ql-btn ql-btn-xs ql-btn-ghost">
              <Copy className="w-3 h-3" />
              {copied ? 'Copied' : 'Copy'}
            </button>
            {exportFilename && (
              <button
                type="button"
                onClick={() => downloadText(buildCsv(), exportFilename, 'text/csv;charset=utf-8')}
                className="ql-btn ql-btn-xs ql-btn-ghost"
              >
                <Download className="w-3 h-3" />
                CSV
              </button>
            )}
          </div>
        </div>
      )}

      <div
        className="w-full overflow-auto border border-[var(--ql-border)] rounded-[8px] bg-[var(--ql-surface)] shadow-[var(--ql-shadow-sm)]"
        style={{ maxHeight }}
      >
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-[var(--ql-sidebar)] border-b border-[var(--ql-border)]">
            <tr>
              {columns.map((col) => {
                const alignCls =
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                const canSort = Boolean(col.sortValue);
                return (
                  <th
                    key={col.key}
                    style={{ width: col.width }}
                    className={`${pad} text-[11px] font-medium text-[var(--ql-text-muted)] whitespace-nowrap select-none ${alignCls}`}
                  >
                    {canSort ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-[var(--ql-text)] ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        {sortKey === col.key &&
                          (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-8 text-center text-sm text-[var(--ql-text-muted)]">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              visible.map((row, idx) => {
                const k = rowKey(row, safePage * pageSize + idx);
                const isSelected = selectedKey === k;
                return (
                  <tr
                    key={k}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`border-b border-[var(--ql-border-subtle)] last:border-b-0 transition-colors ${
                      onRowClick ? 'cursor-pointer hover:bg-[var(--ql-raised)]' : ''
                    } ${isSelected ? 'bg-[var(--ql-accent-soft)]' : ''}`}
                  >
                    {columns.map((col) => {
                      const alignCls =
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                      return (
                        <td
                          key={col.key}
                          className={`${pad} ${alignCls} ${col.mono ? 'font-mono-id whitespace-nowrap' : 'tabular-nums'} align-middle`}
                        >
                          {col.render(row)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-xs text-[var(--ql-text-secondary)]">
          <span className="tabular-nums">
            Page {safePage + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="ql-btn ql-btn-xs"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="ql-btn ql-btn-xs"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
