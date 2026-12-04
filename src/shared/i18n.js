// Extension UI strings (consent, HUD, popup, toasts, themes, viewport, issue reporting) in 6 locales.
// Row format: [key, en, zh-HK, zh-TW, zh-CN, ja, ko]. Placeholders use {name}.
// Pure module: safe to import in Node tests.

export const SUPPORTED_LOCALES = Object.freeze(['zh-HK', 'zh-TW', 'zh-CN', 'en', 'ja', 'ko']);
export const DEFAULT_LOCALE = 'zh-HK';

export const LOCALE_LABELS = Object.freeze({
  'zh-HK': '繁體中文 (香港)',
  'zh-TW': '繁體中文 (台灣)',
  'zh-CN': '简体中文',
  en: 'English',
  ja: '日本語',
  ko: '한국어',
});

/** Normalise any BCP-47-ish tag to one of SUPPORTED_LOCALES. */
export function normalizeLocale(input, fallback = DEFAULT_LOCALE) {
  if (typeof input !== 'string' || !input) return fallback;
  const tag = input.trim().replace(/_/g, '-').toLowerCase();
  if (tag === 'en' || tag.startsWith('en-')) return 'en';
  if (tag === 'ja' || tag.startsWith('ja-') || tag === 'jp') return 'ja';
  if (tag === 'ko' || tag.startsWith('ko-') || tag === 'kr') return 'ko';
  if (tag === 'zh-hk' || tag === 'zh-mo' || tag === 'zh-hant-hk' || tag === 'zh-hant-mo') return 'zh-HK';
  if (tag === 'zh-tw' || tag === 'zh-hant-tw' || tag === 'zh-hant') return 'zh-TW';
  if (tag === 'zh-cn' || tag === 'zh-sg' || tag === 'zh-hans' || tag === 'zh-hans-cn' || tag === 'zh') return 'zh-CN';
  return fallback;
}

