QUANTLAB | Google AI Studio master build prompt

01. Build the product

Create QUANTLAB from scratch in this new Google AI Studio web app. Work entirely in this project. No existing repository, previous chat, legacy files, accounts, API keys or private market data are prerequisites. Leave other projects untouched.

Build a private quantitative investment research workstation for an individual investor. I want to describe a strategy in English or build it with dropdowns, inspect exactly what it would buy and why, test it against dividend-reinvested SPY, compare alternatives, challenge its results and save the whole investigation without programming.

Generate the working files, run the app in Preview, exercise the workflows, inspect rendered output where possible and fix defects. Keep building after the plan and first screen. This is the sole product specification for this new build. Do not wait for an old handoff or migration files. Preserve this full specification as MASTER_SPEC.md and track every requirement in FEATURE_MATRIX.csv. Follow the delivery order in section 25. If an integration is unavailable, complete all independent work. Never pass off a mockup, hardcoded metric or empty button as a feature.

Accuracy, reproducibility and honest limitations take priority over favorable performance. An answer of insufficient evidence is valid. Keep the application long-only, unleveraged and focused on traditional assets. Exclude cryptocurrency, short selling, brokerage connections and real-money orders. No publishing, paid resources, account provisioning or external transmission of private research without explicit owner authorization.

02. Make the first five minutes useful

Open directly to the populated Practice workspace on the first visit and restore the last safe workspace on return. The first thing I should be able to do is change a rule, run it, see what changed and click a trade to understand why. No landing page, mandatory sign-in or tour.

Create isolated Practice, Research, Results, Locked Evaluation and Forward Testing workspaces. Results is read-only. On first launch, run this editable Practice example through the production engine.

“On each month's last trading close, rank SIM_A, SIM_B, SIM_C and SIM_D by 126-session price return. Among those with positive returns, select up to two, breaking ties alphabetically. Allocate equally among those selected. Otherwise hold cash. Trade at the next session's open.”

Generate 15 complete years of deterministic fictional daily OHLCV for those instruments and SIM_BENCH, with a fixed seed, varied trends, drawdowns, gaps and recoveries. Include extra warm-up history. Use coherent bars. Never select a seed for attractive performance. Display “Synthetic practice data • No investment evidence” on every practice view and export. Never attach real tickers, issuer names or claims to generated data.

Show the actual results of running the example. Let me change two holdings to three, review the rule difference, rerun, compare, inspect a changed trade, save both, reload and restore my layout. Include a blank workspace, a CSV template and a clear path into real research. Practice never counts toward research trials or appears in real results. My original investment strategy is unspecified. Leave its status “Awaiting rules” until I supply and approve it.

03. Architecture and persistence

Use React, strict TypeScript, reusable accessible components, CSS design tokens, ECharts or an equivalent interactive chart library, a Web Worker for heavy calculations and Node.js for server-only integrations. Use the supported AI Studio project setup. Include a lockfile, runnable development, type-check, test, build and start scripts, and instructions for running the downloaded project locally on Windows, macOS and Linux. Keep the preview functional throughout.

Use shared runtime validation at each trust boundary. Keep secrets out of source control, logs, downloads and client code. Limit upload size safely, validate file content and resource use, and allow only configured provider endpoints. Do not store credentials in layouts or backups. No external runtime fonts, analytics, telemetry or third-party authentication by default. Offer a one-command local launcher, a documented stop procedure and a first-run health check for storage, workers, data and optional integrations.

One production flow governs the whole app.

Authorized providers or imports → date and availability gate → normalization and quality checks → versioned eligible data.
English, Visual or Rules → one reviewed strategy schema.
Eligible data + approved rules + execution policy → deterministic engine → accounting checks → immutable run → shared analytics → dashboards, comparisons, reports and evidence.

Keep modules for data, schema, indicators, calendar, orders, accounting, analytics, research, verification, storage, reports and UI. Maintain one production implementation per financial definition. UI code formats and displays results. A separate reference implementation verifies selected calculations independently. An AI model never computes financial results or decides whether a check passed.

Use IndexedDB for local datasets, versioned rules, drafts, jobs, runs, evidence, layouts and settings. Store large histories in chunks. Use atomic publication, versioned migrations, writer coordination between tabs, cancellation, idempotent retries and recovery from interruption. Warn about quota limits, browser clearing and origin changes. Never claim browser storage is permanent or tamper-proof. Provide portable versioned backup, integrity verification, isolated restore, conflict preview and rollback. Never rely on a preview server's temporary disk for permanent records.

Record a run ID, parent, family, type, configuration, benchmark, execution policy, dates, timestamps, time zone, dataset fingerprints, source versions, calendar, protocol, engine, analytics, schema, UI and report revisions, code identity, dependencies and random seeds. Save decisions, orders, fills, daily positions, cash flows, returns, valuations, metrics, warnings and checks. Preserve unsuccessful and cancelled jobs. Results are append-only. A correction produces a linked revision. Include every result-affecting input in cache keys. A prose or theme edit must not invalidate numerical replay.

04. Visual direction

Design an original, calm financial workstation. Aim for the chart interaction of TradingView, research density of Koyfin, navigational clarity of Linear and careful typography of Stripe. Create an original identity and icons. Keep branding small. Avoid imitating any proprietary screen.

Use a graphite canvas, a single dominant analytical plot, restrained separators, aligned baselines, tabular figures and a narrow inspector. Let the data provide the visual interest. Avoid marketing copy, hero sections, gradients, glass, glow, giant numbers, emoji, sparkle icons, artificial confidence meters, decorative donuts, confetti, animated counters, excessive pills, floating card grids and nested cards. Reserve saturated colors for financial series, warnings and the primary action.

