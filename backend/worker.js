// 第四法人 backend — server-authoritative assets & market engine (original implementation)
const EVENTS=[["法說會報喜，營收創高",.06],["外資大舉買超",.05],["投信連續加碼",.04],["新產品訂單爆發",.08],["財報優於預期",.07],["獲得大客戶長約",.06],["股利政策優於預期",.04],["產業景氣轉強",.05],["併購題材發酵",.07],["庫藏股實施",.05],["法人調升目標價",.04],["新廠投產順利",.05],["訂單能見度提升",.04],["市場資金回流",.03],["技術突破利多",.09],["財報不如預期",-.07],["外資大舉賣超",-.05],["投信調節持股",-.04],["訂單遞延",-.06],["毛利率下滑",-.06],["法人調降評等",-.05],["產業景氣轉弱",-.05],["大客戶砍單",-.08],["匯損衝擊獲利",-.04],["原物料成本上漲",-.04],["監管調查消息",-.07],["高層人事異動",-.03],["市場避險情緒升溫",-.04],["競爭對手降價搶單",-.05],["供應鏈中斷",-.09]];
const WARM=45,TOTAL=165,FEE=0.001425,TAX=0.003;
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Content-Type,Authorization","Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{...cors,"Content-Type":"application/json"}});
const err=(m,s=400)=>J({ok:false,error:m},s);
async function sha(s){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
function rng(seed){let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function tick(p){return p<10?.01:p<50?.05:p<100?.1:p<500?.5:p<1000?1:5}
const roundTick=p=>{const t=tick(p);return Math.max(t,Math.round(p/t)*t)};
function genBars(stock,seed){
 const r=rng(seed),lim=stock.emerging?0.5:0.10;let price=stock.base_price*(0.85+r()*0.3),trend=(r()-0.48)*0.004,vol=0.012+r()*0.02;const bars=[];
 for(let i=0;i<TOTAL;i++){
  if(i>0&&i%20===0){trend=(r()-0.48)*0.005;vol=0.01+r()*0.025}
  const prev=price;let ev=null,shock=0;
  if(i>=WARM&&r()<0.09){const e=EVENTS[Math.floor(r()*30)];ev=e[0];shock=e[1]*(0.5+r())}
  const gap=(r()-0.5)*vol*0.6;
  let open=roundTick(prev*(1+gap));
  open=Math.min(prev*(1+lim),Math.max(prev*(1-lim),open));
  let ch=trend+(r()+r()+r()-1.5)/1.5*vol+shock;
  ch=Math.max(-lim,Math.min(lim,ch));
  let close=roundTick(prev*(1+ch));
  close=Math.min(roundTick(prev*(1+lim)),Math.max(roundTick(prev*(1-lim)),close));
  const hi=roundTick(Math.min(prev*(1+lim),Math.max(open,close)*(1+r()*vol*0.5)));
  const lo=roundTick(Math.max(prev*(1-lim),Math.min(open,close)*(1-r()*vol*0.5)));
  const volume=Math.round((200+r()*4800)*(1+Math.abs(ch)*18+(ev?1.5:0)));
  bars.push({i,open:+open.toFixed(2),high:+hi.toFixed(2),low:+lo.toFixed(2),close:+close.toFixed(2),volume,event:ev,prevClose:+prev.toFixed(2)});
  price=close;
 }
 return bars;
}
async function auth(env,req){
 const t=(req.headers.get("Authorization")||"").replace("Bearer ","");if(!t)return null;
 const h=await sha(t);
 return await env.DB.prepare("SELECT u.id,u.name,u.avatar,a.cash,a.coins FROM users u JOIN user_assets a ON a.user_id=u.id WHERE u.token_hash=?").bind(h).first();
}
async function issueToken(env,userId){
 const token=crypto.randomUUID()+crypto.randomUUID();
 await env.DB.prepare("UPDATE users SET token_hash=?,last_seen=datetime('now') WHERE id=?").bind(await sha(token),userId).run();
 return token;
}
async function sessionView(env,s){
 const stock=await env.DB.prepare("SELECT * FROM stocks WHERE id=?").bind(s.stock_id).first();
 const bars=genBars(stock,s.seed).slice(0,s.idx+1);
 const pos=await env.DB.prepare("SELECT * FROM positions WHERE session_id=?").bind(s.id).first();
 const user=await env.DB.prepare("SELECT a.cash FROM user_assets a WHERE a.user_id=?").bind(s.user_id).first();
 const cur=bars[bars.length-1];
 const trades=(await env.DB.prepare("SELECT side,qty,price,amount,fee,tax,pnl,bar_idx,created_at FROM trades WHERE session_id=? ORDER BY created_at").bind(s.id).all()).results;
 return {session:{id:s.id,mode:s.mode,idx:s.idx,day:Math.max(0,s.idx-WARM+1),totalDays:120,status:s.status,state:stateOf(s),startEquity:s.start_equity,remainingDays:Math.max(0,120-Math.max(0,s.idx-WARM+1))},result:s.result_json?JSON.parse(s.result_json):null,
  stock:{id:stock.id,name:stock.name,sector:stock.sector,emerging:!!stock.emerging},
  bars,price:cur.close,prevClose:cur.prevClose,event:cur.event,
  cash:user.cash,qty:pos?pos.qty:0,avgCost:pos?pos.avg_cost:0,
  equity:user.cash+(pos?Math.round(pos.qty*cur.close):0),trades};
}

let sessColsReady=false;
async function ensureSessCols(env){
 if(sessColsReady)return;
 const cols=(await env.DB.prepare("PRAGMA table_info(market_sessions)").all()).results.map(c=>c.name);
 for(const [n,t] of [["state","TEXT"],["result_json","TEXT"],["settled_at","TEXT"],["closed_at","TEXT"]])
  if(!cols.includes(n))await env.DB.prepare(`ALTER TABLE market_sessions ADD COLUMN ${n} ${t}`).run();
 await env.DB.prepare("UPDATE market_sessions SET state=CASE WHEN status='finished' THEN 'SETTLED' ELSE 'PLAYING' END WHERE state IS NULL").run();
 const ucols=(await env.DB.prepare("PRAGMA table_info(users)").all()).results.map(c=>c.name);
 if(!ucols.includes("avatar"))await env.DB.prepare("ALTER TABLE users ADD COLUMN avatar TEXT").run();
 const rcols=(await env.DB.prepare("PRAGMA table_info(player_records)").all()).results.map(c=>c.name);
 for(const [n,t] of [["best_swing_profit","INTEGER"],["best_futures_profit","INTEGER"],["best_us_profit","INTEGER"],["winrate_day","REAL"],["land_count","INTEGER"]])
  if(!rcols.includes(n))await env.DB.prepare(`ALTER TABLE player_records ADD COLUMN ${n} ${t}`).run();
 // 回填波段最佳單場獲利金額（真值：已結算場次 result_json.profit 最大值）
 const settled=(await env.DB.prepare("SELECT user_id,result_json FROM market_sessions WHERE result_json IS NOT NULL").all()).results;
 const bestP={};for(const s of settled){try{const r=JSON.parse(s.result_json);if(typeof r.profit==="number")bestP[s.user_id]=Math.max(bestP[s.user_id]??-Infinity,r.profit)}catch(e){}}
 for(const [uid,p] of Object.entries(bestP))
  await env.DB.prepare("INSERT INTO player_records(user_id,mode,best_swing_profit) VALUES(?,'swing',?) ON CONFLICT(user_id,mode) DO UPDATE SET best_swing_profit=MAX(COALESCE(best_swing_profit,-9223372036854775808),excluded.best_swing_profit)").bind(uid,Math.round(p)).run();
 sessColsReady=true;
}
const stateOf=s=>s.state||(s.status==="finished"?"SETTLED":"PLAYING");
async function buildResult(env,s,finalCash){
 const trades=(await env.DB.prepare("SELECT side,pnl FROM trades WHERE session_id=?").bind(s.id).all()).results;
 const sells=trades.filter(t=>t.side==="sell");
 const wins=sells.filter(t=>t.pnl>0).length,losses=sells.filter(t=>t.pnl<0).length;
 const pnls=sells.map(t=>t.pnl);
 const rankRow=await env.DB.prepare("SELECT COUNT(*) c FROM user_assets WHERE cash>?").bind(finalCash).first();
 const stock=await env.DB.prepare("SELECT id,name FROM stocks WHERE id=?").bind(s.stock_id).first();
 const u=await env.DB.prepare("SELECT name FROM users WHERE id=?").bind(s.user_id).first();
 return {sessionId:s.id,playerName:u?u.name:"",stockId:stock.id,stockName:stock.name,
  initialCash:s.start_equity,finalCash,profit:finalCash-s.start_equity,
  returnRate:s.start_equity?(finalCash-s.start_equity)/s.start_equity:0,
  tradeCount:trades.length,sellCount:sells.length,wins,losses,
  winRate:sells.length?wins/sells.length:null,
  bestTrade:pnls.length?Math.max(...pnls):null,worstTrade:pnls.length?Math.min(...pnls):null,
  rank:rankRow.c+1,state:"SETTLED"};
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
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_presence_seen ON presence(last_seen)").run();
 presenceReady=true;
}
async function onlineCount(env){
 await ensurePresence(env);
 await env.DB.prepare("DELETE FROM presence WHERE last_seen<=datetime('now','-7 minutes')").run();
 const o=await env.DB.prepare("SELECT COUNT(DISTINCT identity) c FROM presence WHERE last_seen>datetime('now','-7 minutes')").first();
 return o.c;
}
export default{async fetch(req,env){
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 const url=new URL(req.url),p=url.pathname;
 try{
  await ensureSessCols(env);
  if(p==="/health")return J({ok:true,service:"fourth-api"});
  if(p==="/market/status"&&req.method==="GET"){
   const t=await env.DB.prepare("SELECT COUNT(*) c FROM market_sessions WHERE date(created_at,'+8 hours')=date('now','+8 hours')").first();
   return J({ok:true,marketOpen:true,todaySessions:t.c,online:await onlineCount(env)});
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
   const text=String(body.text||"").trim().slice(0,500);if(!text)return err("請輸入反饋內容");
   await env.DB.prepare("CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT,text TEXT NOT NULL,created_at TEXT NOT NULL)").run();
   await env.DB.prepare("INSERT INTO feedback(id,user_id,name,text,created_at) VALUES(?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),u.id,u.name,text).run();
   return J({ok:true});
  }
  if(p==="/auth/register"&&req.method==="POST"){
   const name=String(body.name||"").trim().slice(0,12),code=String(body.code||"").trim().toUpperCase();
   if(!name||code.length<8)return err("名字與備用碼必填");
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
   const code=String(body.code||"").trim().toUpperCase();if(code.length<8)return err("請輸入備用碼");
   const u=await env.DB.prepare("SELECT u.id,u.name,a.cash FROM users u JOIN user_assets a ON a.user_id=u.id WHERE u.code_hash=?").bind(await sha("t4:"+code)).first();
   if(!u)return err("備用碼不正確，找不到帳號",404);
   return J({ok:true,token:await issueToken(env,u.id),name:u.name,cash:u.cash});
  }
  const user=await auth(env,req);if(!user)return err("未登入",401);
  if(p==="/me"){
   const rec=await env.DB.prepare("SELECT * FROM player_records WHERE user_id=? AND mode='swing'").bind(user.id).first();
   const cur=await env.DB.prepare("SELECT * FROM market_sessions WHERE user_id=? AND COALESCE(state,'PLAYING') IN ('READY','PLAYING','SETTLING','SETTLED') ORDER BY created_at DESC").bind(user.id).first();
   return J({ok:true,name:user.name,avatar:user.avatar||null,cash:user.cash,coins:user.coins,bestSwing:rec?rec.best_return:null,plays:rec?rec.plays:0,openSession:cur&&stateOf(cur)==="PLAYING"?cur.id:null,sessionState:cur?stateOf(cur):null,sessionId:cur?cur.id:null});
  }

  if(p==="/avatar"&&req.method==="POST"){
   const av=String(body.avatar||"");
   if(!av||av.length>60000)return err("頭像資料過大或為空");
   if(!av.startsWith("data:image/")&&av.length>8)return err("頭像格式不正確");
   await env.DB.prepare("UPDATE users SET avatar=? WHERE id=?").bind(av,user.id).run();
   return J({ok:true});
  }
  if(p==="/leaderboard"&&req.method==="GET"){
   const COLS={swing:"r.best_swing_profit",day:"r.winrate_day",futures:"r.best_futures_profit",us:"r.best_us_profit",land:"r.land_count"};
   const type=["cash","swing","day","futures","us","land"].includes(url.searchParams.get("type"))?url.searchParams.get("type"):"cash";
   let rows;
   if(type==="cash"){
    rows=(await env.DB.prepare("SELECT u.id,u.name,u.avatar,a.cash,r.best_return best,COALESCE(r.plays,0) plays,COALESCE(r.wins,0) wins,a.cash value FROM users u JOIN user_assets a ON a.user_id=u.id LEFT JOIN player_records r ON r.user_id=u.id AND r.mode='swing' ORDER BY a.cash DESC,u.created_at ASC,u.id ASC LIMIT 100").all()).results;
   }else{
    const col=COLS[type];
    rows=(await env.DB.prepare(`SELECT u.id,u.name,u.avatar,a.cash,r.best_return best,COALESCE(r.plays,0) plays,COALESCE(r.wins,0) wins,${col} value FROM users u JOIN user_assets a ON a.user_id=u.id JOIN player_records r ON r.user_id=u.id AND r.mode='swing' WHERE ${col} IS NOT NULL ORDER BY ${col} DESC,a.cash DESC,u.created_at ASC,u.id ASC LIMIT 100`).all()).results;
   }
   const total=(await env.DB.prepare("SELECT COUNT(*) c FROM users").first()).c;
   const meRow=rows.findIndex(r=>r.id===user.id);
   let myRank=meRow>=0?meRow+1:null;
   if(myRank==null&&type==="cash")myRank=(await env.DB.prepare("SELECT COUNT(*) c FROM user_assets WHERE cash>?").bind(user.cash).first()).c+1;
   const tierOf=c=>c>=5e10?"第四法人":c>=5e9?"傳奇交易員":c>=5e8?"王牌交易員":c>=1e8?"精英交易員":c>=3e7?"資深交易員":c>=1e7?"熟練交易員":c>=5e6?"進階交易員":c>=2e6?"新手交易員":"菜鳥交易員";
   const titleOf=r=>r.best>=1?"第四法人之神":r.best>=0.5?"傳奇操盤手":r.best>=0.3?"主升段狙擊手":r.best>=0.1?"波段獵手":r.wins>=10?"常勝法人":r.plays>=25?"市場倖存者":r.plays>=10?"股海老司機":r.cash>=1e8?"億級法人":r.cash>=1e7?"千萬法人":"韭菜之星";
   return J({ok:true,type,total,myRank,rows:rows.map((r,i)=>({rank:i+1,name:r.name,avatar:r.avatar||null,title:titleOf(r),tier:tierOf(r.cash),cash:r.cash,best:r.best,value:r.value,plays:r.plays,wins:r.wins,me:r.id===user.id}))});
  }
  if(p==="/achievements"&&req.method==="GET"){
   const rec=await env.DB.prepare("SELECT * FROM player_records WHERE user_id=? AND mode='swing'").bind(user.id).first();
   const tr=await env.DB.prepare("SELECT COUNT(*) c,SUM(CASE WHEN side='sell' AND pnl>0 THEN 1 ELSE 0 END) sellWins FROM trades WHERE user_id=?").bind(user.id).first();
   const st={cash:user.cash,plays:rec?rec.plays:0,wins:rec?rec.wins:0,best:rec&&rec.best_return!=null?rec.best_return:null,trades:tr.c,sellWins:tr.sellWins||0};
   const A=(id,icon,name,desc,title,cur,target,fmtType)=>({id,icon,name,desc,title,cur:Math.min(cur,target),target,unlocked:cur>=target,fmtType:fmtType||"num"});
   const list=[
    A("first_trade","🌱","初入市場","完成第 1 筆交易","市場新鮮人",st.trades,1),
    A("plays1","🎬","第一場結算","完成 1 場波段結算","第四法人見習生",st.plays,1),
    A("plays5","🔁","漸入佳境","完成 5 場波段結算","穩定操盤手",st.plays,5),
    A("plays10","🏃","市場常客","完成 10 場波段結算","股海老司機",st.plays,10),
    A("plays25","🧭","身經百戰","完成 25 場波段結算","市場倖存者",st.plays,25),
    A("wins1","🎉","首勝入袋","贏下 1 場結算","初嘗甜頭",st.wins,1),
    A("wins5","🔥","連戰皆捷","累積贏下 5 場","獲利製造機",st.wins,5),
    A("wins10","👑","常勝將軍","累積贏下 10 場","常勝法人",st.wins,10),
    A("sellwin1","💰","落袋為安","單筆賣出獲利 1 次","會賣才是師傅",st.sellWins,1),
    A("best0","📈","正報酬","單場最佳報酬大於 0%","小賺怡情",st.best==null?0:Math.max(0,st.best),0.0001,"pct"),
    A("best10","🚀","一成行情","單場最佳報酬達 +10%","波段獵手",st.best==null?0:Math.max(0,st.best),0.10,"pct"),
    A("best30","🌕","三成大行情","單場最佳報酬達 +30%","主升段狙擊手",st.best==null?0:Math.max(0,st.best),0.30,"pct"),
    A("best50","⭐","翻倍在望","單場最佳報酬達 +50%","傳奇操盤手",st.best==null?0:Math.max(0,st.best),0.50,"pct"),
    A("best100","🏆","單場翻倍","單場最佳報酬達 +100%","第四法人之神",st.best==null?0:Math.max(0,st.best),1,"pct"),
    A("cash110","🪙","小有斬獲","總資產達 110 萬","百萬富翁",st.cash,1100000,"cash"),
    A("cash200","💎","資產翻倍","總資產達 200 萬","翻倍法人",st.cash,2000000,"cash"),
    A("cash500","🏦","五百萬俱樂部","總資產達 500 萬","市場大戶",st.cash,5000000,"cash"),
    A("cash1000","🌆","千萬身家","總資產達 1,000 萬","千萬法人",st.cash,10000000,"cash"),
    A("cash1e8","🌌","億級玩家","總資產達 1 億","億級法人",st.cash,100000000,"cash"),
    A("trades10","✍️","勤於交易","累積交易 10 筆","交易員日常",st.trades,10),
    A("trades50","⚙️","交易機器","累積交易 50 筆","無情下單機",st.trades,50),
   ];
   return J({ok:true,stats:st,unlocked:list.filter(a=>a.unlocked).length,total:list.length,list});
  }
  if(p==="/stocks/search"){
   const q="%"+(url.searchParams.get("q")||"")+"%";
   const rows=(await env.DB.prepare("SELECT id,name,sector,base_price,emerging FROM stocks WHERE id LIKE ? OR name LIKE ? ORDER BY id LIMIT 20").bind(q,q).all()).results;
   return J({ok:true,stocks:rows});
  }
  if(p==="/session/start"&&req.method==="POST"){
   const cur=await env.DB.prepare("SELECT * FROM market_sessions WHERE user_id=? AND COALESCE(state,'PLAYING') IN ('READY','PLAYING','SETTLING','SETTLED') ORDER BY created_at DESC").bind(user.id).first();
   if(cur)return J({ok:true,...await sessionView(env,cur),resumed:true});
   let stock;
   if(body.stockId)stock=await env.DB.prepare("SELECT * FROM stocks WHERE id=?").bind(String(body.stockId)).first();
   else stock=await env.DB.prepare("SELECT * FROM stocks ORDER BY RANDOM() LIMIT 1").first();
   if(!stock)return err("找不到股票",404);
   const seed=crypto.getRandomValues(new Uint32Array(1))[0];
   const id=crypto.randomUUID();
   await env.DB.batch([
    env.DB.prepare("INSERT INTO market_sessions(id,user_id,mode,stock_id,seed,idx,start_equity,state,created_at) VALUES(? ,?,'swing',?,?,?,?, 'PLAYING',datetime('now'))").bind(id,user.id,stock.id,seed,WARM-1,user.cash),
    env.DB.prepare("INSERT INTO positions(session_id,user_id,stock_id,qty,avg_cost) VALUES(?,?,?,0,0)").bind(id,user.id,stock.id)]);
   const s=await env.DB.prepare("SELECT * FROM market_sessions WHERE id=?").bind(id).first();
   return J({ok:true,...await sessionView(env,s)});
  }
  const sess=async()=>await env.DB.prepare("SELECT * FROM market_sessions WHERE id=? AND user_id=?").bind(String(body.sessionId||url.searchParams.get("id")||""),user.id).first();
  if(p==="/session"&&req.method==="GET"){const s=await sess();if(!s)return err("場次不存在",404);return J({ok:true,...await sessionView(env,s)})}
  if(p==="/session/advance"&&req.method==="POST"){
   const s=await sess();if(!s||stateOf(s)!=="PLAYING")return err("場次已結束");
   if(s.idx>=TOTAL-1)return err("已到最後一天，請結算");
   await env.DB.prepare("UPDATE market_sessions SET idx=idx+1 WHERE id=? AND idx=?").bind(s.id,s.idx).run();
   s.idx++;return J({ok:true,...await sessionView(env,s)});
  }
  if(p==="/trade"&&req.method==="POST"){
   const s=await sess();if(!s||stateOf(s)!=="PLAYING")return err("場次已結束");
   const side=body.side,qty=Number(body.qty),idem=String(body.idemKey||"");
   if(!idem)return err("缺少冪等鍵");
   const dup=await env.DB.prepare("SELECT id FROM orders WHERE idem_key=?").bind(idem).first();
   if(dup)return J({ok:true,duplicate:true,...await sessionView(env,s)});
   if(side!=="buy"&&side!=="sell")return err("交易方向錯誤");
   if(!Number.isSafeInteger(qty)||qty<=0||qty>1e9)return err("股數異常，已拒絕");
   const stock=await env.DB.prepare("SELECT * FROM stocks WHERE id=?").bind(s.stock_id).first();
   const price=genBars(stock,s.seed)[s.idx].close; // server price only; client price ignored
   const amount=Math.round(price*qty),fee=Math.max(20,Math.round(amount*FEE));
   const pos=await env.DB.prepare("SELECT * FROM positions WHERE session_id=?").bind(s.id).first();
   const cashRow=await env.DB.prepare("SELECT cash FROM user_assets WHERE user_id=?").bind(user.id).first();
   let newCash,newQty,newAvg,pnl=0,tax=0;
   if(side==="buy"){
    if(amount+fee>cashRow.cash)return err("可用資金不足");
    newCash=cashRow.cash-amount-fee;newQty=pos.qty+qty;
    newAvg=(pos.avg_cost*pos.qty+amount+fee)/newQty;
   }else{
    if(qty>pos.qty)return err("賣出股數超過持有數量");
    tax=Math.round(amount*TAX);pnl=amount-fee-tax-Math.round(pos.avg_cost*qty);
    newCash=cashRow.cash+amount-fee-tax;newQty=pos.qty-qty;newAvg=newQty?pos.avg_cost:0;
   }
   const oid=crypto.randomUUID();
   await env.DB.batch([
    env.DB.prepare("INSERT INTO orders(id,user_id,session_id,idem_key,side,qty,status,created_at) VALUES(?,?,?,?,?,?,'filled',datetime('now'))").bind(oid,user.id,s.id,idem,side,qty),
    env.DB.prepare("INSERT INTO trades(id,order_id,user_id,session_id,stock_id,side,qty,price,amount,fee,tax,pnl,bar_idx,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),oid,user.id,s.id,s.stock_id,side,qty,price,amount,fee,tax,pnl,s.idx),
    env.DB.prepare("UPDATE user_assets SET cash=?,updated_at=datetime('now') WHERE user_id=?").bind(newCash,user.id),
    env.DB.prepare("UPDATE positions SET qty=?,avg_cost=? WHERE session_id=?").bind(newQty,newAvg,s.id),
    env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,side,newCash-cashRow.cash,newCash,oid)]);
   return J({ok:true,filled:{side,qty,price,amount,fee,tax,pnl},...await sessionView(env,s)});
  }
  if(p==="/session/finish"&&req.method==="POST"){
   const s=await sess();if(!s)return err("場次不存在",404);
   if(stateOf(s)==="SETTLED"||stateOf(s)==="CLOSED"){
     let result=s.result_json?JSON.parse(s.result_json):null;
     if(!result){const v0=await sessionView(env,s);result=await buildResult(env,s,v0.cash);
       await env.DB.prepare("UPDATE market_sessions SET result_json=? WHERE id=?").bind(JSON.stringify(result),s.id).run();s.result_json=JSON.stringify(result)}
     return J({ok:true,duplicate:true,result,...await sessionView(env,s)})}
   if(stateOf(s)!=="PLAYING"&&stateOf(s)!=="SETTLING")return err("場次狀態不可結算");
   const claim=await env.DB.prepare("UPDATE market_sessions SET state='SETTLING' WHERE id=? AND COALESCE(state,'PLAYING')='PLAYING'").bind(s.id).run();
   if(!claim.meta.changes){const s2=await sess();return J({ok:true,duplicate:true,result:s2.result_json?JSON.parse(s2.result_json):null,...await sessionView(env,s2)})}
   s.state="SETTLING";
   const stock=await env.DB.prepare("SELECT * FROM stocks WHERE id=?").bind(s.stock_id).first();
   const price=genBars(stock,s.seed)[s.idx].close;
   const pos=await env.DB.prepare("SELECT * FROM positions WHERE session_id=?").bind(s.id).first();
   const cashRow=await env.DB.prepare("SELECT cash FROM user_assets WHERE user_id=?").bind(user.id).first();
   let newCash=cashRow.cash;const stmts=[];
   if(pos.qty>0){
    const amount=Math.round(price*pos.qty),fee=Math.max(20,Math.round(amount*FEE)),tax=Math.round(amount*TAX);
    const pnl=amount-fee-tax-Math.round(pos.avg_cost*pos.qty);newCash+=amount-fee-tax;
    const oid=crypto.randomUUID();
    stmts.push(env.DB.prepare("INSERT INTO orders(id,user_id,session_id,idem_key,side,qty,status,created_at) VALUES(?,?,?,?,?,?,'filled',datetime('now'))").bind(oid,user.id,s.id,"finish-"+s.id,"sell",pos.qty));
    stmts.push(env.DB.prepare("INSERT INTO trades(id,order_id,user_id,session_id,stock_id,side,qty,price,amount,fee,tax,pnl,bar_idx,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),oid,user.id,s.id,s.stock_id,"sell",pos.qty,price,amount,fee,tax,pnl,s.idx));
    stmts.push(env.DB.prepare("UPDATE positions SET qty=0,avg_cost=0 WHERE session_id=?").bind(s.id));
    stmts.push(env.DB.prepare("INSERT INTO asset_ledger(id,user_id,kind,delta,balance_after,ref,created_at) VALUES(?,?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(),user.id,"finish_sell",newCash-cashRow.cash,newCash,oid));
   }
   const ret=s.start_equity>0?(newCash-s.start_equity)/s.start_equity:0;
   stmts.push(env.DB.prepare("UPDATE user_assets SET cash=?,updated_at=datetime('now') WHERE user_id=?").bind(newCash,user.id));
   stmts.push(env.DB.prepare("UPDATE market_sessions SET status='finished',state='SETTLED',finished_at=datetime('now'),settled_at=datetime('now') WHERE id=?").bind(s.id));
   stmts.push(env.DB.prepare("INSERT INTO player_records(user_id,mode,best_return,best_swing_profit,plays,wins) VALUES(?,'swing',?,?,1,?) ON CONFLICT(user_id,mode) DO UPDATE SET best_return=MAX(COALESCE(best_return,-999),excluded.best_return),best_swing_profit=MAX(COALESCE(best_swing_profit,-9223372036854775808),excluded.best_swing_profit),plays=plays+1,wins=wins+excluded.wins").bind(user.id,ret,newCash-s.start_equity,ret>0?1:0));
   await env.DB.batch(stmts);
   s.status="finished";s.state="SETTLED";
   const result=await buildResult(env,s,newCash);
   await env.DB.prepare("UPDATE market_sessions SET result_json=? WHERE id=?").bind(JSON.stringify(result),s.id).run();
   s.result_json=JSON.stringify(result);
   return J({ok:true,result,...await sessionView(env,s)});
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
