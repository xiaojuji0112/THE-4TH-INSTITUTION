// 第四法人 backend — server-authoritative assets & market engine (original implementation)
// 共用引擎由 deploy.py 拼接 frontend/engine.js 於本檔之前（EVENTS/genBars/applyTrade/replaySession 等）
async function auth(env,req){
 const t=(req.headers.get("Authorization")||"").replace("Bearer ","");if(!t)return null;
 const h=await sha(t);
 return await env.DB.prepare("SELECT u.id,u.name,u.avatar,u.title_ach,u.custom_title,u.avatar_frame,u.card_bg,u.name_color,a.cash,a.coins,a.peak_cash,COALESCE(a.xp,0) xp,COALESCE(a.rebirth_count,0) rebirth_count FROM users u JOIN user_assets a ON a.user_id=u.id WHERE u.token_hash=?").bind(h).first();
}
async function issueToken(env,userId){
 const token=crypto.randomUUID()+crypto.randomUUID();
 await env.DB.prepare("UPDATE users SET token_hash=?,last_seen=datetime('now') WHERE id=?").bind(await sha(token),userId).run();
 return token;
}
async function authRateLimited(env,req,kind,max){
 const ip=req.headers.get("cf-connecting-ip")||"unknown";
 const row=await env.DB.prepare("SELECT count,window_start<=datetime('now','-10 minutes') expired FROM auth_attempts WHERE ip=? AND kind=?").bind(ip,kind).first();
 if(!row||row.expired){await env.DB.prepare("INSERT INTO auth_attempts(ip,kind,window_start,count) VALUES(?,?,datetime('now'),1) ON CONFLICT(ip,kind) DO UPDATE SET window_start=datetime('now'),count=1").bind(ip,kind).run();return false}
 if(row.count>=max)return true;
 await env.DB.prepare("UPDATE auth_attempts SET count=count+1 WHERE ip=? AND kind=?").bind(ip,kind).run();return false;
}
async function sessionView(env,s){
 const fut=FUTURES[s.stock_id];
 const stock=modeStockOf(s)||await env.DB.prepare("SELECT * FROM stocks WHERE id=?").bind(s.stock_id).first();
 const cfg=modeCfg(s.mode);
 const bars=genBars(stock,s.seed,s.mode,engVerOf(s.created_at)).slice(0,s.idx+1); // 引擎版本依場次建立時間：切換前場次續用 v1 走勢，不破壞進行中場次
 const user=await env.DB.prepare("SELECT a.cash FROM user_assets a WHERE a.user_id=?").bind(s.user_id).first();
 const cur=bars[bars.length-1];
 const trades=(await env.DB.prepare("SELECT side,qty,price,amount,fee,tax,pnl,bar_idx,created_at FROM trades WHERE session_id=? ORDER BY created_at").bind(s.id).all()).results;
 return {session:{id:s.id,mode:s.mode,engVer:engVerOf(s.created_at),contract:fut?s.stock_id:null,idx:s.idx,day:Math.max(0,s.idx-cfg.warm+1),totalDays:s.mode==='day'?54:s.mode==='futures'?60:120,status:s.status,state:stateOf(s),startEquity:s.start_equity,remainingDays:Math.max(0,(s.mode==='day'?54:s.mode==='futures'?60:120)-Math.max(0,s.idx-cfg.warm+1))},result:s.result_json?JSON.parse(s.result_json):null,
  seed:s.seed,local:true,
  stock:{id:stock.id,name:stock.name,sector:stock.sector,emerging:!!stock.emerging,basePrice:stock.base_price},
  bars,price:cur.close,prevClose:cur.prevClose,event:cur.event,
  cash:(s.mode==='challenge'||s.mode==='daily')?s.start_equity:user.cash,qty:0,avgCost:0, // 本機交易持倉存前端，後端 positions 不再維護（恆 0），結算以種子重算為準
  equity:((s.mode==='challenge'||s.mode==='daily')?s.start_equity:user.cash),trades};
}

let sessColsReady=false;
const SCHEMA_VERSION="2026-12-22-v200";
const weekStartTaipei=(d=new Date())=>{const t=new Date(d.getTime()+8*3600e3);const dow=(t.getUTCDay()+6)%7;const m=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate()-dow));return m.toISOString().slice(0,10)}; // 台北週一日期（週榜週期）
const weekBoundsUtc=ws=>{const a=Date.parse(ws+"T00:00:00+08:00");return[new Date(a).toISOString().slice(0,19).replace("T"," "),new Date(a+7*864e5).toISOString().slice(0,19).replace("T"," ")]}; // schema/索引變更時遞增；冷啟動只讀 app_meta 一列確認版本，不再每次跑 PRAGMA/CREATE/回填掃表
async function ensureSessCols(env){
 if(sessColsReady)return;
 try{const v=await env.DB.prepare("SELECT v FROM app_meta WHERE k='schema_version'").first();
  if(v&&v.v===SCHEMA_VERSION){sessColsReady=true;return}}catch(e){/* app_meta 尚未建立，跑一次完整確保 */}
 const cols=(await env.DB.prepare("PRAGMA table_info(market_sessions)").all()).results.map(c=>c.name);
 for(const [n,t] of [["state","TEXT"],["result_json","TEXT"],["settled_at","TEXT"],["closed_at","TEXT"],["settle_claim","TEXT"]])
  if(!cols.includes(n))await env.DB.prepare(`ALTER TABLE market_sessions ADD COLUMN ${n} ${t}`).run();
 if(!cols.includes("state"))await env.DB.prepare("UPDATE market_sessions SET state=CASE WHEN status='finished' THEN 'SETTLED' ELSE 'PLAYING' END WHERE state IS NULL").run(); // 僅新加欄位時回填一次，不在每次冷啟動掃全表
 const ucols=(await env.DB.prepare("PRAGMA table_info(users)").all()).results.map(c=>c.name);
 if(!ucols.includes("avatar"))await env.DB.prepare("ALTER TABLE users ADD COLUMN avatar TEXT").run();
 if(!ucols.includes("title_ach"))await env.DB.prepare("ALTER TABLE users ADD COLUMN title_ach INTEGER").run();
 if(!ucols.includes("avatar_frame"))await env.DB.prepare("ALTER TABLE users ADD COLUMN avatar_frame TEXT").run();
 if(!ucols.includes("card_bg"))await env.DB.prepare("ALTER TABLE users ADD COLUMN card_bg TEXT").run();
 if(!ucols.includes("custom_title"))await env.DB.prepare("ALTER TABLE users ADD COLUMN custom_title TEXT").run();
 if(!ucols.includes("name_color"))await env.DB.prepare("ALTER TABLE users ADD COLUMN name_color TEXT").run(); // 商店名字顏色裝備欄位
 const acols=(await env.DB.prepare("PRAGMA table_info(user_assets)").all()).results.map(c=>c.name);
 if(!acols.includes("xp"))await env.DB.prepare("ALTER TABLE user_assets ADD COLUMN xp INTEGER NOT NULL DEFAULT 0").run();
 if(!acols.includes("rebirth_count"))await env.DB.prepare("ALTER TABLE user_assets ADD COLUMN rebirth_count INTEGER NOT NULL DEFAULT 0").run(); // v200 轉生次數
 if(!acols.includes("peak_cash")){await env.DB.prepare("ALTER TABLE user_assets ADD COLUMN peak_cash INTEGER").run();
  await env.DB.prepare("UPDATE user_assets SET peak_cash=MAX(cash,1000000)").run();
  const peaks=await env.DB.prepare("SELECT user_id,result_json FROM market_sessions WHERE result_json IS NOT NULL").all();
  for(const r of peaks.results){try{const j=JSON.parse(r.result_json);if(typeof j.finalCash==="number")await env.DB.prepare("UPDATE user_assets SET peak_cash=MAX(COALESCE(peak_cash,0),?) WHERE user_id=?").bind(Math.round(j.finalCash),r.user_id).run()}catch(e){}}}
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS seed_pool(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,mode TEXT NOT NULL,seed INTEGER NOT NULL,session_id TEXT,used_at TEXT,created_at TEXT NOT NULL)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS user_items(user_id TEXT NOT NULL,item_id TEXT NOT NULL,price INTEGER NOT NULL DEFAULT 0,acquired_at TEXT NOT NULL,PRIMARY KEY(user_id,item_id))").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS lands(plot_id INTEGER PRIMARY KEY,owner_id TEXT,price INTEGER NOT NULL,list_price INTEGER,level INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 0,acquired_at TEXT,last_rent_at TEXT)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS land_pending(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,amount INTEGER NOT NULL,ref TEXT,created_at TEXT NOT NULL)").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_lands_owner ON lands(owner_id)").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_ledger_kind_ref ON asset_ledger(kind,ref,created_at)").run(); // 帳本依 kind/ref 查詢走索引，禁止逐列相關子查詢全表掃（2026-12-16 冷卻回填掃 264 萬列教訓）
 const lcols=(await env.DB.prepare("PRAGMA table_info(lands)").all()).results.map(c=>c.name);
 if(!lcols.includes("building_type"))await env.DB.prepare("ALTER TABLE lands ADD COLUMN building_type TEXT").run();
 if(!lcols.includes("force_cooldown_until")){await env.DB.prepare("ALTER TABLE lands ADD COLUMN force_cooldown_until TEXT").run();
  await env.DB.prepare("UPDATE lands SET force_cooldown_until=datetime(src.last_at,'+5 hours') FROM (SELECT CAST(substr(ref,6) AS INTEGER) AS plot_id,MAX(created_at) AS last_at FROM asset_ledger WHERE kind='land_force_buy' AND ref GLOB 'land:[0-9]*' GROUP BY ref) src WHERE src.plot_id=lands.plot_id").run()} // 強制收購冷卻回填：先以索引聚合每塊地最近一次強制收購，再一次 JOIN 更新，不逐塊掃帳本
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS user_achievements(user_id TEXT NOT NULL,ach_id INTEGER NOT NULL,coins INTEGER NOT NULL DEFAULT 0,unlocked_at TEXT NOT NULL,PRIMARY KEY(user_id,ach_id))").run();
 const rcols=(await env.DB.prepare("PRAGMA table_info(player_records)").all()).results.map(c=>c.name);
 for(const [n,t] of [["best_swing_profit","INTEGER"],["best_futures_profit","INTEGER"],["best_us_profit","INTEGER"],["winrate_day","REAL"],["land_count","INTEGER"],["tier_level","INTEGER NOT NULL DEFAULT 0"]])
  if(!rcols.includes(n))await env.DB.prepare(`ALTER TABLE player_records ADD COLUMN ${n} ${t}`).run();
 // 波段最佳單場獲利已由結算路徑即時維護（best_swing_profit），歷史回填已完成，不再每次冷啟動掃全部已結算場次
 try{await env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_session ON market_sessions(user_id) WHERE state IN ('READY','PLAYING','SETTLING','SETTLED')").run()}catch(e){} // 一人同時一場，防並發開場刷獎勵
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS auth_attempts(ip TEXT NOT NULL,kind TEXT NOT NULL,window_start TEXT NOT NULL,count INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(ip,kind))").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS daily_login_rewards(user_id TEXT NOT NULL,reward_date TEXT NOT NULL,streak_day INTEGER NOT NULL,coins INTEGER NOT NULL,claimed_at TEXT NOT NULL,PRIMARY KEY(user_id,reward_date))").run(); // 每日登入獎勵：台北日期每日一次，PK 防重複領取
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS daily_challenge(day TEXT NOT NULL,user_id TEXT NOT NULL,session_id TEXT,stock_id TEXT,seed INTEGER,state TEXT NOT NULL DEFAULT 'playing',return_rate REAL,profit REAL,reward INTEGER,rewarded_at TEXT,created_at TEXT,settled_at TEXT,PRIMARY KEY(day,user_id))").run(); // v200 每日同種子挑戰：PK(day,user_id) 一天一場、開始即鎖定
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_daily_challenge_rank ON daily_challenge(day,return_rate DESC)").run(); // 當日榜/名次 COUNT 走索引，不掃全表
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS daily_task_claims(day TEXT NOT NULL,user_id TEXT NOT NULL,task_id TEXT NOT NULL,coins INTEGER NOT NULL,claimed_at TEXT NOT NULL,PRIMARY KEY(day,user_id,task_id))").run(); // v200 每日任務領獎防重複（task_id='all' 為全完成額外獎）
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS guide_claims(user_id TEXT NOT NULL,mode TEXT NOT NULL,coins INTEGER NOT NULL,claimed_at TEXT NOT NULL,PRIMARY KEY(user_id,mode))").run(); // v200 新手引導領獎防重複（mode='all' 為全完成額外獎）
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_trades_user ON trades(user_id,created_at)").run(); // 成就判定只掃本人交易，不掃全服
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_trades_session ON trades(session_id)").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_sessions_user_created ON market_sessions(user_id,created_at)").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_users_token ON users(token_hash)").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_user_assets_cash ON user_assets(cash)").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_sessions_created ON market_sessions(created_at)").run(); // 今日場次以時間範圍查詢走索引，不用 date() 逐列掃
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT,text TEXT NOT NULL,created_at TEXT NOT NULL)").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_feedback_user_created ON feedback(user_id,created_at)").run();
 const fcols=(await env.DB.prepare("PRAGMA table_info(feedback)").all()).results.map(c=>c.name);
 if(!fcols.includes("kind"))await env.DB.prepare("ALTER TABLE feedback ADD COLUMN kind TEXT NOT NULL DEFAULT 'user'").run(); // user=玩家反饋、settle_auto=結算失敗系統自動回報
 if(!fcols.includes("ref"))await env.DB.prepare("ALTER TABLE feedback ADD COLUMN ref TEXT").run();
 await env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_auto_ref ON feedback(ref) WHERE kind='settle_auto' AND ref IS NOT NULL").run(); // 同場次自動回報只記一筆
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_feedback_kind_created ON feedback(kind,created_at)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS weekly_profit(week_start TEXT NOT NULL,user_id TEXT NOT NULL,profit REAL NOT NULL DEFAULT 0,plays INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(week_start,user_id))").run(); // 本週獲利榜：結算時累計，不每次掃場次
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_weekly_profit_rank ON weekly_profit(week_start,profit DESC)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS landmark_rewards(user_id TEXT NOT NULL,plot_id INTEGER NOT NULL,coins INTEGER NOT NULL,claimed_at TEXT NOT NULL,PRIMARY KEY(user_id,plot_id))").run(); // 舊制地標領獎紀錄保留（v193 改榜首持有後不再新增，已領法人幣不追回）
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS landmark_transfers(id TEXT PRIMARY KEY,board TEXT NOT NULL,plot_id INTEGER NOT NULL,from_user TEXT,to_user TEXT,accrued_rent INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL)").run(); // 地標榜首轉移紀錄留痕
 {const ws=weekStartTaipei(),[wb,we]=weekBoundsUtc(ws);const has=await env.DB.prepare("SELECT COUNT(*) c FROM weekly_profit WHERE week_start=?").bind(ws).first();
  if(!has.c)await env.DB.prepare("INSERT OR IGNORE INTO weekly_profit(week_start,user_id,profit,plays) SELECT ?,user_id,SUM(CAST(json_extract(result_json,'$.profit') AS REAL)),COUNT(*) FROM market_sessions WHERE mode NOT IN ('challenge','daily') AND result_json IS NOT NULL AND COALESCE(settled_at,finished_at)>=? AND COALESCE(settled_at,finished_at)<? GROUP BY user_id").bind(ws,wb,we).run();} // 本週歷史結算一次性回填（挑戰賽不計）
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS app_meta(k TEXT PRIMARY KEY,v TEXT)").run();
 {const claim=await env.DB.prepare("INSERT OR IGNORE INTO app_meta(k,v) VALUES('force_cooldown_5h_migrated',datetime('now'))").run();
  if(claim.meta&&claim.meta.changes>0)await env.DB.prepare("UPDATE lands SET force_cooldown_until=datetime(force_cooldown_until,'-19 hours') WHERE force_cooldown_until>datetime('now')").run();} // v193 冷卻 24→5 小時：現有冷卻以最後收購+5h 重算（舊截止-19h），marker 防多 isolate 冷啟動重複執行
 await syncLandmarks(env); // v193 地標榜首持有：部署後首次請求立即初始分配（之後 30 分鐘節流檢查）
 await env.DB.prepare("INSERT OR REPLACE INTO app_meta(k,v) VALUES('schema_version',?)").bind(SCHEMA_VERSION).run();
 sessColsReady=true;
}
const stateOf=s=>s.state||(s.status==="finished"?"SETTLED":"PLAYING");
const CHAL_TIERS=[[0,"銅牌交易員"],[3,"銀牌交易員"],[8,"金牌交易員"],[15,"白金交易員"],[25,"鑽石交易員"],[40,"大師交易員"],[60,"宗師交易員"],[90,"菁英交易員"]];
const chalTierOf=(w,level)=>{w=Math.max(0,Math.floor(w||0));const lv=Math.max(0,Math.min(CHAL_TIERS.length-1,Math.floor(level||0)));const t=CHAL_TIERS[lv],next=CHAL_TIERS[lv+1]||null;return{tier:t[1],tierLevel:lv,wins:w,from:t[0],nextTier:next?next[1]:null,nextAt:next?next[0]:null,winsToNext:next?Math.max(0,next[0]-w):0,canPromote:!!next&&w>=next[0]}};
const modeStockOf=s=>FUTURES[s.stock_id]?{id:s.stock_id,name:FUTURES[s.stock_id].name,sector:"期貨",base_price:FUTURES[s.stock_id].base,emerging:0}:modeStock(s.mode,s.stock_id); // 美股/虛擬幣清單在共用引擎，base_price 已換台幣（匯率33）
const settleReward=(mode,idx,ret)=>{const bars=Math.max(0,idx-Math.max(0,modeCfg(mode).warm-1));if(bars<10)return{bars,coins:0,xp:0};return{bars,coins:Math.min(12,Math.floor(bars/10)),xp:ret>0?Math.round(20+Math.min(ret*100,100)*5):20}}; // 當沖 warm=0 從 0 起算 // 未滿10根不發獎勵，防開場即結算刷經驗/法人幣
const xpInfo=xp=>{xp=Math.max(0,Math.floor(xp||0));const level=1+Math.floor(Math.sqrt(xp/60));const cur=60*(level-1)*(level-1),next=60*level*level;return{xp,level,xpInLevel:xp-cur,xpNeed:next-cur}};
function buildResult(s,user,stock,filled,rank,finalCash,reward,extra){ // 結算瘦身：以種子重算的 filled 本機組結果（與入庫 trades 同一批），result_json 併入結算 batch，不再結算後回查 trades/玩家/股票＋多寫一次場次
 const sells=filled.filter(t=>t.side==="sell"||t.side==="cover");
 const wins=sells.filter(t=>t.pnl>0).length,losses=sells.filter(t=>t.pnl<0).length;
 const pnls=sells.map(t=>t.pnl);
 return {sessionId:s.id,playerName:user.name||"",stockId:s.stock_id,mode:s.mode,stockName:(stock&&stock.name)||null,
  initialCash:s.start_equity,finalCash,profit:finalCash-s.start_equity,
  returnRate:s.start_equity?(finalCash-s.start_equity)/s.start_equity:0,
  tradeCount:filled.length,sellCount:sells.length,wins,losses,
  winRate:sells.length?wins/sells.length:null,
  bestTrade:pnls.length?Math.max(...pnls):null,worstTrade:pnls.length?Math.min(...pnls):null,
  rank,reward:reward||null,state:"SETTLED",challengeWin:s.mode==="challenge"?(finalCash>s.start_equity):undefined,...(extra||{})};
}
let presenceReady=false;
async function ensurePresence(env){
 if(presenceReady)return;
 const cols=(await env.DB.prepare("PRAGMA table_info(presence)").all()).results;
 if(!cols.length){
  await env.DB.prepare("CREATE TABLE presence(identity TEXT PRIMARY KEY,user_id TEXT,visitor_id TEXT,last_seen TEXT NOT NULL)").run();
 }else if(!cols.some(c=>c.name==="identity")){
  await env.DB.batch([
   env.DB.prepare("CREATE TABLE presence_new(identity TEXT PRIMARY KEY,user_id TEXT,visitor_id TEXT,last_seen TEXT NOT NULL)"),
   env.DB.prepare("INSERT OR IGNORE INTO presence_new(identity,user_id,visitor_id,last_seen) SELECT 'u:'||user_id,user_id,NULL,last_seen FROM presence"),
   env.DB.prepare("DROP TABLE presence"),
   env.DB.prepare("ALTER TABLE presence_new RENAME TO presence")]);
 }
 // 結算瘦身：presence 列數少（逾時即刪），不再建 last_seen 索引，心跳更新少寫一列索引；正式 DB 既有索引部署後 DROP（見部署步驟）
 presenceReady=true;
}
let onlineCache={t:0,v:0};
const boardCache={}; // 排行榜 60 秒 isolate 快取（原始列共用，me/myRank 逐請求計算），多人同步不重複掃
let boardResetAt=0;
async function resetBankruptForBoard(env){ // 排行榜開榜時補重置離線低資產玩家（本人未回主頁 /me 也不會卡在榜上）；進行中場次不動，結算時再依規則重置。60 秒節流＋cash 索引，只讀低資產列
 if(Date.now()-boardResetAt<60000)return 0;boardResetAt=Date.now();
 const pred="cash<500000 AND NOT EXISTS(SELECT 1 FROM market_sessions s WHERE s.user_id=user_assets.user_id AND COALESCE(s.state,'PLAYING') IN ('READY','PLAYING','SETTLING'))";
 const res=await env.DB.batch([
  env.DB.prepare(`INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) SELECT lower(hex(randomblob(16))),user_id,'bankrupt_reset',1000000-cash,1000000,'leaderboard',datetime('now') FROM user_assets WHERE ${pred}`),
  env.DB.prepare(`UPDATE user_assets SET cash=1000000,updated_at=datetime('now') WHERE ${pred}`)]);
 const n=res[1].meta.changes||0;
 if(n)for(const k of Object.keys(boardCache))delete boardCache[k]; // 有重置就清全部榜快取，避免其他榜小字現金還是舊值
 return n}
