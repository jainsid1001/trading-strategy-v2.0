# QUANTLAB

Private, autonomous quantitative investment research workstation for an individual investor. Built for long-only, unleveraged, traditional assets with deterministic backtesting, strict historical boundary controls, local IndexedDB persistence, and full auditability.

> **Important distinction:** On first launch, QUANTLAB opens on **synthetic practice data** (`SIM_A`–`SIM_D`, `SIM_BENCH`, fixed seed `20260101`). Practice outputs are labeled `"Synthetic practice data • No investment evidence"`. Software readiness does not imply real-data readiness or live investment evidence.

---

## Scope & Guardrails

- **Permitted scope:** Long-only, unleveraged traditional asset research (equities, ETFs, funds, bonds, cash equivalents).
- **Excluded scope:** No cryptocurrency, no short selling, no margin/leverage, no brokerage connections, and no real-money order routing.
- **Historical boundary:** The real historical research pool spans `1995-01-03` through `2016-12-14` inclusive. Dates from `2016-12-15` onward are protected and blocked in the engine, file imports, and server routes inside the `research` workspace.
- **Isolated workspaces:** `practice`, `research`, `results` (read-only), `locked` (closed holdout), and `forward` (prospective immutable register).
- **Privacy & offline operation:** No external runtime fonts, no analytics, and no telemetry. UI fonts (`Plus Jakarta Sans`, `Public Sans`, `JetBrains Mono`) are bundled locally via `@fontsource`. All datasets, strategies, runs, and drafts are stored locally in IndexedDB.

---

## Quick Start (Local)

### Prerequisites
- Node.js 20+ and npm 10+

### Install & Launch

**macOS / Linux:**
```bash
npm install
npm run dev
```

