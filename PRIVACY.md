# Privacy Policy — Vest Pro Toolkit

**Last Updated:** December 6, 2026  
**Publisher:** KINFX / Propfirms Drama (`https://propfirmsdrama.com`)  
**Source Code:** `https://github.com/Kinfxhk/vest-pro-toolkit` (MIT License)

## 1. Zero Data Collection & Zero Telemetry
Vest Pro Toolkit is a 100% open-source, zero-telemetry browser extension. We do **not** collect, transmit, sell, or share any personal information, browsing history, analytics, crash telemetry, trading records, account balances, or credentials. We do not operate any backend server that receives user data.

## 2. Local-Only Storage
- All user preferences, theme choices, named workspaces, chart snapshots, and optional user-supplied settings (such as a user-provided DeepL Free API key) are stored strictly on your device using `chrome.storage.local` (or `browser.storage.local` on Firefox).
- Uninstalling the extension removes all locally stored extension data.

## 3. Session Tokens & Trading Credentials
- Your Vest Markets session and account tokens remain strictly inside the browser memory of your active `next.vestmarkets.com` tab.
- The extension never stores, logs, exports, or transmits your Vest session tokens, cookies, or login credentials to any third-party server.
- Optional trade-copying and Auto-BE actions communicate exclusively between your browser and official Vest Markets endpoints (`next.vestmarkets.com` / `server-prod.hz.vestmarkets.com`) only when explicitly enabled and configured by you.

## 4. Network Requests
The extension performs only the following transparent, read-only or user-initiated requests:
- `https://next.vestmarkets.com/*` & `https://server-prod.hz.vestmarkets.com/*`: Injects UI/chart enhancements, fetches public contract specifications (`/v2/exchangeInfo`), and executes user-initiated workspace/copy/Auto-BE actions.
- `https://propfirmsdrama.com/*`: Fetches the public, read-only Red Folder economic calendar JSON (`credentials: 'omit'`, no cookies or identifiers sent).
- `https://api.github.com/*`: Checks the public GitHub Releases endpoint (`Kinfxhk/vest-pro-toolkit`) to notify you when a newer extension version is available (`credentials: 'omit'`).
- **Optional Translation Hosts** (`https://translate.googleapis.com/*`, `https://api-free.deepl.com/*`): Disabled by default. Only requested via Chrome's optional host permissions if you explicitly enable cloud translation for public announcement text. Default translation uses Chrome's built-in on-device translator (zero network).

## 5. Independent Tool Disclaimer
Vest Pro Toolkit is an independent, unofficial community tool created by KINFX / Propfirms Drama and is not affiliated with, endorsed by, or officially supported by Vest Markets. All trading decisions and risk management remain solely the user's responsibility.

## 6. Contact
For privacy questions or security reports, open an issue at `https://github.com/Kinfxhk/vest-pro-toolkit/issues` or contact us via `https://propfirmsdrama.com/contact/`.