let stocksCache={t:0,rows:null}; // 股票清單 1 小時 isolate 快取，新瀏覽器預載不重複讀 2,362 列
let statusCache={t:0,todaySessions:0};
let landsRowsCache={t:0,rows:null}; // 地圖全量 15 秒共用快取（買賣/建造/掛牌後失效），多人開地圖不重複讀 1,000 列 // 市場狀態 60 秒 isolate 快取，今日場次計數不隨每位玩家心跳重算
async function onlineCount(env){
 if(Date.now()-onlineCache.t<60000)return onlineCache.v; // 在線人數 60 秒 isolate 快取，心跳/狀態查詢不每次刪過期列＋全表計數
 await ensurePresence(env);
 await env.DB.prepare("DELETE FROM presence WHERE last_seen<=datetime('now','-7 minutes')").run();
 const o=await env.DB.prepare("SELECT COUNT(DISTINCT identity) c FROM presence WHERE last_seen>datetime('now','-7 minutes')").first();
 onlineCache={t:Date.now(),v:o.c};
 return o.c;
}
const ACH_DEFS=[[1, "初入股市", "🌱", "初次見面", "首次登入交易場", "股市新人", "普通", 5, "sessions", 1, "num"], [2, "初入股市", "🌱", "第一筆投資", "首次成功買進股票", "初出茅廬", "普通", 5, "buys", 1, "num"], [3, "初入股市", "🌱", "第一桶股票", "首次持有股票", "持股新兵", "普通", 5, "buys", 1, "num"], [4, "初入股市", "🌱", "落袋為安", "首次成功賣出股票", "初級交易員", "普通", 5, "sells", 1, "num"], [5, "初入股市", "🌱", "完整交易", "完成第一筆買進及賣出", "市場參與者", "普通", 5, "buySell", 1, "num"], [6, "初入股市", "🌱", "第一筆獲利", "首次實現正報酬", "初嚐甜頭", "普通", 5, "sellWins", 1, "num"], [7, "初入股市", "🌱", "第一次虧損", "首次實現負報酬", "學費繳納者", "普通", 5, "sellLosses", 1, "num"], [9, "初入股市", "🌱", "小試身手", "累積完成 30 筆交易", "見習操盤手", "普通", 5, "trades", 30, "num"], [10, "初入股市", "🌱", "漸入佳境", "累積完成 100 筆交易", "股票學徒", "普通", 5, "trades", 100, "num"], [11, "初入股市", "🌱", "熟悉市場", "累積完成 200 筆交易", "市場熟客", "進階", 10, "trades", 200, "num"], [12, "初入股市", "🌱", "交易常客", "累積完成 400 筆交易", "常駐交易員", "進階", 10, "trades", 400, "num"], [13, "初入股市", "🌱", "股票收藏家", "累積交易過 30 檔不同股票", "選股愛好者", "進階", 10, "distinct", 30, "num"], [14, "初入股市", "🌱", "百股初體驗", "累積交易過 75 檔不同股票", "百股探索者", "稀有", 20, "distinct", 75, "num"], [16, "初入股市", "🌱", "第一次結算", "首次完成交易場結算", "結算新人", "普通", 5, "plays", 1, "num"], [17, "初入股市", "🌱", "堅持到底", "完成 20 次交易場結算", "場次老手", "普通", 5, "plays", 20, "num"], [18, "初入股市", "🌱", "不再新手", "完成 50 次交易場結算", "資深玩家", "進階", 10, "plays", 50, "num"], [19, "初入股市", "🌱", "獨立操盤", "單場完成至少 10 筆交易", "獨立操盤手", "進階", 10, "maxTradesSession", 10, "num"], [21, "獲利王者", "👑", "紅盤初體驗", "單筆獲利達 10,000 元", "小有斬獲", "普通", 5, "maxPnl", 10000, "cash"], [22, "獲利王者", "👑", "千元俱樂部", "累積已實現獲利 100,000 元", "千元獵手", "普通", 5, "cumPos", 100000, "cash"], [23, "獲利王者", "👑", "萬元俱樂部", "累積已實現獲利 500,000 元", "萬元收割者", "進階", 10, "cumPos", 500000, "cash"], [24, "獲利王者", "👑", "十萬達人", "單筆獲利達 500,000 元", "十萬操盤手", "稀有", 20, "maxPnl", 500000, "cash"], [25, "獲利王者", "👑", "百萬獲利", "累積已實現獲利 5,000,000 元", "百萬交易員", "稀有", 20, "cumPos", 5000000, "cash"], [26, "獲利王者", "👑", "百萬單筆", "單筆獲利達 5,000,000 元", "百萬獵人", "史詩", 40, "maxPnl", 5000000, "cash"], [27, "獲利王者", "👑", "資產翻倍", "總資產達初始資金的 5 倍", "資產翻倍王", "稀有", 20, "cash", 5000000, "cash"], [28, "獲利王者", "👑", "三倍人生", "總資產達初始資金的 10 倍", "三倍操盤手", "稀有", 20, "cash", 10000000, "cash"], [29, "獲利王者", "👑", "五倍傳說", "總資產達初始資金的 25 倍", "五倍傳奇", "史詩", 40, "cash", 25000000, "cash"], [30, "獲利王者", "👑", "十倍股神", "總資產達初始資金的 50 倍", "十倍股神", "史詩", 40, "cash", 50000000, "cash"], [31, "獲利王者", "👑", "日進斗金", "單日已實現獲利達 250,000 元", "日盈金主", "稀有", 20, "maxDailyPos", 250000, "cash"], [32, "獲利王者", "👑", "一日百萬", "單日已實現獲利達 5,000,000 元", "一日百萬王", "傳說", 70, "maxDailyPos", 5000000, "cash"], [33, "獲利王者", "👑", "穩定提款", "連續 10 個結算場次獲利", "穩定提款機", "稀有", 20, "consecWinSessions", 10, "num"], [34, "獲利王者", "👑", "財富累積", "累積已實現獲利達 25,000,000 元", "財富累積者", "史詩", 40, "cumPos", 25000000, "cash"], [35, "獲利王者", "👑", "千萬俱樂部", "總資產達 50,000,000 元", "千萬富豪", "史詩", 40, "cash", 50000000, "cash"], [36, "獲利王者", "👑", "億元玩家", "總資產達 500,000,000 元", "股市大亨", "傳說", 70, "cash", 500000000, "cash"], [38, "獲利王者", "👑", "不敗獲利", "連續 20 筆交易皆獲利", "常勝交易員", "史詩", 40, "consecSellWins", 20, "num"], [39, "獲利王者", "👑", "獲利收割機", "累積實現獲利交易 300 筆", "獲利收割者", "史詩", 40, "sellWins", 300, "num"], [40, "獲利王者", "👑", "第四富豪", "總資產進入全服前 10 名（總玩家至少 100 人、總資產達 500 萬）", "第四富豪", "傳說", 70, "rankTop10", 1, "num"], [41, "交易技術", "🎯", "精準進場", "單筆交易最終獲利超過 20%", "精準狙擊手", "進階", 10, "maxSellRet", 0.2, "pct"], [42, "交易技術", "🎯", "完美出場", "單筆交易獲利超過 35%", "完美操盤者", "稀有", 20, "maxSellRet", 0.35, "pct"], [49, "交易技術", "🎯", "短線快手", "單場完成 20 筆交易且該場獲利", "短線快手", "稀有", 20, "tradesProfitSession", 20, "num"], [50, "交易技術", "🎯", "長線布局", "單筆持倉超過 90 個交易日並獲利", "長線投資家", "稀有", 20, "maxHoldWin", 91, "num"], [51, "交易技術", "🎯", "波段大師", "完成 30 次獲利超過 15% 的交易", "波段大師", "史詩", 40, "ret15Count", 30, "num"], [52, "交易技術", "🎯", "精準停利", "30 筆交易在獲利狀態賣出", "停利專家", "進階", 10, "sellWins", 30, "num"], [56, "交易技術", "🎯", "分批布局", "同一場分 8 次以上買進並最終獲利", "分批布局師", "稀有", 20, "batchBuyWin", 8, "num"], [57, "交易技術", "🎯", "分批出場", "同一場分 8 次以上賣出並獲利", "出場藝術家", "稀有", 20, "batchSellWin", 8, "num"], [60, "交易技術", "🎯", "完美交易日", "單場所有已完成交易均獲利（至少 3 筆賣出）", "完美交易家", "史詩", 40, "perfectSession", 1, "num"], [61, "風險與紀律", "🛡️", "首次停損", "首次虧損出場", "停損新手", "普通", 5, "sellLosses", 1, "num"], [62, "風險與紀律", "🛡️", "壯士斷腕", "單筆虧損不超過投入資金的 5%", "果斷止損者", "進階", 10, "smallLoss", 1, "num"], [63, "風險與紀律", "🛡️", "控管風險", "連續 25 筆賣出單筆虧損低於 5%", "風險控管師", "稀有", 20, "riskStreak", 25, "num"], [64, "風險與紀律", "🛡️", "保住本金", "單場結束時本金未減少", "本金守護者", "普通", 5, "winSessions", 1, "num"], [75, "風險與紀律", "🛡️", "重新站起", "虧損場次後重新完成獲利場次", "東山再起", "進階", 10, "rebound", 1, "num"], [77, "風險與紀律", "🛡️", "風險專家", "累積 300 筆交易，勝率超過 65%", "風控專家", "史詩", 40, "score77", 100, "num"], [81, "交易狂人", "⚡", "手速驚人", "累積完成 1,500 筆交易", "交易機器", "史詩", 40, "trades", 1500, "num"], [84, "交易狂人", "⚡", "不眠交易員", "單場完成 40 筆交易", "不眠操盤手", "稀有", 20, "maxTradesSession", 40, "num"], [86, "交易狂人", "⚡", "全市場巡禮", "累積交易 125 檔不同股票", "市場巡禮者", "稀有", 20, "distinct", 125, "num"], [87, "交易狂人", "⚡", "百股獵人", "累積交易 250 檔不同股票", "百股獵人", "史詩", 40, "distinct", 250, "num"], [89, "交易狂人", "⚡", "大額交易", "單筆成交金額達 5,000,000 元", "大額交易員", "進階", 10, "maxAmount", 5000000, "cash"], [90, "交易狂人", "⚡", "千萬下單", "單筆成交金額達 50,000,000 元", "千萬下單王", "稀有", 20, "maxAmount", 50000000, "cash"], [91, "交易狂人", "⚡", "億級成交", "累積成交金額達 500,000,000 元", "億級操盤手", "史詩", 40, "cumAmount", 500000000, "cash"], [93, "交易狂人", "⚡", "全倉出擊", "單次使用 90% 以上本場資金買進", "全倉戰士", "稀有", 20, "fullBuy", 1, "num"], [96, "交易狂人", "⚡", "重倉玩家", "單次買進超過本場資金 80% 並該場獲利", "重倉之王", "史詩", 40, "heavyWin", 1, "num"], [121, "韭菜文化", "🥬", "韭菜初生", "首次發生虧損", "新鮮韭菜", "普通", 5, "sellLosses", 1, "num"], [122, "韭菜文化", "🥬", "綠油油", "單場虧損達 10%", "綠光戰士", "普通", 5, "sessionLoss10", 1, "num"], [123, "韭菜文化", "🥬", "被割第一刀", "累積實現虧損達 100,000 元", "初級韭菜", "普通", 5, "cumNeg", 100000, "cash"], [124, "韭菜文化", "🥬", "韭菜老手", "累積實現虧損達 500,000 元", "資深韭菜", "進階", 10, "cumNeg", 500000, "cash"], [125, "韭菜文化", "🥬", "韭菜田園", "累積實現虧損達 5,000,000 元", "韭菜園主", "稀有", 20, "cumNeg", 5000000, "cash"], [127, "韭菜文化", "🥬", "專業接刀", "買進後 3 日內虧損超過 10%，累積 15 次", "接刀專家", "稀有", 20, "knifeCount", 15, "num"], [129, "韭菜文化", "🥬", "永遠套牢", "單筆持倉持續虧損超過 60 個交易日", "套牢藝術家", "稀有", 20, "maxHoldLoss", 61, "num"], [130, "韭菜文化", "🥬", "長期股東", "單筆持倉虧損超過 120 個交易日", "公司合夥人", "史詩", 40, "maxHoldLoss", 121, "num"], [132, "韭菜文化", "🥬", "越攤越平", "同一場分批買進 8 次以上且該場虧損", "攤平大師", "稀有", 20, "batchBuyLoss", 8, "num"], [133, "韭菜文化", "🥬", "停損失敗", "連續 10 筆交易虧損超過 10%", "停損逃兵", "稀有", 20, "bigLossStreak", 10, "num"], [134, "韭菜文化", "🥬", "反向指標", "連續 20 次賣出虧損", "反指標本人", "史詩", 40, "consecSellLosses", 20, "num"], [135, "韭菜文化", "🥬", "買了就跌", "買進後下一個交易日下跌，累積 25 次", "買跌體質", "稀有", 20, "buyDipCount", 25, "num"], [136, "韭菜文化", "🥬", "賣了就漲", "賣出後下一個交易日上漲，累積 25 次", "賣飛專家", "稀有", 20, "sellFlyCount", 25, "num"], [137, "韭菜文化", "🥬", "一夜回到解放前", "單場資產回撤超過 50%", "解放前夕", "史詩", 40, "sessionLoss50", 1, "num"], [140, "韭菜文化", "🥬", "永遠有下一支", "累積經歷 150 筆虧損交易後仍持續遊玩", "不屈韭菜", "史詩", 40, "sellLosses", 150, "num"], [144, "投資大師", "🏦", "穩健成長", "連續 20 場結算均為正報酬", "穩健成長家", "史詩", 40, "consecWinSessions", 20, "num"], [145, "投資大師", "🏦", "複利魔法", "總資產達初始資金 10 倍且完成 100 場結算", "複利魔術師", "傳說", 70, "score145", 100, "num"], [148, "投資大師", "🏦", "百萬現金流", "單場已實現獲利達 5,000,000 元", "現金流之王", "傳說", 70, "maxSessionProfit", 5000000, "cash"], [152, "投資大師", "🏦", "產業探索者", "交易過 15 個不同產業的股票", "產業探索家", "稀有", 20, "sectors", 15, "num"], [153, "投資大師", "🏦", "全產業通", "交易過 25 個不同產業的股票", "全產業通", "史詩", 40, "sectors", 25, "num"], [155, "投資大師", "🏦", "獲利品質", "累積 300 筆獲利交易且勝率超過 75%", "獲利品質師", "傳說", 70, "score155", 100, "num"], [156, "投資大師", "🏦", "風險報酬王", "平均獲利金額為平均虧損金額 4 倍以上（至少 50 筆賣出）", "風報比之王", "傳說", 70, "rrRatio", 4, "num"], [161, "特殊挑戰", "🏆", "一戰成名", "首場交易獲利超過 25%", "一戰成名", "稀有", 20, "firstSessionRet", 0.25, "pct"], [162, "特殊挑戰", "🏆", "十連勝", "連續 20 筆交易獲利", "十連勝王", "史詩", 40, "consecSellWins", 20, "num"], [163, "特殊挑戰", "🏆", "二十連勝", "連續 40 筆交易獲利", "不敗傳說", "傳說", 70, "consecSellWins", 40, "num"], [165, "特殊挑戰", "🏆", "零失誤", "單場 10 筆賣出全部獲利", "零失誤操盤手", "傳說", 70, "perfect10", 1, "num"], [167, "特殊挑戰", "🏆", "以小博大", "單筆投入低於 10 萬，獲利超過 100 萬", "小資大贏家", "傳說", 70, "smallBig", 1, "num"], [168, "特殊挑戰", "🏆", "百倍傳說", "單筆交易報酬率達 150%", "百倍獵人", "傳說", 70, "maxSellRet", 1.5, "pct"], [170, "特殊挑戰", "🏆", "完美週期", "單場 120 日交易結束時總報酬率超過 80%", "完美週期王", "傳說", 70, "bestSessionRet", 0.8, "pct"], [180, "特殊挑戰", "🏆", "第四法人", "全服總資產排行榜登上第一名（總玩家至少 100 人、總資產達 1,000 萬）", "第四法人", "終極", 100, "rank1", 1, "num"], [181, "隱藏與傳說", "✨", "神秘訪客", "首次以遊客身份進入遊戲", "無名旅人", "普通", 5, "guest", 1, "num"], [185, "隱藏與傳說", "✨", "最後一擊", "單場最後一筆交易獲利超過 25%", "終局獵人", "史詩", 40, "lastHit", 0.25, "pct"], [186, "隱藏與傳說", "✨", "冷門挖掘", "交易興櫃股票並獲利超過 50%", "冷門股獵人", "史詩", 40, "emergingRet", 0.5, "pct"], [187, "隱藏與傳說", "✨", "小型股之王", "累積交易 50 檔興櫃股票", "興櫃之王", "傳說", 70, "emergingDistinct", 50, "num"], [189, "隱藏與傳說", "✨", "神秘大戶", "單筆成交金額達本場資金 95% 以上且該場獲利", "神秘大戶", "傳說", 70, "whaleWin", 1, "num"], [190, "隱藏與傳說", "✨", "一支獨秀", "單場報酬率超過 150%", "一支獨秀", "終極", 100, "bestSessionRet", 1.5, "pct"], [191, "隱藏與傳說", "✨", "天選之人", "連續 5 場獲得正報酬", "天選操盤手", "稀有", 20, "consecWinSessions", 5, "num"], [195, "隱藏與傳說", "✨", "萬人之上", "全服排行榜進入前 1%（總玩家至少 100 人、總資產達 500 萬）", "萬人之上", "終極", 100, "top1pct", 1, "num"], [198, "隱藏與傳說", "✨", "第四意志", "累積總資產達初始資金 500 倍", "第四意志", "終極", 100, "cash", 500000000, "cash"], [199, "隱藏與傳說", "✨", "市場主宰", "同時達成總資產 1 億及全服前 10 名（總玩家至少 100 人）", "市場主宰", "終極", 100, "score199", 100, "num"], [201, "進階挑戰", "🏅", "首勝入袋", "贏下 1 場結算", "初嘗勝果", "普通", 5, "winSessions", 1, "num"], [202, "進階挑戰", "🏅", "五勝俱樂部", "累積贏下 20 場", "獲利製造機", "進階", 10, "winSessions", 20, "num"], [203, "進階挑戰", "🏅", "十勝常客", "累積贏下 50 場", "常勝法人", "稀有", 20, "winSessions", 50, "num"], [204, "進階挑戰", "🏅", "二十五場老將", "完成 75 場結算", "市場倖存者", "稀有", 20, "plays", 75, "num"], [205, "進階挑戰", "🏅", "五十場達人", "完成 150 場結算", "股海常客", "史詩", 40, "plays", 150, "num"], [206, "進階挑戰", "🏅", "百場老將", "完成 300 場結算", "百場老將", "傳說", 70, "plays", 300, "num"], [207, "進階挑戰", "🏅", "交易三百", "累積交易 800 筆", "交易機器", "史詩", 40, "trades", 800, "num"], [208, "進階挑戰", "🏅", "買進百筆", "累積買進 300 筆", "買盤主力", "稀有", 20, "buys", 300, "num"], [209, "進階挑戰", "🏅", "賣出百筆", "累積賣出 300 筆", "出場專家", "稀有", 20, "sells", 300, "num"], [210, "進階挑戰", "🏅", "五檔探索", "交易過 15 檔不同股票", "選股新手", "普通", 5, "distinct", 15, "num"], [211, "進階挑戰", "🏅", "二十檔巡禮", "交易過 50 檔不同股票", "市場巡禮者", "稀有", 20, "distinct", 50, "num"], [212, "進階挑戰", "🏅", "產業初探", "交易過 5 個不同產業", "產業探索者", "普通", 5, "sectors", 5, "num"], [213, "進階挑戰", "🏅", "產業達人", "交易過 10 個不同產業", "產業達人", "進階", 10, "sectors", 10, "num"], [214, "進階挑戰", "🏅", "小有斬獲", "總資產達 150 萬", "百萬富翁", "普通", 5, "cash", 1500000, "cash"], [215, "進階挑戰", "🏅", "資產一百五十", "總資產達 300 萬", "穩健成長", "進階", 10, "cash", 3000000, "cash"], [216, "進階挑戰", "🏅", "半億操盤手", "總資產達 1 億", "半億操盤手", "傳說", 70, "cash", 100000000, "cash"], [217, "進階挑戰", "🏅", "累積獲利五萬", "累積已實現獲利 250,000 元", "獲利好手", "進階", 10, "cumPos", 250000, "cash"], [218, "進階挑戰", "🏅", "累積獲利五十萬", "累積已實現獲利 2,500,000 元", "收割者", "稀有", 20, "cumPos", 2500000, "cash"], [219, "進階挑戰", "🏅", "單筆五千", "單筆獲利達 25,000 元", "小賺怡情", "普通", 5, "maxPnl", 25000, "cash"], [220, "進階挑戰", "🏅", "單筆五萬", "單筆獲利達 250,000 元", "波段獵手", "稀有", 20, "maxPnl", 250000, "cash"], [221, "進階挑戰", "🏅", "賣出獲利十次", "單筆賣出獲利 30 次", "會賣才是師傅", "進階", 10, "sellWins", 30, "num"], [222, "進階挑戰", "🏅", "賣出獲利三十次", "單筆賣出獲利 100 次", "獲利收割者", "稀有", 20, "sellWins", 100, "num"], [223, "進階挑戰", "🏅", "三連勝場", "連續 5 場結算獲利", "火熱手感", "進階", 10, "consecWinSessions", 5, "num"], [224, "進階挑戰", "🏅", "五連勝場", "連續 10 場結算獲利", "勢不可擋", "稀有", 20, "consecWinSessions", 10, "num"], [225, "進階挑戰", "🏅", "賣出三連勝", "連續 5 筆賣出獲利", "手感正熱", "普通", 5, "consecSellWins", 5, "num"], [226, "進階挑戰", "🏅", "賣出五連勝", "連續 10 筆賣出獲利", "連勝好手", "進階", 10, "consecSellWins", 10, "num"], [227, "進階挑戰", "🏅", "單筆五趴", "單筆交易獲利超過 10%", "精準進場", "普通", 5, "maxSellRet", 0.1, "pct"], [228, "進階挑戰", "🏅", "單筆三成", "單筆交易獲利超過 50%", "主升段狙擊手", "史詩", 40, "maxSellRet", 0.5, "pct"], [229, "進階挑戰", "🏅", "單筆五成", "單筆交易獲利超過 80%", "傳奇操盤手", "傳說", 70, "maxSellRet", 0.8, "pct"], [230, "進階挑戰", "🏅", "單場一成", "單場報酬率超過 20%", "波段好手", "進階", 10, "bestSessionRet", 0.2, "pct"], [231, "進階挑戰", "🏅", "單場三成", "單場報酬率超過 50%", "S級操盤手", "史詩", 40, "bestSessionRet", 0.5, "pct"], [232, "進階挑戰", "🏅", "興櫃初體驗", "交易 5 檔興櫃股票", "興櫃獵人", "進階", 10, "emergingDistinct", 5, "num"], [233, "進階挑戰", "🏅", "興櫃五檔", "交易 15 檔興櫃股票", "興櫃探索者", "稀有", 20, "emergingDistinct", 15, "num"], [234, "進階挑戰", "🏅", "興櫃獲利", "興櫃股票單筆獲利超過 25%", "冷門股獵人", "稀有", 20, "emergingRet", 0.25, "pct"], [235, "進階挑戰", "🏅", "成交五十萬", "單筆成交金額達 2,500,000 元", "大額玩家", "普通", 5, "maxAmount", 2500000, "cash"], [236, "進階挑戰", "🏅", "累積成交千萬", "累積成交金額達 50,000,000 元", "成交大戶", "稀有", 20, "cumAmount", 50000000, "cash"], [237, "進階挑戰", "🏅", "持倉三十日", "單筆持倉超過 60 日並獲利", "耐心投資家", "進階", 10, "maxHoldWin", 61, "num"], [238, "進階挑戰", "🏅", "單場十筆", "單場完成 20 筆交易", "短線快手", "稀有", 20, "maxTradesSession", 20, "num"], [239, "進階挑戰", "🏅", "分批買進三", "同一場分 5 次以上買進並獲利", "分批布局師", "進階", 10, "batchBuyWin", 5, "num"], [240, "進階挑戰", "🏅", "分批賣出三", "同一場分 5 次以上賣出並獲利", "出場藝術家", "進階", 10, "batchSellWin", 5, "num"], [241, "進階挑戰", "🏅", "虧損十筆", "累積 30 筆虧損交易仍持續遊玩", "不屈韭菜", "進階", 10, "sellLosses", 30, "num"], [242, "進階挑戰", "🏅", "累積虧損五萬", "累積實現虧損達 250,000 元", "資深韭菜", "進階", 10, "cumNeg", 250000, "cash"], [243, "進階挑戰", "🏅", "買跌五次", "買進後下一個交易日下跌累積 15 次", "買跌體質", "進階", 10, "buyDipCount", 15, "num"], [244, "進階挑戰", "🏅", "賣飛五次", "賣出後下一個交易日上漲累積 15 次", "賣飛專家", "進階", 10, "sellFlyCount", 15, "num"], [245, "進階挑戰", "🏅", "套牢十日", "單筆持倉虧損超過 20 日", "套牢藝術家", "普通", 5, "maxHoldLoss", 21, "num"], [246, "進階挑戰", "🏅", "單場獲利十萬", "單場已實現獲利達 500,000 元", "現金流好手", "稀有", 20, "maxSessionProfit", 500000, "cash"], [247, "進階挑戰", "🏅", "單場獲利五十萬", "單場已實現獲利達 2,500,000 元", "現金流之王", "史詩", 40, "maxSessionProfit", 2500000, "cash"], [248, "進階挑戰", "🏅", "日盈一萬", "單日已實現獲利達 50,000 元", "日盈好手", "進階", 10, "maxDailyPos", 50000, "cash"], [249, "進階挑戰", "🏅", "全倉初體驗", "單次使用 90% 以上本場資金買進", "全倉戰士", "稀有", 20, "fullBuy", 1, "num"], [250, "進階挑戰", "🏅", "法人幣收藏家", "持有法人幣 1,000 枚", "法人幣收藏家", "稀有", 20, "coinsBal", 1000, "num"], [301, "韭菜傳說", "🥬", "韭菜本菜", "累積虧損達初始資金 50%（50 萬）", "韭菜本菜", "普通", 5, "cumNeg", 500000, "cash"], [302, "韭菜傳說", "🏔️", "山頂風景區住戶", "買進後 20 回合內曾下跌 15%", "山頂風景區住戶", "普通", 5, "mountain", 1, "num"], [303, "韭菜傳說", "🎢", "專業抬轎員", "追高買進後下跌，累積 10 次", "專業抬轎員", "普通", 5, "chaseDown", 10, "num"], [304, "韭菜傳說", "📉", "買了就跌", "連續 10 筆平倉虧損", "買了就跌", "普通", 5, "consecCloseLosses", 10, "num"], [305, "韭菜傳說", "🚀", "賣了就噴", "賣出後下一回合上漲，累積 15 次", "賣了就噴", "普通", 5, "sellFlyCount", 15, "num"], [306, "韭菜傳說", "🔒", "套牢終身會員", "單筆持倉虧損超過 40 回合", "套牢終身會員", "普通", 5, "maxHoldLoss", 41, "num"], [307, "韭菜傳說", "🔪", "接刀接到手軟", "同一場下跌途中連續加碼 8 次", "接刀接到手軟", "普通", 5, "addDownMax", 8, "num"], [308, "韭菜傳說", "🏃", "追高特攻隊", "連續追高買進 8 次", "追高特攻隊", "普通", 5, "chaseStreak", 8, "num"], [309, "韭菜傳說", "🌙", "看盤看到失眠", "累積交易 200 筆", "看盤看到失眠", "普通", 5, "trades", 200, "num"], [310, "韭菜傳說", "💥", "歐印信仰者", "單筆投入 90% 以上本場資金", "歐印信仰者", "普通", 5, "fullBuy", 1, "num"], [311, "韭菜傳說", "🕊️", "賣飛大師", "賣出後 5 回合內上漲 15%", "賣飛大師", "稀有", 20, "sellFly15", 1, "num"], [312, "韭菜傳說", "✂️", "停損藝術家", "成功小額停損（虧損不超過 5%）30 次", "停損藝術家", "稀有", 20, "stopLossCount", 30, "num"], [313, "韭菜傳說", "🏞️", "阿呆谷畢業生", "停損賣出後 10 回合內反彈 10%", "阿呆谷畢業生", "稀有", 20, "rebound10", 1, "num"], [314, "韭菜傳說", "🏃‍♂️", "解套即逃兵", "持倉 5 回合以上、接近回本立即賣出 15 次", "解套即逃兵", "稀有", 20, "escapeCount", 15, "num"], [315, "韭菜傳說", "🕳️", "摸底摸到地心", "連續 5 次抄底後下一回合繼續下跌", "摸底摸到地心", "稀有", 20, "dipStreak", 5, "num"], [316, "韭菜傳說", "🍱", "便當錢大師", "累積 300 筆獲利平倉", "便當錢大師", "稀有", 20, "closeWins", 300, "num"], [317, "韭菜傳說", "💸", "手續費慈善家", "累積手續費與稅金超過累積獲利（累積獲利至少 10 萬）", "手續費慈善家", "稀有", 20, "feeScore", 100, "num"], [318, "韭菜傳說", "🌅", "隔日沖受害者", "持倉 1–2 回合賣出虧損 15 次", "隔日沖受害者", "稀有", 20, "overnightLoss", 15, "num"], [319, "韭菜傳說", "⏱️", "五分鐘戰神", "當沖場獲利平倉 100 次", "五分鐘戰神", "稀有", 20, "dayWinTrades", 100, "num"], [320, "韭菜傳說", "👋", "多空雙巴", "同一場做多與做空平倉皆虧損", "多空雙巴", "稀有", 20, "bothLoss", 1, "num"], [321, "韭菜傳說", "🐻", "空軍總司令", "累積放空獲利達 250 萬", "空軍總司令", "史詩", 40, "shortCumPos", 2500000, "cash"], [322, "韭菜傳說", "🐂", "多軍總司令", "累積做多獲利達 250 萬", "多軍總司令", "史詩", 40, "longCumPos", 2500000, "cash"], [323, "韭菜傳說", "🔮", "崩盤預言家", "連續 10 筆平倉方向正確獲利", "崩盤預言家", "史詩", 40, "consecCloseWins", 10, "num"], [324, "韭菜傳說", "🧭", "反向指標本人", "連續 20 筆平倉方向錯誤虧損", "反向指標本人", "史詩", 40, "consecCloseLosses", 20, "num"], [325, "韭菜傳說", "🔥", "軋空受害者", "放空後價格上漲並虧損回補", "軋空受害者", "史詩", 40, "squeezeLoss", 1, "num"], [326, "韭菜傳說", "🎓", "融資畢業生", "融資買進後跌至維持率警戒區（約跌 22%）", "融資畢業生", "史詩", 40, "marginWarn", 1, "num"], [327, "韭菜傳說", "🌊", "哲榮信徒", "完成 30 次波段獲利結算", "哲榮信徒", "史詩", 40, "swingWinSessions", 30, "num"], [328, "韭菜傳說", "🏆", "巴逆逆門徒", "連續 20 筆平倉獲利", "巴逆逆門徒", "史詩", 40, "consecCloseWins", 20, "num"], [329, "韭菜傳說", "👑", "股神巴逆逆", "累積淨獲利達初始資金 1000%（1,000 萬）", "股神巴逆逆", "傳說", 70, "cumNet", 10000000, "cash"], [330, "韭菜傳說", "📋", "郭總教練", "累積完成 1,500 筆交易", "郭總教練", "傳說", 70, "trades", 1500, "num"], [331, "韭菜傳說", "💤", "睏霸數錢", "單場獲利超過本場初始資金 100%", "睏霸數錢", "傳說", 70, "bestSessionProfitRatio", 1, "pct"], [332, "韭菜傳說", "💎", "一張不賣，奇蹟自來", "單一持倉連續 90 回合不賣出", "一張不賣，奇蹟自來", "傳說", 70, "maxHoldAny", 90, "num"], [333, "韭菜傳說", "📈", "K線通靈師", "連續 40 筆平倉獲利", "K線通靈師", "傳說", 70, "consecCloseWins", 40, "num"], [334, "韭菜傳說", "🐺", "華爾街之狼", "累積淨獲利達初始資金 5000%（5,000 萬）", "華爾街之狼", "傳說", 70, "cumNet", 50000000, "cash"], [335, "韭菜傳說", "⚖️", "漲跌都能賺", "做多、放空累積獲利各達 500 萬（取較低者）", "漲跌都能賺", "傳說", 70, "bothCumPos", 5000000, "cash"], [336, "韭菜傳說", "🌟", "台股不敗傳說", "連續 100 場結算獲利", "台股不敗傳說", "神話", 100, "consecWinSessions", 100, "num"], [337, "韭菜傳說", "🌾", "市場收割者", "總資產排名進入全服前 1%（總玩家至少 100 人、總資產達 5,000 萬）", "市場收割者", "神話", 100, "topHarvest", 1, "num"], [338, "韭菜傳說", "🛡️", "零回撤傳說", "單場至少 3 筆平倉且無任何虧損平倉並獲利結算", "零回撤傳說", "神話", 100, "zeroDrawSession", 1, "num"]];

