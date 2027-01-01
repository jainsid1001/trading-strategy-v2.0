import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const HISTORICAL_POOL_START = '1995-01-03';
const HISTORICAL_POOL_END = '2016-12-14';
// UTC range: 1995-01-01 to 2016-12-16 (filtered strictly to [1995-01-03, 2016-12-14])
const PERIOD1 = Math.floor(Date.UTC(1995, 0, 1) / 1000);
const PERIOD2 = Math.floor(Date.UTC(2016, 11, 16) / 1000);

const SYMBOLS = [
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', issuer: 'State Street Global Advisors', assetClass: 'etf', exchange: 'NYSE Arca', sector: 'US Large Cap' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', issuer: 'Invesco', assetClass: 'etf', exchange: 'NASDAQ', sector: 'US Large Cap Growth' },
  { symbol: 'IWM', name: 'iShares Russell 2000 ETF', issuer: 'BlackRock iShares', assetClass: 'etf', exchange: 'NYSE Arca', sector: 'US Small Cap' },
  { symbol: 'EFA', name: 'iShares MSCI EAFE ETF', issuer: 'BlackRock iShares', assetClass: 'etf', exchange: 'NYSE Arca', sector: 'Developed Intl' },
  { symbol: 'EEM', name: 'iShares MSCI Emerging Markets ETF', issuer: 'BlackRock iShares', assetClass: 'etf', exchange: 'NYSE Arca', sector: 'Emerging Markets' },
  { symbol: 'TLT', name: 'iShares 20+ Year Treasury Bond ETF', issuer: 'BlackRock iShares', assetClass: 'bond', exchange: 'NASDAQ', sector: 'Long Treasuries' },
  { symbol: 'IEF', name: 'iShares 7-10 Year Treasury Bond ETF', issuer: 'BlackRock iShares', assetClass: 'bond', exchange: 'NASDAQ', sector: 'Intermediate Treasuries' },
  { symbol: 'SHY', name: 'iShares 1-3 Year Treasury Bond ETF', issuer: 'BlackRock iShares', assetClass: 'bond', exchange: 'NASDAQ', sector: 'Short Treasuries' },
  { symbol: 'GLD', name: 'SPDR Gold Shares', issuer: 'State Street Global Advisors', assetClass: 'commodity', exchange: 'NYSE Arca', sector: 'Gold' },
];

