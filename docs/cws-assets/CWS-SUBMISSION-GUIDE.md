# Chrome Web Store Submission Pack — Vest Pro Toolkit (`v1.3.3-beta.1`)

All fields below are ready to copy & paste directly into the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

---

## 1. Upload Package
- **File to upload:** `dist/vest-pro-toolkit-v1.3.3-beta.1-cws-upload.zip`
  - (`manifest.json` is at archive root; `description` = 126 chars ≤ 132-char CWS limit; `manifest_version: 3`; zero remote code.)

---

## 2. Store Listing Tab

- **Item Name** (already in `manifest.json`, 59/75 chars):
  `Vest Pro Toolkit [Public Beta] (by KINFX / Propfirms Drama)`
- **Summary** (pulled from `manifest.json`, 126/132 chars):
  `Open-source, zero-telemetry Vest Markets helper: chart visuals, workspaces, account lock, copy monitor, Auto-BE & risk tools.`
- **Category:** `Productivity` (or `Workflow & Planning`)
- **Language:** `English` (primary; UI supports EN / 繁中香港 / 繁中台灣 / 简中 / 日本語 / 한국어)

### Detailed Description (Copy & Paste)
```text
Vest Pro Toolkit is a free, open-source, zero-telemetry browser extension built for traders using Vest Markets (next.vestmarkets.com).

IMPORTANT: This is an independent, unofficial community tool by KINFX / Propfirms Drama and is not affiliated with or endorsed by Vest Markets.

KEY FEATURES
• Chart Visuals & Vest Native Theme — Clean execution arrows (9 customizable marker styles), translucent position tags, and a native dark theme tailored for Vest Markets.
• Named Workspaces & Chart Snapshots — Save and restore multi-chart layouts locally in one click.
• Per-Tab Account Lock — Fail-closed tab guard to help prevent placing orders on the wrong account when running multiple tabs.
• Live Vest v3 Copy Monitor & Auto-BE — Opt-in local trade copy monitor and automatic breakeven helper with strict same-side safety guards, timeout idempotency, and safe OFF-by-default settings.
• Risk & Position Calculator — Quick risk sizing and 7-currency dual reference display.
• Red Folder Economic Calendar — High-impact USD news alerts fetched from propfirmsdrama.com (read-only JSON, no cookies).
• 6-Language UI & Optional Announcement Translator — English, Traditional Chinese (HK/TW), Simplified Chinese, Japanese, and Korean UI, plus opt-in announcement translation (on-device Chrome AI by default, optional Google Translate / user-supplied DeepL Free key).

PRIVACY & SECURITY
• 100% Open Source (MIT License): https://github.com/Kinfxhk/vest-pro-toolkit
• Zero telemetry, zero analytics, zero tracking, zero external backend servers.
• All settings stay locally in chrome.storage.local. Your Vest session tokens never leave your browser tab.

DISCLAIMER
For educational and workflow convenience only. Not financial or investment advice. Automated/assisted trading tools carry operational risk — always verify orders and positions on Vest Markets directly.
```

### Graphic Assets (All in `docs/cws-assets/`, verified dimensions & RGB no-alpha PNG)
- **Store Icon (`128×128`):** `icons/icon128.png`
- **Screenshots (`1280×800`, upload all 5):**
  1. `docs/cws-assets/01-dynamic-island-dashboard-1280x800.png`
  2. `docs/cws-assets/02-overview-hud-copy-redfolder-1280x800.png`
  3. `docs/cws-assets/03-workspace-account-lock-1280x800.png`
  4. `docs/cws-assets/04-settings-4tabs-mcp-1280x800.png`
  5. `docs/cws-assets/05-watchlist-settings-capsule-1280x800.png`
- **Small Promo Tile (`440×280`):** `docs/cws-assets/promo-tile-440x280.png`
- **Marquee Promo Tile (`1400×560`, optional):** `docs/cws-assets/marquee-1400x560.png`

### URLs
- **Homepage URL:** `https://github.com/Kinfxhk/vest-pro-toolkit`
- **Support URL:** `https://github.com/Kinfxhk/vest-pro-toolkit/issues`

---

## 3. Privacy Practices Tab (Copy & Paste)

- **Single Purpose Description:**
  ```text
  Enhances the Vest Markets (next.vestmarkets.com) web trading interface with local chart visuals, named workspaces, per-tab account lock, risk calculators, Red Folder news alerts, and optional user-configured local trade-copy monitoring and Auto-BE.
  ```

- **Permission Justifications:**
  - **`storage`:**
    `Stores user UI preferences, named workspaces, chart snapshots, and optional user-supplied DeepL API key locally on the device via chrome.storage.local.`
  - **`alarms`:**
    `Schedules periodic background refreshes for the Red Folder economic calendar and checks public GitHub Releases every 3 hours for extension updates.`
  - **`notifications`:**
    `Displays local desktop notifications for upcoming Red Folder news events, copy-monitor safety alerts, and Auto-BE triggers when enabled by the user.`
  - **`host_permissions`:**
    `Required for four specific hosts only: (1) next.vestmarkets.com to inject UI/chart enhancements; (2) server-prod.hz.vestmarkets.com to fetch public contract specs and perform user-enabled copy/Auto-BE actions directly from the browser; (3) propfirmsdrama.com to fetch the read-only Red Folder economic calendar JSON (credentials: omit); and (4) api.github.com to check public releases for update notifications (credentials: omit). Optional hosts (translate.googleapis.com, api-free.deepl.com) are requested only if the user explicitly opts into cloud announcement translation.`

- **Are you using remote code?**
  → Select: **No, I am not using remote code.**
- **Data Usage:**
  → Leave ALL checkboxes **unchecked** (zero data collected).
- **Certifications:**
  → Check all 3 compliance checkboxes.
- **Privacy Policy URL:**
  `https://github.com/Kinfxhk/vest-pro-toolkit/blob/main/PRIVACY.md`
  *(Note: After pushing `PRIVACY.md` to `main`, this URL is live immediately. You can also mirror it on `propfirmsdrama.com` if desired.)*

---

## 4. Distribution Tab
- **Visibility:** Recommended **Unlisted** first while in `Public Beta` (share direct link with your community & verify auto-updates), or **Public** whenever you're ready for Chrome Web Store search discovery.
- **Regions:** All regions.
