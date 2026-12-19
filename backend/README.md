# 第四法人 backend（v139，2026-12-15 更新）

- Worker：`fourth-api` → https://fourth-api.leekgame.workers.dev（`/health` 健康檢查）
- D1：`fourth-institution`（ENAM 區，台灣每趟約 0.4–0.5 秒；未動第一版 leek-api/leek-game）
- 部署：`python3 backend/deploy.py`（將 frontend/engine.js 拼接進 Worker 後上傳，前後端同一套引擎）；schema：`backend/schema.sql`（Worker 啟動亦有 migration，新增欄位/表以 IF NOT EXISTS 與欄位檢查執行，不刪表不清資產）

## 資料表

stocks（2,362 檔真實台股代號/名稱/產業/基準價，興櫃 364）、users（備用碼 SHA-256 雜湊、名字 UNIQUE、avatar/avatar_frame/card_bg/custom_title/title_ach）、user_assets（cash/coins/peak_cash/xp）、market_sessions（後端種子、狀態 READY/PLAYING/SETTLING/SETTLED/CLOSED、result_json；唯一索引一人同時一場）、orders（idem_key UNIQUE 防重複）、trades（qty REAL 支援虛擬幣小數）、asset_ledger（資產/法人幣帳本）、player_records（模式獨立最佳、best_*_profit、winrate_day、land_count、plays/wins、tier_level）、presence（在線去重）、feedback、user_achievements、user_items、seed_pool（期貨預發種子）、lands（1000 地塊、building_type、version 原子搶地、force_cooldown_until 強制收購 5 小時冷卻（2026-12-20 由 24 小時縮短）；強制收購當前地價 5 倍、成交後地價更新可連續每次再 5 倍；每人持有上限 100 地塊（2026-12-20 由 50 提高）；地產分四級定價（2026-12-16）：京級 32 塊（24 地標 1.2–8 京＋信義核心 2.07–2.94 京）、兆級 225 塊（市府商圈 51.58–69.59 兆、信義精華 12.62–17.58 兆、大安精華 16.59–23.27 兆、南港核心 4.1–5.9 兆、內湖科技園區 1.64–2.36 兆）、億級 335 塊（信義南段/南港精華/南港南段/信義外圍/內湖精華約 41.27–99.69 億、文山門戶 2.05–2.95 億）、千萬級 408 塊（邊陲/松山外圍/南港門戶/汐止/深坑/文山精華 2,500–6,500 萬）；同地段 ±18%，地圖標籤與資訊卡顯示等級。未售地塊同步新價、已購保留購入價（強制收購仍以當前地價 5 倍計）；地標租金改價格 0.00015%/日（台北101 約 1,200 億/日），目錄指紋逐塊雜湊、未售地價由 ensureLands 同步）、land_pending（賣家收款）、auth_attempts（登入/註冊 IP 限流）。

## 權威模型

