import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const HISTORICAL_POOL_START = '1995-01-03';
const HISTORICAL_POOL_END = '2016-12-14';
const PERIOD1 = Math.floor(Date.UTC(1995, 0, 1) / 1000);
const PERIOD2 = Math.floor(Date.UTC(2016, 11, 16) / 1000);

// Map historical DJIA tickers that were renamed/rebranded (same continuing public equity)
// Note: we DO NOT map truly different bankrupt/acquired companies to survivors.
const CONTINUING_ALIAS = {
  XON: 'XOM',   // Exxon merged w/ Mobil -> XOM (continuing entity)
  ALD: 'HON',   // AlliedSignal merged w/ Honeywell -> HON (continuing entity)
  CHV: 'CVX',   // Chevron renamed ticker CHV -> CVX
  UTX: 'RTX',   // United Technologies merged w/ Raytheon -> RTX (history retained by Yahoo under RTX)
  KFT: 'MDLZ',  // Kraft Foods spun off Kraft Foods Group and renamed Mondelez (MDLZ)
};

// Tickers whose Yahoo Finance series belongs to a DIFFERENT entity or post-bankruptcy re-IPO
// after the original DJIA component exited the index. Never include impostor prices!
const REUSED_OR_REIPO_EXCLUSIONS = {
  TX: 'Ticker TX was reused by Ternium S.A. (IPO 2006) after Texaco was removed in 1997.',
  Z: 'Ticker Z was reused by Zillow Group (2015) after Woolworth exited in 1997.',
  GM: 'Original General Motors went bankrupt in 2009; Yahoo only carries the post-bankruptcy re-IPO (2010+).',
};

