/**
 * Consistent financial formatting helpers distinguishing:
 * +2.10 pp, +2.10%, $2,100, and 2.10×
 */

export function fmtCurrency(
  value: number | null | undefined,
  opts?: { compact?: boolean; decimals?: number; signed?: boolean }
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const compact = opts?.compact ?? false;
  const decimals = opts?.decimals ?? (compact ? 2 : Math.abs(value) >= 10000 ? 0 : 2);
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : opts?.signed && value > 0 ? '+' : '';

  if (compact) {
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(decimals)}B`;
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(decimals)}M`;
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(decimals)}K`;
  }

  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function fmtPct(
  decimal: number | null | undefined,
  decimals = 2,
  signed = false
): string {
  if (decimal === null || decimal === undefined || !Number.isFinite(decimal)) return '—';
  const pct = decimal * 100;
  const sign = pct < 0 ? '−' : signed && pct > 0 ? '+' : '';
  return `${sign}${Math.abs(pct).toFixed(decimals)}%`;
}

export function fmtPp(
  ppValue: number | null | undefined,
  decimals = 2,
  signed = true
): string {
  if (ppValue === null || ppValue === undefined || !Number.isFinite(ppValue)) return '—';
  const sign = ppValue < 0 ? '−' : signed && ppValue > 0 ? '+' : '';
  return `${sign}${Math.abs(ppValue).toFixed(decimals)} pp`;
}

export function fmtRatio(
  value: number | null | undefined,
  decimals = 2,
  suffix = ''
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const sign = value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(decimals)}${suffix}`;
}

export function fmtMultiple(value: number | null | undefined, decimals = 2): string {
  return fmtRatio(value, decimals, '×');
}

export function fmtInt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return Math.round(value).toLocaleString('en-US');
}

export function fmtShares(value: number | null | undefined, fractional = true): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (!fractional || Math.abs(value - Math.round(value)) < 1e-6) {
    return Math.round(value).toLocaleString('en-US');
  }
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export function fmtBps(bps: number | null | undefined, decimals = 1): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return '—';
  return `${bps.toFixed(decimals)} bp`;
}

export function fmtDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso.slice(0, 10);
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  } catch {
    return iso;
  }
}

export function fmtDeltaColor(value: number | null | undefined, invert = false): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value === 0) {
    return 'text-[var(--ql-text-secondary)]';
  }
  const positive = invert ? value < 0 : value > 0;
  return positive ? 'text-[var(--ql-positive)]' : 'text-[var(--ql-negative)]';
}

export function fmtSignedText(value: number | null | undefined, formatter: (v: number) => string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return formatter(value);
}
