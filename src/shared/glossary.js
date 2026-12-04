// Curated Vest / perps trading glossary: English UI string -> zh-HK / zh-TW / zh-CN / ja / ko.
// Row format: [en, zh-HK, zh-TW, zh-CN, ja, ko].
//   zh-HK: Hong Kong financial written Chinese (止蝕, 賬戶, 落單, 私隱 ...)
//   zh-TW: Taiwan usage (停損, 帳戶, 下單, 委託 ...)
//   zh-CN: Simplified Chinese (止损, 账户, 下单, 订单 ...)
//   ja:    Japanese perps/futures trading terminology (クロス証拠金, リデュースオンリー, 資金調達率, 損切り, 利確 ...)
//   ko:    Korean perps/futures trading terminology (교차 마진, 리듀스 온리, 펀딩비, 손절, 익절 ...)
// Pure module: safe to import in Node tests.

const ROWS = [
  // --- margin & leverage ---
  ['Cross Margin', '全倉保證金', '全倉保證金', '全仓保证金', 'クロス証拠金', '교차 마진'],
  ['Isolated Margin', '逐倉保證金', '逐倉保證金', '逐仓保证金', '分離証拠金', '격리 마진'],
  ['Cross', '全倉', '全倉', '全仓', 'クロス', '교차'],
  ['Isolated', '逐倉', '逐倉', '逐仓', '分離', '격리'],
  ['Margin Mode', '保證金模式', '保證金模式', '保证金模式', '証拠金モード', '마진 모드'],
  ['Margin', '保證金', '保證金', '保证金', '証拠金', '증거금'],
  ['Available Margin', '可用保證金', '可用保證金', '可用保证金', '利用可能証拠金', '사용 가능 마진'],
  ['Initial Margin', '初始保證金', '初始保證金', '初始保证金', '必要証拠金', '개시 증거금'],
  ['Maintenance Margin', '維持保證金', '維持保證金', '维持保证金', '維持証拠金', '유지 증거금'],
  ['Margin Ratio', '保證金比率', '保證金比率', '保证金比率', '証拠金維持率', '마진 비율'],
  ['Margin Usage', '保證金使用率', '保證金使用率', '保证金使用率', '証拠金使用率', '마진 사용률'],
  ['Add Margin', '追加保證金', '追加保證金', '追加保证金', '証拠金を追加', '마진 추가'],
  ['Remove Margin', '減少保證金', '減少保證金', '减少保证金', '証拠金を削減', '마진 회수'],
  ['Leverage', '槓桿', '槓桿', '杠杆', 'レバレッジ', '레버리지'],
  ['Max Leverage', '最高槓桿', '最高槓桿', '最高杠杆', '最大レバレッジ', '최대 레버리지'],
  ['Adjust Leverage', '調整槓桿', '調整槓桿', '调整杠杆', 'レバレッジ調整', '레버리지 조정'],
  ['Leverage Limit', '槓桿限制', '槓桿限制', '杠杆限制', 'レバレッジ制限', '레버리지 한도'],
  ['Temporary Leverage Limit', '臨時槓桿限制', '臨時槓桿限制', '临时杠杆限制', '一時レバレッジ制限', '임시 레버리지 한도'],

  // --- prices ---
  ['Mark Price', '標記價格', '標記價格', '标记价格', 'マーク価格', '마크 가격'],
  ['Index Price', '指數價格', '指數價格', '指数价格', 'インデックス価格', '지수 가격'],
  ['Last Price', '最新價', '最新價', '最新价', '最終価格', '최근 체결가'],
  ['Entry Price', '入場價', '進場價', '入场价', 'エントリー価格', '진입 가격'],
  ['Avg. Entry Price', '平均入場價', '平均進場價', '平均入场价', '平均エントリー価格', '평균 진입가'],
  ['Est. Liq. Price', '預估強平價', '預估強平價', '预估强平价', '推定清算価格', '예상 청산가'],
  ['Est. Liquidation Price', '強平價格', '強平價格', '强平价格', '推定清算価格', '예상 청산 가격'],
  ['Fail Price', '失敗價格', '失敗價格', '失败价格', '失格価格', '실격 가격'],
  ['Liq. Price', '強平價', '強平價', '强平价', '清算価格', '청산가'],
  ['Liquidation Price', '強制平倉價', '強制平倉價', '强制平仓价', '強制清算価格', '강제 청산 가격'],
  ['Latest Price', '最新價格', '最新價格', '最新价格', '最新価格', '최신 가격'],
  ['Order Price', '落單價格', '委託價格', '委托价格', '注文価格', '주문 가격'],
  ['Price', '價格', '價格', '价格', '価格', '가격'],
  ['Limit Price', '限價', '限價', '限价', '指値価格', '지정가'],
  ['Stop Price', '止蝕價', '停損價', '止损价', '逆指値価格', '스톱 가격'],
  ['Trigger Price', '觸發價', '觸發價', '触发价', 'トリガー価格', '트리거 가격'],
  ['TP Price', '止盈價', '停利價', '止盈价', '利確価格', '익절가'],
  ['SL Price', '止蝕價', '停損價', '止损价', '損切り価格', '손절가'],
  ['Tick Size', '最小價格變動', '最小跳動單位', '最小变动价位', '呼び値単位', '호가 단위'],
  ['Spread', '買賣差價', '買賣價差', '买卖价差', 'スプレッド', '스프레드'],
  ['Bid', '買盤', '買盤', '买盘', '買値', '매수 호가'],
  ['Ask', '賣盤', '賣盤', '卖盘', '売値', '매도 호가'],
  ['Bids', '買盤', '買盤', '买盘', '買い板', '매수 잔량'],
  ['Asks', '賣盤', '賣盤', '卖盘', '売り板', '매도 잔량'],

  // --- PnL / profit ---
  ['Unrealized PnL', '未實現盈虧', '未實現損益', '未实现盈亏', '未実現損益', '미실현 손익'],
  ['Realized PnL', '已實現盈虧', '已實現損益', '已实现盈亏', '実現損益', '실현 손익'],
  ['Total PnL', '總盈虧', '總損益', '总盈亏', '合計損益', '총 손익'],
  ['Daily PnL', '每日盈虧', '每日損益', '每日盈亏', '日次損益', '일일 손익'],
  ["Today's PnL", '今日盈虧', '今日損益', '今日盈亏', '本日の損益', '오늘의 손익'],
  ['PnL', '盈虧', '損益', '盈亏', '損益', '손익'],
  ['ROE', '回報率', '報酬率', '回报率', '収益率', '수익률'],
  ['Claim Profit', '提取利潤', '提領獲利', '提取利润', '利益を請求', '수익 출금'],
  ['Profit', '盈利', '獲利', '盈利', '利益', '수익'],
  ['Loss', '虧損', '虧損', '亏损', '損失', '손실'],
  ['Win Rate', '勝率', '勝率', '胜率', '勝率', '승률'],
  ['Break Even', '保本', '保本', '保本', '建値', '본절'],

  // --- order entry ---
  ['Place Order', '落單', '下單', '下单', '注文する', '주문 실행'],
  ['Order Type', '訂單類型', '委託類型', '订单类型', '注文タイプ', '주문 유형'],
  ['Market', '市價', '市價', '市价', '成行', '시장가'],
  ['Limit', '限價', '限價', '限价', '指値', '지정가'],
  ['Stop Market', '止蝕市價', '停損市價', '止损市价', '逆指値成行', '스톱 시장가'],
  ['Stop Limit', '止蝕限價', '停損限價', '止损限价', '逆指値指値', '스톱 지정가'],
  ['Scale', '分段掛單', '分批委託', '分段挂单', '分割注文', '분할 주문'],
  ['Reduce Only', '只減倉', '僅減倉', '只减仓', 'リデュースオンリー', '리듀스 온리'],
  ['Post Only', '只掛單', '僅掛單', '只挂单', 'ポストオンリー', '포스트 온리'],
  ['Time in Force', '訂單有效期', '委託有效期', '订单有效期', '執行条件', '주문 유효 기간'],
  ['Good Til Cancelled', '取消前有效', '取消前有效', '取消前有效', 'キャンセルまで有効', '취소 시까지 유효'],
  ['Immediate or Cancel', '立即成交或取消', '立即成交或取消', '立即成交或取消', '即時約定または取消', '즉시 체결 후 잔량 취소'],
  ['Fill or Kill', '全部成交或取消', '全部成交或取消', '全部成交或取消', '全量約定または取消', '전량 체결 또는 취소'],
  ['Take Profit', '止盈', '停利', '止盈', '利確', '익절'],
  ['Stop Loss', '止蝕', '停損', '止损', '損切り', '손절'],
  ['TP/SL', '止盈/止蝕', '停利/停損', '止盈/止损', '利確/損切り', '익절/손절'],
  ['Slippage', '滑價', '滑價', '滑点', 'スリッページ', '슬리피지'],
  ['Max Slippage', '最大滑價', '最大滑價', '最大滑点', '最大スリッページ', '최대 슬리피지'],
  ['Buy', '買入', '買進', '买入', '買い', '매수'],
  ['Sell', '賣出', '賣出', '卖出', '売り', '매도'],
  ['Buy / Long', '買入 / 做多', '買進 / 做多', '买入 / 多头', '買い / ロング', '매수 / 롱'],
  ['Sell / Short', '賣出 / 做空', '賣出 / 放空', '卖出 / 空头', '売り / ショート', '매도 / 숏'],
  ['Buy / Go Long', '買入 / 做多', '買進 / 做多', '买入 / 做多', '買いエントリー', '매수 진입'],
  ['Sell / Go Short', '賣出 / 做空', '賣出 / 放空', '卖出 / 做空', '売りエントリー', '매도 진입'],
  ['Long Side', '多頭', '多頭', '多头', 'ロング側', '롱 포지션'],
  ['Short Side', '空頭', '空頭', '空头', 'ショート側', '숏 포지션'],
  ['Long', '做多', '做多', '做多', 'ロング', '롱'],
  ['Short', '做空', '放空', '做空', 'ショート', '숏'],
  ['Open Position', '開倉', '開倉', '开仓', '新規建玉', '포지션 진입'],
  ['Close Position', '平倉', '平倉', '平仓', '決済', '포지션 종료'],
  ['Close All', '全部平倉', '全部平倉', '全部平仓', '全決済', '전체 종료'],
  ['Close Long', '平多', '平多', '平多', 'ロング決済', '롱 종료'],
  ['Close Short', '平空', '平空', '平空', 'ショート決済', '숏 종료'],
  ['Cancel', '取消', '取消', '取消', 'キャンセル', '취소'],
  ['Cancel All', '全部取消', '全部取消', '全部取消', '全キャンセル', '전체 취소'],
  ['Confirm', '確認', '確認', '确认', '確認', '확인'],
  ['Submit', '提交', '送出', '提交', '送信', '제출'],
  ['Size', '數量', '數量', '数量', '数量', '수량'],
  ['Quantity', '數量', '數量', '数量', '数量', '수량'],
  ['Position Size', '持倉數量', '持倉數量', '持仓数量', '建玉数量', '포지션 수량'],
  ['Order Size', '落單數量', '下單數量', '下单数量', '注文数量', '주문 수량'],
  ['Order Value', '訂單價值', '委託價值', '订单价值', '注文金額', '주문 금액'],
  ['Notional', '名義價值', '名目價值', '名义价值', '想定元本', '명목 가치'],
  ['Entry', '入場', '進場', '入场', 'エントリー', '진입'],
  ['Exit', '離場', '出場', '离场', '決済', '청산'],
  ['Risk', '風險', '風險', '风险', 'リスク', '리스크'],
  ['Reward', '回報', '報酬', '回报', 'リワード', '리워드'],
  ['Risk/Reward', '風險回報比', '風險報酬比', '风险回报比', 'リスクリワード', '손익비'],

  // --- tables & status ---
  ['Positions', '持倉', '持倉', '持仓', 'ポジション', '포지션'],
  ['Position', '持倉', '持倉', '持仓', 'ポジション', '포지션'],
  ['Orders', '訂單', '委託', '订单', '注文', '주문'],
  ['Open Orders', '未成交訂單', '未成交委託', '未成交订单', '未約定注文', '미체결 주문'],
  ['Order History', '訂單記錄', '委託紀錄', '订单记录', '注文履歴', '주문 내역'],
  ['Trade History', '成交記錄', '成交紀錄', '成交记录', '約定履歴', '체결 내역'],
  ['Funding History', '資金費率記錄', '資金費率紀錄', '资金费率记录', '資金調達履歴', '펀딩비 내역'],
  ['Activity History', '歷史記錄', '歷史紀錄', '历史记录', '取引履歴一覧', '활동 내역'],
  ['History', '記錄', '紀錄', '记录', '履歴', '내역'],
  ['Order Book', '掛單簿', '委託簿', '订单簿', '板情報', '호가창'],
  ['Recent Trades', '最近成交', '最近成交', '最近成交', '最新約定', '최근 체결'],
  ['Trades', '成交', '成交', '成交', '約定', '체결'],
  ['Depth', '深度', '深度', '深度', '板の厚み', '호가 깊이'],
  ['Chart', '圖表', '圖表', '图表', 'チャート', '차트'],
  ['Side', '方向', '方向', '方向', '売買', '방향'],
  ['Status', '狀態', '狀態', '状态', 'ステータス', '상태'],
  ['Filled', '已成交', '已成交', '已成交', '約定済み', '체결 완료'],
  ['Partially Filled', '部分成交', '部分成交', '部分成交', '一部約定', '부분 체결'],
  ['Pending', '待處理', '等待中', '待处理', '保留中', '대기 중'],
  ['Rejected', '已拒絕', '已拒絕', '已拒绝', '拒否済み', '거부됨'],
  ['Cancelled', '已取消', '已取消', '已取消', 'キャンセル済み', '취소됨'],
  ['Expired', '已過期', '已過期', '已过期', '期限切れ', '만료됨'],
  ['Time', '時間', '時間', '时间', '時刻', '시간'],
  ['Date', '日期', '日期', '日期', '日付', '날짜'],
  ['Actions', '操作', '操作', '操作', '操作', '작업'],
  ['Amount', '金額', '金額', '金额', '数量・金額', '금액'],
  ['Total', '總計', '總計', '合计', '合計', '합계'],
  ['Average', '平均', '平均', '平均', '平均', '평균'],
  ['Value', '價值', '價值', '价值', '評価額', '가치'],
  ['Cost', '成本', '成本', '成本', 'コスト', '비용'],
  ['Available', '可用', '可用', '可用', '利用可能', '사용 가능'],
  ['Used', '已用', '已用', '已用', '使用中', '사용 중'],
  ['No data', '暫無數據', '暫無資料', '暂无数据', 'データなし', '데이터 없음'],
  ['No open positions', '沒有持倉', '沒有持倉', '没有持仓', '保有ポジションはありません', '보유 포지션 없음'],
  ['No open orders', '沒有未成交訂單', '沒有未成交委託', '没有未成交订单', '未約定注文はありません', '미체결 주문 없음'],
  ['Loading...', '載入中...', '載入中...', '加载中...', '読み込み中...', '로딩 중...'],

  // --- market data ---
  ['Funding Rate', '資金費率', '資金費率', '资金费率', '資金調達率', '펀딩비'],
  ['Next Funding', '下次資金費率', '下次資金費率', '下次资金费率', '次回資金調達', '다음 펀딩'],
  ['Funding', '資金費用', '資金費用', '资金费用', '資金調達', '펀딩'],
  ['Funding Payment', '資金費用收付', '資金費用收付', '资金费用收付', '資金調達料', '펀딩 정산'],
  ['Open Interest', '未平倉量', '未平倉量', '未平仓量', '未決済建玉', '미결제 약정'],
  ['Open Interest Contracts', '未平倉合約', '未平倉合約', '未平仓合约', '未決済建玉数', '미결제 약정 수'],
  ['Ratio', '比例', '比例', '比例', '比率', '비율'],
  ['Contract', '合約', '合約', '合约', 'コントラクト', '계약'],
  ['Volume', '成交量', '成交量', '成交量', '出来高', '거래량'],
  ['24h Volume', '24小時成交量', '24小時成交量', '24小时成交量', '24時間出来高', '24시간 거래량'],
  ['24h High', '24小時最高', '24小時最高', '24小时最高', '24時間高値', '24시간 고가'],
  ['24h Low', '24小時最低', '24小時最低', '24小时最低', '24時間安値', '24시간 저가'],
  ['24h Change', '24小時升跌', '24小時漲跌', '24小时涨跌', '24時間変動率', '24시간 변동'],
  ['Markets', '市場', '市場', '市场', 'マーケット', '마켓'],
  ['Perpetual', '永續合約', '永續合約', '永续合约', '無期限先物', '무기한 선물'],
  ['Perpetuals', '永續合約', '永續合約', '永续合约', '無期限先物', '무기한 선물'],
  ['Futures', '期貨', '期貨', '期货', '先物', '선물'],
  ['Contract Specs', '合約規格', '合約規格', '合约规格', 'コントラクト仕様', '계약 사양'],
  ['Base Asset', '基礎資產', '基礎資產', '基础资产', '基準資産', '기초 자산'],
  ['Quote Asset', '計價資產', '計價資產', '计价资产', '決済資産', '결제 자산'],
  ['Insurance Fund', '保險基金', '保險基金', '保险基金', '保険基金', '보험 기금'],
  ['Auto-Deleveraging', '自動減倉 (ADL)', '自動減倉 (ADL)', '自动减仓 (ADL)', '自動デレバレッジ (ADL)', '자동 디레버리징 (ADL)'],
  ['Liquidation', '強制平倉', '強制平倉', '强制平仓', '強制清算', '강제 청산'],
  ['Liquidated', '已被強平', '已被強平', '已被强平', '清算済み', '청산됨'],

  // --- fees ---
  ['Fees', '手續費', '手續費', '手续费', '手数料', '수수료'],
  ['Fee', '手續費', '手續費', '手续费', '手数料', '수수료'],
  ['Taker Fee', '吃單手續費', '吃單手續費', '吃单手续费', 'テイカー手数料', '테이커 수수료'],
  ['Maker Fee', '掛單手續費', '掛單手續費', '挂单手续费', 'メイカー手数料', '메이커 수수료'],
  ['Taker', '吃單', '吃單', '吃单', 'テイカー', '테이커'],
  ['Maker', '掛單', '掛單', '挂单', 'メイカー', '메이커'],

  // --- account / wallet ---
  ['Account', '賬戶', '帳戶', '账户', '口座', '계정'],
  ['Account Value', '賬戶價值', '帳戶價值', '账户价值', '口座評価額', '계좌 자산'],
  ['Account Health', '賬戶健康度', '帳戶健康度', '账户健康度', '口座健全性', '계좌 건전성'],
  ['Available Balance', '可用結餘', '可用餘額', '可用余额', '利用可能残高', '사용 가능 잔고'],
  ['Get Funded', '獲取資金', '獲取資金', '获取资金', '資金調達プラン', '펀딩 받기'],
  ['Wallet', '錢包', '錢包', '钱包', 'ウォレット', '지갑'],
  ['Assets', '資產', '資產', '资产', '資産', '자산'],
  ['Primary Account', '主賬戶', '主帳戶', '主账户', 'メイン口座', '메인 계좌'],
  ['Funded Account', '資助賬戶', '資助帳戶', '资助账户', 'ファンデッド口座', '펀디드 계좌'],
  ['Balance', '結餘', '餘額', '余额', '残高', '잔고'],
  ['Equity', '淨值', '淨值', '净值', '純資産', '순자산'],
  ['Portfolio', '投資組合', '投資組合', '投资组合', 'ポートフォリオ', '포트폴리오'],
  ['Deposit', '存款', '存款', '存款', '入金', '입금'],
  ['Withdraw', '提款', '提款', '提现', '出金', '출금'],
  ['Transfer', '轉賬', '轉帳', '转账', '振替', '이체'],
  ['Connect Wallet', '連接錢包', '連接錢包', '连接钱包', 'ウォレット接続', '지갑 연결'],
  ['Disconnect', '斷開連接', '中斷連線', '断开连接', '接続解除', '연결 해제'],
  ['Log In', '登入', '登入', '登录', 'ログイン', '로그인'],
  ['Sign Up', '註冊', '註冊', '注册', '新規登録', '회원가입'],

  // --- prop / evaluation ---
  ['Evaluation', '評估', '評估', '评估', '評価チャレンジ', '평가'],
  ['Challenge', '挑戰', '挑戰', '挑战', 'チャレンジ', '챌린지'],
  ['Profit Target', '盈利目標', '獲利目標', '盈利目标', '利益目標', '수익 목표'],
  ['Drawdown', '回撤', '回撤', '回撤', 'ドローダウン', '드로다운'],
  ['Max Drawdown', '最大回撤', '最大回撤', '最大回撤', '最大ドローダウン', '최대 드로다운'],
  ['Trailing Drawdown', '追蹤回撤', '移動回撤', '追踪回撤', 'トレーリングドローダウン', '트레일링 드로다운'],
  ['Daily Loss Limit', '每日虧損限額', '每日虧損上限', '每日亏损限额', '日次損失上限', '일일 손실 한도'],
  ['Payout', '出金', '出金', '出金', '出金申請', '출금 정산'],
  ['Profit Split', '利潤分成', '獲利分潤', '利润分成', '利益配分', '수익 배분'],

  // --- navigation & general ---
  ['Trade', '交易', '交易', '交易', 'トレード', '거래'],
  ['Overview', '概覽', '概覽', '概览', '概要', '개요'],
  ['Leaderboard', '排行榜', '排行榜', '排行榜', 'ランキング', '리더보드'],
  ['Rewards', '獎勵', '獎勵', '奖励', 'リワード', '리워드'],
  ['Points', '積分', '積分', '积分', 'ポイント', '포인트'],
  ['Referral', '推薦', '推薦', '推荐', '紹介', '추천'],
  ['Referrals', '推薦', '推薦', '推荐', '紹介プログラム', '추천 프로그램'],
  ['Settings', '設定', '設定', '设置', '設定', '설정'],
  ['Language', '語言', '語言', '语言', '言語', '언어'],
  ['Theme', '主題', '主題', '主题', 'テーマ', '테마'],
  ['Notifications', '通知', '通知', '通知', '通知', '알림'],
  ['Help', '幫助', '說明', '帮助', 'ヘルプ', '도움말'],
  ['Support', '客戶支援', '客服支援', '客户支持', 'サポート', '고객 지원'],
  ['Docs', '文檔', '文件', '文档', 'ドキュメント', '문서'],
  ['Learn More', '了解更多', '瞭解更多', '了解更多', '詳しく見る', '더 알아보기'],
  ['Terms of Service', '服務條款', '服務條款', '服务条款', '利用規約', '서비스 약관'],
  ['Privacy Policy', '私隱政策', '隱私權政策', '隐私政策', 'プライバシーポリシー', '개인정보 처리방침'],
  ['Copy', '複製', '複製', '复制', 'コピー', '복사'],
  ['Copied', '已複製', '已複製', '已复制', 'コピー済み', '복사됨'],
  ['Save', '儲存', '儲存', '保存', '保存', '저장'],
  ['Back', '返回', '返回', '返回', '戻る', '뒤로'],
  ['Next', '下一步', '下一步', '下一步', '次へ', '다음'],
  ['Done', '完成', '完成', '完成', '完了', '완료'],
  ['Error', '錯誤', '錯誤', '错误', 'エラー', '오류'],
  ['Success', '成功', '成功', '成功', '成功', '성공'],

  // --- checkout ---
  ['Checkout', '結帳', '結帳', '结账', 'チェックアウト', '결제'],
  ['Promo Code', '優惠碼', '優惠碼', '优惠码', 'プロモコード', '프로모션 코드'],
  ['Coupon Code', '優惠碼', '優惠碼', '优惠码', 'クーポンコード', '쿠폰 코드'],
  ['Referral Code', '推薦碼', '推薦碼', '推荐码', '紹介コード', '추천 코드'],
  ['Apply', '套用', '套用', '应用', '適用', '적용'],
  ['Discount', '折扣', '折扣', '折扣', '割引', '할인'],
  ['Subtotal', '小計', '小計', '小计', '小計', '소계'],
  ['Pay', '付款', '付款', '支付', '支払う', '결제하기'],
];