Start with these adjustable design tokens.

Dark theme
Canvas #0D0F12, sidebar #101216, surface #14171C, raised surface #1B2027, border #2A3039, main text #ECEFF3, secondary #A6AFBC, accent #659CFA, positive #39BC91, negative #EF7078, caution #D9A441.

Light theme
Canvas #F5F6F8, sidebar #F9FAFB, surface #FFFFFF, secondary surface #F1F3F6, border #D9DEE6, text #171B22, secondary #505A69, accent #275FD3, positive #087F5B, negative #C43D4B, caution #946200.

Use a clear solid blue strategy line and dashed silver-gray benchmark. Additional series use muted amber, teal and violet with distinct strokes. Keep series identity stable across pages. Adjust contrast for each theme. Use solid versus dashed lines, persistent names and consistent colors from the run list to overlays and reports. Pair color with labels, signs or patterns. Check WCAG 2.2 AA contrast, focus, keyboard access, zoom, reduced motion, screen-reader labels and textual alternatives to charts.

Use locally bundled Inter, Geist or a good system sans, tabular numerals and restrained monospace for IDs. Page titles 22–26px, sections 16–18px, chart titles 14–16px, KPI values 24–30px, body 14px, tables 13–14px, axes and metadata 12–13px. Use medium weight selectively. Align decimals and right-align numbers. Distinguish +2.10 pp, +2.10%, $2,100 and 2.10×. Support full and compact currency and adjustable precision.

Use a 4px spacing scale, 16–24px main gutters, 4–8px control radii and 8–10px panel radii. Prefer shared surfaces. Use 100–150ms hover and 150–220ms panel transitions. Never delay access to values for an animation.

05. Layout and navigation

At 1440×900, show a 224px collapsible sidebar, 52–60px command bar, one six-metric strip, a large wealth chart with aligned drawdown strip and an optional 300–340px right inspector. Keep the primary chart, period selector and Run Backtest action visible together. Collapse navigation to about 56px when needed. At smaller widths move the editor into an accessible drawer, stack analytics and offer full-screen charts. Avoid page-wide horizontal scrolling.

Group navigation as follows. Use tabs inside groups where helpful.

Workspace — Overview, Strategy Builder, Compare, Can I Trust This?
Analytics — Performance, Rolling Returns, Risk, Portfolio, Trades and Cash.
Research — Validation, Market Regimes, Robustness, Optimization, Monte Carlo, Factor Analysis, Forward Testing.
Library — Strategies, Templates, Experiments, Data Manager, Reports.
System — Audit, Settings, Help and Metric Glossary.

The command bar includes strategy, run, benchmark, dates, research mode, cutoff, Run Backtest and compact Customize and Export actions. Make one primary action prominent. Keep current versus pending configuration obvious. Use the inspector for rule editing, trade details, indicator math, chart settings and evidence. Retain context when navigating back.

Provide recent runs, favorites, folders, tags, search and Ctrl/Cmd+K command palette. Support contextual save, run, undo, redo, Escape, keyboard navigation and a shortcut reference. Prevent shortcuts from consuming text input or authorizing protected actions.

Use informative empty, loading, cancelled, success, stale and error states. Preserve user inputs on failure. Explain the affected data or field, corrective action and expandable details. Show real stage, elapsed time and measured progress only. Long jobs must remain cancellable. A delayed response cannot replace a newer selected run.

06. Dashboard, charts, tables and customization

Default summary strip shows ending wealth, CAGR, net CAGR difference, maximum drawdown, Sharpe and annualized volatility. Give benchmark values, differences, units and formula access. The main wealth chart dominates. Beneath it show drawdowns, relative wealth, rolling excess, annual results and a monthly heatmap. Include a compact explanation of incremental wealth, additional risk, largest weakness and evidence limitations.

Implement synchronized crosshairs, tooltips, series visibility, date brushing, pan, zoom/reset, full screen, touch, dollar/percentage, linear/log where valid, trade markers, event and regime overlays, drawdown shading, annotations and PNG/SVG export. Keep tooltips on screen. Preserve extrema during visual downsampling. Use full-resolution data for metrics. Chart zoom never changes the analysis period. Recalculating a subperiod retains the holdings at its boundary. Fresh entry is a separate run.

Provide 1M, 3M, 6M, YTD, 1Y, 3Y, 5Y, 7Y, 10Y, 15Y, 20Y, maximum eligible and custom dates. Distinguish display changes, recalculations on a saved path and changes requiring a new backtest. Clearly label full-run versus selected-period statistics everywhere.

Tables need sticky headers, pinned identifiers, sort, filters, search, resize, reorder, visibility, copy, keyboard selection, saved column sets, export selected rows and virtualization for long histories. Show missing, zero, undefined, excluded and insufficient evidence differently.

Customize mode reveals a widget library, grid, drag and resize handles plus keyboard alternatives. Add, reorder, duplicate, hide, restore and resize widgets. Configure chart type, series, colors, line style, horizon, metric, precision, legend, axes, grid, density and font size. Include undo, redo, cancel, save, copy, rename, confirmed delete, reset and validated JSON import/export. Hide editing controls in normal use. Save layouts independently from rules. A widget requiring new research must request a run.

Provide dark, light and system modes and presets for Executive, Long-Term Investor, Performance, Investment Horizons, Risk, Research, Strategy Development, Trading Costs and Minimalist.

07. No-code strategy creation

Support three synchronized views of one declarative strategy schema.

