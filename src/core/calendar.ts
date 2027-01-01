import type { ScheduleAnchor, ScheduleFrequency } from './types';

/**
 * Generates deterministic weekday dates excluding major US equity market holidays
 * (simplified fixed + observed holidays for synthetic calendar).
 */
export function isSyntheticUsHoliday(_year: number, month: number, day: number, dow: number): boolean {
  // month is 1..12, dow is 0(Sun)..6(Sat)
  // New Year's Day (Jan 1, observed)
  if (month === 1 && day === 1) return true;
  if (month === 1 && day === 2 && dow === 1) return true;
  if (month === 12 && day === 31 && dow === 5) return true;
  // MLK Day: 3rd Monday of Jan
  if (month === 1 && dow === 1 && day >= 15 && day <= 21) return true;
  // Presidents' Day: 3rd Monday of Feb
  if (month === 2 && dow === 1 && day >= 15 && day <= 21) return true;
  // Memorial Day: last Monday of May
  if (month === 5 && dow === 1 && day >= 25) return true;
  // Independence Day (Jul 4, observed)
  if (month === 7 && day === 4) return true;
  if (month === 7 && day === 3 && dow === 5) return true;
  if (month === 7 && day === 5 && dow === 1) return true;
  // Labor Day: 1st Monday of Sep
  if (month === 9 && dow === 1 && day <= 7) return true;
  // Thanksgiving: 4th Thursday of Nov
  if (month === 11 && dow === 4 && day >= 22 && day <= 28) return true;
  // Christmas (Dec 25, observed)
  if (month === 12 && day === 25) return true;
  if (month === 12 && day === 24 && dow === 5) return true;
  if (month === 12 && day === 26 && dow === 1) return true;
  return false;
}

export function generateTradingDates(startIso: string, endIso: string): string[] {
  const dates: string[] = [];
  const start = new Date(startIso + 'T00:00:00Z');
  const end = new Date(endIso + 'T00:00:00Z');
  const cur = new Date(start.getTime());

  while (cur <= end) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      const y = cur.getUTCFullYear();
      const m = cur.getUTCMonth() + 1;
      const d = cur.getUTCDate();
      if (!isSyntheticUsHoliday(y, m, d, dow)) {
        dates.push(
          `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
        );
      }
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export function getDayOfWeek(iso: string): number {
  return new Date(iso + 'T00:00:00Z').getUTCDay();
}

export function daysBetween(startIso: string, endIso: string): number {
  const a = Date.parse(startIso + 'T00:00:00Z');
  const b = Date.parse(endIso + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}

export function yearsBetween(startIso: string, endIso: string): number {
  return daysBetween(startIso, endIso) / 365.25;
}

export function addMonthsIso(iso: string, months: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  const targetDay = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDayOfMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(targetDay, lastDayOfMonth));
  return d.toISOString().slice(0, 10);
}

function getIsoWeekKey(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z');
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getPeriodKey(iso: string, freq: ScheduleFrequency): string {
  const y = iso.slice(0, 4);
  const m = Number(iso.slice(5, 7));
  switch (freq) {
    case 'daily':
      return iso;
    case 'weekly':
      return getIsoWeekKey(iso);
    case 'biweekly': {
      const d = new Date(iso + 'T00:00:00Z');
      const epochWeeks = Math.floor((d.getTime() / 86400000 + 3) / 7);
      return `BW-${Math.floor(epochWeeks / 2)}`;
    }
    case 'monthly':
      return `${y}-${String(m).padStart(2, '0')}`;
    case 'bimonthly':
      return `${y}-BM${Math.floor((m - 1) / 2)}`;
    case 'quarterly':
      return `${y}-Q${Math.floor((m - 1) / 3) + 1}`;
    case 'semiannual':
      return `${y}-H${m <= 6 ? 1 : 2}`;
    case 'annual':
      return y;
  }
}

/**
 * Computes the set of decision (signal) dates on a sorted trading calendar.
 */
export function computeScheduleDates(
  dates: string[],
  frequency: ScheduleFrequency,
  anchor: ScheduleAnchor,
  offsetDays = 0
): Set<string> {
  const result = new Set<string>();
  if (dates.length === 0) return result;
  if (frequency === 'daily') {
    for (const d of dates) result.add(d);
    return result;
  }

  // Group dates by period key
  const buckets = new Map<string, string[]>();
  for (const d of dates) {
    const key = getPeriodKey(d, frequency);
    let arr = buckets.get(key);
    if (!arr) {
      arr = [];
      buckets.set(key, arr);
    }
    arr.push(d);
  }

  for (const bucket of buckets.values()) {
    let idx = bucket.length - 1;
    if (anchor === 'first_trading_day') {
      idx = Math.min(Math.max(0, offsetDays), bucket.length - 1);
    } else if (anchor === 'last_trading_day') {
      idx = Math.max(0, bucket.length - 1 - Math.max(0, offsetDays));
    } else if (anchor === 'monday') {
      const found = bucket.findIndex((d) => getDayOfWeek(d) === 1);
      idx = found >= 0 ? found : 0;
    } else if (anchor === 'friday') {
      let found = -1;
      for (let i = bucket.length - 1; i >= 0; i--) {
        if (getDayOfWeek(bucket[i]) === 5) {
          found = i;
          break;
        }
      }
      idx = found >= 0 ? found : bucket.length - 1;
    } else if (anchor === 'offset') {
      idx = Math.min(Math.max(0, offsetDays), bucket.length - 1);
    }
    result.add(bucket[idx]);
  }
  return result;
}
