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

// Curated marquee US large-cap individual stocks (1995–2016 historical pool)
// Covers all major GICS sectors + Nasdaq-100 & S&P 500 leaders + SPY benchmark + SHY defensive ETF.
const STOCK_CATALOG = [
  // Technology & Semiconductors
  ['AAPL', 'Apple Inc.', 'Technology'],
  ['MSFT', 'Microsoft Corp.', 'Technology'],
  ['NVDA', 'NVIDIA Corp.', 'Technology'],
  ['AMZN', 'Amazon.com Inc.', 'Consumer Discretionary'],
  ['GOOGL', 'Alphabet Inc. (Class A)', 'Technology'],
  ['INTC', 'Intel Corp.', 'Technology'],
  ['IBM', 'International Business Machines', 'Technology'],
  ['CSCO', 'Cisco Systems Inc.', 'Technology'],
  ['ORCL', 'Oracle Corp.', 'Technology'],
  ['ADBE', 'Adobe Inc.', 'Technology'],
  ['QCOM', 'QUALCOMM Inc.', 'Technology'],
  ['TXN', 'Texas Instruments Inc.', 'Technology'],
  ['AMAT', 'Applied Materials Inc.', 'Technology'],
  ['MU', 'Micron Technology Inc.', 'Technology'],
  ['AMD', 'Advanced Micro Devices Inc.', 'Technology'],
  ['INTU', 'Intuit Inc.', 'Technology'],
  ['HPQ', 'HP Inc.', 'Technology'],
  ['CRM', 'Salesforce Inc.', 'Technology'],
  ['NFLX', 'Netflix Inc.', 'Consumer Discretionary'],
  ['EBAY', 'eBay Inc.', 'Consumer Discretionary'],
  ['BKNG', 'Booking Holdings Inc.', 'Consumer Discretionary'],
  ['EA', 'Electronic Arts Inc.', 'Technology'],
  ['ADP', 'Automatic Data Processing', 'Technology'],
  ['GLW', 'Corning Inc.', 'Technology'],

  // Healthcare
  ['JNJ', 'Johnson & Johnson', 'Healthcare'],
  ['PFE', 'Pfizer Inc.', 'Healthcare'],
  ['MRK', 'Merck & Co. Inc.', 'Healthcare'],
  ['UNH', 'UnitedHealth Group Inc.', 'Healthcare'],
  ['LLY', 'Eli Lilly and Co.', 'Healthcare'],
  ['ABT', 'Abbott Laboratories', 'Healthcare'],
  ['TMO', 'Thermo Fisher Scientific', 'Healthcare'],
  ['AMGN', 'Amgen Inc.', 'Healthcare'],
  ['GILD', 'Gilead Sciences Inc.', 'Healthcare'],
  ['BIIB', 'Biogen Inc.', 'Healthcare'],
  ['MDT', 'Medtronic plc', 'Healthcare'],
  ['BMY', 'Bristol-Myers Squibb Co.', 'Healthcare'],
  ['CVS', 'CVS Health Corp.', 'Healthcare'],
  ['CI', 'The Cigna Group', 'Healthcare'],
  ['DHR', 'Danaher Corp.', 'Healthcare'],
  ['SYK', 'Stryker Corp.', 'Healthcare'],
  ['REGN', 'Regeneron Pharmaceuticals', 'Healthcare'],

  // Financials
  ['JPM', 'JPMorgan Chase & Co.', 'Financials'],
  ['BAC', 'Bank of America Corp.', 'Financials'],
  ['WFC', 'Wells Fargo & Co.', 'Financials'],
  ['C', 'Citigroup Inc.', 'Financials'],
  ['GS', 'Goldman Sachs Group Inc.', 'Financials'],
  ['MS', 'Morgan Stanley', 'Financials'],
  ['BLK', 'BlackRock Inc.', 'Financials'],
  ['SCHW', 'Charles Schwab Corp.', 'Financials'],
  ['AXP', 'American Express Co.', 'Financials'],
  ['USB', 'U.S. Bancorp', 'Financials'],
  ['PNC', 'PNC Financial Services', 'Financials'],
  ['AIG', 'American International Group', 'Financials'],
  ['TRV', 'The Travelers Companies', 'Financials'],
  ['CB', 'Chubb Limited', 'Financials'],
  ['BRK-B', 'Berkshire Hathaway (Class B)', 'Financials'],
  ['V', 'Visa Inc.', 'Financials'],
  ['MA', 'Mastercard Inc.', 'Financials'],
  ['SPGI', 'S&P Global Inc.', 'Financials'],
  ['MCO', "Moody's Corp.", 'Financials'],

  // Consumer Staples & Discretionary
  ['WMT', 'Walmart Inc.', 'Consumer Staples'],
  ['COST', 'Costco Wholesale Corp.', 'Consumer Staples'],
  ['PG', 'Procter & Gamble Co.', 'Consumer Staples'],
  ['KO', 'The Coca-Cola Co.', 'Consumer Staples'],
  ['PEP', 'PepsiCo Inc.', 'Consumer Staples'],
  ['CL', 'Colgate-Palmolive Co.', 'Consumer Staples'],
  ['MO', 'Altria Group Inc.', 'Consumer Staples'],
  ['PM', 'Philip Morris International', 'Consumer Staples'],
  ['KMB', 'Kimberly-Clark Corp.', 'Consumer Staples'],
  ['GIS', 'General Mills Inc.', 'Consumer Staples'],
  ['SYY', 'Sysco Corp.', 'Consumer Staples'],
  ['KR', 'The Kroger Co.', 'Consumer Staples'],
  ['HD', 'The Home Depot Inc.', 'Consumer Discretionary'],
  ['LOW', "Lowe's Companies Inc.", 'Consumer Discretionary'],
  ['TGT', 'Target Corp.', 'Consumer Discretionary'],
  ['NKE', 'NIKE Inc.', 'Consumer Discretionary'],
  ['SBUX', 'Starbucks Corp.', 'Consumer Discretionary'],
  ['MCD', "McDonald's Corp.", 'Consumer Discretionary'],
  ['DIS', 'The Walt Disney Co.', 'Communication Services'],
  ['CMCSA', 'Comcast Corp.', 'Communication Services'],
  ['TJX', 'The TJX Companies Inc.', 'Consumer Discretionary'],
  ['F', 'Ford Motor Co.', 'Consumer Discretionary'],

  // Industrials
  ['BA', 'The Boeing Co.', 'Industrials'],
  ['CAT', 'Caterpillar Inc.', 'Industrials'],
  ['DE', 'Deere & Co.', 'Industrials'],
  ['GE', 'GE Aerospace', 'Industrials'],
  ['HON', 'Honeywell International', 'Industrials'],
  ['MMM', '3M Co.', 'Industrials'],
  ['LMT', 'Lockheed Martin Corp.', 'Industrials'],
  ['NOC', 'Northrop Grumman Corp.', 'Industrials'],
  ['GD', 'General Dynamics Corp.', 'Industrials'],
  ['UNP', 'Union Pacific Corp.', 'Industrials'],
  ['UPS', 'United Parcel Service', 'Industrials'],
  ['FDX', 'FedEx Corp.', 'Industrials'],
  ['EMR', 'Emerson Electric Co.', 'Industrials'],
  ['ITW', 'Illinois Tool Works Inc.', 'Industrials'],
  ['ETN', 'Eaton Corp. plc', 'Industrials'],

  // Energy
  ['XOM', 'Exxon Mobil Corp.', 'Energy'],
  ['CVX', 'Chevron Corp.', 'Energy'],
  ['COP', 'ConocoPhillips', 'Energy'],
  ['SLB', 'SLB (Schlumberger)', 'Energy'],
  ['EOG', 'EOG Resources Inc.', 'Energy'],
  ['OXY', 'Occidental Petroleum', 'Energy'],
  ['VLO', 'Valero Energy Corp.', 'Energy'],
  ['HAL', 'Halliburton Co.', 'Energy'],

  // Materials, Utilities, Communication & Real Estate
  ['DD', 'DuPont de Nemours Inc.', 'Materials'],
  ['APD', 'Air Products and Chemicals', 'Materials'],
  ['FCX', 'Freeport-McMoRan Inc.', 'Materials'],
  ['NEM', 'Newmont Corp.', 'Materials'],
  ['IP', 'International Paper Co.', 'Materials'],
  ['AA', 'Alcoa Corp.', 'Materials'],
  ['VZ', 'Verizon Communications', 'Communication Services'],
  ['T', 'AT&T Inc.', 'Communication Services'],
  ['NEE', 'NextEra Energy Inc.', 'Utilities'],
  ['DUK', 'Duke Energy Corp.', 'Utilities'],
  ['SO', 'The Southern Company', 'Utilities'],
  ['D', 'Dominion Energy Inc.', 'Utilities'],
  ['AEP', 'American Electric Power', 'Utilities'],
  ['SPG', 'Simon Property Group', 'Real Estate'],
  ['PSA', 'Public Storage', 'Real Estate'],
  ['AMT', 'American Tower Corp.', 'Real Estate'],

  // Reference ETFs (Benchmark + Defensive Cash Proxy only — never shown as stock universe picks)
  ['SPY', 'SPDR S&P 500 ETF Trust (Benchmark)', 'Benchmark'],
  ['SHY', 'iShares 1-3 Year Treasury Bond ETF (Defensive)', 'Defensive ETF'],
];