English — “Describe your investment strategy.” Preserve original text, parse supported language locally and display a live plain-English rule sheet. Implement the full Practice example locally and support parameter variations. Show recognized clauses, unanswered decisions, conflicts, data dependencies and unsupported wording. Ask concise material questions. Require explicit review before applying generated rules.

Visual — Provide Simple and Advanced modes with searchable security lists, dropdowns, numeric inputs paired with sliders, toggles, dates, weight editors and expandable sections. Show units, limits, defaults, original value, current value, reset and validation. Group universe, signals, ranking, portfolio, rebalance, risk, costs and cash flows.

Rules — Provide an ordered tree with IF, ELSE IF, ELSE, nested AND/OR/NOT, comparisons between values, indicators, securities and portfolio metrics, between, crosses, increases/decreases, percentiles and top/bottom N. Support include, exclude, buy, sell, hold, rank, target weights, rebalance, cash and defensive allocation. Allow keyboard and drag reordering, grouping, duplication, enabling and disabling. Define rule priority, simultaneous conflicts, missing values, warm-up, ties, insufficient candidates, entry, exit, reentry and cooldown behavior.

Use a common typed schema and allowlisted interpreter. Reject arbitrary executable expressions, invalid weights, cycles, incompatible frequencies, unsupported execution assumptions and future information. Round-trip equivalent rules across editors and JSON without losing semantics. Warn before any lossy conversion. Preserve unapplied English and structured edits independently during navigation, reload, run switching and mode changes. Offer Save, Discard and Stay. Saving a draft never executes it.

Optionally use the current Google Gen AI SDK through a server-only endpoint with a configured Gemini model and structured JSON schema. Use AI Studio Secrets for GEMINI_API_KEY. Require explicit opt-in and show what text will be sent. Do not send private datasets, holdings or history by default. Validate syntax and financial meaning locally before approval. Never execute model-generated code, SQL or formulas. Handle absent keys, malformed output, timeouts and quotas gracefully. All core functions must work with Gemini disabled.

08. Strategy and investment library

Support hold, fixed allocation, trend, momentum and general conditional strategies. Provide editable educational templates for buy-and-hold, equal weight, 60/40, SMA crossover, relative/absolute/dual momentum, momentum stocks, sector and ETF rotation, tactical allocation, low volatility, defensive rotation, trend following, risk parity, dividends, dividend growth, value, quality, growth and multifactor investing. Include Blank. Explain rules, risks and data needs. Never auto-test the library or label templates profitable.

Support individual stocks, ETFs, sectors, REITs, international exposures, Treasuries, bonds, cash equivalents, precious metals and commodities via supported instruments. Distinguish tradable assets from index signals. Support saved and imported universes, historical S&P 500, Nasdaq-100, Dow and Russell membership where covered. Filter by date, permanent ID, country, currency, exchange, security type, sector, industry, market cap, price, liquidity, volume, volatility, history, profitability, dividends and exclusions.

Register each indicator with formula, unit, frequency, lookback, lag, warm-up, missing-data rules, required fields and an independent test. Include at least 22 technical or risk indicators. Cover price and total-return momentum, absolute and relative strength, skipped periods, SMA, EMA, WMA, crossovers, RSI, MACD, ATR, historical volatility, Bollinger Bands, stochastic, CCI, ROC, average and relative volume, OBV, 52-week highs/lows, Donchian channels, drawdown, downside risk, beta, correlation, regression slope, R-squared, momentum consistency, rolling Sharpe and volatility-adjusted momentum.

Support valuation, profitability, growth, financial strength and dividends with point-in-time records. Include P/E, forward P/E only with historical forecast vintages, P/B, P/S, EV/EBITDA, PEG, earnings and free cash flow yields, ROE, ROA, ROIC, margins, revenue/EPS/earnings/free cash flow growth, debt, liquidity, interest coverage, dividend yield, payout and growth history.

Provide ascending/descending, percentile, sector-relative, weighted composite and risk-adjusted ranks. State how different scales are normalized. Support equal, custom, fixed-dollar, cap, rank, momentum, inverse-volatility, risk-budget and volatility-target weights. Implement holdings count, min/max position, sector, industry, country, cash, correlation and exposure limits, buffers and turnover constraints. Flag infeasible allocations. Keep unused capital in cash.

Include daily, weekly, biweekly, monthly, bimonthly, quarterly, semiannual, annual, offset, custom, threshold and signal schedules. Support first/last trading day, weekday, staggered sleeves, partial rebalance and minimum holds. Implement trend, breadth, volatility, drawdown, defensive, stop-loss, trailing-stop and take-profit rules only with sufficient evidence for execution. Do not infer intraday ordering from a daily bar.

09. Historical boundaries and data sources

The real historical research pool starts January 3, 1995 where available and ends December 14, 2016 inclusive. December 15, 2016 onward is excluded from historical research. This boundary preserves an earlier study's protected period. Do not recalculate a 75/25 split, move the cutoff on refresh or truncate eligible data again. Use earlier coverage only for authorized warm-up. Never import existing protected archives. A new app does not restore unseen history.

Restrict provider requests at source and validate inputs before storing, caching, summarizing or exposing them. Provide a clear schema for prefiltered files and reject out-of-scope imports. A session date inside the boundary is insufficient if a value or revision was only knowable later. Never use a later-adjusted series that leaks protected events into earlier decisions. Enforce the boundary in every server route, worker, preview, date picker, drill-down, export, simulation, optimization, assistant and backup restore. Do not return protected data to the browser and hide it with CSS. Disable providers that cannot honor the boundary. Test enforcement with isolated synthetic sentinels. The real release remains closed. Practice and prospective records have separate stores and policies.

