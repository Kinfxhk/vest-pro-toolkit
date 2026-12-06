# Vest Pro Toolkit — Clean-Room Compliant Feature Roadmap

**Repository:** `vest-toolkit-ext` (`Kinfxhk/vest-pro-toolkit`, CWS ID `plihnhlacbkgffippgajilffpjbajmoo`)  
**License:** MIT (100% Open Source)  
**Core Trust Principles:** Zero Telemetry · Zero Analytics · Zero Copied Code · Read-Only / User-Initiated Trader Utilities · ToS-Safe

---

## 1. Strict Compliance & Exclusion Policy

Every feature on this roadmap is designed **100% clean-room** from first principles with original MIT-licensed code:

- **NEVER build `HedgeHelper` or any automated evaluation-hedging bot.**
- **NEVER build unattended auto-trading bots or ToS-violating automated API trading strategies.** All new features in this roadmap are strictly **read-only UI overlays, local calculators, or user-initiated controls** operating inside the user's browser tab. *(Note: existing opt-in Copy Monitor / Auto-BE modules remain dry-run by default and strictly gated behind explicit user consent.)*
- **NEVER hijack checkout referral codes** or auto-click Apply/Pay.
- **ZERO code copied** from closed-source extensions or third-party proprietary tools.
- **ZERO telemetry or remote upload** of user trades, balances, or account IDs.

---

## 2. Current Codebase Audit (`v1.3.3-beta.1`) vs. 7 Clean-Room Features

| # | Clean-Room Feature | Current Status in `vest-toolkit-ext` | Existing Modules | Gaps to Fill |
|---|---|---|---|---|
| **1** | **Trade Markers on Chart** (toggleable, clean fills on chart) | **Already Built (90%)** | `src/shared/chart-visuals.js`, `src/content/vest-page-bridge.js` (9 marker styles, custom colors/size/font/opacity, diff-guarded rendering) | Add optional 1-click show/hide quick-toggle & minimalist off-by-default preset for users who prefer clean charts by default. |
| **2** | **Redesigned Positions Panel + Account Risk Glance** (live remaining Daily Loss Limit, Max Loss buffer, distance to target, custom nicknames/pins) | **Partial (55%)** | `src/shared/copy-monitor-state.js`, `src/content/copy-monitor.js` (Dynamic Island + 31-account panel, `maxDailyLossUsd`, `dailyProfitLockUsd`, 1-click BE/Close/Flatten) | Add **Account Risk Glance** math (`remainingDailyLossUsd`, `remainingMaxLossUsd`, `distanceToTargetUsd`, severity level) + **custom nicknames & pinned account sorting** + visual progress bars in UI. |
| **3** | **Risk-Based Sizing (`$ Risk` / `%`) + Pre-Click Spread/Slippage Estimator & What-If Preview** | **Partial (60%)** | `src/shared/risk-math.js` (`calcRiskMetrics`, `calcQtyFromRisk`), `src/content/risk-panel.js` (`$50/$100/$200` presets + Fill Qty) | Add **`%` of Balance risk budget**, **Pre-Click Spread/Slippage Estimator** (bid/ask + orderbook depth walk), and **What-If Preview** (effective fill price, spread $, slippage bps, net R:R) + wire into Risk HUD. |
| **4** | **Discipline Cooldown / Trading Lock** (cooldown after N losses or manual lock until NY day end; NEVER locks exits!) | **Missing (0%)** | `src/content/account-lock.js` only locks *tab-to-account binding* (wrong-account guard), not emotional tilt/cooldown lock | Build dedicated `src/shared/discipline-lock.js` with N-loss auto-cooldown, manual timer, DST-safe NY 17:00 ET day-end lock, and **hard invariant: NEVER blocks close/reduce/flatten/BE/SL/TP/cancel**. |
| **5** | **Local-Only Trading Journal Calendar + CSV Export** (daily P&L, win rate, R, CSV export, zero remote upload) | **Missing (0%)** | None | Build local browser-only journal aggregator, monthly P&L calendar grid, daily stats (win rate, avg R, net P&L), and RFC 4180 CSV export with formula-injection neutralization. |
| **6** | **Chart Price Alerts + Bundled Offline US Macro News Countdown** (read-only audio/toast alerts; offline CPI/PPI/NFP/FOMC/GDP/PCE chip turning red `<5 min`) | **Partial (50%)** | `src/shared/econ-calendar.js`, `src/content/red-folder.js` (fetches `econ-calendar.json` from `propfirmsdrama.com`) | Add **Bundled Offline US Macro Schedule** (`src/shared/offline-macro-schedule.js`) as zero-network fallback + **`<5 min` critical red chip** (`isCritical` / `.vpt-rf-critical`); add local read-only **Chart Price Alerts** in Phase 2. |
| **7** | **Multi-Language i18n (8+ Languages)** (`zh-HK`, `zh-TW`, `EN`, `JA`, `KO`, `ES`, `DE`, `FR` + existing `zh-CN`) | **Partial (67%)** | `src/shared/i18n.js` & `src/shared/glossary.js` currently support 6 locales (`zh-HK`, `zh-TW`, `zh-CN`, `en`, `ja`, `ko`) | Expand to 9 locales by adding complete `es` (Español), `de` (Deutsch), and `fr` (Français) translations across all UI keys & tests. |

---

## 3. Phased Implementation Plan

### Phase 1 — Core Math, Safety Guards & Offline Macro Fallback *(Implemented in `feat/cleanroom-phase1-risk-discipline-macro`)*

