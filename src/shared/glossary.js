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
  ['Liq. Price', '強平價', '強平價', '强平价', '清算価格', '청산가'],
  ['Liquidation Price', '強制平倉價', '強制平倉價', '强制平仓价', '強制清算価格', '강제 청산 가격'],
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
  ['Buy / Long', '買入 / 做多', '買進 / 做多', '买入 / 做多', '買い / ロング', '매수 / 롱'],
  ['Sell / Short', '賣出 / 做空', '賣出 / 放空', '卖出 / 做空', '売り / ショート', '매도 / 숏'],
  ['Long', '做多', '做多', '做多', 'ロング', '롱'],
  ['Short', '做空', '放空', '做空', 'ショート', '숏'],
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
  ['Open Interest', '未平倉合約', '未平倉量', '未平仓合约', '未決済建玉', '미결제 약정'],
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
  const lookups = { 'zh-HK': new Map(), 'zh-TW': new Map(), 'zh-CN': new Map(), ja: new Map(), ko: new Map() };
  for (const row of rows) {
    const en = row[0];
    if (row.length !== 6 || row.some((c) => typeof c !== 'string' || !c)) {
      throw new Error(`Glossary row malformed: ${JSON.stringify(row)}`);
    }
    const key = normalizeKey(en);
    for (const loc of GLOSSARY_LOCALES) {
      if (lookups[loc].has(key)) throw new Error(`Duplicate glossary key: ${en}`);
      lookups[loc].set(key, row[LOCALE_INDEX[loc]]);
    }
    entries[en] = { 'zh-HK': row[1], 'zh-TW': row[2], 'zh-CN': row[3], ja: row[4], ko: row[5] };
  }
  return { entries, lookups };
}

const BUILT = buildGlossary(ROWS);

/** { 'Cross Margin': { 'zh-HK': ..., 'zh-TW': ..., 'zh-CN': ..., ja: ..., ko: ... }, ... } */
export const GLOSSARY = Object.freeze(BUILT.entries);
export const GLOSSARY_SIZE = ROWS.length;

/** Direct glossary lookup. Returns translated string or null. English -> null. */
export function lookupTerm(text, locale) {
  const map = BUILT.lookups[locale];
  if (!map) return null;
  const hit = map.get(normalizeKey(text));
  return hit === undefined ? null : hit;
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
 * Translate one UI string for a locale. Returns the translated string, or null
 * when the string must be left untouched (English locale, numeric/price text,
 * unknown strings, ticker symbols without a glossary entry).
 * Handles: surrounding whitespace, trailing ':' and a trailing "(...)" suffix.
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
  if (hit === null) return null; // includes bare tickers: never translated
  return lead + hit + suffix + colon + trail;
}