async function achStats(env,user){
  const trades=(await env.DB.prepare("SELECT session_id,stock_id,side,qty,price,amount,fee,tax,pnl,bar_idx,created_at FROM trades WHERE user_id=? ORDER BY created_at,rowid").bind(user.id).all()).results;
 const sessions=(await env.DB.prepare("SELECT id,mode,stock_id,seed,idx,start_equity,result_json,created_at FROM market_sessions WHERE user_id=? ORDER BY created_at").bind(user.id).all()).results;
 const stockMeta={};{const ids=[...new Set([...trades.map(t=>t.stock_id),...sessions.map(s=>s.stock_id)])].filter(id=>id&&!FUTURES[id]&&!modeStock('us',id)&&!modeStock('crypto',id));
  for(let i=0;i<ids.length;i+=80){const chunk=ids.slice(i,i+80);
   const rows=(await env.DB.prepare(`SELECT id,name,sector,base_price,emerging FROM stocks WHERE id IN (${chunk.map(()=>'?').join(',')})`).bind(...chunk).all()).results;
   for(const r of rows)stockMeta[r.id]=r}}
 for(const t of trades){const m=stockMeta[t.stock_id];t.sector=m?m.sector:null;t.emerging=m?m.emerging:0}
 const settled=sessions.filter(s=>s.result_json);
 const results=settled.map(s=>{try{return{...JSON.parse(s.result_json),sid:s.id}}catch(e){return null}}).filter(Boolean);
 const buys=trades.filter(t=>t.side==="buy"),opens=trades.filter(t=>t.side==="buy"||t.side==="short"),sells=trades.filter(t=>t.side==="sell"||t.side==="cover"); // 平倉含融券/做空回補，成就指標多空同口徑
 const cost=t=>Math.max(1,t.side==="cover"?t.amount+t.pnl+t.fee+t.tax:t.amount-t.fee-t.tax-t.pnl); // 回補以開空金額為成本基準，報酬率不因回補價變小而灌水
 const ret=t=>t.pnl/cost(t);
 const streak=(arr,pred)=>{let m=0,c=0;for(const x of arr){c=pred(x)?c+1:0;m=Math.max(m,c)}return m};
 const bySession={};for(const t of trades)(bySession[t.session_id]??=[]).push(t);
 const sessProfit={};for(const r of results)sessProfit[r.sid]=r.profit;
 const daily={};for(const t of sells)if(t.pnl>0)daily[t.created_at.slice(0,10)]=(daily[t.created_at.slice(0,10)]||0)+t.pnl;
 // FIFO holding days + next-day moves (bars per session, cached)
 let maxHoldWin=0,maxHoldLoss=0,knife=0,buyDip=0,sellFly=0;
 const sessMap={};for(const s of sessions)sessMap[s.id]=s;
 const barsCache={};
 for(const [sid,ts] of Object.entries(bySession)){
  const s=sessMap[sid];if(!s)continue;
   const stock=modeStockOf(s)||stockMeta[s.stock_id]||null;
  const bars=stock?genBars(stock,s.seed,s.mode,engVerOf(s.created_at)):[];barsCache[sid]=bars;
  const lotsL=[],lotsS=[];
  for(const t of ts){
   const nb=t.bar_idx+1<=s.idx?bars[t.bar_idx+1]:null; // 只算已走到的回合，不用未來K線補發
   if(nb){if(t.side==="buy"&&nb.close<t.price)buyDip++;if(t.side==="sell"&&nb.close>t.price)sellFly++}
   if(t.side==="buy")lotsL.push({qty:t.qty,idx:t.bar_idx});
   else if(t.side==="short")lotsS.push({qty:t.qty,idx:t.bar_idx});
   else{const lots=t.side==="cover"?lotsS:lotsL;let q=t.qty;while(q>0&&lots.length){const lot=lots[0],take=Math.min(q,lot.qty),hold=t.bar_idx-lot.idx;
     if(t.pnl>0)maxHoldWin=Math.max(maxHoldWin,hold);else if(t.pnl<0)maxHoldLoss=Math.max(maxHoldLoss,hold);
     if(hold<=3&&ret(t)<-0.10)knife++;
     lot.qty-=take;q-=take;if(!lot.qty)lots.shift()}}
  }
 }
 const rank=(await env.DB.prepare("SELECT COUNT(*) c FROM user_assets WHERE cash>?").bind(user.cash).first()).c+1;
 const totalUsers=(await env.DB.prepare("SELECT COUNT(*) c FROM users").first()).c;
 const winSells=sells.filter(t=>t.pnl>0),lossSells=sells.filter(t=>t.pnl<0);
 const avgWin=winSells.length?winSells.reduce((a,t)=>a+t.pnl,0)/winSells.length:0;
 const avgLoss=lossSells.length?Math.abs(lossSells.reduce((a,t)=>a+t.pnl,0)/lossSells.length):0;
 const winRate=sells.length?winSells.length/sells.length:0;
 const batch=(side,profitSign)=>Math.max(0,...Object.entries(bySession).map(([sid,ts])=>{const n=ts.filter(t=>Array.isArray(side)?side.includes(t.side):t.side===side).length;const p=sessProfit[sid];return p!=null&&Math.sign(p)===profitSign?n:0}));
 const amtOf=t=>(typeof FUTURES!=="undefined"&&FUTURES[t.stock_id])?FUTURES[t.stock_id].margin*t.qty:t.amount; // 期貨以保證金計，不用合約名目價值
 const fullRatio=trades.filter(t=>t.side==="buy").map(t=>{const s=sessMap[t.session_id];return s&&s.start_equity?(amtOf(t)+t.fee)/s.start_equity:0});

 // 韭菜傳說成就指標（後端真值：trades/sessions/種子重生行情）
 const closing=trades.filter(t=>t.side==="sell"||t.side==="cover");
 const longClose=trades.filter(t=>t.side==="sell"),shortClose=trades.filter(t=>t.side==="cover");
 let mountain=0,chaseDown=0,chaseStreak=0,dipStreak=0,addDownMax=0,sellFly15=0,rebound10=0,escapeCount=0,overnightLoss=0,marginWarn=0,maxHoldAny=0,squeezeLoss=0;
 let chaseCur=0,dipCur=0;
 for(const [sid,ts] of Object.entries(bySession)){
  const s=sessMap[sid],bars=barsCache[sid]||[];
  let prevBuyPrice=null,addCur=0;const lotsL=[],lotsS=[];
  for(const t of ts){
   const futEnd=Math.min(bars.length,(s?s.idx:0)+1);const fut5=bars.slice(t.bar_idx+1,Math.min(t.bar_idx+6,futEnd)).map(b=>b.close),fut10=bars.slice(t.bar_idx+1,Math.min(t.bar_idx+11,futEnd)).map(b=>b.close),fut20=bars.slice(t.bar_idx+1,Math.min(t.bar_idx+21,futEnd)).map(b=>b.close);
   if(t.side==="buy"){
    if(fut20.length&&Math.min(...fut20)<=t.price*0.85)mountain=1;
    const prev10=bars.slice(Math.max(0,t.bar_idx-10),t.bar_idx).map(b=>b.close);
    const chase=prev10.length>=3&&t.price>=Math.max(...prev10)*0.98;
    chaseCur=chase?chaseCur+1:0;chaseStreak=Math.max(chaseStreak,chaseCur);
    if(chase&&fut5.length&&Math.min(...fut5)<t.price)chaseDown++;
    const prev5=bars.slice(Math.max(0,t.bar_idx-5),t.bar_idx).map(b=>b.close);
    const dip=prev5.length>=3&&t.price<prev5.reduce((a,x)=>a+x,0)/prev5.length*0.97&&bars[t.bar_idx+1]&&bars[t.bar_idx+1].close<t.price;
    dipCur=dip?dipCur+1:0;dipStreak=Math.max(dipStreak,dipCur);
    if(prevBuyPrice!=null&&t.price<prevBuyPrice){addCur++;addDownMax=Math.max(addDownMax,addCur)}else addCur=0;
    prevBuyPrice=t.price;
    if(s&&s.mode!=="futures"&&t.amount>s.start_equity&&fut20.length&&Math.min(...fut20)<=t.price*0.78)marginWarn=1;
    lotsL.push({qty:t.qty,idx:t.bar_idx});
   }else if(t.side==="short"){lotsS.push({qty:t.qty,idx:t.bar_idx,price:t.price})}
   else{
    if(t.side==="sell"){
     if(fut5.length&&Math.max(...fut5)>=t.price*1.15)sellFly15=1;
     if(t.pnl<0&&fut10.length&&Math.max(...fut10)>=t.price*1.10)rebound10=1;
    }
    if(t.side==="cover"&&t.pnl<0)squeezeLoss=1;
    const lots=t.side==="sell"?lotsL:lotsS;let q=t.qty,matchedHold=null;
    while(q>0&&lots.length){const lot=lots[0],take=Math.min(q,lot.qty),hold=t.bar_idx-lot.idx;
     maxHoldAny=Math.max(maxHoldAny,hold);if(matchedHold==null)matchedHold=hold;
     lot.qty-=take;q-=take;if(!lot.qty)lots.shift()}
    if(t.side==="sell"&&matchedHold!=null){
     if(matchedHold>=5&&t.pnl>=0&&ret(t)<0.02)escapeCount++;
     if(matchedHold>=1&&matchedHold<=2&&t.pnl<0)overnightLoss++;
    }
   }
  }
 }
 const closeWins=closing.filter(t=>t.pnl>0).length;
 const longCumPos=longClose.filter(t=>t.pnl>0).reduce((a,t)=>a+t.pnl,0);
 const shortCumPos=shortClose.filter(t=>t.pnl>0).reduce((a,t)=>a+t.pnl,0);
 const cumPosAll=closing.filter(t=>t.pnl>0).reduce((a,t)=>a+t.pnl,0);
 const cumNegAll=Math.abs(closing.filter(t=>t.pnl<0).reduce((a,t)=>a+t.pnl,0));
 const totalFeeTax=trades.reduce((a,t)=>a+(t.fee||0)+(t.tax||0),0);
 const newMetrics={
  mountain,chaseDown,chaseStreak,dipStreak,addDownMax,sellFly15,rebound10,escapeCount,overnightLoss,marginWarn,maxHoldAny,squeezeLoss,
  consecCloseWins:streak(closing,t=>t.pnl>0),consecCloseLosses:streak(closing,t=>t.pnl<0),closeWins,
  stopLossCount:closing.filter(t=>t.pnl<0&&ret(t)>=-0.05).length,
  feeScore:cumPosAll>=100000?Math.min(100,totalFeeTax/cumPosAll*100):Math.min(99,cumPosAll/1000),
  dayWinTrades:closing.filter(t=>sessMap[t.session_id]&&sessMap[t.session_id].mode==="day"&&t.pnl>0).length,
  bothLoss:Object.values(bySession).some(ts=>ts.some(t=>t.side==="sell"&&t.pnl<0)&&ts.some(t=>t.side==="cover"&&t.pnl<0))?1:0,
  longCumPos,shortCumPos,bothCumPos:Math.min(longCumPos,shortCumPos),
  swingWinSessions:results.filter(r=>r.mode==="swing"&&r.profit>0).length,
  cumNet:Math.max(0,user.cash-1000000,cumPosAll-cumNegAll),
  bestSessionProfitRatio:Math.max(0,...results.map(r=>r.initialCash?r.profit/r.initialCash:0)),
  topHarvest:(results.length>0&&totalUsers>=100&&user.cash>=50000000&&rank<=Math.max(1,Math.ceil(totalUsers*0.01)))?1:0,
  zeroDrawSession:Object.entries(bySession).some(([sid,ts])=>{const cs=ts.filter(t=>t.side==="sell"||t.side==="cover");return cs.length>=3&&cs.every(t=>t.pnl>=0)&&sessProfit[sid]>0})?1:0,
 };
 const st={
  ...newMetrics,guest:results.length>=1?1:0,coinsBal:user.coins||0,sessions:results.length,buys:buys.length,sells:sells.length,buySell:Math.min(opens.length,sells.length),
  trades:trades.length,distinct:new Set(trades.map(t=>t.stock_id)).size,sectors:new Set(trades.map(t=>t.sector).filter(Boolean)).size,
  plays:results.length,winSessions:results.filter(r=>r.profit>0).length,
  maxTradesSession:Math.max(0,...Object.values(bySession).map(ts=>ts.length)),
  sellWins:winSells.length,sellLosses:lossSells.length,
  maxPnl:Math.max(0,...sells.map(t=>t.pnl)),cumPos:winSells.reduce((a,t)=>a+t.pnl,0),cumNeg:Math.abs(lossSells.reduce((a,t)=>a+t.pnl,0)),
  cash:user.cash,maxDailyPos:Math.max(0,...Object.values(daily)),
  consecWinSessions:streak(results,r=>r.profit>0),consecSellWins:streak(sells,t=>t.pnl>0),consecSellLosses:streak(sells,t=>t.pnl<0),
  rankTop10:(results.length>0&&totalUsers>=100&&user.cash>=5000000&&rank<=10)?1:0,rank1:(results.length>0&&totalUsers>=100&&user.cash>=10000000&&rank===1)?1:0,top1pct:(results.length>0&&totalUsers>=100&&user.cash>=5000000&&rank/totalUsers<=0.01)?1:0,
  maxSellRet:Math.max(0,...sells.map(ret)),ret15Count:sells.filter(t=>ret(t)>=0.15).length,
  tradesProfitSession:Math.max(0,...Object.entries(bySession).map(([sid,ts])=>(sessProfit[sid]>0?ts.length:0))),
  maxHoldWin,maxHoldLoss,batchBuyWin:batch("buy",1),batchSellWin:batch(["sell","cover"],1),batchBuyLoss:batch("buy",-1),
  perfectSession:Object.values(bySession).some(ts=>{const ss=ts.filter(t=>t.side==="sell"||t.side==="cover");return ss.length>=3&&ss.every(t=>t.pnl>0)})?1:0,
  perfect10:Object.values(bySession).some(ts=>{const ss=ts.filter(t=>t.side==="sell"||t.side==="cover");return ss.length>=10&&ss.every(t=>t.pnl>0)})?1:0,
  smallLoss:lossSells.some(t=>ret(t)>=-0.05)?1:0,
  riskStreak:streak(sells,t=>ret(t)>-0.05),
  rebound:results.some((r,i)=>r.profit<0&&results.slice(i+1).some(x=>x.profit>0))?1:0,
  score77:Math.min(trades.length/300,winRate/0.65)*100,
  maxAmount:Math.max(0,...trades.map(t=>amtOf(t))),cumAmount:trades.reduce((a,t)=>a+amtOf(t),0),
  fullBuy:fullRatio.some(r=>(r>=0.9&&r<=1.05)||r>=2.25)?1:0,
  heavyWin:trades.some(t=>{if(t.side!=="buy"||!sessMap[t.session_id]||!(sessProfit[t.session_id]>0))return false;const r=(amtOf(t)+t.fee)/sessMap[t.session_id].start_equity;return (r>=0.8&&r<=1.05)||r>=2.0})?1:0,
  whaleWin:trades.some(t=>{if(t.side!=="buy"||!sessMap[t.session_id]||!(sessProfit[t.session_id]>0))return false;const r=(amtOf(t)+t.fee)/sessMap[t.session_id].start_equity;return (r>=0.95&&r<=1.05)||r>=2.375})?1:0,
  sessionLoss10:results.some(r=>r.returnRate<=-0.10)?1:0,sessionLoss50:results.some(r=>r.returnRate<=-0.50)?1:0,
  knifeCount:knife,bigLossStreak:streak(sells,t=>ret(t)<-0.10),buyDipCount:buyDip,sellFlyCount:sellFly,
  score145:Math.min(user.cash/10000000,results.length/100)*100,
  maxSessionProfit:Math.max(0,...results.map(r=>r.profit)),
  score155:Math.min(winSells.length/300,winRate/0.75)*100,
  rrRatio:sells.length>=50&&avgLoss>0?avgWin/avgLoss:0,
  firstSessionRet:results.length?Math.max(0,results[0].returnRate):0,
  bestSessionRet:Math.max(0,...results.map(r=>r.returnRate)),
  smallBig:sells.some(t=>cost(t)<100000&&t.pnl>1000000)?1:0,
  lastHit:Math.max(0,...Object.values(bySession).map(ts=>{const ss=ts.filter(t=>t.side==="sell"||t.side==="cover");return ss.length?ret(ss[ss.length-1]):0})),
  emergingRet:Math.max(0,...sells.filter(t=>t.emerging).map(ret)),
  emergingDistinct:new Set(trades.filter(t=>t.emerging).map(t=>t.stock_id)).size,
  score199:Math.min(user.cash/100000000,(results.length>0&&totalUsers>=100&&rank<=10)?1:0)*100,
 };
 return st;
}
async function grantAchievements(env,user){ // 僅結算同步與成就頁必要更新時呼叫，平時同步不打（本機快取顯示）
   const st=await achStats(env,user);
   const already=new Set((await env.DB.prepare("SELECT ach_id FROM user_achievements WHERE user_id=?").bind(user.id).all()).results.map(r=>r.ach_id));
   const RAR_RANK={'神話':6,'終極':5,'傳說':4,'史詩':3,'稀有':2,'進階':1,'普通':0};
   const PLAY_GATE={'普通':1,'進階':5,'稀有':10,'史詩':25,'傳說':50,'終極':75,'神話':100};
   const list=ACH_DEFS.map(([id,cat,icon,name,desc,title,rarity,coins,metric,target,fmtType])=>{
     const gate=PLAY_GATE[rarity]||1;
     const curRaw=st[metric]||0,unlocked=already.has(id)||(curRaw>=target&&(st.plays||0)>=gate),hidden=cat==='隱藏與傳說'&&!unlocked;
     const plays=st.plays||0,progress=hidden?0:unlocked?100:Math.max(0,Math.min(100,Math.min(target?curRaw/target:1,gate?plays/gate:1)*100));
     return{id,cat,icon:hidden?'❓':icon,name:hidden?'???':name,desc:hidden?'隱藏成就，解鎖後揭曉':desc+(gate>1?'（需完成 '+gate+' 場結算）':''),title:hidden?'???':title,rarity,coins,cur:hidden?0:(unlocked?target:Math.min(curRaw,target)),target:hidden?1:target,unlocked,fmtType,hidden,gate,plays,progress,remain:hidden?0:Math.max(0,target-curRaw),gateRemain:Math.max(0,gate-plays)}});
   list.sort((a,b)=>(RAR_RANK[a.rarity]??0)-(RAR_RANK[b.rarity]??0)||a.id-b.id); // 稀有度低→高（普通→神話，反向排序）
   // 首次解鎖才發法人幣，帳本留痕，防重複；結算瘦身：成就紀錄逐個寫（紀錄本身），法人幣更新與帳本合併成一次（ref 列全部成就 id 可追溯，金額=總和），前端清單/每成就幣數不變
   const newlyUnlocked=[];
   const cand=list.filter(a=>a.unlocked&&!already.has(a.id));
   if(cand.length){
     const insRes=await env.DB.batch(cand.map(a=>env.DB.prepare("INSERT OR IGNORE INTO user_achievements(user_id,ach_id,coins,unlocked_at) VALUES(?,?,?,datetime('now'))").bind(user.id,a.id,a.coins)));
     cand.forEach((a,i)=>{if(insRes[i].meta.changes)newlyUnlocked.push({id:a.id,name:a.name,coins:a.coins})}); // 並發重複解鎖以 INSERT OR IGNORE 實際寫入者為準，不重複發幣
     const achCoins=newlyUnlocked.reduce((sum,a)=>sum+a.coins,0);
     if(achCoins){
       await env.DB.prepare("UPDATE user_assets SET coins=coins+?,updated_at=datetime('now') WHERE user_id=?").bind(achCoins,user.id).run();
       const bal=await env.DB.prepare("SELECT coins FROM user_assets WHERE user_id=?").bind(user.id).first();
       await env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"achievement_coins",achCoins,bal.coins,"ach:"+newlyUnlocked.map(a=>a.id).join(",")).run();
     }
   }
   const me2=await env.DB.prepare("SELECT a.coins,u.title_ach FROM user_assets a JOIN users u ON u.id=a.user_id WHERE a.user_id=?").bind(user.id).first();
   return {coins:me2.coins,selectedTitle:me2.title_ach||null,unlocked:list.filter(a=>a.unlocked).length,total:list.length,newlyUnlocked,list};
}

