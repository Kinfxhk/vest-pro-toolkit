# Final community audit · v1.3.4

The source baseline is `3c8b95c`, following PR #3. The published `v1.3.3-beta.1` tag points to `8f4c843`, 18 commits earlier. That tag defaults to an expanded HUD. The final packages retain the collapsed default from main. Existing saved preferences take precedence. See the [local installation guide](../README.md) and [privacy notice](../PRIVACY.md).

The following references are relative to the repository root at v1.3.4. The review used local fixtures and synthetic accounts. No live trading, Vest account, store submission or Firefox signing was involved.

## Consent, trading and page lifecycle

| Finding and correction | Source locations |
| --- | --- |
| The previous disclosure omitted authenticated Vest reads, optional MCP access and locally saved keys. All six locales describe those flows, explain code replacement and remove permanent discount promises. Upgrading requires acceptance of terms 1.1.0. | `src/shared/i18n.js:61`, `:71`, `:116`, `:398`, `:428`, `:707`, `:779` · `src/shared/constants.js:7` · `PRIVACY.md:5` |
| An old consent record could leave Live indicators and nested trading permissions set. Withdrawal disarms Copier, Auto-BE and MCP. Acceptance, enabling MCP and regenerating its token require new MCP trade authorization. | `src/shared/settings.js:304`, `:524`, `:549` · `src/popup/popup.js:204` · `src/content/phase2-panels.js:1106`, `:1168`, `:1203` |
| Withdrawal could race early injection, an outstanding storage read, or a session callback. Teardown now detaches listeners, clears engine and bridge state, and invalidates stale reloads. Execution and lock changes reach engines before the UI debounce. | `src/content/main.js:128`, `:307`, `:477`, `:502`, `:768`, `:801` |
| Late bridge loads and unresolved requests could survive withdrawal. Nonce-bound cleanup settles pending callers, aborts fetches and prevents a later token response from restarting work. | `src/content/vest-live-adapter.js:147`, `:246`, `:275`, `:507` · `src/content/vest-page-bridge.js:32`, `:648`, `:842`, `:2048` |
| Missing adapter replies could look successful. Copier now rechecks configuration after position resolution and between followers. Invalid actions and types, blank position IDs, unpriced limits and reduce-only opens fail. An unfilled pending limit is no longer treated as an unfilled market order. | `src/content/auto-be.js:190` · `src/content/trade-copier.js:314`, `:421`, `:433` · `src/content/vest-live-adapter.js:324`, `:597` |
| A missing tab identity or shared account selection could promote the wrong Master. Provisional and MCP views no longer assume the first account is Master. Discovery requires a matching tab account, and a tab-bound Master needs a known matching tab. | `src/shared/master-lock.js:369` · `src/content/copy-monitor.js:591`, `:1443`, `:1646` · `src/content/mcp-bridge.js:60` · `src/content/main.js:782` |
| Empty account snapshots could leave actionable positions. They now invalidate caches and disarm the Master. Auto-BE skips missing position IDs. Manual actions reject stale targets and stop after disconnect or a mode change. | `src/content/copy-monitor.js:1552`, `:1740`, `:2116`, `:2134`, `:2145`, `:2187`, `:3473` |
| Blocked site storage could throw before error handling began. The guarded accessor covers account selection, workspace state, docking and coupon pause state. Stopped coupon listeners ignore edits. | `src/shared/page-storage.js:2` · `src/content/account-lock.js:103` · `src/content/workspace-panel.js:24` · `src/shared/magnetic-dock.js:287` · `src/content/coupon-swap.js:40`, `:111` |

## Local MCP server and browser client

| Finding and correction | Source locations |
| --- | --- |
| Write tools could bypass Dry-Run or trade permission. All mutations require current consent, an enabled bridge, the current token, Live mode and permission. The bridge rechecks locks and kill state before execution and between legs. A new lock during price lookup blocks an unscoped order. | `src/content/mcp-bridge.js:95`, `:117`, `:180`, `:279`, `:365`, `:530` · `tests/wrap-up.mjs:324`, `:339` |
| Caller-supplied values could understate order size. The opening limit uses quantity and the ticker or positive limit price. Closing requires a unique matching position and resolved account. Partial snapshots cannot drive a batch. | `src/content/mcp-bridge.js:54`, `:259`, `:268`, `:310`, `:345` |
| The origin filter rejected the real browser content-script origin. The server accepts the exact Vest HTTPS origin with token authentication and still binds to IPv4 loopback only. Browser connections keep secrets out of URLs and require secure randomness. | `mcp/vest-mcp-server.mjs:15`, `:173`, `:194`, `:388`, `:430` · `src/shared/mcp-config.js:55` · `src/content/mcp-bridge.js:500` |
| Tabs could evict each other and disrupt pending calls. The first connected tab keeps the session, busy tabs retry later, malformed frames are rejected and fragmented messages are bounded. Disconnect and EOF settle pending calls. | `mcp/vest-mcp-server.mjs:267`, `:294`, `:354`, `:379`, `:636` · `src/content/mcp-bridge.js:557` |
| Invalid filters could expand a request's scope. The stdio server validates tool arguments and IDs, ignores notifications, answers ping, advertises a supported protocol and returns a generic dispatch failure. | `mcp/vest-mcp-server.mjs:133`, `:496`, `:510`, `:523`, `:538`, `:551` |

