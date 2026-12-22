CREATE TABLE IF NOT EXISTS stocks(id TEXT PRIMARY KEY,name TEXT NOT NULL,sector TEXT,base_price REAL NOT NULL,emerging INTEGER NOT NULL DEFAULT 0,updated_at TEXT);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE,code_hash TEXT NOT NULL UNIQUE,token_hash TEXT,avatar TEXT,title_ach INTEGER,avatar_frame TEXT,card_bg TEXT,custom_title TEXT,name_color TEXT,created_at TEXT NOT NULL,last_seen TEXT);
CREATE TABLE IF NOT EXISTS user_assets(user_id TEXT PRIMARY KEY,cash INTEGER NOT NULL,coins INTEGER NOT NULL DEFAULT 0,peak_cash INTEGER,xp INTEGER NOT NULL DEFAULT 0,rebirth_count INTEGER NOT NULL DEFAULT 0,updated_at TEXT);
CREATE TABLE IF NOT EXISTS market_sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,mode TEXT NOT NULL,stock_id TEXT NOT NULL,seed INTEGER NOT NULL,idx INTEGER NOT NULL,start_equity INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'open',state TEXT DEFAULT 'READY',result_json TEXT,settled_at TEXT,closed_at TEXT,created_at TEXT NOT NULL,finished_at TEXT,settle_claim TEXT);
-- 結算瘦身：idx_sessions_user(user_id,status) 已移除（user_id 前綴由 idx_sessions_user_created/user_settled/one_active 涵蓋，無查詢以 status 為條件）；正式 DB 部署後 DROP INDEX IF EXISTS idx_sessions_user
-- positions 為舊版遺留表（本機交易後後端不再維護持倉，結算以種子重算為準），既有 DB 保留不刪
-- orders 為歷史表：結算瘦身後停寫（冪等靠 market_sessions state 原子 claim，成交紀錄以 trades 為準），既有 DB 保留不刪
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,session_id TEXT NOT NULL,idem_key TEXT NOT NULL UNIQUE,side TEXT NOT NULL,qty REAL NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trades(id TEXT PRIMARY KEY,order_id TEXT NOT NULL,user_id TEXT NOT NULL,session_id TEXT NOT NULL,stock_id TEXT NOT NULL,side TEXT NOT NULL,qty REAL NOT NULL,price REAL NOT NULL,amount INTEGER NOT NULL,fee INTEGER NOT NULL,tax INTEGER NOT NULL,pnl INTEGER NOT NULL DEFAULT 0,bar_idx INTEGER NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS asset_ledger(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,kind TEXT NOT NULL,delta INTEGER NOT NULL,balance_after INTEGER NOT NULL,ref TEXT,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON asset_ledger(user_id,created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_kind_ref ON asset_ledger(kind,ref,created_at);
CREATE TABLE IF NOT EXISTS player_records(user_id TEXT NOT NULL,mode TEXT NOT NULL,best_return REAL,best_swing_profit INTEGER,best_futures_profit INTEGER,best_us_profit INTEGER,winrate_day REAL,land_count INTEGER,plays INTEGER NOT NULL DEFAULT 0,wins INTEGER NOT NULL DEFAULT 0,tier_level INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user_id,mode));
CREATE TABLE IF NOT EXISTS presence(identity TEXT PRIMARY KEY,user_id TEXT,visitor_id TEXT,last_seen TEXT NOT NULL);
-- 結算瘦身：idx_presence_seen 已移除（presence 列數少、逾時即刪，心跳更新少寫索引）；正式 DB 部署 Worker 後 DROP INDEX IF EXISTS idx_presence_seen
CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT,text TEXT NOT NULL,created_at TEXT NOT NULL,kind TEXT NOT NULL DEFAULT 'user',ref TEXT); -- kind: user 玩家反饋 / settle_auto 結算失敗系統自動回報（ref=settle:<sessionId>）

CREATE TABLE IF NOT EXISTS user_achievements(user_id TEXT NOT NULL,ach_id INTEGER NOT NULL,coins INTEGER NOT NULL DEFAULT 0,unlocked_at TEXT NOT NULL,PRIMARY KEY(user_id,ach_id));

CREATE TABLE IF NOT EXISTS user_items(user_id TEXT NOT NULL,item_id TEXT NOT NULL,price INTEGER NOT NULL DEFAULT 0,acquired_at TEXT NOT NULL,PRIMARY KEY(user_id,item_id));
CREATE TABLE IF NOT EXISTS seed_pool(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,mode TEXT NOT NULL,seed INTEGER NOT NULL,session_id TEXT,used_at TEXT,created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS lands(plot_id INTEGER PRIMARY KEY,owner_id TEXT,price INTEGER NOT NULL,list_price INTEGER,level INTEGER NOT NULL DEFAULT 0,building_type TEXT,version INTEGER NOT NULL DEFAULT 0,acquired_at TEXT,last_rent_at TEXT,force_cooldown_until TEXT);
CREATE INDEX IF NOT EXISTS idx_lands_owner ON lands(owner_id);
CREATE TABLE IF NOT EXISTS land_pending(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,amount INTEGER NOT NULL,ref TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS daily_login_rewards(user_id TEXT NOT NULL,reward_date TEXT NOT NULL,streak_day INTEGER NOT NULL,coins INTEGER NOT NULL,claimed_at TEXT NOT NULL,PRIMARY KEY(user_id,reward_date));
CREATE INDEX IF NOT EXISTS idx_trades_user ON trades(user_id,created_at);
CREATE INDEX IF NOT EXISTS idx_trades_session ON trades(session_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user_created ON market_sessions(user_id,created_at);
CREATE INDEX IF NOT EXISTS idx_users_token ON users(token_hash);
CREATE INDEX IF NOT EXISTS idx_user_assets_cash ON user_assets(cash);
CREATE INDEX IF NOT EXISTS idx_sessions_created ON market_sessions(created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_user_created ON feedback(user_id,created_at);
CREATE TABLE IF NOT EXISTS app_meta(k TEXT PRIMARY KEY,v TEXT);

CREATE INDEX IF NOT EXISTS idx_sessions_user_settled ON market_sessions(user_id,settled_at);
CREATE TABLE IF NOT EXISTS auth_attempts(ip TEXT NOT NULL,kind TEXT NOT NULL,window_start TEXT NOT NULL,count INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(ip,kind));
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_session ON market_sessions(user_id) WHERE state IN ('READY','PLAYING','SETTLING','SETTLED');
CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_auto_ref ON feedback(ref) WHERE kind='settle_auto' AND ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_feedback_kind_created ON feedback(kind,created_at);
CREATE TABLE IF NOT EXISTS weekly_profit(week_start TEXT NOT NULL,user_id TEXT NOT NULL,profit REAL NOT NULL DEFAULT 0,plays INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(week_start,user_id)); -- 本週獲利榜（台北週一為 week_start，非挑戰賽結算損益累計）
CREATE INDEX IF NOT EXISTS idx_weekly_profit_rank ON weekly_profit(week_start,profit DESC);
CREATE TABLE IF NOT EXISTS landmark_rewards(user_id TEXT NOT NULL,plot_id INTEGER NOT NULL,coins INTEGER NOT NULL,claimed_at TEXT NOT NULL,PRIMARY KEY(user_id,plot_id)); -- 舊制地標領獎紀錄保留（v193 改榜首持有，已領不追回）
CREATE TABLE IF NOT EXISTS landmark_transfers(id TEXT PRIMARY KEY,board TEXT NOT NULL,plot_id INTEGER NOT NULL,from_user TEXT,to_user TEXT,accrued_rent INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL); -- 地標榜首轉移紀錄

-- v200 五功能：每日同種子挑戰（PK 一天一場）/ 每日任務領獎 / 新手引導領獎
CREATE TABLE IF NOT EXISTS daily_challenge(day TEXT NOT NULL,user_id TEXT NOT NULL,session_id TEXT,stock_id TEXT,seed INTEGER,state TEXT NOT NULL DEFAULT 'playing',return_rate REAL,profit REAL,reward INTEGER,rewarded_at TEXT,created_at TEXT,settled_at TEXT,PRIMARY KEY(day,user_id));
CREATE INDEX IF NOT EXISTS idx_daily_challenge_rank ON daily_challenge(day,return_rate DESC);
CREATE TABLE IF NOT EXISTS daily_task_claims(day TEXT NOT NULL,user_id TEXT NOT NULL,task_id TEXT NOT NULL,coins INTEGER NOT NULL,claimed_at TEXT NOT NULL,PRIMARY KEY(day,user_id,task_id)); -- task_id='all' 全完成額外獎
CREATE TABLE IF NOT EXISTS guide_claims(user_id TEXT NOT NULL,mode TEXT NOT NULL,coins INTEGER NOT NULL,claimed_at TEXT NOT NULL,PRIMARY KEY(user_id,mode)); -- mode='all' 全完成額外獎