const ROWS = [
  // ---- app ----
  ['app.name', 'Vest Pro Toolkit', 'Vest Pro Toolkit', 'Vest Pro Toolkit', 'Vest Pro Toolkit', 'Vest Pro Toolkit', 'Vest Pro Toolkit'],
  ['app.byline', 'by KINFX / Propfirms Drama', 'KINFX / Propfirms Drama 出品', 'KINFX / Propfirms Drama 出品', 'KINFX / Propfirms Drama 出品', 'KINFX / Propfirms Drama 制作', 'KINFX / Propfirms Drama 제작'],
  ['app.beta', 'Beta', '測試版', '測試版', '测试版', 'ベータ', '베타'],

  // ---- consent ----
  ['consent.title', 'Terms, Privacy & Support Disclosure', '條款、私隱及支持方式披露', '條款、隱私權及支持方式揭露', '条款、隐私及支持方式披露', '利用規約・プライバシー・支援方法の開示', '이용약관·개인정보 및 후원 방식 안내'],
  [
    'consent.intro',
    'Please read the following before enabling the toolkit. Nothing runs until you accept.',
    '啟用工具前請先細閱以下內容。在你按下同意前，所有功能都不會運作。',
    '啟用工具前請先詳閱以下內容。在你按下同意前，所有功能都不會運作。',
    '启用工具前请先阅读以下内容。在你点击同意前，所有功能都不会运行。',
    'ツールを有効にする前に以下をお読みください。同意するまで一切の機能は動作しません。',
    '툴킷을 활성화하기 전에 아래 내용을 읽어주세요. 동의하기 전까지 어떠한 기능도 실행되지 않습니다.',
  ],
  ['consent.language', 'Language', '語言', '語言', '语言', '言語', '언어'],
  ['consent.s1.title', '1. Independent tool & trading risk', '1. 獨立社群工具及交易風險', '1. 獨立社群工具與交易風險', '1. 独立社群工具及交易风险', '1. 独立コミュニティツールおよび取引リスク', '1. 독립 커뮤니티 도구 및 거래 위험'],
  [
    'consent.s1.body',
    'This is an independent open-source local browser tool built by KINFX / Propfirms Drama. It is NOT affiliated with, endorsed by, or operated by Vest Markets, is NOT an SFC-licensed service, and does NOT provide investment advice or solicitation.\nTrading leveraged perpetual futures carries a high risk of loss. Every calculator shows estimates only, so always verify on Vest before placing an order.\nMachine translation is provided for reading convenience only; the official Vest English text governs all contract rules, temporary leverage limits, maintenance, and payouts.\nAuto-BE and Trade Copier are beta features (dry-run by default) and only work while the Vest browser tab stays open. If the tab is closed, throttled or disconnected, they stop.',
    '本工具由 KINFX / Propfirms Drama 開發，屬獨立開源本機瀏覽器工具，與 Vest Markets 並無任何隸屬、認可或營運關係；並非香港證監會（SFC）持牌服務，亦不構成任何投資建議或招攬。\n永續合約槓桿交易風險極高，可能損失全部本金。所有計算只屬估算，落單前請務必於 Vest 核對。\n機器翻譯僅供閱讀參考，一切合約規則、臨時槓桿限制、系統維護及出金條款均以 Vest 官方英文原文為準。\n自動保本（Auto-BE）及複製交易（Copy Trade）為測試功能（預設為模擬模式），必須保持 Vest 瀏覽器分頁開啟才能運作；分頁關閉、休眠或斷線時，功能會即時停止。',
    '本工具由 KINFX / Propfirms Drama 開發，屬獨立開源本機瀏覽器工具，與 Vest Markets 並無任何隸屬、認可或營運關係；並非香港證監會（SFC）持牌服務，亦不構成任何投資建議或招攬。\n永續合約槓桿交易風險極高，可能損失全部本金。所有計算僅為估算，下單前請務必在 Vest 上核對。\n機器翻譯僅供閱讀參考，一切合約規則、臨時槓桿限制、系統維護與出金條款均以 Vest 官方英文原文為準。\n自動保本（Auto-BE）與跟單複製（Copy Trade）為測試功能（預設為模擬模式），必須保持 Vest 瀏覽器分頁開啟才能運作；分頁關閉、休眠或斷線時，功能會立即停止。',
    '本工具由 KINFX / Propfirms Drama 开发，属独立开源本地浏览器工具，与 Vest Markets 并无任何隶属、认可或运营关系；并非香港证监会（SFC）持牌服务，亦不构成任何投资建议或招揽。\n永续合约杠杆交易风险极高，可能损失全部本金。所有计算仅为估算，下单前请务必在 Vest 上核对。\n机器翻译仅供阅读参考，一切合约规则、临时杠杆限制、系统维护及出金条款均以 Vest 官方英文原文为准。\n自动保本（Auto-BE）和跟单复制（Copy Trade）为测试功能（默认为模拟模式），必须保持 Vest 浏览器标签页打开才能运行；标签页关闭、休眠或断线时，功能会立即停止。',
    '本ツールは KINFX / Propfirms Drama による独立したオープンソースのローカルブラウザツールであり、Vest Markets とは提携・公認・運営上の関係はありません。香港 SFC 認可サービスではなく、投資助言や勧誘を行うものでもありません。\nレバレッジを伴う無期限先物取引には極めて高い損失リスクがあります。計算結果はすべて概算値のため、発注前に必ず Vest 上でご確認ください。\n機械翻訳は閲覧補助のみを目的としており、契約ルール・一時的なレバレッジ制限・メンテナンス・出金規定はすべて Vest 公式の英語原文が優先されます。\n自動建値移動（Auto-BE）およびコピートレード（Copy Trade）はベータ機能（デフォルトはドライラン模擬モード）であり、Vest のブラウザタブが開いている間のみ動作します。タブを閉じる・スリープ・切断されると直ちに停止します。',
    '본 도구는 KINFX / Propfirms Drama가 제작한 독립 오픈소스 로컬 브라우저 도구이며, Vest Markets와 제휴·승인·운영 관계가 없습니다. 홍콩 SFC 인가 서비스가 아니며 투자 조언이나 권유를 제공하지 않습니다.\n레버리지 무기한 선물 거래는 원금 전액 손실의 높은 위험이 따릅니다. 모든 계산 결과는 추정치이므로 주문 전 반드시 Vest에서 확인하세요.\n기계 번역은 읽기 편의를 위한 참고용이며, 모든 계약 규정·임시 레버리지 제한·점검·출금 조건은 Vest 공식 영문 원문이 우선합니다.\n자동 본절(Auto-BE) 및 카피 트레이드(Copy Trade)는 베타 기능(기본값: 드라이런 모의 모드)이며 Vest 브라우저 탭이 열려 있는 동안에만 작동합니다. 탭을 닫거나 절전·연결 끊김 시 즉시 중단됩니다.',
  ],
  ['consent.s2.title', '2. Privacy', '2. 私隱聲明', '2. 隱私權聲明', '2. 隐私声明', '2. プライバシー', '2. 개인정보 보호'],
  [
    'consent.s2.body',
    'Zero telemetry, zero analytics, zero tracking. The toolkit runs no server that receives your data.\nYour Vest session / account tokens never leave the browser memory of the active Vest tab and are never stored, logged or transmitted by this toolkit.\nThe default network requests are public, read-only GETs sent without cookies: contract specs from Vest (server-prod.hz.vestmarkets.com) and the Red Folder economic calendar from propfirmsdrama.com. Optional announcement translation defaults to Chrome built-in local translation (zero network) and only sends public notice text to Google Translate or your own DeepL Free API key if you explicitly opt in.\nSettings are stored locally in chrome.storage.local and disappear when you uninstall the extension. The source code is open for inspection.',
    '零遙測、零分析、零追蹤，本工具不營運任何接收你資料的伺服器。\n你的 Vest 登入階段／賬戶 Token 只會留在當前 Vest 分頁的瀏覽器記憶體內，本工具不會儲存、記錄或傳送。\n預設網絡請求僅為公開、唯讀且不帶 Cookie 的 GET 請求：向 Vest 取得合約規格（server-prod.hz.vestmarkets.com），以及向 propfirmsdrama.com 取得紅色新聞財經日曆。可選公告翻譯預設採用 Chrome 內建本機翻譯（零網絡），僅在你明確選擇並授權後才會將公開公告文字傳送至 Google 免費翻譯或你自備的 DeepL Free API。\n設定只儲存於本機 chrome.storage.local，解除安裝擴充功能即會清除。原始碼公開，歡迎檢視。',
    '零遙測、零分析、零追蹤，本工具不營運任何接收你資料的伺服器。\n你的 Vest 連線階段／帳戶 Token 只會留在目前 Vest 分頁的瀏覽器記憶體中，本工具不會儲存、記錄或傳送。\n預設網路請求僅為公開、唯讀且不帶 Cookie 的 GET 請求：向 Vest 取得合約規格（server-prod.hz.vestmarkets.com），以及向 propfirmsdrama.com 取得紅色新聞財經日曆。可選公告翻譯預設採用 Chrome 內建本機翻譯（零網路），僅在你明確選擇並授權後才會將公開公告文字傳送至 Google 免費翻譯或你自備的 DeepL Free API。\n設定只儲存於本機 chrome.storage.local，移除擴充功能後即會清除。原始碼公開，歡迎檢視。',
    '零遥测、零分析、零跟踪，本工具不运营任何接收你数据的服务器。\n你的 Vest 登录会话／账户 Token 只会留在当前 Vest 标签页的浏览器内存中，本工具不会存储、记录或传输。\n默认网络请求仅为公开、只读且不带 Cookie 的 GET 请求：向 Vest 获取合约规格（server-prod.hz.vestmarkets.com），以及向 propfirmsdrama.com 获取红色新闻财经日历。可选公告翻译默认采用 Chrome 内置本地翻译（零网络），仅在你明确选择并授权后才会将公开公告文字发送至 Google 免费翻译或你自备的 DeepL Free API。\n设置只保存在本机 chrome.storage.local，卸载扩展后即会清除。源代码公开，欢迎查看。',
    'テレメトリ・解析・トラッキングは一切行いません。ユーザーデータを受信するサーバーも運用していません。\nVest のセッション／アカウント Token は開いている Vest タブのブラウザメモリ内にのみ留まり、本ツールが保存・記録・送信することはありません。\n標準の通信は Cookie なしの公開・読み取り専用 GET リクエストのみです（Vest コントラクト仕様 server-prod.hz.vestmarkets.com、propfirmsdrama.com の経済指標カレンダー）。任意のお知らせ翻訳は既定で Chrome 内蔵ローカル翻訳（通信なし）を使用し、明示的に有効化・許可した場合のみ公開お知らせ本文を Google 無料翻訳またはご自身の DeepL Free API に送信します。\n設定はローカルの chrome.storage.local のみに保存され、アンインストール時に消去されます。ソースコードは公開されています。',
    '텔레메트리, 분석, 추적이 전혀 없으며 사용자 데이터를 수신하는 서버도 운영하지 않습니다.\nVest 세션 및 계정 Token은 활성화된 Vest 탭의 브라우저 메모리 밖으로 나가지 않으며 본 도구가 저장·기록·전송하지 않습니다.\n기본 네트워크 요청은 Cookie 없는 공개 읽기 전용 GET 요청뿐입니다(Vest 계약 사양 server-prod.hz.vestmarkets.com 및 propfirmsdrama.com의 주요 경제 지표 캘린더). 선택적 공지 번역은 기본적으로 Chrome 내장 로컬 번역(네트워크 미사용)을 사용하며, 사용자가 명시적으로 선택 및 권한을 부여한 경우에만 공개 공지 텍스트를 Google 무료 번역 또는 본인 DeepL Free API로 전송합니다.\n설정은 로컬 chrome.storage.local에만 저장되며 확장 프로그램 제거 시 삭제됩니다. 소스 코드는 공개되어 있습니다.',
  ],
  ['consent.s3.title', '3. Transparent support mechanism (partner code {code})', '3. 透明的支持方式（合作碼 {code}）', '3. 透明的支持方式（合作碼 {code}）', '3. 透明的支持方式（合作码 {code}）', '3. 透明な支援の仕組み（パートナーコード {code}）', '3. 투명한 후원 방식 (파트너 코드 {code})'],
  [
    'consent.s3.body',
    'This toolkit is free and open-source. It is supported by applying partner code {code} on Vest checkout / signup pages, which gives you the same official maximum discount.\nIt is optional and transparent: (a) a prominent switch here and in Settings turns it off at any time; (b) every time the code is applied you see a toast with an instant Undo button that restores your previous code and pauses auto-apply for that checkout session; (c) the toolkit never clicks "Apply" or pays for you.\nIf you had typed another code, it is remembered so you can restore it.',
    '本工具免費及開源，營運靠在 Vest 結帳／註冊頁面套用合作碼 {code}，你可享有同一官方最高折扣。\n此機制自願且透明：(a) 可隨時在此處或設定中關閉；(b) 每次套用都會顯示提示，並提供即時「還原 / Undo」按鈕，還原你原本的代碼，並於該次結帳期間暫停自動套用；(c) 本工具不會代你按「套用」或付款。\n如你已輸入其他代碼，系統會記住並可隨時還原。',
    '本工具免費且開源，營運仰賴在 Vest 結帳／註冊頁面套用合作碼 {code}，你可享有同一官方最高折扣。\n此機制自願且透明：(a) 可隨時在此處或設定中關閉；(b) 每次套用都會顯示提示，並提供即時「還原 / Undo」按鈕，還原你原本的代碼，並於該次結帳期間暫停自動套用；(c) 本工具不會代你按「套用」或付款。\n若你已輸入其他代碼，系統會記住並可隨時還原。',
    '本工具免费且开源，运营依靠在 Vest 结账／注册页面应用合作码 {code}，你可享有同一官方最高折扣。\n此机制自愿且透明：(a) 可随时在此处或设置中关闭；(b) 每次应用都会显示提示，并提供即时“还原 / Undo”按钮，还原你原来的代码，并在该次结账期间暂停自动应用；(c) 本工具不会替你点击“应用”或付款。\n如果你已输入其他代码，系统会记住并可随时还原。',
    '本ツールは無料かつオープンソースです。開発・維持は Vest のチェックアウト／登録画面でパートナーコード {code} を適用する仕組みで支えられており、公式の最大割引が同様に適用されます。\nこの機能は任意かつ透明です：(a) ここや設定からいつでもオフにできます；(b) 適用時には毎回トーストが表示され、即座に元のコードへ戻しそのセッションの自動適用を停止する「元に戻す / Undo」ボタンを備えています；(c) 「適用」のクリックや決済を代行することはありません。\nすでに入力していたコードがある場合は記憶され、いつでも復元できます。',
    '본 도구는 무료 오픈소스이며, Vest 결제/가입 페이지에서 파트너 코드 {code}를 적용하여 운영을 지원합니다(동일한 공식 최대 할인 혜택 적용).\n이 기능은 선택 사항이며 투명합니다: (a) 여기 또는 설정에서 언제든 끌 수 있습니다. (b) 코드가 적용될 때마다 이전 코드를 즉시 복원하고 해당 세션의 자동 적용을 일시 중지하는 "실행 취소 / Undo" 버튼이 포함된 알림이 표시됩니다. (c) 도구가 대신 적용을 누르거나 결제하지 않습니다.\n기존에 입력한 코드가 있다면 기억되어 언제든 복원할 수 있습니다.',
  ],
  [
    'consent.couponToggle',
    'Support the project: apply code {code} on Vest checkout / signup pages (you can change this anytime)',
    '支持本工具：在 Vest 結帳／註冊頁面套用合作碼 {code}（隨時可更改）',
    '支持本工具：在 Vest 結帳／註冊頁面套用合作碼 {code}（隨時可更改）',
    '支持本工具：在 Vest 结账／注册页面应用合作码 {code}（随时可更改）',
    '開発を支援：Vest の決済／登録画面でコード {code} を適用する（いつでも変更可能）',
    '프로젝트 후원: Vest 결제/가입 페이지에 코드 {code} 적용 (언제든 변경 가능)',
  ],
  [
    'consent.scrollHint',
    'Scroll to the bottom to enable the Accept buttons.',
    '請捲動至最底以啟用「同意」按鈕。',
    '請捲動至最底以啟用「同意」按鈕。',
    '请滚动到最底部以启用“同意”按钮。',
    '最後までスクロールすると同意ボタンが有効になります。',
    '맨 아래까지 스크롤하면 동의 버튼이 활성화됩니다.',
  ],
  ['consent.accept', 'Accept & Enable', '同意條款並啟用', '同意條款並啟用', '同意条款并启用', '同意して有効化', '동의 및 활성화'],
  ['consent.acceptLive', 'Accept & Enable Live', '同意並立即啟用', '同意並立即啟用', '同意并立即启用', '同意して今すぐ有効化（実盤）', '동의 및 실거래 즉시 활성화'],
  ['consent.acceptDryRun', 'Preview First (Dry-Run Mode)', '先看一下（安全模擬模式）', '先看一下（安全模擬模式）', '先看一下（安全模拟模式）', 'まず試してみる（安全ドライラン）', '먼저 둘러보기 (안전 모의 모드)'],
  ['consent.decline', 'Decline & Exit', '暫時退出', '暫時退出', '暂时退出', '今は終了', '잠시 나가기'],
  ['consent.pill', 'Vest Pro Toolkit: review terms to enable', 'Vest Pro Toolkit：檢視條款以啟用', 'Vest Pro Toolkit：檢視條款以啟用', 'Vest Pro Toolkit：查看条款以启用', 'Vest Pro Toolkit：規約を確認して有効化', 'Vest Pro Toolkit: 약관 확인 후 활성화'],
  ['consent.version', 'Terms v{version}', '條款版本 v{version}', '條款版本 v{version}', '条款版本 v{version}', '規約 v{version}', '약관 v{version}'],

  // ---- execution mode ----
  ['mode.label', 'Execution Mode', '執行模式', '執行模式', '执行模式', '実行モード', '실행 모드'],
  ['mode.live', 'LIVE', 'LIVE 實盤', 'LIVE 實盤', 'LIVE 实盘', 'LIVE 実取引', 'LIVE 실거래'],
  ['mode.dryRun', 'DRY-RUN', 'DRY-RUN 模擬', 'DRY-RUN 模擬', 'DRY-RUN 模拟', 'DRY-RUN 模擬', 'DRY-RUN 모의'],
  ['mode.switchToLive', 'Switch to LIVE', '切換至實盤模式', '切換至實盤模式', '切换至实盘模式', '実取引モードへ切替', '실거래 모드로 전환'],
  ['mode.switchToDryRun', 'Switch to Dry-Run', '切換至安全模擬', '切換至安全模擬', '切换至安全模拟', '安全ドライランへ切替', '안전 모의 모드로 전환'],
  ['mode.switchedLive', 'Switched to LIVE mode (guarded by idempotency, kill-switch & daily locks).', '已切換至 LIVE 實盤模式（含冪等去重、緊急停止與日風控保護）。', '已切換至 LIVE 實盤模式（含冪等去重、緊急停止與日風控保護）。', '已切换至 LIVE 实盘模式（含幂等去重、紧急停止与日风控保护）。', 'LIVE 実取引モードへ切替ました（冪等性・キルスイッチ・日次ロック保護付）。', 'LIVE 실거래 모드로 전환됨 (멱등성·킬스위치·일일 잠금 보호 적용).'],
  ['mode.switchedDryRun', 'Switched to safe Dry-Run simulation mode.', '已切換至安全 Dry-Run 模擬模式。', '已切換至安全 Dry-Run 模擬模式。', '已切换至安全 Dry-Run 模拟模式。', '安全なドライラン模擬モードへ切替ました。', '안전한 Dry-Run 모의 모드로 전환되었습니다.'],
  ['mode.liveConnected', 'Vest Live Connected', '已連接 Vest 實盤', '已連線 Vest 實盤', '已连接 Vest 实盘', 'Vest 実取引接続済', 'Vest 실거래 연결됨'],
  ['mode.liveLoggedOut', 'Not logged in (Dry-Run fallback)', '未登入 Vest（自動回退模擬）', '未登入 Vest（自動回退模擬）', '未登录 Vest（自动回退模拟）', '未ログイン（模擬へ自動フォールバック）', '미로그인 (모의 모드 자동 전환)'],
  ['mode.descLive', 'Live Vest v3 API execution active for Copy Monitor, Copier & Auto-BE. All tokens stay strictly in tab RAM.', '已啟用 Vest v3 實盤執行（跟單監控、複製交易與自動保本）。所有 Token 僅存在於分頁記憶體。', '已啟用 Vest v3 實盤執行（跟單監控、跟單複製與自動保本）。所有 Token 僅存在於分頁記憶體。', '已启用 Vest v3 实盘执行（跟单监控、复制交易与自动保本）。所有 Token 仅存在于标签页内存。', 'Vest v3 実盤 API 実行が有効です（監視・コピー・自動建値）。Token はタブ RAM 内のみに保持されます。', 'Vest v3 실거래 API 실행 활성(모니터·카피·자동본절). 모든 토큰은 탭 RAM에만 유지됩니다.'],
  ['mode.descDryRun', 'Safe Dry-Run mode: all UI, calculator, translator & watchlist tools are active; Copier & Auto-BE simulate locally.', '安全模擬模式：所有介面、計算器、翻譯與自選工具照常啟用；跟單與自動保本僅於本機模擬。', '安全模擬模式：所有介面、計算器、翻譯與自選工具照常啟用；跟單與自動保本僅於本機模擬。', '安全模拟模式：所有界面、计算器、翻译与自选工具照常启用；跟单与自动保本仅在本地模拟。', '安全ドライラン：UI・計算機・翻訳・銘柄機能は利用可能。コピーと自動建値はローカル模擬で動作します。', '안전 모의 모드: UI·계산기·번역·관심종목 정상 작동, 카피어와 자동본절은 로컬 시뮬레이션.'],

  // ---- coupon ----
  [
    'coupon.toast',
    'Applied KINFX partner code {code} (same official maximum discount)',
    '已套用 KINFX 合作碼 {code}（同享官方最高折扣）',
    '已套用 KINFX 合作碼 {code}（同享官方最高折扣）',
    '已应用 KINFX 合作码 {code}（同享官方最高折扣）',
    'KINFX パートナーコード {code} を適用しました（公式最大割引と同等）',
    'KINFX 파트너 코드 {code} 적용됨 (동일한 공식 최대 할인)',
  ],
  ['coupon.undo', 'Undo', '還原 / Undo', '還原 / Undo', '还原 / Undo', '元に戻す / Undo', '실행 취소 / Undo'],
  [
    'coupon.undone',
    'Previous code restored. Auto-apply is paused for this checkout session.',
    '已還原你原本的代碼，本次結帳期間不會再自動套用。',
    '已還原你原本的代碼，本次結帳期間不會再自動套用。',
    '已还原你原来的代码，本次结账期间不会再自动应用。',
    '元のコードを復元しました。このセッションでは自動適用を一時停止します。',
    '이전 코드가 복원되었습니다. 이번 결제 세션에서는 자동 적용이 일시 중지됩니다.',
  ],
  ['coupon.previous', 'Your previous code: {prev}', '你原本的代碼：{prev}', '你原本的代碼：{prev}', '你原来的代码：{prev}', '元のコード：{prev}', '이전 코드: {prev}'],
  ['coupon.turnOff', 'Turn off support code', '關閉支持碼', '關閉支持碼', '关闭支持码', '支援コードをオフ', '후원 코드 끄기'],
  [
    'coupon.turnedOff',
    'Support code turned off. You can re-enable it in the popup.',
    '已關閉支持碼，可在彈出視窗重新開啟。',
    '已關閉支持碼，可在彈出視窗重新開啟。',
    '已关闭支持码，可在弹出窗口重新开启。',
    '支援コードをオフにしました。ポップアップや設定からいつでも再有効化できます。',
    '후원 코드가 꺼졌습니다. 팝업이나 설정에서 언제든 다시 켤 수 있습니다.',
  ],

  // ---- HUD shell & capsule ----
  ['hud.tab.risk', 'Risk', '風險', '風險', '风险', 'リスク', '리스크'],
  ['hud.tab.autoBe', 'Auto-BE', '自動保本', '自動保本', '自动保本', '自動建値', '자동본절'],
  ['hud.tab.copier', 'Copier', '複製交易', '跟單複製', '复制交易', 'コピー', '카피'],
  ['hud.tab.settings', 'Settings', '設定', '設定', '设置', '設定', '설정'],
  ['hud.dryRun', 'DRY-RUN / Simulation', 'Dry-Run / 模擬測試模式', 'Dry-Run / 模擬測試模式', 'Dry-Run / 模拟测试模式', 'Dry-Run / シミュレーション', 'Dry-Run / 모의 테스트'],
  ['hud.collapse', 'Collapse', '收合', '收合', '收起', '折りたたむ', '접기'],
  ['hud.expand', 'Expand', '展開', '展開', '展开', '展開', '펼치기'],
  ['hud.dock', 'Move dock position', '切換停靠位置', '切換停靠位置', '切换停靠位置', '配置位置を切替', '도킹 위치 전환'],
  ['hud.resetPos', 'Reset position', '重設位置', '重設位置', '重置位置', '位置をリセット', '위치 초기화'],
  ['hud.capsule.label', 'KINFX · Vest', 'KINFX · Vest', 'KINFX · Vest', 'KINFX · Vest', 'KINFX · Vest', 'KINFX · Vest'],
  ['hud.capsule.dragHint', 'Drag to move · Click to expand', '拖曳移動 · 點擊展開', '拖曳移動 · 點擊展開', '拖动移动 · 点击展开', 'ドラッグで移動・クリックで展開', '드래그하여 이동 · 클릭하여 펼치기'],
  ['hud.settings.title', 'Quick Controls', '快捷設定', '快捷設定', '快捷设置', 'クイック設定', '빠른 설정'],
  ['hud.settings.appearance', 'Appearance & Viewport', '外觀與視窗模式', '外觀與視窗模式', '外观与视口模式', '外観・ビューポート', '테마 및 화면 모드'],
  ['hud.settings.features', 'Feature Toggles', '功能開關', '功能開關', '功能开关', '機能トグル', '기능 스위치'],
  ['hud.settings.account', 'Account & Position', '賬戶與浮窗位置', '帳戶與浮窗位置', '账户与浮窗位置', '口座・HUD位置', '계정 및 HUD 위치'],

  // ---- themes ----
  ['theme.label', 'Theme', '主題配色', '主題配色', '主题配色', 'テーマ', '테마'],
  ['theme.midnight', 'Midnight', '午夜青藍', '午夜青藍', '午夜青蓝', 'ミッドナイト', '미드나잇'],
  ['theme.oled', 'OLED Black', '純黑終端', '純黑終端', '纯黑终端', 'OLED ブラック', 'OLED 블랙'],
  ['theme.institutional', 'Institutional', '機構金藍', '機構金藍', '机构金蓝', 'インスティテューショナル', '인스티튜셔널'],
  ['theme.emerald', 'Emerald', '翡翠夜幕', '翡翠夜幕', '翡翠夜幕', 'エメラルド', '에메랄드'],
  ['theme.light', 'Clean Light', '高對比淺色', '高對比淺色', '高对比浅色', 'クリーンライト', '클린 라이트'],

  // ---- viewport ----
  ['viewport.label', 'Viewport Mode', '介面視窗模式', '介面視窗模式', '界面视口模式', 'ビューポート切替', '화면 모드'],
  ['viewport.desktop', 'Desktop', '桌面', '桌面', '桌面', 'デスクトップ', '데스크톱'],
  ['viewport.tablet', 'Tablet', '平板', '平板', '平板', 'タブレット', '태블릿'],
  ['viewport.mobile', 'Mobile', '手機', '手機', '手机', 'モバイル', '모바일'],
  ['viewport.exitTablet', 'Exit Tablet View', '退出平板模式', '退出平板模式', '退出平板模式', 'タブレット表示を終了', '태블릿 보기 종료'],
  ['viewport.exitMobile', 'Exit Mobile View', '退出手機模式', '退出手機模式', '退出手机模式', 'モバイル表示を終了', '모바일 보기 종료'],
  ['viewport.toast', 'Viewport: {mode}', '視窗模式：{mode}', '視窗模式：{mode}', '视口模式：{mode}', 'ビューポート：{mode}', '화면 모드: {mode}'],
  ['viewport.shortcutHint', 'Shortcut: Alt+V to cycle Desktop / Tablet / Mobile', '快捷鍵：Alt+V 切換桌面 / 平板 / 手機', '快捷鍵：Alt+V 切換桌面 / 平板 / 手機', '快捷键：Alt+V 切换桌面 / 平板 / 手机', 'ショートカット：Alt+V で切替', '단축키: Alt+V로 화면 모드 순환'],

  // ---- issue reporting / diagnostics ----
  ['report.title', 'Privacy-First Issue Reporting', '私隱優先問題回報', '隱私優先問題回報', '隐私优先问题反馈', 'プライバシー配慮の不具合報告', '개인정보 보호 이슈 제보'],
  ['report.github', 'Report on GitHub', '前往 GitHub 回報', '前往 GitHub 回報', '前往 GitHub 反馈', 'GitHub で報告', 'GitHub에서 제보'],
  ['report.copy', 'Copy Anonymous Diagnostics', '複製匿名診斷資料', '複製匿名診斷資料', '复制匿名诊断数据', '匿名診断情報をコピー', '익명 진단 정보 복사'],
  ['report.copied', 'Anonymous diagnostics copied (no balance, positions, or tokens).', '已複製匿名診斷資料（不含結餘、持倉或 Token）。', '已複製匿名診斷資料（不含餘額、持倉或 Token）。', '已复制匿名诊断数据（不含余额、持仓或 Token）。', '匿名診断情報をコピーしました（残高・ポジション・Tokenは含まれません）。', '익명 진단 정보가 복사되었습니다 (잔고·포지션·토큰 미포함).'],
  ['report.copyFailed', 'Could not copy to clipboard.', '無法複製到剪貼簿。', '無法複製到剪貼簿。', '无法复制到剪贴板。', 'クリップボードへのコピーに失敗しました。', '클립보드에 복사하지 못했습니다.'],
  ['report.privacyHint', 'No telemetry. Diagnostics include only version, browser family, locale, theme, viewport & boolean flags.', '零遙測。診斷僅含版本、瀏覽器系列、語言、主題、視窗模式及功能開關。', '零遙測。診斷僅含版本、瀏覽器系列、語言、主題、視窗模式與功能開關。', '零遥测。诊断仅含版本、浏览器系列、语言、主题、视口模式及功能开关。', 'テレメトリなし。診断にはバージョン・ブラウザ種別・言語・テーマ・表示モード・機能フラグのみ含まれます。', '텔레메트리 없음. 진단 정보에는 버전·브라우저·언어·테마·화면 모드·기능 플래그만 포함됩니다.'],
  ['errlog.title', 'Local Error Log', '本機錯誤日誌', '本機錯誤日誌', '本地错误日志', 'ローカルエラーログ', '로컬 오류 로그'],
  ['errlog.view', 'View Local Error Log ({n})', '檢視本機錯誤日誌（{n}）', '檢視本機錯誤日誌（{n}）', '查看本地错误日志（{n}）', 'ローカルエラーログを表示 ({n})', '로컬 오류 로그 보기 ({n})'],
  ['errlog.hide', 'Hide Local Error Log ({n})', '隱藏本機錯誤日誌（{n}）', '隱藏本機錯誤日誌（{n}）', '隐藏本地错误日志（{n}）', 'ローカルエラーログを隠す ({n})', '로컬 오류 로그 숨기기 ({n})'],
  ['errlog.clear', 'Clear', '清除', '清除', '清除', '消去', '지우기'],
  ['errlog.cleared', 'Local error log cleared.', '已清除本機錯誤日誌。', '已清除本機錯誤日誌。', '已清除本地错误日志。', 'ローカルエラーログを消去しました。', '로컬 오류 로그가 삭제되었습니다.'],
  ['errlog.empty', 'No local extension errors recorded.', '暫無本機擴充功能錯誤記錄。', '暫無本機擴充功能錯誤記錄。', '暂无本地扩展错误记录。', '記録された拡張機能エラーはありません。', '기록된 로컬 확장 오류 없음.'],
  ['errlog.privacyNote', 'Stored locally only (max 50, PII-scrubbed). Never sent automatically.', '僅存於本機（最多 50 筆，已去敏），絕不會自動傳送。', '僅存於本機（最多 50 筆，已去敏），絕不會自動傳送。', '仅存于本地（最多 50 条，已脱敏），绝不会自动发送。', 'ローカル保存のみ（最大 50 件・個人情報除去済）。自動送信されません。', '로컬에만 저장(최대 50건, 민감정보 제거). 자동 전송되지 않습니다.'],

  // ---- risk panel ----
  ['risk.title', 'Stop-Loss Risk Calculator', '止蝕風險計算器', '停損風險計算器', '止损风险计算器', '損切りリスク計算機', '손절 리스크 계산기'],
  ['risk.symbol', 'Symbol', '合約', '合約', '合约', '銘柄', '종목'],
  ['risk.symbol.auto', 'Auto-detected', '自動偵測', '自動偵測', '自动检测', '自動検出', '자동 감지'],
  ['risk.side', 'Side', '方向', '方向', '方向', '売買方向', '포지션'],
  ['risk.side.auto', 'Auto', '自動', '自動', '自动', '自動', '자동'],
  ['risk.side.long', 'Long', '做多', '做多', '做多', 'ロング', '롱'],
  ['risk.side.short', 'Short', '做空', '做空', '做空', 'ショート', '숏'],
  ['risk.entry', 'Entry', '入場價', '進場價', '入场价', 'エントリー価格', '진입가'],
  ['risk.stop', 'Stop-Loss', '止蝕價', '停損價', '止损价', '損切り価格', '손절가'],
  ['risk.tp', 'Take-Profit', '止盈價', '停利價', '止盈价', '利確価格', '익절가'],
  ['risk.qty', 'Qty', '數量', '數量', '数量', '数量', '수량'],
  ['risk.balance', 'Balance', '賬戶結餘', '帳戶餘額', '账户余额', '口座残高', '계좌 잔고'],
  ['risk.accountType', 'Account', '賬戶類型', '帳戶類型', '账户类型', '口座タイプ', '계좌 유형'],
  ['risk.primary', 'Primary', '主賬戶', '主帳戶', '主账户', 'メイン口座', '메인 계좌'],
  ['risk.funded', 'Funded', '資助賬戶', '資助帳戶', '资助账户', 'ファンデッド口座', '펀디드 계좌'],
  ['risk.perPoint', 'Per-point value', '每點價值', '每點價值', '每点价值', '1ポイント価値', '포인트당 가치'],
  ['risk.slRisk', 'Est. stop-loss risk', '預估止蝕風險', '預估停損風險', '预估止损风险', '推定損切りリスク', '예상 손절 리스크'],
  ['risk.ofBalance', 'of balance', '佔結餘', '佔餘額', '占余额', '残高比', '잔고 대비'],
  ['risk.margin', 'Required margin', '所需保證金', '所需保證金', '所需保证金', '必要証拠金', '필요 증거금'],
  ['risk.fees', 'Est. round-trip fees', '預估來回手續費', '預估來回手續費', '预估来回手续费', '往復手数料（概算）', '예상 왕복 수수료'],
  ['risk.rr', 'R:R', '風險回報比', '風險報酬比', '风险回报比', 'リスクリワード比', '손익비'],
  ['risk.reward', 'Est. reward', '預估回報', '預估報酬', '预估回报', '推定リワード', '예상 수익'],
  ['risk.leverage', 'Effective leverage', '有效槓桿', '有效槓桿', '有效杠杆', '実効レバレッジ', '실효 레버리지'],
  ['risk.liq', 'Approx. liq. price', '概算強平價', '概算強平價', '概算强平价', '概算清算価格', '예상 청산가'],
  ['risk.reverse', 'Reverse calculator: size by risk', '反向計算：按風險計算倉位', '反向計算：依風險計算倉位', '反向计算：按风险计算仓位', '逆算：許容リスクから数量を計算', '역산: 리스크 기준 수량 계산'],
  ['risk.riskUsd', 'Max risk ($)', '最大風險 ($)', '最大風險 ($)', '最大风险 ($)', '最大リスク ($)', '최대 리스크 ($)'],
  ['risk.custom', 'Custom', '自訂', '自訂', '自定义', 'カスタム', '직접 입력'],
  ['risk.includeFees', 'Include fees', '計入手續費', '計入手續費', '计入手续费', '手数料を含める', '수수료 포함'],
  ['risk.calcQty', 'Calculated qty', '計算所得數量', '計算所得數量', '计算所得数量', '算出数量', '계산된 수량'],
  ['risk.useQty', 'Use qty', '採用數量', '採用數量', '采用数量', '数量を適用', '수량 적용'],
  ['risk.fill', 'Fill Qty into Order Form', '一鍵填入落單表單', '一鍵填入下單表單', '一键填入下单表单', '注文フォームへ自動入力', '주문창에 수량 입력'],
  ['risk.filled', 'Qty {qty} filled into the order form.', '已將數量 {qty} 填入落單表單。', '已將數量 {qty} 填入下單表單。', '已将数量 {qty} 填入下单表单。', '数量 {qty} を注文フォームに入力しました。', '수량 {qty}을(를) 주문창에 입력했습니다.'],
  [
    'risk.noOrderForm',
    'Order form Qty input not found. Copy the value manually.',
    '找不到落單表單的數量欄位，請手動複製數值。',
    '找不到下單表單的數量欄位，請手動複製數值。',
    '找不到下单表单的数量栏位，请手动复制数值。',
    '注文フォームの数量欄が見つかりません。手動でコピーしてください。',
    '주문창의 수량 입력란을 찾을 수 없습니다. 수동으로 복사하세요.',
  ],
  [
    'risk.education',
    'Leverage only changes margin & liquidation price, NOT $ per point. 1 point move = qty × $1.',
    '槓桿只影響保證金及強平價，並不改變每點盈虧。價格每變動 1 點 = 數量 × $1。',
    '槓桿只影響保證金與強平價，並不改變每點盈虧。價格每變動 1 點 = 數量 × $1。',
    '杠杆只影响保证金和强平价，并不改变每点盈亏。价格每变动 1 点 = 数量 × $1。',
    'レバレッジは証拠金と清算価格のみに影響し、1ポイントあたりの損益は変わりません。1ポイント変動 = 数量 × $1。',
    '레버리지는 증거금과 청산가에만 영향을 주며 포인트당 손익은 변하지 않습니다. 1포인트 변동 = 수량 × $1.',
  ],
  ['risk.auto', 'auto', '自動', '自動', '自动', '自動', '자동'],
  ['risk.sync', 'Re-sync from page', '重新同步頁面數值', '重新同步頁面數值', '重新同步页面数值', 'ページから再同期', '페이지에서 재동기화'],
  ['risk.noData', 'Enter entry, stop-loss and qty to calculate.', '請輸入入場價、止蝕價及數量以作計算。', '請輸入進場價、停損價與數量以進行計算。', '请输入入场价、止损价和数量以进行计算。', 'エントリー価格・損切り価格・数量を入力して計算します。', '진입가, 손절가, 수량을 입력하면 계산됩니다.'],
  ['risk.warn.stopSide', 'Stop-loss is on the wrong side of entry for a {side}.', '以{side}計，止蝕價位於入場價的錯誤一側。', '以{side}計，停損價位於進場價的錯誤一側。', '以{side}计，止损价位于入场价的错误一侧。', '{side}の場合、損切り価格がエントリー価格の反対側にあります。', '{side} 포지션 기준 손절가가 진입가의 반대 방향에 있습니다.'],
  ['risk.warn.tpSide', 'Take-profit is on the wrong side of entry for a {side}.', '以{side}計，止盈價位於入場價的錯誤一側。', '以{side}計，停利價位於進場價的錯誤一側。', '以{side}计，止盈价位于入场价的错误一侧。', '{side}の場合、利確価格がエントリー価格の反対側にあります。', '{side} 포지션 기준 익절가가 진입가의 반대 방향에 있습니다.'],
  [
    'risk.warn.noSpec',
    'Contract specs not loaded yet (fees/margin hidden). Open the popup and press Refresh data.',
    '尚未載入合約規格（手續費／保證金暫不顯示），請在彈出視窗按「重新整理資料」。',
    '尚未載入合約規格（手續費／保證金暫不顯示），請在彈出視窗按「重新整理資料」。',
    '尚未加载合约规格（手续费／保证金暂不显示），请在弹出窗口点击“刷新数据”。',
    'コントラクト仕様が未読込です（手数料・証拠金非表示）。ポップアップから「データ更新」を押してください。',
    '계약 사양이 아직 로드되지 않았습니다(수수료/증거금 숨김). 팝업에서 데이터 새로고침을 누르세요.',
  ],
  ['risk.warn.feesUnknown', 'No taker fee in specs: fees assumed 0.', '合約規格無吃單費率：手續費以 0 計。', '合約規格無吃單費率：手續費以 0 計。', '合约规格无吃单费率：手续费按 0 计。', '仕様にテイカー手数料がないため手数料は 0 として計算します。', '사양에 테이커 수수료 정보가 없어 수수료를 0으로 계산합니다.'],

  // ---- red folder ----
  ['rf.badge', 'RED FOLDER', '紅色新聞', '紅色新聞', '红色新闻', '重要指標', '주요 지표'],
  ['rf.in', 'in {time}', '距離公布 {time}', '距離公布 {time}', '距离公布 {time}', '発表まで {time}', '발표까지 {time}'],
  ['rf.live', 'LIVE +{time}', '公布中 +{time}', '公布中 +{time}', '公布中 +{time}', '発表中 +{time}', '발표 중 +{time}'],
  ['rf.after', 'Just released +{time}', '剛公布 +{time}', '剛公布 +{time}', '刚公布 +{time}', '発表直後 +{time}', '발표 직후 +{time}'],
  ['rf.local', 'local time', '本地時間', '本地時間', '本地时间', '現地時間', '현지 시간'],
  ['rf.more', '+{n} more', '另有 {n} 項', '另有 {n} 項', '另有 {n} 项', '他 {n} 件', '외 {n}건'],
  ['rf.dismiss', 'Hide banner', '隱藏橫幅', '隱藏橫幅', '隐藏横幅', 'バナーを非表示', '배너 숨기기'],
  ['rf.orderWarn', 'High-impact news: expect volatility & slippage', '高影響數據臨近：預期波動及滑價加劇', '高影響數據臨近：預期波動與滑價加劇', '高影响数据临近：预期波动和滑点加剧', '重要指標接近：急変動・スリッページに注意', '주요 지표 임박: 변동성 및 슬리피지 주의'],

  // ---- Auto-BE panel ----
  ['abe.title', 'Auto Break-Even', '自動保本', '自動保本', '自动保本', '自動建値移動', '자동 본절'],
  [
    'abe.requiresTab',
    'Requires this Vest tab to stay open. Supports Live Vest v3 API execution or Dry-Run simulation (switchable anytime).',
    '必須保持此 Vest 分頁開啟。支援 Vest v3 實盤執行或安全模擬模式（隨時可切換）。',
    '必須保持此 Vest 分頁開啟。支援 Vest v3 實盤執行或安全模擬模式（隨時可切換）。',
    '必须保持此 Vest 标签页打开。支持 Vest v3 实盘执行或安全模拟模式（随时可切换）。',
    'この Vest タブを開いたままにする必要があります。Vest v3 実盤 API または安全ドライランを随時切替可能です。',
    '이 Vest 탭을 열어두어야 합니다. Vest v3 실거래 API 또는 안전 모의 모드를 언제든 전환할 수 있습니다.',
  ],
  ['abe.mode', 'Trigger mode', '觸發模式', '觸發模式', '触发模式', 'トリガー方式', '트리거 방식'],
  ['abe.mode.points', 'Points', '點數', '點數', '点数', 'ポイント', '포인트'],
  ['abe.mode.r_multiple', 'R-multiple', 'R 倍數', 'R 倍數', 'R 倍数', 'R 倍数', 'R 배수'],
  ['abe.mode.usd', 'USD profit', '美元利潤', '美元獲利', '美元利润', 'USD 利益', 'USD 수익'],
  ['abe.trigger', 'Trigger value', '觸發數值', '觸發數值', '触发数值', 'トリガー値', '트리거 값'],
  ['abe.offset', 'Offset (points)', '偏移（點）', '偏移（點）', '偏移（点）', 'オフセット（pt）', '오프셋 (포인트)'],
  ['abe.coverFees', 'Cover round-trip fees', '覆蓋來回手續費', '涵蓋來回手續費', '覆盖来回手续费', '往復手数料を上乗せ', '왕복 수수료 반영'],
  ['abe.live', 'Live execution (after you verified on your account)', '實盤執行（確認無誤後才啟用）', '實盤執行（確認無誤後才啟用）', '实盘执行（确认无误后才启用）', '実取引実行（ご自身の口座で検証後に有効化）', '실거래 실행 (본인 계좌에서 검증 후 활성화)'],
  [
    'abe.liveConfirm',
    'Enable LIVE execution? Only do this after verifying the behaviour in dry-run on your own account.',
    '確定啟用實盤執行？請先於模擬模式在自己賬戶驗證行為。',
    '確定啟用實盤執行？請先於模擬模式在自己帳戶驗證行為。',
    '确定启用实盘执行？请先在模拟模式下用自己的账户验证行为。',
    '実取引実行を有効にしますか？事前にドライランで動作を確認してください。',
    '실거래 실행을 활성화할까요? 먼저 모의 모드에서 동작을 검증하세요.',
  ],
  ['abe.sim', 'Simulation sandbox', '模擬測試區', '模擬測試區', '模拟测试区', 'シミュレーション検証', '시뮬레이션 테스트'],
  ['abe.sim.initialStop', 'Initial stop', '初始止蝕價', '初始停損價', '初始止损价', '初期損切り価格', '초기 손절가'],
  ['abe.sim.mark', 'Mark price', '標記價格', '標記價格', '标记价格', 'マーク価格', '마크 가격'],
  ['abe.sim.run', 'Run tick', '執行一次檢查', '執行一次檢查', '执行一次检查', 'ティックを実行', '틱 실행'],
  ['abe.sim.reset', 'Reset lock', '重設鎖定', '重設鎖定', '重置锁定', 'ロックを解除', '잠금 초기화'],
  ['abe.result.triggered', 'Break-even triggered (simulated): move stop to {stop}', '已觸發保本（模擬）：止蝕移至 {stop}', '已觸發保本（模擬）：停損移至 {stop}', '已触发保本（模拟）：止损移至 {stop}', '建値発動（模擬）：損切りを {stop} へ移動', '본절 발동(모의): 손절가를 {stop}(으)로 이동'],
  ['abe.result.live', 'Break-even sent live: stop {stop}', '已實盤送出保本：止蝕 {stop}', '已實盤送出保本：停損 {stop}', '已实盘发送保本：止损 {stop}', '建値注文を送信：損切り {stop}', '실거래 본절 전송: 손절가 {stop}'],
  ['abe.result.not_reached', 'Not reached yet (progress {progress})', '未達觸發條件（進度 {progress}）', '未達觸發條件（進度 {progress}）', '未达触发条件（进度 {progress}）', '未到達（進捗 {progress}）', '미도달 (진행률 {progress})'],
  ['abe.result.already_triggered', 'Already triggered for this position (one-shot lock)', '此倉位已觸發過（一次性鎖定）', '此倉位已觸發過（一次性鎖定）', '此仓位已触发过（一次性锁定）', 'このポジションは発動済み（ワンショットロック）', '이 포지션은 이미 발동됨 (1회성 잠금)'],
  ['abe.result.invalid', 'Invalid input: {reason}', '輸入無效：{reason}', '輸入無效：{reason}', '输入无效：{reason}', '入力エラー：{reason}', '잘못된 입력: {reason}'],
  ['abe.result.other', 'Result: {status}', '結果：{status}', '結果：{status}', '结果：{status}', '結果：{status}', '결과: {status}'],

  // ---- Trade copier panel ----
  ['cp.title', 'Trade Copier', '複製交易', '跟單複製', '复制交易', 'トレードコピアー', '트레이드 카피어'],
  [
    'cp.requiresTab',
    'Requires this Vest tab to stay open. Supports Live Vest v3 API copying (guarded by idempotency, kill-switch & slippage limit) or Dry-Run simulation.',
    '必須保持此 Vest 分頁開啟。支援 Vest v3 實盤跟單（內建冪等去重、緊急停止與滑價保護）或安全模擬模式。',
    '必須保持此 Vest 分頁開啟。支援 Vest v3 實盤跟單（內建冪等去重、緊急停止與滑價保護）或安全模擬模式。',
    '必须保持此 Vest 标签页打开。支持 Vest v3 实盘跟单（内置幂等去重、紧急停止与滑点保护）或安全模拟模式。',
    'この Vest タブを開いたままにする必要があります。Vest v3 実盤コピー（冪等性・キルスイッチ・スリッページ制限付）または模擬モードに対応。',
    '이 Vest 탭을 열어두어야 합니다. Vest v3 실거래 복사(멱등성·킬스위치·슬리피지 제한) 또는 모의 모드를 지원합니다.',
  ],
  ['cp.masterEquity', 'Master equity ($)', '主賬戶淨值 ($)', '主帳戶淨值 ($)', '主账户净值 ($)', 'マスター証拠金 ($)', '마스터 자산 ($)'],
  ['cp.followers', 'Followers', '跟隨賬戶', '跟隨帳戶', '跟随账户', 'フォロワー口座', '팔로워 계좌'],
  ['cp.addFollower', 'Add follower', '新增跟隨賬戶', '新增跟隨帳戶', '添加跟随账户', 'フォロワーを追加', '팔로워 추가'],
  ['cp.remove', 'Remove', '移除', '移除', '移除', '削除', '삭제'],
  ['cp.mode.fixed', 'Fixed qty', '固定數量', '固定數量', '固定数量', '固定数量', '고정 수량'],
  ['cp.mode.multiplier', 'Multiplier', '倍數', '倍數', '倍数', '倍率', '배수'],
  ['cp.mode.equity_ratio', 'Equity ratio', '淨值比例', '淨值比例', '净值比例', '残高比率', '자산 비율'],
  ['cp.value', 'Value', '數值', '數值', '数值', '値', '값'],
  ['cp.equity', 'Equity ($)', '淨值 ($)', '淨值 ($)', '净值 ($)', '資産額 ($)', '자산 ($)'],
  ['cp.slippage', 'Max slippage (bps)', '最大滑價 (bps)', '最大滑價 (bps)', '最大滑点 (bps)', '最大スリッページ (bps)', '최대 슬리피지 (bps)'],
  ['cp.kill', 'EMERGENCY KILL-SWITCH', '緊急停止開關', '緊急停止開關', '紧急停止开关', '緊急キルスイッチ', '긴급 킬 스위치'],
  ['cp.killOn', 'KILL-SWITCH ACTIVE: copying halted', '緊急停止已啟動：已暫停複製', '緊急停止已啟動：已暫停複製', '紧急停止已启动：已暂停复制', 'キルスイッチ作動中：コピー停止', '킬 스위치 작동 중: 복사 중단됨'],
  ['cp.release', 'Release kill-switch', '解除緊急停止', '解除緊急停止', '解除紧急停止', 'キルスイッチ解除', '킬 스위치 해제'],
  ['cp.live', 'Live execution (after you verified on your account)', '實盤執行（確認無誤後才啟用）', '實盤執行（確認無誤後才啟用）', '实盘执行（确认无误后才启用）', '実取引実行（ご自身の口座で検証後に有効化）', '실거래 실행 (본인 계좌에서 검증 후 활성화)'],
  [
    'cp.liveConfirm',
    'Enable LIVE copying? Only do this after verifying the behaviour in dry-run on your own accounts.',
    '確定啟用實盤複製？請先於模擬模式在自己賬戶驗證行為。',
    '確定啟用實盤複製？請先於模擬模式在自己帳戶驗證行為。',
    '确定启用实盘复制？请先在模拟模式下用自己的账户验证行为。',
    '実取引コピーを有効にしますか？事前にドライランで動作を確認してください。',
    '실거래 복사를 활성화할까요? 먼저 모의 모드에서 동작을 검증하세요.',
  ],
  ['cp.sim', 'Simulate a master order', '模擬主賬戶落單', '模擬主帳戶下單', '模拟主账户下单', 'マスター注文シミュレーション', '마스터 주문 시뮬레이션'],
  ['cp.sim.orderId', 'Master order ID', '主賬戶訂單 ID', '主帳戶訂單 ID', '主账户订单 ID', 'マスター注文 ID', '마스터 주문 ID'],
  ['cp.sim.current', 'Current price', '現價', '現價', '现价', '現在価格', '현재가'],
  ['cp.sim.run', 'Send simulated order', '送出模擬訂單', '送出模擬訂單', '发送模拟订单', '模擬注文を送信', '모의 주문 전송'],
  ['cp.sim.clear', 'Clear dedupe cache', '清除去重記錄', '清除去重記錄', '清除去重记录', '重複防止履歴を消去', '중복 방지 캐시 초기화'],
  ['cp.result.copied', '{follower}: would place {qty}', '{follower}：模擬落單 {qty}', '{follower}：模擬下單 {qty}', '{follower}：模拟下单 {qty}', '{follower}：模擬発注 {qty}', '{follower}: 모의 주문 {qty}'],
  ['cp.result.live', '{follower}: placed {qty}', '{follower}：已落單 {qty}', '{follower}：已下單 {qty}', '{follower}：已下单 {qty}', '{follower}：実発注 {qty}', '{follower}: 실주문 완료 {qty}'],
  ['cp.result.duplicate', '{follower}: duplicate ignored (idempotency)', '{follower}：重複訂單已略過（冪等保護）', '{follower}：重複訂單已略過（冪等保護）', '{follower}：重复订单已忽略（幂等保护）', '{follower}：重複注文をスキップ（冪等性保護）', '{follower}: 중복 주문 무시됨 (멱등성 보호)'],
  ['cp.result.slippage', '{follower}: skipped, slippage {bps} bps over limit', '{follower}：已略過，滑價 {bps} bps 超出上限', '{follower}：已略過，滑價 {bps} bps 超出上限', '{follower}：已跳过，滑点 {bps} bps 超出上限', '{follower}：スリッページ {bps} bps 超過のためスキップ', '{follower}: 슬리피지 {bps} bps 초과로 건너뜀'],
  ['cp.result.kill_switch', '{follower}: blocked by kill-switch', '{follower}：被緊急停止攔截', '{follower}：被緊急停止攔截', '{follower}：被紧急停止拦截', '{follower}：キルスイッチにより遮断', '{follower}: 킬 스위치에 의해 차단됨'],
  ['cp.result.qty_zero', '{follower}: computed qty is 0, skipped', '{follower}：計算數量為 0，已略過', '{follower}：計算數量為 0，已略過', '{follower}：计算数量为 0，已跳过', '{follower}：算出数量が 0 のためスキップ', '{follower}: 계산된 수량이 0이어서 건너뜀'],
  ['cp.result.other', '{follower}: {status}', '{follower}：{status}', '{follower}：{status}', '{follower}：{status}', '{follower}：{status}', '{follower}: {status}'],

  // ---- popup ----
  ['popup.language', 'Language', '語言', '語言', '语言', '言語', '언어'],
  ['popup.features', 'Features', '功能', '功能', '功能', '機能', '기능'],
  ['popup.feat.translation', 'UI Translation', '介面翻譯', '介面翻譯', '界面翻译', 'UI 翻訳', 'UI 번역'],
  ['popup.feat.risk', 'Risk Calculator HUD', '風險計算器 HUD', '風險計算器 HUD', '风险计算器 HUD', 'リスク計算 HUD', '리스크 계산기 HUD'],
  ['popup.feat.redFolder', 'Red Folder Banner', '紅色新聞橫幅', '紅色新聞橫幅', '红色新闻横幅', '重要指標バナー', '주요 지표 배너'],
  ['popup.feat.autoBe', 'Auto-BE', '自動保本', '自動保本', '自动保本', '自動建値 (Auto-BE)', '자동 본절 (Auto-BE)'],
  ['popup.feat.copier', 'Trade Copier', '複製交易', '跟單複製', '复制交易', 'トレードコピアー', '트레이드 카피어'],
  ['popup.feat.coupon', 'Support Code {code} Swap', '支持碼 {code} 套用', '支持碼 {code} 套用', '支持码 {code} 应用', '支援コード {code} 自動適用', '후원 코드 {code} 적용'],
  [
    'popup.couponHint',
    'Free tool supported by partner code {code}. Same official maximum discount; Undo toast on checkout.',
    '免費工具，靠合作碼 {code} 支持，同享官方最高折扣；結帳時有即時還原提示。',
    '免費工具，仰賴合作碼 {code} 支持，同享官方最高折扣；結帳時有即時還原提示。',
    '免费工具，靠合作码 {code} 支持，同享官方最高折扣；结账时有即时还原提示。',
    '無料ツールです。パートナーコード {code} により支援（公式最大割引・決済時に元に戻す通知あり）。',
    '무료 도구이며 파트너 코드 {code}로 후원됩니다(공식 최대 할인 동일·결제 시 실행 취소 알림).',
  ],
  ['popup.dryRunNote', 'Switch between Live Vest v3 execution and safe Dry-Run anytime in HUD Settings or Copy Monitor.', '隨時可於 HUD 設定或跟單監控台一鍵切換 LIVE 實盤與安全 Dry-Run 模擬模式。', '隨時可於 HUD 設定或跟單監控台一鍵切換 LIVE 實盤與安全 Dry-Run 模擬模式。', '随时可在 HUD 设置或跟单监控台一键切换 LIVE 实盘与安全 Dry-Run 模拟模式。', 'HUD 設定またはコピー監視ウィンドウから、LIVE 実取引と安全ドライランを随時切替できます。', 'HUD 설정 또는 카피 모니터에서 언제든 LIVE 실거래와 안전 모의 모드를 전환할 수 있습니다.'],
  ['popup.configureInHud', 'Configure and test them in the floating HUD on Vest.', '請於 Vest 頁面的浮動 HUD 設定及測試。', '請於 Vest 頁面的浮動 HUD 設定與測試。', '请在 Vest 页面的浮动 HUD 中设置和测试。', 'Vest 画面のフローティング HUD で設定・テストできます。', 'Vest 화면의 플로팅 HUD에서 설정 및 테스트하세요.'],
  ['popup.account', 'Risk Calculator account', '風險計算器賬戶設定', '風險計算器帳戶設定', '风险计算器账户设置', 'リスク計算機の口座設定', '리스크 계산기 계좌 설정'],
  ['popup.balance', 'Account balance ($)', '賬戶結餘 ($)', '帳戶餘額 ($)', '账户余额 ($)', '口座残高 ($)', '계좌 잔고 ($)'],
  ['popup.accountType', 'Account mode', '賬戶模式', '帳戶模式', '账户模式', '口座モード', '계좌 모드'],
  ['popup.alertWindow', 'Red Folder alert window (± min)', '紅色新聞警示窗口（± 分鐘）', '紅色新聞警示視窗（± 分鐘）', '红色新闻警示窗口（± 分钟）', '指標アラート時間（± 分）', '지표 경고 시간 (± 분)'],
  ['popup.warnBadge', 'Show warning badge near order area', '在落單區附近顯示警示徽章', '在下單區附近顯示警示徽章', '在下单区附近显示警示徽章', '注文欄付近に警告バッジを表示', '주문창 근처에 경고 배지 표시'],
  ['popup.notify', 'Desktop notification before news', '新聞前發出桌面通知', '新聞前發出桌面通知', '新闻前发出桌面通知', '指標発表前にデスクトップ通知', '지표 발표 전 데스크톱 알림'],
  ['popup.reviewTerms', 'Review Terms & Privacy', '查看條款及私隱', '檢視條款與隱私權', '查看条款及隐私', '規約とプライバシーを確認', '약관 및 개인정보 보기'],
  ['popup.hideTerms', 'Hide terms', '隱藏條款', '隱藏條款', '隐藏条款', '規約を隠す', '약관 숨기기'],
  ['popup.withdraw', 'Withdraw consent (disable all)', '撤回同意（停用全部功能）', '撤回同意（停用全部功能）', '撤回同意（停用全部功能）', '同意を撤回（全機能停止）', '동의 철회 (모든 기능 비활성화)'],
  ['popup.withdrawn', 'Consent withdrawn. Accept again on Vest to re-enable.', '已撤回同意，請於 Vest 頁面重新同意以啟用。', '已撤回同意，請於 Vest 頁面重新同意以啟用。', '已撤回同意，请在 Vest 页面重新同意以启用。', '同意を撤回しました。再有効化するには Vest 画面で再度同意してください。', '동의가 철회되었습니다. 다시 활성화하려면 Vest 페이지에서 재동의하세요.'],
  ['popup.notAccepted', 'Terms not accepted yet. Open Vest and accept to enable the toolkit.', '尚未同意條款。請開啟 Vest 並同意後才可啟用。', '尚未同意條款。請開啟 Vest 並同意後才可啟用。', '尚未同意条款。请打开 Vest 并同意后才可启用。', '規約未同意です。Vest を開いて同意すると有効になります。', '아직 약관에 동의하지 않았습니다. Vest를 열어 동의하면 활성화됩니다.'],
  ['popup.accepted', 'Terms accepted on {date}', '已於 {date} 同意條款', '已於 {date} 同意條款', '已于 {date} 同意条款', '{date} に同意済み', '{date}에 동의함'],
  ['popup.openVest', 'Open Vest', '開啟 Vest', '開啟 Vest', '打开 Vest', 'Vest を開く', 'Vest 열기'],
  ['popup.refresh', 'Refresh data', '重新整理資料', '重新整理資料', '刷新数据', 'データ更新', '데이터 새로고침'],
  ['popup.refreshing', 'Refreshing…', '更新中…', '更新中…', '更新中…', '更新中…', '새로고침 중…'],
  ['popup.refreshed', 'Data refreshed.', '資料已更新。', '資料已更新。', '数据已更新。', 'データを更新しました。', '데이터가 업데이트되었습니다.'],
  ['popup.refreshFailed', 'Refresh failed: {error}', '更新失敗：{error}', '更新失敗：{error}', '更新失败：{error}', '更新失敗：{error}', '새로고침 실패: {error}'],
  ['popup.dataStatus', 'Contracts: {symbols} · Calendar events: {events}', '合約：{symbols} · 日曆事件：{events}', '合約：{symbols} · 日曆事件：{events}', '合约：{symbols} · 日历事件：{events}', '銘柄：{symbols} · 指標イベント：{events}', '계약: {symbols} · 일정 이벤트: {events}'],
  ['popup.noData', 'No cached data yet', '暫無快取資料', '暫無快取資料', '暂无缓存数据', 'キャッシュデータなし', '캐시된 데이터 없음'],
  ['popup.privacyNote', 'Zero telemetry. Tokens never leave the Vest tab.', '零遙測。Token 絕不離開 Vest 分頁。', '零遙測。Token 絕不離開 Vest 分頁。', '零遥测。Token 绝不离开 Vest 标签页。', 'テレメトリゼロ。Token は Vest タブ外へ送信されません。', '텔레메트리 제로. 토큰은 Vest 탭 밖으로 나가지 않습니다.'],
  ['popup.disclaimer', 'Independent community tool, not affiliated with Vest Markets.', '獨立社群工具，與 Vest Markets 無任何關係。', '獨立社群工具，與 Vest Markets 無任何關係。', '独立社群工具，与 Vest Markets 无任何关系。', '独立コミュニティツール（Vest Markets とは無関係）。', '독립 커뮤니티 도구이며 Vest Markets와 무관합니다.'],
  ['popup.saved', 'Saved', '已儲存', '已儲存', '已保存', '保存しました', '저장됨'],
  ['popup.feat.hudVisible', 'Floating HUD Window', '顯示浮動 HUD 視窗', '顯示浮動 HUD 視窗', '显示浮动 HUD 窗口', 'フローティング HUD 表示', '플로팅 HUD 창 표시'],
  ['popup.feat.watchlist', 'Watchlist Presets', '自選合約預設組合', '自選合約預設組合', '自选合约预设组合', 'ウォッチリストプリセット', '관심종목 프리셋'],
  ['popup.feat.copyMonitor', 'Trade Copy Monitor Window', '獨立跟單監控浮窗', '獨立跟單監控浮窗', '独立跟单监控浮窗', 'トレードコピー監視ウィンドウ', '카피 트레이드 모니터 창'],
  ['popup.feat.newsTranslate', 'Announcement / News Translator', '公告／新聞機器翻譯', '公告／新聞機器翻譯', '公告／新闻机器翻译', 'お知らせ・ニュース翻訳', '공지/뉴스 자동 번역'],
  ['hud.tab.watchlist', 'Watchlist', '自選清單', '自選清單', '自选列表', '銘柄一覧', '관심종목'],
  ['hud.hide', 'Hide HUD (restore in Popup)', '隱藏 HUD（可於彈窗恢復）', '隱藏 HUD（可於彈窗恢復）', '隐藏 HUD（可在弹窗恢复）', 'HUDを非表示（ポップアップから復元）', 'HUD 숨기기 (팝업에서 복원)'],
  ['hud.restore', 'Restore Floating HUD', '恢復顯示浮動 HUD', '恢復顯示浮動 HUD', '恢复显示浮动 HUD', 'HUD を再表示', '플로팅 HUD 복원'],

  // ---- legal & machine-translation disclaimer ----
  ['legal.title', 'Compliance & Translation Disclaimer', '合規與機器翻譯免責聲明', '合規與機器翻譯免責聲明', '合规与机器翻译免责声明', 'コンプライアンス・翻訳免責事項', '규제 및 기계 번역 면책 조항'],
  [
    'legal.mtDisclaimer',
    'Machine translation is for reading convenience only. The official Vest English text governs all contract rules, temporary leverage limits, maintenance, and payouts. This is an independent open-source local browser tool, NOT an SFC-licensed service, and NOT investment advice or solicitation.',
    '機器翻譯僅供閱讀便利參考；一切合約規則、臨時槓桿限制、系統維護及出金條款均以 Vest 官方英文原文為準。本工具屬獨立開源本機瀏覽器工具，並非香港證監會（SFC）持牌服務，亦絕不構成投資建議或招攬。',
    '機器翻譯僅供閱讀便利參考；一切合約規則、臨時槓桿限制、系統維護與出金條款均以 Vest 官方英文原文為準。本工具屬獨立開源本機瀏覽器工具，並非香港證監會（SFC）持牌服務，亦絕不構成投資建議或招攬。',
    '机器翻译仅供阅读便利参考；一切合约规则、临时杠杆限制、系统维护及出金条款均以 Vest 官方英文原文为准。本工具属独立开源本地浏览器工具，并非香港证监会（SFC）持牌服务，亦绝不构成投资建议或招揽。',
    '機械翻訳は閲覧の利便性のみを目的としています。契約ルール・一時的なレバレッジ制限・メンテナンス・出金条件はすべて Vest 公式の英語原文が優先されます。本ツールは独立したオープンソースのローカルブラウザツールであり、香港 SFC 認可サービスではなく、投資助言や勧誘でもありません。',
    '기계 번역은 읽기 편의를 위한 참고용입니다. 모든 계약 규정, 임시 레버리지 제한, 점검 및 출금 조건은 Vest 공식 영문 원문이 우선합니다. 본 도구는 독립 오픈소스 로컬 브라우저 도구이며 홍콩 SFC 인가 서비스가 아니고 투자 조언이나 권유가 아닙니다.',
  ],
  [
    'legal.mtCompact',
    'Machine translation — official Vest English governs.',
    '機器翻譯僅供參考，以 Vest 官方英文為準。',
    '機器翻譯僅供參考，以 Vest 官方英文為準。',
    '机器翻译仅供参考，以 Vest 官方英文为准。',
    '機械翻訳（参考用）— Vest 公式英語原文が優先。',
    '기계 번역 참고용 — Vest 공식 영문 원문 우선.',
  ],
  [
    'legal.hkCompliance',
    'Independent open-source local tool · Not SFC-licensed · Not investment advice or solicitation.',
    '獨立開源本機工具 · 非香港證監會（SFC）持牌服務 · 非投資建議或招攬。',
    '獨立開源本機工具 · 非香港證監會（SFC）持牌服務 · 非投資建議或招攬。',
    '独立开源本地工具 · 非香港证监会（SFC）持牌服务 · 非投资建议或招揽。',
    '独立オープンソースツール・SFC 認可外・投資助言や勧誘ではありません。',
    '독립 오픈소스 로컬 도구 · SFC 비인가 · 투자 조언 및 권유 아님.',
  ],

  // ---- Trade Copy Monitor ----
  ['cm.title', 'Trade Copy Monitor', '跟單實時監控台', '跟單即時監控台', '跟单实时监控台', 'トレードコピー監視', '카피 트레이드 모니터'],
  ['cm.totalUpnl', 'Total uPnL', '總未實現盈虧', '總未實現盈虧', '总未实现盈亏', '合計含み損益', '총 미실현 손익'],
  ['cm.accountsCount', '{n} Accounts', '{n} 個賬戶', '{n} 個帳戶', '{n} 个账户', '{n} 口座', '{n}개 계좌'],
  ['cm.miniSummary', 'Total uPnL: {pnl} · {n} Accounts', '總 uPnL：{pnl} · {n} 個賬戶', '總 uPnL：{pnl} · {n} 個帳戶', '总 uPnL：{pnl} · {n} 个账户', '合計 uPnL: {pnl} · {n} 口座', '총 uPnL: {pnl} · {n}개 계좌'],
  ['cm.mode.expanded', 'Expand table', '展開詳情表格', '展開詳情表格', '展开详情表格', 'テーブルを展開', '표 펼치기'],
  ['cm.mode.mini', 'Mini pill', '收合為迷你條', '收合為迷你條', '收起为迷你条', 'ミニバーに縮小', '미니 바 전환'],
  ['cm.mode.hide', 'Close Copy Monitor', '關閉跟單監控窗', '關閉跟單監控窗', '关闭跟单监控窗', '監視ウィンドウを閉じる', '모니터 창 닫기'],
  ['cm.allBe', 'All BE', '全部保本', '全部保本', '全部保本', '全口座 BE', '전체 본절'],
  ['cm.flattenAll', 'Flatten All', '全部平倉', '全部平倉', '全部平仓', '全決済', '전체 청산'],
  ['cm.confirmFlatten', 'Confirm Flatten?', '確認全部平倉？', '確認全部平倉？', '确认全部平仓？', '全決済を確認？', '전체 청산 확인?'],
  ['cm.confirmClose', 'Confirm?', '確認平倉？', '確認平倉？', '确认平仓？', '確認？', '확인?'],
  ['cm.be', 'BE', '保本', '保本', '保本', 'BE', '본절'],
  ['cm.close', 'Close', '平倉', '平倉', '平仓', '決済', '청산'],
  ['cm.pause', 'Pause', '暫停', '暫停', '暂停', '一時停止', '일시중지'],
  ['cm.resume', 'Resume', '恢復', '恢復', '恢复', '再開', '재개'],
  ['cm.guard', 'Guard', '風控', '風控', '风控', 'ガード', '가드'],
  ['cm.role.master', 'MASTER', '主賬戶', '主帳戶', '主账户', 'MASTER', '마스터'],
  ['cm.role.follower', 'FOLLOWER', '跟隨', '跟隨', '跟随', 'FOLLOWER', '팔로워'],
  ['cm.side.long', 'LONG', '做多', '做多', '做多', 'LONG', '롱'],
  ['cm.side.short', 'SHORT', '做空', '做空', '做空', 'SHORT', '숏'],
  ['cm.side.flat', 'FLAT', '空倉', '空倉', '空仓', 'FLAT', '무포지션'],
  ['cm.badge.active', 'ACTIVE', '跟單中', '跟單中', '跟单中', '稼働中', '활성'],
  ['cm.badge.paused', 'PAUSED', '已暫停', '已暫停', '已暂停', '停止中', '일시중지'],
  ['cm.badge.protected', 'PROTECTED', '已觸發保護', '已觸發保護', '已触发保护', '保護発動', '보호됨'],
  ['cm.badge.be', 'BE SET', '已保本', '已保本', '已保本', '建値済', '본절됨'],
  ['cm.entry', 'Entry', '入場', '進場', '入场', '建値', '진입'],
  ['cm.stop', 'SL', '止蝕', '停損', '止损', 'SL', '손절'],
  ['cm.dailyPnl', 'Day', '今日', '今日', '当日', '日次', '일간'],
  ['cm.maxDailyLoss', 'Max Loss ($)', '日最大虧損 ($)', '日最大虧損 ($)', '日最大亏损 ($)', '日次最大損失 ($)', '일일 최대손실 ($)'],
  ['cm.profitLock', 'Profit Lock ($)', '日止盈鎖定 ($)', '日停利鎖定 ($)', '日止盈锁定 ($)', '日次利益ロック ($)', '일일 수익잠금 ($)'],
  ['cm.sampleToggle', 'Sample Preview', '模擬預覽數據', '模擬預覽資料', '模拟预览数据', 'サンプル表示', '샘플 미리보기'],
  ['cm.sampleReset', 'Reset Sample', '重置範例', '重設範例', '重置示例', 'サンプル初期化', '샘플 초기화'],
  ['cm.dryRunNote', 'Dry-Run preview active — actions simulate locally without sending live orders to Vest.', '模擬預覽模式：所有按鈕僅於本機模擬演示，不會向 Vest 發送實盤指令。', '模擬預覽模式：所有按鈕僅於本機模擬演示，不會向 Vest 發送實盤指令。', '模拟预览模式：所有按钮仅在本地模拟演示，不会向 Vest 发送实盘指令。', 'ドライランプレビュー中：操作はローカルで模擬され、Vest へ実注文は送信されません。', '드라이런 미리보기 모드: 모든 동작은 로컬 시뮬레이션이며 Vest로 실주문이 전송되지 않습니다.'],
  ['cm.liveNote', 'LIVE Vest v3 mode active — synced with your logged-in Vest accounts (5s polling).', 'LIVE 實盤模式運作中：已連線登入的 Vest 賬戶（每 5 秒同步持倉與 uPnL）。', 'LIVE 實盤模式運作中：已連線登入的 Vest 帳戶（每 5 秒同步持倉與 uPnL）。', 'LIVE 实盘模式运行中：已连接登录的 Vest 账户（每 5 秒同步持仓与 uPnL）。', 'LIVE Vest v3 実取引モード稼働中：ログイン中の Vest 口座と同期中（5秒間隔）。', 'LIVE Vest v3 실거래 모드 활성: 로그인된 Vest 계좌와 동기화 중 (5초 간격).'],
  ['cm.liveFallbackNote', 'LIVE mode enabled — waiting for Vest login session (showing Dry-Run fallback until logged in).', '已啟用實盤模式，等待偵測 Vest 登入工作階段（登入前暫以安全模擬模式顯示）。', '已啟用實盤模式，等待偵測 Vest 登入工作階段（登入前暫以安全模擬模式顯示）。', '已启用实盘模式，等待检测 Vest 登录会话（登录前暂以安全模拟模式显示）。', 'LIVE モード有効（Vest ログイン待機中：ログインまで模擬モードで表示します）。', 'LIVE 모드 활성 — Vest 로그인 세션 대기 중 (로그인 전까지 모의 모드로 표시).'],
  ['cm.openMonitor', 'Open Copy Monitor', '開啟獨立監控窗', '開啟獨立監控窗', '打开独立监控窗', '監視ウィンドウを開く', '카피 모니터 열기'],
  ['cm.toast.be', 'BE stop applied to {account} (simulated).', '已對 {account} 移動止蝕至保本（模擬）。', '已對 {account} 移動停損至保本（模擬）。', '已对 {account} 移动止损至保本（模拟）。', '{account} の損切りを建値へ移動しました（模擬）。', '{account} 손절가를 본절로 이동했습니다 (모의).'],
  ['cm.toast.allBe', 'All BE applied to {n} open account(s) (simulated).', '已對 {n} 個持倉賬戶執行全部保本（模擬）。', '已對 {n} 個持倉帳戶執行全部保本（模擬）。', '已对 {n} 个持仓账户执行全部保本（模拟）。', '{n} 件の保有口座に全 BE を適用しました（模擬）。', '{n}개 보유 계좌에 전체 본절을 적용했습니다 (모의).'],
  ['cm.toast.closed', 'Closed position for {account} (simulated).', '已平倉 {account}（模擬）。', '已平倉 {account}（模擬）。', '已平仓 {account}（模拟）。', '{account} を決済しました（模擬）。', '{account} 포지션을 청산했습니다 (모의).'],
  ['cm.toast.flattened', 'Flatten All executed on {n} open account(s) (simulated).', '已全部平倉 {n} 個持倉賬戶（模擬）。', '已全部平倉 {n} 個持倉帳戶（模擬）。', '已全部平仓 {n} 个持仓账户（模拟）。', '{n} 件の保有口座を全決済しました（模擬）。', '{n}개 보유 계좌를 전체 청산했습니다 (모의).'],
  ['cm.toast.beLive', 'LIVE BE stop sent to {account}.', '已對 {account} 實盤送出保本止蝕。', '已對 {account} 實盤送出保本停損。', '已对 {account} 实盘发送保本止损。', '{account} に実盤 BE 損切りを送信しました。', '{account}에 실거래 본절 손절가를 전송했습니다.'],
  ['cm.toast.allBeLive', 'LIVE All BE sent to {n} open account(s).', '已對 {n} 個持倉賬戶實盤送出全部保本。', '已對 {n} 個持倉帳戶實盤送出全部保本。', '已对 {n} 个持仓账户实盘发送全部保本。', '{n} 件の保有口座に実盤 All BE を送信しました。', '{n}개 보유 계좌에 실거래 전체 본절을 전송했습니다.'],
  ['cm.toast.closedLive', 'LIVE close order sent for {account}.', '已對 {account} 送出實盤平倉指令。', '已對 {account} 送出實盤平倉指令。', '已对 {account} 发送实盘平仓指令。', '{account} に実盤決済注文を送信しました。', '{account}에 실거래 청산 주문을 전송했습니다.'],
  ['cm.toast.flattenedLive', 'LIVE Flatten All sent to {n} open account(s).', '已對 {n} 個持倉賬戶送出實盤全部平倉。', '已對 {n} 個持倉帳戶送出實盤全部平倉。', '已对 {n} 个持仓账户发送实盘全部平仓。', '{n} 件の保有口座に実盤全決済を送信しました。', '{n}개 보유 계좌에 실거래 전체 청산을 전송했습니다.'],
  ['cm.toast.actionFailed', 'Live action failed: {error}', '實盤操作失敗：{error}', '實盤操作失敗：{error}', '实盘操作失败：{error}', '実盤操作に失敗しました：{error}', '실거래 실행 실패: {error}'],
  ['cm.noOpenPositions', 'No open positions to modify.', '目前沒有持倉可操作。', '目前沒有持倉可操作。', '当前没有持仓可操作。', '対象となる保有ポジションがありません。', '적용할 보유 포지션이 없습니다.'],

  // ---- Watchlist Presets ----
  ['wl.title', 'One-Click Watchlist', '一鍵自選合約清單', '一鍵自選合約清單', '一键自选合约列表', 'ワンクリック監視銘柄', '원클릭 관심종목'],
  ['wl.presets', 'Curated Preset Packs', '精選合約組合', '精選合約組合', '精选合约组合', 'おすすめプリセット', '추천 프리셋 팩'],
  ['wl.pack.futures_core', 'Futures Core', '期指核心', '期指核心', '期指核心', '先物コア', '선물 코어'],
  ['wl.pack.metals_energy', 'Metals & Energy', '貴金屬與能源', '貴金屬與能源', '贵金属与能源', '貴金属・エネルギー', '귀금속·에너지'],
  ['wl.pack.forex_majors', 'Forex Majors', '外匯主流', '外匯主流', '外汇主流', 'FX メジャー', '외환 메이저'],
  ['wl.pack.crypto', 'Crypto', '加密貨幣', '加密貨幣', '加密货币', '暗号資産', '암호화폐'],
  ['wl.pack.us_tech', 'US Tech & Chips', '美股科技晶片', '美股科技晶片', '美股科技芯片', '米テック・半導体', '미국 빅테크·반도체'],
  ['wl.note.xrpPrimaryOnly', 'Note: XRP-PERP is Primary-only (unavailable on Funded accounts).', '提示：XRP-PERP 僅限主賬戶交易（Funded 資助賬戶不支援）。', '提示：XRP-PERP 僅限主帳戶交易（Funded 資助帳戶不支援）。', '提示：XRP-PERP 仅限主账户交易（Funded 资助账户不支持）。', '注：XRP-PERP はメイン口座専用です（Funded 口座では取引不可）。', '참고: XRP-PERP는 메인 계좌 전용입니다(Funded 계좌 미지원).'],
  ['wl.searchPlaceholder', 'Filter e.g. NQ, Gold, NVDA…', '篩選如 NQ、Gold、NVDA…', '篩選如 NQ、Gold、NVDA…', '筛选如 NQ、Gold、NVDA…', '検索 例: NQ, Gold, NVDA…', '검색 예: NQ, Gold, NVDA…'],
  ['wl.modeMerge', 'Merge', '合併加入', '合併加入', '合并加入', '追加', '병합'],
  ['wl.modeReplace', 'Replace', '整組覆蓋', '整組覆蓋', '整组覆盖', '置換', '교체'],
  ['wl.clear', 'Clear', '清空', '清空', '清空', 'クリア', '비우기'],
  ['wl.addCurrent', '+ Current', '+ 加入當前', '+ 加入目前', '+ 加入当前', '+ 現在の銘柄', '+ 현재 종목'],
  ['wl.empty', 'Watchlist is empty. Click any preset pack above to load symbols.', '自選清單為空，點擊上方任何預設組合即可一鍵載入。', '自選清單為空，點擊上方任何預設組合即可一鍵載入。', '自选列表为空，点击上方任意预设组合即可一键加载。', 'リストは空です。上のプリセットをクリックして追加してください。', '관심종목이 비어 있습니다. 위의 프리셋 팩을 클릭해 불러오세요.'],
  ['wl.count', '{n} symbols', '共 {n} 個合約', '共 {n} 個合約', '共 {n} 个合约', '{n} 銘柄', '{n}개 종목'],
  ['wl.remove', 'Remove from watchlist', '從自選移除', '從自選移除', '从自选移除', 'リストから削除', '목록에서 제거'],
  ['wl.openTrade', 'Open trade page', '前往交易頁面', '前往交易頁面', '前往交易页面', '取引画面を開く', '거래 페이지 열기'],
  ['wl.loadedPack', 'Loaded pack: {pack}', '已載入組合：{pack}', '已載入組合：{pack}', '已加载组合：{pack}', 'プリセット読込：{pack}', '프리셋 불러옴: {pack}'],
  ['wl.syncOfficial', 'Sync to Vest Official Favorites', '同步至 Vest 官方收藏', '同步至 Vest 官方收藏', '同步至 Vest 官方收藏', 'Vest 公式お気に入りに同期', 'Vest 공식 즐겨찾기 동기화'],
  ['wl.syncing', 'Syncing…', '同步中…', '同步中…', '同步中…', '同期中…', '동기화 중…'],
  ['wl.syncedOfficial', 'Synced {n} symbols to Vest Official Favorites.', '已同步 {n} 個合約至 Vest 官方收藏。', '已同步 {n} 個合約至 Vest 官方收藏。', '已同步 {n} 个合约至 Vest 官方收藏。', '{n} 銘柄を Vest 公式お気に入りに同期しました。', '{n}개 종목을 Vest 공식 즐겨찾기에 동기화했습니다.'],
  ['wl.syncLocalFallback', 'Not logged in to Vest — saved {n} symbols locally.', '尚未登入 Vest — 已將 {n} 個合約保留於本機自選清單。', '尚未登入 Vest — 已將 {n} 個合約保留於本機自選清單。', '尚未登录 Vest — 已将 {n} 个合约保存在本地自选列表。', 'Vest 未ログイン — {n} 銘柄をローカルに保存しました。', 'Vest 미로그인 — {n}개 종목을 로컬에 저장했습니다.'],
  ['wl.syncFailed', 'Official sync failed ({error}) — saved locally.', '官方收藏同步失敗（{error}）— 已保留於本機。', '官方收藏同步失敗（{error}）— 已保留於本機。', '官方收藏同步失败（{error}）— 已保留在本地。', '公式同期に失敗しました（{error}）— ローカルに保存済。', '공식 동기화 실패 ({error}) — 로컬에 저장됨.'],

  // ---- News / Announcement Translator ----
  ['nt.title', 'Announcement / News Translation', '公告／新聞翻譯引擎', '公告／新聞翻譯引擎', '公告／新闻翻译引擎', 'お知らせ・ニュース翻訳', '공지/뉴스 번역 엔진'],
  ['nt.engine', 'Translation engine', '翻譯引擎', '翻譯引擎', '翻译引擎', '翻訳エンジン', '번역 엔진'],
  ['nt.engine.chrome_builtin', 'Chrome Built-in (100% Local, Free)', 'Chrome 內建本機翻譯（零網絡・免費）', 'Chrome 內建本機翻譯（零網路・免費）', 'Chrome 内置本地翻译（零网络・免费）', 'Chrome 内蔵ローカル翻訳（通信なし・無料）', 'Chrome 내장 로컬 번역 (오프라인·무료)'],
  ['nt.engine.google_free', 'Google Free (Opt-in, Public Notices Only)', 'Google 免費翻譯（手動啟用・僅公開公告）', 'Google 免費翻譯（手動啟用・僅公開公告）', 'Google 免费翻译（手动启用・仅公开公告）', 'Google 無料翻訳（任意・公開お知らせのみ）', 'Google 무료 번역 (선택·공개 공지만)'],
  ['nt.engine.deepl_free', 'DeepL Free (Your Own API Key)', 'DeepL Free（自備免費 API Key）', 'DeepL Free（自備免費 API Key）', 'DeepL Free（自备免费 API Key）', 'DeepL Free（ご自身の API キー）', 'DeepL Free (본인 API 키 사용)'],
  ['nt.deeplKey', 'DeepL Free API Key (stored locally only)', 'DeepL Free API Key（只存於本機）', 'DeepL Free API Key（僅存於本機）', 'DeepL Free API Key（仅存于本地）', 'DeepL Free API キー（ローカル保存のみ）', 'DeepL Free API 키 (로컬에만 저장)'],
  ['nt.deeplKeyPlaceholder', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx'],
  ['nt.grantPerm', 'Grant Optional Host Permission', '授予可選網域權限', '授予可選網域權限', '授予可选域名权限', '任意ホスト権限を許可', '선택적 호스트 권한 허용'],
  ['nt.permGranted', 'Permission granted for {engine}.', '已授予 {engine} 可選權限。', '已授予 {engine} 可選權限。', '已授予 {engine} 可选权限。', '{engine} の権限が許可されました。', '{engine} 권한이 허용되었습니다.'],
  ['nt.permMissing', 'Optional host permission not granted yet. Open the extension Popup to grant it.', '尚未授予可選翻譯網域權限，請開啟擴充功能彈出視窗授權。', '尚未授予可選翻譯網域權限，請開啟擴充功能彈出視窗授權。', '尚未授予可选翻译域名权限，请打开扩展弹出窗口授权。', '任意ホスト権限が未許可です。拡張ポップアップから許可してください。', '선택적 호스트 권한이 없습니다. 확장 프로그램 팝업에서 권한을 허용하세요.'],
  ['nt.toggleOriginal', '原文 / 譯文', '原文 / 譯文', '原文 / 譯文', '原文 / 译文', '原文 / 訳文', '원문 / 번역'],
  ['nt.showingTranslated', 'Translated · Click for original', '譯文 · 點擊看原文', '譯文 · 點擊看原文', '译文 · 点击看原文', '訳文 · クリックで原文', '번역문 · 클릭하여 원문 보기'],
  ['nt.showingOriginal', 'Original · Click for translation', '原文 · 點擊看譯文', '原文 · 點擊看譯文', '原文 · 点击看译文', '原文 · クリックで訳文', '원문 · 클릭하여 번역 보기'],
  [
    'nt.builtinUnavailable',
    'Chrome Built-in Translator API is unavailable in this browser (e.g. Firefox or older Chrome). Switch to optional Google Free or DeepL Free in Settings.',
    '此瀏覽器（如 Firefox 或舊版 Chrome）不支援 Chrome 內建本機翻譯 API。請在設定中改選可選的 Google 免費翻譯或 DeepL Free。',
    '此瀏覽器（如 Firefox 或舊版 Chrome）不支援 Chrome 內建本機翻譯 API。請在設定中改選可選的 Google 免費翻譯或 DeepL Free。',
    '此浏览器（如 Firefox 或旧版 Chrome）不支持 Chrome 内置本地翻译 API。请在设置中改选可选的 Google 免费翻译或 DeepL Free。',
    'このブラウザ（Firefox や旧版 Chrome など）では Chrome 内蔵ローカル翻訳 API を利用できません。設定から任意の Google 無料翻訳または DeepL Free を選択してください。',
    '이 브라우저(Firefox 또는 구버전 Chrome 등)에서는 Chrome 내장 로컬 번역 API를 사용할 수 없습니다. 설정에서 선택적 Google 무료 번역 또는 DeepL Free로 전환하세요.',
  ],
  [
    'nt.optInNote',
    'Opt-in only: translates public announcements & news paragraphs (>=24 chars). Never touches order forms, prices, or tickers.',
    '預設關閉（手動啟用）：僅翻譯公開公告與長英文段落（≥24字），絕不改動落單表單、價位或合約代碼。',
    '預設關閉（手動啟用）：僅翻譯公開公告與長英文段落（≥24字），絕不改動下單表單、價位或合約代碼。',
    '默认关闭（手动启用）：仅翻译公开公告与长英文段落（≥24字），绝不改动下单表单、价位或合约代码。',
    '任意有効化：公開お知らせ・長文段落（24文字以上）のみ翻訳し、注文欄・価格・銘柄コードには触れません。',
    '선택적 활성화: 공개 공지 및 긴 영문 문단(24자 이상)만 번역하며 주문창·가격·티커는 건드리지 않습니다.',
  ],

  // ---- New Version Update Notifier (read-only, notify only) ----
  [
    'popup.feat.updateNotifier',
    'New version alerts (notify only, no auto-update)',
    '新版本提示（僅通知，不自動更新）',
    '新版本提示（僅通知，不自動更新）',
    '新版本提示（仅通知，不自动更新）',
    '新バージョン通知（通知のみ・自動更新なし）',
    '새 버전 알림 (알림 전용, 자동 업데이트 없음)',
  ],
  [
    'update.available',
    'New version {version} available (no auto-update)',
    '有新版本 {version} 可用（不自動更新）',
    '有新版本 {version} 可用（不自動更新）',
    '有新版本 {version} 可用（不自动更新）',
    '新バージョン {version} が利用可能です（自動更新なし）',
    '새 버전 {version} 출시 (자동 업데이트 없음)',
  ],
  [
    'update.openReleases',
    'Open Releases',
    '前往 GitHub 查看',
    '前往 GitHub 查看',
    '前往 GitHub 查看',
    'GitHub で確認',
    'GitHub에서 보기',
  ],
  ['update.skip', 'Skip', '略過此版本', '略過此版本', '跳过此版本', 'スキップ', '이 버전 건너뛰기'],
  ['update.disable', 'Disable', '不再提示', '不再提示', '不再提示', '通知しない', '다시 알리지 않음'],
  ['update.badge', 'NEW {version}', '新版 {version}', '新版 {version}', '新版 {version}', '新 {version}', '신버전 {version}'],
];

function buildMessages(rows) {
  const out = { en: {}, 'zh-HK': {}, 'zh-TW': {}, 'zh-CN': {}, ja: {}, ko: {} };
  for (const row of rows) {
    if (row.length !== 7) throw new Error(`Malformed i18n row (${row[0]}): expected 7 columns, got ${row.length}`);
    const [key, en, hk, tw, cn, ja, ko] = row;
    if (Object.prototype.hasOwnProperty.call(out.en, key)) throw new Error(`Duplicate i18n key: ${key}`);
    out.en[key] = en;
    out['zh-HK'][key] = hk;
    out['zh-TW'][key] = tw;
    out['zh-CN'][key] = cn;
    out.ja[key] = ja;
    out.ko[key] = ko;
  }
  return out;
}

export const MESSAGES = Object.freeze(buildMessages(ROWS));

/** Translate a UI key. Falls back to English, then to the key itself. */
export function t(locale, key, vars) {
  const loc = normalizeLocale(locale);
  let s = MESSAGES[loc]?.[key];
  if (s === undefined) s = MESSAGES.en[key];
  if (s === undefined) s = key;
  if (vars) {
    s = s.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m));
  }
  return s;
}

/** Terms sections for the consent modal / popup review panel (pure data). */
export function getTermsSections(locale, vars = {}) {
  return ['s1', 's2', 's3'].map((id) => ({
    id,
    title: t(locale, `consent.${id}.title`, vars),
    paragraphs: t(locale, `consent.${id}.body`, vars).split('\n').filter(Boolean),
  }));
}

export function missingKeys(locale) {
  return Object.keys(MESSAGES.en).filter((k) => !MESSAGES[locale] || !MESSAGES[locale][k]);
}