function round(n, dp = 3) {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

function toIsoDate(unixSec) {
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

async function fetchYahoo(querySymbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(querySymbol)}?period1=${PERIOD1}&period2=${PERIOD2}&interval=1d&events=div,splits`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; QUANTLAB-Research/1.0)' },
  });
  if (!resp.ok) {
    return { ok: false, status: resp.status };
  }
  const json = await resp.json();
  const result = json?.chart?.result?.[0];
  if (!result || !Array.isArray(result.timestamp) || result.timestamp.length === 0) {
    return { ok: false, status: 'empty' };
  }

  const timestamps = result.timestamp;
  const quote = result.indicators?.quote?.[0] ?? {};
  const adjArr = result.indicators?.adjclose?.[0]?.adjclose ?? [];
  const seen = new Set();
  const bars = [];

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

    const maxOC = Math.max(o, c);
    const minOC = Math.min(o, c);
    if (h < maxOC) h = maxOC;
    if (l > minOC) l = minOC;
    if (h < l) h = l;

    seen.add(date);
    const row = [date, round(o, 3), round(h, 3), round(l, 3), round(c, 3), v];
    if (Number.isFinite(adj) && adj > 0) row.push(round(adj, 3));
    bars.push(row);
  }

  bars.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  if (bars.length === 0) return { ok: false, status: 'no-in-window-bars' };

  const dividends = Object.values(result.events?.dividends ?? {})
    .map((d) => {
      const exDate = toIsoDate(d.date);
      const amount = Number(d.amount);
      if (exDate < HISTORICAL_POOL_START || exDate > HISTORICAL_POOL_END || !Number.isFinite(amount) || amount <= 0) return null;
      const payDate = new Date(d.date * 1000 + 3 * 86400 * 1000).toISOString().slice(0, 10);
      return [exDate, payDate, round(amount, 4)];
    })
    .filter(Boolean)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));

  const splits = Object.values(result.events?.splits ?? {})
    .map((s) => {
      const exDate = toIsoDate(s.date);
      const ratio = Number(s.denominator) > 0 ? Number(s.numerator) / Number(s.denominator) : 0;
      if (exDate < HISTORICAL_POOL_START || exDate > HISTORICAL_POOL_END || !Number.isFinite(ratio) || ratio <= 0 || ratio === 1) return null;
      return [exDate, round(ratio, 5)];
    })
    .filter(Boolean)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));

  return { ok: true, bars, dividends, splits, resolvedSymbol: result.meta?.symbol || querySymbol };
}

async function main() {
  const pitPath = path.join(ROOT, 'public', 'data', 'pit_membership.json');
  const pit = JSON.parse(fs.readFileSync(pitPath, 'utf8'));
  const djiaIntervals = pit.indices.DJIA.intervals;

  const uniqueMap = new Map();
  for (const [ticker, name] of djiaIntervals) {
    if (!uniqueMap.has(ticker)) uniqueMap.set(ticker, name);
  }
  if (!uniqueMap.has('SPY')) uniqueMap.set('SPY', 'SPDR S&P 500 ETF Trust (Benchmark)');

  const instruments = {};
  const aliases = {}; // historicalSymbol -> canonicalSymbol already stored in instruments
  const missing = [];
  let totalBars = 0;
  let totalDivs = 0;
  let totalSplits = 0;

  // Fetch canonical symbols first so aliases never duplicate bar arrays
  const sortedEntries = Array.from(uniqueMap.entries()).sort(([a], [b]) => a.localeCompare(b));
  for (const [ticker, name] of sortedEntries) {
    if (REUSED_OR_REIPO_EXCLUSIONS[ticker]) {
      console.log(`EXCLUDED ${ticker}: ${REUSED_OR_REIPO_EXCLUSIONS[ticker]}`);
      missing.push({ ticker, name, reason: REUSED_OR_REIPO_EXCLUSIONS[ticker] });
      continue;
    }

    const querySym = CONTINUING_ALIAS[ticker] || ticker;
    if (querySym !== ticker && uniqueMap.has(querySym)) {
      aliases[ticker] = querySym;
      console.log(`ALIAS ${ticker} -> ${querySym} (no duplicate bars stored)`);
      continue;
    }

    process.stdout.write(`Fetching ${ticker}${querySym !== ticker ? ` (via ${querySym})` : ''}... `);
    const res = await fetchYahoo(querySym);
    await new Promise((r) => setTimeout(r, 120));

    if (!res.ok) {
      console.log(`MISSING (${res.status})`);
      missing.push({ ticker, name, reason: `Yahoo Finance HTTP ${res.status} (delisted, merged, or unavailable)` });
      continue;
    }

    const start = res.bars[0][0];
    const end = res.bars[res.bars.length - 1][0];
    instruments[ticker] = {
      symbol: ticker,
      name,
      issuer: querySym !== ticker ? `Yahoo Finance (${querySym} continuing equity)` : 'Yahoo Finance',
      assetClass: ticker === 'SPY' ? 'etf' : 'equity',
      currency: 'USD',
      exchange: 'US',
      sector: start > '2000-01-01' ? `DJIA Historical (IPO ${start})` : 'DJIA Historical',
      bars: res.bars,
      dividends: res.dividends,
      splits: res.splits,
    };
    totalBars += res.bars.length;
    totalDivs += res.dividends.length;
    totalSplits += res.splits.length;
    console.log(`${res.bars.length} bars (${start} → ${end}), ${res.dividends.length} divs, ${res.splits.length} splits`);
  }

  const outPath = path.join(ROOT, 'public', 'data', 'djia_stocks_1995_2016.json');
  const payload = {
    schemaVersion: 1,
    datasetId: 'ds_djia_pit_1995_2016',
    name: 'Dow Jones 30 Historical Stocks (1995–2016, Point-in-Time)',
    provider: 'Yahoo Finance',
    source: 'Yahoo Finance v8 Chart API + Wikipedia DJIA PIT Membership (CC BY-SA 4.0)',
    attribution:
      'Daily split-adjusted OHLCV, adjusted close, dividends, and splits from Yahoo Finance. Point-in-time membership from Wikipedia Historical DJIA Components (CC BY-SA 4.0). Survivorship warning: 9 delisted/reused/re-IPO names (BS, EK, GM, S, SBC, TX, UK, WX, Z) are excluded or unavailable — results are NOT fully survivorship-bias-free.',
    retrievedAt: new Date().toISOString(),
    timezone: 'America/New_York',
    calendar: 'NYSE',
    currency: 'USD',
    startDate: HISTORICAL_POOL_START,
    endDate: HISTORICAL_POOL_END,
    historicalPoolEnd: HISTORICAL_POOL_END,
    symbolCount: Object.keys(instruments).length,
    barCount: totalBars,
    dividendCount: totalDivs,
    splitCount: totalSplits,
    aliases,
    missingSymbols: missing,
    instruments,
  };

  fs.writeFileSync(outPath, JSON.stringify(payload));
  const mb = (fs.statSync(outPath).size / 1024 / 1024).toFixed(2);
  console.log(`\nWrote ${outPath} (${mb} MB, ${Object.keys(instruments).length} unique series + ${Object.keys(aliases).length} aliases, ${totalBars} bars, ${missing.length} missing/excluded)`);
  console.log('Missing/excluded:', missing.map((m) => m.ticker).join(', '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
