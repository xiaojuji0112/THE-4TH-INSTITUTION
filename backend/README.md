# 第四法人 backend
- Worker: fourth-api → https://fourth-api.leekgame.workers.dev
- D1: fourth-institution（stocks 2362 檔真實台股清單、users、user_assets、market_sessions 種子、positions、orders 冪等鍵、trades、asset_ledger、player_records、game_modes、market_events 30 種）
- 資產與行情皆後端權威：前端價格不被信任，交易以種子行情引擎當根收盤價在後端重算。
- 部署：python3 backend/deploy.py；schema：backend/schema.sql
- 融資/融券規則在 game_modes 設定（marginRatio 0.6、shortMargin 0.9、維持率 130%/120%、爆倉只賠自備款），第一階段現股先行未實作。
