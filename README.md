**Maintenance Discontinued — Final Community Wrap-Up Release（已暫停後續維護・最終收尾版）**

# Vest Pro Toolkit · v1.3.4

[Vest 官方交易終端](https://next.vestmarkets.com/) 已提供原生多帳戶及進階交易流程。配合 [Propfirms Drama 實用工具頁](https://propfirmsdrama.com/practical-tools/) 的安排，KINFX / Propfirms Drama 已停止後續維護。這次整理及檢查過的社群版本依 [MIT 授權](LICENSE) 按現狀提供，供本機使用、研究或保留歷史紀錄。日後 Vest 網頁或 API 變更可能令部分功能失效。

Vest now provides native multi-account and advanced trading workflows in its official terminal. Maintenance has ended. This independent community extension is provided as-is under MIT for local builds and historical reference. There is no ongoing support, automatic release polling or promise of future compatibility.

**首次使用建議選「先看一下 / Dry-Run」。** 實盤模式可以發出真實交易指令。工具與 Vest Markets 無隸屬關係，計算及翻譯僅供參考。使用前請閱讀[私隱說明](PRIVACY.md)。

## 取得正確版本 / Get the final build

在 [GitHub Releases](https://github.com/Kinfxhk/vest-pro-toolkit/releases) 查看 **v1.3.4**。若尚未上載，請使用本版原始碼依下列步驟建置。舊標籤 `v1.3.3-beta.1` 指向 `8f4c843`，其面板預設展開。最終版保留新版預設收合介面，已有的版面設定則會沿用。

Use the v1.3.4 assets if available or build this revision locally. The older public beta predates the collapsed HUD. Browser packages contain the extension and license. The optional Node MCP server is distributed separately in the source tree.

### 本機建置 / Build and verify

使用 Node.js 22、npm、`zip` 及 `unzip`，在專案根目錄執行以下指令。瀏覽器擴充功能沒有執行階段套件依賴。`jsdom` 只用於本機測試。

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run build
```

The tests use fixtures and a loopback server. The build checks both manifests and compares each archive entry with its source. The generated `dist/` directory is ignored by Git.

| 瀏覽器 | 本機安裝 / Local installation |
| --- | --- |
| Chrome 110+ | 解壓 `vest-pro-toolkit-v1.3.4-chrome.zip`。在 `chrome://extensions` 開啟「開發人員模式」，按 **Load unpacked**，選 `vest-pro-toolkit-chrome/`。自行建置可直接選 `dist/vest-pro-toolkit-chrome/`。 |
| Firefox 128+ | `vest-pro-toolkit-v1.3.4-firefox.xpi` **未簽署，僅供臨時載入**。在 `about:debugging#/runtime/this-firefox` 按 **Load Temporary Add-on**，選 XPI 或 `dist/vest-pro-toolkit-firefox/manifest.json`。重啟後需重新載入。 |

Chrome users should select the unzipped extension folder. Firefox users can load the unsigned build temporarily for the current session. The additional `-cws-upload.zip` places the Chrome manifest at the archive root for packaging checks. It does not indicate store approval. Reload existing Vest tabs after changing versions and remove duplicate installations.

## 啟動及使用 / Start safely

1. 開啟 Vest 分頁，閱讀條款至底部。本版更新了資料用途說明，舊版使用者亦須重新同意。可先取消勾選預設開啟的 `KINFX` 合作碼。它可能取代現有代碼，提示中的「還原」可復原。工具不會替你點擊套用或付款。作者可能獲得推薦分成，優惠以結帳頁為準。
2. 選 **Dry-Run** 會模擬跟單和自動保本，仍可經 Vest 查閱賬戶資料。**Live** 會允許跟單實盤操作，自動保本仍須另行啟用。**Decline** 會停用工具。可在擴充功能彈窗撤回同意，已送達 Vest 的指令不會因此撤銷。
3. 新安裝預設在左側顯示 `KINFX · Vest` 標籤，頂欄顯示精簡跟單監控。點擊標籤展開，或從彈窗使用「還原」按鈕找回隱藏的面板。模擬範例並非實際持倉。
4. 可在設定中選擇八款主題及六種語言（繁中香港、繁中台灣、簡中、英、日、韓）。手機及平板按鈕會開啟獨立瀏覽器視窗，要求大小分別為 390 × 844 及 768 × 1024。實際大小受作業系統限制。

**Choose Preview First / Dry-Run** to simulate Copier and Auto-BE. Authenticated account reads and user-initiated workspace or favorites changes remain possible. Accepting Live can place real orders. Auto-BE stays off until separately enabled. Declining leaves the toolkit inactive. Revoke consent from the popup to stop the toolkit. This cannot undo requests already sent. Review the selected account, Master, followers, limits and mode before use.

## 功能及限制 / Features and limits

- **跟單與自動保本** 仍屬實驗功能。分頁關閉、休眠、斷線或登入失效都可能中斷操作。預設啟用的 Keep-Awake 不能保證持續執行。請在 Vest 核對訂單及持倉。
- **風險試算、自選清單、工作區、分頁鎖帳及翻譯** 預設關閉。數量、價差、手續費及強平價均為估算。內建翻譯取決於瀏覽器支援，線上公告翻譯另需授權。
- **Red Folder 財經日曆** 預設關閉。優先使用快取中仍有適用事件的公開日曆。內附離線參考資料只涵蓋部分美國事件，最後一項為 **2027-06-25**。日期可能變更。兩者都沒有可用事件時彈窗會提示資料不可用，不會自行推算下一年。沒有提醒並不代表沒有新聞風險。

The bundled calendar is a limited reference ending on 25 June 2027. Once both feeds are exhausted, the popup reports unavailable data. A quiet calendar cannot establish a safe trading window.

## 選用本機 MCP / Optional local MCP

The [Node server](mcp/vest-mcp-server.mjs) uses stdio and listens only on `127.0.0.1` (default port `39123`). MCP is off by default. When enabled it starts read-only. A connected client can read account data and may send it to its own provider.

1. 僅在信任本機用戶端及其資料處理方式時，才於 HUD 的「設定 → 支援」啟用本機橋接。瀏覽器可能另行要求本機網絡授權。建議只開一個 Vest 分頁，伺服器會保留首個已驗證連線。
2. 複製 MCP 設定 JSON 至用戶端，把 `args[0]` 改成本機 `mcp/vest-mcp-server.mjs` 的絕對路徑。設定含 `VPT_MCP_TOKEN`，請勿分享。重設 Token 後須重新複製設定並重啟用戶端。
3. 建議維持 `allowTrade: false`。變更跟單設定、開倉、平倉及全部平倉均需要實盤模式及額外交易授權。預設 100 美元名義金額上限僅用於 MCP 開倉檢查，不保證成交價或限制總損失。停用、重設 Token 或撤回同意會關閉交易授權。

## 歷史畫面 / Historical screenshots

[收合狀態](docs/screenshots/14-studio-neutral-collapsed-live.png) · [設定](docs/screenshots/13-studio-neutral-settings-live.png) · [工作區](docs/screenshots/12-studio-neutral-workspace-live.png) · [主題](docs/screenshots/11-themes-vertical-curtain-popup.png)

These earlier captures illustrate the layout. The [historical banner](docs/screenshots/hero-banner.png) is marked **PUBLIC BETA v1.3.3-beta.1** and is retained as an archival asset. The [screenshot notes](docs/MAC-SCREENSHOTS.md), [former store materials](docs/cws-assets/CWS-SUBMISSION-GUIDE.md) and [archived roadmap](docs/CLEANROOM_FEATURE_ROADMAP.md) are historical references.

[Privacy / 私隱說明](PRIVACY.md) · [MIT License](LICENSE) · [Final audit notes](docs/FINAL-AUDIT.md)
