# QUANTLAB Project Status

**Last updated:** 2026-12-31  
**Version:** `1.0.0`  
**Status:** Complete runnable v1.0.0 build; unit tests, strict typecheck, production build, and 2-round headless browser verification passed with 0 high-severity defects remaining.

---

## Readiness Separation

| Dimension | Status | Notes |
| --- | --- | --- |
| **Software readiness** | **Ready for local use** | Core engine, UI, IndexedDB storage, Web Worker, Express server, 15/15 unit tests, strict `tsc --noEmit`, `vite build`, and headless Chromium verification (desktop `1440×900` + mobile `390×844`) all passed after the last code edit. |
| **Real data readiness** | **Requires user data / keys** | No real historical market data is bundled. Import local CSV/JSON/XLSX files (`1995-01-03` to `2016-12-14`) or configure optional `.env` provider credentials (`TIINGO_API_KEY`, `FRED_API_KEY`). |
| **Investment evidence** | **None** | Default first-launch workspace runs exclusively on synthetic practice data (`SIM_A`–`SIM_D`, `SIM_BENCH`, fixed seed `20260101`). Original user strategy remains `"Awaiting rules"`. |

---

## Verified Checks (After Last Code Edit)

- **Unit & integrity tests (`npx --yes tsx --test src/core/core.test.ts`):** **15 passed, 0 failed**.
- **Strict TypeScript (`npm run lint` / `tsc --noEmit`):** **Passed (0 errors)**.
- **Production build (`npm run build` / `vite build`):** **Passed**.
- **Audit engine checks (in-browser `Audit` → `Run Engine Check`):** **11/11 passed, 0 failed** (Sections 22A SMA-2, 22A SMA-3, 22B dividend, 22C 2:1 split, 22D 10 bp round-trip costs, 22E external cash flow, 22F buy-and-hold parity, 23 mutation invariance, 23 rolling 60-month counts, 23 boundary sentinel, and 03 cache-key stability). Interactive `SMA-3` dropdown confirmed `0 fills, ending $1200.00`.
- **Browser verification (headless Chromium, 2 rounds, 0 console errors, 0 warnings):**
  - Round 1 caught and we fixed: (1) duplicate `"Practice Momentum Top-2 (Initial)"` run created on StrictMode double-mount/reload (fixed with deterministic ID `run_practice_initial`, shared seed promise, and `db.deleteRun` deduplication); (2) unlayered `.ql-*` CSS overriding Tailwind v4 responsive utilities (`hidden`, `lg:hidden`), which caused mobile `390×844` CommandBar icon overlap and a duplicate desktop hamburger icon (fixed by wrapping `.ql-*` rules inside `@layer components` and shortening mobile `Run Backtest` to `Run`); (3) KPI tile sub-label truncation at `1440×900` and `390×844` (fixed by stacking delta and benchmark lines and shortening the repeated `SIM_BENCH:` prefix to `Bench:`).
  - Round 2 confirmed all fixes visually and programmatically: `desktopHamburgerVisible: false`, reload idempotency (`1 → 1`, after editing Max holdings `2 → 3` and running `2 → 2`), Research workspace shows `"Original Investment Strategy — Awaiting rules"`, dark and light themes render cleanly, and mobile `390×844` has clean top bar spacing and zero horizontal overflow (`scrollWidth === 390`).
- **Dependency lockfile note:** No `package-lock.json` is committed in this workspace, so `npm audit` was not run.

---

## Remaining Unverified / Optional Items

See `FEATURE_MATRIX.csv` for full row-level breakdown:
- Live optional provider fetches (`Stooq`, `Tiingo`, `FRED`) and opt-in AI parser (`/api/parse-strategy`) require local credentials/network access.
- Secondary interactive controls not individually clicked during the 2-round sweep (unapplied English draft reload persistence, mid-run cancellation on 500+ symbols, live file upload, backup JSON export/restore preview, Customize drawer, `⌘K` palette, and additional viewports `2560×1440`..`768×1024`).

---

## Next Action / Resume Instruction

Import your own historical OHLCV files (`1995-01-03` through `2016-12-14`) in **Data Manager** inside the **Research** workspace, then author your original strategy rules in **Strategy Builder** before running real-data research.
