CREATE TABLE IF NOT EXISTS stocks(id TEXT PRIMARY KEY,name TEXT NOT NULL,sector TEXT,base_price REAL NOT NULL,emerging INTEGER NOT NULL DEFAULT 0,updated_at TEXT);
CREATE TABLE IF NOT EXISTS game_modes(mode TEXT PRIMARY KEY,config TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE,code_hash TEXT NOT NULL UNIQUE,token_hash TEXT,avatar TEXT,title_ach INTEGER,avatar_frame TEXT,card_bg TEXT,custom_title TEXT,created_at TEXT NOT NULL,last_seen TEXT);
CREATE TABLE IF NOT EXISTS user_assets(user_id TEXT PRIMARY KEY,cash INTEGER NOT NULL,coins INTEGER NOT NULL DEFAULT 0,peak_cash INTEGER,xp INTEGER NOT NULL DEFAULT 0,updated_at TEXT);
CREATE TABLE IF NOT EXISTS market_sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,mode TEXT NOT NULL,stock_id TEXT NOT NULL,seed INTEGER NOT NULL,idx INTEGER NOT NULL,start_equity INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'open',state TEXT DEFAULT 'READY',result_json TEXT,settled_at TEXT,closed_at TEXT,created_at TEXT NOT NULL,finished_at TEXT);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON market_sessions(user_id,status);
CREATE TABLE IF NOT EXISTS positions(session_id TEXT PRIMARY KEY,user_id TEXT NOT NULL,stock_id TEXT NOT NULL,qty REAL NOT NULL DEFAULT 0,avg_cost REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,session_id TEXT NOT NULL,idem_key TEXT NOT NULL UNIQUE,side TEXT NOT NULL,qty REAL NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trades(id TEXT PRIMARY KEY,order_id TEXT NOT NULL,user_id TEXT NOT NULL,session_id TEXT NOT NULL,stock_id TEXT NOT NULL,side TEXT NOT NULL,qty REAL NOT NULL,price REAL NOT NULL,amount INTEGER NOT NULL,fee INTEGER NOT NULL,tax INTEGER NOT NULL,pnl INTEGER NOT NULL DEFAULT 0,bar_idx INTEGER NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS asset_ledger(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,kind TEXT NOT NULL,delta INTEGER NOT NULL,balance_after INTEGER NOT NULL,ref TEXT,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON asset_ledger(user_id,created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_kind_ref ON asset_ledger(kind,ref,created_at);
CREATE TABLE IF NOT EXISTS player_records(user_id TEXT NOT NULL,mode TEXT NOT NULL,best_return REAL,best_swing_profit INTEGER,best_futures_profit INTEGER,best_us_profit INTEGER,winrate_day REAL,land_count INTEGER,plays INTEGER NOT NULL DEFAULT 0,wins INTEGER NOT NULL DEFAULT 0,tier_level INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user_id,mode));
CREATE TABLE IF NOT EXISTS presence(identity TEXT PRIMARY KEY,user_id TEXT,visitor_id TEXT,last_seen TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_presence_seen ON presence(last_seen);
CREATE TABLE IF NOT EXISTS market_events(id INTEGER PRIMARY KEY,name TEXT NOT NULL,impact REAL NOT NULL);
INSERT OR IGNORE INTO game_modes VALUES('swing','{"bars":120,"warmup":45,"limit":0.10,"emergingLimit":0.50,"feeRate":0.001425,"taxRate":0.003,"marginRatio":0.6,"shortMargin":0.9,"marginMaintenance":1.3,"shortMaintenance":1.2,"liquidationLossCap":"ownFunds"}');
CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT,text TEXT NOT NULL,created_at TEXT NOT NULL);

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
