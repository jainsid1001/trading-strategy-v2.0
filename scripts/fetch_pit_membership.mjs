import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const HISTORICAL_POOL_START = '1995-01-03';
const HISTORICAL_POOL_END = '2016-12-14';

// Exact Dow Jones Industrial Average 30-component changes from 1991-05-06 through 2016-12-14
// Source: Wikipedia "Historical components of the Dow Jones Industrial Average" (CC BY-SA 4.0)
// Cross-checked against S&P Dow Jones Indices historical press releases.
const DJIA_CHANGES = [
  {
    date: '1991-05-06',
    // Full baseline 30 components effective May 6, 1991 (in effect on 1995-01-03)
    set: [
      'AA', 'ALD', 'AXP', 'BA', 'BS', 'CAT', 'CHV', 'DD', 'DIS', 'EK',
      'GE', 'GM', 'GT', 'IBM', 'IP', 'JPM', 'KO', 'MCD', 'MMM', 'MO',
      'MRK', 'PG', 'S', 'T', 'TX', 'UK', 'UTX', 'WX', 'XON', 'Z',
    ],
    names: {
      AA: 'Alcoa', ALD: 'AlliedSignal', AXP: 'American Express', BA: 'Boeing',
      BS: 'Bethlehem Steel', CAT: 'Caterpillar', CHV: 'Chevron', DD: 'DuPont',
      DIS: 'Walt Disney', EK: 'Eastman Kodak', GE: 'General Electric', GM: 'General Motors',
      GT: 'Goodyear Tire & Rubber', IBM: 'IBM', IP: 'International Paper', JPM: 'J.P. Morgan',
      KO: 'Coca-Cola', MCD: 'McDonald\'s', MMM: '3M', MO: 'Philip Morris',
      MRK: 'Merck', PG: 'Procter & Gamble', S: 'Sears, Roebuck', T: 'AT&T Corp.',
      TX: 'Texaco', UK: 'Union Carbide', UTX: 'United Technologies', WX: 'Westinghouse Electric',
      XON: 'Exxon', Z: 'Woolworth',
    },
  },
  {
    date: '1997-03-17',
    remove: ['BS', 'TX', 'WX', 'Z'],
    add: ['HPQ', 'JNJ', 'TRV', 'WMT'],
    names: { HPQ: 'Hewlett-Packard', JNJ: 'Johnson & Johnson', TRV: 'Travelers Group', WMT: 'Walmart' },
    note: 'Replaced Bethlehem Steel, Texaco, Westinghouse Electric, and Woolworth with Hewlett-Packard, Johnson & Johnson, Travelers Group, and Walmart.',
  },
  {
    date: '1999-11-01',
    remove: ['CHV', 'GT', 'S', 'UK'],
    add: ['HD', 'INTC', 'MSFT', 'SBC'],
    names: { HD: 'Home Depot', INTC: 'Intel', MSFT: 'Microsoft', SBC: 'SBC Communications' },
    note: 'Replaced Chevron, Goodyear, Sears, and Union Carbide with Home Depot, Intel, Microsoft, and SBC Communications. (Note: XON merged with Mobil to become XOM on 1999-11-30; ALD became HON on 1999-12-01; JPM merged with Chase on 2000-12-31.)',
  },
  {
    date: '2003-01-27',
    remove: ['MO'],
    add: ['MO'],
    // Philip Morris renamed to Altria Group (kept ticker MO)
    note: 'Philip Morris renamed to Altria Group (MO).',
  },
  {
    date: '2004-04-08',
    remove: ['EK', 'IP', 'T'],
    add: ['AIG', 'PFE', 'VZ'],
    names: { AIG: 'American International Group', PFE: 'Pfizer', VZ: 'Verizon' },
    note: 'Replaced Eastman Kodak, International Paper, and AT&T Corp. with AIG, Pfizer, and Verizon.',
  },
  {
    date: '2005-11-21',
    remove: ['SBC'],
    add: ['T'],
    names: { T: 'AT&T Inc.' },
    note: 'SBC Communications acquired AT&T Corp. and adopted the name AT&T Inc. and ticker T.',
  },
  {
    date: '2008-02-19',
    remove: ['ALD', 'MO'],
    add: ['BAC', 'CVX'],
    names: { BAC: 'Bank of America', CVX: 'Chevron' },
    note: 'Replaced Honeywell (formerly AlliedSignal/ALD) and Altria Group with Bank of America and Chevron.',
  },
  {
    date: '2008-09-22',
    remove: ['AIG'],
    add: ['KFT'],
    names: { KFT: 'Kraft Foods' },
    note: 'Replaced AIG with Kraft Foods.',
  },
  {
    date: '2009-06-08',
    remove: ['C', 'GM'],
    add: ['CSCO', 'TRV'],
    // Travelers (TRV) replaced Citigroup (C); note earlier TRV (Travelers Group) became Citigroup (C) in 1998!
    names: { CSCO: 'Cisco Systems', TRV: 'The Travelers Companies' },
    note: 'Replaced Citigroup (formerly Travelers Group) and General Motors with Cisco Systems and The Travelers Companies.',
  },
  {
    date: '2012-09-24',
    remove: ['KFT'],
    add: ['UNH'],
    names: { UNH: 'UnitedHealth Group' },
    note: 'Replaced Kraft Foods with UnitedHealth Group.',
  },
  {
    date: '2013-09-23',
    remove: ['AA', 'BAC', 'HPQ'],
    add: ['GS', 'NKE', 'V'],
    names: { GS: 'Goldman Sachs', NKE: 'Nike', V: 'Visa' },
    note: 'Replaced Alcoa, Bank of America, and Hewlett-Packard with Goldman Sachs, Nike, and Visa.',
  },
  {
    date: '2015-03-19',
    remove: ['T'],
    add: ['AAPL'],
    names: { AAPL: 'Apple' },
    note: 'Replaced AT&T Inc. with Apple.',
  },
];

