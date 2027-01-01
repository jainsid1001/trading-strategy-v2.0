# QUANTLAB Research Protocol

This document records the preregistered research boundaries, default exploration budgets, and stopping rules enforced by QUANTLAB.

---

## 1. Historical Data Split

| Pool | Date Range | Permitted Workspace | Status |
| --- | --- | --- | --- |
| Historical research pool | `1995-01-03` to `2016-12-14` inclusive | `research` | Open for local imported / fetched historical data |
| Protected holdout pool | `2016-12-15` onward | `locked` (closed evaluation) | Blocked in `research` engine, file imports, and `/api/provider/fetch` |
| Synthetic practice pool | `2001-01-02` to `2015-12-31` (+ warm-up) | `practice` | Active default on first launch (`SIM_A`–`SIM_D`, `SIM_BENCH`, seed `20260101`) |
| Prospective forward register | Real-time future dates | `forward` | Immutable prospective logging only |

No real protected observations (`2016-12-15` onward) are used in automated tests; boundary checks rely solely on isolated synthetic sentinel dates.

---

## 2. Default Research Budgets

Defined in `src/core/constants.ts`:

- **Strategy families tested:** `5`
- **Total parameter combinations / variants:** `200`
- **Formal hypothesis runs logged:** `20`
- **Out-of-sample / walk-forward revisions:** `3`
- **Locked holdout evaluations:** `1`
- **Forward-register promotions:** `1`

Every executed experiment is recorded in the application's actual IndexedDB research ledger (`ledger` store), keeping proposed ideas separated from executed runs.

---

## 3. Original User Strategy Status

- **Status:** `Awaiting rules`
- No real-data search has been started. The default placeholder user strategy must be authored explicitly by the investor before initiating any real-data research run.

---

## 4. Stopping & Anti-Leakage Rules

1. **No same-bar lookahead:** Signals computed on session `t` close execute no earlier than session `t + 1` open (or next close when configured). All indicators evaluate strictly causally on indices `<= t`.
2. **Boundary invariance:** Any attempt to load or run `2016-12-15` or later inside `research` fails fast with a boundary gate error.
3. **No post-hoc tuning of practice fixtures:** The Practice synthetic universe is fixed at seed `20260101` and must never be tuned to make a strategy appear attractive.
4. **Evidence over convenience:** Missing, stale, conflicting, or mismatched engine checks never produce a `Passed` status in **Can I Trust This?**.
5. **Immutable holdout discipline:** The `locked` evaluation pool is reserved for a single final confirmatory evaluation after all research rules, execution costs, and risk limits are frozen.
