<div align="center">

<img src="docs/screenshots/hero-banner.png" alt="Vest Pro Toolkit Public Beta Hero Banner" width="100%" />

# Vest Pro Toolkit — Public Beta 公測版 (by KINFX / Propfirms Drama)

**免費、開源、零遙測的 Vest Markets 多功能交易助手與中文跟單監控套件**
*Free, Open-Source, Zero-Telemetry Multi-Language Toolkit & Copy Monitor for [Vest Markets](https://next.vestmarkets.com/)*

`Public Beta v1.3.3-beta.1` · `Chrome & Firefox Manifest V3` · `MIT License` · `Zero Telemetry` · `100% Full-Page SC/EN -> TC` · `Anti-Sleep Keep-Awake` · `Local MCP Bridge (127.0.0.1)` · `4-Tab Categorized Settings` · `Dynamic Island Copy Monitor` · `Zero-Obstruction Header Docking` · `Chart Visuals` · `Studio Neutral` · `6 Locales`

</div>

---

> **公測版本聲明｜Public Beta Notice（v1.3.3-beta.1）**
> 本版本為 **v1.3.3-beta.1（100% 全頁繁體翻譯 ＋ 交易防休眠 Keep-Awake ＋ 本機 AI/MCP 橋接與內建教學）**：
> 1. **100% 全頁無卡頓繁中翻譯**：將翻譯掃描升級為「每批 200 節點 + 16ms 非同步分批續掃（單輪上限 3,000 節點）」，補齊 Vest 實盤介面詞彙與 550+ 簡繁字元映射，確保整個頁面零簡體殘留且絕不卡住 K 線圖表。
> 2. **Anti-Tab-Sleep 交易防休眠（`features.keepAwake`，預設開啟）**：結合 Screen Wake Lock、無害 Web Lock 與每 25 秒本機 MV3 Service Worker 心跳，零音訊、零聯網、開關即時乾淨釋放，並於「一般」設定提供 `chrome://settings/performance` 一鍵複製白名單提示。
> 3. **本機 AI / MCP 橋接伺服器（`mcp/vest-mcp-server.mjs`，預設關閉）**：零外部依賴 Node 20+ stdio MCP 伺服器，嚴格僅綁定 `127.0.0.1` 並以隨機 Token 驗證，開放 7 個安全工具（查帳、查倉、查/改跟單、受控落單/平倉/全平）；落單工具預設唯讀（`allowTrade: false`），強制檢查單筆上限（預設 `$100`）、緊急停止與分頁鎖帳，Vest Token 絕不離開瀏覽器 RAM。設定 →「支援與診斷」內建 3 步教學與一鍵複製 MCP JSON。
>
> *This is **v1.3.3-beta.1 (100% Full-Page SC/EN->TC Translation + Anti-Sleep Keep-Awake + Local MCP Server & In-App Setup Guide)** by **KINFX / Propfirms Drama** (codename Project Usurper). Upgrades UI translation to smooth chunked async scanning (200 nodes per 16ms chunk, up to 3,000 nodes/pass) with expanded Vest SC->TC glossary & 550+ character coverage, adds zero-network Anti-Tab-Sleep Keep-Awake (`features.keepAwake: true` by default), and introduces an opt-in zero-dependency local-only (`127.0.0.1`) MCP server (`mcp/vest-mcp-server.mjs`) with an in-app 3-step setup guide, read-only default, and hard notional/Kill-Switch/Account-Lock risk gates.*

---

## 快速下載與安裝 / Quick Download & Install（1 分鐘完成）

### ⬇️ 第一步：直接下載插件套件（Chrome ZIP / Firefox XPI）
- 👉 **[一鍵下載 Chrome 公測版 ZIP（vest-pro-toolkit-v1.3.3-beta.1-chrome.zip）](https://github.com/Kinfxhk/vest-pro-toolkit/releases/download/v1.3.3-beta.1/vest-pro-toolkit-v1.3.3-beta.1-chrome.zip)**
- 👉 **[一鍵下載 Firefox 公測版 XPI（vest-pro-toolkit-v1.3.3-beta.1-firefox.xpi）](https://github.com/Kinfxhk/vest-pro-toolkit/releases/download/v1.3.3-beta.1/vest-pro-toolkit-v1.3.3-beta.1-firefox.xpi)**
*(或前往 [Releases 頁面](https://github.com/Kinfxhk/vest-pro-toolkit/releases/tag/v1.3.3-beta.1) 下載；右鍵點擊連結選「另存連結為…」即可直接保存。)*

### 🧩 第二步：載入到 Chrome / Brave / Edge
1. **解壓縮**剛下載的 `vest-pro-toolkit-v1.3.3-beta.1-chrome.zip`（Mac 雙擊 / Windows 右鍵「全部解壓縮」），會出現一個叫 **`vest-pro-toolkit-chrome`** 的資料夾（裡面只有插件檔案，已幫你整理好）。
2. 在瀏覽器網址列輸入 **`chrome://extensions`** 並按 Enter。
3. 打開頁面右上角的 **「開發人員模式（Developer mode）」** 開關。
4. 點擊左上角的 **「載入未封裝項目（Load unpacked）」**，直接選取剛才解壓出來的整個 **`vest-pro-toolkit-chrome`** 資料夾（不用再點進子資料夾）→ 按「選取」。
5. 前往 **[next.vestmarkets.com](https://next.vestmarkets.com/)**，閱讀首次彈出的條款視窗並選擇三種啟動模式之一：
   - **「同意並立即啟用 / Accept & Enable Live」**：立即啟用全部功能與 Vest v3 實盤跟單／自動保本模式（仍具完整風控保護）。
   - **「先看一下（安全模擬模式）/ Preview First (Dry-Run Mode)」**：啟用所有介面、計算器、翻譯、自選與紅色新聞功能，跟單與自動保本維持安全模擬模式，隨時可一鍵切換為實盤。
   - **「暫時退出 / Decline & Exit」**：關閉彈窗，本次不啟用任何功能（隨時可由彈窗或右下角膠囊重新開啟）。

> *Quick English Install (Chrome/Brave/Edge): Download [`vest-pro-toolkit-v1.3.3-beta.1-chrome.zip`](https://github.com/Kinfxhk/vest-pro-toolkit/releases/download/v1.3.3-beta.1/vest-pro-toolkit-v1.3.3-beta.1-chrome.zip) → unzip to get `vest-pro-toolkit-chrome/` → open `chrome://extensions` → toggle **Developer mode** ON → click **Load unpacked** and select `vest-pro-toolkit-chrome/` → visit `next.vestmarkets.com` and choose **Accept & Enable Live**, **Preview First (Dry-Run Mode)**, or **Decline & Exit**. For **Firefox 121+**, download [`vest-pro-toolkit-v1.3.3-beta.1-firefox.xpi`](https://github.com/Kinfxhk/vest-pro-toolkit/releases/download/v1.3.3-beta.1/vest-pro-toolkit-v1.3.3-beta.1-firefox.xpi) or see the Firefox installation section below.*

---

## 介面實覽 / Interface Preview

### 1. 8 款 Studio 與閱讀主題實機對比（打直窗簾全景：跟單監控台 ＋ 止蝕風險計算器）
*Live 8-Theme Vertical Curtain Comparison on Vest Markets (`NAS100-PERP`): **Studio Neutral（專業炭灰）· Midnight Slate（深空暗藍）· OLED Focus（極致暗房）· Institutional（機構金藍）· Emerald（翡翠夜幕）· Soft Graphite（低眩石墨）· Soft Paper（柔光紙本）· Warm Daylight（柔光護眼）** — zero-emoji, `tabular-nums`, 100% non-destructive to Vest's native page.*

<img src="docs/screenshots/10-themes-vertical-curtain-live.png" alt="8 Curated Studio and Reading Themes Vertical Curtain Live Comparison on Vest Markets" width="100%" />

### 2. 8 款主題工具列彈窗全景對比（Toolbar Popup 打直窗簾 ＋ 主題下拉選單）
*Live 8-Theme Toolbar Popup Comparison with the new Appearance theme dropdown across all 8 palettes.*

<img src="docs/screenshots/11-themes-vertical-curtain-popup.png" alt="8 Curated Studio and Reading Themes Toolbar Popup Vertical Curtain Comparison" width="100%" />

### 3. Studio Neutral 實機工作區：展開跟單實時監控台 ＋ 止蝕風險計算器
*Live Studio Neutral Workspace (`1680×940` Retina): Expanded Multi-Account Copy Monitor alongside the Pre-Trade Stop-Loss Risk Calculator HUD with live R:R, required margin, and reverse position sizing.*

<img src="docs/screenshots/12-studio-neutral-workspace-live.png" alt="Studio Neutral Live Workspace with Copy Monitor and Risk Calculator HUD" width="100%" />

### 4. Studio Neutral 零遮擋收合狀態：頂部靈動島 Mini Pill ＋ 左側邊緣垂直標籤（`KINFX · Vest`）
*Zero-Obstruction Collapsed Mode: Top-header Dynamic Island pill (`SIM · 3帳 · uPnL · Total Equity`) and left-edge vertical tab below Vest's Feedback button — 0px chart obstruction.*

<img src="docs/screenshots/14-studio-neutral-collapsed-live.png" alt="Studio Neutral Zero-Obstruction Collapsed Left-Edge Tab and Dynamic Island Pill" width="100%" />

### 5. Studio Neutral 4 分頁精簡設定 ＋ 主題配色下拉選單（`一般 / 功能開關 / 圖表視覺 / 支援與診斷`）
*Categorized 4-Tab Settings HUD with the Appearance theme selector and top-header Dynamic Island pill.*

<img src="docs/screenshots/13-studio-neutral-settings-live.png" alt="Studio Neutral 4-Tab Categorized Settings HUD and Theme Dropdown" width="100%" />

### 6. v1.3.0 實盤畫面參考：頂部靈動島 ＋ 4 帳號實盤 Dashboard（`★` 切主帳・實時餘額）
*Earlier Live v1.3.0 Capture: 4-Account Live Dashboard with exact balances, realized PnL, and 1-click `★` Master switcher.*

<img src="docs/screenshots/08-dynamic-island-dashboard-v130.png" alt="v1.3.0 Live Dynamic Island and 4-Account Dashboard" width="100%" />

### 7. 首次強制條款三選一彈窗：實盤啟用 / 先看一下（Dry-Run）/ 暫時退出
*First-Run 3-Option Consent Modal (Live Vest Capture): Enable Live, Preview First (Dry-Run), or Decline & Exit.*

<img src="docs/screenshots/04-startup-3-options-modal.png" alt="First-Run 3-Option Consent Modal on Live Vest Markets" width="100%" />

### 8. 真實手機（390×844）/ 平板（768×1024）視窗切換對比
*Real Native Tablet & Mobile Responsive Window Switcher.*

<img src="docs/screenshots/05-tablet-mobile-viewport-switcher.png" alt="Tablet 768px and Mobile 390px Live Viewport Switcher Comparison" width="100%" />

### 9. 6 色 BTC Workspaces 一鍵切換 ＋ 分頁鎖定帳號防呆
*6-Color BTC Workspaces 1-Click Switcher & Per-Tab Account Lock Mismatch Guard.*

<img src="docs/screenshots/06-workspace-account-lock-demo.png" alt="6-Color BTC Workspaces and Account Lock Guard Demo" width="100%" />

### 10. 一鍵 Watchlist 預設包 ＋ 透明 `LQKINFX` 還原提示 ＋ 三層免費公告翻譯
*One-Click Watchlist Presets, Transparent `LQKINFX` Undo Toast, and 3-Tier Free Announcement Translator.*

<img src="docs/screenshots/03-consent-coupon-news-translate.png" alt="Consent Modal, Transparent Coupon Undo Toast, and 3-Tier News Translator" width="100%" />

---

專為 [Vest Markets](https://next.vestmarkets.com/) 交易者打造的開源 Chrome / Firefox 擴充功能（Manifest V3，開發代號 *Project Usurper*）。
100% 原生 Vanilla ES Module 架構：**無需打包（No bundler）、零執行期依賴、零遙測（Zero Telemetry）。**

An open-source Chrome & Firefox WebExtension (Manifest V3) for [Vest Markets](https://next.vestmarkets.com/) traders.
100% original vanilla ES-module code: **no bundler, no runtime dependencies, zero telemetry.**

> **免責聲明 / Disclaimer（香港非持牌教育工具及機器翻譯聲明）**
> 本工具由 **KINFX / Propfirms Drama** 開發，屬獨立開源本機瀏覽器社群及教育性質工具，**與 Vest Markets 並無任何隸屬、認可或營運關係**。
> KINFX / Propfirms Drama **並非香港證監會（SFC）或其他司法管轄區之持牌金融機構或投資顧問**。本擴充功能內的所有風險計算、數據展示、介面翻譯及模擬工具僅供教育及交易流程輔助參考，**絕不構成任何投資建議、要約或招攬**。
> **機器翻譯聲明**：公告／新聞翻譯功能僅供閱讀便利參考；一切合約規則、臨時槓桿限制、系統維護及出金條款均以 **Vest 官方英文原文** 為準。永續合約槓桿交易涉及極高虧損風險，落單前請務必於 Vest 官方介面自行核對。
>
> *Independent open-source local browser tool by KINFX / Propfirms Drama — not affiliated with, endorsed by, or operated by Vest Markets. KINFX / Propfirms Drama is not an SFC-licensed service or investment adviser, and nothing in this toolkit constitutes investment advice or solicitation. Machine translation is for reading convenience only; the official Vest English text governs all contract rules, temporary leverage limits, maintenance, and payouts. Leveraged perpetual futures trading carries a high risk of loss.*

---

## 功能對比：Vest Pro Toolkit vs 坊間同類工具 / Feature Comparison

> *註：同類工具 A 代表主流閉源瀏覽器跟單擴充，同類工具 B 代表常見收費／社群跟單腳本；下表僅以常見公開功能形態作一般參考，實際規格以各工具最新發佈為準。*

| 功能項目 / Feature | **Vest Pro Toolkit**<br>(`v1.3.3-beta.1`) | 同類工具 A<br>*(閉源跟單擴充)* | 同類工具 B<br>*(收費／社群腳本)* |
|---|:---:|:---:|:---:|
| 免費且 MIT 全開源（源碼公開可審計）<br>*Free & MIT Open Source* | **✓** | ✗ | ✗ |
| 零遙測・零第三方伺服器・Token 僅留分頁 RAM<br>*Zero Telemetry / RAM-Only Token* | **✓** | 部分 | ✗ |
| 多帳號 Trade Copy ＋ 逐帳 BE／二次確認平倉 ＋ 主帳圓點<br>*Multi-Account Copy + Per-Account BE/Close + Master dot* | **✓** | ✓ | ✓ |
| 頂部靈動島（Hover 預覽／Click 釘選）＋ 防分頁休眠 Keep-Awake<br>*Dynamic Island Header Pill + Anti-Tab-Sleep Keep-Awake* | **✓** | ✗ | ✗ |
| 本機 MCP Server（`127.0.0.1`）讓 AI 查倉／改跟單／受控落單<br>*Local MCP Server for Claude / Cursor / Hermes* | **✓** | ✗ | ✗ |
| 啟動 3 選 1（實盤 / Dry-Run 模擬 / 暫時退出）<br>*3-Option Startup (Live / Dry-Run / Exit)* | **✓** | ✗ | ✗ |
| 下單前止損風險計算器 ＋ 反推手數一鍵填入<br>*Pre-Trade Stop-Loss Calculator & Sizer* | **✓** | ✗ | 部分 |
| Auto-BE 自動保本 ＋ 日最大虧損／止盈保護鎖<br>*Auto-BE + Daily Loss & Profit Lock* | **✓** | 部分 | 部分 |
| 6 語言專業介面翻譯（繁中為主）＋ 公告三層翻譯<br>*6-Locale UI i18n + 3-Tier News Translate* | **✓** | ✗ | ✗ |
| 命名 Workspaces（16 組・6 色綁帳・圖表快照）<br>*Named Workspaces & Chart Snapshots* | **✓** | ✗ | ✗ |
| 分頁鎖定交易帳號防呆警告（多開防落錯帳）<br>*Per-Tab Account Lock Mismatch Guard* | **✓** | ✗ | ✗ |
| 圖表視覺自訂（箭嘴＋細字成交價・浮盈標籤透明化）<br>*Chart Visuals (Arrows+Price & Translucent Tags)* | **✓** | ✗ | ✗ |
| Red Folder 財經日曆倒數 ＋ 一鍵 Watchlist 預設包<br>*Red Folder Calendar + Watchlist Presets* | **✓** | ✗ | ✗ |
| 8 款主題（預設 Studio Neutral，含柔光紙本／低眩石墨）＋ 下拉選單<br>*8 Themes (Studio Neutral default, Soft Paper / Soft Graphite) + theme menu* | **✓** | ✗ | ✗ |
| Chrome ＋ Firefox 雙瀏覽器支援（MV3）<br>*Chrome & Firefox MV3 Dual Support* | **✓** | ✗ | ✗ |
| 透明支持碼還原掣（可隨時關閉、絕不偷換）<br>*Transparent Support Code w/ Undo & Toggle* | **✓** | ✗ | ✗ |

---

## 核心功能一覽 / Key Features

| 功能 / Feature | 檔案 / Files | 說明 / Details |
|---|---|---|
| **非破壞性圖表視覺優化**<br>Chart Visuals (Arrows & Translucent Tags) | `src/shared/chart-visuals.js`, `src/content/vest-page-bridge.js`, `src/content/phase2-panels.js` | 於 MAIN world 非破壞性掛接 Vest TradingView 圖表實例：將預設 `B`/`S` 圓點換成乾淨成交箭嘴＋細字成交價（`▲/▼ 96,420`，5 種樣式可選，字級 9–13px 與透明度可調），並將持倉／掛單／TP／SL 標籤設為通透（20%–100%，附 35% / 55% / 100% 預設）及靠左停靠讓出右側 K 線；100% 即時可逆免重載。 |
| **可拖曳浮動膠囊 + 快捷設定分頁**<br>Draggable Floating Capsule & Settings Tab | `src/content/risk-panel.js`, `src/content/styles.css` | 收合時顯示精緻可拖曳膠囊（`KINFX · Vest`、即時狀態燈、風險徽章），一鍵展開／收合並於 `chrome.storage.local` 記住拖曳座標（自動視窗邊界限制）。展開面板內建 **設定 / Settings** 分頁，免離開交易畫面即時切換語言、主題、視窗模式、功能開關、賬戶結餘及問題回報。 |
| **Studio Neutral 預設 + 8 款主題**<br>Studio Neutral default & 8 themes | `src/shared/constants.js`, `src/content/styles.css`, `src/popup/popup.css` | 預設主題 id 仍是 `vest_native`（Studio Neutral）。Appearance 用下拉選單切換。另有 `soft_paper`（柔光紙本）同 `soft_graphite`（低眩石墨）兩個護眼主題；未知 id 會退回 `vest_native`。 |
| **命名工作區與圖表快照**<br>Named Workspaces & Chart Snapshots | `src/shared/workspaces.js`, `src/content/workspace-panel.js`, `src/content/vest-live-adapter.js` | 最多儲存 16 個工作區（本機 `vpt_workspaces`），記錄賬戶鎖定、合約、風險預設、主題、視窗模式、緊湊模式與可選 Vest 圖表佈局及畫線快照（`GET/PUT /v3/user-state/charts/{symbol}`，單筆上限 120KB）。提供 HUD 工作區分頁、浮動膠囊一鍵切換器與嚴格驗證的 JSON 匯入／匯出。 |
| **單分頁賬戶鎖定保護**<br>Per-Tab Account Lock Guard | `src/content/account-lock.js` | 以分頁獨立的 `sessionStorage`（`vpt_tab_locked_account`）鎖定目前賬戶，監聽跨分頁 `vest-active-account:*` 切換並即時於下單區右上方顯示非破壞性不一致警示橫幅，提供「切回鎖定賬戶」與「解除鎖定」按鈕，避免多視窗誤下錯賬戶。 |
| **非破壞性官方介面微調**<br>Non-Destructive UI Tweaks | `src/shared/settings.js`, `src/content/dom-utils.js`, `src/content/styles.css` | 可隨時開關的純 CSS `vpt-tweak-compact`（緊湊模式，縮減非關鍵間距釋放圖表高度）與 `vpt-tweak-accent-bar`（頂部 2px 賬戶／工作區識別色條），100% 即時可逆，嚴格遵守 Vest Prop 條款，絕不隱藏或改動任何原生風控、保證金或強平提示。 |
| **桌面 ↔ 平板 / 手機介面切換**<br>Desktop / Tablet / Mobile Switcher | `src/content/viewport-mode.js` | 支援 `desktop`（預設）、`tablet`（`768px`）、`mobile`（`390px`）三段切換，支援面板／彈窗按鈕及快捷鍵 **`Alt+V`** 循環切換。純非破壞性根節點 CSS 樣式（`vpt-viewport-tablet` / `vpt-viewport-mobile`），附頂部「退出平板／手機模式」藥丸按鈕，手機模式下 HUD 自動化為精巧底部抽屜（Bottom Sheet），**完全不破壞 React 狀態或節點樹**。 |
| **6 語言專業交易介面翻譯（含防循環保護）**<br>6-Language Trading i18n & Anti-Loop Guard | `src/shared/i18n.js`, `src/shared/glossary.js`, `src/content/translator.js` | 支援 **繁體中文（香港 `zh-HK`，預設）、繁體中文（台灣 `zh-TW`）、简体中文（`zh-CN`）、English（`en`）、日本語（`ja`）、한국어（`ko`）**。內建 190+ 永續合約專業術語對照表。只修改純文字節點，自動跳過數字、價格、合約代碼、輸入框及 `.vpt-*` 擴充 UI，並內建**自觸發抑制（`isApplying`）、150ms 防抖及單批 200 節點上限**，避免高頻盤口跳動卡頓。 |
| **止蝕風險計算器與反向倉位計算**<br>Risk Calculator & Position Sizer | `src/shared/risk-math.js`, `src/content/risk-panel.js` | 線性永續合約演算法：1 點變動 = `qty × $1`；槓桿僅改變所需保證金與強平價。支援 `$50 / $100 / $200 / 自訂` 反向計算倉位（向下無條件捨去至 `sizeDecimals`），並透過 React 原生 Setter 一鍵填入落單表單。 |
| **紅色新聞財經日曆橫幅**<br>Red Folder Economic Calendar | `src/shared/econ-calendar.js`, `src/content/red-folder.js` | 將 HKT（UTC+08:00）數據轉換為使用者本地時間並提供即時倒數。可自訂 ± 警示窗口（預設 ±15 分鐘）紅燈脈動提醒與落單區軟警示，絕不強行鎖倉；中文介面顯示中英雙語，`en`/`ja`/`ko` 顯示英文事件名稱。可選桌面通知。 |
| **Vest v3 實盤橋接、Auto-BE & Trade Copier**<br>Live Vest v3 Execution, Auto-BE & Trade Copier | `src/content/vest-page-bridge.js`, `src/content/vest-live-adapter.js`, `src/content/auto-be.js`, `src/content/trade-copier.js` | 被動式分頁 RAM-only 橋接器（僅在使用者同意後注入，擷取 `api-gateway.hz.vestmarkets.com` 登入 Token 並以 4 分鐘快取管理子賬戶 JWT，絕不寫入 Storage 或外洩）。支援主賬戶落單偵測（`open`/`append`/`reduce`/`close`）、`AutoBeEngine` 實盤移動止蝕（`POST`/`PUT /v3/positions/stop-loss`）及 `TradeCopierEngine` 實盤跟單，內建冪等去重、滑價保護與緊急停止，並可隨時一鍵於 **LIVE** 與 **DRY-RUN** 間切換（未登入時自動安全回退模擬模式）。 |
| **獨立浮動「跟單實時監控台」**<br>Floating Trade Copy Monitor (Live & Dry-Run) | `src/shared/copy-monitor-state.js`, `src/content/copy-monitor.js` | 獨立開關（`copyMonitorEnabled`），可拖曳並記住座標，支援 **展開表格 / 迷你摘要條（Mini Pill）/ 隱藏** 三模式。頂部顯示 **LIVE（翡翠金）／DRY-RUN（藍）** 狀態徽章（可一鍵切換）、**同步頻率選擇器（`1s / 2s / 3s / 5s / 10s / 15s / 30s`）**、跨賬戶 **總餘額（Total Equity）、總 uPnL 與總已實現盈虧**、`All BE` 及 2 次點擊 4 秒確認 `Flatten All`；實盤模式按設定間隔輪詢真實賬戶餘額與持倉（分頁隱藏自動暫停、出錯自動退避、平倉後 1.2 秒自動即時更新），每賬戶顯示 **餘額／已實現盈虧／浮盈** 並支援獨立 `BE`、2 次點擊 `平倉 / Close`、`暫停` 及 **日最大虧損保護 (`maxDailyLossUsd`) + 日止盈鎖定 (`dailyProfitLockUsd`)**。 |
| **一鍵自選合約組合 ＋ Vest 官方收藏同步**<br>Watchlist Presets & Official Favorites Sync | `src/shared/watchlist-presets.js`, `src/content/risk-panel.js` | 獨立開關（`watchlistEnabled`），內建 5 套已核實 Vest 合約組合（期指核心、貴金屬與能源、外匯主流、加密貨幣、美股科技晶片）。支援一鍵合併／覆蓋、篩選、友好別名顯示、快速跳轉交易頁，以及 **「同步至 Vest 官方收藏」**（呼叫 `PATCH /v3/user-state/accounts/{accountId}/favorites`，未登入時優雅保留本機清單）。 |
| **3 層免費公告／新聞機器翻譯**<br>3-Tier Announcement Translator | `src/shared/news-translate.js`, `src/content/news-translator.js` | 預設關閉（`newsTranslateEnabled` 手動啟用）。提供 3 種免費引擎：`chrome_builtin`（預設，100% 本機零網絡）、`google_free`（手動啟用，採用 `optional_host_permissions`，僅傳送公開公告文字）、`deepl_free`（自備免費 API Key，僅存於本機）。僅掃描公開公告與長英文段落（≥24字），絕不改動表單、價位、表格與圖表，每段附 `[原文 / 譯文]` 一鍵切換與免責提示。 |
| **全模組獨立開關與非遮擋佈局**<br>Universal Toggles & Layout Safety | `src/popup/*`, `src/content/styles.css`, `src/shared/data-sources.js` | 每個視窗與功能（HUD、介面翻譯、公告翻譯、紅色新聞、自選組合、跟單監控、Auto-BE、Copier、支持碼 `LQKINFX`）皆可於 Popup 與 HUD 獨立開關。內建雙向合約別名映射（`NQ-PERP` ↔ `NDX-USD-PERP`、`ES-PERP` ↔ `SPX-USD-PERP`、`RTY-PERP` ↔ `RTY-USD-PERP`），預設停靠避開 Vest 圖表與右側下單區。 |
| **透明支持碼機制 (`LQKINFX`) ＋ 合作平台優惠碼卡片**<br>Transparent Support Code & Zero-Risk Partner Codes Card | `src/content/consent.js`, `src/content/coupon-swap.js`, `src/shared/partner-codes.js`, `src/content/phase2-panels.js`, `src/popup/popup.js` | 首次使用須閱讀並捲動同意條款後才啟用所有功能。於 `next.vestmarkets.com` 結帳頁自動套用 `LQKINFX`（記住原代碼並即時彈出含 **還原 / Undo** 按鈕的提示，手動輸入或聚焦即停，絕不代點「套用」或付款）。另於彈窗及設定內建可折疊、可隱藏的「支持免費開源 · 合作平台優惠碼」卡片（9 間已核實 KINFX 合作平台，純點擊／複製，零跨站權限與注入）。 |
| **私隱優先 GitHub 問題回報與本機去敏錯誤日誌**<br>Privacy-First Issue Reporting & Local Error Log | `src/shared/diagnostics.js`, `src/shared/error-log.js`, `.github/ISSUE_TEMPLATE/*` | 內建「前往 GitHub 回報」、「複製匿名診斷資料」及「檢視／清除本機錯誤日誌」控制項。僅於本機 `chrome.storage.local` 保留最多 50 筆（診斷附帶最近 8 筆）擴充功能專屬的去敏錯誤紀錄，**自動遮蔽 Token、JWT、電郵、URL 查詢字串、`0x` 地址及 6 位以上長數字，嚴格排除任何賬戶結餘、跟隨賬戶、價位或持倉**。 |
| **交易防休眠保持喚醒**<br>Anti-Tab-Sleep Keep-Awake | `src/content/keep-awake.js`, `src/background.js` | 預設開啟（`features.keepAwake: true`）。透過 Screen Wake Lock（視窗可見時自動獲取／恢復）、無害 Web Lock 與每 25 秒本機 MV3 Service Worker 心跳防止分頁睡眠斷線；零聯網、零音訊、關閉即時釋放，並於設定提供 `chrome://settings/performance` 白名單複製提示。 |
| **本機 AI / MCP 橋接伺服器**<br>Local MCP Server & Bridge | `mcp/vest-mcp-server.mjs`, `src/shared/mcp-config.js`, `src/content/mcp-bridge.js` | 預設關閉（`features.mcpBridge: false`）。零依賴 Node 20+ stdio MCP 伺服器，僅綁定 `127.0.0.1` 並以隨機 Token 驗證，開放 7 個工具（查帳、查倉、查/改跟單、受控落單/平倉/全平）。預設唯讀（`allowTrade: false`），落單強制受名義上限（預設 `$100`）、緊急停止與分頁鎖帳保護；設定 →「支援與診斷」內建一鍵複製 MCP JSON。 |
| **唯讀新版本通知（不自動更新）**<br>Read-Only Update Notifier | `src/shared/update-checker.js`, `src/content/phase2-panels.js`, `src/popup/popup.js` | 僅在同意條款且啟用「新版本提示」時，每 12 小時以不帶 Cookie 的公開唯讀 GET 檢查 GitHub Releases 是否有新版本，**絕不自動下載、絕不自動更新、絕不自動開頁**。通知列提供「前往 GitHub 查看」、「略過此版本」與「不再提示」，亦可於設定／彈窗完全關閉。 |

---

## 本機 AI / MCP 橋接（Claude Desktop / Cursor / Hermes）

`mcp/vest-mcp-server.mjs` 為零外部依賴的 Node 20+ 本機 MCP stdio 伺服器，僅綁定 `127.0.0.1`（預設埠 `39123`），絕不監聽 `0.0.0.0` 或對外開放。Vest 登入 Token 始終留在瀏覽器分頁 RAM 內，AI 僅能透過授權的 7 個工具與插件互動：

- **唯讀工具**：`vest_list_accounts`、`vest_get_positions`、`vest_get_copier_config`
- **跟單設定**：`vest_set_copier_followers`
- **受控交易（預設關閉，需開啟 `allowTrade` 並強制驗證 `notionalUsd <= maxOrderNotionalUsd`、Account Lock 與 Kill-Switch）**：`vest_open_order`、`vest_close_position`、`vest_flatten_all`

快速接駁 3 步驟：
1. 於 Vest 交易頁打開 HUD **設定 → 支援與診斷 →「AI / MCP 本機接入與教學」**，打開「啟用本機 MCP 橋接」。
2. 點擊 **「一鍵複製 MCP 設定 JSON」**，貼入 Claude Desktop / Cursor / Hermes 的 `mcpServers` 設定並將 `args[0]` 改為本機 `mcp/vest-mcp-server.mjs` 的絕對路徑。
3. 重新載入你的 AI 客戶端，即可讓 AI 查倉、調整跟單或於單筆上限內受控落單。

> *Local MCP Bridge (`mcp/vest-mcp-server.mjs`): Zero-dependency Node 20+ stdio MCP server strictly bound to `127.0.0.1` (default port `39123`, authenticated via `VPT_MCP_TOKEN`). Disabled by default (`features.mcpBridge: false`, `allowTrade: false`). Enable in HUD Settings → Support → AI / MCP Local Bridge and click **Copy MCP Config JSON**.*

---

## 安裝方式 / Install (Unpacked in Chrome)

1. 開啟 Chrome 並前往 `chrome://extensions`
2. 開啟右上角 **開發人員模式（Developer mode）**
3. 點擊 **載入未封裝項目（Load unpacked）**，選擇包含 `manifest.json` 的專案資料夾
4. 開啟 <https://next.vestmarkets.com/>，先閱讀 **條款、私隱及支持方式披露**，捲動至底部並依需要選擇 **同意並立即啟用（Live）**、**先看一下（安全模擬模式）** 或 **暫時退出**
5. 固定擴充功能圖示於工具列，或直接使用頁面上的可拖曳浮動膠囊（`KINFX · Vest`）及 **`Alt+V`** 快捷鍵

Requires Chrome 110+. After modifying source files, click the reload button on `chrome://extensions` and refresh the Vest tab. For a Mac screenshot pass, follow [docs/MAC-SCREENSHOTS.md](docs/MAC-SCREENSHOTS.md).

---

## Firefox 安裝方式 / Install in Firefox (WebExtensions MV3, Firefox 121+)

先執行打包指令產生獨立 Firefox 套件（或直接下載 Release 提供的 Firefox 套件）：

```bash
node tools/build-packages.mjs
```

這會於 `dist/` 建立：
- `dist/vest-pro-toolkit-firefox/`（已將 `manifest.firefox.json` 複製為 `manifest.json` 的乾淨插件資料夾）
- `dist/vest-pro-toolkit-v1.3.3-beta.1-firefox.xpi`（Firefox 封裝檔）

### 方式一：標準版 Firefox 121+（載入暫用附加元件 / Load Temporary Add-on）
1. 在 Firefox 網址列輸入 **`about:debugging#/runtime/this-firefox`** 並按 Enter。
2. 點擊 **「載入暫用附加元件…（Load Temporary Add-on…）」**。
3. 選擇已解壓的 Firefox 套件資料夾 **`dist/vest-pro-toolkit-firefox/`** 內的 **`manifest.json`**。
4. 前往 **[next.vestmarkets.com](https://next.vestmarkets.com/)**，閱讀並同意首次彈出的條款視窗即完成。

### 方式二：Firefox Developer Edition / Nightly（安裝 `.xpi` 檔）
1. 於 `about:config` 將 `xpinstall.signatures.required` 設為 `false`（未簽署公測包所需）。
2. 開啟 **`about:addons`** → 點擊右上角齒輪圖示 → **「從檔案安裝附加元件…（Install Add-on From File…）」** → 選取 **`dist/vest-pro-toolkit-v1.3.3-beta.1-firefox.xpi`**（或直接拖曳 `.xpi` 至視窗）。

> **Firefox 公告翻譯提示 / Note on Announcement Translation in Firefox:**
> Firefox 並未內建 Chrome 的本機 `Translator` API；於 Firefox 開啟公告／新聞翻譯時，插件會自動提示並引導你於設定中切換為可選的 **Google Free** 或 **DeepL Free**（並於擴充功能彈出視窗點按授權可選網域權限）。

---

## 私隱與安全保證 / Privacy & Security Guarantees

- **零遙測（Zero Telemetry）**：無分析 SDK、無追蹤像素、無後端接收伺服器、無 `sendBeacon` / `XMLHttpRequest` / `WebSocket` 遙測。自動化測試會靜態掃描所有 `src/` 檔案以確保持續合規。
- **唯讀公開資料請求**：預設僅以 `credentials: "omit"`（不帶 Cookie、不帶憑證）進行以下公開唯讀 GET 請求：
  - `https://server-prod.hz.vestmarkets.com/v2/exchangeInfo`（每 60 分鐘快取一次，經 `src/shared/data-sources.js`）
  - `https://propfirmsdrama.com/wp-content/pfd-data/tools/econ-calendar.json`（每 6 小時快取一次，經 `src/shared/data-sources.js`）
  - **可選唯讀 GitHub 新版本檢查**：`https://api.github.com/repos/Kinfxhk/vest-pro-toolkit/releases`（每 12 小時一次不帶 Cookie 的公開 GET，經 `src/shared/update-checker.js`）。**零自動下載、零自動更新、零自動開頁**，且可隨時在設定或彈窗中關閉「新版本提示（`features.updateNotifier`）」以完全停止請求。
  *(Optional read-only GitHub release check: cookie-less GET every 12h to check for newer releases; zero auto-download, zero auto-update; can be disabled completely in Settings / Popup.)*
- **可選網域權限（Optional Host Permissions）**：`https://translate.googleapis.com/*` 與 `https://api-free.deepl.com/*` 僅列於 `optional_host_permissions`，安裝時**不會**要求額外權限，僅在使用者明確開啟公告翻譯、選擇對應引擎並手動授權後才會用於翻譯公開公告文字。
- **零 HTML 注入**：所有 UI 皆使用 `document.createElement` 與 `textContent` 建構，全專案零 `innerHTML` / `insertAdjacentHTML`。
- **使用者點擊才開啟 GitHub**：問題回報功能不會自動連網，僅於使用者主動點擊「前往 GitHub 回報」時於新分頁開啟預填匿名診斷資料的 `github.com` 連結。
- **本機去敏錯誤日誌（Local Scrubbed Error Log）**：僅記錄源自擴充功能自身（`chrome-extension://`、`moz-extension://` 或內部模組）的錯誤至本機 `chrome.storage.local`（50 筆環形緩衝區、速率上限及防重入保護），寫入前強制遮蔽 Token、電郵、查詢字串、`0x` 地址與長數字，絕不自動上傳，使用者可隨時於設定或彈窗檢視與一鍵清除。
- **Token 嚴格僅留於分頁記憶體（RAM-only）**：Vest 登入階段與每賬戶短期 Token（4 分鐘 TTL）僅存在於 `vest-page-bridge.js` 的私有閉包記憶體內，**絕不掛載於 `window`、絕不寫入 `localStorage` / `sessionStorage` / `chrome.storage`、絕不寫入錯誤日誌、亦絕不傳送至任何非 Vest 官方網域**。所有擴充設定僅存放於本機 `chrome.storage.local`。

---

## 專案架構 / Architecture

```text
manifest.json                         Chrome MV3; storage/alarms/notifications; allow-listed hosts
manifest.firefox.json                 Firefox 121+ MV3; background.scripts (module) + gecko settings
src/background.js                     Background worker/event page: alarms -> cache exchangeInfo (60m) & econ calendar (6h)
src/shared/                           Pure ES modules (Node unit-testable, zero top-level DOM/chrome)
  constants.js                        URLs, themes (6, default vest_native), viewport modes (3), versions, support code
  partner-codes.js                    Pure static directory of 9 verified KINFX partners (click/copy only, zero host permissions)
  chart-visuals.js                    Pure Chart Visuals normalization, alpha color conversion & Vest mark transforms
  settings.js                         Schema, consent record, feature gating, uiTweaks, chartVisuals, HUD position sanitization
  workspaces.js                       Named Workspaces schema (max 16), 120KB chart snapshot cap, strict JSON import/export
  diagnostics.js                      Privacy-preserving diagnostics sanitizer & GitHub issue URL builder
  error-log.js                        Local PII-scrubbed 50-entry error ring buffer & extension-only global capture
  risk-math.js / format.js            Linear perp risk math & reverse position sizing
  econ-calendar.js                    HKT parsing, countdown, ± danger window, locale-aware titles
  i18n.js / glossary.js               6-locale UI strings + 190+ trading glossary (zh-HK/TW/CN/en/ja/ko)
  data-sources.js                     Public read-only fetch + sanitize + cache
  update-checker.js                   Read-only GitHub release checker (semver + 12h cache, notify only)
src/content/
  loader.js                           Classic content script -> dynamic import() of main.js
  main.js                             Consent-gated orchestrator + live bridge + theme/viewport/lock/UI tweaks/HUD lifecycle
  vest-page-bridge.js                 Passive MAIN-world RAM-only Vest v3 session bridge (injected after consent)
  vest-live-adapter.js                Vest v3 API adapter (accounts, positions, orders, stop-loss, favorites, chart state)
  workspace-panel.js                  HUD Workspaces tab + 1-click floating capsule workspace switcher
  account-lock.js                     Per-tab sessionStorage Account Lock Guard & mismatch warning banner
  viewport-mode.js                    Non-destructive Desktop/Tablet/Mobile switcher + Alt+V shortcut
  risk-panel.js                       Draggable floating capsule, Risk, Watchlist, Workspaces, Settings tabs
  phase2-panels.js                    Auto-BE & Trade Copier config & dry-run sandbox UI tabs
  auto-be.js / trade-copier.js        Pure Auto-BE & Trade Copier engines (Live + Dry-Run)
  consent.js / coupon-swap.js         3-option first-run consent modal & transparent LQKINFX support toggle
  red-folder.js / translator.js       Red Folder banner & React-safe text-node translator
  page-readers.js / dom-utils.js      Passive DOM heuristics, React-safe setter, themed toast & UI tweak helpers
  styles.css                          Vest Native + 5 visual themes, capsule/HUD, Workspaces, Account Lock & UI tweaks
src/popup/                            Popup UI (6 languages, 6 themes, viewport switch, UI tweaks, diagnostics, terms)
.github/ISSUE_TEMPLATE/               Privacy-first bug report & feature request YAML templates
tests/run-tests.mjs                   Zero-dependency Node unit & static hygiene test suite
tools/check-syntax.mjs                JSON parse + `node --check` + Chrome & Firefox manifest verification
tools/build-packages.mjs              Builds ready-to-load Chrome (.zip) & Firefox (.xpi) packages in dist/
```

---

## 開發與驗證 / Develop & Verify

```bash
node tools/check-syntax.mjs && node tests/run-tests.mjs && node tools/build-packages.mjs
```

Requires Node 20+. An optional jsdom end-to-end smoke test is also available:

```bash
npm i --no-save jsdom && node tests/dom-smoke.mjs
```

---

## 授權條款 / License

MIT License — Copyright (c) 2026 KINFX / Propfirms Drama. See [LICENSE](LICENSE).
