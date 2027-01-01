# Changelog

## [1.0.0] - 2026-12-31

### Added
- **Core engine & math (`src/core/`):**
  - Deterministic chronological backtest engine with splits, dividend receivables/payments, idle cash yield, external cash flows, next-open/next-close fills, affordability caps, FIFO lot matching, stops, decision traces, benchmark parity, and accounting identity checks.
  - 36 strictly causal indicators and 20 educational strategy templates (including Blank, editable Practice example, and `"Awaiting rules"` original user placeholder).
  - Independent reference arithmetic (`reference.ts`) and 11 exact automated engine checks (`checks.ts`) covering Sections 22A–F, 23, and cache-key stability, plus interactive 4-session gap test (`SMA-2` / `SMA-3`).
  - Analytics suite: metric registry, drawdown episodes, annual/monthly returns, XIRR, rolling window suite, and cache key hashing.
  - Research suite: walk-forward analysis, regime stats, stress tests, paired block bootstrap, bounded grid search, complexity profile, and Monte Carlo simulation.
  - Deterministic synthetic OHLCV generator for the 15-year Practice dataset (`SIM_A`–`SIM_D`, `SIM_BENCH`, seed `20260101`) plus 510+ instrument scalability fixture.
  - Local deterministic English strategy parser, plain-English rule sheet generator, and strategy diffing.
  - CSV/JSON/XLSX market data import with 10 MB size cap, Zod validation, and `2016-12-14` historical boundary gate.
  - Exports: formula-injection-safe CSVs (daily, trades, ledger), 8-sheet Excel workbook, and self-contained offline HTML report with linear/log toggle.
- **Storage, worker & server:**
  - IndexedDB persistence (`idb`) across 8 stores with `BroadcastChannel` sync, quota estimation, and checksum-verified backup/restore preview & apply.
  - Web Worker (`engine.worker.ts`) for non-blocking backtests, stress, grid, and Monte Carlo jobs with progress and cancellation.
  - Express server (`server.ts`) with `/api/health`, allowlisted `/api/provider/fetch` with boundary gate, and optional opt-in `/api/parse-strategy`.
- **Workstation UI (`src/`):**
  - High-density dark and light workstation themes using exact design tokens and locally bundled `@fontsource` typography (`Plus Jakarta Sans`, `Public Sans`, `JetBrains Mono`).
  - Five isolated workspaces (`practice`, `research`, `results`, `locked`, `forward`), command bar, collapsible inspector with pending-edit diffs, and command palette.
  - Views: Overview, Strategy Builder (English/Visual/Rules), Compare, Can I Trust This?, Analytics (Performance, Risk, Holdings, Trades & Cash, Decision Trace, Rolling), Research, Library (Templates, Data Manager), and System (Audit, Settings, Backups).
  - ECharts visualizations for wealth/drawdown and heatmaps.
- **Documentation & verification:**
  - Added `MASTER_SPEC.md`, `README.md`, `FEATURE_MATRIX.csv`, `RESEARCH_PROTOCOL.md`, `DECISIONS.md`, `CHANGELOG.md`, and `PROJECT_STATUS.md`.
  - Added 15 automated unit and integrity tests in `src/core/core.test.ts`.