Build a Data Manager with manual imports AND working provider acquisition when authorized access exists. Support CSV, column-oriented JSON, XLSX and Parquet, downloadable templates, mapping, preflight, actionable row errors, refresh, retry, cancellation, caching and dataset version comparison. Implement a provider interface for capabilities, credentials, date coverage, download, normalization, provenance and diagnostics. Build at least one end-to-end market price connector using a documented permitted date-bounded API. Test with fixtures and separately show whether live access was verified. No scraping around restrictions, secret keys in client bundles, automatic purchases or paid endpoints without permission.

Use the following source policy.

- Stocks and ETFs. Evaluate authorized Tiingo, Financial Modeling Prep, Nasdaq Data Link, Alpha Vantage, Stooq or suitable alternatives. Support authorized Yahoo Finance/yfinance exports as exploratory inputs with explicit adjustment settings. Cross-check independent quotes and official issuer distributions. Separate NAV from tradable prices.
- Equity universes. Use licensed point-in-time membership and delisting records such as authorized CRSP or Norgate extracts. For GitHub-hosted data inspect original source, license, method, corrections, coverage and independent samples. Pin commit and file fingerprint. Never execute downloaded code.
- Company data. Use SEC EDGAR or authorized equivalents with acceptance timestamps, original reports, amendments and restatements. Store fiscal period separately from the time investors could know the value.
- Rates, inflation and macro. Use appropriate FRED observations and ALFRED vintages with release dates, day counts, quote basis and revisions. For factor attribution use authorized Kenneth French datasets or documented equivalents with correct dates and units. Respect the historical boundary for every source.

Record provider, source, retrieval time, instrument ID, exchange, calendar, time zone, currency, units, adjustment conventions, permitted use, snapshot version, coverage, gaps, validation and fingerprint. Version refreshes. Explain differences in source data, rules, code, calendar and affected trades between runs. Never silently splice, average, proxy or backfill providers.

10. Data readiness before a run

Support raw daily OHLCV, splits, dividends with ex-date and payment date, stable IDs, ticker history, effective membership, sector history, delisting proceeds, cash rates, benchmarks and time-stamped fundamental or macro facts. Handle different inception dates, sparse histories, holidays, exceptional closures, suspensions and individual warm-up. Test scalable ingestion with more than 500 fictional instruments. Report actual size and runtime limits.

Document required columns, types and example rows using fictional IDs. Distinguish missing data from an explicit zero distribution. Keep multiple trusted feeds separately. Compare overlapping opens, closes, distributions, splits, total returns and coverage with predeclared tolerances. Explain mismatches by date, basis, rounding and trade impact. A replay using the same feed is not independent price verification.

Check duplicate keys, impossible bars, invalid prices, stale quotes, split anomalies, missing dates, timezone errors, currency mismatches, revision timing and dividend treatment. Disclose assumed FX, calendar and liquidity limitations. Never forward-fill a tradable price, create pre-inception history or substitute today's index members for historical constituents. A stale mark for valuation must be separately flagged and cannot be traded.

Show Data Readiness by selected strategy. List required versus available inputs, source, freshness, date range, missing observations, impact and corrective action. Distinguish Verified for use, Limited, Exploratory only, Unavailable and Invalid. Block invalid calculations. Allow clearly scoped exploratory work when meaningful. Do not block an ETF strategy for unrelated missing fundamentals. Missing SPY or distribution coverage prevents a verified SPY total-return comparison. Never substitute practice prices.

11. Engine and execution

Default to USD 100,000, no external flows, pretax, fractional shares, zero idle cash yield, next tradable open after a closing decision and an illustrative all-in cost of 5 basis points per side on actual traded value. Make assumptions editable. Explain each before execution. Primary benchmark is buy-and-hold SPY with distributions reinvested after payment. Align initial wealth, dates, external flows, fee conventions, execution opportunity and terminal valuation. Model benchmark trades independently.

Process events chronologically with explicit exchange calendars and information timestamps. Separate signal time, submission cutoff, committed quantity or supported cash instruction, execution, settlement and valuation. Use known prices to size pre-open share orders. At the next eligible open cap simulated fills to affordable quantities including costs. Label this cap as a modeling assumption. Offer reject, partial-fill and resubmission policies where appropriate. Record gaps, cash reserve, sell/buy priority, missed trades, partial fills, late opens, insufficient cash, suspension, settlement and residual cash. Never borrow silently. A closing signal cannot fill at that same close.

Offer Theoretical diagnostic, Standard retail, Conservative retail, Whole shares, Delayed and Custom profiles. Expose commissions, spread, slippage, impact, liquidity participation, fixed fees, minimum trade, fractional precision, execution delay, next close, settlement and order priority. Do not charge an all-in fee plus its components or deduct slippage twice. Report unsupported capacity as unknown.

Record raw execution prices separately from adjusted signal series. Apply splits to shares, basis and outstanding orders correctly. Recognize dividends as receivables at entitlement, replace receivables with cash on payment, reinvest on the declared schedule and prevent double counting. Never make future dividends spendable. Distinguish broker cash interest, direct bills, rate proxies, money market funds and Treasury ETFs. Convert yields using their own quotation, accrual, day-count and roll conventions.

Daily equity = cash + marked positions + receivables − liabilities. Reconcile changes to P&L, income, fees, taxes and external flows. Capture basis, realized/unrealized P&L, opening and closing balances and every cash movement. Stop publication of investment conclusions on unexplained material discrepancies.

