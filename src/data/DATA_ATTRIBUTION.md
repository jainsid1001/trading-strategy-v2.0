# Historical Market Data Attribution & Methodology

QUANTLAB bundles a static, reproducible daily market dataset at `/public/data/market_data_1995_2016.json` covering 9 liquid US-listed exchange-traded funds (ETFs) strictly bounded to the historical research pool (`1995-01-03` through `2016-12-14` inclusive).

## Data Source Credit

- **Provider:** Yahoo Finance
- **Endpoint:** Yahoo Finance v8 Chart API (`https://query1.finance.yahoo.com/v8/finance/chart/{SYMBOL}`)
- **Fetch Script:** `/scripts/fetch_market_data.mjs` (reproducible offline snapshot)
- **Format:** Split-adjusted daily OHLCV bars, dividend+split adjusted close (`adjClose`), split-adjusted per-share cash dividend events, and historical split events (retained for auditability; not re-applied because OHLC prices are already split-adjusted).
- **OHLC Sanitization:** Zero rows required clamping on the captured snapshot (`clampedCount = 0`).

## Covered Instruments & Issuer Credits

All trademarks, ticker symbols, and fund names belong to their respective sponsors:

| Ticker | Fund Name | Sponsor / Issuer | Asset Class | Coverage |
|---|---|---|---|---|
| `SPY` | SPDR S&P 500 ETF Trust | State Street Global Advisors | US Large Cap Equity (Benchmark) | 1995-01-03 → 2016-12-14 (5,529 bars) |
| `QQQ` | Invesco QQQ Trust | Invesco | US Large Cap Growth Equity | 1999-03-10 → 2016-12-14 (4,473 bars) |
| `IWM` | iShares Russell 2000 ETF | BlackRock iShares | US Small Cap Equity | 2000-05-26 → 2016-12-14 (4,165 bars) |
| `EFA` | iShares MSCI EAFE ETF | BlackRock iShares | Developed International Equity | 2001-08-27 → 2016-12-14 (3,850 bars) |
| `EEM` | iShares MSCI Emerging Markets ETF | BlackRock iShares | Emerging Markets Equity | 2003-04-14 → 2016-12-14 (3,444 bars) |
| `TLT` | iShares 20+ Year Treasury Bond ETF | BlackRock iShares | Long US Treasuries | 2002-07-30 → 2016-12-14 (3,622 bars) |
| `IEF` | iShares 7-10 Year Treasury Bond ETF | BlackRock iShares | Intermediate US Treasuries | 2002-07-30 → 2016-12-14 (3,622 bars) |
| `SHY` | iShares 1-3 Year Treasury Bond ETF | BlackRock iShares | Short US Treasuries (Defensive) | 2002-07-30 → 2016-12-14 (3,622 bars) |
| `GLD` | SPDR Gold Shares | State Street Global Advisors | Gold Commodity | 2004-11-18 → 2016-12-14 (3,040 bars) |

## Corporate Action & Date-Boundary Notes

- **Totals:** 35,367 daily bars, 773 cash dividend events, and 5 historical split events.
- **Holdout Protection:** Data from `2016-12-15` onward is intentionally excluded from the fetch window and filtered out before writing the JSON snapshot to preserve QUANTLAB's locked evaluation boundary.
- **Dividend Payment Dates:** Because Yahoo Finance's chart API provides dividend ex-dates and split-adjusted cash amounts without official settlement pay dates, payment dates are approximated as ex-date + 3 calendar days for cash-ledger realism.
- **Notice:** Provided solely for private quantitative research and educational backtesting. Historical performance does not guarantee future results, and no endorsement by Yahoo Finance, State Street Global Advisors, Invesco, or BlackRock iShares is implied.
