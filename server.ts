import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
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

  // Optional opt-in Gemini strategy parser (Section 07). All core features work without this.
  app.post('/api/parse-strategy', async (req, res) => {
    const parsed = geminiParseRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Explicit opt-in confirmation and valid English strategy text are required.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Use the built-in local deterministic parser instead.',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const schema = {
        type: 'object',
        properties: {
          universe: { type: 'array', items: { type: 'string' } },
          frequency: { type: 'string', enum: ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'annual'] },
          anchor: { type: 'string', enum: ['last_trading_day', 'first_trading_day', 'friday', 'monday'] },
          rankingIndicator: { type: 'string', enum: ['price_return', 'total_return', 'volatility', 'rsi', 'vol_adj_momentum', 'sma'] },
          lookback: { type: 'integer' },
          direction: { type: 'string', enum: ['desc', 'asc'] },
          requirePositiveReturn: { type: 'boolean' },
          maxHoldings: { type: 'integer' },
          weighting: { type: 'string', enum: ['equal', 'inverse_vol', 'rank'] },
          timing: { type: 'string', enum: ['next_open', 'next_close'] },
          notes: { type: 'string' },
        },
        required: ['frequency', 'maxHoldings', 'timing'],
      };

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'Extract long-only, unleveraged quantitative investment strategy parameters from the user description into the requested JSON schema. Never output code or formulas. Never compute financial returns.',
        input: parsed.data.englishText,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        } as unknown as Record<string, unknown>,
      });

      const outputs = (interaction as unknown as { outputs?: Array<{ text?: string }> }).outputs ?? [];
      const textOut = outputs.find((o) => typeof o.text === 'string')?.text ?? '{}';
      const extracted = JSON.parse(textOut);
      res.json({ extracted, model: 'gemini-helium' });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? `Gemini parser unavailable: ${err.message}` : 'Gemini parser failed.',
      });
    }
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