Support lump sums, monthly/quarterly/annual contributions, growth, withdrawals, shortfalls, inflation and dividend policies. Apply identical scheduled external flows to the benchmark and show actual amounts funded. Separate wealth, deposits, time-weighted returns and dated XIRR. Distinguish closing-unit approximations from order-level execution. Only produce illustrative taxes with supplied jurisdiction, rates, account, holding-period and lot assumptions. Support FIFO and specific lots where implemented.

12. Run, inspect and compare

Provide preflight, review, Run, Cancel, bounded batch, elapsed time, stage, warnings, retries and persistent status. Record original, variant, control, diagnostic, simulation and forward results distinctly. Save, name, duplicate, archive, restore, tag, annotate and export versions. Deletion of drafts or layouts requires confirmation. Never silently erase research evidence.

Use production logic for the historical Decision Inspector. Before a run, select an eligible date and preview known inputs, time available, securities, formulas, ranks, exclusions, ties, targets, holdings, intended orders, estimated costs and cash. Reconstruct prior state when required. Hide subsequent fills in the preview. Explain “Why wasn't this purchased?” and “Why was this sold?” using exact rules and recorded traces.

After execution, link any chart date, heatmap cell, drawdown or order to holdings, signals, fills and cash. Include a date slider, security history, quantities, exposure, market value, basis, dividend income, gains, weights and concentration. Trade Explorer shows IDs, signals, fills, reasons, costs, slippage, holding period, net outcomes, largest winners and losers, profit factor, streaks and expectancy with explicit lot matching. Export searchable cash, trade and position ledgers.

Compare multiple saved runs with a pinned benchmark, normalized wealth, drawdowns, rolling results, risk-return scatter, correlation, costs, sample sizes, validation labels and parameter differences. Highlight better direction correctly. Default to compatible data, versions, dates and assumptions. For a stress comparison vary only declared dimensions. Label deliberate mixed-version views and exclude them from corroboration counts. Explain differences by rules, data, holdings, orders, exposure, costs and residual effects. Do not infer causation from association.

13. Performance and risk

Use a metric registry with name, formula, unit, frequency, annualization, scope, rounding, required data, limitations and independent example. Retain precision internally. Show unavailable and why for inadequate history, zero denominators or undefined statistics.

Primary measure is net strategy CAGR minus contemporaneous SPY CAGR in percentage points. Show compounded relative wealth separately. A 2 pp advantage is an aspiration only. Never tune to achieve it. Use actual elapsed time for CAGR and appropriate time-weighted growth with cash flows. Explain annualization and risk-free inputs. Label partial years.

Include beginning and ending wealth, net profit, total return, arithmetic annual return, CAGR, real and nominal wealth, excess wealth, distributions, best/worst periods, monthly/quarterly/calendar returns, profitable periods, return distributions and annual comparisons.

Include volatility, downside deviation, Sharpe, Sortino, Calmar, information and Treynor ratios, tracking error, beta, Jensen's alpha, Omega, upside/downside capture, correlation, skewness, excess kurtosis, historical VaR and CVaR, Ulcer Index, rolling risk and tails. Specify percentile, units and sign conventions. Include turnover, costs, exposure, liquidity, diversification, effective holdings, position contribution and sector concentration.

Drawdowns need peak, trough, recovery, duration, time underwater, depth and current unrecovered status. Measure absolute and relative drawdown, longest time below a relative wealth peak, longest period trailing SPY and worst relative year. Define these separately. Show missed recoveries, implementation load, account-size sensitivity and typical and busiest trading days. Explain the historical experience of staying invested.

14. Rolling investor experience

Evaluate every eligible monthly starting date for 1, 3 and 6 months and 1, 2, 3, 5, 7, 10, 15, 20, 25 and 30 years. Add daily, weekly, quarterly, annual and custom spacing and configurable horizons of 1–600 months. Match benchmark and strategy dates. Document holiday mapping, first/last complete periods and warm-up. No partial horizon counted as complete.

Separate continuous portfolio participation, fresh entry with prior indicator history and actual entry rules, and recurring cash-flow scenarios. A fresh account must incur actual modeled entry costs. Show nominal and real wealth, shortfalls, time-weighted return and XIRR as applicable.

For each horizon display dates, exclusions, total windows, disjoint counts, alternate starting offsets, adjacent overlap, win/tie/loss frequency versus benchmark, absolute loss frequency, mean, median, best, worst, dispersion, ending and incremental wealth, drawdowns, recovery and worst/best entry dates. Include percentiles 1/5/10/25/50/75/90/95/99. Use cumulative returns below one year. At one year and longer show annual gaps beyond ±1/2/3/5/10 pp.

Show earliest evaluated horizon achieving each win frequency from 50% to 100% in 5 pp increments and whether it persists at longer supported horizons. Mark insufficient samples. Neither overlapping nor disjoint windows prove independence. More starts do not create more history. Never describe a historical frequency as a future probability.

Provide win-frequency, loss-frequency, excess return, outcome bands, distributions and an interactive start-date × horizon heatmap. Center excess scales at zero. Mark unavailable cells separately. Click a cell to inspect path, drawdown, benchmark, holdings and transactions. Never fill unavailable 25- or 30-year results with protected dates.

15. Walk-forward validation and regimes

Keep investor holding-period analysis separate from testing model selection. Within eligible history preregister a primary expanding 10-year initial development window, 2-year validation and 2-year step. Compare a fixed rolling 10/2/2 design. Show warm-up, fold dates, unused tails, gaps, sample counts and the reason when insufficient history prevents a fold. Support limited predeclared alternatives from 3/5/7/10/15-year training and 6-month/1/2/3/5-year validation windows. Never choose the design by realized returns.