function round(n, dp = 4) {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

function toIsoDate(unixSec) {
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

async function fetchSymbol(meta) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(meta.symbol)}?period1=${PERIOD1}&period2=${PERIOD2}&interval=1d&events=div,splits`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; QUANTLAB-Research/1.0)' },
  });
  if (!resp.ok) {
    throw new Error(`${meta.symbol}: HTTP ${resp.status}`);
  }
  const json = await resp.json();
  const result = json?.chart?.result?.[0];
  if (!result || !Array.isArray(result.timestamp)) {
    throw new Error(`${meta.symbol}: missing chart result`);
  }

  const timestamps = result.timestamp;
  const quote = result.indicators?.quote?.[0] ?? {};
  const adjArr = result.indicators?.adjclose?.[0]?.adjclose ?? [];
  const seen = new Set();
  const bars = [];
  let clampedCount = 0;

  for (let i = 0; i < timestamps.length; i++) {
    const date = toIsoDate(timestamps[i]);
    if (date < HISTORICAL_POOL_START || date > HISTORICAL_POOL_END) continue;
    if (seen.has(date)) continue;

    let o = Number(quote.open?.[i]);
    let h = Number(quote.high?.[i]);
    let l = Number(quote.low?.[i]);
    let c = Number(quote.close?.[i]);
    const v = Math.max(0, Math.round(Number(quote.volume?.[i] ?? 0)));
    const adj = Number(adjArr[i]);

    if (![o, h, l, c].every((x) => Number.isFinite(x) && x > 0)) continue;

    // Sanitize tiny upstream rounding quirks so OHLC invariants always hold
    const maxOC = Math.max(o, c);
    const minOC = Math.min(o, c);
    if (h < maxOC) {
      h = maxOC;
      clampedCount++;
    }
    if (l > minOC) {
      l = minOC;
      clampedCount++;
    }
    if (h < l) {
      h = l;
      clampedCount++;
    }

    seen.add(date);
    // Compact tuple: [date, open, high, low, close, volume, adjClose]
    const row = [date, round(o, 4), round(h, 4), round(l, 4), round(c, 4), v];
    if (Number.isFinite(adj) && adj > 0) row.push(round(adj, 4));
    bars.push(row);
  }

  bars.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const rawDivs = result.events?.dividends ?? {};
  const dividends = Object.values(rawDivs)
    .map((d) => {
      const exDate = toIsoDate(d.date);
      const amount = Number(d.amount);
      if (exDate < HISTORICAL_POOL_START || exDate > HISTORICAL_POOL_END || !Number.isFinite(amount) || amount <= 0) return null;
      // Approximate payment date 2 trading days / 3 calendar days after ex-date when upstream omits payDate
      const payDateObj = new Date(d.date * 1000 + 3 * 86400 * 1000);
      const payDate = payDateObj.toISOString().slice(0, 10);
      return [exDate, payDate, round(amount, 5)];
    })
    .filter(Boolean)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));

  const rawSplits = result.events?.splits ?? {};
  const splits = Object.values(rawSplits)
    .map((s) => {
      const exDate = toIsoDate(s.date);
      const num = Number(s.numerator);
      const den = Number(s.denominator);
      const ratio = den > 0 ? num / den : 0;
      if (exDate < HISTORICAL_POOL_START || exDate > HISTORICAL_POOL_END || !Number.isFinite(ratio) || ratio <= 0 || ratio === 1) return null;
      return [exDate, round(ratio, 6)];
    })
    .filter(Boolean)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));

  return {
    meta,
    bars,
    dividends,
    splits,
    clampedCount,
  };
}

async function main() {
  const outDir = path.join(ROOT, 'public', 'data');
  fs.mkdirSync(outDir, { recursive: true });

  const retrievedAt = new Date().toISOString();
  const instruments = {};
  let totalBars = 0;
  let totalDivs = 0;
  let totalSplits = 0;
  let globalStart = HISTORICAL_POOL_END;
  let globalEnd = HISTORICAL_POOL_START;

  for (const s of SYMBOLS) {
    process.stdout.write(`Fetching ${s.symbol}... `);
    const res = await fetchSymbol(s);
    const start = res.bars[0]?.[0] ?? '';
    const end = res.bars[res.bars.length - 1]?.[0] ?? '';
    if (start && start < globalStart) globalStart = start;
    if (end && end > globalEnd) globalEnd = end;
    totalBars += res.bars.length;
    totalDivs += res.dividends.length;
    totalSplits += res.splits.length;
    instruments[s.symbol] = {
      symbol: s.symbol,
      name: s.name,
      issuer: s.issuer,
      assetClass: s.assetClass,
      currency: 'USD',
      exchange: s.exchange,
      sector: s.sector,
      bars: res.bars,
      dividends: res.dividends,
      splits: res.splits,
    };
    console.log(`${res.bars.length} bars (${start} → ${end}), ${res.dividends.length} divs, ${res.splits.length} splits, clamped=${res.clampedCount}`);
    // Small polite pause between requests
    await new Promise((r) => setTimeout(r, 250));
  }

  const payload = {
    schemaVersion: 1,
    datasetId: 'ds_market_etf_1995_2016',
    name: 'US Multi-Asset ETF Historical Panel (1995–2016)',
    provider: 'Yahoo Finance',
    source: 'Yahoo Finance v8 Chart API (https://query1.finance.yahoo.com/v8/finance/chart/)',
    attribution:
      'Historical daily OHLCV, adjusted close, dividends, and splits retrieved from Yahoo Finance. Underlying ETFs are sponsored by State Street Global Advisors (SPY, GLD), Invesco (QQQ), and BlackRock iShares (IWM, EFA, EEM, TLT, IEF, SHY). Provided for private quantitative research and education only; no endorsement implied.',
    retrievedAt,
    timezone: 'America/New_York',
    calendar: 'NYSE',
    currency: 'USD',
    startDate: globalStart,
    endDate: globalEnd,
    historicalPoolEnd: HISTORICAL_POOL_END,
    symbolCount: SYMBOLS.length,
    barCount: totalBars,
    dividendCount: totalDivs,
    splitCount: totalSplits,
    instruments,
  };

  const outPath = path.join(outDir, 'market_data_1995_2016.json');
  fs.writeFileSync(outPath, JSON.stringify(payload));
  const bytes = fs.statSync(outPath).size;
  console.log(`\nWrote ${outPath} (${(bytes / 1024 / 1024).toFixed(2)} MB, ${totalBars} bars, ${totalDivs} dividends, ${totalSplits} splits)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
