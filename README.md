# 第四法人 THE 4TH INSTITUTION

三大法人決定方向，第四法人決定命運。
市場有風險，第四法人更危險。

台股交易遊戲第二版（第一版《韭菜的逆襲》已暫停更新）。深色金融風（Dark Finance Gaming）、RWD 一屏不捲動、紅漲綠跌、金額萬／億／兆／京。

- 線上遊玩：https://xiaojuji0112.github.io/THE-4TH-INSTITUTION/
- 目前版本：**v139**（2026-12-15）
- 後端 API：https://fourth-api.leekgame.workers.dev（Cloudflare Worker `fourth-api` + D1 `fourth-institution`）
- 架構與玩法現況：見 [ARCHITECTURE.md](ARCHITECTURE.md)
- 後端說明：見 [backend/README.md](backend/README.md)
- 開發規範（最高優先，Huang 2026-12-15 定）：DEV_RULES.md（本機文件，未推送）
- 成就清單（188 個）：ACHIEVEMENTS.md（本機文件，未推送）
- 安全審查現況：SECURITY_AUDIT.md（本機文件，未推送）

## 玩法概覽

登入（遊客建帳號＋8 字元備用碼找回，重新整理保持登入）→ 主頁 ⇄ 排行榜／商店／地圖／成就（僅換中間內容，頂部標題與底部五導覽保留）→ 六種交易模式（獨立全螢幕）→ 結算報告 → 返回主頁。

六模式：波段（台股 2,362 檔、45 暖身＋120 日、融資融券）、當沖（54 根 5 分K、資券沖銷、收盤強制平倉）、期貨（大／小／微台、60 暖身＋60 根、每根 ±3%）、美股專區（費半 30 檔、放空無融資、匯率 33）、虛擬幣（12 檔、槓桿 1–50 倍、小數數量、美金計價）、段位挑戰賽（固定 1,000 萬、勝場晉升段位）。

其他系統：房地產地圖（1000 地塊：信義・松山・南港・內湖・大安・文山・汐止，24 地標，買地→自選建築蓋房→收租，升級 Lv.1–5，未掛牌地產可 5 倍強制收購且可連續每次再 5 倍、被強制收購後 24 小時冷卻、每人最多持有 50 地塊，地標為獎勵不開放購買）、排行榜六榜、成就 188 個、商店（頭像框／個人背景／自訂稱號，法人幣）、法人幣與經驗（結算每 10 根 K 線 1 幣、上限 12 幣；經驗 = 20 + 報酬率(%)×5）、資產歸零自動重置 100 萬並跳隨機勵志彈窗、音樂音效。

## 技術概覽

- 前端：純 HTML/CSS/JS，GitHub Pages 靜態託管；`index.html` + `frontend/`（app.js 主程式、engine.js 共用引擎、map.js 地圖、style.css，以及 frame/bg/building/landmark/music 資料檔懶載入）。
- 後端：`backend/worker.js`（部署時由 `backend/deploy.py` 將 frontend/engine.js 拼接進 Worker，前後端同一套行情/交易邏輯）、`backend/schema.sql`。
- 交易採本機即時運算（不卡頓），結算時整場交易紀錄回傳後端以種子重算驗證，通過才入帳；資產、法人幣、地產後端權威並寫帳本；成就跟第一版一樣本機判定/快取顯示、結算同步時後端確認解鎖發幣。
- 已知取捨：種子在本機可見，理論上可預知走勢/挑場；後端驗證的是紀錄一致性與資產正確性（見 SECURITY_AUDIT.md）。