/* 房地產：後端權威目錄/價格/扣款/租金（前端僅顯示與送意圖） */
const LAND_CAP=100;
// 地標榜首持有（v193，取代周邊8塊領500）：7 榜各配 1 地標（2026-12-20 從 24 地標隨機抽定、固定對應），各榜第一名自動持有、換榜轉移，其餘 17 地標不可取得；不計入持有上限與地產市值，不可掛牌/強制收購，租金歸持有人
const LANDMARK_BOARDS=[["cash","資產榜",543],["weekly","本週獲利榜",58],["swing","波段報酬榜",411],["day","當沖勝率榜",62],["futures","期貨報酬榜",261],["us","美股報酬榜",324],["land","地產榜",649]];
const LANDMARK_BOARD_OF={};for(const [b,label,pid] of LANDMARK_BOARDS)LANDMARK_BOARD_OF[pid]={board:b,label};
const LANDMARK_IDS=LAND_PLOTS.filter(pl=>pl.type==="landmark").map(pl=>pl.id);
const isLandmarkId=id=>LANDMARK_IDS.includes(id); // 每人持有地塊上限（2026-12-20 Huang 指示 50→100；已超額者不沒收，降到上限以下前不可再買入）
let landsEnsuredAt=0;
const LAND_CATALOG_V=LAND_PLOTS.length+":"+LAND_PLOTS.reduce((h,p)=>((h*31+(p.price/1000000))%1000000007),7); // 目錄指紋：逐塊雜湊（京級總和會超出 JS 安全整數、加總指紋對小改價不敏感，改雜湊確保任一地價變更即改變）
async function ensureLands(env){
 if(Date.now()-landsEnsuredAt<600000)return; // 同 isolate 10 分鐘內不重跑校正（地塊目錄只隨部署變更，部署即新 isolate）
 try{const v=await env.DB.prepare("SELECT v FROM app_meta WHERE k='lands_catalog'").first();
  if(v&&v.v===LAND_CATALOG_V){landsEnsuredAt=Date.now();return}}catch(e){/* app_meta 未建，跑一次校正 */}
 // 目錄未變更時只讀 app_meta 一列；以下全量校正（數地塊/掃未售地）僅目錄變更後跑一次
 const c=await env.DB.prepare("SELECT COUNT(*) c FROM lands").first();
 if(c.c<LAND_PLOTS.length){
  const stmts=LAND_PLOTS.map(pl=>env.DB.prepare("INSERT OR IGNORE INTO lands(plot_id,owner_id,price,level) VALUES(?,NULL,?,?)").bind(pl.id,pl.price,pl.type==="landmark"?1:0));
  for(let i=0;i<stmts.length;i+=40)await env.DB.batch(stmts.slice(i,i+40));
 }
 // 初始配置校正：未售出的非地標地塊一律空地（level 0、無建築類型）；已售出/已建造者不動
 const lmIds=LAND_PLOTS.filter(pl=>pl.type==="landmark").map(pl=>pl.id).join(",");
 await env.DB.prepare(`UPDATE lands SET level=0,building_type=NULL WHERE owner_id IS NULL AND plot_id NOT IN (${lmIds}) AND (level!=0 OR building_type IS NOT NULL)`).run();
 // 地價調整同步：未售出地塊價格更新為目錄新價（已售出者保留購入價，不追溯）
 const unowned=(await env.DB.prepare("SELECT plot_id,price FROM lands WHERE owner_id IS NULL").all()).results;
 const stale=unowned.filter(r=>{const pl=landPlot(r.plot_id);return pl&&r.price!==pl.price});
 if(stale.length){const stmts=stale.map(r=>env.DB.prepare("UPDATE lands SET price=? WHERE plot_id=? AND owner_id IS NULL").bind(landPlot(r.plot_id).price,r.plot_id));
  for(let i=0;i<stmts.length;i+=40)await env.DB.batch(stmts.slice(i,i+40));}
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS app_meta(k TEXT PRIMARY KEY,v TEXT)").run();
 await env.DB.prepare("INSERT OR REPLACE INTO app_meta(k,v) VALUES('lands_catalog',?)").bind(LAND_CATALOG_V).run();
 landsEnsuredAt=Date.now();
}
async function syncLandCount(env,uid){
 const c=await env.DB.prepare(`SELECT COUNT(*) c FROM lands WHERE owner_id=? AND plot_id NOT IN (${LANDMARK_IDS.join(",")})`).bind(uid).first(); // 地標榜首持有不計入地產榜/上限
 await env.DB.prepare("INSERT INTO player_records(user_id,mode,land_count) VALUES(?,'swing',?) ON CONFLICT(user_id,mode) DO UPDATE SET land_count=excluded.land_count").bind(uid,c.c).run();
 return c.c;
}
async function boardLeader(env,type){ // 各榜第一名，排序口徑與 /leaderboard 完全一致
 const ws=weekStartTaipei();let sql,binds=[];
 if(type==="cash")sql="SELECT u.id,u.name FROM users u JOIN user_assets a ON a.user_id=u.id ORDER BY a.cash DESC,u.created_at ASC,u.id ASC LIMIT 1";
 else if(type==="weekly"){sql="SELECT u.id,u.name FROM weekly_profit w JOIN users u ON u.id=w.user_id WHERE w.week_start=? AND w.profit>0 ORDER BY w.profit DESC,w.plays DESC,u.created_at ASC,u.id ASC LIMIT 1";binds=[ws]} // 獲利榜地標門檻（v197 Huang 拍板）：獲利>0 才持有，無正獲利榜首為 null、地標無主；排行榜顯示不改
 else{const COLS={swing:["r.best_swing_profit","swing"],day:["r.winrate_day","day"],futures:["r.best_futures_profit","futures"],us:["r.best_us_profit","us"],land:["r.land_count","swing"]};
  const [col,rmode]=COLS[type];const dayCond=type==="day"?" AND r.plays>=10":"";const dayOrder=type==="day"?"r.winrate_day DESC,r.plays DESC,r.wins DESC,":"";
  const profitCond=["swing","futures","us"].includes(type)?` AND ${col}>0`:""; // 波段/期貨/美股最佳獲利同加 >0 門檻；資產/當沖/地產榜不動
  sql=`SELECT u.id,u.name FROM users u JOIN user_assets a ON a.user_id=u.id JOIN player_records r ON r.user_id=u.id AND r.mode='${rmode}' WHERE ${col} IS NOT NULL${dayCond}${profitCond} ORDER BY ${dayOrder}${col} DESC,a.cash DESC,u.created_at ASC,u.id ASC LIMIT 1`}
 return await env.DB.prepare(sql).bind(...binds).first()||null;
}
let lmCheckAt=0; // isolate 內 30 分鐘節流，DB marker 再擋跨 isolate 重複跑
async function syncLandmarks(env){ // 地標榜首檢查：30 分鐘一次（Huang 指示降低後台負擔），換榜後最多 30 分鐘轉移；只在換人時寫入
 if(Date.now()-lmCheckAt<1800000)return[];lmCheckAt=Date.now();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS app_meta(k TEXT PRIMARY KEY,v TEXT)").run();
 const upd=await env.DB.prepare("UPDATE app_meta SET v=datetime('now') WHERE k='landmark_check_at' AND v<=datetime('now','-30 minutes')").run();
 if(!upd.meta.changes){const ins=await env.DB.prepare("INSERT OR IGNORE INTO app_meta(k,v) VALUES('landmark_check_at',datetime('now'))").run();if(!ins.meta.changes)return[]}
 const done=[];
 for(const [board,label,pid] of LANDMARK_BOARDS){
  const leader=await boardLeader(env,board);
  const row=await env.DB.prepare("SELECT owner_id,last_rent_at,version FROM lands WHERE plot_id=?").bind(pid).first();
  if(!row)continue;
  const toId=leader?leader.id:null;
  if(row.owner_id===toId)continue;
  const plot=landPlot(pid);let accrued=0;
  if(row.owner_id&&row.last_rent_at){const days=Math.min(7,Math.floor((Date.now()-Date.parse(row.last_rent_at.replace(" ","T")+"Z"))/864e5));if(days>0)accrued=landRentPerDay(plot,1,null)*days} // 轉移時已累積整天租金結給舊持有人（land_pending 領取），新持有人從轉移時起算
  const claim=await env.DB.prepare("UPDATE lands SET owner_id=?,list_price=NULL,force_cooldown_until=NULL,acquired_at=datetime('now'),last_rent_at=datetime('now'),version=version+1 WHERE plot_id=? AND version=?").bind(toId,pid,row.version).run();
  if(!claim.meta.changes)continue; // 並發已處理，下次檢查再對齊
  if(accrued>0&&row.owner_id)await env.DB.prepare("INSERT INTO land_pending(id,user_id,amount,ref,created_at) VALUES(?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),row.owner_id,accrued,"landmark:"+pid).run();
  await env.DB.prepare("INSERT INTO landmark_transfers(id,board,plot_id,from_user,to_user,accrued_rent,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),board,pid,row.owner_id,toId,accrued).run();
  done.push({board,label,plotId:pid,from:row.owner_id,to:toId,toName:leader?leader.name:null,accrued});
 }
 if(done.length)landsRowsCache.t=0;
 return done;
}
async function activeCashSession(env,uid){return await env.DB.prepare("SELECT id FROM market_sessions WHERE user_id=? AND mode NOT IN ('challenge','daily') AND COALESCE(state,'PLAYING') IN ('PLAYING','SETTLING')").bind(uid).first()} // 挑戰賽/每日挑戰固定資金不動現金，進行中買地收租不受影響
async function claimLandMoney(env,user){
 let rent=0,pending=0;
 if(await activeCashSession(env,user.id))return{rent:0,pending:0}; // 交易場進行中資產已投入場次，租金/售款延後結算後領取，防結算覆寫資產造成免費買地/租金消失
 const delRows=(await env.DB.prepare("DELETE FROM land_pending WHERE user_id=? RETURNING amount").bind(user.id).all()).results; // 原子領取：並發新入帳不會被刪掉未付
 pending=delRows.reduce((s,r)=>s+r.amount,0);
 if(pending>0){
   await env.DB.prepare("UPDATE user_assets SET cash=cash+?,updated_at=datetime('now') WHERE user_id=?").bind(pending,user.id).run();
   const bal=await env.DB.prepare("SELECT cash FROM user_assets WHERE user_id=?").bind(user.id).first();
   await env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"land_sale",pending,bal.cash,"land_pending").run();
 }
 const mine=(await env.DB.prepare("SELECT * FROM lands WHERE owner_id=?").bind(user.id).all()).results;
 for(const row of mine){
  const plot=landPlot(row.plot_id);if(!plot)continue;
  const from=row.last_rent_at?Date.parse(row.last_rent_at.replace(" ","T")+"Z"):Date.now();
  const days=Math.min(7,Math.floor((Date.now()-from)/864e5));
  if(days>0){const next=new Date(from+days*864e5).toISOString().slice(0,19).replace("T"," ");
   // 原子搶領：以舊 last_rent_at 為條件，並發請求只有一個能領到這段租金
   const claim=row.last_rent_at
    ?await env.DB.prepare("UPDATE lands SET last_rent_at=? WHERE plot_id=? AND owner_id=? AND last_rent_at=?").bind(next,row.plot_id,user.id,row.last_rent_at).run()
    :await env.DB.prepare("UPDATE lands SET last_rent_at=? WHERE plot_id=? AND owner_id=? AND last_rent_at IS NULL").bind(next,row.plot_id,user.id).run();
   if(claim.meta.changes)rent+=landRentPerDay(plot,row.level,row.building_type)*days;}
 }
 if(rent>0){
  await env.DB.prepare("UPDATE user_assets SET cash=cash+?,peak_cash=MAX(COALESCE(peak_cash,0),cash+?),updated_at=datetime('now') WHERE user_id=?").bind(rent,rent,user.id).run();
  const bal=await env.DB.prepare("SELECT cash FROM user_assets WHERE user_id=?").bind(user.id).first();
  await env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"land_rent",rent,bal.cash,"rent").run();
 }
 return{rent,pending};
}
function landInvested(plot,row){const bt=row.building_type||(row.level>0?"apartment":null);let v=0;if(bt&&plot.type!=="landmark")for(let lv=0;lv<row.level;lv++)v+=landBuildCost(plot,lv,bt);return v} // 建築累積投入（與地產市值同口徑：各級造價加總）
function landValuation(plot,row){return row.price+landInvested(plot,row)} // 地產估值＝土地購入價＋建築投入
function landForcePrice(plot,row){return Math.max(row.price*5,landValuation(plot,row)*2)} // 強制收購＝max(土地購入價×5, 估值×2)，避免低價繼承高租金建築
async function landsView(env,user,extra={},onlyId=null){

 await ensureLands(env);
 let rows;
 if(onlyId==null){
  if(!landsRowsCache.rows||Date.now()-landsRowsCache.t>=15000)
   landsRowsCache={t:Date.now(),rows:(await env.DB.prepare("SELECT l.*,u.name owner_name,u.name_color owner_color FROM lands l LEFT JOIN users u ON u.id=l.owner_id ORDER BY l.plot_id").all()).results};
  rows=landsRowsCache.rows;
 }else{landsRowsCache.t=0; // 地塊異動後全量快取失效，下次開地圖重抓
  rows=(await env.DB.prepare("SELECT l.*,u.name owner_name,u.name_color owner_color FROM lands l LEFT JOIN users u ON u.id=l.owner_id WHERE l.plot_id=?").bind(onlyId).all()).results}
 const a=await env.DB.prepare("SELECT cash,coins FROM user_assets WHERE user_id=?").bind(user.id).first();
 const mine=onlyId==null?rows.filter(r=>r.owner_id===user.id)
  :(await env.DB.prepare("SELECT plot_id,price,level,building_type FROM lands WHERE owner_id=?").bind(user.id).all()).results;
 const landValue=mine.reduce((sum,r)=>{const pl=landPlot(r.plot_id);if(pl&&pl.type==="landmark")return sum;let v=r.price;if(pl&&r.level>0){const bt=r.building_type||"apartment";for(let lv=0;lv<r.level;lv++)v+=landBuildCost(pl,lv,bt)}return sum+v},0); // 地產市值＝購入價＋建造/升級投入（地標榜首榮譽持有不計市值），與 /me 同口徑
 const myCount=mine.filter(r=>!isLandmarkId(r.plot_id)).length; // 地標不計入持有上限
 return{ok:true,...extra,cash:a.cash,coins:a.coins,myCount,landCap:LAND_CAP,myValue:landValue,landValue,totalAssets:a.cash+landValue,landmark:{boards:LANDMARK_BOARDS.map(([board,label,pid])=>({board,label,plotId:pid,name:landPlot(pid).name,rentPerDay:landRentPerDay(landPlot(pid),1,null)}))},
  plots:rows.map(r=>{const pl=landPlot(r.plot_id);const bt=r.building_type||(r.level>0&&pl.type!=="landmark"?"apartment":null);const cd=r.force_cooldown_until?Date.parse(r.force_cooldown_until.replace(" ","T")+"Z"):null;return{id:r.plot_id,owner:r.owner_name||null,ownerColor:r.owner_color||null,mine:r.owner_id===user.id,price:r.price,invested:landInvested(pl,r),valuation:landValuation(pl,r),forcePrice:landForcePrice(pl,r),listPrice:r.list_price,level:r.level,buildingType:bt,rentPerDay:landRentPerDay(pl,r.level,bt),forceCooldownUntil:cd&&cd>Date.now()?cd:null,lmBoard:(LANDMARK_BOARD_OF[r.plot_id]||{}).board||null,lmBoardLabel:(LANDMARK_BOARD_OF[r.plot_id]||{}).label||null}})};
}
async function debitCash(env,uid,amount,kind,ref){
 const up=await env.DB.prepare("UPDATE user_assets SET cash=cash-?,updated_at=datetime('now') WHERE user_id=? AND cash>=?").bind(amount,uid,amount).run();
 if(!up.meta.changes)return false;
 const bal=await env.DB.prepare("SELECT cash FROM user_assets WHERE user_id=?").bind(uid).first();
 await env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),uid,kind,-amount,bal.cash,ref).run();
 return true;
}
async function claimDailyLogin(env,user){
 const dates=await env.DB.prepare("SELECT date('now','+8 hours') today,date('now','+8 hours','-1 day') yesterday").first(); // 以台北日期為準
 const prev=await env.DB.prepare("SELECT streak_day FROM daily_login_rewards WHERE user_id=? AND reward_date=?").bind(user.id,dates.yesterday).first();
 const day=prev?prev.streak_day+1:1,coins=100; // 第一天法人幣 100；之後每日同額、連續天數遞增，斷簽重置第一天
 const ins=await env.DB.prepare("INSERT OR IGNORE INTO daily_login_rewards(user_id,reward_date,streak_day,coins,claimed_at) VALUES(?,?,?,?,datetime('now'))").bind(user.id,dates.today,day,coins).run();
 if(!ins.meta.changes){const cur=await env.DB.prepare("SELECT streak_day FROM daily_login_rewards WHERE user_id=? AND reward_date=?").bind(user.id,dates.today).first();const bal=await env.DB.prepare("SELECT coins FROM user_assets WHERE user_id=?").bind(user.id).first();return{claimed:false,day:cur?cur.streak_day:day,coins:0,balance:bal?bal.coins:user.coins,date:dates.today}}
 await env.DB.prepare("UPDATE user_assets SET coins=coins+?,updated_at=datetime('now') WHERE user_id=?").bind(coins,user.id).run();
 const bal=await env.DB.prepare("SELECT coins FROM user_assets WHERE user_id=?").bind(user.id).first();
 await env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"daily_login_coins",coins,bal.coins,"daily:"+dates.today).run();
 return{claimed:true,day,coins,balance:bal.coins,date:dates.today};
}

