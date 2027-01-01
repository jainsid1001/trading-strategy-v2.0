import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { HISTORICAL_POOL_END, HISTORICAL_POOL_START, PROTECTED_POOL_START } from './src/core/constants';
import { geminiParseRequestSchema, providerFetchRequestSchema } from './src/core/schemas';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Health & capability endpoint (never exposes secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'quantlab',
      timestamp: new Date().toISOString(),
      historicalPool: { start: HISTORICAL_POOL_START, end: HISTORICAL_POOL_END },
      integrations: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim() && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
        tiingoConfigured: Boolean(process.env.TIINGO_API_KEY && process.env.TIINGO_API_KEY.trim()),
        fredConfigured: Boolean(process.env.FRED_API_KEY && process.env.FRED_API_KEY.trim()),
        stooqAvailable: true,
      },
    });
  });

  // Strictly date-bounded, allowlisted market data provider proxy (Section 09)
  app.post('/api/provider/fetch', async (req, res) => {
    const parsed = providerFetchRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request payload.' });
      return;
    }

    const { provider, symbol, startDate, endDate, workspace } = parsed.data;
    if (startDate > endDate) {
      res.status(400).json({ error: 'startDate must be on or before endDate.' });
      return;
    }

    // Hard server-side historical boundary gate: never return protected dates to the browser
    const effectiveEnd = workspace === 'research' && endDate > HISTORICAL_POOL_END ? HISTORICAL_POOL_END : endDate;
    if (workspace === 'research' && startDate >= PROTECTED_POOL_START) {
      res.status(403).json({
        error: `Requested start date ${startDate} is inside the protected holdout (${PROTECTED_POOL_START} onward). Blocked by server boundary gate.`,
      });
      return;
    }

    try {
      if (provider === 'fixture') {
        // Deterministic fixture response for testing connector pipeline without network
        const rows = [
          { date: '2015-01-02', symbol: symbol.toUpperCase(), open: 206.38, high: 206.88, low: 204.18, close: 205.43, volume: 121465865 },
          { date: '2015-01-05', symbol: symbol.toUpperCase(), open: 204.17, high: 204.37, low: 201.35, close: 201.72, volume: 169632646 },
          { date: '2015-01-06', symbol: symbol.toUpperCase(), open: 202.09, high: 202.72, low: 198.86, close: 199.82, volume: 209151408 },
          { date: '2015-01-07', symbol: symbol.toUpperCase(), open: 201.42, high: 202.72, low: 200.88, close: 202.31, volume: 125346709 },
        ].filter((r) => r.date >= startDate && r.date <= effectiveEnd);
        res.json({
          provider: 'fixture',
          liveVerified: false,
          boundaryApplied: workspace === 'research' ? HISTORICAL_POOL_END : null,
          retrievedAt: new Date().toISOString(),
          rows,
        });
        return;
      }

      if (provider === 'stooq') {
        // Stooq daily CSV endpoint (allowlisted host only)
        const stooqSym = symbol.includes('.') ? symbol.toLowerCase() : `${symbol.toLowerCase()}.us`;
        const d1 = startDate.replace(/-/g, '');
        const d2 = effectiveEnd.replace(/-/g, '');
        const url = new URL('https://stooq.com/q/d/l/');
        url.searchParams.set('s', stooqSym);
        url.searchParams.set('d1', d1);
        url.searchParams.set('d2', d2);
        url.searchParams.set('i', 'd');

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        const resp = await fetch(url.toString(), { signal: controller.signal });
        clearTimeout(timer);
        if (!resp.ok) {
          res.status(502).json({ error: `Stooq returned HTTP ${resp.status}.` });
          return;
        }
        const csv = await resp.text();
        if (csv.includes('No data') || csv.trim().split('\n').length < 2) {
          res.status(404).json({ error: `No Stooq data returned for ${stooqSym} in ${startDate}..${effectiveEnd}.` });
          return;
        }
        const lines = csv.trim().split(/\r?\n/);
        const rows = [];
        for (let i = 1; i < lines.length; i++) {
          const [date, open, high, low, close, volume] = lines[i].split(',');
          if (!date || (workspace === 'research' && date >= PROTECTED_POOL_START)) continue;
          const o = Number(open);
          const h = Number(high);
          const l = Number(low);
          const c = Number(close);
          const v = Number(volume || 0);
          if ([o, h, l, c].every(Number.isFinite) && o > 0 && c > 0) {
            rows.push({ date, symbol: symbol.toUpperCase(), open: o, high: h, low: l, close: c, volume: v });
          }
        }
        res.json({
          provider: 'stooq',
          liveVerified: true,
          boundaryApplied: workspace === 'research' ? HISTORICAL_POOL_END : null,
          retrievedAt: new Date().toISOString(),
          rows,
        });
        return;
      }

      if (provider === 'tiingo') {
        const apiKey = process.env.TIINGO_API_KEY?.trim();
        if (!apiKey) {
          res.status(400).json({ error: 'TIINGO_API_KEY is not configured on the server.' });
          return;
        }
        const url = new URL(`https://api.tiingo.com/tiingo/daily/${encodeURIComponent(symbol.toUpperCase())}/prices`);
        url.searchParams.set('startDate', startDate);
        url.searchParams.set('endDate', effectiveEnd);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        const resp = await fetch(url.toString(), {
          headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!resp.ok) {
          res.status(502).json({ error: `Tiingo returned HTTP ${resp.status}.` });
          return;
        }
        const data = (await resp.json()) as Array<Record<string, unknown>>;
        const rows = data
          .map((d) => ({
            date: String(d.date ?? '').slice(0, 10),
            symbol: symbol.toUpperCase(),
            open: Number(d.open),
            high: Number(d.high),
            low: Number(d.low),
            close: Number(d.close),
            volume: Number(d.volume ?? 0),
            adj_close: Number(d.adjClose ?? d.close),
          }))
          .filter((r) => r.date && (workspace !== 'research' || r.date < PROTECTED_POOL_START));
        res.json({
          provider: 'tiingo',
          liveVerified: true,
          boundaryApplied: workspace === 'research' ? HISTORICAL_POOL_END : null,
          retrievedAt: new Date().toISOString(),
          rows,
        });
        return;
      }

      if (provider === 'fred') {
        const apiKey = process.env.FRED_API_KEY?.trim();
        if (!apiKey) {
          res.status(400).json({ error: 'FRED_API_KEY is not configured on the server.' });
          return;
        }
        const url = new URL('https://api.stlouisfed.org/fred/series/observations');
        url.searchParams.set('series_id', symbol.toUpperCase());
        url.searchParams.set('api_key', apiKey);
        url.searchParams.set('file_type', 'json');
        url.searchParams.set('observation_start', startDate);
        url.searchParams.set('observation_end', effectiveEnd);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        const resp = await fetch(url.toString(), { signal: controller.signal });
        clearTimeout(timer);
        if (!resp.ok) {
          res.status(502).json({ error: `FRED returned HTTP ${resp.status}.` });
          return;
        }
        const data = (await resp.json()) as { observations?: Array<{ date: string; value: string }> };
        const rows = (data.observations ?? [])
          .filter((o) => o.value !== '.' && (workspace !== 'research' || o.date < PROTECTED_POOL_START))
          .map((o) => {
            const v = Number(o.value);
            return { date: o.date, symbol: symbol.toUpperCase(), open: v, high: v, low: v, close: v, volume: 0 };
          })
          .filter((r) => Number.isFinite(r.close) && r.close > 0);
        res.json({
          provider: 'fred',
          liveVerified: true,
          boundaryApplied: workspace === 'research' ? HISTORICAL_POOL_END : null,
          retrievedAt: new Date().toISOString(),
          rows,
        });
        return;
      }

      res.status(400).json({ error: 'Unsupported provider.' });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? `Provider fetch failed: ${err.message}` : 'Provider fetch failed.',
      });
    }
  });

  // Optional Gemini natural-language strategy interpreter (Section 07). All core features work without this.
  app.post('/api/parse-strategy', async (req, res) => {
    const parsed = geminiParseRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Explicit confirmation and valid English strategy text (5–4000 chars) are required.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Use the built-in local deterministic parser instead.',
      });
      return;
    }

    const { englishText, universe, availableSymbols, benchmarkSymbol } = parsed.data;
    const { VALID_INDICATOR_IDS, geminiExtractedStrategySchema } = await import('./src/core/schemas');

    const conditionSchema = {
      type: 'object',
      properties: {
        leftId: { type: 'string', enum: [...VALID_INDICATOR_IDS] },
        leftLookback: { type: 'integer' },
        leftLookback2: { type: 'integer' },
        leftSkip: { type: 'integer' },
        op: { type: 'string', enum: ['>', '>=', '<', '<=', '==', '!=', 'crosses_above', 'crosses_below'] },
        rightType: { type: 'string', enum: ['constant', 'indicator'] },
        rightValue: { type: 'number' },
        rightId: { type: 'string', enum: [...VALID_INDICATOR_IDS] },
        rightLookback: { type: 'integer' },
        rightLookback2: { type: 'integer' },
      },
      required: ['leftId', 'leftLookback', 'op', 'rightType'],
    };

    const schema = {
      type: 'object',
      properties: {
        strategyName: { type: 'string' },
        summary: { type: 'string' },
        universe: { type: 'array', items: { type: 'string' } },
        benchmarkSymbol: { type: 'string' },
        defensiveSymbol: { type: 'string' },
        frequency: { type: 'string', enum: ['daily', 'weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual'] },
        anchor: { type: 'string', enum: ['last_trading_day', 'first_trading_day', 'monday', 'friday'] },
        rebalanceMode: { type: 'string', enum: ['full', 'band', 'signal_only'] },
        bandPct: { type: 'number' },
        rankingEnabled: { type: 'boolean' },
        rankingIndicator: { type: 'string', enum: [...VALID_INDICATOR_IDS] },
        lookback: { type: 'integer' },
        lookback2: { type: 'integer' },
        skip: { type: 'integer' },
        direction: { type: 'string', enum: ['desc', 'asc'] },
        tieBreaker: { type: 'string', enum: ['alphabetical', 'reverse_alphabetical', 'prior_weight'] },
        entryCombinator: { type: 'string', enum: ['AND', 'OR'] },
        entryConditions: { type: 'array', items: conditionSchema },
        exitCombinator: { type: 'string', enum: ['AND', 'OR'] },
        exitConditions: { type: 'array', items: conditionSchema },
        regimeCombinator: { type: 'string', enum: ['AND', 'OR'] },
        regimeConditions: { type: 'array', items: conditionSchema },
        maxHoldings: { type: 'integer' },
        weighting: { type: 'string', enum: ['equal', 'inverse_vol', 'rank', 'momentum'] },
        maxWeightPct: { type: 'number' },
        volLookback: { type: 'integer' },
        otherwiseAction: { type: 'string', enum: ['cash', 'defensive'] },
        stopLossPct: { type: 'number' },
        trailingStopPct: { type: 'number' },
        takeProfitPct: { type: 'number' },
        timing: { type: 'string', enum: ['next_open', 'next_close'] },
        delaySessions: { type: 'integer' },
        fractionalShares: { type: 'boolean' },
        allInBpsPerSide: { type: 'number' },
        initialCapital: { type: 'number' },
        cashReservePct: { type: 'number' },
        idleCashAnnualYieldPct: { type: 'number' },
        recognizedClauses: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              clause: { type: 'string' },
              mappedTo: { type: 'string' },
            },
            required: ['clause', 'mappedTo'],
          },
        },
        ambiguities: { type: 'array', items: { type: 'string' } },
        conflicts: { type: 'array', items: { type: 'string' } },
        unsupported: { type: 'array', items: { type: 'string' } },
      },
      required: ['summary', 'recognizedClauses', 'ambiguities', 'conflicts', 'unsupported'],
    };

    const contextLines = [
      universe && universe.length > 0 ? `Current strategy universe: ${universe.join(', ')}` : null,
      availableSymbols && availableSymbols.length > 0 ? `Available dataset symbols: ${availableSymbols.join(', ')}` : null,
      benchmarkSymbol ? `Current benchmark: ${benchmarkSymbol}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const systemInstruction = [
      'You are the strategy parser for QUANTLAB, a strict long-only, unleveraged, daily-bar quantitative backtesting engine.',
      'Convert the user’s plain-English investment rules into the requested JSON schema. Only populate fields that are explicitly mentioned or unambiguously implied by the description; omit fields that were not mentioned so existing draft settings are preserved.',
      'Rules & units:',
      '- price_return, total_return, skip_return, drawdown, volatility, downside_vol condition rightValue fields are decimal fractions (e.g. "positive return" => price_return > 0; "10% return" => rightValue: 0.10; "5% drawdown" => drawdown < -0.05).',
      '- All *Pct fields (stopLossPct, trailingStopPct, takeProfitPct, bandPct, maxWeightPct, cashReservePct, idleCashAnnualYieldPct) are percentage NUMBERS, NOT decimals (e.g. "12% trailing stop" => trailingStopPct: 12, "5% stop loss" => stopLossPct: 5, "4% cash yield" => idleCashAnnualYieldPct: 4).',
      '- rsi, stochastic_k, roc, cci, bollinger_pctb are in points (e.g. "RSI below 30" => rsi lookback 14 < 30).',
      '- Convert time expressions to trading sessions: 1 month ≈ 21 sessions, 3 months ≈ 63, 6 months ≈ 126, 9 months ≈ 189, 12 months / 1 year ≈ 252, 1 week ≈ 5.',
      '- "12-1 momentum" or "12-month return skipping last month" => skip_return with lookback: 252, skip: 21.',
      '- "close above its 200-day moving average" => leftId: "close", leftLookback: 1, op: ">", rightType: "indicator", rightId: "sma", rightLookback: 200.',
      '- Portfolio-wide conditions on the benchmark/market/index go into regimeConditions (NOT entryConditions).',
      '- Instrument selection filters go into entryConditions. Overrides to exit held positions go into exitConditions.',
      '- Hard conflicts (put in conflicts[]): short selling, leverage, margin, 2x/3x ETFs framed as leverage, options/futures, intraday/minute/tick execution, or filling at the exact same close that generated the signal.',
      '- Unsupported features (put in unsupported[]): cryptocurrencies, fundamental ratios (P/E, earnings, book value), news/sentiment, macro data not in daily OHLCV, dynamic pairs/market-neutral.',
      '- Put clarifying questions or assumed defaults into ambiguities[].',
      '- Provide concise recognizedClauses mapping short verbatim quotes to plain-English rule descriptions.',
      '- Never output code, formulas, or invented performance claims. Always preserve look-ahead-free execution (default next_open only when timing is mentioned or implied).',
    ].join('\n');

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        input: contextLines ? `${contextLines}\n\nStrategy description:\n${englishText}` : englishText,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        } as unknown as Record<string, unknown>,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Try rephrasing or use Parse Locally.' });
        return;
      }

      let decoded: unknown;
      try {
        decoded = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'Gemini returned malformed JSON. Try again or use Parse Locally.' });
        return;
      }

      // Normalize accidental decimal-fraction stop percentages (e.g. 0.12 -> 12)
      if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) {
        const obj = decoded as Record<string, unknown>;
        for (const key of ['stopLossPct', 'trailingStopPct', 'takeProfitPct']) {
          const val = obj[key];
          if (typeof val === 'number' && val > 0 && val < 1) {
            obj[key] = Math.round(val * 10000) / 100;
          }
        }
      }

      const validated = geminiExtractedStrategySchema.safeParse(decoded);
      if (!validated.success) {
        res.status(502).json({
          error: `Gemini response did not match strategy schema (${validated.error.issues[0]?.path.join('.') || 'invalid'}).`,
        });
        return;
      }

      res.json({ extracted: validated.data, model: 'gemini-helium' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) {
        res.status(403).json({
          error: 'Gemini API key error. Please check your GEMINI_API_KEY in Settings > Secrets, or use Parse Locally.',
        });
        return;
      }
      if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
        res.status(429).json({
          error: 'Gemini quota reached. Try again shortly or use Parse Locally.',
        });
        return;
      }
      res.status(502).json({
        error: `Gemini parser unavailable: ${msg}`,
      });
    }
  });

  // Batch Yahoo Finance fetcher for on-demand S&P 500 / Nasdaq-100 / DJIA historical stock loading
  // Strictly bounded to [HISTORICAL_POOL_START, HISTORICAL_POOL_END] and capped at 25 symbols/request.
  const batchFetchSchema = z.object({
    symbols: z.array(z.string().trim().min(1).max(12)).min(1).max(25),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(HISTORICAL_POOL_START),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(HISTORICAL_POOL_END),
  });

  app.post('/api/market-data/fetch-symbols', async (req, res) => {
    const parsed = batchFetchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid symbol batch request (1–25 tickers, YYYY-MM-DD dates).' });
      return;
    }
    const { symbols } = parsed.data;
    const startDate = parsed.data.startDate < HISTORICAL_POOL_START ? HISTORICAL_POOL_START : parsed.data.startDate;
    const endDate = parsed.data.endDate > HISTORICAL_POOL_END ? HISTORICAL_POOL_END : parsed.data.endDate;
    const period1 = Math.floor(new Date(`${startDate}T00:00:00Z`).getTime() / 1000) - 86400;
    const period2 = Math.floor(new Date(`${endDate}T00:00:00Z`).getTime() / 1000) + 2 * 86400;

    const round = (n: number, dp = 3) => Math.round(n * 10 ** dp) / 10 ** dp;
    const instruments: Record<string, unknown> = {};
    const missing: Array<{ symbol: string; reason: string }> = [];

    for (const rawSym of symbols) {
      const sym = rawSym.toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
      if (!sym) continue;
      // Yahoo Finance uses hyphens instead of dots (e.g. BRK.B -> BRK-B)
      const yahooSym = sym.replace(/\./g, '-');
      try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?period1=${period1}&period2=${period2}&interval=1d&events=div,splits`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        const resp = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; QUANTLAB-Research/1.0)' },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!resp.ok) {
          missing.push({ symbol: sym, reason: `HTTP ${resp.status} (delisted or unavailable on Yahoo Finance)` });
          continue;
        }
        const json = (await resp.json()) as {
          chart?: {
            result?: Array<{
              timestamp?: number[];
              indicators?: {
                quote?: Array<{ open?: number[]; high?: number[]; low?: number[]; close?: number[]; volume?: number[] }>;
                adjclose?: Array<{ adjclose?: number[] }>;
              };
              events?: {
                dividends?: Record<string, { date: number; amount: number }>;
                splits?: Record<string, { date: number; numerator: number; denominator: number }>;
              };
              meta?: { longName?: string; shortName?: string; exchangeName?: string };
            }>;
          };
        };
        const result = json.chart?.result?.[0];
        const ts = result?.timestamp ?? [];
        const quote = result?.indicators?.quote?.[0] ?? {};
        const adjArr = result?.indicators?.adjclose?.[0]?.adjclose ?? [];
        const seen = new Set<string>();
        const bars: Array<{ date: string; open: number; high: number; low: number; close: number; volume: number; adjClose?: number }> = [];

        for (let i = 0; i < ts.length; i++) {
          const date = new Date(ts[i] * 1000).toISOString().slice(0, 10);
          if (date < startDate || date > endDate || date >= PROTECTED_POOL_START || seen.has(date)) continue;
          let o = Number(quote.open?.[i]);
          let h = Number(quote.high?.[i]);
          let l = Number(quote.low?.[i]);
          let c = Number(quote.close?.[i]);
          const v = Math.max(0, Math.round(Number(quote.volume?.[i] ?? 0)));
          const adj = Number(adjArr[i]);
          if (![o, h, l, c].every((x) => Number.isFinite(x) && x > 0)) continue;
          h = Math.max(h, o, c);
          l = Math.min(l, o, c);
          if (h < l) h = l;
          seen.add(date);
          const bar: { date: string; open: number; high: number; low: number; close: number; volume: number; adjClose?: number } = {
            date,
            open: round(o),
            high: round(h),
            low: round(l),
            close: round(c),
            volume: v,
          };
          if (Number.isFinite(adj) && adj > 0) bar.adjClose = round(adj);
          bars.push(bar);
        }
        bars.sort((a, b) => a.date.localeCompare(b.date));
        if (bars.length === 0) {
          missing.push({ symbol: sym, reason: `No bars in ${startDate}..${endDate}` });
          continue;
        }
        const dividends = Object.values(result?.events?.dividends ?? {})
          .map((d) => {
            const exDate = new Date(d.date * 1000).toISOString().slice(0, 10);
            const payDate = new Date(d.date * 1000 + 3 * 86400 * 1000).toISOString().slice(0, 10);
            const amount = Number(d.amount);
            if (exDate < startDate || exDate > endDate || exDate >= PROTECTED_POOL_START || !Number.isFinite(amount) || amount <= 0) return null;
            return { symbol: sym, exDate, payDate, amount: round(amount, 4), currency: 'USD' };
          })
          .filter(Boolean);
        const splits = Object.values(result?.events?.splits ?? {})
          .map((s) => {
            const exDate = new Date(s.date * 1000).toISOString().slice(0, 10);
            const ratio = s.denominator > 0 ? s.numerator / s.denominator : 0;
            if (exDate < startDate || exDate > endDate || exDate >= PROTECTED_POOL_START || !Number.isFinite(ratio) || ratio <= 0 || ratio === 1) return null;
            return { symbol: sym, exDate, ratio: round(ratio, 5) };
          })
          .filter(Boolean);

        instruments[sym] = {
          symbol: sym,
          name: result?.meta?.shortName || result?.meta?.longName || sym,
          assetClass: 'equity',
          currency: 'USD',
          exchange: result?.meta?.exchangeName || 'US',
          tradable: true,
          sector: 'Yahoo Finance (Research Pool)',
          bars,
          dividends,
          splits,
        };
      } catch (err) {
        missing.push({ symbol: sym, reason: err instanceof Error ? err.message : 'Fetch error' });
      }
    }

    res.json({
      provider: 'Yahoo Finance',
      boundaryApplied: endDate,
      retrievedAt: new Date().toISOString(),
      loadedCount: Object.keys(instruments).length,
      missing,
      instruments,
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output missing. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QUANTLAB server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start QUANTLAB server:', err);
  process.exit(1);
});