Fixed rules need no invented fitting. Adaptive strategies select parameters only within preceding training data, with nested chronological validation and leakage safeguards where needed. Freeze the selected rule for each subsequent fold. Chain valid out-of-sample paths without duplicate dates or artificial resets. Label repeatedly consulted validation results as development evidence.

Compare absolute returns, same-period SPY gaps, risk-adjusted performance, exposure, drawdowns, beta, capture, turnover, costs, dispersion, deterioration, consecutive losing folds and parameter stability. Never choose dates to equalize growth rates.

Predefine bull, bear, sideways, crash, recovery, volatility, inflation, rates, breadth, leadership, value/growth and momentum reversal regimes. Show distinct episodes, durations and observation counts. Separate retrospective labels from tradable signals. Include eligible historical crises and custom event windows with a linked timeline and heatmap. Exclude unavailable episodes.

16. Research ledger, discovery and protection

Before real research record the economic mechanism, null and alternative, primary metric, minimum meaningful improvement, risk constraints, rejection criteria, dates, costs, budgets and stopping rules. Keep the original unchanged. Run its eligible unoptimized baseline before discovery. Do not invent my strategy or begin real candidate searches during app construction.

Log manual and automated edits, distinct normalized configurations, repeats, diagnostics, outcomes viewed, selection decisions, failures, rejection reasons, lineage, assumptions and research notes. Offer a short hypothesis journal before results. Show family tree, search history, changes over time, remaining budget and potential selection bias. Identical reruns are executions, not independent hypotheses. Count diagnostic variants used for selection.

Default ceilings are 5 research families, 200 distinct configurations, 20 serious candidates, 3 finalists, 1 primary revised candidate and 1 final evaluation event. Software templates do not consume research families. Preserve prior exposure on duplication, import and restore. Prior external usage is unknown until reconciled. Do not show a fresh allowance as confirmed. Enforce limits transactionally. Require explicit owner approval to increase them. Never expand because nothing beat SPY.

Provide bounded grid, random, Latin hypercube, Bayesian and multiobjective search where validated. Set ranges, increments, constraints, objective, estimated workload and budget before execution. Show Pareto trade-offs, neighborhood stability and parameter maps, including justified ±5/10/20/30% perturbations. Prefer stable regions over isolated maxima. Allow user-initiated discovery based on specific weaknesses, economic rationale and failure conditions. Stop at the budget, weak evidence or lack of justified alternatives.

Simplification Laboratory counts parameters, indicators, conditions, data dependencies, overrides and exceptions. Remove individual rules, then justified combinations. Predeclare acceptable differences. Compare validation, risk, net return, turnover, costs and uncertainty against simpler alternatives. Failure to detect a difference does not establish equivalence. Preserve the original.

Generate a frozen final-evaluation manifest with baseline, primary candidate, benchmarks, code, data, parameters, protocol and decision criteria. No real release is authorized. Test the one-time release state machine on fixtures only. A future real evaluation requires separate, explicit owner authorization and a separately controlled data path. Log partial exposure permanently across related research. Never make a duplicate appear untouched. Separate released historical descriptions from prior evidence.

17. Robustness, attribution and statistical research

Run eligible comparisons against SPY, relevant ETFs such as QQQ, DIA and IWM, equal weight, simple trend/momentum, cash blends and feasible risk- or exposure-matched alternatives. Keep comparisons investable under the constraints. Match randomized portfolios on historical opportunity set, size, weighting, schedule, restrictions, exposure and realistic costs. Report percentile, seed and limitations.

Stress costs at 0/1/5/10/15/25/50/100 bp as relevant, double/triple the base, find break-even costs, delay by 1/2/5 sessions, miss fills, vary rebalance dates and sleeves, change account size and share mode. Measure sensitivity to gaps, liquidity, volatility, correlation, cash yield, long bear markets and rapid recoveries.

Diagnose dependence on best 1/5/10 trades, strongest days, months, years, decades, securities, sectors and crises. Distinguish rerunning with exclusions from subtracting contributions. Label retrospective exclusions and synthetic stresses. Include opportunity cost, regret, worst-start investor, relative recovery and changes in practical trading burden.

Decompose allocation, selection, timing, size, cash, costs and residual effects. Where supported show rolling exposure to market, size, value, momentum, quality, profitability, investment, growth, low volatility, rates, liquidity and sectors. Explain overlapping effects and uncertainty.

Begin with paired moving-block bootstrap intervals on aligned net returns, a saved seed, justified block lengths and sensitivity. Use 95% intervals where defensible. Implement and individually gate HAC inference, power, multiple testing, probabilistic and deflated Sharpe, probability of backtest overfitting, White's Reality Check, Hansen's SPA and minimum track record. Require the null, formula, assumptions, primary reference, relevant selection history, verified numerical example and sufficient observations before reporting each. Never produce placeholder p-values.

18. Monte Carlo laboratory

Implement paired moving-block and stationary bootstrap, seeded replay, configurable block lengths, market regime scenarios where defensible, volatility changes, execution and parameter uncertainty, structural deterioration and expected-return uncertainty. Preserve strategy/benchmark pairing and time dependence. Explain how excess returns are modified. Separate benchmark excess from factor alpha.

Support retention of 125/100/75/50/25/0/−25/−50% of historical excess. Allow 1/3/5/10/15/20/30 years, custom horizons, starting investment, contributions, spending, inflation, target wealth and seed. Offer 1,000 to 100,000 paths as capacity permits. Default serious studies to 10,000 with convergence checks, batching, progress and cancellation.