- 本機交易、結算回傳驗證：開場後端發種子＋股票＋起始資產，前端本機生成 K 線即時買賣（不打後端）；結算送整場交易紀錄，後端以種子重算每筆價格/手續費/稅/損益/強制賣出，通過才寫 trades/orders/帳本、更新資產/排行榜/成就/法人幣/經驗；不通過回 422 不入帳、場次維持 PLAYING。
- 結算冪等：PLAYING→SETTLING 原子搶占，SETTLED 重送回同結果不重複加款/發幣；結算前 close 被拒，返回主頁才 CLOSED。
- 現金低於 50 萬重置 100 萬、結算法人幣（每 10 根 1 幣上限 12、未滿 10 根不發）與經驗（20+報酬率%×5）皆後端發放寫帳本。
- 商店原子扣幣（coins>=price）、自訂稱號每次換新扣 2000（同稱號不扣、先驗證再扣幣）；地產買賣 version 原子搶地、租金以舊 last_rent_at 原子搶領、售款 DELETE RETURNING 原子領取；交易場進行中買地/建造回 409。
- 安全：頭像白名單（png/jpeg/webp/gif base64 或短 emoji）＋前端跳脫防 Stored XSS；名字/自訂稱號拒絕 `<>&"'`、控制與零寬/方向字元；登入/註冊 IP 限流（10 分鐘 30 次）；備用碼以 crypto.getRandomValues 生成；意見反饋每日上限 20 則；地標購買/強制收購回 403、未掛牌僅可 5 倍強制收購、冷卻中或達持有上限 100 回 409。
- 在線去重：presence 以 identity 為主鍵（已登入 u:<user_id>、遊客 v:<visitor_id>），3 分鐘心跳、逾時 7 分鐘離線（Huang 2026-12-18 拍板心跳維持 3 分鐘，不改 5 分鐘）。
- 結算瘦身（2026-12-18 Huang 批准只部署後端，前端維持 v181、心跳維持 3 分鐘；維護守衛清除與心跳 5 分鐘版前端未部署，另存 backup-slim-frontend-v182-not-deployed/）：orders 停寫（表保留，冪等靠 state 原子 claim，成交以 trades 為準）；多成就合併一次法人幣更新＋一筆帳本（ref 列全部 ach id）；現金/法人幣/XP 合併一次 user_assets 更新；不再寫 settle_xp 帳本；result_json 併入結算 batch 的場次更新（場次狀態寫入 4→3 次）；移除 idx_sessions_user/idx_presence_seen 索引定義（正式 DB 部署後 DROP）。
- 已知取捨：種子在本機可見，理論上可預知走勢/零成本棄場挑場；後端驗證紀錄一致性與資產正確性。根治需後端逐根揭露行情（犧牲流暢度）或棄場冷卻/費用，待 Huang 決定。

## 規則設定

融資 6 成（自備 4 成）、年息 6.5% 按日；融券保證金 90%、借券費波段日 0.03%（當沖資券沖銷）；維持率 <130% 追繳、<120% 爆倉只賠自備款；期貨保證金大 600萬/小 100萬/微 20萬（框架在引擎 FUTURES 設定，改數字只改一處）；虛擬幣槓桿 1–50 倍（最高 50 倍，新場後端拒絕 >50）、保證金佔 1/槓桿。
事件池在共用引擎依模式分流：台股 EVENTS 30、美股 US_EVENTS 29、虛擬幣 CRYPTO_EVENTS 30、期貨 FUTURES_EVENTS 30。走勢引擎 v2（市場狀態機＋量價配合＋支撐壓力＋事件餘波）自 2026-12-18 台北 14:30 後開的場次生效，版本依 market_sessions.created_at 判斷（engVerOf），舊場次以 v1 重算，結算 claimed 與另一版相符亦接受；無 DB schema 變更。

- v192：`weekly_profit`（本週獲利榜累計，台北週一為 week_start、非挑戰賽結算 profit 加總，部署時一次性回填本週歷史結算）、`landmark_rewards`（舊制紀錄保留）、feedback 加 `kind/ref`（settle_auto 系統自動回報與 user 玩家反饋區分，同場次唯一、每日上限 5）。當沖勝率榜至少 10 場。

- 商店 v192：名字顏色 5 款（800–2,000）、冬季限定背景 8 張各 1,500（`until=2027-01-31T23:59:59+08:00`，後端擋過期購買、已買保留）；`users.name_color` 欄位。
- v193：強制收購冷卻 24→5 小時（現有冷卻一次性 -19 小時重算、marker 防重複）；地標榜首持有（v193）：7 榜各配 1 地標（資產=四四南村543、本週獲利=南山廣場58、波段報酬=南港展覽館411、當沖勝率=台北101/62、期貨報酬=松山機場261、美股報酬=饒河夜市324、地產=大安森林公園649，2026-12-20 從 24 地標隨機抽定），各榜第一名自動持有、租金（價格 0.00015%/日）歸持有人進地圖領取，每 30 分鐘節流檢查（isolate+app_meta marker）、換榜自動轉移、轉移時已累積整天租金結給舊持有人（land_pending），紀錄 landmark_transfers；不可掛牌/強制收購、不計持有上限/地產市值/地產榜，其餘 17 地標不可取得；舊周邊8塊領500取消（landmark_rewards 保留、已領不追回）。
