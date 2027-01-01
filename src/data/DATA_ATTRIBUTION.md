# Historical Market Data & Point-in-Time Membership Attribution

QUANTLAB bundles reproducible, license-credited historical datasets strictly bounded to the research pool (`1995-01-03` through `2016-12-14` inclusive; `2016-12-15` onward is permanently excluded from the research pool).

## 1. Point-in-Time Index Membership (`/public/data/pit_membership.json`)

| Index | Coverage | Unique Tickers | Source | License |
|---|---|---:|---|---|
| **Dow Jones Industrial Average (30)** | `1995-01-03 → 2016-12-14` | 53 (30 on every date) | [Wikipedia — Historical components of the DJIA](https://en.wikipedia.org/wiki/Historical_components_of_the_Dow_Jones_Industrial_Average) | CC BY-SA 4.0 |
| **S&P 500** | `1996-01-02 → 2016-12-14` | 1,120 (500–505/day) | [`fja05680/sp500`](https://github.com/fja05680/sp500) (`S&P 500 Ticker Intervals.csv`) | MIT License |
| **Nasdaq-100** | `2007-02-01 → 2016-12-14` | 192 (100–103/day) | [`louissll/nasdaq100-historical-constituents`](https://github.com/louissll/nasdaq100-historical-constituents) | CC BY-SA 4.0 |

### Important Scope & Coverage Disclosures
- **S&P 500 starts `1996-01-02`**, not `1995-01-03` (1995 is not included in the MIT archive).
- **Nasdaq-100 starts `2007-02-01`**, not `1995-01-03`, and covers the **Nasdaq-100** — *not* the full multi-thousand-stock Nasdaq Composite (whose full point-in-time history back to 1995 is not freely available).
- **Full Survivorship-Bias-Free Prices:** Truly survivorship-bias-free daily OHLCV back to 1995 for all delisted/bankrupt/acquired US equities (e.g., Enron, Lehman Brothers, WorldCom, Bear Stearns, Washington Mutual, Bethlehem Steel, Sears, Texaco, Woolworth) requires licensed commercial databases such as **CRSP**, **Norgate Data**, **Compustat**, or **Sharadar**.

## 2. Bundled Real OHLCV Price Datasets (Source: Yahoo Finance)

- **Multi-Asset ETF Panel (`/public/data/market_data_1995_2016.json`, default on launch):** 9 liquid ETFs (`SPY`, `QQQ`, `IWM`, `EFA`, `EEM`, `TLT`, `IEF`, `SHY`, `GLD`), 35,367 bars, 773 dividends, 5 splits.
  - Sponsors: **State Street Global Advisors** (`SPY`, `GLD`), **Invesco** (`QQQ`), **BlackRock iShares** (`IWM`, `EFA`, `EEM`, `TLT`, `IEF`, `SHY`).
- **Dow Jones 30 Historical Stock Panel (`/public/data/djia_stocks_1995_2016.json`, lazy-loaded on demand):** 42 unique continuing equity/ETF series + 3 continuing aliases (`ALD→HON`, `CHV→CVX`, `XON→XOM`), 226,171 bars (`1995-01-03 → 2016-12-14`).
  - **Explicitly Missing / Excluded (9 names — NOT survivorship-bias-free):**
    - Delisted/unavailable on Yahoo Finance: `BS` (Bethlehem Steel), `EK` (Eastman Kodak), `S` (Sears), `SBC` (SBC Communications), `UK` (Union Carbide), `WX` (Westinghouse Electric).
    - Excluded to prevent impostor/re-IPO contamination: `TX` (ticker reused by Ternium S.A. in 2006), `Z` (ticker reused by Zillow in 2015), `GM` (Yahoo only carries the 2010 post-bankruptcy re-IPO).

## 3. Reproducible Fetch Scripts & On-Demand Connector

- `/scripts/fetch_market_data.mjs` — refreshes the 9-ETF historical panel (`<= 2016-12-14`).
- `/scripts/fetch_pit_membership.mjs` — rebuilds `/public/data/pit_membership.json` (`<= 2016-12-14`).
- `/scripts/fetch_djia_prices.mjs` — refreshes `/public/data/djia_stocks_1995_2016.json` (`<= 2016-12-14`).
- `POST /api/market-data/fetch-symbols` — lets you pull up to 25 surviving S&P 500 / Nasdaq-100 / DJIA tickers on demand into IndexedDB, strictly capped at `2016-12-14`.

## Methodology & Non-Endorsement Notice
- Prices and dividends from Yahoo Finance are **split-adjusted** (`adjustmentConvention: 'split_adjusted'`); the engine never double-applies split ratios to split-adjusted feeds.
- Dividend payment dates are approximated as `ex-date + 3 calendar days`.
- Provided strictly for private quantitative research and educational backtesting. No endorsement by Yahoo Finance, S&P Dow Jones Indices, Nasdaq, State Street Global Advisors, Invesco, BlackRock iShares, or Wikipedia is implied.