## Data, layout and localization

| Finding and correction | Source locations |
| --- | --- |
| A stale or malformed remote calendar could mask the fallback. Each tick selects usable data, including across New Year. After the last bundled event on 25 June 2027, an exhausted feed shows unavailable in the popup. Active and imminent events take precedence over old alerts. Elapsed time and fallback labels are localized. | `src/shared/offline-macro-schedule.js:71` · `src/shared/econ-calendar.js:102` · `src/content/red-folder.js:74`, `:94`, `:111` · `src/popup/popup.js:270` |
| Archived releases could prompt for stale updates. Removed `src/shared/update-checker.js`, its GitHub API host, alarms, UI and issue composer. Old alarms and badges are cleared. Source links contain no diagnostics. | `src/background.js:61`, `:264` · `src/shared/diagnostics.js:184` · `src/content/risk-panel.js:1222` · `src/popup/popup.html:138` · `src/popup/popup.js:475` |
| Refresh and translation could outlive consent or a provider change. Background startup, saved terms, optional permissions and the current engine are checked. Translation requests refuse redirects. Late results cannot overwrite newer page text. Root-level layout classes no longer suppress translation. | `src/background.js:97`, `:112`, `:123`, `:137` · `src/shared/data-sources.js:76` · `src/content/news-translator.js:203`, `:232` · `src/content/translator.js:31` |
| Hidden or collapsed panels could be hard to recover. Restore works with a disabled capsule. Keyboard activation works without a pointer. Tabs resist vertical collapse, the capsule fits its border, short windows scroll and the partner title wraps. Window modes reject inherited object keys. | `src/popup/popup.js:225`, `:438` · `src/content/risk-panel.js:438` · `src/content/styles.css:767`, `:3077` · `src/popup/popup.css:522` · `src/shared/constants.js:131` |
| Rejected saves could leave Live controls checked or produce unhandled rejections. Popup reloads ignore stale settings, errors are surfaced, missing clipboard access fails visibly and teardown dismisses outstanding toasts and timers. | `src/content/main.js:161`, `:545` · `src/content/phase2-panels.js:219`, `:442`, `:901`, `:1061` · `src/content/dom-utils.js:80`, `:132` · `src/popup/popup.js:379`, `:389` |

## Distribution and verification

| Finding and correction | Source locations |
| --- | --- |
| Beta names and versions disagreed with current behavior. Both MV3 manifests use numeric 1.3.4, a shorter name and the same hosts and icons. Firefox 128 is the minimum for the optional translation hosts. | `manifest.json:3` · `manifest.firefox.json:3`, `:10` · `package.json:3` · `package-lock.json:3` · `src/shared/constants.js:4` · `src/popup/popup.html:173` · `mcp/vest-mcp-server.mjs:14` |
| Recursive packaging could include unrelated files. The builder copies an explicit runtime list. Checks cover web-accessible modules, icon dimensions, release versions, all archive names and contents, and the collapsed default. | `tools/build-packages.mjs:13`, `:73`, `:105` · `tools/check-syntax.mjs:34` · `tests/run-tests.mjs:2229` · `tests/verify-packages.mjs:9` |
| Missing jsdom previously skipped browser fixtures. Locked dev dependencies now run page and popup tests with the unit suite. CI uses read-only permissions. | `package.json:8` · `tests/dom-smoke.mjs:5` · `tests/popup-smoke.mjs:1` · `tests/sync-speed-resume-cases.mjs:510` · `tests/wrap-up.mjs:39`, `:260`, `:283`, `:303` · `.github/workflows/ci.yml:3` |
| Beta download links, the banner, store guide, roadmap and issue forms implied an active release or support queue. Historical assets are labeled, the workflow for an unsigned XPI is explicit and templates are for maintained forks. | `README.md:1`, `:11`, `:62` · `docs/MAC-SCREENSHOTS.md:1` · `docs/CLEANROOM_FEATURE_ROADMAP.md:1` · `docs/cws-assets/CWS-SUBMISSION-GUIDE.md:1` · `.github/ISSUE_TEMPLATE/bug_report.yml:1` · `.github/ISSUE_TEMPLATE/feature_request.yml:1` |

## Verification boundaries

Local headless Chrome exercised the unpacked extension on intercepted HTML with mocked data, six popup locales, Dry-Run, a read-only loopback request and withdrawal. The fixture allowed loopback in its temporary browser profile. No extension permissions were added. This checks integration with the fixture, without establishing current Vest compatibility or trading outcomes.

The Firefox archive is unsigned. Mozilla’s linter flags the missing `data_collection_permissions` declaration for a new store submission. No store submission is planned. No Firefox runtime test, hosted Actions run or independent validation of the bundled event dates is claimed.