export const GLOSSARY_LOCALES = Object.freeze(['zh-HK', 'zh-TW', 'zh-CN', 'ja', 'ko']);
const LOCALE_INDEX = { 'zh-HK': 1, 'zh-TW': 2, 'zh-CN': 3, ja: 4, ko: 5 };

/** Canonical lookup key: collapse whitespace, unify ellipsis/quotes, lowercase. */
export function normalizeKey(text) {
  return String(text)
    .replace(/\u2026/g, '...')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function buildGlossary(rows) {
  const entries = {};
  const seenEn = new Set();
  const lookups = { 'zh-HK': new Map(), 'zh-TW': new Map(), 'zh-CN': new Map(), ja: new Map(), ko: new Map() };
  for (const row of rows) {
    const en = row[0];
    if (row.length !== 6 || row.some((c) => typeof c !== 'string' || !c)) {
      throw new Error(`Glossary row malformed: ${JSON.stringify(row)}`);
    }
    const enKey = normalizeKey(en);
    if (seenEn.has(enKey)) throw new Error(`Duplicate glossary key: ${en}`);
    seenEn.add(enKey);
    const cnKey = normalizeKey(row[3]);
    for (const loc of GLOSSARY_LOCALES) {
      const targetVal = row[LOCALE_INDEX[loc]];
      lookups[loc].set(enKey, targetVal);
      if (cnKey && cnKey !== enKey && !lookups[loc].has(cnKey)) {
        lookups[loc].set(cnKey, targetVal);
      }
    }
    entries[en] = { 'zh-HK': row[1], 'zh-TW': row[2], 'zh-CN': row[3], ja: row[4], ko: row[5] };
  }
  return { entries, lookups };
}

const BUILT = buildGlossary(ROWS);

/** { 'Cross Margin': { 'zh-HK': ..., 'zh-TW': ..., 'zh-CN': ..., ja: ..., ko: ... }, ... } */
export const GLOSSARY = Object.freeze(BUILT.entries);
export const GLOSSARY_SIZE = ROWS.length;

/** Direct dual-source glossary lookup (matches English OR Simplified Chinese). Returns translated string or null. */
export function lookupTerm(text, locale) {
  const map = BUILT.lookups[locale];
  if (!map) return null;
  const k = normalizeKey(text);
  let hit = map.get(k);
  if (hit === undefined && k.includes('/')) {
    hit = map.get(k.replace(/\s*\/\s*/g, '/')) ?? map.get(k.replace(/\s*\/\s*/g, ' / '));
  }
  return hit === undefined ? null : hit;
}

// Curated Simplified-only -> Traditional Chinese character map for Vest trading & UI fallback conversion.
// Stored as explicit space-separated "sc:tc" tokens to guarantee exact 1:1 pairing.
// Contains strictly Simplified-only characters so existing Traditional Chinese and ASCII/tickers stay untouched.
const SC_TO_TC_TOKENS =
  '万:萬 与:與 专:專 业:業 东:東 丝:絲 两:兩 严:嚴 丧:喪 个:個 临:臨 为:為 举:舉 义:義 乐:樂 习:習 乡:鄉 书:書 ' +
  '买:買 乱:亂 争:爭 亏:虧 亚:亞 产:產 亲:親 亿:億 仅:僅 从:從 仓:倉 仪:儀 们:們 价:價 众:衆 优:優 会:會 伟:偉 ' +
  '传:傳 伤:傷 伦:倫 伪:偽 体:體 佣:傭 侧:側 侦:偵 储:儲 兑:兌 党:黨 关:關 兴:興 养:養 册:冊 写:寫 军:軍 农:農 ' +
  '冲:衝 决:決 况:況 冻:凍 净:淨 减:減 凤:鳳 凭:憑 击:擊 划:劃 则:則 刚:剛 创:創 删:刪 别:別 剂:劑 剑:劍 剧:劇 ' +
  '劝:勸 办:辦 务:務 励:勵 劲:勁 劳:勞 势:勢 勋:勳 匀:勻 区:區 医:醫 华:華 协:協 单:單 卖:賣 卫:衛 却:卻 厂:廠 ' +
  '厅:廳 历:歷 厉:厲 压:壓 厌:厭 参:參 双:雙 发:發 变:變 叠:疊 号:號 听:聽 启:啟 员:員 响:響 团:團 园:園 围:圍 ' +
  '国:國 图:圖 圆:圓 圣:聖 场:場 坏:壞 块:塊 坚:堅 坛:壇 坠:墜 垫:墊 报:報 执:執 扩:擴 扫:掃 扬:揚 扰:擾 护:護 ' +
  '担:擔 拟:擬 拥:擁 拦:攔 拨:撥 择:擇 挂:掛 挡:擋 挤:擠 挥:揮 损:損 换:換 据:據 携:攜 摄:攝 摆:擺 摇:搖 摊:攤 ' +
  '摘:摘 撑:撐 撤:撤 敌:敵 数:數 断:斷 无:無 时:時 显:顯 晓:曉 暂:暫 畅:暢 机:機 杂:雜 权:權 极:極 构:構 标:標 ' +
  '栏:欄 树:樹 样:樣 档:檔 桥:橋 检:檢 杠:槓 欢:歡 欧:歐 岁:歲 归:歸 残:殘 杀:殺 毁:毀 毕:畢 气:氣 汇:匯 汉:漢 ' +
  '没:沒 泽:澤 洁:潔 浅:淺 测:測 济:濟 浏:瀏 浓:濃 涨:漲 润:潤 渐:漸 温:溫 湾:灣 湿:濕 滚:滾 满:滿 滤:濾 滥:濫 ' +
  '灭:滅 灯:燈 灵:靈 灾:災 炉:爐 点:點 炼:煉 热:熱 爱:愛 爷:爺 独:獨 狭:狹 献:獻 环:環 现:現 电:電 画:畫 留:留 ' +
  '疗:療 监:監 盖:蓋 盗:盜 盘:盤 矿:礦 码:碼 研:研 砖:磚 确:確 碍:礙 礼:禮 祸:禍 离:離 种:種 积:積 称:稱 税:稅 ' +
  '稳:穩 穷:窮 窃:竊 竞:競 笔:筆 筛:篩 筹:籌 签:簽 简:簡 篮:籃 类:類 粮:糧 紧:緊 纠:糾 红:紅 约:約 级:級 纪:紀 ' +
  '纯:純 纲:綱 纳:納 纵:縱 纷:紛 纸:紙 线:線 练:練 组:組 细:細 织:織 终:終 经:經 绑:綁 结:結 绕:繞 绘:繪 给:給 ' +
  '络:絡 绝:絕 统:統 继:繼 绩:績 绪:緒 续:續 维:維 综:綜 绿:綠 缓:緩 编:編 缘:緣 缩:縮 缴:繳 网:網 罗:羅 罚:罰 ' +
  '罢:罷 职:職 联:聯 聪:聰 胜:勝 脱:脫 脏:臟 脑:腦 腾:騰 旧:舊 航:航 舰:艦 舱:艙 艰:艱 艺:藝 节:節 营:營 获:獲 ' +
  '蓝:藍 藏:藏 虑:慮 虽:雖 蚀:蝕 补:補 装:裝 观:觀 规:規 视:視 览:覽 觉:覺 触:觸 誉:譽 计:計 订:訂 认:認 讨:討 ' +
  '让:讓 训:訓 议:議 讯:訊 记:記 讲:講 许:許 论:論 设:設 访:訪 证:證 评:評 识:識 诉:訴 词:詞 译:譯 试:試 诚:誠 ' +
  '话:話 询:詢 该:該 详:詳 语:語 误:誤 诱:誘 说:說 请:請 诸:諸 诺:諾 读:讀 课:課 谁:誰 调:調 谅:諒 谈:談 谢:謝 ' +
  '谨:謹 谱:譜 贝:貝 贞:貞 负:負 贡:貢 财:財 责:責 贤:賢 败:敗 账:賬 货:貨 质:質 贪:貪 贫:貧 贬:貶 购:購 贯:貫 ' +
  '贴:貼 贵:貴 贷:貸 贸:貿 费:費 贺:賀 资:資 赋:賦 赏:賞 赐:賜 赔:賠 赖:賴 赚:賺 赛:賽 赞:贊 赠:贈 赢:贏 赶:趕 ' +
  '趋:趨 跃:躍 踪:蹤 车:車 轨:軌 转:轉 轮:輪 软:軟 轻:輕 载:載 较:較 辅:輔 辉:輝 辑:輯 输:輸 辖:轄 辞:辭 辩:辯 ' +
  '边:邊 达:達 迁:遷 过:過 迈:邁 运:運 还:還 这:這 进:進 远:遠 违:違 连:連 迟:遲 适:適 选:選 逊:遜 递:遞 遗:遺 ' +
  '遥:遙 逻:邏 邮:郵 邻:鄰 释:釋 针:針 钞:鈔 钟:鍾 钢:鋼 钥:鑰 钮:鈕 钱:錢 钻:鑽 铁:鐵 铜:銅 银:銀 链:鏈 销:銷 ' +
  '锁:鎖 错:錯 键:鍵 镇:鎮 镜:鏡 长:長 门:門 闪:閃 闭:閉 问:問 闯:闖 闲:閒 间:間 闸:閘 闹:鬧 闻:聞 阀:閥 阁:閣 ' +
  '阅:閱 阔:闊 队:隊 阳:陽 阴:陰 阵:陣 阶:階 际:際 陆:陸 险:險 随:隨 隐:隱 难:難 雾:霧 静:靜 韦:韋 韧:韌 韩:韓 ' +
  '韵:韻 页:頁 顶:頂 项:項 顺:順 须:須 顾:顧 顿:頓 颁:頒 预:預 领:領 频:頻 颗:顆 题:題 额:額 颜:顏 愿:願 颠:顛 ' +
  '风:風 飘:飄 飞:飛 饮:飲 饰:飾 饱:飽 馆:館 马:馬 驱:驅 验:驗 骑:騎 骗:騙 骤:驟 鱼:魚 鲜:鮮 鸣:鳴 鹰:鷹 麦:麥 ' +
  '黄:黃 齐:齊 齿:齒 龄:齡 龙:龍 龟:龜 开:開 户:戶 强:強 处:處 异:異 备:備 宝:寶 宽:寬 币:幣 弃:棄 战:戰 帮:幫 ' +
  '带:帶 弹:彈 归:歸 录:錄 滞:滯 签:簽 缴:繳 奖:獎 审:審 实:實 馈:饋 赎:贖 荐:薦 虚:虛 够:夠 滞:滯 废:廢 应:應 ' +
  '将:將 对:對 当:當 来:來 动:動 声:聲 头:頭 态:態 状:狀 偿:償 层:層';

const SC_TO_TC_MAP = new Map();
for (const token of SC_TO_TC_TOKENS.split(/\s+/)) {
  if (!token) continue;
  const [sc, tc] = token.split(':');
  if (sc && tc && sc !== tc && !SC_TO_TC_MAP.has(sc)) {
    SC_TO_TC_MAP.set(sc, tc);
  }
}

const SC_TO_TC_PHRASES_HK = [
  ['杠杆', '槓桿'],
  ['余额', '餘額'],
  ['账户', '賬戶'],
  ['帐户', '賬戶'],
  ['止损', '止蝕'],
  ['记录', '記錄'],
  ['复制', '複製'],
  ['恢复', '恢復'],
  ['重复', '重複'],
  ['联系', '聯繫'],
  ['标准', '標準'],
];

const SC_TO_TC_PHRASES_TW = [
  ['杠杆', '槓桿'],
  ['余额', '餘額'],
  ['账户', '帳戶'],
  ['帐户', '帳戶'],
  ['止损', '停損'],
  ['记录', '紀錄'],
  ['复制', '複製'],
  ['恢复', '恢復'],
  ['重复', '重複'],
  ['联系', '聯繫'],
  ['标准', '標準'],
];

/**
 * Lightweight curated Simplified-to-Traditional trading character converter.
 * Preserves ASCII, numbers, symbols, tickers, and already-Traditional text untouched.
 */
export function convertSimplifiedToTraditional(str, locale = 'zh-HK') {
  if (typeof str !== 'string' || !str) return '';
  if (!/[\u4e00-\u9fff]/.test(str)) return str;
  const phrases = locale === 'zh-TW' ? SC_TO_TC_PHRASES_TW : SC_TO_TC_PHRASES_HK;
  let working = str;
  for (const [scPhrase, tcPhrase] of phrases) {
    if (working.includes(scPhrase)) {
      working = working.split(scPhrase).join(tcPhrase);
    }
  }
  let out = '';
  let changed = working !== str;
  for (const ch of working) {
    if (locale === 'zh-TW' && ch === '账') {
      out += '帳';
      changed = true;
      continue;
    }
    const mapped = SC_TO_TC_MAP.get(ch);
    if (mapped) {
      out += mapped;
      changed = true;
    } else {
      out += ch;
    }
  }
  return changed ? out : str;
}

const NUMERIC_LIKE = /^[\s\d.,:%+\-\u2212\u2013\u2014$\u20AC\u00A3\u00A5/()x\u00D7@#~<>=*]*$/;
const TICKER_LIKE = /^[A-Z0-9]{1,12}(?:[-_/][A-Z0-9]{1,12})*$/;

/** True for strings that are only numbers / prices / percentages / punctuation. */
export function isNumericLike(text) {
  return NUMERIC_LIKE.test(text);
}

/** True for ticker-ish tokens: BTC, BTC-PERP, NDX-USD-PERP, GC-PERP, USDC. */
export function isTickerLike(text) {
  const s = String(text).trim();
  if (!TICKER_LIKE.test(s)) return false;
  return /[-_/\d]/.test(s) || s.length <= 5 || /PERP$/.test(s);
}

/**
 * Translate one UI string for a locale (supports BOTH English and Simplified Chinese sources).
 * Returns the translated string, or null when the string must be left untouched (English locale,
 * numeric/price text, unknown non-SC strings, ticker symbols without a glossary entry).
 * Handles: surrounding whitespace, trailing ':', trailing "(...)" suffix, and curated SC->TC fallback.
 */
export function translateUiString(text, locale) {
  if (locale === 'en' || !BUILT.lookups[locale]) return null;
  if (typeof text !== 'string') return null;
  const lead = text.match(/^\s*/)[0];
  const trail = text.match(/\s*$/)[0];
  const core = text.trim();
  if (!core || isNumericLike(core)) return null;

  let body = core;
  let colon = '';
  const colonMatch = body.match(/\s*([:\uFF1A])$/);
  if (colonMatch) {
    colon = colonMatch[1];
    body = body.slice(0, colonMatch.index);
  }
  let hit = lookupTerm(body, locale);
  let suffix = '';
  if (hit === null) {
    const paren = body.match(/^(.*?\S)(\s*\([^()]*\))$/);
    if (paren) {
      const head = lookupTerm(paren[1], locale);
      if (head !== null) {
        hit = head;
        suffix = paren[2];
      }
    }
  }
  if (hit === null && (locale === 'zh-HK' || locale === 'zh-TW') && /[\u4e00-\u9fff]/.test(body)) {
    const converted = convertSimplifiedToTraditional(body, locale);
    if (converted !== body) {
      hit = converted;
    }
  }
  if (hit === null) return null; // includes bare tickers & unknown English: never translated
  return lead + hit + suffix + colon + trail;
}