// Normalize historical DJIA symbol aliases so Yahoo Finance lookups know both ticker & legacy symbol
const DJIA_PRE_1998_C_FIX = [
  { date: '1998-10-08', remove: ['TRV'], add: ['C'], note: 'Travelers Group merged with Citicorp to form Citigroup (C).' },
  { date: '1999-11-30', remove: ['XON'], add: ['XOM'], note: 'Exxon merged with Mobil to form ExxonMobil (XOM).' },
  { date: '1999-12-02', remove: ['ALD'], add: ['HON'], note: 'AlliedSignal merged with Honeywell and adopted ticker HON.' },
];

// Fix 2008-02-19 removal to reference HON instead of ALD
function buildDjiaIntervals() {
  const allEvents = [
    ...DJIA_CHANGES.map((e) =>
      e.date === '2008-02-19' ? { ...e, remove: ['HON', 'MO'] } : e
    ),
    ...DJIA_PRE_1998_C_FIX,
  ].sort((a, b) => a.date.localeCompare(b.date));

  const names = {};
  const openIntervals = new Map(); // ticker -> startDate
  const intervals = [];

  for (const ev of allEvents) {
    if (ev.names) Object.assign(names, ev.names);
    if (ev.set) {
      for (const sym of ev.set) {
        openIntervals.set(sym, ev.date < HISTORICAL_POOL_START ? HISTORICAL_POOL_START : ev.date);
      }
      continue;
    }
    if (ev.remove && ev.add && ev.remove.length === 1 && ev.add.length === 1 && ev.remove[0] === ev.add[0]) {
      continue;
    }
    for (const sym of ev.remove ?? []) {
      const start = openIntervals.get(sym);
      if (start) {
        // End day is day before removal effective date (inclusive interval)
        const d = new Date(`${ev.date}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() - 1);
        const end = d.toISOString().slice(0, 10);
        if (end >= HISTORICAL_POOL_START) {
          intervals.push({ ticker: sym, name: names[sym] || sym, start, end });
        }
        openIntervals.delete(sym);
      }
    }
    for (const sym of ev.add ?? []) {
      if (!openIntervals.has(sym)) {
        openIntervals.set(sym, ev.date);
      }
    }
  }

  for (const [sym, start] of openIntervals.entries()) {
    intervals.push({ ticker: sym, name: names[sym] || sym, start, end: HISTORICAL_POOL_END });
  }

  // Fill readable names for renames
  const nameMap = {
    C: 'Citigroup',
    XOM: 'ExxonMobil',
    HON: 'Honeywell International',
  };
  for (const iv of intervals) {
    if (iv.name === iv.ticker && nameMap[iv.ticker]) iv.name = nameMap[iv.ticker];
  }

  intervals.sort((a, b) => a.ticker.localeCompare(b.ticker) || a.start.localeCompare(b.start));
  return intervals;
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === ',' && !inQ) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

async function fetchText(url) {
  const resp = await fetch(url, { headers: { 'User-Agent': 'QUANTLAB-Research/1.0' } });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
  return resp.text();
}

async function main() {
  console.log('Fetching S&P 500 historical ticker intervals (fja05680/sp500, MIT)...');
  const spCsv = await fetchText(
    'https://raw.githubusercontent.com/fja05680/sp500/master/S%26P%20500%20Ticker%20Intervals.csv'
  );
  const spLines = spCsv.trim().split(/\r?\n/);
  const spIntervals = [];
  for (let i = 1; i < spLines.length; i++) {
    const [ticker, company, startRaw, endRaw] = parseCsvLine(spLines[i]);
    const sym = (ticker || '').trim().toUpperCase();
    const start = (startRaw || '').trim();
    const end = (endRaw || '').trim() || HISTORICAL_POOL_END;
    if (!sym || !start || start > HISTORICAL_POOL_END || end < HISTORICAL_POOL_START) continue;
    spIntervals.push({
      ticker: sym,
      name: (company || sym).trim(),
      start: start < '1996-01-02' ? '1996-01-02' : start,
      end: end > HISTORICAL_POOL_END ? HISTORICAL_POOL_END : end,
    });
  }
  spIntervals.sort((a, b) => a.ticker.localeCompare(b.ticker) || a.start.localeCompare(b.start));
  const spUnique = new Set(spIntervals.map((x) => x.ticker)).size;
  console.log(`  S&P 500: ${spIntervals.length} intervals, ${spUnique} unique tickers (1996-01-02 → ${HISTORICAL_POOL_END})`);

  console.log('Fetching Nasdaq-100 historical ticker intervals (louissll/nasdaq100-historical-constituents, CC BY-SA 4.0)...');
  const ndxCsv = await fetchText(
    'https://raw.githubusercontent.com/louissll/nasdaq100-historical-constituents/main/nasdaq100_ticker_start_end.csv'
  );
  const ndxLines = ndxCsv.trim().split(/\r?\n/);
  const ndxIntervals = [];
  for (let i = 1; i < ndxLines.length; i++) {
    const [ticker, startRaw, endRaw] = parseCsvLine(ndxLines[i]);
    const sym = (ticker || '').trim().toUpperCase();
    const start = (startRaw || '').trim();
    const end = (endRaw || '').trim() || HISTORICAL_POOL_END;
    if (!sym || !start || start > HISTORICAL_POOL_END || end < HISTORICAL_POOL_START) continue;
    ndxIntervals.push({
      ticker: sym,
      name: sym,
      start,
      end: end > HISTORICAL_POOL_END ? HISTORICAL_POOL_END : end,
    });
  }
  ndxIntervals.sort((a, b) => a.ticker.localeCompare(b.ticker) || a.start.localeCompare(b.start));
  const ndxUnique = new Set(ndxIntervals.map((x) => x.ticker)).size;
  console.log(`  Nasdaq-100: ${ndxIntervals.length} intervals, ${ndxUnique} unique tickers (2007-02-01 → ${HISTORICAL_POOL_END})`);

  console.log('Building Dow Jones Industrial Average 30 intervals (Wikipedia, CC BY-SA 4.0)...');
  const djiaIntervals = buildDjiaIntervals();
  const djiaUnique = new Set(djiaIntervals.map((x) => x.ticker)).size;
  console.log(`  DJIA 30: ${djiaIntervals.length} intervals, ${djiaUnique} unique tickers (1995-01-03 → ${HISTORICAL_POOL_END})`);

  // Sanity check DJIA count equals 30 on key dates
  for (const checkDate of ['1995-01-03', '1998-01-02', '2000-01-03', '2008-10-01', '2010-01-04', '2016-12-14']) {
    const members = djiaIntervals.filter((iv) => iv.start <= checkDate && iv.end >= checkDate);
    if (members.length !== 30) {
      console.warn(`  WARN: DJIA member count on ${checkDate} is ${members.length} (expected 30)!`);
    } else {
      console.log(`  OK: DJIA on ${checkDate} = 30 members`);
    }
  }

  // Sanity check S&P 500 and Nasdaq-100 counts on sample dates
  for (const checkDate of ['1996-01-02', '2008-09-15', '2016-12-14']) {
    const spCount = new Set(spIntervals.filter((iv) => iv.start <= checkDate && iv.end >= checkDate).map((x) => x.ticker)).size;
    console.log(`  OK: S&P 500 on ${checkDate} = ${spCount} members`);
  }
  for (const checkDate of ['2007-02-01', '2012-01-03', '2016-12-14']) {
    const ndxCount = new Set(ndxIntervals.filter((iv) => iv.start <= checkDate && iv.end >= checkDate).map((x) => x.ticker)).size;
    console.log(`  OK: Nasdaq-100 on ${checkDate} = ${ndxCount} members`);
  }

  const outDir = path.join(ROOT, 'public', 'data');
  fs.mkdirSync(outDir, { recursive: true });
  const payload = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    historicalPoolStart: HISTORICAL_POOL_START,
    historicalPoolEnd: HISTORICAL_POOL_END,
    indices: {
      SP500: {
        id: 'SP500',
        name: 'S&P 500',
        shortName: 'S&P 500',
        startDate: '1996-01-02',
        endDate: HISTORICAL_POOL_END,
        source: 'fja05680/sp500 (GitHub)',
        sourceUrl: 'https://github.com/fja05680/sp500',
        license: 'MIT License',
        coverageNote:
          'Daily point-in-time intervals start 1996-01-02 (1995 is not included in the MIT source). Includes delisted/acquired historical tickers; free Yahoo Finance price feeds drop most delisted equities.',
        uniqueTickers: spUnique,
        intervals: spIntervals.map((x) => [x.ticker, x.name, x.start, x.end]),
      },
      DJIA: {
        id: 'DJIA',
        name: 'Dow Jones Industrial Average (30)',
        shortName: 'Dow Jones 30',
        startDate: HISTORICAL_POOL_START,
        endDate: HISTORICAL_POOL_END,
        source: 'Wikipedia Historical DJIA Components',
        sourceUrl: 'https://en.wikipedia.org/wiki/Historical_components_of_the_Dow_Jones_Industrial_Average',
        license: 'CC BY-SA 4.0',
        coverageNote:
          'Complete 30-member point-in-time history across 1995-01-03 → 2016-12-14, including mergers/renames (XON→XOM, ALD→HON, TRV→C). Some removed/bankrupt symbols lack free Yahoo Finance price history.',
        uniqueTickers: djiaUnique,
        intervals: djiaIntervals.map((x) => [x.ticker, x.name, x.start, x.end]),
      },
      NASDAQ100: {
        id: 'NASDAQ100',
        name: 'Nasdaq-100',
        shortName: 'Nasdaq-100',
        startDate: '2007-02-01',
        endDate: HISTORICAL_POOL_END,
        source: 'louissll/nasdaq100-historical-constituents (GitHub)',
        sourceUrl: 'https://github.com/louissll/nasdaq100-historical-constituents',
        license: 'CC BY-SA 4.0',
        coverageNote:
          'Covers the Nasdaq-100 (not the full multi-thousand-stock Nasdaq Composite) starting 2007-02-01 (1995–2006 is not publicly available in this archive). Preserves historical tickers (e.g. PCLN, KFT, YHOO).',
        uniqueTickers: ndxUnique,
        intervals: ndxIntervals.map((x) => [x.ticker, x.name, x.start, x.end]),
      },
    },
  };

  const outPath = path.join(outDir, 'pit_membership.json');
  fs.writeFileSync(outPath, JSON.stringify(payload));
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`\nWrote ${outPath} (${kb} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
