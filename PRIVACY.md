# Vest Pro Toolkit · Privacy notice

Updated 28 December 2026 for v1.3.4. KINFX / Propfirms Drama provides this independent community extension under [MIT](LICENSE). [Maintenance has ended](README.md). The extension has no analytics, tracking beacons, automatic error uploads or GitHub release polling.

## Consent and local data

The extension loads a consent screen on `https://next.vestmarkets.com/`. The toolkit requires acceptance of the current terms (1.1.0) before activating page tools and background data requests. This version asks previous users again.

- Extension-local storage (`chrome.storage.local`) can contain preferences, consent, account IDs, Master and follower settings, local workspaces and chart snapshots, cached public data, notification history and up to 50 filtered errors. It also stores an optional DeepL key and local MCP token. Treat browser profile access as sensitive.
- The Vest page uses its own local and session storage. Features read active-account state and may store per-tab locks, workspace selection, panel placement or coupon preferences there. Account Lock can restore the tab’s selected account.
- Copying diagnostics is manual. The report includes browser family, version, locale, settings flags, coarse page or bridge status and recent filtered errors. Review it before sharing. Remove identifiers, account information, URLs, screenshots and secrets. Automated filtering can miss sensitive details.

## Connections after consent

| Destination | What happens |
| --- | --- |
| `server-prod.hz.vestmarkets.com/v2/exchangeInfo` | Public contract specifications, normally refreshed hourly. |
| `propfirmsdrama.com/wp-content/pfd-data/tools/econ-calendar.json` | Public economic calendar, normally refreshed every six hours. |
| `api-gateway.hz.vestmarkets.com/v3/` | The page bridge uses Vest authentication for account data, positions, orders, session refresh and account tokens. Workspace and favorites actions may update Vest state. Live trading can send order, close and stop-loss instructions. |
| `translate.googleapis.com` or `api-free.deepl.com` | Optional online translation sends detected announcement text and the target language after provider selection and host permission. DeepL receives your supplied API key. |
| `127.0.0.1` | Optional authenticated WebSocket to the local MCP server, normally on port 39123. The client can receive account identifiers, balances, positions and copier configuration. |

The first two requests omit cookies. Receiving services still see ordinary network information such as IP addresses. The extension keeps captured Vest bearer tokens in the page bridge’s memory and uses them only with Vest. Session refresh can include Vest cookies. The extension does not save these bearer tokens to extension storage or include them in MCP configuration.

**Dry-Run simulates trading actions.** It can still read account information and use authenticated Vest services. Workspace, chart and favorites actions can make changes. Disabling trade execution does not disconnect other integrations.

UI translation uses a bundled glossary. Optional announcement translation starts with the browser’s built-in engine where available. The browser may download a language model. Online engines receive text selected by page heuristics, so enable them only if comfortable with that disclosure.

MCP starts disabled. The browser authenticates over loopback using a separate random token. The copied client configuration includes that secret. A local client may forward data to its own model provider. Review that provider’s settings before enabling access. Keep trading permission off for read-only use. Regenerate the token and replace the client configuration if it is exposed.

## Referrals and links

The optional `KINFX` checkout or signup code is enabled by default after acceptance unless deselected. It can replace an existing field value. Use **Undo** to restore the prior value and pause replacement for that session, or disable it in settings. The extension does not click Apply or Pay. Partner links open only when selected and can include referral identifiers. The author may receive a commission. Verify terms and prices with the destination site. GitHub source links also require a click.

## Withdrawal and removal

Use **Withdraw consent** in the popup or HUD to stop page tools, disconnect the bridge and reset trading permissions. Withdrawal cannot reverse requests already sent. It preserves local preferences. Clear the local error log separately, erase saved keys and remove the extension if no longer needed. Remove copied MCP settings from external clients and close existing tabs. Browser site storage, clipboard contents, exported files, Vest-side changes and records kept by other services have separate lifetimes.
