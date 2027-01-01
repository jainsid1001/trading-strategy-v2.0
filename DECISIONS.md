# Architectural & Design Decisions

## D-01: Pure Core Logic Module Separation (`src/core/`)
- **Decision:** Keep all backtesting, accounting, indicator math, analytics, research tools, parsing, validation, and export builders inside pure TypeScript modules with zero DOM or React imports.
- **Rationale:** Enables deterministic execution in both the browser Web Worker and Node's built-in `node:test` runner (`npx tsx --test`), ensuring fast regression checks and identical production arithmetic in Audit checks.

## D-02: Independent Reference Arithmetic (`src/core/reference.ts`)
- **Decision:** Implement reference math for the Section 22 checks without importing `engine.ts` or `analytics.ts`.
- **Rationale:** Prevents circular self-verification where a bug in production math would pass by checking itself against itself.

## D-03: Strict Causal Indicator Evaluation
- **Decision:** `evaluateIndicatorAt(bars, rawIdx, ...)` computes every indicator using only bars at index `<= rawIdx`. Signals formed on close execute on the next session open (or next close) with affordability capping.
- **Rationale:** Eliminates lookahead bias structurally; verified by the Section 23 future-data mutation test plus a deliberately leaky negative control.

## D-04: Historical Boundary Gate at Multiple Layers
- **Decision:** Enforce the `2016-12-14` inclusive ceiling for `research` workspaces simultaneously in `src/core/engine.ts`, `src/core/data.ts` (file imports), and `server.ts` (`/api/provider/fetch`).
- **Rationale:** Defense-in-depth ensures protected holdout dates (`2016-12-15` onward) cannot leak into research runs through UI state, uploaded files, or server proxy calls.

## D-05: Local-Only Persistence via IndexedDB (`idb`)
- **Decision:** Store datasets, strategies, runs, drafts, ledger entries, forward-test records, and layouts in browser IndexedDB with `BroadcastChannel` tab sync and checksum-verified JSON backup/restore.
- **Rationale:** Matches the private single-investor workstation requirement with zero external database dependency, zero login friction, and offline operation.

## D-06: Locally Bundled Fonts & Zero Runtime Telemetry
- **Decision:** Bundle `Plus Jakarta Sans`, `Public Sans`, and `JetBrains Mono` via `@fontsource` imports in `src/main.tsx`.
- **Rationale:** Preserves high-legibility typographic hierarchy and tabular numeric alignment without making any external font or network requests at runtime.

## D-07: Web Worker Offloading & Stale-Response Guard
- **Decision:** Execute backtests, stress suites, bounded grid searches, and Monte Carlo simulations inside `src/worker/engine.worker.ts` with request IDs, progress messages, and cancellation.
- **Rationale:** Keeps the UI responsive during larger simulations and prevents late responses from overwriting newer runs.

## D-08: Optional Server-Side Providers & Opt-In AI Parser
- **Decision:** Route external market data fetches (`/api/provider/fetch`) and optional English-to-rules parsing (`/api/parse-strategy`) through Express using server-side `process.env` credentials and an explicit provider allowlist. Use `gemini-helium` with `store: false` for optional parsing, defaulting cleanly to the local deterministic parser when no key is set.
- **Rationale:** Keeps API keys out of browser code, prevents arbitrary outbound URL fetching, and preserves full no-key offline usability.

## D-09: Safe CSV Export & Self-Contained Offline HTML Report
- **Decision:** Escape leading `=`, `+`, `-`, `@` characters in CSV exports via `escapeCsvCell`, and bundle HTML reports with inline styles and zero external links (including linear/log toggle).
- **Rationale:** Protects against spreadsheet formula injection and guarantees exported reports open cleanly with networking disabled.