/* ===== v200 五功能後端：每日挑戰 / 轉生 / 每日任務 / 新手引導（分享卡純前端） ===== */
const taipeiDay=(offset=0,d=new Date())=>new Date(d.getTime()+8*3600e3+offset*864e5).toISOString().slice(0,10); // 台北日期 YYYY-MM-DD（offset=-1 為昨日）
const dayBoundsUtc=day=>{const a=Date.parse(day+"T00:00:00+08:00");return[new Date(a).toISOString().slice(0,19).replace("T"," "),new Date(a+864e5).toISOString().slice(0,19).replace("T"," ")]}; // 台北日界→UTC 字串範圍（settled_at/created_at 為 UTC），比照 weekBoundsUtc
const hash32=str=>{let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}; // FNV-1a，日期字串→決定性種子/選股/任務輪替（全服同日一致，不查 DB）
const dailySeedOf=day=>hash32("t4-daily-seed:"+day);
const dailyProbeOf=(day,maxRowid)=>maxRowid>0?1+(hash32("t4-daily-stock:"+day)%maxRowid):1; // rowid 探測選股，同 /session/start 隨機選股做法但以日期 hash 決定
const dailyRewardOf=(rank,ret)=>Math.max(rank===1?500:rank===2?300:rank===3?200:(rank>=4&&rank<=10)?100:0,ret>0?20:0); // 名次獎與報酬率為正參與獎取高不疊加
const REBIRTH_MIN=1000000000000; // 轉生門檻現金 1 兆
const REBIRTH_TITLES=["重生韭菜","二轉法人","三生三世","輪迴交易員","不死法人"];
const rebirthTitleOf=n=>n>=5?REBIRTH_TITLES[4]:n>=1?REBIRTH_TITLES[n-1]:null; // 後端回稱號字串，前端直接顯示（/me、排行榜、/rebirth 同口徑）
const TASK_POOL=[ // 每日任務池：settle1 保底每日必出，其餘 5 個依日期 hash 輪替選 2，全服同日同任務
 {id:"settle1",name:"完成 1 場結算",target:1},
 {id:"settle3",name:"完成 3 場結算",target:3},
 {id:"profit1",name:"獲利結算 1 場",target:1},
 {id:"land1",name:"買地或領租金",target:1},
 {id:"daily1",name:"完成每日挑戰",target:1},
 {id:"challenge1",name:"完成 1 場挑戰賽",target:1}];
const TASK_REWARD=40,TASK_ALL_REWARD=50;
const tasksOfDay=day=>{const others=TASK_POOL.slice(1),h=hash32("t4-tasks:"+day),i=h%others.length,j=(i+1+((h>>>8)%(others.length-1)))%others.length;
 return[TASK_POOL[0],others[i],others[j]].map(t=>({...t,reward:TASK_REWARD}))}; // i≠j 保證兩任務不同，日期決定、簡單可預期
const GUIDE_MODES=[["swing","波段"],["day","當沖"],["futures","期貨"],["us","美股"],["crypto","虛擬幣"],["challenge","挑戰賽"]];
const GUIDE_REWARD=50,GUIDE_ALL_REWARD=200;
async function dailyStockOf(env,day){ // 今日股票：MAX(rowid)＋rowid 探測各 1 列，不全表掃、不用 ORDER BY RANDOM
 const mx=await env.DB.prepare("SELECT MAX(rowid) m FROM stocks").first();
 const probe=dailyProbeOf(day,mx.m||0);
 return await env.DB.prepare("SELECT * FROM stocks WHERE rowid>=? ORDER BY rowid LIMIT 1").bind(probe).first()
  ||await env.DB.prepare("SELECT * FROM stocks ORDER BY rowid LIMIT 1").first();}
async function dailyRankOf(env,day,row){ // 名次：報酬率高者優先；同報酬率 settled_at 先者優先；再同秒以 user_id 字典序定序（榜單 ORDER BY 同口徑）
 const r=await env.DB.prepare("SELECT COUNT(*) c FROM daily_challenge WHERE day=? AND state='settled' AND (return_rate>? OR (return_rate=? AND (settled_at<? OR (settled_at=? AND user_id<?))))")
  .bind(day,row.return_rate,row.return_rate,row.settled_at,row.settled_at,row.user_id).first();
 return r.c+1;}
async function grantCoins(env,user,coins,kind,ref){ // 法人幣入帳＋帳本同 batch 原子（balance_after 以 UPDATE 後餘額 SELECT 寫入）；回最新餘額
 await env.DB.batch([
  env.DB.prepare("UPDATE user_assets SET coins=coins+?,updated_at=datetime('now') WHERE user_id=?").bind(coins,user.id),
  env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) SELECT ?,user_id,?,?,coins,?,datetime('now') FROM user_assets WHERE user_id=?")
   .bind(crypto.randomUUID(),kind,coins,ref,user.id)]);
 const bal=await env.DB.prepare("SELECT coins FROM user_assets WHERE user_id=?").bind(user.id).first();
 return bal?bal.coins:(user.coins||0)+coins;}
async function taskProgressOf(env,user,day){ // 進度後端判定：今日結算（idx_sessions_user_settled 範圍）、地產帳本（idx_ledger_user 範圍）、每日挑戰列（PK）
 const [wb,we]=dayBoundsUtc(day);
 const [sess,land,daily,claims]=await Promise.all([
  env.DB.prepare("SELECT mode,result_json FROM market_sessions WHERE user_id=? AND result_json IS NOT NULL AND settled_at>=? AND settled_at<?").bind(user.id,wb,we).all(),
  env.DB.prepare("SELECT COUNT(*) c FROM asset_ledger WHERE user_id=? AND kind IN ('land_buy','land_force_buy','land_rent') AND created_at>=? AND created_at<?").bind(user.id,wb,we).first(),
  env.DB.prepare("SELECT state FROM daily_challenge WHERE day=? AND user_id=?").bind(day,user.id).first(),
  env.DB.prepare("SELECT task_id FROM daily_task_claims WHERE day=? AND user_id=?").bind(day,user.id).all()]);
 const rows=sess.results;
 const profitWins=rows.filter(r=>{try{return JSON.parse(r.result_json).profit>0}catch(e){return false}}).length;
 const prog={settle1:rows.length,settle3:rows.length,profit1:profitWins,land1:land.c,
  daily1:daily&&daily.state==="settled"?1:0,challenge1:rows.filter(r=>r.mode==="challenge").length};
 return{prog,claimed:new Set(claims.results.map(r=>r.task_id))};}
async function guideStateOf(env,user){ // 完成判定用 player_records.plays（結算 batch 同步累計＝各 mode 已結算場數，PK 前綴 ≤7 列），不掃 market_sessions 全歷史
 const [recs,claims]=await Promise.all([
  env.DB.prepare("SELECT mode,plays FROM player_records WHERE user_id=?").bind(user.id).all(),
  env.DB.prepare("SELECT mode FROM guide_claims WHERE user_id=?").bind(user.id).all()]);
 const plays={};for(const r of recs.results)plays[r.mode]=r.plays;
 const claimed=new Set(claims.results.map(r=>r.mode));
 const modes=GUIDE_MODES.map(([mode,name])=>({mode,name,done:(plays[mode]||0)>0,claimed:claimed.has(mode),reward:GUIDE_REWARD}));
 return{modes,allDone:modes.every(m=>m.done),allClaimed:claimed.has("all")};}