Show fan charts, percentiles, median and mean ending wealth, return and drawdown distributions, recovery, prolonged relative losses, target attainment and conditional frequencies of losing money or beating SPY. Compare scenarios. Show assumptions and simulation uncertainty. Additional paths do not create independent historical evidence. Shuffling a fixed return sequence alone cannot change terminal compounded wealth without flows or path-dependent adjustments. Keep all projections distinct from observed performance.

19. Forward Testing

“Freeze Strategy & Begin Forward Test” records immutable rules, registration time, data availability, implementation version, starting policy, benchmark, costs, expected risks and failure conditions. Changes produce linked versions. No backdating. Use a simulated clock for testing.

Feeds start disabled. Genuine prospective paper tracking requires separate owner activation, a validated calendar and a feed isolated from historical research. Begin at or after registration. Never backfill the historical gap or release the holdout. If isolation cannot be guaranteed, keep the feed off.

Record actual signal creation time, what was available, planned orders, simulated fills, delays, missed updates, holdings, cash, drift, costs and matched benchmark. Provide manual updates, scheduler status and next decision date. Never imply a closed browser generated observations. Separate timely records, delayed reconstructions and hypothetical replays. Compare against historical assumptions, count observed decisions and explain limitations. No brokerage orders.

20. Can I Trust This?

Make this a prominent workspace accessible directly from every run, comparison and forward record. Start with three separate conclusions.

- Does the software evidence support this calculation?
- What does the historical evidence support about this strategy?
- What has actually been observed since freezing?

For practice or controls show “System check only. No investment strategy evaluated.” Missing evidence always starts Unverified. Other statuses are Passed, Failed, Warning, Inconclusive and Not applicable. A pass requires an executed check, predefined criterion, exact run or verified linkage, matching data, engine, result fingerprint and scope. Distinguish archive integrity, numerical replay, input quality, benchmark verification, accounting and leakage. Engine tests cannot certify an arbitrary run. A simulation cannot inherit its parent's verification.

Each row opens the relevant inputs, method, expected versus observed value, dates, limitations and correction. Cover data readiness, historical membership, delistings, corporate actions, independent verification, cash reconciliation, timing, repeated selection, budget and holdout exposure, validation folds, sample depth, cost and delay stress, dependence, simplification, comparable alternatives, implementation burden and forward history. Link failures to the exact decision or data row where possible.

Explain the strongest supporting evidence, strongest counterargument, fragile assumptions, additional risk, evidence missing and what would change the conclusion. Use deterministic summaries with Gemini off. No arbitrary confidence gauge or success percentage. Critical integrity failures override favorable returns. A measured diagnostic without a pass criterion remains a diagnostic. Conclude separately on calculation validity, research limitations and readiness for further investigation.

21. Reports, exports and optional extensions

Deliver CSV tables for daily values, period returns, cash, holdings, orders, trades, drawdowns, rolling windows, validation, scenarios, optimization, simulations and research history. Include JSON configuration, layout, run and backup exchange, PNG/SVG charts, Excel workbook, print-ready PDF and self-contained interactive offline HTML.

Include a one-page decision summary, reproducible rules, source coverage, assumptions, comparison, costs, risks, historical consistency, validation, sensitivities, simulations, rejected alternatives, limitations and monitoring criteria. Identify run, scope, input and build versions and units throughout. Include sample counts and the strongest opposing finding. Never force a winner. Explain whether incremental benefit survives conservative assumptions and what remains unknown. Report best-supported growth, downside protection, robustness and simplicity only among eligible tested candidates. No weighted ranking overrides a critical failure. Include behavioral survivability, plausible failure conditions, paper monitoring criteria and a reasoned answer to whether any strategy merits further testing.

Organize the Excel workbook into Summary, Rules, Assumptions, Data Quality, Metrics, Annual, Monthly, Daily Equity, Trades, Holdings, Cash, Drawdowns, Risk, Rolling, Validation, Comparison, Robustness and Simulations as applicable. Preserve missing results with reasons instead of zeroes.

Use typed numeric spreadsheet cells, escape unsafe imported text, validate imported schemas and safely encode offline data. Package current scripts, CSS, fonts and approved data with the offline view. Support saved-result interaction without network. Label operations that require a live engine. Reopen files and reconcile values against the same run. Preserve previous exports.

After mandatory work, track these optional extensions separately. Add an opt-in Gemini research assistant grounded in permitted run evidence with clickable references, investment goal and retirement scenarios including sequence risk, portfolio blending with shared cash and costs, blind comparisons, research notebooks and chronological replay. Keep proposed research separate from executed findings. Never allow assistant access to protected information.

22. Engine checks with exact answers

Include a visible “Run Engine Check” in Audit. Run isolated fixtures through production code. Expected values belong only in independent assertions. Show inputs, actual orders, expected values and differences. Never switch production logic based on fixture identity.

A. Four-session gap test. Start with $1,200, whole shares, zero fees and interest, no prior history. Opens [10,10,15,11], closes [10,12,10,8]. Wait for a full simple moving average including today's close. When flat and above it, request floor(cash/close) shares. Below it, sell all. Execute at next open with affordability caps.

Two-session SMA must produce a 100-share request after session 2, fill 80 at $15, generate an exit at session 3 close and sell 80 at $11. Closing equity [1200,1200,800,880]. Maximum drawdown 33.3333% in magnitude. Three-session SMA must produce zero trades and $1,200 ending wealth. Let me change the dropdown and inspect both runs.

B. Dividend. Ten shares, zero cash, $100 prior close, $2 per-share entitlement and $98 ex-date close. With reinvestment disabled and no other events, equity remains $1,000. Record $20 receivable before payment. Payment converts it to $20 cash once.

C. Split. Ten shares at $100 become twenty at $50 after a two-for-one split. No wealth change.

