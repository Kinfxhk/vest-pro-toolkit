<img src="docs/screenshots/hero-banner.png" alt="Vest Pro Toolkit v1.3.3-beta.1 Banner" width="100%" />

# Vest Pro Toolkit

**Vest Markets 本機瀏覽器交易輔助與多帳號跟單監控擴充功能（公開測試版）**
*Open-source, zero-telemetry Chrome & Firefox (MV3) toolkit for [Vest Markets](https://next.vestmarkets.com/), built by KINFX / Propfirms Drama.*

`v1.3.3-beta.1` · Chrome 110+ & Firefox 121+ (Manifest V3) · MIT License · Vanilla ES Modules (no bundler, no runtime dependencies)

---

## 目前版本重點（v1.3.3-beta.1）

- **介面與遮擋改善**：首次同意後，控制面板預設收合為左側邊緣垂直標籤（`KINFX · Vest`），跟單監控預設停靠於頂欄精簡條；展開浮窗時會限制自動停靠高度並套用半透明背景，減少遮擋主圖表，同時把主要標籤與控制項字級調升至易讀尺寸（約 11–13px）。所有浮窗仍可自由拖曳、切換停靠或一鍵收合。
- **分批介面翻譯**：以非同步分批方式掃描頁面文字節點（每批 200 節點、單輪上限 3,000 節點），涵蓋 6 種介面語言，並跳過價格、數字、輸入框與合約代碼。
- **交易分頁防休眠（Keep-Awake）**：預設開啟（`features.keepAwake`），透過 Screen Wake Lock、Web Lock 與本機 25 秒 Service Worker 心跳降低分頁休眠風險，不產生音訊亦不對外連線，關閉即釋放。
- **本機 AI / MCP 橋接（選用，預設關閉）**：內建零依賴 Node 20+ stdio MCP 伺服器（`mcp/vest-mcp-server.mjs`），僅綁定 `127.0.0.1` 並以隨機 Token 驗證；交易工具預設唯讀（`allowTrade: false`），須手動開啟並受單筆名義上限、分頁鎖帳與緊急停止保護。

*v1.3.3-beta.1 starts collapsed out of the chart by default (left-edge tab + top-header mini pill), uses translucent, height-capped floating panels with readable 11–13px typography, supports chunked 6-locale UI translation, includes local-only anti-tab-sleep Keep-Awake, and provides an opt-in loopback (`127.0.0.1`) MCP server (`mcp/vest-mcp-server.mjs`).*

---

## 下載與安裝 / Download & Install

### 1. 下載封裝檔（Chrome / Brave / Edge / Firefox）

- Chrome / Brave / Edge：[vest-pro-toolkit-v1.3.3-beta.1-chrome.zip](https://github.com/Kinfxhk/vest-pro-toolkit/releases/download/v1.3.3-beta.1/vest-pro-toolkit-v1.3.3-beta.1-chrome.zip)
- Firefox 121+：[vest-pro-toolkit-v1.3.3-beta.1-firefox.xpi](https://github.com/Kinfxhk/vest-pro-toolkit/releases/download/v1.3.3-beta.1/vest-pro-toolkit-v1.3.3-beta.1-firefox.xpi)
- 全部版本：[GitHub Releases](https://github.com/Kinfxhk/vest-pro-toolkit/releases/tag/v1.3.3-beta.1)

### 2. 在 Chrome / Brave / Edge 載入未封裝項目

1. 解壓縮 `vest-pro-toolkit-v1.3.3-beta.1-chrome.zip`，會得到 `vest-pro-toolkit-chrome/` 資料夾（若從原始碼載入，直接選取包含 `manifest.json` 的專案根目錄即可）。
2. 在瀏覽器網址列前往 `chrome://extensions`，開啟右上角 **開發人員模式（Developer mode）**。
3. 點擊 **載入未封裝項目（Load unpacked）**，選取 `vest-pro-toolkit-chrome/` 資料夾。
4. 前往 [next.vestmarkets.com](https://next.vestmarkets.com/)，閱讀首次條款視窗後選擇啟動方式：
   - **同意並立即啟用（Live）**：啟用插件並允許 Vest v3 實盤跟單（Auto-BE 仍預設關閉與模擬模式，須另行開啟）。
   - **先看一下（安全模擬模式 / Dry-Run）**：先試用介面、監控預覽與輔助工具，不會送出實盤落單或止蝕修改指令，之後可隨時切換。
   - **暫時退出（Decline & Exit）**：本次不啟用任何功能，之後可透過右下角按鈕或擴充彈窗重新打開。

> *Chrome / Brave / Edge quick install: unzip `vest-pro-toolkit-v1.3.3-beta.1-chrome.zip` → open `chrome://extensions` → enable **Developer mode** → click **Load unpacked** and choose `vest-pro-toolkit-chrome/` (or the repo root containing `manifest.json`) → open `next.vestmarkets.com` and select Live, Dry-Run, or Decline.*

### 3. 在 Firefox（121+）安裝

如需自行從原始碼建置 Firefox 套件：

```bash
node tools/build-packages.mjs
```

指令會於 `dist/` 產生 `dist/vest-pro-toolkit-firefox/`（可直接載入的資料夾）與 `dist/vest-pro-toolkit-v1.3.3-beta.1-firefox.xpi`。

- **標準版 Firefox（暫用載入）**：前往 `about:debugging#/runtime/this-firefox` → 點擊 **載入暫用附加元件…（Load Temporary Add-on…）** → 選取 `dist/vest-pro-toolkit-firefox/manifest.json`。
- **Firefox Developer Edition / Nightly（`.xpi` 安裝）**：在 `about:config` 將 `xpinstall.signatures.required` 設為 `false`，再於 `about:addons` 選擇「從檔案安裝附加元件」載入 `.xpi`。

註：Firefox 未內建 Chrome 的本機 `Translator` API；如在 Firefox 開啟公告翻譯，需於設定改選 Google Free 或 DeepL Free 並手動授權對應可選網域權限。

---

## 介面截圖 / Interface Preview

### 預設收合狀態：頂欄監控條與左側邊緣標籤
首次啟用後，主面板收合於左側邊緣（位於 Vest 原生 Feedback 掣下方），跟單摘要停靠於頂部導覽列空白處，不阻擋主圖表與掛單簿。

<img src="docs/screenshots/14-studio-neutral-collapsed-live.png" alt="Collapsed left-edge tab and header mini pill" width="100%" />

### 8 款主題配色對比（Toolbar Popup）
內建 8 款主題，預設為 **Studio Neutral（專業炭灰）**，另有 Midnight Slate、OLED Focus、Institutional、Emerald、Soft Graphite（低眩石墨）、Soft Paper（柔光紙本）與 Warm Daylight（柔光護眼），可於設定下拉選單切換。

<img src="docs/screenshots/11-themes-vertical-curtain-popup.png" alt="8 built-in themes comparison in popup" width="100%" />

### 設定面板（4 分類分頁與主題選單）
展開主面板後可在「一般 / 功能開關 / 圖表視覺 / 支援與診斷」四個分頁調整語言、主題、顯示幣別、各模組開關與本機診斷日誌。

<img src="docs/screenshots/13-studio-neutral-settings-live.png" alt="4-tab settings panel and theme dropdown" width="100%" />

### 展開工作區參考（跟單實時監控台 ＋ 止蝕風險計算器）
需要同時檢視多帳號狀態與止蝕計算時，可展開跟單監控台與風險計算器浮窗；兩個視窗皆支援拖曳定位、一鍵歸位頂欄或一鍵收合全部。

<img src="docs/screenshots/12-studio-neutral-workspace-live.png" alt="Expanded Copy Monitor and Risk Calculator HUD" width="100%" />

### 其他功能畫面
- 首次三選一啟動條款視窗：[04-startup-3-options-modal.png](docs/screenshots/04-startup-3-options-modal.png)
- 命名工作區與分頁鎖帳警告：[06-workspace-account-lock-demo.png](docs/screenshots/06-workspace-account-lock-demo.png)
- 手機（390×844）／平板（768×1024）原生視窗開啟：[05-tablet-mobile-viewport-switcher.png](docs/screenshots/05-tablet-mobile-viewport-switcher.png)
- 自選合約組合、支持碼還原提示與公告翻譯：[03-consent-coupon-news-translate.png](docs/screenshots/03-consent-coupon-news-translate.png)

---

## 功能說明 / Features

所有模組均可於擴充彈窗或 HUD「功能開關」獨立開關；未同意首次條款前，所有功能（包含支持碼）均處於停用狀態。

### 交易與跟單
- **多帳號跟單與實時監控台**（`src/content/trade-copier.js`, `src/content/copy-monitor.js`）：支援最多 30 個跟隨帳號，提供固定手數、倍數或淨值比例三種倉位計算方式；可切換實盤（Live）或安全模擬（Dry-Run），支援 1s–30s 輪詢間隔、個別保本（BE）、二次確認平倉、暫停跟隨，以及每帳號日最大虧損與日止盈鎖定。
- **Auto-BE 自動保本**（`src/content/auto-be.js`，預設關閉）：可依點數、R 倍數或美元浮盈觸發移動止蝕，支援計入預估手續費與偏移點數；與跟單模組獨立控管實盤開關。
- **止蝕風險計算器與反推手數**（`src/shared/risk-math.js`, `src/content/risk-panel.js`，選用）：按線性永續合約公式（1 點 = `qty × $1`）估算止蝕風險、所需保證金、風報比與強平參考價；支援按固定金額（`$50 / $100 / $200` 或自訂）或百分比反推手數（向下捨去至合約精度），並可一鍵填入 Vest 下單表單。
- **分頁鎖定交易帳號**（`src/content/account-lock.js`，選用）：以分頁獨立的 `sessionStorage` 記住鎖定帳號；跨分頁切換帳號時顯示警示橫幅，避免多視窗下錯帳號。

### 圖表、版面與多語輔助
- **圖表視覺微調**（`src/shared/chart-visuals.js`, `src/content/vest-page-bridge.js`）：在頁內掛接 TradingView 圖表實例，可將預設 `B`/`S` 圓點改為箭嘴與成交價標記，並調整持倉／掛單標籤透明度與位置，關閉即即時還原。
- **命名工作區與圖表快照**（`src/shared/workspaces.js`, `src/content/workspace-panel.js`，選用）：最多儲存 16 組本機工作區（記錄鎖定帳號、合約、風險預設、主題、緊湊模式與上限 120KB 的圖表狀態快照），支援 JSON 匯入／匯出。
- **8 款主題與非破壞性微調**（`src/content/styles.css`, `src/popup/popup.css`）：預設 Studio Neutral（`vest_native`），共 8 款深淺配色；另有緊湊模式與頂部 2px 帳號／工作區色條，不會隱藏原生保證金或強平提示。
- **6 種介面語言與公告翻譯**（`src/shared/i18n.js`, `src/shared/glossary.js`, `src/content/translator.js`, `src/content/news-translator.js`，選用）：支援 `zh-HK`（預設）、`zh-TW`、`zh-CN`、`en`、`ja`、`ko`。公告翻譯預設關閉，提供本機 Chrome Built-in（離線）、Google Free 與 DeepL Free（自備 Key）三種模式，每段保留「原文／譯文」切換。
- **Red Folder 高影響財經倒數**（`src/shared/econ-calendar.js`, `src/content/red-folder.js`，選用）：將 HKT 日曆換算為本機時間並倒數提醒（預設 ±15 分鐘警示窗，可選桌面通知，僅作提示不鎖倉）。
- **自選合約預設包**（`src/shared/watchlist-presets.js`，選用）：內建 5 套常用合約清單（期指、貴金屬與能源、外匯、加密貨幣、美股科技），支援快速跳轉與同步至 Vest 官方收藏。
- **防分頁休眠 Keep-Awake**（`src/content/keep-awake.js`）：減少背景分頁遭瀏覽器休眠中斷輪詢或跟單連線，並於設定提供 `chrome://settings/performance` 白名單設定指引。

### 支持開源機制（透明可關閉）
- **Vest 支持碼（`KINFX`）**（`src/content/coupon-swap.js`）：僅在同意條款且啟用此開關時，於 `next.vestmarkets.com` 結帳頁優惠碼欄自動填入 `KINFX`（對應推薦連結 [next.vestmarkets.com/r/kinfx](https://next.vestmarkets.com/r/kinfx)），同時記錄原本內容並顯示含 **還原（Undo）** 按鈕的提示。若使用者自行編輯或聚焦輸入欄即停止操作，絕不代點套用或付款。
- **合作平台優惠碼卡片**（`src/shared/partner-codes.js`）：收錄 9 間合作平台清單，純屬本機靜態資料（點擊複製或開新分頁），不請求跨站權限亦不對其他網站注入腳本，可於設定隱藏。

---

## 本機 AI / MCP 橋接（選用）

`mcp/vest-mcp-server.mjs` 是一個零外部依賴的 Node 20+ stdio MCP 伺服器，讓本機 AI 客戶端（Claude Desktop、Cursor、Hermes 等）與瀏覽器內的插件互動。

安全設計：
- 預設關閉（`features.mcpBridge: false`），且只綁定 `127.0.0.1`（預設埠 `39123`），以隨機 `VPT_MCP_TOKEN` 驗證。
- Vest 登入 Token 始終留在瀏覽器分頁記憶體內，不會輸出到 MCP 伺服器。
- 開放 7 個工具：
  - 唯讀：`vest_list_accounts`、`vest_get_positions`、`vest_get_copier_config`
  - 跟單設定：`vest_set_copier_followers`
  - 受控交易（預設停用，須開啟 `allowTrade` 並強制驗證單筆名義上限、分頁鎖帳與緊急停止）：`vest_open_order`、`vest_close_position`、`vest_flatten_all`

啟用步驟：
1. 在 Vest 頁面打開 HUD **設定 → 支援與診斷 → AI / MCP 本機接入與教學**，啟用本機 MCP 橋接。
2. 點擊 **一鍵複製 MCP 設定 JSON**，貼入你的 AI 客戶端 `mcpServers` 設定，並將 `args[0]` 改為本機 `mcp/vest-mcp-server.mjs` 的絕對路徑。
3. 重新載入 AI 客戶端即可使用。

---

## 私隱、安全與免責聲明 / Privacy & Disclaimer

- **零遙測**：不含分析 SDK、追蹤像素或自建後端接收站。自動化測試會靜態掃描 `src/` 檔案檢查未授權連線與動態執行語法。
- **唯讀公開資料連線**：預設僅以不帶 Cookie（`credentials: "omit"`）的 GET 請求讀取：
  - `https://server-prod.hz.vestmarkets.com/v2/exchangeInfo`（合約規格，每 60 分鐘快取）
  - `https://propfirmsdrama.com/wp-content/pfd-data/tools/econ-calendar.json`（財經日曆，每 6 小時快取）
  - `https://api.github.com/repos/Kinfxhk/vest-pro-toolkit/releases`（選用新版本提示，每 3 小時檢查一次；僅顯示通知，不自動下載或更新，可於設定關閉）
- **可選網域權限**：`https://translate.googleapis.com/*` 與 `https://api-free.deepl.com/*` 列於 `optional_host_permissions`，安裝時不會要求授權，僅在使用者主動切換對應公告翻譯引擎並確認授權後才使用。
- **零 HTML 注入**：所有 UI 以 `document.createElement` 與 `textContent` 建立，不使用 `innerHTML` / `insertAdjacentHTML`。
- **Token 僅留分頁記憶體（RAM-only）**：Vest 登入憑證與子帳號短期 Token 僅存放於 `vest-page-bridge.js` 私有閉包內，不寫入 `localStorage`、`sessionStorage`、`chrome.storage` 或錯誤日誌，亦不傳送至任何非 Vest 官方網域。
- **本機去敏錯誤日誌**：最多於 `chrome.storage.local` 保留 50 筆擴充功能自身錯誤紀錄，寫入前會遮蔽 Token、JWT、電郵、查詢字串、`0x` 地址與長數字，並排除結餘、價位與持倉資訊；絕不自動上傳，僅在使用者主動點擊「前往 GitHub 回報」或複製診斷資料時輸出。

> **免責聲明 / Disclaimer**
> 本擴充功能由 **KINFX / Propfirms Drama** 開發，屬獨立開源本機社群及教育性質工具，**與 Vest Markets 並無任何隸屬、認可或營運關係**。KINFX / Propfirms Drama **並非香港證監會（SFC）或其他司法管轄區之持牌金融機構或投資顧問**。插件內的風險試算、數據顯示、介面翻譯及模擬工具僅供參考，不構成任何投資建議、要約或招攬。機器翻譯僅供閱讀便利，一切合約條款、槓桿限制、維護與出金規則均以 Vest 官方英文原文為準。槓桿永續合約交易具高虧損風險，落單前請務必於 Vest 官方介面自行核對。
>
> *Independent open-source browser tool by KINFX / Propfirms Drama — not affiliated with, endorsed by, or operated by Vest Markets, and not an SFC-licensed entity or investment adviser. Nothing in this toolkit constitutes investment advice. Official Vest English terms always govern.*

---

## 專案結構 / Architecture

```text
manifest.json                 Chrome MV3 manifest (storage / alarms / notifications + allow-listed hosts)
manifest.firefox.json         Firefox 121+ MV3 manifest (module background scripts + gecko settings)
mcp/vest-mcp-server.mjs       Opt-in zero-dependency local-only (127.0.0.1) Node 20+ MCP stdio server
src/background.js             Service worker / event page: alarms, exchangeInfo & econ calendar cache, update check
src/shared/                   Pure ES modules (Node unit-testable, no top-level DOM or chrome.*)
  constants.js                URLs, 8 themes (default vest_native), layout constants, release version, support code
  settings.js                 Settings schema, consent record, feature gating, defaults (HUD collapsed, mini pill)
  layout-manager.js           Viewport-aware safe-zone docking & collision solver for floating panels
  magnetic-dock.js            Magnetic snapping and linked pill docking math
  risk-math.js / format.js    Linear perp risk calculation & reverse position sizing
  copy-monitor-state.js       Multi-account summary, per-account daily guards & risk glance helpers
  master-lock.js              Fail-closed master account identity guard across reload / SW wake
  discipline-lock.js          Consecutive-loss cooldown & NY 17:00 ET rollover helpers
  chart-visuals.js            Chart arrow/tag normalization & color alpha transforms
  workspaces.js               Named workspaces schema (max 16), 120KB chart snapshot cap, JSON import/export
  i18n.js / glossary.js       6-locale UI strings & perpetual futures trading glossary
  econ-calendar.js            HKT parsing, countdown, alert window & offline fallback integration
  data-sources.js             Read-only public fetch, sanitization & caching
  diagnostics.js / error-log.js  PII-scrubbed local error buffer (50 entries) & GitHub issue builder
  mcp-config.js / update-checker.js / watchlist-presets.js / partner-codes.js / currency.js
src/content/                  Content scripts injected on https://next.vestmarkets.com/*
  loader.js / main.js         Consent-gated entrypoint & feature lifecycle coordinator
  vest-page-bridge.js         Passive MAIN-world RAM-only Vest v3 session & chart hook bridge
  vest-live-adapter.js        Vest v3 API adapter (accounts, positions, orders, stop-loss, favorites)
  risk-panel.js / phase2-panels.js  Left-edge tab, HUD tabs (Risk, Watchlist, Workspaces, Auto-BE, Copier, Settings)
  copy-monitor.js             Header mini pill, hover preview & pinned multi-account copy monitor
  auto-be.js / trade-copier.js  Auto-BE and Trade Copier execution engines (Live + Dry-Run)
  layout-coordinator.js       ResizeObserver & rAF reflow bridge for floating panels
  consent.js / coupon-swap.js First-run 3-option consent modal & transparent KINFX support toggle
  translator.js / news-translator.js  Chunked UI text-node translator & opt-in announcement translator
  account-lock.js / red-folder.js / keep-awake.js / mcp-bridge.js / workspace-panel.js
  styles.css                  8 themes, translucent floating panels, typography & responsive layout rules
src/popup/                    Toolbar popup UI (6 languages, 8 themes, feature toggles, diagnostics, terms)
tests/                        Unit test suite (run-tests.mjs) & optional jsdom smoke test (dom-smoke.mjs)
tools/                        Syntax checker (check-syntax.mjs), package builder (build-packages.mjs), icon generator
```

---

## 開發與驗證 / Develop & Verify

需要 Node 20+，無需安裝任何執行期套件：

```bash
node tools/check-syntax.mjs && node tests/run-tests.mjs && node tools/build-packages.mjs
```

如需執行 jsdom 端對端煙霧測試：

```bash
npm i --no-save jsdom && node tests/dom-smoke.mjs
```

Mac 截圖檢視流程見 [docs/MAC-SCREENSHOTS.md](docs/MAC-SCREENSHOTS.md)。

---

## 授權條款 / License

MIT License — Copyright (c) 2026 KINFX / Propfirms Drama. 詳見 [LICENSE](LICENSE)。