export default{async fetch(req,env){
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 const url=new URL(req.url),p=url.pathname;
 try{
  await ensureSessCols(env);
  if(p==="/health")return J({ok:true,service:"fourth-api"});
  if(p==="/market/status"&&req.method==="GET"){
   if(Date.now()-statusCache.t>=60000){
    const t=await env.DB.prepare("SELECT COUNT(*) c FROM market_sessions WHERE created_at>=datetime('now','+8 hours','start of day','-8 hours') AND created_at<datetime('now','+8 hours','start of day','+16 hours')").first(); // 台北今日範圍走 idx_sessions_created，不逐列 date() 掃全表
    statusCache={t:Date.now(),todaySessions:t.c}}
   return J({ok:true,marketOpen:true,todaySessions:statusCache.todaySessions,online:await onlineCount(env)});
  }
  const body=req.method==="POST"?await req.json().catch(()=>({})): {};
  if(p==="/presence"&&req.method==="POST"){
   await ensurePresence(env);
   const visitorId=String(body.visitorId||"");
   const validVisitor=/^[A-Za-z0-9-]{8,64}$/.test(visitorId);
   const u=await auth(env,req);
   if(u){
    const stmts=[env.DB.prepare("INSERT INTO presence(identity,user_id,visitor_id,last_seen) VALUES(?,?,?,datetime('now')) ON CONFLICT(identity) DO UPDATE SET last_seen=datetime('now'),visitor_id=excluded.visitor_id").bind("u:"+u.id,u.id,validVisitor?visitorId:null)];
    if(validVisitor)stmts.push(env.DB.prepare("DELETE FROM presence WHERE identity=?").bind("v:"+visitorId));
    await env.DB.batch(stmts);
   }else{
    if(!validVisitor)return err("缺少訪客識別碼");
    await env.DB.prepare("INSERT INTO presence(identity,user_id,visitor_id,last_seen) VALUES(?,NULL,?,datetime('now')) ON CONFLICT(identity) DO UPDATE SET last_seen=datetime('now')").bind("v:"+visitorId,visitorId).run();
   }
   return J({ok:true,online:await onlineCount(env)});
  }
  if(p==="/feedback"&&req.method==="POST"){
   const u=await auth(env,req);if(!u)return err("未登入",401);
   const text=String(body.text||"").trim().slice(0,2000); // 上限 2000 字（原 500 會截斷詳細 bug 回報）
   if(!text)return err("請輸入反饋內容");
   const fbToday=await env.DB.prepare("SELECT COUNT(*) c FROM feedback WHERE user_id=? AND created_at>=datetime('now','+8 hours','start of day','-8 hours') AND created_at<datetime('now','+8 hours','start of day','+16 hours')").bind(u.id).first().catch(()=>({c:0})); // 台北今日範圍走 idx_feedback_user_created
   if(fbToday.c>=20)return err("今日意見反饋已達上限（20 則）",429);
   await env.DB.prepare("INSERT INTO feedback(id,user_id,name,text,created_at,kind) VALUES(?,?,?,?,datetime('now'),'user')").bind(crypto.randomUUID(),u.id,u.name,text).run();
   return J({ok:true});
  }
  if(p==="/feedback/settle-auto"&&req.method==="POST"){ // 結算失敗系統自動回報：前端送診斷、後端驗證場次屬本人，同場次只記一筆、每日上限5筆
   const u=await auth(env,req);if(!u)return err("未登入",401);
   const sid=String(body.sessionId||"").slice(0,64);if(!sid)return err("缺少場次",400);
   const sessRow=await env.DB.prepare("SELECT id,mode,stock_id,state FROM market_sessions WHERE id=? AND user_id=?").bind(sid,u.id).first();
   if(!sessRow)return err("場次不存在",404);
   const today=await env.DB.prepare("SELECT COUNT(*) c FROM feedback WHERE user_id=? AND kind='settle_auto' AND created_at>=datetime('now','+8 hours','start of day','-8 hours') AND created_at<datetime('now','+8 hours','start of day','+16 hours')").bind(u.id).first();
   if(today.c>=5)return J({ok:true,recorded:false,reason:"daily_limit"});
   const errMsg=String(body.error||"").slice(0,500).replace(/[\u0000-\u001f]/g," ");
   const tc=Math.max(0,Math.min(10000,Math.floor(Number(body.tradeCount)||0))),fi=Math.max(0,Math.min(1000,Math.floor(Number(body.finalIdx)||0)));
   const text="[系統自動回報] 結算失敗\n場次："+sid+"\n模式："+sessRow.mode+"\n標的："+sessRow.stock_id+"\n場次狀態："+(sessRow.state||"")+"\n交易筆數："+tc+"\nK棒位置："+fi+"\n錯誤："+errMsg;
   const ins=await env.DB.prepare("INSERT OR IGNORE INTO feedback(id,user_id,name,text,created_at,kind,ref) VALUES(?,?,?,?,datetime('now'),'settle_auto',?)").bind(crypto.randomUUID(),u.id,u.name,text,"settle:"+sid).run();
   return J({ok:true,recorded:!!ins.meta.changes});
  }
  if(p==="/auth/register"&&req.method==="POST"){
   if(await authRateLimited(env,req,"register",30))return err("嘗試次數過多，請 10 分鐘後再試",429);
   const name=String(body.name||"").trim().slice(0,12),code=String(body.code||"").trim().toUpperCase();
   if(!name||code.length<8)return err("名字與備用碼必填");
   if(/[<>&"'\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060\ufeff]/.test(name))return err("名字含有不允許的字元"); // 含零寬字元，防冒充他人名字
   const codeHash=await sha("t4:"+code);
   const exist=await env.DB.prepare("SELECT id FROM users WHERE code_hash=?").bind(codeHash).first();
   if(exist){const token=await issueToken(env,exist.id);const u=await env.DB.prepare("SELECT u.name,a.cash FROM users u JOIN user_assets a ON a.user_id=u.id WHERE u.id=?").bind(exist.id).first();return J({ok:true,token,name:u.name,cash:u.cash,existing:true})}
   const nameTaken=await env.DB.prepare("SELECT id FROM users WHERE name=?").bind(name).first();
   if(nameTaken)return err("這個名字已被使用，請換一個",409);
   const id=crypto.randomUUID();
   await env.DB.batch([
    env.DB.prepare("INSERT INTO users(id,name,code_hash,created_at) VALUES(?,?,?,datetime('now'))").bind(id,name,codeHash),
    env.DB.prepare("INSERT INTO user_assets(user_id,cash,coins,updated_at) VALUES(?,1000000,0,datetime('now'))").bind(id),
    env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,1000000,1000000,'initial',datetime('now'))").bind(crypto.randomUUID(),id,"initial"),
    env.DB.prepare("INSERT OR IGNORE INTO player_records(user_id,mode) VALUES(?,'swing')").bind(id)]);
   const token=await issueToken(env,id);
   return J({ok:true,token,name,cash:1000000});
  }
  if(p==="/auth/login"&&req.method==="POST"){
   if(await authRateLimited(env,req,"login",30))return err("嘗試次數過多，請 10 分鐘後再試",429);
   const code=String(body.code||"").trim().toUpperCase();if(code.length<8)return err("請輸入備用碼");
   const u=await env.DB.prepare("SELECT u.id,u.name,a.cash FROM users u JOIN user_assets a ON a.user_id=u.id WHERE u.code_hash=?").bind(await sha("t4:"+code)).first();
   if(!u)return err("備用碼不正確，找不到帳號",404);
   return J({ok:true,token:await issueToken(env,u.id),name:u.name,cash:u.cash});
  }
  const user=await auth(env,req);if(!user)return err("未登入",401);
  if(p==="/me"&&req.method==="GET"){
   const recs={};for(const r of (await env.DB.prepare("SELECT * FROM player_records WHERE user_id=?").bind(user.id).all()).results)recs[r.mode]=r; // 一次查全部模式（PK 前綴），不逐模式打 6 次
   const rec=recs.swing,recUs=recs.us,recCrypto=recs.crypto,recDay=recs.day,recFut=recs.futures,recChal=recs.challenge;
   const myLands=(await env.DB.prepare("SELECT plot_id,price,level,building_type FROM lands WHERE owner_id=?").bind(user.id).all()).results;
   const landCount=myLands.filter(r=>!isLandmarkId(r.plot_id)).length; // 地標榜首持有不計入地產數/市值；/me 不跑全量校正，每 3 分鐘同步只讀本人資料
   const landValue=myLands.reduce((sum,r)=>{const pl=landPlot(r.plot_id);if(pl&&pl.type==="landmark")return sum;let v=r.price;if(pl&&r.level>0){const bt=r.building_type||"apartment";for(let lv=0;lv<r.level;lv++)v+=landBuildCost(pl,lv,bt)}return sum+v},0); // 地產市值＝購入價＋建造/升級投入，總資產＝可用現金＋地產市值
   const challenge={plays:recChal?recChal.plays:0,wins:recChal?recChal.wins:0,bestReturn:recChal?recChal.best_return:null,...chalTierOf(recChal?recChal.wins:0,recChal?recChal.tier_level:0)};
   const cur=await env.DB.prepare("SELECT id,state,status FROM market_sessions WHERE user_id=? AND COALESCE(state,'PLAYING') IN ('READY','PLAYING','SETTLING','SETTLED') ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
   let bankruptReset=false;
   if(user.cash<500000&&(!cur||stateOf(cur)==="SETTLED")){ // 現金低於 50 萬自動重置 100 萬（進行中場次不重置，避免場中現金被改）
    const up=await env.DB.prepare("UPDATE user_assets SET cash=1000000,updated_at=datetime('now') WHERE user_id=? AND cash<500000").bind(user.id).run();
    if(up.meta.changes){bankruptReset=true;await env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"bankrupt_reset",1000000-user.cash,1000000,"me").run();user.cash=1000000}}
   const todayRows=(await env.DB.prepare("SELECT result_json FROM market_sessions WHERE user_id=? AND result_json IS NOT NULL AND mode NOT IN ('challenge','daily') AND settled_at>=datetime('now','+8 hours','start of day','-8 hours') AND settled_at<datetime('now','+8 hours','start of day','+16 hours')").bind(user.id).all()).results; // 台北今日結算範圍走 idx_sessions_user_settled，不掃本人全部場次
   let todayPnl=0;for(const r of todayRows){try{const j=JSON.parse(r.result_json);if(typeof j.profit==="number")todayPnl+=j.profit}catch(e){}}
   return J({ok:true,bankruptReset,resetCash:bankruptReset?1000000:undefined,...xpInfo(user.xp),peakCash:Math.max(user.peak_cash||0,user.cash,1000000),todayPnl,cumReturn:(user.cash+landValue-1000000)/1000000,wins:rec?rec.wins:0,name:user.name,avatar:user.avatar||null,avatarFrame:user.avatar_frame||null,cardBg:user.card_bg||null,nameColor:user.name_color||null,cash:user.cash,coins:user.coins,rebirthCount:user.rebirth_count||0,rebirthTitle:rebirthTitleOf(user.rebirth_count||0),selectedTitle:user.custom_title||(ACH_DEFS.find(a=>a[0]===user.title_ach)||[])[5]||null,customTitle:user.custom_title||null,bestSwing:rec?rec.best_return:null,bestUs:recUs?recUs.best_return:null,bestCrypto:recCrypto?recCrypto.best_return:null,bestDay:recDay?recDay.best_return:null,bestFutures:recFut?recFut.best_return:null,landValue,totalAssets:user.cash+landValue,challenge,tier:challenge.tier,landCount,plays:rec?rec.plays:0,totalPlays:Object.values(recs).reduce((a,r)=>a+(r.plays||0),0),totalWins:Object.values(recs).reduce((a,r)=>a+(r.wins||0),0), /* 個人場次/勝場全模式合計；總資產/累積報酬只計現金+地產 */openSession:cur&&stateOf(cur)==="PLAYING"?cur.id:null,sessionState:cur?stateOf(cur):null,sessionId:cur?cur.id:null});
  }

  if(p==="/daily-login/claim"&&req.method==="POST")return J({ok:true,...await claimDailyLogin(env,user)}); // 專用領取接口，避免一般 /me 同步誤觸發

  /* ===== v200：每日挑戰 / 轉生 / 每日任務 / 新手引導（獨立 GET，前端進主頁各查一次，不併入 /me 以免每 3 分鐘同步多讀） ===== */
  if(p==="/daily"&&req.method==="GET"){
   const day=taipeiDay(),yday=taipeiDay(-1);
   const [stock,mine,board,part,yrow]=await Promise.all([
    dailyStockOf(env,day),
    env.DB.prepare("SELECT * FROM daily_challenge WHERE day=? AND user_id=?").bind(day,user.id).first(),
    env.DB.prepare("SELECT dc.user_id,dc.return_rate,dc.profit,u.name FROM daily_challenge dc JOIN users u ON u.id=dc.user_id WHERE dc.day=? AND dc.state='settled' ORDER BY dc.return_rate DESC,dc.settled_at ASC,dc.user_id ASC LIMIT 10").bind(day).all(),
    env.DB.prepare("SELECT COUNT(*) c FROM daily_challenge WHERE day=? AND state='settled'").bind(day).first(),
    env.DB.prepare("SELECT * FROM daily_challenge WHERE day=? AND user_id=?").bind(yday,user.id).first()]);
   // 注意：不回 seed（開始前不可預覽走勢），seed 僅 POST /daily/start 回傳
   const myRank=mine&&mine.state==="settled"?await dailyRankOf(env,day,mine):null;
   let yesterday=null,pendingReward=null;
   if(yrow&&yrow.state==="settled"){const yr=await dailyRankOf(env,yday,yrow),yw=dailyRewardOf(yr,yrow.return_rate);
    yesterday={day:yday,rank:yr,returnRate:yrow.return_rate,profit:yrow.profit,reward:yrow.rewarded_at?(yrow.reward||0):yw,rewarded:!!yrow.rewarded_at};
    if(!yrow.rewarded_at&&yw>0)pendingReward={day:yday,rank:yr,coins:yw,returnRate:yrow.return_rate};} // 唯讀計算供主頁彈窗，實際領取走 POST /daily/reward/claim
   return J({ok:true,day,stock:stock?{id:stock.id,name:stock.name,sector:stock.sector,emerging:!!stock.emerging,basePrice:stock.base_price}:null,
    startEquity:10000000,totalDays:120,participants:part.c,
    mine:mine?{state:mine.state,sessionId:mine.session_id,returnRate:mine.return_rate,profit:mine.profit,rank:myRank,settledAt:mine.settled_at}:null,
    board:board.results.map((r,i)=>({rank:i+1,name:r.name,returnRate:r.return_rate,profit:r.profit,me:r.user_id===user.id})),
    rewards:{rank1:500,rank2:300,rank3:200,rank4to10:100,positive:20},yesterday,pendingReward});
  }
  if(p==="/daily/start"&&req.method==="POST"){
   const day=taipeiDay();
   const mine=await env.DB.prepare("SELECT * FROM daily_challenge WHERE day=? AND user_id=?").bind(day,user.id).first();
   if(mine&&mine.state==="settled"){const rank=await dailyRankOf(env,day,mine);
    return J({ok:false,error:"今日每日挑戰已完成，明天再來",day,mine:{state:"settled",sessionId:mine.session_id,returnRate:mine.return_rate,profit:mine.profit,rank,settledAt:mine.settled_at}},409)} // 一天一場、開始即鎖定不可重打
   const cur=await env.DB.prepare("SELECT * FROM market_sessions WHERE user_id=? AND COALESCE(state,'PLAYING') IN ('READY','PLAYING','SETTLING','SETTLED') ORDER BY created_at DESC").bind(user.id).first();
   if(cur)return J({ok:true,...await sessionView(env,cur),resumed:true}); // 有進行中場次（含今日 daily 本身）比照 /session/start 回 resumed，一人一場不可繞過
   if(mine)return err("今日每日挑戰已開始，不可重打",409); // 已鎖定但場次不在進行中（異常狀態），仍擋重打
   const stock=await dailyStockOf(env,day);if(!stock)return err("找不到股票",404);
   const seed=dailySeedOf(day),id=crypto.randomUUID();
   try{await env.DB.batch([ // 建場＋挑戰列原子：任一失敗（PK/一人一場唯一索引）整批回滾
    env.DB.prepare("INSERT INTO market_sessions(id,user_id,mode,stock_id,seed,idx,start_equity,state,created_at) VALUES(?,?,'daily',?,?,?,?, 'PLAYING',datetime('now'))").bind(id,user.id,stock.id,seed,Math.max(0,modeCfg("daily").warm-1),10000000),
    env.DB.prepare("INSERT INTO daily_challenge(day,user_id,session_id,stock_id,seed,state,created_at) VALUES(?,?,?,?,?,'playing',datetime('now'))").bind(day,user.id,id,stock.id,seed)]);
   }catch(e){const cur2=await env.DB.prepare("SELECT * FROM market_sessions WHERE user_id=? AND COALESCE(state,'PLAYING') IN ('READY','PLAYING','SETTLING','SETTLED') ORDER BY created_at DESC").bind(user.id).first();
    if(cur2)return J({ok:true,...await sessionView(env,cur2),resumed:true});throw e}
   return J({ok:true,day,daily:true,seed,local:true,cash:10000000,qty:0,avgCost:0,trades:[],
    session:{id,mode:"daily",engVer:engVerOf(new Date().toISOString().slice(0,19).replace('T',' ')),contract:null,idx:Math.max(0,modeCfg("daily").warm-1),day:1,totalDays:120,status:"open",state:"PLAYING",startEquity:10000000,remainingDays:120},
    stock:{id:stock.id,name:stock.name,sector:stock.sector,emerging:!!stock.emerging,basePrice:stock.base_price}});
  }
  if(p==="/daily/reward/claim"&&req.method==="POST"){
   const yday=taipeiDay(-1);
   const row=await env.DB.prepare("SELECT * FROM daily_challenge WHERE day=? AND user_id=?").bind(yday,user.id).first();
   if(!row||row.state!=="settled")return err("昨日無每日挑戰成績可領獎",404);
   if(row.rewarded_at)return J({ok:true,claimed:false,day:yday,coins:0,reward:row.reward||0,balance:user.coins});
   const rank=await dailyRankOf(env,yday,row),coins=dailyRewardOf(rank,row.return_rate);
   const claim=await env.DB.prepare("UPDATE daily_challenge SET rewarded_at=datetime('now'),reward=? WHERE day=? AND user_id=? AND state='settled' AND rewarded_at IS NULL").bind(coins,yday,user.id).run(); // 原子搶佔防重複領
   if(!claim.meta.changes)return J({ok:true,claimed:false,day:yday,coins:0,balance:user.coins});
   let balance=user.coins;
   if(coins>0){try{balance=await grantCoins(env,user,coins,"daily_challenge_coins","daily:"+yday)}
    catch(e){await env.DB.prepare("UPDATE daily_challenge SET rewarded_at=NULL,reward=NULL WHERE day=? AND user_id=?").bind(yday,user.id).run().catch(()=>{});throw e}} // 入帳失敗回滾搶佔可重領
   return J({ok:true,claimed:true,day:yday,rank,returnRate:row.return_rate,coins,balance});
  }
  if(p==="/rebirth"&&req.method==="POST"){
   const active=await env.DB.prepare("SELECT id FROM market_sessions WHERE user_id=? AND COALESCE(state,'PLAYING') IN ('PLAYING','SETTLING')").bind(user.id).first();
   if(active)return err("交易場進行中，結算後再轉生",409);
   // 帳本＋現金重置同 batch 原子，條件 cash>=1兆＋無進行中場次；第二次點擊現金已 100 萬自然擋下。地產/法人幣/成就/段位/peak_cash 不動
   const res=await env.DB.batch([
    env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) SELECT ?,user_id,'rebirth',1000000-cash,1000000,'rebirth:'||(COALESCE(rebirth_count,0)+1),datetime('now') FROM user_assets WHERE user_id=? AND cash>=? AND NOT EXISTS(SELECT 1 FROM market_sessions WHERE user_id=? AND COALESCE(state,'PLAYING') IN ('PLAYING','SETTLING'))")
     .bind(crypto.randomUUID(),user.id,REBIRTH_MIN,user.id),
    env.DB.prepare("UPDATE user_assets SET cash=1000000,rebirth_count=COALESCE(rebirth_count,0)+1,updated_at=datetime('now') WHERE user_id=? AND cash>=? AND NOT EXISTS(SELECT 1 FROM market_sessions WHERE user_id=? AND COALESCE(state,'PLAYING') IN ('PLAYING','SETTLING'))")
     .bind(user.id,REBIRTH_MIN,user.id)]);
   if(!res[1].meta.changes)return user.cash<REBIRTH_MIN?err("現金達 1 兆才能轉生（目前 "+Math.round(user.cash).toLocaleString()+"）",400):err("交易場進行中，結算後再轉生",409);
   for(const k of Object.keys(boardCache))delete boardCache[k];
   const a=await env.DB.prepare("SELECT cash,coins,COALESCE(rebirth_count,0) rebirth_count FROM user_assets WHERE user_id=?").bind(user.id).first();
   return J({ok:true,cash:a.cash,coins:a.coins,rebirthCount:a.rebirth_count,title:rebirthTitleOf(a.rebirth_count)});
  }
  if(p==="/tasks"&&req.method==="GET"){
   const day=taipeiDay(),list=tasksOfDay(day),{prog,claimed}=await taskProgressOf(env,user,day);
   const tasks=list.map(t=>({id:t.id,name:t.name,progress:Math.min(prog[t.id]||0,t.target),target:t.target,done:(prog[t.id]||0)>=t.target,claimed:claimed.has(t.id),reward:t.reward}));
   return J({ok:true,day,tasks,allDone:tasks.every(t=>t.done),allClaimed:claimed.has("all"),allReward:TASK_ALL_REWARD});
  }
  if(p==="/tasks/claim"&&req.method==="POST"){
   const day=taipeiDay(),taskId=String(body.taskId||""),list=tasksOfDay(day);
   const task=taskId==="all"?{id:"all",reward:TASK_ALL_REWARD}:list.find(t=>t.id===taskId);
   if(!task)return err("今日無此任務",404);
   const {prog}=await taskProgressOf(env,user,day); // 後端重驗進度，不信前端
   const done=taskId==="all"?list.every(t=>(prog[t.id]||0)>=t.target):(prog[taskId]||0)>=task.target;
   if(!done)return err("任務尚未完成",400);
   const ins=await env.DB.prepare("INSERT OR IGNORE INTO daily_task_claims(day,user_id,task_id,coins,claimed_at) VALUES(?,?,?,?,datetime('now'))").bind(day,user.id,taskId,task.reward).run();
   if(!ins.meta.changes)return J({ok:true,claimed:false,day,taskId,coins:0,balance:user.coins});
   let balance;try{balance=await grantCoins(env,user,task.reward,"daily_task_coins","task:"+day+":"+taskId)}
   catch(e){await env.DB.prepare("DELETE FROM daily_task_claims WHERE day=? AND user_id=? AND task_id=?").bind(day,user.id,taskId).run().catch(()=>{});throw e}
   return J({ok:true,claimed:true,day,taskId,coins:task.reward,balance});
  }
  if(p==="/guide"&&req.method==="GET"){
   const g=await guideStateOf(env,user);
   return J({ok:true,modes:g.modes,allDone:g.allDone,allClaimed:g.allClaimed,allReward:GUIDE_ALL_REWARD});
  }
  if(p==="/guide/claim"&&req.method==="POST"){
   const mode=String(body.mode||"");
   if(mode!=="all"&&!GUIDE_MODES.some(([m])=>m===mode))return err("模式不存在",404);
   const g=await guideStateOf(env,user); // 後端重驗完成狀態
   const done=mode==="all"?g.allDone:g.modes.find(m=>m.mode===mode).done;
   if(!done)return err("尚未完成此模式結算",400);
   const coins=mode==="all"?GUIDE_ALL_REWARD:GUIDE_REWARD;
   const ins=await env.DB.prepare("INSERT OR IGNORE INTO guide_claims(user_id,mode,coins,claimed_at) VALUES(?,?,?,datetime('now'))").bind(user.id,mode,coins).run();
   if(!ins.meta.changes)return J({ok:true,claimed:false,mode,coins:0,balance:user.coins});
   let balance;try{balance=await grantCoins(env,user,coins,"guide_coins","guide:"+mode)}
   catch(e){await env.DB.prepare("DELETE FROM guide_claims WHERE user_id=? AND mode=?").bind(user.id,mode).run().catch(()=>{});throw e}
   return J({ok:true,claimed:true,mode,coins,balance});
  }
  if(p==="/event-reward/notice"&&req.method==="POST"){ // 活動獎勵彈窗資格：查帳本確認本人有領到 2026-12-17 台股大漲 +1,500／2026-12-18 騰輝電子-KY +555／2026-12-19 Threads 轉發核對後 +2,000（ref 含本人 id，kind/ref 走 idx_ledger_kind_ref，僅前端未看過時查一次）
   const threadsRef='event:threads_share_2026-12-19:'+user.id;
   const rows=(await env.DB.prepare("SELECT ref,delta FROM asset_ledger WHERE kind='event_coins' AND ref IN ('event:tw_rally_2026-12-17','event:tenghui_2026-12-18',?) AND user_id=?").bind(threadsRef,user.id).all()).results;
   const byRef={};for(const r of rows)byRef[r.ref]=r.delta;
   const rally=byRef['event:tw_rally_2026-12-17']||0,tenghui=byRef['event:tenghui_2026-12-18']||0,threadsShare=byRef[threadsRef]||0;
   return J({ok:true,eligible:!!rally,coins:rally,balance:user.coins,events:{rally:{eligible:!!rally,coins:rally},tenghui:{eligible:!!tenghui,coins:tenghui},threadsShare:{eligible:!!threadsShare,coins:threadsShare}}})}
  if(p==="/challenge/promote"&&req.method==="POST"){
   const rec=await env.DB.prepare("SELECT * FROM player_records WHERE user_id=? AND mode='challenge'").bind(user.id).first();
   const wins=rec?rec.wins:0,level=rec?(rec.tier_level||0):0,info=chalTierOf(wins,level);
   if(!info.nextTier)return err("已達最高段位");
   if(!info.canPromote)return err("累積勝場不足，再贏 "+info.winsToNext+" 場可晉升「"+info.nextTier+"」",400);
   await env.DB.prepare("INSERT INTO player_records(user_id,mode,plays,wins,tier_level) VALUES(?,'challenge',0,?,?) ON CONFLICT(user_id,mode) DO UPDATE SET tier_level=excluded.tier_level WHERE COALESCE(tier_level,0)=?").bind(user.id,wins,level+1,level).run();
   const rec2=await env.DB.prepare("SELECT * FROM player_records WHERE user_id=? AND mode='challenge'").bind(user.id).first();
   return J({ok:true,challenge:{plays:rec2.plays,wins:rec2.wins,bestReturn:rec2.best_return,...chalTierOf(rec2.wins,rec2.tier_level||0)}});
  }
  if(p==="/records"&&req.method==="GET"){
   const nm=url.searchParams.get("name");
   const target=nm?await env.DB.prepare("SELECT id FROM users WHERE name=?").bind(nm).first():user;
   if(!target)return err("找不到玩家",404);
   const rows=(await env.DB.prepare("SELECT ms.mode,ms.stock_id,st.name stock_name,ms.result_json,COALESCE(ms.settled_at,ms.finished_at,ms.created_at) at FROM market_sessions ms LEFT JOIN stocks st ON st.id=ms.stock_id WHERE ms.user_id=? AND ms.result_json IS NOT NULL ORDER BY at DESC LIMIT 30").bind(target.id).all()).results;
   return J({ok:true,records:rows.map(r=>{let j={};try{j=JSON.parse(r.result_json)}catch(e){}return{date:r.at,mode:r.mode,stockId:r.stock_id,stockName:r.stock_name||j.stockName||j.stock_name||r.stock_id,profit:j.profit??null,ret:j.ret??j.returnRate??null}})});
  }
  if(p==="/rename"&&req.method==="POST"){
   const name=String(body.name||"").trim().slice(0,12);
   if(!name)return err("名字必填");
   if(/[<>&"'\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060\ufeff]/.test(name))return err("名字含有不允許的字元");
   if(name===user.name)return J({ok:true,name});
   const taken=await env.DB.prepare("SELECT id FROM users WHERE name=? AND id<>?").bind(name,user.id).first();
   if(taken)return err("這個名字已被使用，請換一個",409); // 取名不可與其他玩家重複
   try{await env.DB.prepare("UPDATE users SET name=? WHERE id=?").bind(name,user.id).run()}
   catch(e){return err("這個名字已被使用，請換一個",409)} // UNIQUE 索引擋並發重複
   return J({ok:true,name});
  }
  if(p==="/avatar"&&req.method==="POST"){
   const av=String(body.avatar||"");
   if(!av||av.length>60000)return err("頭像資料過大或為空");
   // 白名單：僅 png/jpeg/webp/gif base64 或短 emoji，防 data: 注入屬性造成 stored XSS
   if(!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(av)&&!/^[^<>&"'\u0000-\u001f]{1,8}$/.test(av))return err("頭像格式不正確");
   await env.DB.prepare("UPDATE users SET avatar=? WHERE id=?").bind(av,user.id).run();
   return J({ok:true});
  }
  if(p==="/leaderboard"&&req.method==="GET"){
   await syncLandmarks(env); // 榜首地標 30 分鐘節流檢查（isolate+DB marker 雙節流）
   const COLS={swing:"r.best_swing_profit",day:"r.winrate_day",futures:"r.best_futures_profit",us:"r.best_us_profit",land:"r.land_count"};
   const type=["cash","weekly","swing","day","futures","us","land"].includes(url.searchParams.get("type"))?url.searchParams.get("type"):"cash";
   const ws=weekStartTaipei();
   let rows,total,metaNote=null,myInfo=null;
   if(!boardCache[type]||Date.now()-boardCache[type].t>=60000)await resetBankruptForBoard(env);
   const bc=boardCache[type];
   if(bc&&Date.now()-bc.t<60000&&(type!=="weekly"||bc.week===ws)){rows=bc.rows;total=bc.total}
   else if(type==="cash"){
    rows=(await env.DB.prepare("SELECT u.id,u.name,u.avatar,u.title_ach,u.custom_title,u.avatar_frame,u.card_bg,u.name_color,a.cash,COALESCE(a.rebirth_count,0) rebirth_count,r.best_return best,COALESCE(r.plays,0) plays,COALESCE(r.wins,0) wins,a.cash value,COALESCE(cr.wins,0) chal_wins,COALESCE(cr.tier_level,0) chal_level FROM users u JOIN user_assets a ON a.user_id=u.id LEFT JOIN player_records r ON r.user_id=u.id AND r.mode='swing' LEFT JOIN player_records cr ON cr.user_id=u.id AND cr.mode='challenge' ORDER BY a.cash DESC,u.created_at ASC,u.id ASC LIMIT 100").all()).results;
   }else if(type==="weekly"){ // 本週獲利：台北週一00:00起、非挑戰賽結算損益加總（地產/重置/admin/法人幣不計），結算時累計表+索引+60秒快取
    rows=(await env.DB.prepare("SELECT u.id,u.name,u.avatar,u.title_ach,u.custom_title,u.avatar_frame,u.card_bg,u.name_color,a.cash,COALESCE(a.rebirth_count,0) rebirth_count,r.best_return best,w.plays plays,COALESCE(r.wins,0) wins,w.profit value,COALESCE(cr.wins,0) chal_wins,COALESCE(cr.tier_level,0) chal_level FROM weekly_profit w JOIN users u ON u.id=w.user_id JOIN user_assets a ON a.user_id=u.id LEFT JOIN player_records r ON r.user_id=u.id AND r.mode='swing' LEFT JOIN player_records cr ON cr.user_id=u.id AND cr.mode='challenge' WHERE w.week_start=? ORDER BY w.profit DESC,w.plays DESC,u.created_at ASC,u.id ASC LIMIT 100").bind(ws).all()).results;
   }else{
    const col=COLS[type];
    const rmode=type==="day"?"day":type==="futures"?"futures":type==="us"?"us":"swing";
    const dayCond=type==="day"?" AND r.plays>=10":""; // 當沖勝率榜至少10場才上榜，同勝率場次多者優先
    const dayOrder=type==="day"?"r.winrate_day DESC,r.plays DESC,r.wins DESC,":"";
    rows=(await env.DB.prepare(`SELECT u.id,u.name,u.avatar,u.title_ach,u.custom_title,u.avatar_frame,u.card_bg,u.name_color,a.cash,COALESCE(a.rebirth_count,0) rebirth_count,r.best_return best,COALESCE(r.plays,0) plays,COALESCE(r.wins,0) wins,${col} value,COALESCE(cr.wins,0) chal_wins,COALESCE(cr.tier_level,0) chal_level FROM users u JOIN user_assets a ON a.user_id=u.id JOIN player_records r ON r.user_id=u.id AND r.mode='${rmode}' LEFT JOIN player_records cr ON cr.user_id=u.id AND cr.mode='challenge' WHERE ${col} IS NOT NULL${dayCond} ORDER BY ${dayOrder}${col} DESC,a.cash DESC,u.created_at ASC,u.id ASC LIMIT 100`).all()).results;
   }
   if(total==null){total=(await env.DB.prepare("SELECT COUNT(*) c FROM users").first()).c;boardCache[type]={t:Date.now(),rows,total,week:ws}}
   const meRow=rows.findIndex(r=>r.id===user.id);
   let myRank=meRow>=0?meRow+1:null;
   if(myRank==null&&type==="cash")myRank=(await env.DB.prepare("SELECT COUNT(*) c FROM user_assets WHERE cash>?").bind(user.cash).first()).c+1;
   if(type==="day"){const mine=await env.DB.prepare("SELECT plays,wins,winrate_day FROM player_records WHERE user_id=? AND mode='day'").bind(user.id).first();
    const mp=mine?mine.plays:0,mw=mine?mine.wins:0;myInfo={plays:mp,wins:mw,minPlays:10};
    metaNote=mp>=10?"至少 10 場才上榜":"你已打 "+mp+" 場，還差 "+(10-mp)+" 場上榜";
    if(myRank==null&&mp>=10&&mine.winrate_day!=null)myRank=(await env.DB.prepare("SELECT COUNT(*) c FROM player_records WHERE mode='day' AND plays>=10 AND (winrate_day>? OR (winrate_day=? AND plays>?))").bind(mine.winrate_day,mine.winrate_day,mp).first()).c+1;}
   if(type==="weekly"){const mine=await env.DB.prepare("SELECT profit,plays FROM weekly_profit WHERE week_start=? AND user_id=?").bind(ws,user.id).first();
    myInfo={weekStart:ws,profit:mine?mine.profit:0,plays:mine?mine.plays:0};
    metaNote=ws.slice(5).replace("-","/")+"（週一）起・只算交易結算損益";
    if(myRank==null&&mine)myRank=(await env.DB.prepare("SELECT COUNT(*) c FROM weekly_profit WHERE week_start=? AND profit>?").bind(ws,mine.profit).first()).c+1;}
   const tierOf=r=>chalTierOf(r.chal_wins||0,r.chal_level||0).tier; // 段位由挑戰賽彈窗點選晉升
   const titleOf=r=>r.best>=1?"第四法人之神":r.best>=0.5?"傳奇操盤手":r.best>=0.3?"主升段狙擊手":r.best>=0.1?"波段獵手":r.wins>=10?"常勝法人":r.plays>=25?"市場倖存者":r.plays>=10?"股海老司機":r.cash>=1e8?"億級法人":r.cash>=1e7?"千萬法人":"韭菜之星";
   const lmB=LANDMARK_BOARDS.find(x=>x[0]===type);const lmPlot=lmB?landPlot(lmB[2]):null;
   const lmOwner=lmB?await env.DB.prepare("SELECT l.owner_id,u.name owner_name FROM lands l LEFT JOIN users u ON u.id=l.owner_id WHERE l.plot_id=?").bind(lmB[2]).first():null; // 徽章/持有人依 lands 實際持有人，不預設榜首（獲利≤0 或轉移未到 30 分鐘檢查時顯示才不誤導）
   return J({ok:true,type,total,myRank,metaNote,myInfo,landmark:lmB?{board:type,label:lmB[1],plotId:lmB[2],name:lmPlot.name,rentPerDay:landRentPerDay(lmPlot,1,null),holder:lmOwner?lmOwner.owner_name:null}:null,rows:rows.map((r,i)=>({rank:i+1,landmark:lmB&&lmOwner&&r.id===lmOwner.owner_id?lmPlot.name:null,name:r.name,avatar:r.avatar||null,avatarFrame:r.avatar_frame||null,cardBg:r.card_bg||null,nameColor:r.name_color||null,title:r.custom_title||(ACH_DEFS.find(a=>a[0]===r.title_ach)||[])[5]||titleOf(r),tier:tierOf(r),challengeWins:r.chal_wins||0,rebirth:r.rebirth_count||0,rebirthTitle:rebirthTitleOf(r.rebirth_count||0),cash:r.cash,best:r.best,value:r.value,plays:r.plays,wins:r.wins,me:r.id===user.id}))});
  }
const FRAMES={gold:{name:"黃金頭像框",price:300,type:"frame"},diamond:{name:"鑽石頭像框",price:600,type:"frame"},titanium:{name:"鈦金頭像框",price:900,type:"frame"},king:{name:"王者頭像框",price:1200,type:"frame"},bg_navy:{name:"深海金流",price:1000,type:"bg"},bg_city:{name:"夜幕都會",price:1000,type:"bg"},bg_bull:{name:"金牛狂潮",price:1000,type:"bg"},bg_taipei:{name:"信義之巔",price:1000,type:"bg"},emerald:{name:"翡翠韭菜框",price:1500,type:"frame"},flame:{name:"熾焰紅寶框",price:1500,type:"frame"},frost:{name:"冰霜水晶框",price:1500,type:"frame"},shadow:{name:"暗影紫晶框",price:1500,type:"frame"},bg_leek:{name:"韭菜逆襲",price:1500,type:"bg"},bg_crash:{name:"崩盤警報",price:1500,type:"bg"},bg_galaxy:{name:"星河盤勢",price:1500,type:"bg"},bg_harbor:{name:"港都金潮",price:1500,type:"bg"},bg_winter1:{name:"雪夜星燈小鎮",price:1500,type:"bg",until:"2027-01-31T23:59:59+08:00"},bg_winter2:{name:"藍色教堂彩窗",price:1500,type:"bg",until:"2027-01-31T23:59:59+08:00"},bg_winter3:{name:"冰湖暮色",price:1500,type:"bg",until:"2027-01-31T23:59:59+08:00"},bg_winter4:{name:"窗邊黑貓",price:1500,type:"bg",until:"2027-01-31T23:59:59+08:00"},bg_winter5:{name:"藍調城市窗景",price:1500,type:"bg",until:"2027-01-31T23:59:59+08:00"},bg_winter6:{name:"湖畔煙火",price:1500,type:"bg",until:"2027-01-31T23:59:59+08:00"},bg_winter7:{name:"霧淞晨光",price:1500,type:"bg",until:"2027-01-31T23:59:59+08:00"},bg_winter8:{name:"燭光書房",price:1500,type:"bg",until:"2027-01-31T23:59:59+08:00"},nc_gold:{name:"金色名字",price:800,type:"namecolor"},nc_ice:{name:"冰藍名字",price:1000,type:"namecolor"},nc_rose:{name:"玫瑰粉名字",price:1000,type:"namecolor"},nc_violet:{name:"紫色名字",price:1200,type:"namecolor"},nc_rainbow:{name:"彩虹漸層名字",price:2000,type:"namecolor"},custom_title:{name:"自訂稱號",price:2000,type:"title"}};
  if(p==="/shop"&&req.method==="GET"){
   const owned=(await env.DB.prepare("SELECT item_id FROM user_items WHERE user_id=?").bind(user.id).all()).results.map(r=>r.item_id);
   return J({ok:true,coins:user.coins,customTitle:user.custom_title||null,equipped:user.avatar_frame||null,equippedBg:user.card_bg||null,equippedNameColor:user.name_color||null,items:Object.entries(FRAMES).map(([id,f])=>({id,...f,owned:owned.includes(id)}))});
  }
  if(p==="/shop/buy"&&req.method==="POST"){
   const id=String(body.itemId||""),f=FRAMES[id];if(!f)return err("商品不存在",404);
   let title=null;
   if(f.type==="title"){title=String(body.title||"").trim();
    if(!title||[...title].length>8||/[<>&"'\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060\ufeff]/.test(title))return err("稱號限 1–8 字且不可含特殊字元")} // 先驗證再扣幣，避免無效稱號先扣 2000 幣
   if(f.type==="title"){ // 自訂稱號購買一次僅限該稱號，換稱號需重新購買（每次扣 2000 法人幣）
    if(title===user.custom_title)return err("已是目前稱號，不需重新購買",400);
    const claim=await env.DB.prepare("UPDATE users SET custom_title=?,title_ach=NULL WHERE id=? AND (custom_title IS NULL OR custom_title<>?)").bind(title,user.id,title).run();
    if(!claim||!claim.meta.changes)return err("已是目前稱號，不需重新購買",400);
    const dec=await env.DB.prepare("UPDATE user_assets SET coins=coins-?,updated_at=datetime('now') WHERE user_id=? AND coins>=?").bind(f.price,user.id,f.price).run();
    if(!dec.meta.changes){await env.DB.prepare("UPDATE users SET custom_title=?,title_ach=? WHERE id=? AND custom_title=?").bind(user.custom_title||null,user.title_ach||null,user.id,title).run();return err("法人幣不足，換稱號需重新購買（2000 法人幣）",400)}
    await env.DB.prepare("INSERT OR IGNORE INTO user_items(user_id,item_id,price,acquired_at) VALUES(?,?,?,datetime('now'))").bind(user.id,id,f.price).run();
    const bal=await env.DB.prepare("SELECT coins FROM user_assets WHERE user_id=?").bind(user.id).first();
    await env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"shop_coins",-f.price,bal.coins,"shop:"+id).run();
    return J({ok:true,coins:bal.coins,customTitle:title,equipped:user.avatar_frame,equippedBg:user.card_bg,equippedNameColor:user.name_color||null,owned:true});
   }
   const ownedRow=await env.DB.prepare("SELECT item_id FROM user_items WHERE user_id=? AND item_id=?").bind(user.id,id).first();
   if(f.until&&!ownedRow&&Date.now()>Date.parse(f.until))return err("冬季限定已下架（2027/1/31 截止）",410); // 季節限定後端擋過期購買，已買保留可用
   if(!ownedRow&&user.coins<f.price)return err("法人幣不足",400); // 已擁有商品（頭像框/背景/名字顏色）不重複收費
   const ins=await env.DB.prepare("INSERT OR IGNORE INTO user_items(user_id,item_id,price,acquired_at) VALUES(?,?,?,datetime('now'))").bind(user.id,id,f.price).run();
   if(ins.meta.changes){
    if(f.price){const dec=await env.DB.prepare("UPDATE user_assets SET coins=coins-?,updated_at=datetime('now') WHERE user_id=? AND coins>=?").bind(f.price,user.id,f.price).run();
     if(!dec.meta.changes){await env.DB.prepare("DELETE FROM user_items WHERE user_id=? AND item_id=?").bind(user.id,id).run();return err("法人幣不足",400)}} // 原子扣幣，防並發購買扣成負數
    const bal=await env.DB.prepare("SELECT coins FROM user_assets WHERE user_id=?").bind(user.id).first();
    await env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"shop_coins",-f.price,bal.coins,"shop:"+id).run();
   }
   await env.DB.prepare(f.type==="bg"?"UPDATE users SET card_bg=? WHERE id=?":f.type==="namecolor"?"UPDATE users SET name_color=? WHERE id=?":"UPDATE users SET avatar_frame=? WHERE id=?").bind(id,user.id).run();
   const bal2=await env.DB.prepare("SELECT coins FROM user_assets WHERE user_id=?").bind(user.id).first();
   return J({ok:true,coins:bal2.coins,equipped:f.type==="frame"?id:user.avatar_frame,equippedBg:f.type==="bg"?id:user.card_bg,equippedNameColor:f.type==="namecolor"?id:(user.name_color||null),owned:true});
  }
  if(p==="/shop/equip"&&req.method==="POST"){
   const id=body.itemId?String(body.itemId):null;
   const type=["bg","title","namecolor"].includes(body.type)?body.type:"frame";
   if(id){if(!FRAMES[id]||FRAMES[id].type!==type)return err("商品不存在",404);
    const has=await env.DB.prepare("SELECT item_id FROM user_items WHERE user_id=? AND item_id=?").bind(user.id,id).first();
    if(!has)return err("尚未購買此商品",403);}
   if(type==="title"){
    if(id&&!user.custom_title)return err("尚未購買自訂稱號",403);
    if(!id)await env.DB.prepare("UPDATE users SET custom_title=NULL WHERE id=?").bind(user.id).run();
    return J({ok:true,customTitle:id?user.custom_title:null,equipped:user.avatar_frame,equippedBg:user.card_bg,equippedNameColor:user.name_color||null});
   }
   await env.DB.prepare(type==="bg"?"UPDATE users SET card_bg=? WHERE id=?":type==="namecolor"?"UPDATE users SET name_color=? WHERE id=?":"UPDATE users SET avatar_frame=? WHERE id=?").bind(id,user.id).run();
   return J({ok:true,equipped:type==="frame"?id:user.avatar_frame,equippedBg:type==="bg"?id:user.card_bg,equippedNameColor:type==="namecolor"?id:(user.name_color||null)});
  }

  if(p==="/lands"&&req.method==="GET"){
   await syncLandmarks(env); // 開地圖時順便 30 分鐘節流檢查榜首地標
   const got=await claimLandMoney(env,user);
   return J(await landsView(env,user,{claimedRent:got.rent,claimedPending:got.pending}));
  }
  if(p==="/lands/buy"&&req.method==="POST"){
   if(await activeCashSession(env,user.id))return err("交易場進行中，結算後再買地",409);
   await ensureLands(env);
   const plot=landPlot(body.plotId);if(!plot)return err("地塊不存在",404);
   const row=await env.DB.prepare("SELECT * FROM lands WHERE plot_id=?").bind(plot.id).first();
   if(plot.type==="landmark"){const lb=LANDMARK_BOARD_OF[plot.id];return err(lb?("地標由"+lb.label+"第一名持有，不可購買/強制收購"):"此地標不可取得",403)}
   if(row.owner_id===user.id)return err("這已經是你的地產");
   let price,seller=row.owner_id,forced=false;
   if(!seller)price=row.price;
   else if(row.list_price)price=row.list_price;
   else if(body.force===true){price=landForcePrice(plot,row);forced=true} // 強制收購：max(土地購入價×5, 估值×2)，估值含建築投入
   else return err("此地產未掛牌，可用強制收購價 "+landForcePrice(plot,row).toLocaleString()+" 收購（土地購入價 5 倍與地產估值 2 倍取高）");
   if(forced&&row.force_cooldown_until){const leftMs=Date.parse(row.force_cooldown_until.replace(" ","T")+"Z")-Date.now();
    if(leftMs>0){const mins=Math.ceil(leftMs/6e4);return err("此地塊強制收購冷卻中，約 "+Math.floor(mins/60)+" 小時 "+(mins%60)+" 分後才能再強制收購",409)}} // 被強制收購後 5 小時冷卻，期間不可再強制收購（掛牌買賣不受影響）
   const myLandCount=(await env.DB.prepare(`SELECT COUNT(*) c FROM lands WHERE owner_id=? AND plot_id NOT IN (${LANDMARK_IDS.join(",")})`).bind(user.id).first()).c; // 地標不計入上限
   if(myLandCount>=LAND_CAP)return err("已達持有上限 "+LAND_CAP+" 地塊（目前 "+myLandCount+" 塊），賣出地產後才能再買入",409);
   if(!Number.isSafeInteger(price)||price<=0)return err("地價異常，無法交易");
   if(user.cash<price)return err("資產不足，需要 "+price.toLocaleString());
   // 先原子搶地（version 條件），再扣款；扣款失敗回復原持有人，避免重複成交/重複扣款
   // 成交後土地購入價＝成交價－建築投入（估值剛好＝成交價，不重複計算建築投入；空地投入 0，購入價＝成交價不變）
   const newLandPrice=Math.max(1,price-landInvested(plot,row)); // 成交後土地購入價＝成交價－建築投入，估值＝成交價不重複計
   const claim=await env.DB.prepare("UPDATE lands SET owner_id=?,price=?,list_price=NULL,version=version+1,acquired_at=datetime('now'),last_rent_at=datetime('now'),force_cooldown_until=CASE WHEN ? THEN datetime('now','+5 hours') ELSE force_cooldown_until END WHERE plot_id=? AND version=? AND (SELECT COUNT(*) FROM lands WHERE owner_id=? AND plot_id NOT IN ("+LANDMARK_IDS.join(",")+"))<? AND (?=0 OR force_cooldown_until IS NULL OR force_cooldown_until<=datetime('now'))").bind(user.id,newLandPrice,forced?1:0,plot.id,row.version,user.id,LAND_CAP,forced?1:0).run(); // 原子條件同時擋持有上限與強制收購冷卻，防並發超買/連續收購
   if(!claim.meta.changes){const nowCount=(await env.DB.prepare(`SELECT COUNT(*) c FROM lands WHERE owner_id=? AND plot_id NOT IN (${LANDMARK_IDS.join(",")})`).bind(user.id).first()).c;
    if(nowCount>=LAND_CAP)return err("已達持有上限 "+LAND_CAP+" 地塊（目前 "+nowCount+" 塊），賣出地產後才能再買入",409);
    return err("地產狀態剛被其他玩家改變，請重新整理",409)}
   if(!await debitCash(env,user.id,price,forced?"land_force_buy":"land_buy","land:"+plot.id)){
    await env.DB.prepare("UPDATE lands SET owner_id=?,price=?,list_price=?,force_cooldown_until=?,version=version+1 WHERE plot_id=? AND owner_id=?").bind(seller,row.price,row.list_price,row.force_cooldown_until||null,plot.id,user.id).run();
    return err("資產不足，交易已取消");
   }
   if(seller){
    // 賣家收款＝成交價 95%（抽 5%）＋已累積未領租金（整天數，上限 7 天），下次進地圖領取
    let sellerRent=0;
    if(row.last_rent_at){const days=Math.min(7,Math.floor((Date.now()-Date.parse(row.last_rent_at.replace(" ","T")+"Z"))/864e5));
     if(days>0)sellerRent=landRentPerDay(plot,row.level,row.building_type)*days}
    const proceeds=Math.round(price*0.95)+sellerRent;
    await env.DB.prepare("INSERT INTO land_pending(id,user_id,amount,ref,created_at) VALUES(?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),seller,proceeds,"land:"+plot.id).run();
    await syncLandCount(env,seller);}
   await syncLandCount(env,user.id);
   return J(await landsView(env,user,{bought:plot.id,paid:price,forced},plot.id));
  }
  if(p==="/lands/list"&&req.method==="POST"){
   await ensureLands(env);
   const plot=landPlot(body.plotId);if(!plot)return err("地塊不存在",404);
   if(plot.type==="landmark")return err("地標不可掛牌出售",403);
   const row=await env.DB.prepare("SELECT * FROM lands WHERE plot_id=?").bind(plot.id).first();
   if(row.owner_id!==user.id)return err("不是你的地產",403);
   if(body.price==null){await env.DB.prepare("UPDATE lands SET list_price=NULL,version=version+1 WHERE plot_id=? AND owner_id=?").bind(plot.id,user.id).run();
    return J(await landsView(env,user,{unlisted:plot.id},plot.id));}
   const price=Math.round(Number(body.price));
   if(!Number.isSafeInteger(price)||price<=0)return err("掛牌價異常");
   const valuation=landValuation(plot,row);
   if(price<valuation)return err("掛牌價不得低於地產估值 "+valuation.toLocaleString()+"（土地購入價＋建築投入），避免誤賣");
   if(price>valuation*10)return err("掛牌價上限為地產估值 10 倍（"+(valuation*10).toLocaleString()+"）");
   await env.DB.prepare("UPDATE lands SET list_price=?,version=version+1 WHERE plot_id=? AND owner_id=?").bind(price,plot.id,user.id).run();
   return J(await landsView(env,user,{listed:plot.id,listPrice:price},plot.id));
  }
  if(p==="/lands/build"&&req.method==="POST"){
   if(await activeCashSession(env,user.id))return err("交易場進行中，結算後再建造升級",409);
   await ensureLands(env);
   const plot=landPlot(body.plotId);if(!plot)return err("地塊不存在",404);
   if(plot.type==="landmark")return err("地標不可建造升級");
   const row=await env.DB.prepare("SELECT * FROM lands WHERE plot_id=?").bind(plot.id).first();
   if(row.owner_id!==user.id)return err("不是你的地產",403);
   if(row.level>=LAND_MAX_LEVEL)return err("已達最高等級 Lv."+LAND_MAX_LEVEL);
   // 買地→自選建築類型蓋房：Lv.0 必須選類型；已建造後類型固定、只能升級
   let btype=row.building_type||(row.level>0?"apartment":null);
   if(row.level===0){btype=String(body.buildingType||"");if(!LAND_BUILDINGS[btype])return err("請先選擇建築類型");}
   else if(body.buildingType&&body.buildingType!==btype)return err("已建造建築不可更換類型");
   await claimLandMoney(env,user); // 升級前先結算已累積租金，避免重置計租時間吃掉租金
   const cost=landBuildCost(plot,row.level,btype);
   const bal=await env.DB.prepare("SELECT cash FROM user_assets WHERE user_id=?").bind(user.id).first();
   if(!bal||bal.cash<cost)return err("資產不足，建造需要 "+cost.toLocaleString());
   const claim=await env.DB.prepare("UPDATE lands SET level=level+1,building_type=?,last_rent_at=datetime('now'),version=version+1 WHERE plot_id=? AND owner_id=? AND level=? AND version=?").bind(btype,plot.id,user.id,row.level,row.version).run();
   if(!claim.meta.changes)return err("地產狀態已改變，請重新整理",409);
   if(!await debitCash(env,user.id,cost,"land_build","land:"+plot.id)){
    await env.DB.prepare("UPDATE lands SET level=?,building_type=?,version=version+1 WHERE plot_id=? AND owner_id=?").bind(row.level,row.building_type,plot.id,user.id).run();
    return err("資產不足，建造已取消");}
   return J(await landsView(env,user,{built:plot.id,level:row.level+1,buildingType:btype,paid:cost},plot.id));
  }
  if(p==="/achievements"&&req.method==="GET")return J({ok:true,...await grantAchievements(env,user)});
  if(p==="/achievements/title"&&req.method==="POST"){
   const id=Number(body.id);const def=ACH_DEFS.find(a=>a[0]===id);if(!def)return err("成就不存在",404);
   const has=await env.DB.prepare("SELECT ach_id FROM user_achievements WHERE user_id=? AND ach_id=?").bind(user.id,id).first();
   if(!has)return err("尚未解鎖此成就",403);
   await env.DB.prepare("UPDATE users SET title_ach=?,custom_title=NULL WHERE id=?").bind(id,user.id).run();
   return J({ok:true,title:def[5]});
  }
  if(p==="/stocks"&&req.method==="GET"){
   if(!stocksCache.rows||Date.now()-stocksCache.t>3600000)
    stocksCache={t:Date.now(),rows:(await env.DB.prepare("SELECT id,name,sector,base_price,emerging FROM stocks ORDER BY id").all()).results};
   const rows=stocksCache.rows;
   return J({ok:true,count:rows.length,stocks:rows.map(r=>[r.id,r.name,r.sector,r.base_price,r.emerging?1:0])});
  }
  if(p==="/session/seed"&&req.method==="POST"){
   // 期貨預發種子：主頁背景預取，進場本機立即交易、背景 claim 同一種子建場（每人同時僅一顆未用種子，防挑種子）
   if(body.mode!=="futures")return err("僅期貨場預發種子");
   await env.DB.prepare("DELETE FROM seed_pool WHERE user_id=? AND mode='futures' AND used_at IS NULL AND created_at<=datetime('now','-30 minutes')").bind(user.id).run();
   let row=await env.DB.prepare("SELECT *,CAST((julianday('now')-julianday(created_at))*86400 AS INTEGER) age_sec FROM seed_pool WHERE user_id=? AND mode='futures' AND used_at IS NULL ORDER BY created_at DESC").bind(user.id).first();
   if(!row){const seed=crypto.getRandomValues(new Uint32Array(1))[0],sid2=crypto.randomUUID();
    await env.DB.prepare("INSERT INTO seed_pool(id,user_id,mode,seed,created_at) VALUES(?,?,'futures',?,datetime('now'))").bind(sid2,user.id,seed).run();
    row={id:sid2,seed,age_sec:0};}
   return J({ok:true,seedId:row.id,seed:row.seed,cash:user.cash,engVer:engVerOf(new Date().toISOString().slice(0,19).replace('T',' ')),ageSec:row.age_sec||0,expiresIn:1800}); // 期貨種子先回目前版本供本機開場，建場時若跨切換時間前端以 engVer 不符重建場次
  }
  if(p==="/session/start"&&req.method==="POST"){
   const mode=["swing","day","futures","us","crypto","challenge"].includes(body.mode)?body.mode:"swing";
   let seedRow=null;
   if(mode==="futures"&&body.seedId){
    seedRow=await env.DB.prepare("SELECT *,created_at<=datetime('now','-30 minutes') expired FROM seed_pool WHERE id=? AND user_id=? AND mode='futures'").bind(String(body.seedId),user.id).first();
    if(!seedRow)return err("行情種子不存在",404);
    if(seedRow.used_at&&seedRow.session_id){const prev=await env.DB.prepare("SELECT * FROM market_sessions WHERE id=? AND user_id=?").bind(seedRow.session_id,user.id).first();
     if(prev)return J({ok:true,...await sessionView(env,prev),claimed:true})}
    if(seedRow.expired)return err("行情種子已過期，請重新進場",410);
   }
   const cur=await env.DB.prepare("SELECT * FROM market_sessions WHERE user_id=? AND COALESCE(state,'PLAYING') IN ('READY','PLAYING','SETTLING','SETTLED') ORDER BY created_at DESC").bind(user.id).first();
   if(cur)return J({ok:true,...await sessionView(env,cur),resumed:true});
   let stock;
   if(mode==="futures"){const c=FUTURES[body.contract]||FUTURES.TMF;stock={id:body.contract&&FUTURES[body.contract]?body.contract:"TMF",name:c.name,base_price:c.base}}
   else if(mode==="us"||mode==="crypto"){const list=mode==="us"?US_STOCKS:CRYPTO_LIST;
    if(body.stockId&&!list.some(x=>x.id===String(body.stockId)))return err("找不到股票",404);
    stock=modeStock(mode,body.stockId?String(body.stockId):list[Math.floor(Math.random()*list.length)].id)}
   else if(body.stockId)stock=await env.DB.prepare("SELECT * FROM stocks WHERE id=?").bind(String(body.stockId)).first();
   else{const mx=await env.DB.prepare("SELECT MAX(rowid) m FROM stocks").first();
    const probe=1+Math.floor(Math.random()*Math.max(1,mx.m||1));
    stock=await env.DB.prepare("SELECT * FROM stocks WHERE rowid>=? ORDER BY rowid LIMIT 1").bind(probe).first()
     ||await env.DB.prepare("SELECT * FROM stocks ORDER BY rowid LIMIT 1").first()} // rowid 探測隨機選股，不 ORDER BY RANDOM() 掃 2,362 列排序
   if(!stock)return err("找不到股票",404);
   const seed=seedRow?seedRow.seed:crypto.getRandomValues(new Uint32Array(1))[0];
   const id=crypto.randomUUID();
   try{await env.DB.batch([
    env.DB.prepare("INSERT INTO market_sessions(id,user_id,mode,stock_id,seed,idx,start_equity,state,created_at) VALUES(?,?,?,?,?,?,?,'PLAYING',datetime('now'))").bind(id,user.id,mode,stock.id,seed,Math.max(0,modeCfg(mode).warm-1),mode==='challenge'?10000000:user.cash),
    ...(seedRow?[env.DB.prepare("UPDATE seed_pool SET used_at=datetime('now'),session_id=? WHERE id=? AND used_at IS NULL").bind(id,seedRow.id)]:[])]);
   }catch(e){const cur2=await env.DB.prepare("SELECT * FROM market_sessions WHERE user_id=? AND COALESCE(state,'PLAYING') IN ('READY','PLAYING','SETTLING','SETTLED') ORDER BY created_at DESC").bind(user.id).first();
    if(cur2)return J({ok:true,...await sessionView(env,cur2),resumed:true});throw e}
   // 新場輕量回應：前端本機生成行情，不必等 sessionView 多次查詢
   return J({ok:true,seed,local:true,cash:mode==='challenge'?10000000:user.cash,qty:0,avgCost:0,trades:[],
    session:{id,mode,engVer:engVerOf(new Date().toISOString().slice(0,19).replace('T',' ')),contract:mode==="futures"?stock.id:null,idx:Math.max(0,modeCfg(mode).warm-1),day:mode==="day"?0:1,totalDays:mode==="day"?54:mode==="futures"?60:120,status:"open",state:"PLAYING",startEquity:mode==='challenge'?10000000:user.cash,remainingDays:mode==="day"?54:mode==="futures"?60:120},
    stock:{id:stock.id,name:stock.name,sector:stock.sector||"期貨",emerging:!!stock.emerging,basePrice:stock.base_price}});
  }
  const sess=async()=>await env.DB.prepare("SELECT * FROM market_sessions WHERE id=? AND user_id=?").bind(String(body.sessionId||url.searchParams.get("id")||""),user.id).first();
  if(p==="/session"&&req.method==="GET"){const s=await sess();if(!s)return err("場次不存在",404);return J({ok:true,...await sessionView(env,s)})}
  if(p==="/session/finish"&&req.method==="POST"){
   const s=await sess();if(!s)return err("場次不存在",404);
   // 本機交易結算驗證：送整場紀錄，後端以種子重算，通過才入帳
   if(Array.isArray(body.trades)){
    if(stateOf(s)==="SETTLED"||stateOf(s)==="CLOSED"){
      const result=s.result_json?JSON.parse(s.result_json):null;
      return J({ok:true,duplicate:true,result})}
    if(stateOf(s)!=="PLAYING"&&stateOf(s)!=="SETTLING")return err("場次狀態不可結算"); // SETTLING 且無 claim token＝舊版結算批次失敗卡住（批次原子未入帳），允許安全重試；有 token 代表另一請求結算中，下方 claim 擋下
    if(s.mode==="crypto"&&String(s.created_at)>="2026-12-15 16:00:00"&&body.trades.some(t=>Number(t&&t.lev)>50))return err("結算驗證未通過：虛擬幣槓桿最高 50 倍",422); // 2026-12-16 台北時間起新場次最高 50 倍，舊場次重算相容
    const stock=modeStockOf(s)||await env.DB.prepare("SELECT * FROM stocks WHERE id=?").bind(s.stock_id).first();
    let rep=null;
    const engVer=engVerOf(s.created_at);
    // 重播候選：現行順序（進根先強平，與即時一致）優先；走勢引擎另一版本次之（舊前端快取相容）；
    // v190 切換前已開的場次再加舊重播順序（先交易後強平），claimed 相符才接受，避免舊快取前端結算被擋；切換後新場一律現行順序
    const legacyOk=String(s.created_at)<"2026-12-19 18:15:00"; // UTC，v190 後端部署切換點
    const cands=[[engVer,false],[engVer===2?1:2,false],...(legacyOk?[[engVer,true],[engVer===2?1:2,true]]:[])];
    for(const [v,legacy] of cands){
     let r=null;try{r=replaySession(stock,s.seed,s.start_equity,body.trades,Number(body.finalIdx),s.mode,s.stock_id,v,legacy)}catch(e){}
     if(!r)continue;
     if(body.claimedFinalCash==null||Number(body.claimedFinalCash)===r.finalCash){rep=r;break}
     if(!rep)rep=r; // 無相符候選時保留現行順序結果，後面以金額不符回 422
    }
    if(!rep)return err("結算驗證未通過：交易紀錄無法重算",422);
    if(body.claimedFinalCash!=null&&Number(body.claimedFinalCash)!==rep.finalCash&&Number(body.claimedFinalCash)<MAX_MONEY)
      return err("結算驗證未通過：最終資產與後端重算不符",422); // 舊前端封頂 claimed=1e300 與新引擎逐筆封頂重算可能差一點，以後端重算為準入帳，不放大資產
    const existing=(await env.DB.prepare("SELECT side,qty,bar_idx FROM trades WHERE session_id=? ORDER BY created_at,rowid").bind(s.id).all()).results;
    if(existing.length>body.trades.length||existing.some((t,i)=>t.side!==body.trades[i].side||t.qty!==Number(body.trades[i].qty)||t.bar_idx!==Number(body.trades[i].bar_idx)))
      return err("結算驗證未通過：與既有交易紀錄不符",422);
    const claimToken=crypto.randomUUID();
    const claim=await env.DB.prepare("UPDATE market_sessions SET state='SETTLING',settle_claim=? WHERE id=? AND (COALESCE(state,'PLAYING')='PLAYING' OR (state='SETTLING' AND settle_claim IS NULL))").bind(claimToken,s.id).run();
    if(!claim.meta.changes){const s2=await sess();if(stateOf(s2)==="SETTLED"||stateOf(s2)==="CLOSED")return J({ok:true,duplicate:true,result:s2.result_json?JSON.parse(s2.result_json):null,...await sessionView(env,s2)});return err("結算處理中，請稍後再按一次結算",409)}
    let result=null,storedCash=0,cashRow=null;
    try{
    cashRow=await env.DB.prepare("SELECT cash,coins,COALESCE(xp,0) xp FROM user_assets WHERE user_id=?").bind(user.id).first();
    const stmts=[];
    // 結算瘦身：orders 只寫不讀，停寫（表與歷史保留不刪）。冪等不靠 orders：SETTLED/CLOSED 直接回 duplicate、claim 以 state='PLAYING' 原子搶 SETTLING 只有贏家進 batch、batch 原子入帳；trades 保留為成交紀錄，order_id 仍填產生的 id 可追溯
    rep.filled.slice(existing.length).forEach(f=>{
      stmts.push(env.DB.prepare("INSERT INTO trades(id,order_id,user_id,session_id,stock_id,side,qty,price,amount,fee,tax,pnl,bar_idx,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),crypto.randomUUID(),user.id,s.id,s.stock_id,f.side,f.qty,f.price,f.amount,f.fee,f.tax,f.pnl,f.bar_idx));
    });
    const ret=s.start_equity>0?(rep.finalCash-s.start_equity)/s.start_equity:0;
    const fixedFunds=s.mode==="challenge"||s.mode==="daily"; // 挑戰賽/每日挑戰固定資金1000萬：不改現金、不計週榜、不破產重置
    const bankruptReset=!fixedFunds&&rep.finalCash<500000; // 結算現金低於 50 萬重置 100 萬，固定資金模式不影響總資產
    storedCash=bankruptReset?1000000:rep.finalCash;
    const profit=rep.finalCash-s.start_equity;
    const reward=settleReward(s.mode,Number(body.finalIdx),ret);
    // 排名與舊版等價：舊版入帳後 COUNT(cash>finalCash)+1；此處先數他人（排除自己）再加自己入帳後現金是否高於 finalCash（挑戰賽現金不變、破產重置以 100 萬計，與舊版一致）
    const rankRow=await env.DB.prepare("SELECT COUNT(*) c FROM user_assets WHERE cash>? AND user_id<>?").bind(rep.finalCash,user.id).first();
    result=buildResult(s,user,stock,rep.filled,rankRow.c+((fixedFunds?cashRow.cash:storedCash)>rep.finalCash?1:0)+1,rep.finalCash,reward,bankruptReset?{bankruptReset:true,resetCash:1000000}:null);
    stmts.push(env.DB.prepare("UPDATE market_sessions SET idx=?,status='finished',state='SETTLED',settle_claim=NULL,finished_at=datetime('now'),settled_at=datetime('now'),result_json=? WHERE id=?").bind(Number(body.finalIdx),JSON.stringify(result),s.id)); // result_json 併入同一次場次更新，結算後不再多寫一次
    if(s.mode==="daily")stmts.push(env.DB.prepare("UPDATE daily_challenge SET state='settled',return_rate=?,profit=?,settled_at=datetime('now') WHERE session_id=? AND user_id=? AND state='playing'").bind(ret,profit,s.id,user.id)); // 每日挑戰成績與結算同 batch 原子入帳
    if(!fixedFunds){ // 固定資金模式獨立結算，不影響總資產；現金/法人幣/XP 合併一次 user_assets 更新（舊版兩次）
     stmts.push(env.DB.prepare("UPDATE user_assets SET cash=?,peak_cash=MAX(COALESCE(peak_cash,0),?),coins=coins+?,xp=COALESCE(xp,0)+?,updated_at=datetime('now') WHERE user_id=?").bind(storedCash,storedCash,reward.coins,reward.xp,user.id));
     stmts.push(env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"settle_verified",rep.finalCash-cashRow.cash,rep.finalCash,s.id));
     if(bankruptReset)stmts.push(env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"bankrupt_reset",1000000-rep.finalCash,1000000,s.id));}
    else stmts.push(env.DB.prepare("UPDATE user_assets SET coins=coins+?,xp=COALESCE(xp,0)+?,updated_at=datetime('now') WHERE user_id=?").bind(reward.coins,reward.xp,user.id));
    if(reward.coins)stmts.push(env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"settle_coins",reward.coins,(cashRow.coins||0)+reward.coins,s.id));
    // 結算瘦身：不再寫 settle_xp 帳本（XP 非資產、無任何讀取端靠 kind 查 XP，XP 仍入 user_assets、reward 仍在 result_json）；settle_verified/settle_coins/bankrupt_reset 金額與餘額語意不同，保留分筆可稽核
    if(s.mode==="day")stmts.push(env.DB.prepare("INSERT INTO player_records(user_id,mode,best_return,plays,wins,winrate_day) VALUES(?,'day',?,1,?,?) ON CONFLICT(user_id,mode) DO UPDATE SET best_return=MAX(COALESCE(best_return,-999),excluded.best_return),plays=plays+1,wins=wins+excluded.wins,winrate_day=(wins+excluded.wins)*1.0/(plays+1)").bind(user.id,ret,ret>0?1:0,ret>0?1:0));
    else if(s.mode==="futures")stmts.push(env.DB.prepare("INSERT INTO player_records(user_id,mode,best_return,best_futures_profit,plays,wins) VALUES(?,'futures',?,?,1,?) ON CONFLICT(user_id,mode) DO UPDATE SET best_return=MAX(COALESCE(best_return,-999),excluded.best_return),best_futures_profit=MAX(COALESCE(best_futures_profit,-9223372036854775808),excluded.best_futures_profit),plays=plays+1,wins=wins+excluded.wins").bind(user.id,ret,profit,ret>0?1:0));
    else if(s.mode==="us")stmts.push(env.DB.prepare("INSERT INTO player_records(user_id,mode,best_return,best_us_profit,plays,wins) VALUES(?,'us',?,?,1,?) ON CONFLICT(user_id,mode) DO UPDATE SET best_return=MAX(COALESCE(best_return,-999),excluded.best_return),best_us_profit=MAX(COALESCE(best_us_profit,-9223372036854775808),excluded.best_us_profit),plays=plays+1,wins=wins+excluded.wins").bind(user.id,ret,profit,ret>0?1:0));
    else if(s.mode==="daily")stmts.push(env.DB.prepare("INSERT INTO player_records(user_id,mode,best_return,plays,wins) VALUES(?,'daily',?,1,?) ON CONFLICT(user_id,mode) DO UPDATE SET best_return=MAX(COALESCE(best_return,-999),excluded.best_return),plays=plays+1,wins=wins+excluded.wins").bind(user.id,ret,ret>0?1:0)); // 每日挑戰獨立紀錄，不計挑戰賽勝場/段位
    else if(s.mode==="challenge")stmts.push(env.DB.prepare("INSERT INTO player_records(user_id,mode,best_return,plays,wins) VALUES(?,'challenge',?,1,?) ON CONFLICT(user_id,mode) DO UPDATE SET best_return=MAX(COALESCE(best_return,-999),excluded.best_return),plays=plays+1,wins=wins+excluded.wins").bind(user.id,ret,ret>0?1:0)); // 報酬率為正算一勝，計入自己戰績
    else if(s.mode==="crypto")stmts.push(env.DB.prepare("INSERT INTO player_records(user_id,mode,best_return,plays,wins) VALUES(?,'crypto',?,1,?) ON CONFLICT(user_id,mode) DO UPDATE SET best_return=MAX(COALESCE(best_return,-999),excluded.best_return),plays=plays+1,wins=wins+excluded.wins").bind(user.id,ret,ret>0?1:0));
    else stmts.push(env.DB.prepare("INSERT INTO player_records(user_id,mode,best_return,best_swing_profit,plays,wins) VALUES(?,'swing',?,?,1,?) ON CONFLICT(user_id,mode) DO UPDATE SET best_return=MAX(COALESCE(best_return,-999),excluded.best_return),best_swing_profit=MAX(COALESCE(best_swing_profit,-9223372036854775808),excluded.best_swing_profit),plays=plays+1,wins=wins+excluded.wins").bind(user.id,ret,profit,ret>0?1:0));
    if(!fixedFunds)stmts.push(env.DB.prepare("INSERT INTO weekly_profit(week_start,user_id,profit,plays) VALUES(?,?,?,1) ON CONFLICT(week_start,user_id) DO UPDATE SET profit=profit+excluded.profit,plays=plays+1").bind(weekStartTaipei(),user.id,profit)); // 本週獲利榜累計（挑戰賽固定資金不計）
    await env.DB.batch(stmts);
    }catch(e){await env.DB.prepare("UPDATE market_sessions SET state='PLAYING',settle_claim=NULL WHERE id=? AND settle_claim=?").bind(s.id,claimToken).run().catch(()=>{});throw e} // 結算批次失敗回滾 PLAYING 可重試，不再卡 SETTLING；批次原子，失敗即未入帳
    for(const k of Object.keys(boardCache))delete boardCache[k]; // 結算後清榜快取，週榜/勝率榜即時反映（快取僅60秒、清掉成本低）
    s.idx=Number(body.finalIdx);s.status="finished";s.state="SETTLED";s.result_json=JSON.stringify(result);
    const ach=await grantAchievements(env,{...user,cash:(s.mode==="challenge"||s.mode==="daily")?cashRow.cash:storedCash}); // fixedFunds 定義在上方 try 區塊內，此處在區塊外須直接判斷 mode（v200 驗證抓到 ReferenceError 讓每場結算入帳後回 500）
    return J({ok:true,verified:true,result,achievements:{unlocked:ach.unlocked,total:ach.total,coins:ach.coins,newlyUnlocked:ach.newlyUnlocked}});
   }
   return err("結算資料不完整，請重新整理後再結算",422); // 舊版無 trades 結算分支已移除
  }
  if(p==="/session/close"&&req.method==="POST"){
   const s=await sess();if(!s)return err("場次不存在",404);
   if(stateOf(s)==="CLOSED")return J({ok:true,duplicate:true,state:"CLOSED"});
   if(stateOf(s)!=="SETTLED")return err("尚未結算，不可離開場次");
   await env.DB.prepare("UPDATE market_sessions SET state='CLOSED',closed_at=datetime('now') WHERE id=? AND state='SETTLED'").bind(s.id).run();
   return J({ok:true,state:"CLOSED"});
  }
  return err("not found",404);
 }catch(e){return err("server: "+e.message,500)}
}};