D. Costs. A fixed order buys 10 at $50 and sells 10 at $55. Charge 10 bp each side with no other costs. Fees total $1.05 and net gain is $48.95.

E. External flows. An account worth $1,000 receives a $500 deposit with no price change or costs. Ending wealth is $1,500 and time-weighted return is zero.

F. Equivalent buy-and-hold strategy and benchmark must have matching paths and zero excess under identical rules. Independently reconstruct passive and dynamic trend, ranking and conditional cases using separate arithmetic. Replaying identical production logic cannot independently verify inputs or math.

23. Regression and integrity tests

Test future-data mutation at multiple cutoffs. Remove or alter later data and confirm prior signals, orders, trades and valuations remain identical. Include a deliberately leaky negative control the test must catch. Test membership changes, publication lags, delistings, action timing, missing opens, ties, zero activity, no eligible securities, invalid weights, gap sizing, cash shortages, simultaneous orders, withdrawals, cancellation and exact calendar boundaries.

For 264 complete months of artificial monthly returns, expect 205 complete rolling 60-month windows when every monthly start is allowed. Remove the last complete month and expect 204. Test first and last sessions, exceptional closures, incomplete months, fresh entry and disjoint offsets. Use actual data coverage for real counts.

Enforce five regression guarantees.

1. New, stale, missing, conflicting or mismatched audit evidence never produces a false Passed status.
2. An identical import is idempotent. If the manifest exists but its payload is missing, restore from verified equivalent bytes atomically. Reject corrupt or mismatched inputs without overwriting evidence.
3. Unapplied English drafts survive switching modes, runs, navigation, cancellation and reload.
4. Robustness cannot silently mix incompatible engines, datasets or protocols.
5. Every new offline report bundles the matching current interface and run. Verify it with networking disabled.

Test historical boundaries with isolated sentinels in workers, server, assistant, caches, date filters, restore, reports and downloads. Never use real protected observations for testing. Test storage interruption, concurrent writers, corrupted backups, provider outages, insufficient quota, invalid files and late job results. Do not weaken tests or rewrite expected outputs to conceal failures.

24. Browser and usability acceptance

Use automated unit, integration and browser tests where available. Verify fresh setup, no-key operation, import, English/Visual/Rules equivalence, pending edits, actual run, cancellation, side-by-side comparison, security exclusion reason, trade inspection, rolling heatmap, evidence links, saving, restoration, theme change, layout editing and exports. Exercise every enabled control with a case that tests its effect. A parameter can legitimately produce unchanged trades. Check the rule execution itself.

Check representative pages and states at 2560×1440, 1920×1080, 1440×900, 1366×768, 1024×768, 768×1024 and 390×844 where supported. Inspect dark and light themes, long figures, negative money, empty data, errors, pending edits, full-screen charts, narrow tooltips, keyboard focus and mobile touch. Review console and failed requests.

Make three visual passes over rendered output. First fix hierarchy and workflow, then chart quality, typography and alignment, then keyboard, mobile, loading and error details. Capture and inspect screenshots when tools allow. Rerun affected tests. Never claim screenshots or browser tests you could not perform.

Measure startup, navigation, standard and large backtests, memory, simulations, exports and chart interaction. Use lazy loading, worker progress, cancellation, virtualization and safe caching. Document measured limits. Keep inputs responsive and results accurate.

25. Implementation order and definition of done

Build working stages in this order. Each stage extends the same application. Keep Preview runnable. Continue through all achievable stages without waiting for approval between ordinary engineering steps.

1. Set up the project, design tokens, schema, deterministic engine, demo data, example run, six metrics, real chart and four-session check. First preview must already compute trades.
2. Finish all three builders, rule previews, indicator registry, trade and decision inspection, saved versions, comparison and backup/restore. Demonstrate the first-five-minutes workflow.
3. Add data imports, bounded provider integrations, readiness, complete accounting, benchmark checks, execution profiles, reference cases and protected-date tests.
4. Complete performance, risk, holdings, cash, rolling outcomes, validation, market regimes, evidence tracking and Can I Trust This?
5. Complete research controls, optimization, stress tests, simplification, inference, attribution, Monte Carlo and the isolated forward register. Use fixtures for research workflows. Do not start a real search.
6. Finish customization, exports, offline packaging, accessibility, responsive refinement, performance measurement and regression testing. Tackle optional extensions after mandatory work.

Keep README.md, MASTER_SPEC.md, FEATURE_MATRIX.csv, RESEARCH_PROTOCOL.md, PROJECT_STATUS.md, DECISIONS.md and CHANGELOG.md current. Use the actual experiment registry as the ledger. Document architecture, versioning, provider setup, local launch, test commands, backups and known limits.

Give each feature an ID, requirement, priority, implementation path, test, evidence, status, blocker and next action. Use Verified, Partial, Broken, Missing, Blocked, Unverified or Not applicable with justification. Count optional work separately. An absent data entitlement is distinct from missing software. Never count blocked or unverified mandatory features as completed.

Before finishing, run the available build, type checks, unit, integration and browser tests. Fix failures and rerun. Report how to open the app, the exact first workflow, actual engine-check outcomes, test commands and counts, what requires data or credentials, unresolved defects and the next unfinished task. Distinguish software readiness, real data readiness and investment evidence.

If a generation limit interrupts work, leave a working checkpoint and an exact resume instruction in PROJECT_STATUS.md. Keep remaining scope visible. Never replace incomplete functionality with invented results.

Begin implementation now. Open the working QUANTLAB preview as soon as the first end-to-end stage runs. Continue building and verifying the remaining stages.