Fastest, highest-impact, zero-regression upgrades that fit cleanly into the existing pure-module architecture (`src/shared/*` + zero-DOM unit tests + clean UI enhancements):

1. **Phase 1A — Risk-Based Sizing (`%` of Balance) + Pre-Click Spread/Slippage Estimator & What-If Preview**
   - File: `src/shared/risk-math.js`
   - Adds:
     - `calcRiskBudgetUsd({ accountBalance, riskUsd, riskPct })`
     - `estimateSpreadAndSlippage({ bid, ask, qty, side, orderBookLevels })`
     - `calcWhatIfPreview({ entryPrice, stopPrice, takeProfitPrice, qty, side, bid, ask, orderBookLevels, symbolSpec, isFunded, accountBalance })`
   - Wired into `src/content/risk-panel.js` (`%` risk presets `0.5% / 1% / 2%` alongside `$50 / $100 / $200` presets).
2. **Phase 1B — Account Risk Glance & Custom Nicknames / Pin Sorting**
   - File: `src/shared/copy-monitor-state.js`
   - Adds:
     - `computeAccountRiskGlance(account)` — computes live `remainingDailyLossUsd`, `dailyLossUsedPct`, `remainingMaxLossUsd`, `maxLossUsedPct`, `distanceToTargetUsd`, `targetProgressPct`, and `riskStatus` (`safe` / `caution` / `danger` / `breached`).
     - `sortAccountsWithPins(accounts, accountMeta)` — applies user-defined custom nicknames and sorts pinned accounts to the top deterministically.
3. **Phase 1C — Discipline Cooldown / Trading Lock Engine**
   - File: `src/shared/discipline-lock.js` (new pure module)
   - Adds:
     - `computeNextNyDayEndMs(nowMs)` — DST-safe next `17:00 America/New_York` trading day rollover (uses native `Temporal.ZonedDateTime` when available, with zero-dependency `Intl.DateTimeFormat` fallback).
     - `createDisciplineLockState()`, `triggerManualLock()`, `recordTradeOutcome()` (auto-cooldown after N consecutive losses), `clearDisciplineLock()`, `getDisciplineLockStatus()`.
     - **Hard Safety Invariant:** `isActionBlockedByDisciplineLock(state, action, nowMs)` blocks **ONLY** new entry/scale-in actions (`open`, `append`, `entry`, `new_order`) and **NEVER** blocks `close`, `reduce`, `flatten`, `flatten_all`, `be`, `all_be`, `modify_sl`, `modify_tp`, or `cancel`.
4. **Phase 1D — Bundled Offline US Macro Schedule + `<5 min` Critical Red Alert**
   - Files: `src/shared/offline-macro-schedule.js` (new), `src/shared/econ-calendar.js`, `src/content/red-folder.js`, `src/content/styles.css`
   - Adds:
     - Curated offline 2026–2027 US High-Impact Macro schedule (FOMC, CPI, PPI, NFP, GDP, Core PCE) so the countdown chip works 100% offline with zero network dependency.
     - `mergeWithOfflineFallback(remoteCalendar, nowMs)` so remote `econ-calendar.json` is preferred when fresh, seamlessly falling back to the bundled offline schedule when offline/empty.
     - `isCritical` (`0 < msUntilStart <= 5 * 60_000`) in `getEventStatus()` + `.vpt-rf-critical` pulsing red chip styling in `red-folder.js` & `styles.css`.

---

### Phase 2 — UI Expansions, Local Journal, Price Alerts & 9-Language i18n *(Queued)*

1. **Phase 2A — 9-Language i18n (`es`, `de`, `fr` added to existing 6 locales)**
   - Expand `SUPPORTED_LOCALES` in `src/shared/i18n.js` to `['zh-HK', 'zh-TW', 'zh-CN', 'en', 'ja', 'ko', 'es', 'de', 'fr']` with full key parity across all ~260 UI strings + `formatLocalTime()` locale tags.
2. **Phase 2B — Local-Only Trading Journal Calendar + CSV Export**
   - New pure module `src/shared/journal.js` + HUD tab: reads user's closed fills locally in browser memory/`chrome.storage.local` (zero remote upload), renders monthly P&L heatmap calendar, daily win rate, average R, and exports RFC 4180 CSV with spreadsheet formula-injection neutralization (`=`, `+`, `-`, `@` prefix escaping).
3. **Phase 2C — Chart Price Alerts (Read-Only Audio/Toast)**
   - New module `src/shared/price-alerts.js` + `src/content/price-alerts-ui.js`: local per-symbol price-crossing alerts (`above` / `below`) using Web Audio API oscillator chime + non-blocking toast. Strictly read-only (never places orders).
4. **Phase 2D — Redesigned Positions Panel UI & Discipline Lock HUD**
   - Surface `computeAccountRiskGlance()` progress bars, inline nickname editor, pin star toggle, and Discipline Lock controls (manual timer / lock until NY 17:00 ET / N-loss cooldown config) inside `copy-monitor.js` & `risk-panel.js`.
5. **Phase 2E — Chart Trade Markers Quick-Toggle**
   - Add 1-click "Markers On/Off" toggle button in the capsule/chart toolbar and optional minimalist default-off preset.

---

### Phase 3 — Verification & Store Release *(Requires KinFx Approval)*

- Full unit test suite + DOM smoke test + live `next.vestmarkets.com` verification.
- Version bump (`1.4.0-beta.1`), updated CWS screenshots/description, and manual Chrome Web Store upload only after KinFx's explicit go-ahead.