**Windows (PowerShell):**
```powershell
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. The app opens directly into the populated **Practice** workspace and runs the editable Practice example strategy through the production engine (no landing page, login, or modal tour).

### Stop the Server
Press `Ctrl+C` in the terminal running `npm run dev`.

### Production Build & Run
```bash
npm run build
npm start
```
`npm start` serves the compiled `dist/` bundle alongside `/api/*` via Express on `PORT` (default `3000`).

---

## Available Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `dev` | `tsx server.ts` | Start Express + Vite middleware dev server on port 3000 |
| `build` | `vite build` | Build client bundle into `dist/` |
| `start` | `NODE_ENV=production node --import tsx server.ts` | Serve production build + API routes |
| `test` | `tsx --test src/core/core.test.ts` | Run deterministic unit & integrity tests (`node:test`) |
| `typecheck` | `tsc --noEmit` | Run strict TypeScript type check |
| `lint` | `tsc --noEmit` | Alias for strict TypeScript validation |
| `preview` | `vite preview` | Preview built static bundle without Express API routes |
| `clean` | `rm -rf dist server.js` | Remove compiled artifacts |

---

## First Five Minutes Workflow

1. **Inspect Practice Overview:** Review the auto-run Practice example (`SIM_A`–`SIM_D`, 126-session price return, positive filter, top 2, alphabetical tie-break, equal weight, else cash, next open) across 15 complete years (`2001-01-02` to `2015-12-31`). Your original user strategy remains in `"Awaiting rules"` status.
2. **Edit & Compare:** Change **Max holdings** from `2` to `3` in the right Inspector. Verify the pending-edit diff appears without overwriting saved results, click **Run Backtest**, then switch to **Compare** to inspect both runs side by side.
3. **Inspect Trades & Decisions:** Open **Trades & Cash** or **Decision Trace** and click any row to inspect exact order sizing, fills, fees, and eligibility reasons in the Inspector.
4. **Verify Engine Math:** Open **Audit** and click **Run Engine Check** to execute all 11 isolated exact-answer checks (Sections 22A–F, 23, and cache-key stability) through production code. Toggle the 4-session gap test dropdown between `SMA-2` and `SMA-3`.
5. **Explore Trust & Validation:** Open **Can I Trust This?** to inspect evidence-backed gates, and open **Data Manager** to import your own historical OHLCV files (CSV/JSON/XLSX) when ready.

---

## Architecture

```text
├── server.ts                  # Express server: /api/health, /api/provider/fetch, /api/parse-strategy
├── src/
│   ├── main.tsx               # App bootstrap + bundled @fontsource font imports
│   ├── index.css              # Tailwind v4 + dark/light design tokens, print styles
│   ├── App.tsx                # Workstation shell, workspace banners, job progress, toasts
│   ├── core/                  # Pure TypeScript domain logic (zero DOM imports, unit-tested)
│   │   ├── types.ts           # Domain interfaces & unions
│   │   ├── constants.ts       # Version pins, historical boundary, execution profiles, presets
│   │   ├── engine.ts          # Deterministic chronological backtest engine & accounting checks
│   │   ├── analytics.ts       # Metrics registry, drawdowns, XIRR, rolling windows, calendar tables
│   │   ├── indicators.ts      # 36 causal technical/statistical indicators
│   │   ├── research.ts        # Walk-forward, regimes, stress tests, bootstrap, grid, Monte Carlo
│   │   ├── checks.ts          # Exact engine checks (22A–F, 23) & trust-evidence evaluation
│   │   ├── reference.ts       # Independent reference arithmetic (isolated from engine/analytics)
│   │   ├── parser.ts          # Local deterministic English parser, plain-English sheet, diffing
│   │   ├── templates.ts       # Practice example, placeholder user strategy, 20 templates
│   │   ├── synthetic.ts       # Deterministic Mulberry32 OHLCV generator (practice + 510+ scale)
│   │   ├── data.ts            # CSV/JSON/XLSX import, validation, boundary gate, formula escaping
│   │   ├── export.ts          # CSV, 8-sheet Excel workbook, self-contained offline HTML report
│   │   ├── schemas.ts         # Zod runtime validation schemas
│   │   ├── calendar.ts        # Trading calendar & rebalance schedule generator
│   │   ├── format.ts          # Tabular numeric formatters
│   │   ├── rng.ts             # Seeded Mulberry32 PRNG, canonical JSON, sync hash
│   │   └── core.test.ts       # 15 node:test automated verification suites
│   ├── storage/db.ts          # IndexedDB wrapper (idb), BroadcastChannel sync, checksum backups
│   ├── worker/engine.worker.ts# Web Worker for non-blocking backtests, stress, grid, Monte Carlo
│   ├── store/AppContext.tsx   # React state provider, draft persistence, undo/redo, worker dispatch
│   ├── components/            # Shared UI primitives, ECharts wrappers, sidebar, inspector, palette
│   └── views/                 # Overview, StrategyBuilder, Compare, Trust, Analytics, Research, Library, System
└── MASTER_SPEC.md             # Verbatim 25-section specification
```

---

## Optional Server-Side Providers & AI Parsing

Copy `.env.example` to `.env` if you want to enable optional server-side market data providers or AI-assisted English rule parsing. **QUANTLAB works fully offline with zero API keys.**

```bash
cp .env.example .env
```

- `TIINGO_API_KEY` — Optional Tiingo daily OHLCV fetch via `/api/provider/fetch`
- `FRED_API_KEY` — Optional FRED macro series fetch via `/api/provider/fetch`
- `ALPHAVANTAGE_API_KEY` — Reserved optional provider key
- `GEMINI_API_KEY` — Optional opt-in English-to-rules parsing via `/api/parse-strategy` (uses `gemini-helium` with `store: false`; falls back cleanly to the local deterministic parser when unset)
- `stooq` and `fixture` providers are allowlisted without keys inside `/api/provider/fetch`

All provider keys remain strictly server-side in `process.env` and are never exposed to the browser. `/api/provider/fetch` restricts outbound requests to an explicit allowlist of providers and enforces the `2016-12-14` boundary gate on `research` workspace requests.

---

## Backups & Exports

- **Checksummed JSON backups:** Export and restore the full IndexedDB state (datasets, strategies, runs, drafts, ledger, forward register, layouts) from **System / Settings**. Restores validate schema and checksum integrity and show a preview before applying.
- **Data exports:** Daily equity CSV, trades CSV, ledger CSV, multi-sheet Excel workbook (8 typed sheets), and a self-contained offline HTML report (zero network requests, interactive linear/log toggle). All CSV cells are escaped against spreadsheet formula injection (`=`, `+`, `-`, `@`).

---

## Versioning & Known Limits

- **Current version:** `1.0.0` (see `src/core/constants.ts` for pinned engine/schema version constants).
- **Local storage quota:** IndexedDB capacity depends on browser and disk availability (large 500+ symbol daily datasets should be backed up periodically).
- **Upload limit:** Uploaded CSV/JSON/XLSX market files are capped at `10 MB`.
- **Single-user workstation:** Synchronizes across open tabs via `BroadcastChannel`, but does not include cloud sync or multi-user authentication.
- **Real-data status:** No live paid market data is bundled. Users must import local historical files or configure optional server-side providers to run real-data research.
- **Lockfile / audit note:** This workspace uses `package.json` without a committed `package-lock.json`; run `npm install --package-lock-only && npm audit --omit=dev` locally if your workflow requires lockfile auditing.