function round(n, dp = 2) {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

function toIsoDate(unixSec) {
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

async function fetchYahoo(querySymbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(querySymbol)}?period1=${PERIOD1}&period2=${PERIOD2}&interval=1d&events=div,splits`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; QUANTLAB-Research/1.0)' },
      signal: controller.signal,
    });
    if (!resp.ok) return { ok: false, status: resp.status };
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

      // Preserve 3 decimals for low-priced historical split-adjusted equities (<$2) so returns stay precise
      const dp = c < 2 ? 4 : 2;
      o = round(o, dp);
      h = round(h, dp);
      l = round(l, dp);
      c = round(c, dp);
      const maxOC = Math.max(o, c);
      const minOC = Math.min(o, c);
      if (h < maxOC) h = maxOC;
      if (l > minOC) l = minOC;
      if (h < l) h = l;

      seen.add(date);
      const row = [date, o, h, l, c, v];
      if (Number.isFinite(adj) && adj > 0) row.push(round(adj, dp));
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

    return { ok: true, bars, dividends, splits, exchange: result.meta?.exchangeName || 'US' };
  } catch (err) {
    return { ok: false, status: err.message };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  // Reuse already-verified bars from bundled DJIA & ETF panels to stay fast and consistent
  const reuseMap = new Map();
  const djiaPath = path.join(ROOT, 'public', 'data', 'djia_stocks_1995_2016.json');
  if (fs.existsSync(djiaPath)) {
    const djia = JSON.parse(fs.readFileSync(djiaPath, 'utf8'));
    for (const [sym, item] of Object.entries(djia.instruments)) {
      reuseMap.set(sym.toUpperCase(), item);
    }
  }
  const etfPath = path.join(ROOT, 'public', 'data', 'market_data_1995_2016.json');
  if (fs.existsSync(etfPath)) {
    const etf = JSON.parse(fs.readFileSync(etfPath, 'utf8'));
    for (const sym of ['SPY', 'SHY']) {
      if (etf.instruments[sym]) reuseMap.set(sym, etf.instruments[sym]);
    }
  }

  const instruments = {};
  const missing = [];
  let totalBars = 0;
  let totalDivs = 0;
  let totalSplits = 0;

  // Deduplicate catalog
  const seenSyms = new Set();
  const queue = [];
  for (const [sym, name, sector] of STOCK_CATALOG) {
    if (seenSyms.has(sym)) continue;
    seenSyms.add(sym);
    queue.push([sym, name, sector]);
  }

  // Separate reused vs network fetches
  const toFetch = [];
  for (const [sym, name, sector] of queue) {
    const reused = reuseMap.get(sym);
    if (reused && Array.isArray(reused.bars) && reused.bars.length > 0) {
      const bars = reused.bars.map((row) => {
        const [date, o, h, l, c, v, adj] = row;
        const dp = c < 2 ? 4 : 2;
        const ro = round(o, dp);
        const rc = round(c, dp);
        let rh = round(h, dp);
        let rl = round(l, dp);
        if (rh < Math.max(ro, rc)) rh = Math.max(ro, rc);
        if (rl > Math.min(ro, rc)) rl = Math.min(ro, rc);
        const out = [date, ro, rh, rl, rc, v];
        if (typeof adj === 'number' && Number.isFinite(adj) && adj > 0) out.push(round(adj, dp));
        return out;
      });
      instruments[sym] = {
        symbol: sym,
        name,
        issuer: 'Yahoo Finance',
        assetClass: sym === 'SPY' || sym === 'SHY' ? 'etf' : 'equity',
        currency: 'USD',
        exchange: reused.exchange || 'US',
        sector,
        bars,
        dividends: reused.dividends ?? [],
        splits: reused.splits ?? [],
      };
      totalBars += bars.length;
      totalDivs += (reused.dividends ?? []).length;
      totalSplits += (reused.splits ?? []).length;
    } else {
      toFetch.push([sym, name, sector]);
    }
  }

  console.log(`Reused ${Object.keys(instruments).length} symbols from existing local Yahoo Finance panels.`);
  console.log(`Fetching ${toFetch.length} additional individual stocks from Yahoo Finance...`);

  // Fetch with modest concurrency (5 workers)
  const CONCURRENCY = 5;
  let cursor = 0;
  let fetchedOk = 0;
  async function worker() {
    while (cursor < toFetch.length) {
      const idx = cursor++;
      const [sym, name, sector] = toFetch[idx];
      const res = await fetchYahoo(sym);
      if (!res.ok) {
        console.log(`  MISSING ${sym} (${res.status})`);
        missing.push({ ticker: sym, reason: String(res.status) });
        continue;
      }
      const start = res.bars[0][0];
      const end = res.bars[res.bars.length - 1][0];
      instruments[sym] = {
        symbol: sym,
        name,
        issuer: 'Yahoo Finance',
        assetClass: sym === 'SPY' || sym === 'SHY' ? 'etf' : 'equity',
        currency: 'USD',
        exchange: res.exchange,
        sector,
        bars: res.bars,
        dividends: res.dividends,
        splits: res.splits,
      };
      totalBars += res.bars.length;
      totalDivs += res.dividends.length;
      totalSplits += res.splits.length;
      fetchedOk++;
      if (fetchedOk % 15 === 0 || idx === toFetch.length - 1) {
        console.log(`  [${fetchedOk}/${toFetch.length}] latest ${sym}: ${res.bars.length} bars (${start} → ${end})`);
      }
      await new Promise((r) => setTimeout(r, 80));
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const outPath = path.join(ROOT, 'public', 'data', 'us_stocks_1995_2016.json');
  const dateSet = new Set();
  for (const inst of Object.values(instruments)) {
    for (const b of inst.bars) dateSet.add(b[0]);
  }
  const dates = Array.from(dateSet).sort();
  const dateToIdx = new Map(dates.map((d, i) => [d, i]));

  const sortedInstruments = {};
  for (const k of Object.keys(instruments).sort()) {
    const inst = instruments[k];
    sortedInstruments[k] = {
      ...inst,
      bars: inst.bars.map(([dt, o, h, l, c, v, adj]) =>
        adj !== undefined
          ? [dateToIdx.get(dt), o, h, l, c, Math.round(v), adj]
          : [dateToIdx.get(dt), o, h, l, c, Math.round(v)]
      ),
    };
  }

  const payload = {
    schemaVersion: 2,
    datasetId: 'ds_us_largecap_stocks_1995_2016',
    name: 'US Large-Cap Individual Stocks (1995–2016)',
    provider: 'Yahoo Finance',
    source: 'Yahoo Finance v8 Chart API (split-adjusted daily OHLCV, adjusted close, dividends & splits)',
    attribution:
      'Real historical daily split-adjusted OHLCV, dividends, and splits for individual US equities sourced from Yahoo Finance (1995-01-03 → 2016-12-14). Survivorship warning: this curated large-cap panel excludes delisted and bankrupt companies from 1995–2016 — results are NOT survivorship-bias-free and should be validated out-of-sample.',
    retrievedAt: new Date().toISOString(),
    timezone: 'America/New_York',
    calendar: 'NYSE',
    currency: 'USD',
    startDate: HISTORICAL_POOL_START,
    endDate: HISTORICAL_POOL_END,
    historicalPoolEnd: HISTORICAL_POOL_END,
    symbolCount: Object.keys(sortedInstruments).length,
    barCount: totalBars,
    dividendCount: totalDivs,
    splitCount: totalSplits,
    missingSymbols: missing,
    dates,
    instruments: sortedInstruments,
  };

  fs.writeFileSync(outPath, JSON.stringify(payload));
  const mb = (fs.statSync(outPath).size / 1024 / 1024).toFixed(2);
  console.log(`\nWrote ${outPath} (${mb} MB, ${payload.symbolCount} symbols, ${totalBars} bars, ${totalDivs} divs, ${totalSplits} splits, ${missing.length} missing)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
