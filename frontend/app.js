const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const API="https://fourth-api.leekgame.workers.dev";
const show=id=>{document.querySelectorAll('main').forEach(m=>m.classList.add('hidden'));$(id).classList.remove('hidden')};
const BIG_UNITS=[[1e48,"極"],[1e44,"載"],[1e40,"正"],[1e36,"澗"],[1e32,"溝"],[1e28,"穰"],[1e24,"秭"],[1e20,"垓"],[1e16,"京"],[1e12,"兆"],[1e8,"億"],[1e4,"萬"]];
const fmtBig=a=>{if(a>=1e52)return a.toExponential(2).replace("e+","×10^");for(const[u,name]of BIG_UNITS)if(a>=u)return (a/u).toFixed(2).replace(/\.?0+$/,"")+" "+name;return null};
function fmt(n){n=Math.round(n);if(!isFinite(n))return n>0?"1.00×10^300":"0";const a=Math.abs(n),s=n<0?"-":"";
 return s+(fmtBig(a)||a.toLocaleString())}
const fmtUSD=twd=>{const v=twd/33,b=fmtBig(Math.abs(v));return '$'+(v<0?'-':'')+(b||(Math.abs(v)>=1?Math.abs(v).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}):Number(Math.abs(v).toPrecision(4)).toString()))}; // 美股/虛擬幣內部台幣計價、顯示美金（匯率33），大金額用萬/億/兆/京縮寫不爆版
const isUSDMode=()=>S&&(S.mode==='us'||S.mode==='crypto');
const fmtQty=(q,cr)=>{q=Math.abs(Number(q)||0);const b=q>=1e4?fmtBig(q):null;if(b)return b;return (cr!=null?cr:S&&S.mode==='crypto')?String(Math.round(q*1e6)/1e6):Math.round(q).toLocaleString()}; // 數量大時用萬/億/兆/京縮寫顯示（實際下單數量不變），虛擬幣小數最小0.000001
async function api(path,body){
 const t=localStorage.getItem('t4-token');
 const r=await fetch(API+path,{method:body?"POST":"GET",cache:'no-store',headers:{"Content-Type":"application/json",...(t?{Authorization:"Bearer "+t}:{})},body:body?JSON.stringify(body):undefined});
 const d=await r.json().catch(()=>({ok:false,error:"連線失敗"}));
 if(!d.ok)throw new Error(d.error||"連線失敗");
 return d;
}
/* 本機快取（僅顯示加速，解鎖/法人幣/資產以後端為準） */
const cacheScope=()=>encodeURIComponent(localStorage.getItem('t4-name')||'guest');
const idle=fn=>window.requestIdleCallback?requestIdleCallback(fn,{timeout:1200}):setTimeout(fn,60);
function idleWrite(k,v){idle(()=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}})}
function cacheSet(k,v){try{localStorage.setItem('t4c-'+cacheScope()+'-'+k,JSON.stringify({t:Date.now(),v}))}catch(e){}} // 同步寫入：地圖/結算更新後立刻讀得到，不被 idle 延遲寫入的舊快取蓋回
function cacheGet(k){try{const c=JSON.parse(localStorage.getItem('t4c-'+cacheScope()+'-'+k)||'null');return c?c.v:null}catch(e){return null}}
let knownCoins=null;
function syncCoins(balance){if(balance==null||!isFinite(Number(balance)))return;const coins=Number(balance);knownCoins=coins;
 ['homeCoins','pCoins','shopCoins','mapCoins'].forEach(id=>{if($(id))$(id).textContent=coins.toLocaleString()});
 const me=cacheGet('home');if(me&&me.coins!==coins){me.coins=coins;cacheSet('home',me)} // 商店扣幣/每日獎勵/結算發幣同步回主頁快取，成就頁不讀舊值
 const cm=cacheGet('achmeta');
 if(cm&&cm.pach){const meta='已解鎖 '+cm.pach+'・🪙 法人幣 '+coins.toLocaleString();if($('avMeta'))$('avMeta').textContent=meta;if(cm.meta!==meta||cm.coins!==coins)cacheSet('achmeta',{...cm,meta,coins})}
 else if($('avMeta'))$('avMeta').textContent=$('avMeta').textContent.replace(/法人幣 [\d,]+/,'法人幣 '+coins.toLocaleString())} // 法人幣全站單一同步入口：主頁/個人/商店/地圖/成就一起更新
let homeDataSeq=0;function noteHomeDataUpdated(){homeDataSeq++} // 本機權威更新（地圖異動/結算）作廢進行中的舊 /me 回應，避免總資產被舊值蓋回
const CHAL_TIERS=[[0,"銅牌交易員"],[3,"銀牌交易員"],[8,"金牌交易員"],[15,"白金交易員"],[25,"鑽石交易員"],[40,"大師交易員"],[60,"宗師交易員"],[90,"菁英交易員"]];
const chalTierOf=(w,level)=>{w=Math.max(0,w|0);const lv=Math.max(0,Math.min(CHAL_TIERS.length-1,level|0));const t=CHAL_TIERS[lv],next=CHAL_TIERS[lv+1]||null;return{tier:t[1],level:lv,from:t[0],next:next?next[1]:null,nextAt:next?next[0]:null,toNext:next?Math.max(0,next[0]-w):0,canPromote:!!next&&w>=next[0]}};
const tierOf=c=>c?chalTierOf(c.wins,c.tierLevel).tier:'銅牌交易員'; // 段位由挑戰賽彈窗點選晉升，不依資產/勝場自動提升
const tierCls=name=>{const i=CHAL_TIERS.findIndex(t=>t[1]===name);return 'rank-'+(i<0?0:i)}; // 段位色階 class（參考 LoL 排位色，定義在 style.css .rank-0~7）
function renderHome(me){if(!me)return;
 {const _t=tierOf(me.challenge);const _nc=me.nameColor||localStorage.getItem('t4-namecolor');$('homeName').innerHTML='<span class="'+(_nc||'')+'">'+esc(me.name)+'</span>・<span class="rank '+tierCls(_t)+'">'+esc(_t)+'</span>';
  if($('pName')){$('pName').textContent=me.name;$('pName').className=_nc||''}}
 {const total=me.totalAssets!=null?me.totalAssets:me.cash+(me.landValue||0);$('homeCash').textContent=fmt(total);$('homeCash2').textContent=fmt(me.cash||0);if($('pCash'))$('pCash').textContent=fmt(total)} // 總資產＝現金＋地產市值；第二格可用資產只顯示現金（不含房地產）
 if($('pPeak'))$('pPeak').textContent=fmt(Math.max(me.peakCash||0,me.totalAssets!=null?me.totalAssets:me.cash+(me.landValue||0)));
 syncCoins(me.coins||0);if(window.__t4AnnReady)updateBellBadge(); // 登入/換帳號後未讀數依玩家名重算
 if($('pLand')&&me.landCount!=null)$('pLand').textContent=me.landCount+' 處';if($('homeLand')&&me.landCount!=null)$('homeLand').textContent=me.landCount+' 處';
 if($('homeLv')&&me.level)$('homeLv').textContent='LV.'+me.level+' 經驗值 '+(me.xpInLevel||0)+' / '+(me.xpNeed||60);
 if($('homeExpBar')&&me.xpNeed)$('homeExpBar').style.width=Math.min(100,(me.xpInLevel||0)/me.xpNeed*100)+'%';
 {const t=me.selectedTitle||'韭菜之星';if($('pTitle'))$('pTitle').textContent=t;if($('homeTitle'))$('homeTitle').textContent=t} // 換帳號無稱號時不殘留上一位玩家稱號
 if($('pTier')){const _t=tierOf(me.challenge);$('pTier').textContent=_t;$('pTier').className='rank '+tierCls(_t)}
 fxRenderRebirth(me);
 const tp=me.todayPnl||0,cr=me.cumReturn!=null?me.cumReturn:(me.cash-1000000)/1000000;
 [['homeToday',(tp>=0?'+':'-')+fmt(Math.abs(tp)),tp],['homeCum',(cr>=0?'+':'')+(cr*100).toFixed(1)+'%',cr],['pCum',(cr>=0?'+':'')+(cr*100).toFixed(1)+'%',cr]].forEach(([id,t,v])=>{const el=$(id);if(el){el.textContent=t;el.className=v>0?'up':v<0?'down':''}});
 if($('pPlays'))$('pPlays').textContent=(me.totalPlays!=null?me.totalPlays:(me.plays||0))+' 場・勝 '+(me.totalWins!=null?me.totalWins:(me.wins||0)); // 全模式合計（含每日挑戰/挑戰賽）；總資產/累積報酬不計固定資金模式
 if(typeof applyFrame==='function')applyFrame(me.avatarFrame||null);if(typeof applyCardBg==='function')applyCardBg(me.cardBg||null);if(typeof applyNameColor==='function'&&me.nameColor!==undefined)applyNameColor(me.nameColor||null,true);
 [['bestSwing',me.bestSwing],['bestDay',me.bestDay],['bestFut',me.bestFutures],['bestUs',me.bestUs],['bestCrypto',me.bestCrypto]].forEach(([id,v])=>{if($(id))$(id).textContent=v==null?'最佳 -':'最佳 '+(v>=0?'+':'')+(v*100).toFixed(1)+'%'}); // 模式卡說明只放最佳（段位挑戰賽不變）
 fitAssetText();
}
let stockCache=null,stockPreloading=false;
function loadStockCache(){if(stockCache)return stockCache;try{const c=JSON.parse(localStorage.getItem('t4-stocks-v1')||'null');if(c&&Array.isArray(c.list)&&c.list.length>100)stockCache=c}catch(e){}return stockCache}
function preloadStocks(){if(stockPreloading||!localStorage.getItem('t4-token'))return;const c=loadStockCache();
 if(c&&Date.now()-c.t<7*864e5)return;stockPreloading=true;
 idle(async()=>{try{const d=await api('/stocks');if(d.stocks&&d.stocks.length>100){stockCache={t:Date.now(),list:d.stocks};try{localStorage.setItem('t4-stocks-v1',JSON.stringify(stockCache))}catch(e){}}}catch(e){}finally{stockPreloading=false}})}
/* 每日登入獎勵：後端以台北日期每日一次發法人幣 100，前端只跳文字彈窗（第一天起連續天數遞增） */
let dailyRewardCheckedKey='';
function taipeiDateKey(){try{return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}catch(e){return new Date().toISOString().slice(0,10)}}
function maybeShowDailyReward(){let r=null;try{r=JSON.parse(localStorage.getItem('t4-daily-reward-pending')||'null')}catch(e){}
 if(!r)return false;
 if(r.name&&r.name!==localStorage.getItem('t4-name')){try{localStorage.removeItem('t4-daily-reward-pending')}catch(e){}return false} // 換帳號不顯示上一位玩家的獎勵彈窗
 if($('homePage').classList.contains('hidden')||!$('bankruptModal').classList.contains('hidden')||!$('rallyRewardModal').classList.contains('hidden')||!$('tenghuiRewardModal').classList.contains('hidden')||!$('engineUpdateModal').classList.contains('hidden')||!$('shareThreadsModal').classList.contains('hidden')||!$('threadsShareRewardModal').classList.contains('hidden')||!$('fxDailyRewardModal').classList.contains('hidden')||!$('rebirthUpdateModal').classList.contains('hidden'))return false; // 交易/結算中先保留，回主頁再跳
 try{localStorage.removeItem('t4-daily-reward-pending')}catch(e){}
 $('dailyRewardDay').textContent=r.day===1?'第一天':'第'+r.day+'天';
 $('dailyRewardCoins').textContent='🪙 法人幣 +'+r.coins;
 $('dailyRewardModal').classList.remove('hidden');return true}
function queueDailyReward(r){try{localStorage.setItem('t4-daily-reward-pending',JSON.stringify({day:r.day,coins:r.coins,name:localStorage.getItem('t4-name')}))}catch(e){}setTimeout(maybeShowNextNotice,700)} // 稍等場次恢復判定，避免彈窗蓋到交易頁
async function claimDailyReward(){const key=taipeiDateKey()+'|'+(localStorage.getItem('t4-name')||'');if(dailyRewardCheckedKey===key)return;dailyRewardCheckedKey=key;
 try{const d=await api('/daily-login/claim',{});
  syncCoins(d.balance);
  if(d.claimed)queueDailyReward(d);else maybeShowDailyReward();
 }catch(e){dailyRewardCheckedKey=''}} // 失敗允許下次同步重試，後端 PK 防重複發幣
function closeDailyReward(){$('dailyRewardModal').classList.add('hidden');maybeShowNextNotice()}
$('dailyRewardClose').onclick=closeDailyReward;
$('dailyRewardOk').onclick=closeDailyReward;
$('dailyRewardModal').onclick=e=>{if(e.target.id==='dailyRewardModal')closeDailyReward()};
/* 活動獎勵彈窗：2026-12-17 台股大漲全體 +1,500、2026-12-18 騰輝電子-KY 全體 +555、2026-12-19 Threads 轉發核對後逐個 +2,000 法人幣；後端查帳本確認本人有領到才跳（未領者不誤跳），本機以玩家名記已看、只跳一次，不做常態輪詢 */
let eventRewardCheckedName='';
function eventSeen(key){try{const r=JSON.parse(localStorage.getItem(key+'-seen')||'null');return !!(r&&r.name===localStorage.getItem('t4-name'))}catch(e){return false}}
function markEventSeen(key){try{localStorage.setItem(key+'-seen',JSON.stringify({name:localStorage.getItem('t4-name')}))}catch(e){}if(window.__t4AnnReady)updateBellBadge()} // 已讀標記與鈴鐺公告列表共用：彈窗看過列表同步已讀，列表先看過不再跳彈窗
function rallySeen(){return eventSeen('t4-rally-20261217')}
function markRallySeen(){markEventSeen('t4-rally-20261217')}
function tenghuiSeen(){return eventSeen('t4-tenghui-20261218')}
function markTenghuiSeen(){markEventSeen('t4-tenghui-20261218')}
function threadsShareSeen(){return eventSeen('t4-threads-share-reward-20261219')}
function markThreadsShareSeen(){markEventSeen('t4-threads-share-reward-20261219')}
function maybeShowEventReward(key,seen,mark,modalId,otherIds){let r=null;try{r=JSON.parse(localStorage.getItem(key+'-pending')||'null')}catch(e){}
 if(!r||seen())return false;
 if(r.name&&r.name!==localStorage.getItem('t4-name')){try{localStorage.removeItem(key+'-pending')}catch(e){}return false}
 if($('homePage').classList.contains('hidden')||otherIds.some(id=>!$(id).classList.contains('hidden')))return false; // 等破產/每日/另一活動彈窗關閉後再跳，不互相覆蓋
 try{localStorage.removeItem(key+'-pending')}catch(e){}mark();
 $(modalId).classList.remove('hidden');return true}
function maybeShowRallyReward(){return maybeShowEventReward('t4-rally-20261217',rallySeen,markRallySeen,'rallyRewardModal',['bankruptModal','dailyRewardModal','tenghuiRewardModal','threadsShareRewardModal','engineUpdateModal','shareThreadsModal','fxDailyRewardModal','rebirthUpdateModal'])}
function maybeShowTenghuiReward(){return maybeShowEventReward('t4-tenghui-20261218',tenghuiSeen,markTenghuiSeen,'tenghuiRewardModal',['bankruptModal','dailyRewardModal','rallyRewardModal','threadsShareRewardModal','engineUpdateModal','shareThreadsModal','fxDailyRewardModal','rebirthUpdateModal'])}
function maybeShowThreadsShareReward(){return maybeShowEventReward('t4-threads-share-reward-20261219',threadsShareSeen,markThreadsShareSeen,'threadsShareRewardModal',['bankruptModal','dailyRewardModal','rallyRewardModal','tenghuiRewardModal','engineUpdateModal','shareThreadsModal','fxDailyRewardModal','rebirthUpdateModal'])}
async function checkEventRewards(){const name=localStorage.getItem('t4-name')||'';if(!name||(rallySeen()&&tenghuiSeen()&&threadsShareSeen())||eventRewardCheckedName===name)return;eventRewardCheckedName=name;
 try{const d=await api('/event-reward/notice',{});syncCoins(d.balance);
  const ev=d.events||{};let queued=false;
  [['rally','t4-rally-20261217',rallySeen,markRallySeen],['tenghui','t4-tenghui-20261218',tenghuiSeen,markTenghuiSeen],['threadsShare','t4-threads-share-reward-20261219',threadsShareSeen,markThreadsShareSeen]].forEach(([k,key,seen,mark])=>{if(seen())return;const e=ev[k];
   if(e&&e.eligible){try{localStorage.setItem(key+'-pending',JSON.stringify({coins:e.coins,name}))}catch(err){}queued=true}
   else mark()}); // 未領到（獎勵發放後才註冊）直接記已看，不再查
  if(queued)setTimeout(maybeShowNextNotice,700);
 }catch(e){eventRewardCheckedName=''}} // 失敗允許下次同步重試
function closeRallyReward(){$('rallyRewardModal').classList.add('hidden');maybeShowNextNotice()}
$('rallyRewardClose').onclick=closeRallyReward;
$('rallyRewardOk').onclick=closeRallyReward;
$('rallyRewardModal').onclick=e=>{if(e.target.id==='rallyRewardModal')closeRallyReward()};
function closeTenghuiReward(){$('tenghuiRewardModal').classList.add('hidden');maybeShowNextNotice()}
$('tenghuiRewardClose').onclick=closeTenghuiReward;
$('tenghuiRewardOk').onclick=closeTenghuiReward;
$('tenghuiRewardModal').onclick=e=>{if(e.target.id==='tenghuiRewardModal')closeTenghuiReward()};
function closeThreadsShareReward(){$('threadsShareRewardModal').classList.add('hidden');maybeShowNextNotice()}
$('threadsShareRewardClose').onclick=closeThreadsShareReward;
$('threadsShareRewardOk').onclick=closeThreadsShareReward;
$('threadsShareRewardModal').onclick=e=>{if(e.target.id==='threadsShareRewardModal')closeThreadsShareReward()};
/* 交易走勢系統更新公告 v184：純前端公告、本機以玩家名記已看只跳一次，公告期限至 2026-12-25 23:59 台北，不查後端、不增加 D1 讀寫 */
function maybeShowEngineUpdate(){if(!localStorage.getItem('t4-name')||eventSeen('t4-engine-update-20261218'))return false;
 if(Date.now()>Date.parse('2026-12-25T23:59:59+08:00'))return false; // 公告期限後不再跳
 if($('homePage').classList.contains('hidden')||['bankruptModal','dailyRewardModal','rallyRewardModal','tenghuiRewardModal','threadsShareRewardModal','shareThreadsModal','fxDailyRewardModal','rebirthUpdateModal'].some(id=>!$(id).classList.contains('hidden')))return false; // 交易/結算中或排隊中先保留，回主頁/前一彈窗關閉後再跳
 markEventSeen('t4-engine-update-20261218');$('engineUpdateModal').classList.remove('hidden');return true}
function closeEngineUpdate(){$('engineUpdateModal').classList.add('hidden');maybeShowNextNotice()}
$('engineUpdateClose').onclick=closeEngineUpdate;
$('engineUpdateOk').onclick=closeEngineUpdate;
$('engineUpdateModal').onclick=e=>{if(e.target.id==='engineUpdateModal')closeEngineUpdate()};
/* 轉生更新彈窗 v202：純前端公告、本機以玩家名記已看只跳一次，期限至 2027-01-06 23:59 台北，鈴鐺公告共用同一 key，不查後端、不增加 D1 讀寫 */
function maybeShowRebirthUpdate(){if(!localStorage.getItem('t4-name')||eventSeen('t4-rebirth-update-20261223'))return false;
 if(Date.now()>Date.parse('2027-01-06T23:59:59+08:00'))return false; // 公告期限後不再跳
 if($('homePage').classList.contains('hidden')||['bankruptModal','dailyRewardModal','rallyRewardModal','tenghuiRewardModal','threadsShareRewardModal','engineUpdateModal','shareThreadsModal','fxDailyRewardModal'].some(id=>!$(id).classList.contains('hidden')))return false; // 交易/結算中或排隊中先保留，回主頁/前一彈窗關閉後再跳
 markEventSeen('t4-rebirth-update-20261223');$('rebirthUpdateModal').classList.remove('hidden');return true}
function closeRebirthUpdate(){$('rebirthUpdateModal').classList.add('hidden');maybeShowNextNotice()}
$('rebirthUpdateClose').onclick=closeRebirthUpdate;
$('rebirthUpdateOk').onclick=closeRebirthUpdate;
$('rebirthUpdateModal').onclick=e=>{if(e.target.id==='rebirthUpdateModal')closeRebirthUpdate()};
/* 轉發 Threads 拿法人幣公告 v187：純前端公告、本機以玩家名記已看只跳一次，期限至 2027-01-01 23:59 台北；玩家私訊截圖、Huang 核對後才逐個發 2,000，本公告不自動發幣、不查後端、不增加 D1 讀寫 */
function maybeShowShareThreads(){if(!localStorage.getItem('t4-name')||eventSeen('t4-share-threads-20261218'))return false;
 if(Date.now()>Date.parse('2027-01-01T23:59:59+08:00'))return false; // 公告期限後不再跳
 if($('homePage').classList.contains('hidden')||['bankruptModal','dailyRewardModal','rallyRewardModal','tenghuiRewardModal','threadsShareRewardModal','engineUpdateModal','fxDailyRewardModal','rebirthUpdateModal'].some(id=>!$(id).classList.contains('hidden')))return false; // 交易/結算中或排隊中先保留，回主頁/前一彈窗關閉後再跳
 markEventSeen('t4-share-threads-20261218');$('shareThreadsModal').classList.remove('hidden');return true}
function closeShareThreads(){$('shareThreadsModal').classList.add('hidden');maybeShowNextNotice()}
$('shareThreadsClose').onclick=closeShareThreads;
$('shareThreadsOk').onclick=closeShareThreads;
$('shareThreadsModal').onclick=e=>{if(e.target.id==='shareThreadsModal')closeShareThreads()};
/* 公告鈴鐺列表 v185：公告內容寫在前端、已讀以玩家名記本機（與彈窗共用同一套 eventSeen 標記），不查後端、不增加 D1 讀寫；新增公告往 ANNOUNCEMENTS 加一筆（key 須與彈窗已看 key 一致）即可，過期自動從列表與未讀數消失 */
const ANNOUNCEMENTS=[
 {key:'t4-rebirth-update-20261223',title:'⟳ 更新公告 · 轉生系統上線',date:'2026/12/23',expires:'2027-01-06T23:59:59+08:00',body:['現金達到 1 兆就可以轉生，入口在個人資料裡，達標後就能按。','轉生後現金重置回 100 萬，重新開始累積；地產、法人幣、成就、段位都保留。','每次轉生都會拿到專屬稱號，排行榜也會顯示轉生標記。'],highlight:'⟳ 重生韭菜 → 二轉法人 → 三生三世 → 輪迴交易員 → 不死法人'},
 {key:'t4-v200-20261222',title:'📢 更新公告 · 每日挑戰來了',date:'2026/12/22',expires:'2027-01-05T23:59:59+08:00',body:['新增每日挑戰：每天同一檔股票、固定 1,000 萬打 120 日，一天一場，跟大家比報酬率。隔天依名次發法人幣，第一名 500。','新增每日任務：每天 3 個小任務，做完領法人幣，全完成再加 50。','新增新手引導：六個模式各結算一次就能領獎勵，老玩家打過的可以直接領。','新增轉生：現金達到 1 兆可以轉生，現金重置回 100 萬，地產、法人幣、成就、段位都保留，還會拿到轉生稱號。','結算頁新增「分享戰績」，可以把這一場的成績做成圖片分享出去。','都是慢慢加的小東西，有問題用設定裡的意見反饋跟我說。'],highlight:'⚔️ 每日挑戰・📋 每日任務・⟳ 轉生・📤 分享戰績'},
 {key:'t4-v193-20261220',title:'📢 更新公告 · 地標榜首持有・冷卻 5 小時',date:'2026/12/20',expires:'2027-01-06T23:59:59+08:00',body:['地標改版：7 個排行榜各配 1 個地標——資產榜「四四南村」、本週獲利榜「南山廣場」、波段報酬榜「南港展覽館」、當沖勝率榜「台北101」、期貨報酬榜「松山機場」、美股報酬榜「饒河夜市」、地產榜「大安森林公園」。','各榜第一名自動持有對應地標，不用買不用領，租金歸持有人；每 30 分鐘檢查一次，第一名換人地標自動轉移給新第一名。同一個人多榜第一可同時持有多個地標。','地標不能掛牌、不能強制收購、不計入持有上限；其餘 17 個地標不可取得。舊制「周邊持有 8 塊領 500 法人幣」取消，已領過的不追回。','強制收購冷卻由 24 小時縮短為 5 小時：地塊被強制收購後，5 小時內不可再被強制收購，掛牌買賣不受冷卻影響。目前冷卻中的地塊已按新規則重算，已滿 5 小時的立即解除，其餘剩餘時間同步縮短。'],highlight:'🏆 榜首持有地標・⚔️ 強制收購冷卻 24 小時 → 5 小時'},
 {key:'t4-v192-20261220',title:'📢 更新公告 · 週榜與商店更新',date:'2026/12/20',expires:'2027-01-06T23:59:59+08:00',body:['排行榜新增「本週獲利榜」：每週一 00:00（台北時間）起算，只比本週交易結算損益加總，挑戰賽、地產租金、資產重置都不計入，新玩家也有機會上榜。','當沖勝率榜改為至少打滿 10 場才上榜，並顯示勝場／場次，同勝率以場次多者優先。','成就頁未解鎖成就顯示進度與還差多少。','商店新增名字顏色：金色 800、冰藍／玫瑰粉 1,000、紫色 1,200、彩虹漸層 2,000 法人幣，主頁、排行榜、個人資料同步顯示。','冬季限定背景 8 張上架（雪夜星燈小鎮、藍色教堂彩窗、冰湖暮色、窗邊黑貓、藍調城市窗景、湖畔煙火、霧淞晨光、燭光書房），各 1,500 法人幣，2027/1/31 23:59 下架，已買保留可用。','地產估值修正：強制收購價改為「土地購入價 5 倍」與「地產估值（購入價＋建築投入）2 倍」取高，掛牌價範圍改為估值～估值 10 倍，不再能用便宜地價收走別人蓋好的高租金建築；租金與既有建築不受影響。地圖資訊卡分開顯示購入價、建築投入、估值、強制收購價與租金。','結算若失敗，系統會自動回報診斷資料給我們，不用自己寫反饋，按結算重試即可。'],highlight:'🏆 本週獲利榜開榜・🏠 地產估值修正・❄️ 冬季限定背景到 1/31'},
 {key:'t4-v190-20261220',title:'📢 更新公告 · 地產上限 100 塊',date:'2026/12/20',expires:'2027-01-05T23:59:59+08:00',body:['房地產持有上限由 50 塊提高到 100 塊，買地、掛牌買入、強制收購都適用；原本超過上限的地主不沒收，降到 100 塊以下前不能再買。','修復槓桿部位強制平倉後反手下單、結算可能失敗的問題，結算失敗也可直接重試。','當沖開場 K 線大小修正；數量列新增「−1張／+1張」按鈕，可精確調整張數。','意見反饋上限提高到 2000 字，詳細 bug 回報不會再被截斷。'],highlight:'🏠 每人最多持有 100 地塊'},
 {key:'t4-threads-share-reward-20261219',title:'📣 轉發獎勵',date:'2026/12/19',expires:'2027-01-02T23:59:59+08:00',body:['感謝轉發 Threads 貼文！','轉發後私訊截圖，經核對後發放，不是全體發放。'],highlight:'🪙 法人幣 +2,000（核對後發放）'},
 {key:'t4-share-threads-20261218',title:'📣 轉發拿法人幣',date:'2026/12/18',expires:'2027-01-01T23:59:59+08:00',body:['到設定點「前往 Threads」，轉發貼文後私訊我截圖，就送 2,000 法人幣。','私訊時記得附上你的遊戲名字，方便核對發幣。'],highlight:'🪙 法人幣 +2,000（核對後發放）'},
 {key:'t4-engine-update-20261218',title:'📈 交易走勢系統更新',date:'2026/12/18',expires:'2026-12-25T23:59:59+08:00',body:['走勢計算升級了，不再只是純隨機。','現在市場會出現上漲、下跌、盤整、突破、恐慌殺盤、逼空急拉等狀態；成交量也會和價格互相配合——帶量突破比較容易延續，無量上漲比較容易停滯。','前高、前低和均線附近會形成支撐與壓力，重大事件的影響也會延續幾根 K 線，不再只衝一下就結束。','技術分析會比以前更有參考價值，但市場仍然有不確定性，不保證獲利。'],highlight:'今天 14:30 後開的新場次開始適用，進行中的場次不受影響。'},
 {key:'t4-tenghui-20261218',title:'😭 騰輝電子-KY 我恨你',date:'2026/12/18',expires:'2027-01-01T23:59:59+08:00',body:['嘎了我15786'],highlight:'🪙 法人幣 +555（發放當下已註冊的玩家已發放到帳戶）'},
 {key:'t4-rally-20261217',title:'📈 台股大漲獎勵',date:'2026/12/17',expires:'2026-12-31T23:59:59+08:00',body:['今天台股大漲，第四法人與大家同樂！'],highlight:'🪙 法人幣 +1,500（發放當下已註冊的玩家已發放到帳戶）'},
 {key:'t4-news-v1-20261215',title:'📢 更新公告 · v1.0 正式版',date:'2026/12/15',expires:'2026-12-29T23:59:59+08:00',body:['🎉《第四法人》v1.0 正式版登場：《韭菜的逆襲》第二代','六大模式：波段／當沖／期貨／美股／虛擬幣／段位挑戰賽，台股 2,362 檔、融資融券與槓桿全還原','各市場專屬利多空消息：台股／美股／虛擬幣／期貨分開','房地產地圖擴大至 1000 地塊（信義・松山・南港・內湖・大安・文山・汐止），新增 16 地標，買地→蓋房→收租，升級 Lv.1–5，7 地標由各排行榜第一名持有；未掛牌地產強制收購價為土地購入價 5 倍與地產估值 2 倍取高（被強制收購後 5 小時冷卻），每人最多持有 100 地塊；地產分京級／兆級／億級／千萬級四級定價','成就 188 個、法人幣商店（頭像框／個人背景／自訂稱號）、排行榜六榜','結算獲得法人幣與經驗；現金低於 50 萬自動重置 100 萬','虛擬交易教育遊戲，所有公司、價格與事件皆為虛構，不構成任何投資建議']}
];
function annVisible(){return ANNOUNCEMENTS.filter(x=>Date.now()<=Date.parse(x.expires))}
function annUnreadCount(){if(!localStorage.getItem('t4-name'))return 0;return annVisible().filter(x=>!eventSeen(x.key)).length}
function updateBellBadge(){const b=$('bellBadge');if(!b)return;const n=annUnreadCount();b.textContent=n>9?'9+':String(n);b.classList.toggle('hidden',n===0);$('bellBtn').setAttribute('aria-label',n?('公告，'+n+' 則未讀'):'公告')}
function renderAnnouncements(){const list=annVisible();
 $('newsList').innerHTML=list.length?list.map(x=>{const read=eventSeen(x.key);
  return '<div class="news-item'+(read?'':' unread')+'" data-key="'+esc(x.key)+'"><button type="button" class="news-head"><span class="news-dot"></span><span class="news-title">'+esc(x.title)+'</span><span class="news-date">'+esc(x.date)+'</span><span class="news-arrow">▾</span></button><div class="news-body hidden">'+x.body.map(p=>'<p>'+esc(p)+'</p>').join('')+(x.highlight?'<p class="news-highlight">'+esc(x.highlight)+'</p>':'')+'</div></div>'}).join('')
 :'<p class="news-empty">目前沒有公告</p>';
 $('newsList').querySelectorAll('.news-item').forEach(item=>{item.querySelector('.news-head').onclick=()=>{
   const body=item.querySelector('.news-body'),opening=body.classList.contains('hidden');
   body.classList.toggle('hidden',!opening);item.classList.toggle('open',opening);
   if(opening){markEventSeen(item.dataset.key);try{localStorage.removeItem(item.dataset.key+'-pending')}catch(e){}item.classList.remove('unread');updateBellBadge()}}})}
window.__t4AnnReady=true;updateBellBadge();

let homeRefreshPromise=null,homeRefreshQueued=false;
async function refreshHome(forceNew){
 preloadStocks();prefetchFutSeed();
 renderHome(cacheGet('home'));
 if(homeRefreshPromise){if(forceNew)homeRefreshQueued=true;return homeRefreshPromise} // 一般呼叫共用進行中請求省讀取；異動後 forceNew 排隊重抓最新值
 const run=(async()=>{
  do{
   homeRefreshQueued=false;const seq=++homeDataSeq;
   try{const me=await api("/me");
    if(seq===homeDataSeq){cacheSet('home',me);startHeartbeat();renderHome(me);achLocalSeed();claimDailyReward();checkEventRewards();loadHomeExtras();setTimeout(maybeShowNextNotice,700);if(me.bankruptReset)queueBankrupt();
     if(typeof applyAvatar==='function'){if(me.avatar)localStorage.setItem('t4-avatar',me.avatar);else localStorage.removeItem('t4-avatar');applyAvatar(me.avatar||null)}} // 無頭像帳號不殘留上一位玩家頭像；seq 不符代表已有更新的本機資料，不用舊回應覆蓋
   }catch(e){}
  }while(homeRefreshQueued);
 })();
 homeRefreshPromise=run;
 try{await run}finally{if(homeRefreshPromise===run)homeRefreshPromise=null}
}
$('login').onclick=async()=>{const code=$('code').value.trim();if(!code)return alert('請先輸入備用碼，或使用遊客登入');
 try{const d=await api("/auth/login",{code});localStorage.setItem('t4-token',d.token);localStorage.setItem('t4-backup',code.toUpperCase());localStorage.setItem('t4-name',d.name);show('homePage');refreshHome();restoreSession()}catch(e){alert(e.message)}};
$('code').addEventListener('keydown',e=>{if(e.key==='Enter')$('login').click()});
$('guest').onclick=()=>{let c=localStorage.getItem('t4-backup');if(!c){c=Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b%31]).join('');localStorage.setItem('t4-backup',c)}$('myCode').textContent=c;const n=localStorage.getItem('t4-name');if(n)$('playerName').value=n;show('codePage')};
$('copyCode').onclick=async()=>{try{await navigator.clipboard.writeText($('myCode').textContent);$('copyCode').textContent='已複製 ✓'}catch(e){alert('備用碼：'+$('myCode').textContent)}};
$('confirmCode').onclick=async()=>{const n=$('playerName').value.trim();if(!n){alert('請先輸入名字');$('playerName').focus();return}
 try{const d=await api("/auth/register",{name:n,code:localStorage.getItem('t4-backup')});
  localStorage.setItem('t4-token',d.token);localStorage.setItem('t4-name',d.name);
  ANNOUNCEMENTS.forEach(x=>markEventSeen(x.key)); // v203 新註冊玩家：現有公告全部標已讀只放鈴鐺，第一次進主頁只跳每日登入獎勵，不連跳舊公告；老玩家不受影響
  show('homePage');refreshHome();restoreSession();
 }catch(e){alert(e.message)}};
$('playerCard').onclick=()=>{fxRenderRebirth(cacheGet('home'));$('pCash').textContent=$('homeCash').textContent;$('pModal').classList.remove('hidden');refreshHome();loadRecords('pRecords')};$('pClose').onclick=()=>$('pModal').classList.add('hidden');$('pModal').onclick=e=>{if(e.target.id==='pModal')$('pModal').classList.add('hidden')};

/* ---- swing trade ---- */
let S=null,view={count:60,end:null},cross=null,pendingFinish=null,settleReturning=false,pendingClose=null,pendingBankrupt=false;
const EXTRA_MOTTOS=['過去的輝煌只能證明你曾經成功，不能保證你未來依然如此。','人可以記得自己曾經站得多高，但不能忘記自己現在站在哪裡。','歸零不是失去一切，而是承認過去的一切都不能替你走下一步。','昨日的成就不值得炫耀，今日的實力才值得信任。','真正的強者不是永遠站在高處，而是在跌落谷底後，依然有能力重新爬起來。','人性最容易犯的錯，就是把曾經擁有的，誤以為永遠屬於自己。','世界不會因為你曾經輝煌，就對你現在的落魄網開一面。','別拿過去的功勞要求現在的尊重，尊重從來不是永久有效的。','當你失去價值時，才會真正看清哪些關係值得留下。','現實從不替過去買單，它只看你現在還剩下多少籌碼。','山頂的風景不代表你的高度，能否再次登頂才代表你的實力。','越是見過世面的人，越懂得保持謙卑；越是擁有實力的人，越不需要證明自己。','真正的底氣不是曾經擁有多少，而是失去之後依然能創造多少。','永遠不要高估自己過去的成就，也不要低估未來可能面臨的風險。','人生最大的陷阱，就是用昨天的標準，衡量今天的自己。','成功時不要把自己看得太高，失敗時也不要把自己看得太低。','你可以為曾經的成就感到驕傲，但不能讓驕傲成為停止前進的理由。','所謂實力，不是你曾經贏過多少次，而是面對下一場競爭時，你仍然有贏的能力。','失敗不可怕，可怕的是失敗之後，還活在曾經成功的幻覺裡。','人生沒有永久的王者，只有不斷重新證明自己的競爭者。'];
const BANKRUPT_MOTTOS=['失敗並不可怕，可怕的是沒有學到經驗。','我們沒有外資的資金，沒有投信的專業，也沒有自營商的靈活。','但我們有一顆不服輸的心，以及永遠解不開的套牢單。','我們是第四法人，市場最後一道韭菜防線。','盈虧自負，套牢隨緣。','我們不是韭菜，我們是市場的流動性提供者。','跌倒不可怕，爬不起來才可怕。','本金可以重來，經驗不能白費。','市場永遠都在，機會永遠都有。','留得青山在，不怕沒柴燒。','兩千元以下的台積電，是老天爺送給我的禮物。',...EXTRA_MOTTOS];
function bankruptShownKeys(){try{const a=JSON.parse(localStorage.getItem('t4-bankrupt-shown')||'[]');return Array.isArray(a)?a:[]}catch(e){return[]}}
function bankruptKey(sid,seedId){return seedId?'seed:'+seedId:(sid&&sid!=='pending'?'session:'+sid:null)} // 同一場結算：本機回主頁與後端驗證完成都會觸發，以場次為鍵只跳一次
function queueBankrupt(key){if(key&&bankruptShownKeys().includes(key))return;pendingBankrupt=key||true;try{localStorage.setItem('t4-bankrupt-pending',key||'1')}catch(e){}maybeShowBankrupt()}
function maybeShowBankrupt(){const stored=localStorage.getItem('t4-bankrupt-pending');if(!pendingBankrupt&&!stored)return false;if($('homePage').classList.contains('hidden')||['bankruptModal','dailyRewardModal','rallyRewardModal','tenghuiRewardModal','threadsShareRewardModal','engineUpdateModal','shareThreadsModal','fxDailyRewardModal','rebirthUpdateModal'].some(id=>!$(id).classList.contains('hidden')))return false;const key=(typeof pendingBankrupt==='string'&&pendingBankrupt)||(stored&&stored!=='1'?stored:null);pendingBankrupt=false;try{localStorage.removeItem('t4-bankrupt-pending')}catch(e){}if(key){const shown=bankruptShownKeys();if(shown.includes(key))return false;shown.push(key);try{localStorage.setItem('t4-bankrupt-shown',JSON.stringify(shown.slice(-20)))}catch(e){}}$('bankruptMotto').textContent='「'+BANKRUPT_MOTTOS[Math.floor(Math.random()*BANKRUPT_MOTTOS.length)]+'」';$('bankruptModal').classList.remove('hidden');return true}
function closeBankrupt(){$('bankruptModal').classList.add('hidden');maybeShowNextNotice()}
function maybeShowNextNotice(){return maybeShowBankrupt()||maybeShowDailyReward()||maybeShowDailyChallengeReward()||maybeShowRallyReward()||maybeShowTenghuiReward()||maybeShowThreadsShareReward()||maybeShowRebirthUpdate()||maybeShowEngineUpdate()||maybeShowShareThreads()} // 主頁彈窗統一排隊：破產→每日→大漲→騰輝→轉發獎勵→走勢更新→轉發公告，不互相覆蓋
$('bankruptClose').onclick=closeBankrupt;
$('bankruptOk').onclick=closeBankrupt;
$('bankruptModal').onclick=e=>{if(e.target.id==='bankruptModal')closeBankrupt()};
const ENG=T4Engine; // 共用引擎：本機即時行情/交易，結算後端以同引擎重算驗證
/* 期貨預發種子：主頁背景預取後端種子，進場本機立即開場可交易，背景 claim 同一種子建場，不鎖操作 */
let futSeed=null,futSeedLoading=false;
try{const fs=JSON.parse(localStorage.getItem('t4-fut-seed')||'null');if(fs&&fs.id&&Date.now()-fs.t<25*60e3)futSeed=fs}catch(e){}
function saveFutSeed(){try{futSeed?localStorage.setItem('t4-fut-seed',JSON.stringify(futSeed)):localStorage.removeItem('t4-fut-seed')}catch(e){}}
async function prefetchFutSeed(){if(futSeed&&Date.now()-futSeed.t<25*60e3)return futSeed;if(futSeedLoading||!localStorage.getItem('t4-token'))return null;futSeedLoading=true;
 try{const d=await api('/session/seed',{mode:'futures'});futSeed={id:d.seedId,seed:d.seed,cash:d.cash,engVer:d.engVer||2,t:Date.now()-(d.ageSec||0)*1000};saveFutSeed();return futSeed}catch(e){return null}finally{futSeedLoading=false}}
function syncFuturesStart(localS){
 localS.syncing=true;
 const p=(async()=>{
  let lastErr=null;
  for(let i=0;i<6;i++){
   try{
    if(pendingClose)await pendingClose;
    const d=await api('/session/start',{mode:'futures',contract:localS.contract,seedId:localS.seedId});
    if(d.seed!==localS.seed||!d.session||d.session.mode!=='futures'||d.session.contract!==localS.contract||(d.session.engVer||2)!==(localS.session.engVer||2))throw Object.assign(new Error('已有進行中場次'),{mismatch:d});
    const delta=(d.session.startEquity!=null?d.session.startEquity:d.cash)-localS.session.startEquity;
    if(delta){localS.cash+=delta;localS.session.startEquity+=delta}
    localS.session.id=d.session.id;localS.syncing=false;localS.pendingSync=false;localS.syncError=null;
    if(futSeed&&futSeed.id===localS.seedId){futSeed=null;saveFutSeed()}
    if(S===localS){syncLocal();if(!$('tradePage').classList.contains('hidden'))renderTrade()}
    prefetchFutSeed();
    return true;
   }catch(e){
    if(e.mismatch){localS.syncing=false;
     if(S===localS){const d=e.mismatch;
      if(d.session&&d.session.state==='SETTLED'&&d.result){S=d;showSettle(d.result)}
      else{S=localFromView(d,storedLocal(d.session.id));show('tradePage');setPctQty(50);renderTrade();toast('已回到進行中的場次')}}
     return false}
    lastErr=e;
    if(/過期|不存在/.test(e.message||''))break;
    await new Promise(r=>setTimeout(r,[1000,2000,4000,8000,15000][i]||15000));
   }
  }
  localS.syncing=false;localS.syncError=lastErr?lastErr.message:'同步失敗';
  if(S===localS)toast('⚠️ 期貨場次同步失敗，結算前將自動重試');
  return false;
 })();
 localS.syncPromise=p;return p;
}
function storedLocal(id){try{const s=JSON.parse(localStorage.getItem('t4-local-session')||'null');return s&&s.sessionId===id?s:null}catch(e){return null}}
function localFromView(d,stored){
 const mode=d.session.mode||'swing',contract=d.session.contract||null;
 const all=ENG.genBars({base_price:d.stock.basePrice,emerging:d.stock.emerging?1:0},d.seed,mode,d.session.engVer||2); // 引擎版本由後端依場次建立時間決定，舊場次續用 v1 走勢
 S={...d,mode,contract,allBars:all,idx:stored?stored.idx:d.session.idx,
  trades:stored?stored.trades:(d.trades||[]).map(t=>({side:t.side,qty:t.qty,bar_idx:t.bar_idx,pnl:t.pnl||0})),
  cash:stored?stored.cash:d.cash,qty:stored?stored.qty:d.qty,avgCost:stored?stored.avgCost:d.avgCost,loan:stored?stored.loan||0:0,shortCollateral:stored?stored.shortCollateral||0:0,shortProceeds:stored?stored.shortProceeds||0:0,tradeMode:stored?(stored.tradeMode||(stored.marginOn?'margin':'cash')):'cash',marginOn:stored?!!stored.marginOn:false,
  previewSeen:[...new Set([...(stored?stored.previewSeen||[]:[]),...achPreviewStored()])],lev:stored?(stored.lev||1):1,posLev:stored?(stored.posLev||1):1};
 syncLocal();return S;
}
function syncLocal(){const cur=S.allBars[S.idx];S.bars=S.allBars.slice(0,S.idx+1);S.price=cur.close;S.prevClose=cur.prevClose;S.event=cur.event;
 S.session.idx=S.idx;S.session.day=Math.max(0,S.idx-ENG.modeCfg(S.mode).warm+1);S.equity=ENG.equityOf(S,cur.close,S.mode,S.contract);
 clearTimeout(syncLocal._t);syncLocal._t=setTimeout(()=>{try{const rec={sessionId:S.session.id,idx:S.idx,cash:S.cash,qty:S.qty,avgCost:S.avgCost,trades:S.trades,previewSeen:S.previewSeen,loan:S.loan||0,shortCollateral:S.shortCollateral||0,shortProceeds:S.shortProceeds||0,marginOn:!!S.marginOn,tradeMode:S.tradeMode||'cash',lev:S.lev||1,posLev:S.posLev||1};
  if(S.session.id==='pending'&&S.seedId)Object.assign(rec,{seed:S.seed,seedId:S.seedId,mode:S.mode,contract:S.contract,stock:S.stock,startEquity:S.session.startEquity,engVer:S.session.engVer||2});
  localStorage.setItem('t4-local-session',JSON.stringify(rec))}catch(e){}},250)}
/* 成就預覽只跳一次（帳號層級永久紀錄，不隨每場重置；已解鎖成就同步標記不再預覽） */
function achPreviewKey(){const id=localStorage.getItem('t4-backup')||localStorage.getItem('t4-name')||'guest';let h=2166136261;for(let i=0;i<id.length;i++){h^=id.charCodeAt(i);h=Math.imul(h,16777619)}return 't4-ach-preview-'+(h>>>0).toString(36)}
function achPreviewStored(){try{const a=JSON.parse(localStorage.getItem(achPreviewKey())||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string'):[]}catch(e){return[]}}
function achPreviewMark(names){const seen=[...new Set([...achPreviewStored(),...(names||[])])];try{localStorage.setItem(achPreviewKey(),JSON.stringify(seen))}catch(e){}
 if(S)S.previewSeen=[...new Set([...(S.previewSeen||[]),...seen])];return seen}
/* 成就改跟第一版一樣：本機判定/快取顯示，平時不打後端；結算同步時後端確認解鎖發幣，成就頁僅在無快取/結算後/快取逾 24 小時才抓一次 */
const achHtmlKey=()=>'t4-ach-html5-'+cacheScope(); // v192 成就進度顯示，舊快取 HTML 作廢
const achFetchKey=()=>'t4-ach-fetched-'+cacheScope();
const achDirtyKey=()=>'t4-ach-dirty-'+cacheScope();
const achNamesKey=()=>'t4-ach-names-'+cacheScope();
function achLocalSeed(){try{const a=JSON.parse(localStorage.getItem(achNamesKey())||'[]');if(Array.isArray(a)&&a.length)achPreviewMark(a)}catch(e){}}
function achMarkDirty(){try{localStorage.setItem(achDirtyKey(),'1')}catch(e){}}
function achPreview(){
 if(!S)return;S.previewSeen=achPreviewMark([]);
 const buys=S.trades.filter(t=>t.side==='buy').length,sells=S.trades.filter(t=>t.side==='sell'||t.side==='cover'); // 回補同屬平倉，預覽與後端成就同口徑
 const ms=[['第一筆投資',buys>=1],['落袋為安',sells.length>=1],['第一筆獲利',sells.some(t=>t.pnl>0)],['獨立操盤',S.trades.length>=5],['小試身手',S.trades.length>=10]];
 for(const [name,hit] of ms)if(hit&&!S.previewSeen.includes(name)){achPreviewMark([name]);syncLocal();
  setTimeout(()=>toast('🏅 成就預覽：'+name+'（結算後後端確認解鎖）'),1300);break}
}
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.remove('hidden');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.add('hidden'),3000)}
function renderTrade(){
 if(!S)return;const bars=S.bars,cur=bars[bars.length-1];
 const chg=S.mode==='day'?(cur.close-S.stock.basePrice)/S.stock.basePrice*100:(cur.close-cur.prevClose)/cur.prevClose*100; // 當沖%＝當天漲跌幅（對參考價），波段/期貨＝單日
 $('tName').textContent=(S.mode==='daily'?'⚔️ 每日挑戰・':'')+S.stock.name+" "+S.stock.id+(S.stock.emerging?"（興櫃・漲跌幅±50%）":"");
 $('tChg').dataset.day=S.session.day;
 $('tPrice').textContent=isUSDMode()?fmtUSD(cur.close):cur.close.toLocaleString();$('tPrice').className=chg>=0?"up":"down";
 const unit=S.mode==='futures'?'口':'股';
 if(S.mode==='day'){const mins=9*60+S.idx*5;$('tChg').textContent="當沖 "+String(Math.floor(mins/60)).padStart(2,'0')+":"+String(mins%60).padStart(2,'0')+" ("+(S.idx+1)+"/54)・當天"+(chg>=0?"+":"")+chg.toFixed(2)+"%"}
 else $('tChg').textContent="第 "+S.session.day+" 日 ("+S.session.day+"/"+(S.mode==='futures'?60:120)+")・"+(chg>=0?"+":"")+chg.toFixed(2)+"%";
 $('tChg').className=chg>=0?"up":"down";
 const b=cross!=null&&bars[cross]?bars[cross]:cur;
 const pv=v=>isUSDMode()?fmtUSD(v):v;
 $('tOhlc').textContent=(S.mode==='day'?`第 ${b.i+1} 根`:`第 ${Math.max(0,b.i-(ENG.modeCfg(S.mode).warm-1))} 日`)+` 開${pv(b.open)} 高${pv(b.high)} 低${pv(b.low)} 收${pv(b.close)}`;
 if(cur.event){$('tEvent').textContent="📰 "+cur.event;$('tEvent').classList.remove('hidden')}else $('tEvent').classList.add('hidden');
 $('aEquity').textContent=fmt(S.equity);$('aCash').textContent=fmt(S.mode==='futures'?S.equity-ENG.FUTURES[S.contract].margin*Math.abs(S.qty):S.cash); // 期貨可用＝權益－已占用保證金
 if($('capNotice'))$('capNotice').classList.toggle('hidden',!(S.equity>=ENG.MAX_MONEY)); // 資產達封頂才提示獲利不再累計，未封頂不顯示不佔版面
 $('aQty').textContent=S.qty?((S.mode==='futures'?(S.qty<0?'空單 ':'多單 '):(S.qty<0?(S.mode==='us'||S.mode==='crypto'?'空單 ':'融券 '):''))+fmtQty(S.qty)+" "+(S.mode==='crypto'?S.stock.id:unit)):"空手";
 const maint=ENG.maintenanceOf(S,cur.close,S.mode,S.contract);
 if($('aMaintLabel'))$('aMaintLabel').textContent=S.mode==='crypto'?'強制平倉價':'維持率';
 if($('aMaint')){if(S.mode==='crypto'){const liq=ENG.liqPrice(S);$('aMaint').textContent=liq==null?'—':fmtUSD(liq);$('aMaint').className=liq!=null?'down':''}
  else{$('aMaint').textContent=maint==null?'-':maint.toFixed(0)+'%';$('aMaint').className=maint!=null&&maint<130?'down':''}}
 S.marginOn=S.tradeMode==='margin';
 if(S.mode==='crypto'&&!S.qty&&(S.lev||1)>50)S.lev=50; // 槓桿最高 50 倍（舊場次持倉中保留原槓桿至平倉，空手即夾回 50）
 if($('levBtn')){$('levBtn').classList.toggle('hidden',S.mode!=='crypto');$('levBtn').textContent='槓桿：'+(S.lev||1)+'倍';$('levBtn').classList.toggle('on',(S.lev||1)>1)}
 $('modeSeg').classList.toggle('hidden',S.mode==='futures'); // 美股做多/做空（無融資）；挑戰賽可融資融券
 document.querySelectorAll('#modeSeg button').forEach(b=>{b.classList.toggle('on',b.dataset.mode===S.tradeMode);
  b.style.display=(S.mode==='futures'||((S.mode==='crypto'||S.mode==='us')&&b.dataset.mode==='margin'))?'none':'';
  b.textContent=(S.mode==='crypto'||S.mode==='us')?(b.dataset.mode==='short'?'做空':'做多'):({cash:'現股',margin:'融資',short:'融券'}[b.dataset.mode]||b.textContent)});
 if(S.mode==='futures'){$('buyBtn').textContent=S.qty<0?'▲ 回補':'▲ 做多買進';$('sellBtn').textContent=S.qty>0?'▼ 平倉賣出':'▼ 做空賣出'}
 else if(S.mode==='day'){ // 資買→券賣沖銷、券賣→資買回補
  $('buyBtn').textContent=S.qty<0?'▲ 融資買進回補':(S.tradeMode==='margin'?'▲ 融資買進':S.tradeMode==='short'?'▲ 融資買進回補':'▲ 買進');
  $('sellBtn').textContent=S.qty>0?(S.loan>0?'▼ 融券賣出沖銷':'▼ 賣出'):(S.tradeMode==='short'?'▼ 融券賣出':S.tradeMode==='margin'?'▼ 融資賣出':'▼ 賣出')}
 else if(S.mode==='us'){$('buyBtn').textContent=S.qty<0?'▲ 回補':(S.tradeMode==='short'?'▲ 回補':'▲ 買進');
  $('sellBtn').textContent=S.qty>0?'▼ 賣出':(S.tradeMode==='short'?'▼ 做空賣出':'▼ 賣出')} // 美股可放空、無融資
 else if(S.mode==='crypto'){$('buyBtn').textContent=S.qty<0?'▲ 回補':(S.tradeMode==='short'?'▲ 回補':'▲ 做多買進');
  $('sellBtn').textContent=S.qty>0?'▼ 平倉賣出':(S.tradeMode==='short'?'▼ 做空賣出':'▼ 賣出')}
 else{$('buyBtn').textContent=S.qty<0?'▲ 融券回補':(S.tradeMode==='margin'?'▲ 融資買進':S.tradeMode==='short'?'▲ 融券回補':'▲ 買進');
 $('sellBtn').textContent=S.qty>0?(S.loan>0?'▼ 融資賣出':'▼ 賣出'):(S.tradeMode==='short'?'▼ 融券賣出':S.tradeMode==='margin'?'▼ 融資賣出':'▼ 賣出')}
 // 無倉位禁用：融券模式不可回補、融資/現股模式不可賣出（變灰，點擊跳提示不下單；期貨雙向皆可不禁用）
 const noPos=S.mode!=='futures'&&S.qty===0;
 const buyOff=noPos&&S.tradeMode==='short',sellOff=noPos&&S.tradeMode!=='short';
 $('buyBtn').classList.toggle('off',buyOff);$('buyBtn').setAttribute('aria-disabled',buyOff?'true':'false');
 $('sellBtn').classList.toggle('off',sellOff);$('sellBtn').setAttribute('aria-disabled',sellOff?'true':'false');
 const lotBtns=[$('lotMinus'),$('lotPlus')];lotBtns.forEach((b,i)=>{if(!b)return;b.classList.toggle('hidden',S.mode==='crypto');b.textContent=(i?'＋1':'−1')+(S.mode==='futures'?'口':'張')});
 applyPct();
 const pat=detectPattern(bars);if($('tPattern'))$('tPattern').textContent='型態：'+pat.name+(pat.bias?'（'+pat.bias+'）':'');
 const pnl=ENG.unrealizedPnl(S,cur.close,S.mode,S.contract); // 未實現先扣手續費稅（現在平倉淨損益），只顯示金額不顯示報酬率%
 $('aPnl').textContent=(pnl>0?"+":"")+fmt(pnl);$('aPnl').className=pnl>=0?"up":"down";
 syncEstimate();fitAssetText();drawChart();
}
let fitCanvas=null;
function fitAssetText(){document.querySelectorAll('#tradePage .asset5 b,#homePage .asset4 b').forEach(el=>{
 el.style.fontSize='';el.style.transform='';el.style.letterSpacing='';
 const avail=(el.parentElement?el.parentElement.clientWidth:0)||el.clientWidth;if(!avail||!el.textContent)return;
 const cs=getComputedStyle(el),base=parseFloat(cs.fontSize)||16;
 fitCanvas=fitCanvas||document.createElement('canvas');const ctx=fitCanvas.getContext('2d');
 ctx.font=(cs.fontWeight||'700')+' '+base+'px '+cs.fontFamily;
 const w=ctx.measureText(el.textContent).width;if(!w||w<=avail)return;
 let size=Math.max(5,Math.floor(base*avail/w*10)/10);
 el.style.fontSize=size+'px';el.style.letterSpacing='-0.03em';
 ctx.font=(cs.fontWeight||'700')+' '+size+'px '+cs.fontFamily;
 const w2=ctx.measureText(el.textContent).width;
 if(w2>avail)el.style.transform='scaleX('+(avail/w2)+')';
});requestAnimationFrame(()=>{document.querySelectorAll('#tradePage .asset5 b').forEach(el=>{if(el.scrollWidth>el.clientWidth+1&&!el.style.transform)el.style.transform='scaleX('+(el.clientWidth/el.scrollWidth)+')'})})}
addEventListener('resize',()=>{if(S&&!$('tradePage').classList.contains('hidden'))fitAssetText()});
let drawQueued=false;function scheduleDraw(){if(drawQueued)return;drawQueued=true;requestAnimationFrame(()=>{drawQueued=false;drawChart()})}
function detectPattern(bars){
 const n=bars.length;if(n<3)return{name:'—',bias:''};
 const a=bars[n-3],b=bars[n-2],c=bars[n-1],up=x=>x.close>x.open,dn=x=>x.close<x.open;
 if(c.open>c.high*0&&b.high<c.open&&c.open>b.high*1.001)return{name:'向上跳空',bias:'偏多'};
 if(c.open<b.low*0.999)return{name:'向下跳空',bias:'偏空'};
 if(up(a)&&up(b)&&up(c)&&b.close>a.close&&c.close>b.close)return{name:'紅三兵',bias:'偏多'};
 if(dn(a)&&dn(b)&&dn(c)&&b.close<a.close&&c.close<b.close)return{name:'黑三兵',bias:'偏空'};
 if(dn(a)&&Math.abs(b.close-b.open)<(b.high-b.low)*0.3&&up(c)&&c.close>(a.open+a.close)/2&&(c.close-c.open)/c.open>0.015)return{name:'晨星',bias:'偏多'};
 if(up(a)&&Math.abs(b.close-b.open)<(b.high-b.low)*0.3&&dn(c)&&c.close<(a.open+a.close)/2&&(c.open-c.close)/c.open>0.015)return{name:'夜星',bias:'偏空'};
 if(dn(b)&&up(c)&&c.close>b.open&&c.open<b.close)return{name:'多頭吞噬',bias:'偏多'};
 if(up(b)&&dn(c)&&c.close<b.open&&c.open>b.close)return{name:'空頭吞噬',bias:'偏空'};
 const lo20=Math.min(...bars.slice(-20).map(x=>x.low));
 if(c.low<=lo20*1.01&&up(c))return{name:'破底翻',bias:'偏多'};
 const hi20=Math.max(...bars.slice(-20).map(x=>x.high));
 if(c.high>=hi20*0.99&&dn(c))return{name:'高檔反轉',bias:'偏空'};
 return{name:up(c)?'紅K':'黑K',bias:up(c)?'偏多':'偏空'};
}
function patternAt(bars,i){ // 單根位置的型態標註（圖上文字用，只回傳顯著型態避免洗版）
 if(i<2)return null;const a=bars[i-2],b=bars[i-1],c=bars[i],up=x=>x.close>x.open,dn=x=>x.close<x.open;
 const body=Math.abs(c.close-c.open),range=c.high-c.low||1e-9,upper=c.high-Math.max(c.open,c.close),lower=Math.min(c.open,c.close)-c.low;
 const lo10=Math.min(...bars.slice(Math.max(0,i-10),i).map(x=>x.low)),hi10=Math.max(...bars.slice(Math.max(0,i-10),i).map(x=>x.high));
 if(lower>=body*2&&lower>=range*0.5&&upper<=Math.max(body,range*0.15)&&c.low<=lo10*1.02)return{name:'錘子線',bias:'偏多'};
 if(upper>=body*2&&upper>=range*0.5&&lower<=Math.max(body,range*0.15)&&c.high>=hi10*0.98)return{name:'流星線',bias:'偏空'};
 if(c.low<lo10&&c.close>lo10&&up(c))return{name:'破底翻',bias:'偏多'};
 if(c.high>hi10&&c.close<hi10&&dn(c))return{name:'假突破',bias:'偏空'};
 if(up(a)&&up(b)&&up(c)&&b.close>a.close&&c.close>b.close&&(c.close-a.open)/a.open>0.03)return{name:'紅三兵',bias:'偏多'};
 if(dn(a)&&dn(b)&&dn(c)&&b.close<a.close&&c.close<b.close&&(a.open-c.close)/a.open>0.03)return{name:'黑三兵',bias:'偏空'};
 if(dn(a)&&Math.abs(b.close-b.open)<(b.high-b.low)*0.3&&up(c)&&c.close>(a.open+a.close)/2&&(c.close-c.open)/c.open>0.015)return{name:'晨星',bias:'偏多'};
 if(up(a)&&Math.abs(b.close-b.open)<(b.high-b.low)*0.3&&dn(c)&&c.close<(a.open+a.close)/2&&(c.open-c.close)/c.open>0.015)return{name:'夜星',bias:'偏空'};
 if(dn(b)&&up(c)&&c.close>b.open&&c.open<b.close&&(c.close-c.open)/c.open>0.01)return{name:'多頭吞噬',bias:'偏多'};
 if(up(b)&&dn(c)&&c.close<b.open&&c.open>b.close&&(c.open-c.close)/c.open>0.01)return{name:'空頭吞噬',bias:'偏空'};
 if(c.open>b.high*1.005)return{name:'向上跳空',bias:'偏多'};
 if(c.open<b.low*0.995)return{name:'向下跳空',bias:'偏空'};
 if(body<=range*0.08&&range/c.close>0.025)return{name:'十字線',bias:up(c)?'偏多':'偏空'};
 return null;
}
function maArr(bars,n,key){return bars.map((b,i)=>{if(i<n-1)return null;let s=0;for(let k=0;k<n;k++)s+=bars[i-k][key];return s/n})}
function macdArr(bars){let e12=null,e26=null,sig=null;const dif=[],dea=[],hist=[];
 bars.forEach(b=>{e12=e12==null?b.close:e12+(b.close-e12)*2/13;e26=e26==null?b.close:e26+(b.close-e26)*2/27;
  const d=e12-e26;sig=sig==null?d:sig+(d-sig)*2/10;dif.push(d);dea.push(sig);hist.push((d-sig)*2)});return{dif,dea,hist}}
function drawChart(){
 const cv=$('chart'),wrap=cv.parentElement,dpr=Math.min(2,devicePixelRatio||1);
 const W=wrap.clientWidth,H=wrap.clientHeight;if(!W||!H)return;
 if(cv.width!==Math.round(W*dpr)||cv.height!==Math.round(H*dpr)){cv.width=W*dpr;cv.height=H*dpr}
 const x=cv.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,H);
 const bars=S.bars,end=view.end==null?bars.length:Math.min(view.end,bars.length);
 const start=Math.max(0,end-view.count),vis=bars.slice(start,end);if(!vis.length)return;
 const priceH=H*0.83,volTop=priceH+3,volH=H*0.075,macTop=volTop+volH+3,macH=Math.max(18,H-macTop-2); // VOL/MACD 縮小一半，K線主圖放大
 let hi=-1e18,lo=1e18,vm=0;vis.forEach(b=>{hi=Math.max(hi,b.high);lo=Math.min(lo,b.low);vm=Math.max(vm,b.volume)});
 const pad=(hi-lo)*0.08||1;hi+=pad;lo-=pad;
 const cw=W/Math.max(vis.length,S.mode==='day'?54:0),Y=p=>priceH-(p-lo)/(hi-lo)*priceH; // 當沖無暖身、開場只有1根，預留全場54根寬度避免K棒巨大（與波段45根/期貨60根開場大小一致）
 x.strokeStyle="rgba(120,140,190,.18)";x.fillStyle="#8fa0c2";x.font="11px sans-serif";x.textAlign="right";
 for(let g=0;g<=4;g++){const p=lo+(hi-lo)*g/4,y=Y(p);x.beginPath();x.moveTo(0,y);x.lineTo(W,y);x.stroke();x.fillText(isUSDMode()?fmtUSD(p):p.toFixed(p<100?2:0),W-4,y-2)}
 x.textAlign="left";
 const line=(arr,col,yFn)=>{x.strokeStyle=col;x.lineWidth=1.4;x.beginPath();let st=false;
  vis.forEach((b,i)=>{const v=arr[start+i];if(v==null)return;const px=i*cw+cw/2,py=yFn(v);st?x.lineTo(px,py):x.moveTo(px,py);st=true});x.stroke();x.lineWidth=1};
 // MA5/10/20
 line(maArr(bars,5,'close'),"#f5c542",Y);line(maArr(bars,10,'close'),"#38bdf8",Y);line(maArr(bars,20,'close'),"#f472b6",Y);
 vis.forEach((b,i)=>{const cx=i*cw+cw/2,up=b.close>=b.open,col=up?"#ff5a5a":"#2ecc71";
  x.strokeStyle=col;x.fillStyle=col;
  x.beginPath();x.moveTo(cx,Y(b.high));x.lineTo(cx,Y(b.low));x.stroke();
  const y1=Y(Math.max(b.open,b.close)),y2=Y(Math.min(b.open,b.close));
  x.fillRect(cx-Math.max(1,cw*0.32),y1,Math.max(2,cw*0.64),Math.max(1,y2-y1));
  x.globalAlpha=.6;const vh=b.volume/vm*Math.max(4,volH-10);x.fillRect(cx-Math.max(1,cw*0.32),volTop+volH-vh,Math.max(2,cw*0.64),vh);x.globalAlpha=1});
 // VOL + 量均線
 const vma5=maArr(bars,5,'volume'),vma10=maArr(bars,10,'volume'),VY=v=>volTop+volH-(v/vm)*Math.max(4,volH-10);
 line(vma5,"#f5c542",VY);line(vma10,"#38bdf8",VY);
 const cur=vis[vis.length-1];
 x.fillStyle="#aebbd6";x.font="11px sans-serif";
 x.fillText("VOL "+cur.volume.toLocaleString()+" 張",4,volTop+11);
 x.fillStyle="#f5c542";x.fillText("MA5 "+(vma5[end-1]?Math.round(vma5[end-1]).toLocaleString():'-'),110,volTop+11);
 x.fillStyle="#38bdf8";x.fillText("MA10 "+(vma10[end-1]?Math.round(vma10[end-1]).toLocaleString():'-'),205,volTop+11);
 // MACD
 const mc=macdArr(bars);let mm=0;for(let i=start;i<end;i++)mm=Math.max(mm,Math.abs(mc.dif[i]),Math.abs(mc.dea[i]),Math.abs(mc.hist[i]));
 mm=mm||1;const MY=v=>macTop+macH/2-(v/mm)*(macH/2-2);
 vis.forEach((b,i)=>{const v=mc.hist[start+i],cx=i*cw+cw/2;x.fillStyle=v>=0?"rgba(255,90,90,.7)":"rgba(46,204,113,.7)";
  const y0=MY(0),y1=MY(v);x.fillRect(cx-Math.max(1,cw*0.3),Math.min(y0,y1),Math.max(2,cw*0.6),Math.max(1,Math.abs(y1-y0)))});
 line(mc.dif,"#f5c542",MY);line(mc.dea,"#38bdf8",MY);
 x.fillStyle="#aebbd6";x.fillText("MACD",4,macTop+11);
 if(S.qty&&S.avgCost>0){const cy=Y(S.avgCost);x.strokeStyle="#f5c542";x.setLineDash([5,4]);x.beginPath();x.moveTo(0,cy);x.lineTo(W,cy);x.stroke();x.setLineDash([]);
  const label='成本 '+(isUSDMode()?fmtUSD(S.avgCost):S.avgCost.toLocaleString(undefined,{maximumFractionDigits:2}));
  x.font='bold 11px sans-serif';const tw=x.measureText(label).width+8,lx=Math.max(2,W-tw-2),ly=Math.min(priceH-4,Math.max(12,cy-4));
  x.fillStyle='rgba(10,16,32,.88)';x.fillRect(lx,ly-11,tw,14);x.fillStyle='#f5c542';x.textAlign='left';x.fillText(label,lx+4,ly)}
 // 跳空缺口色塊（向上紅、向下綠，延伸至回補或最多16根）
 vis.forEach((b,i)=>{if(start+i<1)return;const prev=bars[start+i-1];let y1,y2,col=null;
  if(b.low>prev.high){y1=Y(b.low);y2=Y(prev.high);col='rgba(255,90,90,.16)'}
  else if(b.high<prev.low){y1=Y(prev.low);y2=Y(b.high);col='rgba(46,204,113,.20)'}
  if(!col||Math.abs(y2-y1)<2)return;let ext=16;
  for(let k=i+1;k<Math.min(vis.length,i+17);k++){const nb=vis[k];if(b.low>prev.high&&nb.low<=prev.high){ext=k-i;break}if(b.high<prev.low&&nb.high>=prev.low){ext=k-i;break}}
  x.fillStyle=col;x.fillRect(i*cw,Math.min(y1,y2),ext*cw,Math.abs(y2-y1))});
 // 型態文字標註（破底翻/錘子線/紅三兵/夜星等，標在對應K線旁，間隔防重疊）
 x.font="bold 11px sans-serif";let lastLabelX=-999;
 vis.forEach((b,i)=>{const pat=patternAt(bars,start+i);if(!pat)return;const cx=i*cw+cw/2;
  if(cx-lastLabelX<52&&i<vis.length-1)return;lastLabelX=cx;
  const bull=pat.bias==='偏多';x.fillStyle=bull?'#f5c542':'#38bdf8';x.strokeStyle=x.fillStyle;x.textAlign='center';
  const tw=x.measureText(pat.name).width,lx=Math.min(W-tw/2-2,Math.max(tw/2+2,cx));
  let ly=bull?Y(b.low)+16:Y(b.high)-8;
  if(ly>priceH-2)ly=Y(b.high)-8;if(ly<12)ly=Y(b.low)+16;ly=Math.min(priceH-2,Math.max(12,ly));
  x.beginPath();x.moveTo(cx,bull?Y(b.low)+2:Y(b.high)-2);x.lineTo(cx,ly+(bull?-10:3));x.stroke();
  x.fillText(pat.name,lx,ly)});
 x.textAlign="left";
 if(cross!=null&&cross>=start&&cross<end){const cx=(cross-start)*cw+cw/2;x.strokeStyle="rgba(255,255,255,.5)";x.beginPath();x.moveTo(cx,0);x.lineTo(cx,H);x.stroke()}
}
function curPrice(){return S?S.price:0}
function setQty(q){const cr=S&&S.mode==='crypto';q=cr?Math.max(0,Math.floor((q||0)*1e6)/1e6):Math.max(0,Math.floor(q||0));$('qtyInput').value=q;if($('qtyLabel'))$('qtyLabel').textContent=fmtQty(q)+' '+(cr?S.stock.id:(S&&S.mode==='futures'?'口':'股'));syncEstimate()}
function baseQty(){if(!S)return 0;return S.qty!==0?Math.abs(S.qty):(S.tradeMode==='short'?maxShortQty():maxBuyQty())}
function applyPct(){if(!S||!$('pctRange'))return;const pct=Number($('pctRange').value)||0;$('pctLabel').textContent=pct+'%';const base=baseQty();let q=S.mode==='crypto'?base*pct/100:Math.floor(base*pct/100);if(S.mode!=='crypto'&&pct>0&&base>=1&&q<1)q=1;setQty(q)} // 小持倉滑桿換算 floor=0 會無法平倉，至少1股/口
function maxQtyByCost(per,cost){if(!S||!(per>0)||!(S.cash>0))return 0;let q=Math.max(0,Math.floor(S.cash/per));if(q>1e15){for(let i=0;i<40&&q>0&&cost(q)>S.cash;i++)q=Math.floor(q*(S.cash/cost(q))*0.999999999);return q}while(q>0&&cost(q)>S.cash)q--;while(cost(q+1)<=S.cash)q++;return q} // 大數字 q--/q++ 小於 float64 間距會無限迴圈，改比例縮放
function maxFracQty(p,ratio,cost){if(!S||!(p>0)||!(S.cash>0))return 0;let q=S.cash/(p*(ratio+ENG.FEE+ENG.TAX));for(let i=0;i<30&&cost(q)>S.cash;i++)q*=S.cash/cost(q)*0.999999;q=Math.floor(q*1e6)/1e6;return q>=1e-6?q:0} // 虛擬幣小數數量上限（小資金開槓桿可買1 BTC）
function maxBuyQty(){if(!S||!curPrice())return 0;
 if(S.mode==='futures'){const c=ENG.FUTURES[S.contract];const avail=Math.min(S.equity,S.cash)-c.margin*Math.abs(S.qty);return Math.max(0,Math.floor(avail/(c.margin+c.fee+curPrice()*c.point*0.00002)))} // 可再下＝可用保證金/(保證金+費稅預留)
 const p=curPrice();
 if(S.mode==='crypto'){const lev=S.lev||1,ratio=1/lev;return maxFracQty(p,ratio,q=>{const amt=Math.round(p*q);return Math.round(amt*ratio)+Math.max(20,Math.round(amt*ENG.FEE))})}
 const margin=S.mode!=='us'&&!!S.marginOn;return maxQtyByCost(p*((margin?0.4:1)+ENG.FEE),q=>{const amt=Math.round(p*q),fee=Math.max(20,Math.round(amt*ENG.FEE));return amt-(margin?Math.round(amt*ENG.MARGIN_RATIO):0)+fee})}
function maxShortQty(){if(!S||!curPrice())return 0;
 if(S.mode==='futures'){const c=ENG.FUTURES[S.contract];const avail=Math.min(S.equity,S.cash)-c.margin*Math.abs(S.qty);return Math.max(0,Math.floor(avail/(c.margin+c.fee+curPrice()*c.point*0.00002)))} // 可再下＝可用保證金/(保證金+費稅預留)
 const p=curPrice();
 const ratio=S.mode==='crypto'&&S.lev>1?1/S.lev:ENG.SHORT_MARGIN;
 if(S.mode==='crypto')return maxFracQty(p,ratio,q=>{const amt=Math.round(p*q);return Math.round(amt*ratio)+Math.max(20,Math.round(amt*ENG.FEE))+Math.round(amt*ENG.TAX)});
 return maxQtyByCost(p*(ratio+ENG.FEE+ENG.TAX),q=>{const amt=Math.round(p*q);return Math.round(amt*ratio)+Math.max(20,Math.round(amt*ENG.FEE))+Math.round(amt*ENG.TAX)})}
function syncEstimate(){
 if(!S)return;const q=S.mode==='crypto'?Math.max(0,Number($('qtyInput').value)||0):Math.max(0,Math.floor(Number($('qtyInput').value)||0)),amt=Math.round(q*curPrice());
 if(S.mode==='futures'){const c=ENG.FUTURES[S.contract];$('estimate').textContent=`保證金 ${fmt(c.margin)}/口・每點 ${c.point} 元`+(q?`・本單保證金 ${fmt(c.margin*q)}`:'')+`・${S.qty?'可再下':'可下'} ${fmtQty(maxBuyQty(),false)} 口`+(S.syncing?'・背景同步中':'');return}
 if(S.mode==='crypto'){const liq=ENG.liqPrice(S);$('estimate').textContent=(q?`預估 ${fmtUSD(amt)}・保證金 ${fmtUSD(amt/(S.lev||1))}・`:'')+`可做多 ${fmtQty(maxBuyQty())} ${S.stock.id}・可做空 ${fmtQty(maxShortQty())} ${S.stock.id}・匯率 33`+(liq!=null?'・強平 '+fmtUSD(liq):'');return}
 const fee=q?Math.max(20,Math.round(amt*ENG.FEE)):0,tax=Math.round(amt*ENG.modeCfg(S.mode).tax),opening=!S.qty&&q>0; // 開倉顯示實際自備（融券保證金九成＋費稅／融資自備四成＋手續費／現股價款＋手續費，與引擎扣款一致，All in 不超過可用）；有倉位顯示成交金額
 const self=!opening?amt:S.tradeMode==='short'?Math.round(amt*ENG.SHORT_MARGIN)+fee+tax:(S.mode!=='us'&&S.marginOn)?amt-Math.round(amt*ENG.MARGIN_RATIO)+fee:amt+fee;
 const note=opening&&S.tradeMode==='short'?'保證金九成':opening&&S.mode!=='us'&&S.marginOn?'自備四成':'';
 if(S.mode==='us'){$('estimate').textContent=(q?`預估${opening?'自備':''} ${fmtUSD(self)}（約 NT$${fmt(self)}${note?'・'+note:''}）・`:'')+`可買 ${fmtQty(maxBuyQty(),false)} 股・可放空 ${fmtQty(maxShortQty(),false)} 股・匯率 33・無漲跌停`;return}
 $('estimate').textContent=(q?`預估${opening?'自備':''} ${fmt(self)}${note?'（'+note+'）':''}・`:'')+`可買 ${fmtQty(maxBuyQty(),false)} 股・可放空 ${fmtQty(maxShortQty(),false)} 股`+(S.mode==='day'?'・資買→券賣沖銷／券賣→資買回補':'');
}
function setPctQty(pct){if($('pctRange'))$('pctRange').value=pct;applyPct()}
$('pctRange').oninput=applyPct;
function stepLot(dir){if(!S)return;const unit=S.mode==='futures'?1:S.mode==='crypto'?0:1000; // 股票1張=1000股、期貨1口、虛擬幣無張概念（按鈕隱藏）
 if(!unit)return;const cur=Math.floor(Number($('qtyInput').value)||0);let q=Math.max(0,cur+dir*unit);
 const cap=S.qty!==0?Math.abs(S.qty):(S.tradeMode==='short'?maxShortQty():maxBuyQty());q=Math.min(q,Math.floor(cap));
 setQty(q);const base=baseQty();if(base>0){const pct=Math.max(0,Math.min(100,Math.round(q/base*100)));$('pctRange').value=pct;$('pctLabel').textContent=pct+'%'}}
$('lotMinus').onclick=()=>stepLot(-1);$('lotPlus').onclick=()=>stepLot(1);
$('allInBtn').onclick=()=>setPctQty(100);
document.querySelectorAll('#modeSeg button').forEach(b=>b.onclick=()=>{if(!S)return;
 if(S.mode==='day'&&S.qty!==0){const pos=S.qty<0?'short':(S.loan>0?'margin':'cash');
  if(b.dataset.mode!==pos)return toast(S.qty<0?'當日融券賣出須以融資買進回補，不可切換':S.loan>0?'當日融資買進須以融券賣出沖銷，不可切換':'現股持股須以現股賣出，不可切換')}
 S.tradeMode=b.dataset.mode;S.marginOn=S.tradeMode==='margin';syncLocal();renderTrade()});
$('levBtn').onclick=()=>{if(!S||S.mode!=='crypto')return;
 if(S.qty!==0)return toast('持倉中不能調整槓桿，先平倉再改');
 const i=ENG.LEVS.indexOf(S.lev||1);S.lev=ENG.LEVS[(i+1)%ENG.LEVS.length];syncLocal();renderTrade()};
/* 進場載入畫面：點模式先全屏進度條，後端場次就緒才跑滿進交易（進去可直接下單，不再看到行情同步中） */
const ENTRY_MODE_NAMES={swing:'波段交易場',day:'當沖交易場',futures:'期貨交易場',us:'美股專區',crypto:'虛擬幣交易場',challenge:'段位挑戰賽',daily:'每日挑戰'};
let entryLoadTimer=null,entryLoadPct=0,entryLoadStart=0,entryLoadingActive=false;
function entryLoadingSet(pct,stage){entryLoadPct=Math.max(0,Math.min(100,Math.round(pct)));$('entryBarFill').style.width=entryLoadPct+'%';$('entryPct').textContent=entryLoadPct+'%';if(stage)$('entryStage').textContent=stage}
function entryLoadingStart(mode){entryLoadingActive=true;entryLoadStart=Date.now();$('entryMode').textContent=ENTRY_MODE_NAMES[mode]||'交易場';$('entryLoading').classList.remove('hidden');entryLoadingSet(8,'連線市場中…');
 clearInterval(entryLoadTimer);entryLoadTimer=setInterval(()=>{const p=entryLoadPct+Math.max(1,(92-entryLoadPct)*.12);entryLoadingSet(Math.min(92,p),p<35?'連線市場中…':p<65?'載入行情中…':p<88?'同步場次中…':'即將進入交易…')},140)}
async function entryLoadingDone(){clearInterval(entryLoadTimer);entryLoadingSet(100,'載入完成');const wait=Math.max(180,650-(Date.now()-entryLoadStart));await new Promise(r=>setTimeout(r,wait));$('entryLoading').classList.add('hidden');entryLoadingActive=false}
function entryLoadingFail(){clearInterval(entryLoadTimer);$('entryLoading').classList.add('hidden');entryLoadingActive=false}
async function startMode(mode,contract,pickId){
 if(!localStorage.getItem('t4-token'))return alert('請先登入');
 if(entryLoadingActive)return;entryLoadingStart(mode);
 show('tradePage');view={count:60,end:null};cross=null;
 // 本機預載股票立即顯示（背景同步後端種子，同步前鎖交易確保紀錄一致）
 let pick=null;const sc=loadStockCache();
 if(mode==='us'||mode==='crypto'){const ms=ENG.modeStock(mode,pickId);pick={id:ms.id,name:ms.name,sector:ms.sector,basePrice:ms.base_price,emerging:false}}
 else if(mode!=='futures'&&sc&&sc.list.length){const r=sc.list[Math.floor(Math.random()*sc.list.length)];pick={id:r[0],name:r[1],sector:r[2],basePrice:r[3],emerging:!!r[4]}}
 else if(mode==='futures'){const f=ENG.FUTURES[contract]||ENG.FUTURES.TMF;pick={id:contract||'TMF',name:f.name,sector:'期貨',basePrice:f.base,emerging:false}}
 const homeCache=cacheGet('home')||{};
 const useSeed=mode==='futures'&&futSeed&&Date.now()-futSeed.t<25*60e3&&!homeCache.openSession;
 if(mode==='futures'&&!useSeed)prefetchFutSeed();
 if(pick){const cash=mode==='challenge'?10000000:(homeCache.cash||(useSeed&&futSeed.cash)||1000000),seed=useSeed?futSeed.seed:(Math.random()*4294967296)>>>0;
  S=localFromView({seed,local:true,cash,qty:0,avgCost:0,trades:[],stock:pick,
   session:{id:'pending',mode,engVer:useSeed?(futSeed.engVer||2):2,contract:mode==='futures'?pick.id:null,idx:Math.max(0,ENG.modeCfg(mode).warm-1),day:mode==='day'?0:1,startEquity:cash,state:'PLAYING'}},null);
  if(useSeed){S.seedId=futSeed.id;S.pendingSync=false;setPctQty(50);renderTrade();syncFuturesStart(S);await entryLoadingDone();return} // 本機立即交易，背景同步不鎖操作
  S.pendingSync=true;setPctQty(50);renderTrade();$('estimate').textContent='行情同步中…';
 }else{$('tName').textContent='載入行情中…';$('tOhlc').textContent='連線後端中';$('tPrice').textContent='-';$('tChg').textContent='-';$('estimate').textContent='載入中，請稍候…';preloadStocks()}
 try{if(pendingClose)await pendingClose;
  const pc0=localStorage.getItem('t4-pending-close');
  if(pc0){try{await api("/session/close",{sessionId:pc0});localStorage.removeItem('t4-pending-close')}catch(e){}} // 已看過結算但關閉失敗時，進場前重試關閉，避免一直跳結算畫面
  let d=await api("/session/start",{mode,contract,stockId:pick&&mode!=='futures'?pick.id:undefined});
  if(d.session.state==="SETTLED"&&localStorage.getItem('t4-pending-close')===d.session.id){
   try{await api("/session/close",{sessionId:d.session.id});localStorage.removeItem('t4-pending-close');
    d=await api("/session/start",{mode,contract,stockId:pick&&mode!=='futures'?pick.id:undefined})}catch(e){}}
  if(d.session.state==="SETTLED"&&d.result){S=d;await entryLoadingDone();return showSettle(d.result)}
  S=localFromView(d,storedLocal(d.session.id));S.pendingSync=false;
  if(S.mode==='day'&&S.qty!==0)S.tradeMode=S.qty<0?'short':(S.loan>0?'margin':'cash');
  if(S.mode==='us')S.tradeMode=S.qty<0?'short':'cash';
  show('tradePage');setPctQty(50);renderTrade();await entryLoadingDone();
  if(d.resumed)toast("已回到進行中的場次");
 }catch(e){entryLoadingFail();if(S)S.pendingSync=false;show('homePage');alert(e.message)}
}
$('modeSwing').onclick=()=>startMode('swing');
$('modeDay').onclick=()=>startMode('day');
$('modeFut').onclick=()=>{prefetchFutSeed();const cash=(cacheGet('home')||{}).cash||0;
 $('futList').innerHTML=Object.entries(ENG.FUTURES).map(([k,f])=>{const n=f.margin?Math.floor(cash/f.margin):0;
  return `<button type="button" class="fut-choice" data-contract="${k}"><strong>${f.name}</strong><span>保證金 ${fmt(f.margin)}/口・每點 ${f.point} 元・手續費 ${f.fee}/口</span><span class="fut-can">${n>0?'目前資產可下 '+fmtQty(n,false)+' 口':'資產不足，無法下單'}</span></button>`}).join('');
 document.querySelectorAll('#futModal [data-contract]').forEach(b=>b.onclick=()=>{$('futModal').classList.add('hidden');startMode('futures',b.dataset.contract)});
 $('futModal').classList.remove('hidden')};
$('futClose').onclick=()=>$('futModal').classList.add('hidden');
function openPick(mode){const list=mode==='us'?ENG.US_STOCKS:ENG.CRYPTO_LIST;
 $('pickTitle').textContent=mode==='us'?'美股專區・選擇股票':'虛擬幣交易場・選擇幣種';
 $('pickSub').textContent=mode==='us'?'費半 30 檔・日K 120 天・無漲跌停・匯率 33（顯示美金、台幣計價）・可買進賣出與放空（無融資）':'12 檔・日K 120 天・無漲跌停・美金計價（匯率 33）・數量可小數・槓桿 1–50 倍（持倉中鎖定）・可做多做空';
 $('pickList').innerHTML=list.map(x=>`<button type="button" class="fut-choice" data-pick="${x.id}"><strong>${x.id} ${x.name}</strong><span>$${x.base.toLocaleString()}・${mode==='us'?'可放空・無融資':'合約・槓桿最高 50 倍'}</span></button>`).join('');
 document.querySelectorAll('#pickList [data-pick]').forEach(b=>b.onclick=()=>{$('pickModal').classList.add('hidden');startMode(mode,null,b.dataset.pick)});
 $('pickModal').classList.remove('hidden')}
$('modeUS').onclick=()=>openPick('us');
$('modeCrypto').onclick=()=>openPick('crypto');
function renderChallenge(me){const c=(me&&me.challenge)||{wins:0,plays:0};const w=c.wins||0,info=chalTierOf(w,c.tierLevel);
 $('chalTier').innerHTML='<span class="chal-cur rank '+tierCls(info.tier)+'">'+info.tier+'</span>'+(info.next?'<span class="chal-arrow" aria-label="晉升">→</span><span class="chal-next-tier rank '+tierCls(info.next)+'">'+info.next+'</span>':'<span class="chal-arrow">★</span><span class="chal-next-tier rank '+tierCls(info.tier)+'">最高段位</span>');$('chalWins').textContent=w+' 勝';$('chalTotalWins').textContent=w+' 勝';$('chalPlays').textContent=(c.plays||0)+' 場';
 $('chalNext').textContent=!info.next?'已達最高段位「第四法人」':info.canPromote?('已累積 '+w+' 勝，可晉升「'+info.next+'」'):('再贏 '+info.toNext+' 場可晉升「'+info.next+'」（累積 '+info.nextAt+' 勝）');
 const pb=$('chalPromote');pb.disabled=!info.canPromote;pb.textContent=info.canPromote?('晉升「'+info.next+'」'):'晉升段位';
 const span=info.nextAt!=null?info.nextAt-info.from:1;$('chalBarFill').className='rank '+tierCls(info.tier);$('chalBarFill').style.width=Math.min(100,Math.max(0,(w-info.from)/span*100))+'%';
 $('chalLadder').innerHTML=CHAL_TIERS.map(([n,name],i)=>'<div class="rank-'+i+(name===info.tier?' on':w>=n?' done':'')+'"><span>'+name+'</span><b>'+n+' 勝</b></div>').join('<span class="chal-ladder-arrow">→</span>')}
async function openChallenge(){renderChallenge(cacheGet('home'));$('chalModal').classList.remove('hidden');
 try{await refreshHome();renderChallenge(cacheGet('home'))}catch(e){}}
$('modeChallenge').onclick=openChallenge;
$('chalClose').onclick=()=>$('chalModal').classList.add('hidden');
$('chalModal').onclick=e=>{if(e.target.id==='chalModal')$('chalModal').classList.add('hidden')};
$('chalPromote').onclick=async()=>{const pb=$('chalPromote');pb.disabled=true;pb.textContent='晉升中…';
 try{const d=await api('/challenge/promote',{});const me=cacheGet('home')||{};me.challenge=d.challenge;noteHomeDataUpdated();cacheSet('home',me);renderHome(me);renderChallenge(me);toast('🏆 晉升「'+d.challenge.tier+'」')}catch(e){alert(e.message);openChallenge()}};
$('chalStart').onclick=()=>{$('chalModal').classList.add('hidden');startMode('challenge')};
$('pickClose').onclick=()=>$('pickModal').classList.add('hidden');

function doTrade(side,qty,btn){
 if(!S)return;if(S.pendingSync)return toast('行情同步中，請稍候');if(side==='cover'&&S.qty>=0)return toast('目前無空單，無法回補');qty=S.mode==='crypto'?Math.round(qty*1e6)/1e6:Math.floor(qty);
 if(!qty||qty<=0)return toast(S.mode==='crypto'?'請輸入數量（最小 0.000001）':S.mode==='futures'?'請輸入口數（滑桿拉高或按 +1口）':'請輸入股數（滑桿拉高或按 +1張）');
 try{const margin=S.mode!=='us'&&S.mode!=='crypto'&&((side==='buy'&&!!S.marginOn)||(S.mode==='day'&&((side==='sell'&&S.loan>0)||side==='cover')));
  const r=ENG.applyTrade(S,side,qty,S.price,margin,S.mode,S.contract,S.lev||1);
  Object.assign(S,ENG.normSt(r));
  S.trades.push({side,qty,bar_idx:S.idx,pnl:r.filled.pnl,margin,lev:S.mode==='crypto'?(S.lev||1):undefined});
  const label=S.mode==='futures'||S.mode==='crypto'?{buy:'🔴 做多買進',sell:'🟢 平倉賣出',short:'🟢 做空賣出',cover:'🔴 回補'}[side]:S.mode==='us'?{buy:'🔴 買進',sell:'🟢 賣出',short:'🟢 做空賣出',cover:'🔴 回補'}[side]:S.mode==='day'?{buy:margin?'🔴 融資買進':'🔴 買進',sell:r.filled.margin?'🟢 融券賣出沖銷':'🟢 賣出',short:'🟢 融券賣出',cover:'🔴 融資買進回補'}[side]:{buy:margin?'🔴 融資買進':'🔴 買進',sell:S.loan>0||r.filled.margin?'🟢 融資賣出':'🟢 賣出',short:'🟢 融券賣出',cover:'🔴 融券回補'}[side];
  syncLocal();renderTrade();sfx[(side==='buy'||side==='cover')?'buy':'sell']();
  if(S.mode==='futures'){const c=ENG.FUTURES[S.contract],mg=fmt(c.margin*qty);
   toast((side==='buy'||side==='short')?`${label} ${S.stock.name} ${fmtQty(qty,false)} 口 @ ${r.filled.price}・保證金占用 ${mg}`
    :`${label} ${S.stock.name} ${fmtQty(qty,false)} 口 @ ${r.filled.price}・釋放保證金 ${mg}・損益 ${(r.filled.pnl>0?'+':'')+fmt(r.filled.pnl)}`)}
  else toast(`${label} ${S.stock.name} ${fmtQty(qty)} ${S.mode==='crypto'?S.stock.id:'股'} @ ${isUSDMode()?fmtUSD(r.filled.price):r.filled.price}・${isUSDMode()?fmtUSD(r.filled.amount):fmt(r.filled.amount)}`);
  checkMaint();
  achPreview();
 }catch(e){toast(e.message)}
}
$('buyBtn').onclick=e=>{if(!S)return;const q=Number($('qtyInput').value);
 if(S.mode!=='futures'&&S.qty===0&&S.tradeMode==='short')
  return toast(S.mode==='day'?'目前無融券空單，無法融資買進回補；請先融券賣出':S.mode==='crypto'?'目前無空單，無法回補；要做多請切換「做多」':'目前無融券空單，無法回補；請先融券賣出');
 doTrade(S.qty<0?'cover':'buy',S.qty<0?Math.min(q,Math.abs(S.qty)):q,e.currentTarget)};
$('sellBtn').onclick=e=>{if(!S)return;const q=Number($('qtyInput').value);
 if(S.qty>0)return doTrade('sell',Math.min(q,S.qty),e.currentTarget);
 if(S.mode==='futures'||S.tradeMode==='short')return doTrade('short',q,e.currentTarget);
 toast(S.mode==='us'?'目前無持股；要放空請先切換到「做空」':S.mode==='crypto'?'目前無持倉；要做空請先切換到「做空」':S.tradeMode==='margin'?(S.mode==='day'?'目前無融資持股，無法融資賣出；請先融資買進，沖銷用融券賣出':'目前無融資持股，無法融資賣出；請先融資買進'):'目前無持股；要放空請先切換到「融券」')};
function checkMaint(){if(!S||!S.qty)return;const lq=ENG.checkLiquidation(S,S.price,S.mode,S.contract);if(lq.liquidated){Object.assign(S,ENG.normSt(lq));syncLocal();renderTrade();toast(S.mode==='futures'?'⚠️ 權益低於保證金25% 強制平倉':S.mode==='crypto'?'💥 爆倉！價格觸及強制平倉價，部位已平倉，只賠自備款':'⚠️ 維持率低於120% 爆倉強制平倉，只賠自備款');return}if((S.mode==='us'&&S.qty>0)||(S.mode==='crypto'&&S.posLev>1))return;const m=ENG.maintenanceOf(S,S.price,S.mode,S.contract);if(m!=null&&m<(S.mode==='futures'?50:130))toast('⚠️ 維持率 '+m.toFixed(0)+'% 追繳警告')}
function advanceBar(){if(!S)return false;if(S.pendingSync){toast('行情同步中，請稍候');return false}
 const total=ENG.modeCfg(S.mode).total;
 if(S.idx>=total-1){stopPlay();toast(S.mode==='day'?"已收盤，請結算（強制平倉）":"已到最後一根，請結算");return false}
 S.idx++;view.end=null;cross=null;
 if(S.mode==='swing'||S.mode==='crypto'||S.mode==='challenge'||S.mode==='daily'||S.mode==='us')Object.assign(S,ENG.normSt(ENG.accrueDay(S,S.allBars[S.idx].close)));
 syncLocal();renderTrade();checkMaint();
 if(S.idx>=total-1){stopPlay();toast(S.mode==='day'?"已收盤，請結算（強制平倉）":"已到最後一根，請結算")}return true}
$('nextBtn').onclick=()=>advanceBar();
let playTimer=null,playSpeed=1;
function stopPlay(){if(playTimer){clearInterval(playTimer);playTimer=null}const b=$('playBtn');if(b)b.textContent='▶ 播放'}
$('playBtn').onclick=()=>{if(playTimer)return stopPlay();
 $('playBtn').textContent='⏸ 暫停';
 playTimer=setInterval(()=>{if(!S||$('tradePage').classList.contains('hidden'))return stopPlay();advanceBar()},1000/playSpeed)};
$('speedBtn').onclick=()=>{playSpeed=playSpeed===1?2:playSpeed===2?4:1;$('speedBtn').textContent=playSpeed+'x';
 if(playTimer){stopPlay();$('playBtn').click()}};
function applyLocalSettleHome(r,mode){ // 結算當下先本機更新主頁總資產，後端驗證完成再以 /me 校正，不等同步節流
 if(mode==='challenge'||mode==='daily')return null;const me=cacheGet('home');if(!me)return null;const snap=JSON.parse(JSON.stringify(me));
 me.cash=r.bankruptReset?1000000:r.finalCash;me.totalAssets=me.cash+(me.landValue||0);
 me.todayPnl=(me.todayPnl||0)+r.profit;me.cumReturn=(me.totalAssets-1000000)/1000000;
 me.peakCash=Math.max(me.peakCash||0,me.totalAssets);noteHomeDataUpdated();cacheSet('home',me);renderHome(me);return snap}
function restoreHomeSnapshot(snap){if(!snap)return;noteHomeDataUpdated();cacheSet('home',snap);renderHome(snap)}
const settleReported=new Set();
function reportSettleFailure(sid,mode,err,tradeCount,finalIdx){ // 結算失敗自動回報診斷（同場次本機只送一次、後端再防重複），不卡結算重試、不含備用碼
 if(!sid||sid==='pending'||settleReported.has(sid))return;settleReported.add(sid);
 api('/feedback/settle-auto',{sessionId:sid,mode,error:String(err&&err.message||err||'').slice(0,500),tradeCount,finalIdx}).catch(()=>{})}
$('finishBtn').onclick=()=>{if(!S||S.finishStarted)return;if(S.pendingSync)return toast('行情同步中，請稍候');S.finishStarted=true;stopPlay();
 let rep;try{rep=ENG.replaySession({base_price:S.stock.basePrice,emerging:S.stock.emerging?1:0},S.seed,S.session.startEquity,S.trades,S.idx,S.mode,S.contract,S.session.engVer||2)}catch(e){S.finishStarted=false;reportSettleFailure(S.session&&S.session.id,S.mode,e,S.trades.length,S.idx);return toast('⚠️ 結算失敗：'+e.message+'，請再按一次結算重試（已自動回報）')}
 const closes=rep.filled.filter(f=>f.side==='sell'||f.side==='cover');
 const wins=closes.filter(f=>f.pnl>0).length,losses=closes.filter(f=>f.pnl<0).length;
 const localResult={playerName:localStorage.getItem('t4-name')||'',initialCash:S.session.startEquity,finalCash:rep.finalCash,
  profit:rep.finalCash-S.session.startEquity,returnRate:(rep.finalCash-S.session.startEquity)/S.session.startEquity,
  tradeCount:rep.filled.length,wins,losses,winRate:closes.length?wins/closes.length:null,
  bestTrade:closes.length?Math.max(...closes.map(f=>f.pnl)):null,worstTrade:closes.length?Math.min(...closes.map(f=>f.pnl)):null,bankruptReset:S.mode!=='challenge'&&S.mode!=='daily'&&rep.finalCash<500000,resetCash:1000000,reward:(()=>{const bars=Math.max(0,S.idx-Math.max(0,ENG.modeCfg(S.mode).warm-1));const ret=(rep.finalCash-S.session.startEquity)/S.session.startEquity;return bars<10?{bars,coins:0,xp:0}:{bars,coins:Math.min(12,Math.floor(bars/10)),xp:ret>0?Math.round(20+Math.min(ret*100,100)*5):20}})()};
 S.result=localResult;const homeSnap=applyLocalSettleHome(localResult,S.mode);showSettle(localResult,true);
 const localS=S;settleReturning=false;
 const p=(async()=>{
  if(localS.syncPromise&&!(await localS.syncPromise)&&localS.seedId)await syncFuturesStart(localS);
  const sid=localS.session.id;
  if(!sid||sid==='pending')throw new Error('場次同步未完成，請稍後再結算');
  const rep2=ENG.replaySession({base_price:localS.stock.basePrice,emerging:localS.stock.emerging?1:0},localS.seed,localS.session.startEquity,localS.trades,localS.idx,localS.mode,localS.contract,localS.session.engVer||2);
  const d=await api("/session/finish",{sessionId:sid,finalIdx:localS.idx,claimedFinalCash:rep2.finalCash,
   trades:localS.trades.map(t=>({side:t.side,qty:t.qty,bar_idx:t.bar_idx,margin:!!t.margin,lev:t.lev}))});
  try{localStorage.removeItem('t4-local-session')}catch(e){}
  achMarkDirty(); // 結算同步完成才更新成就快取，平時同步不掃後端
  if(d.achievements){const a=d.achievements;try{localStorage.setItem('t4-ach-unlocked',a.unlocked)}catch(e){}
   syncCoins(a.coins);
   if(a.newlyUnlocked&&a.newlyUnlocked.length){achPreviewMark(a.newlyUnlocked.map(x=>x.name));sfx.ach();
    setTimeout(()=>toast('🏅 成就解鎖：'+a.newlyUnlocked.map(x=>x.name).join('、')),600)}}
  if(S&&S.session&&S.session.id===sid){S={...S,session:{...S.session,state:'SETTLED'},result:d.result}}if(d.result&&d.result.bankruptReset)queueBankrupt(bankruptKey(sid,localS.seedId));
  fxInvalidateExtras();syncAll(true);if(!$('homePage').classList.contains('hidden'))loadHomeExtras();return true; // 結算入帳後挑戰/任務/引導即時刷新，不等點卡片
 })().catch(e=>{localS.finishStarted=false;reportSettleFailure(localS.session&&localS.session.id,localS.mode,e,localS.trades.length,localS.idx);restoreHomeSnapshot(homeSnap);show('tradePage');toast('⚠️ 結算驗證未通過：'+e.message+'，請再按一次結算重試（已自動回報）');return false});
 pendingFinish=p;p.finally(()=>{if(pendingFinish===p)pendingFinish=null});};
/* chart gestures: drag pan, pinch/wheel zoom, tap crosshair */
(()=>{const cv=$('chart');let drag=null,pinch=0;
 const idxAt=clientX=>{if(!S)return null;const r=cv.getBoundingClientRect();
  const end=view.end==null?S.bars.length:view.end,start=Math.max(0,end-view.count);
  return Math.min(S.bars.length-1,start+Math.floor((clientX-r.left)/r.width*view.count))};
 cv.addEventListener('pointerdown',e=>{drag={x:e.clientX,end:view.end==null?(S?S.bars.length:0):view.end};cross=idxAt(e.clientX);renderTrade()});
 cv.addEventListener('pointermove',e=>{if(!drag||!S)return;const r=cv.getBoundingClientRect();
  const shift=Math.round((drag.x-e.clientX)/r.width*view.count);
  view.end=Math.max(view.count,Math.min(S.bars.length,drag.end+shift));cross=idxAt(e.clientX);scheduleDraw();
  const b=S.bars[cross];if(b)$('tOhlc').textContent=`第 ${Math.max(0,b.i-(ENG.modeCfg(S.mode).warm-1))} 日 開${b.open} 高${b.high} 低${b.low} 收${b.close}`});
 addEventListener('pointerup',()=>drag=null);
 cv.addEventListener('wheel',e=>{e.preventDefault();view.count=Math.max(20,Math.min(165,view.count+(e.deltaY>0?10:-10)));scheduleDraw()},{passive:false});
 cv.addEventListener('touchmove',e=>{if(e.touches.length===2){e.preventDefault();
  const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
  if(pinch)view.count=Math.max(20,Math.min(165,Math.round(view.count*pinch/d)));pinch=d;scheduleDraw()}},{passive:false});
 cv.addEventListener('touchend',()=>pinch=0);
 addEventListener('resize',()=>{if(S&&!$('tradePage').classList.contains('hidden'))scheduleDraw()});
})();
function showSettle(r,localPending){if(!r)return;
 fxCaptureSettle(r);
 const cls=r.profit>=0?"up":"down";
 $('stProfit').textContent=(r.profit>0?"+":"")+fmt(r.profit);$('stProfit').className=cls;
 $('stRate').textContent="報酬率 "+(r.returnRate>=0?"+":"")+(r.returnRate*100).toFixed(2)+"%";$('stRate').className=cls;
 if($('stCapNotice'))$('stCapNotice').classList.toggle('hidden',!(r.finalCash>=ENG.MAX_MONEY)); // 結算資產達封頂才提示，未封頂不顯示
 const cell=(k,v,c)=>`<div><span>${k}</span><b class="${c||''}">${v}</b></div>`;
 $('stGrid').innerHTML=
  cell("本場初始資金",fmt(r.initialCash))+cell("最終總資產",fmt(r.finalCash),"gold")+(r.bankruptReset?cell("資產重置","100 萬","gold")+cell("重新開始","🌱","gold"):"")+
  cell("交易次數",r.tradeCount+" 次")+cell("勝率",r.winRate==null?"-":(r.winRate*100).toFixed(0)+"%")+
  cell("獲利次數",r.wins+" 次","up")+cell("虧損次數",r.losses+" 次","down")+
  cell("最佳單筆",r.bestTrade==null?"-":(r.bestTrade>0?"+":"")+fmt(r.bestTrade),r.bestTrade>=0?"up":"down")+
  cell("最差單筆",r.worstTrade==null?"-":fmt(r.worstTrade),r.worstTrade<=0?"down":"up")+(r.reward?cell("法人幣獎勵","🪙 +"+r.reward.coins+" 幣","gold")+cell("經驗獎勵","⭐ +"+r.reward.xp+" 經驗","gold"):"");

 const mottos=['我們沒有外資的資金，沒有投信的專業，也沒有自營商的靈活。','但我們有一顆不服輸的心，以及永遠解不開的套牢單。','我們是第四法人，市場最後一道韭菜防線。','盈虧自負，套牢隨緣。','我們不是韭菜，我們是市場的流動性提供者。','兩千元以下的台積電，是老天爺送給我的禮物。',...EXTRA_MOTTOS];
 $('stMotto').textContent='「'+mottos[Math.floor(Math.random()*mottos.length)]+'」';
 show('settlePage');sfx.settle(r.profit>=0);if(!localPending)syncAll(true); // 本機結算驗證中不先抓舊 /me 蓋掉即時總資產，完成後再強制校正
}
$('settleHome').onclick=()=>{if(!S){show('homePage');maybeShowNextNotice();return}
 const localS=S,sid=S.session.id;settleReturning=true;
 if(sid&&sid!=='pending')try{localStorage.setItem('t4-pending-close',sid)}catch(e){}
 const wasBankrupt=localS.mode!=='challenge'&&localS.mode!=='daily'&&localS.result&&localS.result.bankruptReset;S=null;fxInvalidateExtras();show('homePage');loadHomeExtras();refreshHome(true); /* 回主頁立即刷新挑戰/任務/個人統計 */ if(wasBankrupt)queueBankrupt(bankruptKey(sid,localS.seedId));maybeShowNextNotice();if(!pendingFinish)syncAll(true); // 驗證未完成先顯示本機即時總資產，pendingClose 完成後強制校正
 pendingClose=(async()=>{try{
   if(pendingFinish&&!(await pendingFinish))return;
   const sid2=localS.session.id;if(!sid2||sid2==='pending')return;
   try{localStorage.setItem('t4-pending-close',sid2)}catch(e){}
   await api("/session/close",{sessionId:sid2});
   try{localStorage.removeItem('t4-pending-close')}catch(e){}
   fxInvalidateExtras();loadHomeExtras();syncAll(true); // 結算完成後強制校正總資產與挑戰/任務，不受 2 分鐘節流擋下
  }catch(e){/* 背景失敗保留 pending-close，下次進場前重試 */}})();
 pendingClose.finally(()=>{pendingClose=null;settleReturning=false})};
async function restoreSession(){if(!localStorage.getItem('t4-token'))return;
 try{const st=JSON.parse(localStorage.getItem('t4-local-session')||'null');
  if(st&&st.sessionId==='pending'&&st.seedId&&st.mode==='futures'&&st.stock){
   S=localFromView({seed:st.seed,cash:st.cash,qty:st.qty,avgCost:st.avgCost,trades:st.trades,stock:st.stock,
    session:{id:'pending',mode:'futures',engVer:st.engVer||2,contract:st.contract,idx:st.idx,day:Math.max(1,st.idx-ENG.modeCfg('futures').warm+1),startEquity:st.startEquity,state:'PLAYING'}},st);
   S.seedId=st.seedId;S.pendingSync=false;show('tradePage');applyPct();renderTrade();syncFuturesStart(S);return;
  }}catch(e){}
 const pc=localStorage.getItem('t4-pending-close');
 if(pc){pendingClose=api("/session/close",{sessionId:pc}).then(()=>{try{localStorage.removeItem('t4-pending-close')}catch(e){}}).catch(()=>{});
  pendingClose.finally(()=>pendingClose=null);return}
 try{const me=await api("/me");
  if(me.sessionState==="SETTLED"||me.sessionState==="PLAYING"){
   const d=await api("/session?id="+me.sessionId);
   if(d.session.state==="SETTLED"&&d.result){S=d;return showSettle(d.result)}
   if(d.session.state==="PLAYING"){S=localFromView(d,storedLocal(d.session.id));show('tradePage');applyPct();renderTrade()}
  }}catch(e){}}
async function loadMarketStatus(){try{const d=await api("/market/status");$('msSessions').textContent=d.todaySessions;$('msOnline').textContent=d.online;if($('onlineCount'))$('onlineCount').textContent='在線 '+d.online}catch(e){}}
loadMarketStatus();
let hbTimer=null;
function visitorId(){let v=localStorage.getItem('t4-visitor');if(!v){v=crypto.randomUUID?crypto.randomUUID():'v'+Date.now().toString(36)+Math.random().toString(36).slice(2,14);localStorage.setItem('t4-visitor',v)}return v}
function beatPresence(){return api("/presence",{visitorId:visitorId()}).then(d=>{if($('msOnline'))$('msOnline').textContent=d.online;if($('onlineCount'))$('onlineCount').textContent='在線 '+d.online}).catch(()=>{})}
function startHeartbeat(){beatPresence();if(hbTimer)return;hbTimer=setInterval(()=>{if(!document.hidden){beatPresence();loadMarketStatus();syncAll()}},180000)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){beatPresence();syncAll(Date.now()-lastSyncAt>15000)}}); // 回前景立即校正總資產（租金/被收購/重置等外部異動），15 秒內剛同步過不重打省額度
startHeartbeat();
async function autoRestoreLogin(){
 if(!localStorage.getItem('t4-token'))return;
 show('homePage'); // 先進主頁，不閃登入頁
 try{await api('/me')}catch(e){
  const code=localStorage.getItem('t4-backup');
  if(code){try{const d=await api('/auth/login',{code});localStorage.setItem('t4-token',d.token);localStorage.setItem('t4-name',d.name)}
   catch(e2){localStorage.removeItem('t4-token');show('loginPage');return}}
  else{localStorage.removeItem('t4-token');show('loginPage');return}
 }
 refreshHome();restoreSession();
}
autoRestoreLogin();

// 頭像（後端保存）
const AVATARS=['👤','🧑','👨','👩','🧔','👱‍♀️','👱','🧑‍💼','👨‍💼','👩‍💼','🕵️','🦸','🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐨','🐯','🦁','🐮','🐷','🐸','🐵','🦉','🐺','🦄'];
let curFrame=localStorage.getItem('t4-frame')||null,boardCache={},boardRows=[],pendingAvatar=null;
function frameImg(f){return window.T4_FRAMES&&window.T4_FRAMES[f]?'<img class="frame-img" alt="" src="'+window.T4_FRAMES[f]+'">':''}
function frameOverlay(){return frameImg(curFrame)}
function applyAvatar(v){['homeAvatar','pAvatar'].forEach(id=>{const el=$(id);if(!el)return;const inner=v&&v.startsWith('data:')?'<img class="av-img" alt="頭像" src="'+esc(v)+'">':'<span class="av-emoji">'+esc(v||'👤')+'</span>';el.innerHTML=inner+frameOverlay()})}
function syncBoardAvatar(){const v=localStorage.getItem('t4-avatar');boardRows.forEach(r=>{if(r.me){r.avatar=v;r.avatarFrame=curFrame}});Object.values(boardCache).forEach(c=>c.rows&&c.rows.forEach(r=>{if(r.me){r.avatar=v;r.avatarFrame=curFrame}}));if($('bvList'))$('bvList').dataset.hash='';const row=document.querySelector('#bvList .bv-row.me .bv-av');if(row){row.className='bv-av'+(curFrame?' frame-'+curFrame:'');row.innerHTML=(v&&v.startsWith('data:')?'<img class="av-img" alt="" src="'+esc(v)+'">':'<span class="av-emoji">'+esc(v||'👤')+'</span>')+frameImg(curFrame)}}
function applyFrame(f){curFrame=f||null;try{f?localStorage.setItem('t4-frame',f):localStorage.removeItem('t4-frame')}catch(e){}['homeAvatar','pAvatar'].forEach(id=>{const el=$(id);if(el)el.className=el.className.replace(/\s*frame-\w+/g,'')+(f?' frame-'+f:'')});applyAvatar(localStorage.getItem('t4-avatar'));syncBoardAvatar()}
async function setAvatar(v){try{localStorage.setItem('t4-avatar',v)}catch(e){}applyAvatar(v);syncBoardAvatar();pendingAvatar=v;try{await api('/avatar',{avatar:v});if(pendingAvatar===v)pendingAvatar=null;syncBoardAvatar();if(!$('boardView').classList.contains('hidden'))await loadBoard()}catch(e){if(pendingAvatar===v)pendingAvatar=null;alert('頭像儲存失敗，其他玩家還看不到：'+e.message)}}
applyAvatar(localStorage.getItem('t4-avatar'));
$('avatarGrid').innerHTML=AVATARS.map(a=>'<button type="button" data-avatar="'+a+'">'+a+'</button>').join('');
$('avatarGrid').onclick=e=>{const b=e.target.closest('[data-avatar]');if(!b)return;setAvatar(b.dataset.avatar);$('avatarModal').classList.add('hidden')};
$('changeAvatar').onclick=()=>$('avatarModal').classList.remove('hidden');
$('avatarClose').onclick=()=>$('avatarModal').classList.add('hidden');
$('avatarModal').onclick=e=>{if(e.target.id==='avatarModal')$('avatarModal').classList.add('hidden')};
$('avatarUpload').onchange=e=>{const f=e.target.files[0];if(!f)return;const img=new Image();img.onload=()=>{const s=Math.min(img.width,img.height);let out='';for(const size of[160,128,96,80]){const c=document.createElement('canvas');c.width=c.height=size;c.getContext('2d').drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,size,size);for(const q of[.82,.68,.54,.4]){out=c.toDataURL('image/jpeg',q);if(out.length<=42000)break}if(out.length<=42000)break}setAvatar(out);$('avatarModal').classList.add('hidden');URL.revokeObjectURL(img.src)};img.onerror=()=>alert('圖片讀取失敗，請換一張');img.src=URL.createObjectURL(f);e.target.value=''};

// 公告與設定彈窗
const bindModal=(openId,modalId,closeId,onOpen)=>{$(openId).onclick=()=>{if(onOpen)onOpen();$(modalId).classList.remove('hidden')};$(closeId).onclick=()=>$(modalId).classList.add('hidden');$(modalId).onclick=e=>{if(e.target.id===modalId)$(modalId).classList.add('hidden')}};
bindModal('bellBtn','newsModal','newsClose',renderAnnouncements); // 鈴鐺公告列表：開啟時重繪未讀/過期狀態
bindModal('gearBtn','setModal','setClose',()=>{$('setBackup').textContent=localStorage.getItem('t4-backup')||'----';$('setName').value=localStorage.getItem('t4-name')||'';$('setMusic').checked=localStorage.getItem('t4-music')==='1';$('setSound').checked=localStorage.getItem('t4-sound')!=='0'});
$('setMusic').onchange=e=>{localStorage.setItem('t4-music',e.target.checked?'1':'0');e.target.checked?startMusic():stopMusic()};
$('setSound').onchange=e=>{localStorage.setItem('t4-sound',e.target.checked?'1':'0');if(e.target.checked)sfx.buy()};
$('setCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('setBackup').textContent);$('setCopy').textContent='已複製 ✓'}catch(e){alert('備用碼：'+$('setBackup').textContent)}};
$('setRename').onclick=async()=>{const n=$('setName').value.trim();if(!n)return alert('請先輸入名字');if(n===localStorage.getItem('t4-name'))return alert('這就是你現在的名字');
 try{const d=await api('/rename',{name:n});localStorage.setItem('t4-name',d.name);boardCache={};boardRows=[];refreshHome(true);loadBoard();alert('名字已改為「'+d.name+'」')}catch(e){alert(e.message)}};
$('feedbackSend').onclick=async()=>{const text=$('feedbackText').value.trim();if(!text)return alert('請先輸入反饋內容');if(text.length>2000)return alert('反饋最多 2000 字，請縮短後再送出');try{await api('/feedback',{text});$('feedbackText').value='';alert('已送出，謝謝你的反饋！')}catch(e){alert(e.message)}};
$('logoutBtn').onclick=()=>{[achHtmlKey(),achFetchKey(),achDirtyKey(),achNamesKey(),'t4-ach-html3','t4-token','t4-local-session','t4-backup','t4-name','t4-avatar','t4-frame','t4-cardbg','t4-namecolor','t4-fut-seed','t4-ach-unlocked','t4-bankrupt-pending','t4-bankrupt-shown','t4-daily-reward-pending','t4-rally-20261217-pending'].forEach(k=>localStorage.removeItem(k));applyAvatar(null);applyFrame(null);applyCardBg(null);fxResetExtras();fxRenderRebirth(null);$('setModal').classList.add('hidden');show('loginPage')}; // 登出清備用碼與個人資料，同裝置下一位玩家不能用殘留備用碼登回

// 排行榜 / 成就（僅切換中間內容，頂部標題與底部導覽保留）
let bvType='cash';
function switchHomeView(view){
 document.querySelectorAll('#homeNav button').forEach(b=>b.classList.toggle('on',b.dataset.view===view));
 document.querySelectorAll('#homePage .hm').forEach(el=>el.classList.toggle('hidden',view!=='home'));
 $('boardView').classList.toggle('hidden',view!=='board');
 $('achView').classList.toggle('hidden',view!=='ach');
 $('shopView').classList.toggle('hidden',view!=='shop');
 $('mapView').classList.toggle('hidden',view!=='map');
 if(view==='board')loadBoard();
 if(view==='ach')loadAch();
 if(view==='shop'){loadShop();if($('shopCoins')&&$('homeCoins'))$('shopCoins').textContent=$('homeCoins').textContent;refreshHome().then(()=>{if($('shopCoins')&&$('homeCoins'))$('shopCoins').textContent=$('homeCoins').textContent})}
 if(view==='map'&&window.T4Map)T4Map.open();
 if(view==='home'){refreshHome();fxRenderGuide()} // 回主頁重套引導卡/標題列互斥（.hm 切換會把兩者都顯示）
}
document.querySelectorAll('#homeNav button').forEach(b=>b.onclick=()=>switchHomeView(b.dataset.view));
const BV_META={cash:{col:'總資產',empty:'尚無紀錄'},weekly:{col:'本週獲利',empty:'本週還沒有人完成結算<br>去打一場，搶下第一名！'},swing:{col:'最佳單場獲利',empty:'還沒有人完成波段結算<br>去打一場，搶下第一名！'},day:{col:'當沖勝率',empty:'還沒有人打滿 10 場當沖<br>打滿 10 場才上榜，搶下第一名！'},futures:{col:'最佳單場獲利',empty:'期貨場尚未開放<br>尚無紀錄'},us:{col:'最佳單場獲利',empty:'還沒有人完成美股結算<br>去打一場，搶下第一名！'},land:{col:'持有地點',empty:'還沒有人持有地產<br>去地圖買下第一塊地！'}};
function renderBoardRows(rows){
 const bh=rows.map((r,i)=>{
  let val;
  if(bvType==='cash')val=fmt(r.cash);
  else if(bvType==='day')val=r.value==null?'-':(r.value*100).toFixed(1)+'%';
  else if(bvType==='land')val=r.value==null?'-':r.value+' 處';
  else val=r.value==null?'-':((r.value>=0?'+':'-')+fmt(Math.abs(r.value)));
  const sub=bvType==='cash'?'':bvType==='day'?((r.wins||0)+'勝/'+(r.plays||0)+'場・資產 '+fmt(r.cash)):bvType==='weekly'?('本週 '+(r.plays||0)+' 場・資產 '+fmt(r.cash)):('資產 '+fmt(r.cash));
  const avInner=r.avatar&&r.avatar.startsWith('data:')?'<span class="av-emoji">👤</span><img class="av-img" alt="" onerror="this.remove()" src="'+esc(r.avatar)+'">':'<span class="av-emoji">'+esc(r.avatar||'👤')+'</span>';
  return '<div class="bv-row'+(r.me?' me':'')+(r.cardBg?' cardbg-'+r.cardBg:'')+'" data-player="'+i+'" title="查看個人資訊與戰績"><div class="bv-rank">'+r.rank+'</div><div class="bv-av'+(r.avatarFrame?' frame-'+r.avatarFrame:'')+'">'+avInner+frameImg(r.avatarFrame)+'</div><div class="bv-name"><span class="bv-nm '+(r.nameColor||'')+'">'+esc(r.name)+(r.me?'（你）':'')+'</span><span class="bv-badges">'+(r.tier?'<span class="bv-tier rank '+tierCls(r.tier)+'">'+esc(r.tier)+'</span>':'')+'<span class="bv-title">'+esc(r.title||'韭菜之星')+'</span>'+(r.rebirth>0?'<span class="bv-title fx-rebirth-home">⟳'+r.rebirth+' '+esc(r.rebirthTitle||'')+'</span>':'')+'</span>'+(sub?'<small>'+sub+'</small>':'')+'</div><div class="bv-val">'+val+'</div></div>';
 }).join('');
 const bs=$('bvList').scrollTop;
 if($('bvList').dataset.hash!==bh){$('bvList').innerHTML=bh;$('bvList').dataset.hash=bh;$('bvList').scrollTop=bs}
}
async function loadBoard(){ensureAssets();
 document.querySelectorAll('#bvTabs button').forEach(b=>b.classList.toggle('on',b.dataset.bv===bvType));
 $('bvColVal').textContent=BV_META[bvType].col;
 const mem=boardCache[bvType];
 if(mem){boardRows=mem.rows;$('bvMeta').textContent=mem.meta;renderBoardRows(mem.rows);
  if(Date.now()-(mem.t||0)<60000)return} // 60 秒內快取直接顯示，切分頁不重複打後端
 else if(!$('bvList').querySelector('.bv-row'))$('bvList').innerHTML='<div class="bv-empty">載入中…</div>';
 try{const d=await api('/leaderboard?type='+bvType);
  if(pendingAvatar)d.rows.forEach(r=>{if(r.me)r.avatar=pendingAvatar});
  const meta='總人數 '+d.total;
  $('bvMeta').textContent=meta;boardRows=d.rows;boardCache[bvType]={rows:d.rows,meta,t:Date.now()};
  if(!d.rows.length){$('bvList').innerHTML='<div class="bv-empty">'+BV_META[bvType].empty+'</div>';$('bvList').dataset.hash='';return}
  renderBoardRows(d.rows);
 }catch(e){if(!mem&&!$('bvList').querySelector('.bv-row'))$('bvList').innerHTML='<div class="bv-empty">載入失敗：'+esc(e.message)+'</div>'}
}
$('bvList').onclick=e=>{const row=e.target.closest('[data-player]');if(!row)return;const r=boardRows[Number(row.dataset.player)];if(!r)return;
 ensureAssets();
 const box=$('playerCardBox');box.className='modalcard'+(r.cardBg?' cardbg-'+r.cardBg:'');
 const av=$('plAvatar');av.className='pavatar'+(r.avatarFrame?' frame-'+r.avatarFrame:'');
 av.innerHTML=(r.avatar&&r.avatar.startsWith('data:')?'<span class="av-emoji">👤</span><img class="av-img" alt="" onerror="this.remove()" src="'+esc(r.avatar)+'">':'<span class="av-emoji">'+esc(r.avatar||'👤')+'</span>')+frameImg(r.avatarFrame);
 $('plName').textContent=r.name;$('plName').className=r.nameColor||'';
 const wr=r.plays?Math.round((r.wins||0)/r.plays*100)+'%':'-';
 const cell=(k,v)=>'<div><span>'+k+'</span><b>'+v+'</b></div>';
 $('plDetail').innerHTML=cell('段位','<span class="rank '+tierCls(r.tier)+'">'+esc(r.tier||'-')+'</span>')+cell('稱號',esc(r.title||'-'))+cell('總資產',fmt(r.cash))+cell('最佳報酬',r.best==null?'-':(r.best>=0?'+':'')+(r.best*100).toFixed(1)+'%')+cell('場次',(r.plays||0)+' 場')+cell('勝率',wr)+cell('名次','第 '+r.rank+' 名')+cell('勝場',(r.wins||0)+' 場')+(r.rebirth>0?cell('轉生','⟳'+r.rebirth+' '+esc(r.rebirthTitle||'')):'');
 $('playerModal').classList.remove('hidden');loadRecords('plRecords',r.name)};
$('playerClose').onclick=()=>$('playerModal').classList.add('hidden');
$('playerModal').onclick=e=>{if(e.target.id==='playerModal')$('playerModal').classList.add('hidden')};
document.querySelectorAll('#bvTabs button').forEach(b=>b.onclick=()=>{bvType=b.dataset.bv;loadBoard()});
async function loadAch(force){
 const cachedA=localStorage.getItem(achHtmlKey()),cmetaA=cacheGet('achmeta');
 if(cachedA&&$('avList').innerHTML!==cachedA){const s=$('avList').scrollTop;$('avList').innerHTML=cachedA;$('avList').scrollTop=s}else if(!cachedA&&!$('avList').querySelector('.av-row'))$('avList').innerHTML='<div class="bv-empty">載入中…</div>';
 if(cmetaA){$('avMeta').textContent=cmetaA.meta;$('avBarFill').style.width=cmetaA.bar+'%';if($('pAch'))$('pAch').textContent=cmetaA.pach}
 const fetchedAt=Number(localStorage.getItem(achFetchKey())||0);
 if(!force&&cachedA&&!localStorage.getItem(achDirtyKey())&&Date.now()-fetchedAt<86400000){const meC=cacheGet('home');syncCoins(knownCoins!=null?knownCoins:(meC?meC.coins:null));return} // 成就清單走快取省讀取，但法人幣用最新餘額校正，不顯示舊快取
 try{const d=await api('/achievements');achPreviewMark(d.list.filter(a=>a.unlocked).map(a=>a.name));
  try{localStorage.setItem(achNamesKey(),JSON.stringify(d.list.filter(a=>a.unlocked).map(a=>a.name)));localStorage.setItem(achFetchKey(),String(Date.now()));localStorage.removeItem(achDirtyKey())}catch(e){}const prevU=Number(localStorage.getItem('t4-ach-unlocked')||-1);if(prevU>=0&&d.unlocked>prevU)sfx.ach();localStorage.setItem('t4-ach-unlocked',d.unlocked);
  if($('pAch'))$('pAch').textContent=d.unlocked+' / '+d.total;$('avMeta').textContent='已解鎖 '+d.unlocked+' / '+d.total+'・🪙 法人幣 '+(d.coins||0).toLocaleString();
  const bar=d.total?d.unlocked/d.total*100:0;$('avBarFill').style.width=bar+'%';cacheSet('achmeta',{meta:$('avMeta').textContent,bar,pach:d.unlocked+' / '+d.total,coins:d.coins||0});syncCoins(d.coins||0);
  const num=a=>a.fmtType==='cash'?fmt(a.cur)+' / '+fmt(a.target):a.fmtType==='pct'?('+'+(a.cur*100).toFixed(1)+'% / +'+(a.target*100).toFixed(0)+'%'):(Math.floor(a.cur)+' / '+a.target);
  const remainTxt=a=>a.hidden?'隱藏成就':a.remain>0?('還差 '+(a.fmtType==='cash'?fmt(a.remain):a.fmtType==='pct'?('+'+(a.remain*100).toFixed(1)+'%'):Math.ceil(a.remain))):(a.gateRemain>0?('已達標・還差 '+a.gateRemain+' 場結算'):'即將解鎖');
  const sel=d.list.find(a=>a.id===d.selectedTitle);
  if(sel){if($('pTitle'))$('pTitle').textContent=sel.title;if($('homeTitle'))$('homeTitle').textContent=sel.title}
  const ah=d.list.map(a=>{
   const pct=a.progress!=null?a.progress:(a.target?Math.min(100,a.cur/a.target*100):0);
   return '<div class="av-row rar-'+a.rarity+(a.unlocked?' unlocked':'')+'"'+(a.unlocked?' data-ach="'+a.id+'" title="點擊展示稱號"':'')+'><div class="av-icon">'+a.icon+'</div><div class="av-main"><b>'+esc(a.name)+'</b><span class="av-rar">'+a.rarity+'</span><span class="av-title">'+esc(a.title)+'</span><p>'+esc(a.cat)+'・'+esc(a.desc)+'・🪙'+a.coins.toLocaleString()+'</p><div class="av-prog"><i style="width:'+pct+'%"></i></div></div><div class="av-num">'+(a.unlocked?(a.id===d.selectedTitle?'展示中 ✓':'已解鎖 ✓<br>點選稱號'):(a.hidden?'???':num(a)+'<br>'+remainTxt(a)))+'</div></div>';
  }).join('');const as=$('avList').scrollTop;if($('avList').innerHTML!==ah){$('avList').innerHTML=ah;$('avList').scrollTop=as}
  idleWrite(achHtmlKey(),ah)
 }catch(e){if(!cachedA&&!$('avList').children.length)$('avList').innerHTML='<div class="bv-empty">載入失敗：'+esc(e.message)+'</div>'}
}
$('avList').onclick=e=>{const el=e.target.closest('[data-ach]');if(!el)return;
 /* 本機立即更新稱號展示，背景同步後端；不清空、不顯示載入中 */
 const tEl=el.querySelector('.av-title'),title=tEl?tEl.textContent:'';
 document.querySelectorAll('#avList [data-ach] .av-num').forEach(n=>{if(n.textContent.includes('展示中'))n.innerHTML='已解鎖 ✓<br>點選稱號'});
 const numEl=el.querySelector('.av-num');if(numEl)numEl.textContent='展示中 ✓';
 if(title){if($('pTitle'))$('pTitle').textContent=title;if($('homeTitle'))$('homeTitle').textContent=title}
 idleWrite(achHtmlKey(),$('avList').innerHTML)
 api('/achievements/title',{id:Number(el.dataset.ach)}).then(r=>{if(r&&r.title){if($('pTitle'))$('pTitle').textContent=r.title;if($('homeTitle'))$('homeTitle').textContent=r.title}}).catch(err=>{loadAch(true);alert(err.message)});};

/* 商店：個人頭像框/個人背景（法人幣，後端保存） */
const FRAME_DEFS=[['gold','黃金頭像框','👑','稀有','華麗金框・紅寶石鳳凰盾'],['diamond','鑽石頭像框','💎','史詩','冰藍鑽石框・鳳凰盾'],['titanium','鈦金頭像框','⬛','史詩','鈦金銀灰框・鳳凰盾'],['king','王者頭像框','🔥','傳說','紫金王者框・鳳凰盾'],['emerald','翡翠韭菜框','🌿','傳說','翡翠寶石與韭菜葉・金邊頭像框'],['flame','熾焰紅寶框','❤️‍🔥','傳說','熾焰紅寶・金焰頭像框'],['frost','冰霜水晶框','❄️','傳說','冰霜雪花與水晶・銀藍頭像框'],['shadow','暗影紫晶框','🔮','傳說','暗影紫晶・黑金頭像框']];
const BG_DEFS=[['bg_navy','深海金流','稀有','深海藍金流紋名片背景'],['bg_city','夜幕都會','史詩','都會夜景與 K 線名片背景'],['bg_bull','金牛狂潮','傳說','金牛奔騰・牛市狂潮名片背景'],['bg_taipei','信義之巔','傳說','台北101 夜景名片背景'],['bg_leek','韭菜逆襲','傳說','金綠 K 線衝天・韭菜逆襲名片背景'],['bg_crash','崩盤警報','傳說','紅色閃電崩盤・警報名片背景'],['bg_galaxy','星河盤勢','傳說','星河盤勢・紫藍 K 線名片背景'],['bg_harbor','港都金潮','傳說','港都夜景與金色浪潮名片背景'],['bg_winter1','雪夜星燈小鎮','限定','冬季限定背景・2027/1/31 23:59 下架，已買保留可用'],['bg_winter2','藍色教堂彩窗','限定','冬季限定背景・2027/1/31 23:59 下架，已買保留可用'],['bg_winter3','冰湖暮色','限定','冬季限定背景・2027/1/31 23:59 下架，已買保留可用'],['bg_winter4','窗邊黑貓','限定','冬季限定背景・2027/1/31 23:59 下架，已買保留可用'],['bg_winter5','藍調城市窗景','限定','冬季限定背景・2027/1/31 23:59 下架，已買保留可用'],['bg_winter6','湖畔煙火','限定','冬季限定背景・2027/1/31 23:59 下架，已買保留可用'],['bg_winter7','霧淞晨光','限定','冬季限定背景・2027/1/31 23:59 下架，已買保留可用'],['bg_winter8','燭光書房','限定','冬季限定背景・2027/1/31 23:59 下架，已買保留可用']];
const NAMECOLOR_DEFS=[['nc_gold','金色名字','稀有','名字顯示為金色'],['nc_ice','冰藍名字','稀有','名字顯示為冰藍色'],['nc_rose','玫瑰粉名字','稀有','名字顯示為玫瑰粉色'],['nc_violet','紫色名字','史詩','名字顯示為紫色'],['nc_rainbow','彩虹漸層名字','傳說','名字顯示為彩虹漸層']];
const WINTER_UNTIL='2027-01-31T23:59:59+08:00';
function applyBgVars(){if(window.T4_BGS)BG_DEFS.forEach(([id])=>{if(window.T4_BGS[id])document.documentElement.style.setProperty('--t4-'+id.replace('_','-'),'url('+window.T4_BGS[id]+')')})}
let assetsLoaded=false;function ensureAssets(){if(assetsLoaded)return;assetsLoaded=true;['frontend/frame-data.js?v=192','frontend/bg-data.js?v=192'].forEach(src=>{const sc=document.createElement('script');sc.src=src;sc.onload=()=>{applyBgVars();applyAvatar(localStorage.getItem('t4-avatar'));syncBoardAvatar();if(boardRows.length){$('bvList').dataset.hash='';renderBoardRows(boardRows)}if(!$('shopView').classList.contains('hidden'))renderShop()};document.head.appendChild(sc)})}
idle(ensureAssets);
let shopState={items:[],equipped:null,equippedBg:null,equippedNameColor:null,customTitle:null,coins:0};
let curNameColor=localStorage.getItem('t4-namecolor')||null;
function applyNameColor(nc,fromMe){if(nc&&!NAMECOLOR_DEFS.some(d=>d[0]===nc))nc=null;curNameColor=nc;
 try{nc?localStorage.setItem('t4-namecolor',nc):localStorage.removeItem('t4-namecolor')}catch(e){}
 const nm=localStorage.getItem('t4-name')||'';
 const hn=$('homeName');if(hn&&nm){const tier=hn.querySelector('.rank');hn.innerHTML='<span class="'+(nc||'')+'">'+esc(nm)+'</span>'+(tier?'・'+tier.outerHTML:'')}
 if($('pName')){$('pName').textContent=nm;$('pName').className=nc||''}
 boardRows.forEach(r=>{if(r.me)r.nameColor=nc});Object.values(boardCache).forEach(c=>c.rows&&c.rows.forEach(r=>{if(r.me)r.nameColor=nc}));
 if(boardRows.length&&$('bvList')){$('bvList').dataset.hash='';renderBoardRows(boardRows)}} // 名字顏色即時同步主頁/個人資料/排行榜自己的列
function applyCardBg(bg){if(bg&&!BG_DEFS.some(d=>d[0]===bg))bg=null;try{bg?localStorage.setItem('t4-cardbg',bg):localStorage.removeItem('t4-cardbg')}catch(e){}
 [$('playerCard'),document.querySelector('#pModal .modalcard')].forEach(el=>{if(el)el.className=el.className.replace(/\s*cardbg-\w+/g,'')+(bg?' cardbg-'+bg:'')});
 boardRows.forEach(r=>{if(r.me)r.cardBg=bg});Object.values(boardCache).forEach(c=>c.rows&&c.rows.forEach(r=>{if(r.me)r.cardBg=bg}));if(boardRows.length&&$('bvList')){$('bvList').dataset.hash='';renderBoardRows(boardRows)}} // 購買/換個人背景即時更新排行榜自己的列與玩家卡，不等下次抓榜
function shopBtn(it,eq,type,id){
 if(eq)return '<button data-shop="unequip" data-type="'+type+'" class="using">使用中</button>';
 if(it.owned)return '<button data-shop="equip" data-type="'+type+'" data-id="'+id+'">已擁有・裝上</button>';
 return '<button data-shop="buy" data-type="'+type+'" data-id="'+id+'">購買</button>';
}
function renderShop(){
 const frames=FRAME_DEFS.map(([id,name,icon,rar,desc])=>{
  const it=shopState.items.find(x=>x.id===id)||{price:0,owned:false};const eq=shopState.equipped===id;
  return '<div class="shop-row'+(eq?' on':'')+'" data-preview="frame:'+id+'"><div class="shop-av frame-'+id+'">'+frameImg(id)+'</div><div class="shop-main"><b>'+icon+' '+name+'</b><span class="shop-rar rar-'+rar+'">'+rar+'</span></div><div class="shop-right"><span class="shop-price">🪙 '+(it.price||0)+' 法人幣</span>'+shopBtn(it,eq,'frame',id)+'</div></div>';
 }).join('');
 const bgs=BG_DEFS.map(([id,name,rar,desc])=>{
  const it=shopState.items.find(x=>x.id===id)||{price:0,owned:false};const eq=shopState.equippedBg===id;
  const winter=id.startsWith('bg_winter'),expired=winter&&Date.now()>Date.parse(WINTER_UNTIL);
  if(expired&&!it.owned)return ''; // 冬季限定過期自動下架（已買保留顯示可用，後端同步擋購買）
  return '<div class="shop-row'+(eq?' on':'')+'" data-preview="bg:'+id+'"><div class="shop-bgprev cardbg-'+id+'"></div><div class="shop-main"><b>🎴 '+name+'</b><span class="shop-rar rar-'+rar+'">'+rar+'</span>'+(winter?'<small>❄️ 冬季限定・2027/1/31 23:59 下架</small>':'')+'</div><div class="shop-right"><span class="shop-price">🪙 '+(it.price||0)+' 法人幣</span>'+shopBtn(it,eq,'bg',id)+'</div></div>';
 }).join('');
 const ncs=NAMECOLOR_DEFS.map(([id,name,rar,desc])=>{
  const it=shopState.items.find(x=>x.id===id)||{price:0,owned:false};const eq=shopState.equippedNameColor===id;
  const myName=localStorage.getItem('t4-name')||'第四法人';
  return '<div class="shop-row'+(eq?' on':'')+'" data-preview="namecolor:'+id+'"><div class="shop-av nc-sample '+id+'">Aa</div><div class="shop-main"><b class="'+id+'">'+esc(myName)+'</b><span class="shop-rar rar-'+rar+'">'+rar+'</span><small>'+name+'・主頁/排行榜/個人資料同步</small></div><div class="shop-right"><span class="shop-price">🪙 '+(it.price||0)+' 法人幣</span>'+shopBtn(it,eq,'namecolor',id)+'</div></div>';
 }).join('');
 const tit=shopState.items.find(x=>x.id==='custom_title')||{price:0,owned:false};
 const titleRow='<div class="shop-row'+(shopState.customTitle?' on':'')+'"><div class="shop-av">🏷️</div><div class="shop-main"><b>自訂稱號</b><span class="shop-rar rar-稀有">稀有</span>'+(shopState.customTitle?'<small>目前：'+esc(shopState.customTitle)+'</small>':'')+'<small>購買一次僅限該稱號・換稱號需重新購買</small>'+'</div><div class="shop-right"><span class="shop-price">🪙 '+(tit.price||0)+' 法人幣</span><button data-shop="title">'+(shopState.customTitle?'換稱號':'購買')+'</button></div></div>';
 $('shopGrid').innerHTML='<div class="shop-sec">個人稱號</div>'+titleRow+'<div class="shop-sec">名字顏色</div>'+ncs+'<div class="shop-sec">個人頭像框</div>'+frames+'<div class="shop-sec">個人背景</div>'+bgs;
}
function shopPreview(kind,id){
 const def=(kind==='frame'?FRAME_DEFS:kind==='namecolor'?NAMECOLOR_DEFS:BG_DEFS).find(d=>d[0]===id);if(!def)return;
 const name=def[1],rar=kind==='frame'?def[3]:def[2],desc=kind==='frame'?def[4]:def[3];
 const it=shopState.items.find(x=>x.id===id)||{price:0,owned:false};
 const eq=kind==='frame'?shopState.equipped===id:kind==='namecolor'?shopState.equippedNameColor===id:shopState.equippedBg===id;
 const visual=kind==='frame'?'<div class="shop-pv-av">'+frameImg(id)+'</div>':kind==='namecolor'?'<div class="shop-pv-name '+id+'">'+esc(localStorage.getItem('t4-name')||'第四法人')+'</div>':'<div class="shop-pv-bg cardbg-'+id+'"></div>';
 $('shopPvBody').innerHTML=visual+'<h3>'+esc(name)+'</h3><span class="shop-rar rar-'+rar+'">'+rar+'</span><p>'+esc(desc)+'</p><p class="shop-price">🪙 '+(it.price||0)+' 法人幣'+(eq?'・使用中':it.owned?'・已擁有':'')+'</p>';
 $('shopPv').classList.remove('hidden');
}
async function loadShop(){ensureAssets();renderShop();try{const d=await api('/shop');shopState=d;syncCoins(d.coins||0);applyFrame(d.equipped||null);applyCardBg(d.equippedBg||null);applyNameColor(d.equippedNameColor||null);renderShop()}catch(e){}}
$('shopGrid').onclick=async e=>{
 const b=e.target.closest('[data-shop]');
 if(!b){const row=e.target.closest('[data-preview]');if(row){const [k,id]=row.dataset.preview.split(':');shopPreview(k,id)}return}
 b.disabled=true;
 try{
  if(b.dataset.shop==='title'){b.disabled=false;openTitleModal();return}
  else if(b.dataset.shop==='buy'){const it=shopState.items.find(x=>x.id===b.dataset.id);if(it&&(shopState.coins||0)<it.price){alert('法人幣不足');b.disabled=false;return}
   const d=await api('/shop/buy',{itemId:b.dataset.id});applyFrame(d.equipped||null);applyCardBg(d.equippedBg||null);applyNameColor(d.equippedNameColor||null);syncCoins(d.coins)}
  else if(b.dataset.shop==='equip'){const d=await api('/shop/equip',{itemId:b.dataset.id,type:b.dataset.type});applyFrame(d.equipped||null);applyCardBg(d.equippedBg||null);applyNameColor(d.equippedNameColor||null)}
  else{const d=await api('/shop/equip',{itemId:null,type:b.dataset.type});applyFrame(d.equipped||null);applyCardBg(d.equippedBg||null);applyNameColor(d.equippedNameColor||null)}
  await loadShop();
 }catch(err){alert(err.message);b.disabled=false}};
$('shopPvClose').onclick=()=>$('shopPv').classList.add('hidden');
$('shopPv').onclick=e=>{if(e.target.id==='shopPv')$('shopPv').classList.add('hidden')};
function openTitleModal(){$('titleInput').value=shopState.customTitle||'';$('titleErr').classList.add('hidden');$('titleConfirm').textContent=shopState.customTitle?'重新購買':'確認購買';$('titleModal').classList.remove('hidden');setTimeout(()=>$('titleInput').focus(),50)}
$('titleClose').onclick=()=>$('titleModal').classList.add('hidden');
$('titleModal').onclick=e=>{if(e.target.id==='titleModal')$('titleModal').classList.add('hidden')};
$('titleInput').onkeydown=e=>{if(e.key==='Enter')$('titleConfirm').click()};
$('titleConfirm').onclick=async()=>{const title=$('titleInput').value.trim();const err=$('titleErr');
 if(!title){err.textContent='請輸入稱號';err.classList.remove('hidden');return}
 if([...title].length>8){err.textContent='稱號限 8 字';err.classList.remove('hidden');return}
 if(title===shopState.customTitle){err.textContent='已是目前稱號，不需重新購買';err.classList.remove('hidden');return}
 const btn=$('titleConfirm');btn.disabled=true;btn.textContent='處理中…';
 try{const d=await api('/shop/buy',{itemId:'custom_title',title});
  shopState.customTitle=d.customTitle;syncCoins(d.coins);
  if($('homeTitle'))$('homeTitle').textContent=d.customTitle;
  if($('pTitle'))$('pTitle').textContent=d.customTitle;
  $('titleModal').classList.add('hidden');syncBoardAvatar();await loadShop();
 }catch(e2){err.textContent=e2.message||'購買失敗，請再試一次';err.classList.remove('hidden')}
 finally{btn.disabled=false;btn.textContent=shopState.customTitle?'重新購買':'確認購買'}};
applyCardBg(localStorage.getItem('t4-cardbg'));
applyFrame(curFrame);
/* 定期同步：每3分鐘/回前景/結算後（心跳計時器觸發），背景更新快取不閃爍；成就不在此同步（本機快取，結算時才同步） */
let syncing=false,syncQueuedForce=false,lastSyncAt=0;
async function syncAll(force){
 if(!localStorage.getItem('t4-token'))return;
 if(document.hidden){if(force)syncQueuedForce=true;return} // 背景時排隊，回前景補同步
 if(syncing){if(force)syncQueuedForce=true;return} // 同步中收到強制校正不丟棄，完成後再跑一次
 if(!force&&!syncQueuedForce&&Date.now()-lastSyncAt<120000)return; // 心跳同步節流 2 分鐘；結算/回前景/異動後 force 立即同步
 const runForce=!!(force||syncQueuedForce);syncQueuedForce=false;
 syncing=true;lastSyncAt=Date.now();
 const jobs=[refreshHome(runForce)];
 if(!$('boardView').classList.contains('hidden'))jobs.push(loadBoard()); // 不在排行榜頁不抓排行榜
 try{await Promise.allSettled(jobs)}finally{syncing=false}
 if(syncQueuedForce)return syncAll(true)}

/* 音樂/音效（設定開關控制；音樂首次互動後才載入播放） */
if(!localStorage.getItem('t4-music-default-off')){localStorage.setItem('t4-music','0');localStorage.setItem('t4-music-default-off','1')}
const musicOn=()=>localStorage.getItem('t4-music')==='1';
const soundOn=()=>localStorage.getItem('t4-sound')!=='0';
let bgm=null,actx=null;
function startMusic(){if(!musicOn())return;
 if(!bgm){const s=document.createElement('script');s.src='frontend/music-data.js?v=86';s.onload=()=>{bgm=new Audio(window.T4_MUSIC);bgm.loop=true;bgm.volume=.35;if(musicOn())bgm.play().catch(()=>{})};document.head.appendChild(s);bgm='loading';return}
 if(bgm!=='loading')bgm.play().catch(()=>{})}
function stopMusic(){if(bgm&&bgm!=='loading')bgm.pause()}
addEventListener('pointerdown',()=>setTimeout(()=>idle(startMusic),900),{once:true});
function unlockAudio(){try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();if(actx.state!=='running'){const b=actx.createBuffer(1,1,22050),src=actx.createBufferSource();src.buffer=b;src.connect(actx.destination);src.start(0);actx.resume()}}catch(e){}}
addEventListener('pointerdown',unlockAudio,true);addEventListener('touchend',unlockAudio,true);
function beep(freq,dur=.12,delay=0,type='sine',vol=.2){if(!soundOn())return;
 try{unlockAudio();const play=()=>{const o=actx.createOscillator(),g=actx.createGain(),t=actx.currentTime+delay;
 o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
 o.connect(g).connect(actx.destination);o.start(t);o.stop(t+dur)};
 if(actx.state==='running')play();else actx.resume().then(play).catch(()=>{})}catch(e){}}
const sfx={
 click:()=>beep(880,.06,0,'triangle',.12),
 buy:()=>{beep(1568,.18);beep(2093,.22,.09)},
 sell:()=>{beep(1175,.18);beep(880,.22,.09)},
 settle:win=>{[523,659,784,win?1047:392].forEach((f,i)=>beep(f,.25,i*.13,'triangle',.14))},
 ach:()=>{[784,988,1175,1568].forEach((f,i)=>beep(f,.22,i*.1,'sine',.14))}
};
document.addEventListener('click',e=>{if(e.target.closest('button'))sfx.click()});

const MODE_TW={swing:'波段',day:'當沖',futures:'期貨',us:'美股',crypto:'虛擬幣',challenge:'挑戰',daily:'每日'};
async function loadRecords(elId,name){const el=$(elId);if(!el)return;el.textContent='載入中…';
 try{const d=await api('/records'+(name?'?name='+encodeURIComponent(name):''));
  el.innerHTML=d.records.length?d.records.map(r=>{const dt=new Date(r.date.replace(' ','T')+'Z');const ds=isNaN(dt)?r.date.slice(5,10):(dt.getMonth()+1)+'/'+dt.getDate();
   const pf=r.profit==null?'-':(r.profit>=0?'+':'-')+fmt(Math.abs(r.profit));const rt=r.ret==null?'':(r.ret>=0?'+':'')+(r.ret*100).toFixed(1)+'%';
   const sn=String(r.stockName||r.stockId||MODE_TW[r.mode]||r.mode||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
   return '<div class="recrow"><span class="recdate">'+ds+'</span><span class="recstock">'+sn+'</span><b class="recprofit '+(r.profit>0?'up':r.profit<0?'down':'')+'">'+pf+'</b><span class="ecret '+(r.ret>0?'up':r.ret<0?'down':'')+'">'+rt+'</span></div>'}).join(''):'尚無戰績';
 }catch(e){el.textContent='載入失敗'}}

/* ===== v200 五項新功能：每日挑戰／轉生／每日任務／分享戰績／新手引導（fx 命名空間） =====
 daily/tasks/guide 只在進主頁查一次：fxExtrasKey 以台北日期＋玩家名鎖定，不進 3 分鐘同步輪詢；
 結算回主頁時 fxInvalidateExtras 作廢鎖定，任務進度與每日成績才更新；失敗才允許下次 refreshHome 重試。 */
let fxExtrasKey='',fxDaily=null,fxTasks=null,fxGuide=null,fxPendingReward=null,fxLastSettle=null,fxRebirthArmed=false;
const fxRate=r=>(r>=0?'+':'')+(r*100).toFixed(2)+'%';
const fxProfit=p=>(p>0?'+':'')+fmt(p);
function fxInvalidateExtras(){fxExtrasKey=''}
function fxResetExtras(){fxExtrasKey='';fxDaily=null;fxTasks=null;fxGuide=null;fxPendingReward=null;fxRenderDailyCard();fxRenderTasks();fxRenderGuide()}
async function apiFull(path,body){ // 同 api() 但回傳狀態碼與完整 body：/daily/start 409 含 mine 成績，api() 只丟 error 字串拿不到
 const t=localStorage.getItem('t4-token');
 const r=await fetch(API+path,{method:body?"POST":"GET",cache:'no-store',headers:{"Content-Type":"application/json",...(t?{Authorization:"Bearer "+t}:{})},body:body?JSON.stringify(body):undefined});
 const d=await r.json().catch(()=>({ok:false,error:"連線失敗"}));
 return{status:r.status,data:d}}
function loadHomeExtras(){
 const name=localStorage.getItem('t4-name')||'';if(!name||!localStorage.getItem('t4-token'))return;
 const key=taipeiDateKey()+'|'+name;if(fxExtrasKey===key)return;fxExtrasKey=key;
 Promise.allSettled([api('/daily'),api('/tasks'),api('/guide')]).then(([d,t,g])=>{
  if(fxExtrasKey!==key)return; // 期間已登出/換帳號，舊回應不覆蓋
  let ok=true;
  if(d.status==='fulfilled'){fxDaily=d.value;fxPendingReward=d.value.pendingReward||null;fxRenderDailyCard();fxRenderDailyModal();if(fxPendingReward)setTimeout(maybeShowNextNotice,700)}
  else ok=false;
  if(t.status==='fulfilled'){fxTasks=t.value;fxRenderTasks()}else ok=false;
  if(g.status==='fulfilled'){fxGuide=g.value;fxRenderGuide()}else ok=false;
  if(!ok)fxExtrasKey=''; // 部分失敗才允許下次 refreshHome 重試，成功後同日不再查
 }).catch(()=>{fxExtrasKey=''});
}
/* --- 每日挑戰 --- */
function fxDailyStatus(){const m=fxDaily&&fxDaily.mine;
 if(!fxDaily)return'載入中…';
 if(!m)return'未挑戰・點我開始';
 if(m.state==='settled')return'已完成 '+fxRate(m.returnRate||0)+(m.rank?'・第 '+m.rank+' 名':'');
 return'進行中・點我繼續'}
function fxRenderDailyCard(){const el=$('fxDailyStock');if(!el)return;
 el.textContent=fxDaily&&fxDaily.stock?fxDaily.stock.name+' '+fxDaily.stock.id:'今日股票載入中…';
 $('fxDailyStatus').textContent=fxDailyStatus();
 $('fxDailyPart').textContent=fxDaily?((fxDaily.participants||0)+'人完成'):'';
 $('fxDailyCard').classList.toggle('fx-done',!!(fxDaily&&fxDaily.mine&&fxDaily.mine.state==='settled'))}
function fxRenderDailyModal(){if(!$('fxDailyBoard'))return;const d=fxDaily;
 $('fxDailySub').textContent=d&&d.stock?('今日股票：'+d.stock.name+' '+d.stock.id):'載入中…';
 const board=(d&&d.board)||[];
 $('fxDailyBoard').innerHTML=board.length?board.map(r=>'<div class="fx-board-row'+(r.me?' me':'')+'"><span class="fx-board-rank">'+r.rank+'</span><span class="fx-board-name">'+esc(r.name)+(r.me?'（你）':'')+'</span><b class="'+(r.returnRate>=0?'up':'down')+'">'+fxRate(r.returnRate)+'</b></div>').join(''):'<p class="fx-empty">今天還沒有人完成，搶第一名！</p>';
 const m=d&&d.mine,btn=$('fxDailyStart');
 if(m&&m.state==='settled'){btn.disabled=true;btn.textContent='今日已完成 '+fxRate(m.returnRate||0)+(m.rank?'・第 '+m.rank+' 名':'')}
 else{btn.disabled=false;btn.textContent=m?'繼續挑戰':'開始挑戰'}
 const pr=$('fxDailyPending');
 if(fxPendingReward){pr.classList.remove('hidden');$('fxDailyPendingText').textContent='昨日第 '+fxPendingReward.rank+' 名獎勵 🪙 '+fxPendingReward.coins+' 待領取'}
 else pr.classList.add('hidden')}
async function fxStartDaily(){ // 比照 challenge 固定資金流程：後端給 seed 與 1,000 萬，本機交易、結算走既有 /session/finish
 if(entryLoadingActive)return;
 $('fxDailyModal').classList.add('hidden');entryLoadingStart('daily');show('tradePage');
 try{
  if(pendingClose)await pendingClose;
  const pc0=localStorage.getItem('t4-pending-close');
  if(pc0){try{await api("/session/close",{sessionId:pc0});localStorage.removeItem('t4-pending-close')}catch(e){}} // 已看過結算但關閉失敗時先重試關閉，避免被舊場次擋下
  const{status,data:d}=await apiFull('/daily/start',{});
  if(status===409&&d.mine){entryLoadingFail();show('homePage');
   if(fxDaily)fxDaily.mine=d.mine;fxRenderDailyCard();fxRenderDailyModal();$('fxDailyModal').classList.remove('hidden');
   toast('今日每日挑戰已完成，明天再來');return}
  if(!d.ok)throw new Error(d.error||'連線失敗');
  if(d.resumed&&(!d.session||d.session.mode!=='daily')){entryLoadingFail();show('homePage');
   toast('你有進行中的場次，先結算完再來每日挑戰');return} // resumed 非 daily＝其他模式場次未處理，不默默把人丟進別的場
  S=localFromView(d,storedLocal(d.session.id));S.pendingSync=false;
  show('tradePage');setPctQty(50);renderTrade();await entryLoadingDone();
  if(d.resumed)toast('已回到今日每日挑戰');
 }catch(e){entryLoadingFail();show('homePage');toast('⚠️ '+e.message)}
}
function fxPendingDismissed(){try{return!!fxPendingReward&&localStorage.getItem('t4-fx-daily-reward-dismissed')===(localStorage.getItem('t4-name')+'|'+fxPendingReward.day)}catch(e){return false}}
function maybeShowDailyChallengeReward(){ // 接進 maybeShowNextNotice 佇列，與既有彈窗不互相覆蓋
 if(!fxPendingReward||fxPendingDismissed())return false;
 if($('homePage').classList.contains('hidden'))return false;
 if(['bankruptModal','dailyRewardModal','rallyRewardModal','tenghuiRewardModal','threadsShareRewardModal','engineUpdateModal','shareThreadsModal','fxDailyRewardModal','fxDailyModal','fxRebirthModal','rebirthUpdateModal'].some(id=>$(id)&&!$(id).classList.contains('hidden')))return false;
 $('fxDailyRewardText').textContent='昨日每日挑戰第 '+fxPendingReward.rank+' 名（'+fxRate(fxPendingReward.returnRate||0)+'）';
 $('fxDailyRewardCoins').textContent='🪙 法人幣 +'+fxPendingReward.coins;
 $('fxDailyRewardModal').classList.remove('hidden');return true}
async function fxClaimDailyReward(btn){
 if(btn)btn.disabled=true;
 try{const d=await api('/daily/reward/claim',{});
  syncCoins(d.balance);fxPendingReward=null;
  $('fxDailyRewardModal').classList.add('hidden');fxRenderDailyModal();
  toast(d.claimed?'🪙 已領取昨日獎勵 +'+d.coins+' 法人幣':'昨日獎勵已領過了');
  maybeShowNextNotice();
 }catch(e){toast('⚠️ '+e.message);if(btn)btn.disabled=false}}
function fxCloseDailyReward(){ // 先不領：今日不再自動跳，改由每日挑戰彈窗內的領取列領
 try{if(fxPendingReward)localStorage.setItem('t4-fx-daily-reward-dismissed',localStorage.getItem('t4-name')+'|'+fxPendingReward.day)}catch(e){}
 $('fxDailyRewardModal').classList.add('hidden');maybeShowNextNotice()}
/* --- 轉生 --- */
function fxRenderRebirth(me){ // renderHome 呼叫；門檻用字面值，避免 script 尾端 const 尚未執行時的 TDZ
 const n=(me&&me.rebirthCount)||0,title=(me&&me.rebirthTitle)||null,cash=(me&&me.cash)||0;
 const badge=$('homeRebirth');
 if(badge){badge.textContent=n>0?('⟳'+n+' '+(title||'')):'';badge.classList.toggle('hidden',n<=0)}
 if(!$('fxRebirthInfo'))return;
 $('fxRebirthInfo').textContent=n>0?('已轉生 '+n+' 次・'+(title||'')):'尚未轉生';
 $('fxRebirthCash').textContent='現金 '+fmt(cash)+' / 1 兆';
 $('fxRebirthBarFill').style.width=Math.min(100,cash/1000000000000*100)+'%';
 const btn=$('fxRebirthBtn');btn.disabled=cash<1000000000000;
 btn.textContent=cash<1000000000000?'現金達 1 兆才能轉生':'⟳ 轉生（現金重置回 100 萬）'}
function fxOpenRebirth(){fxRebirthArmed=false;const b=$('fxRebirthConfirm');b.disabled=false;b.textContent='確認轉生';$('fxRebirthErr').classList.add('hidden');$('fxRebirthModal').classList.remove('hidden')}
async function fxDoRebirth(){
 const btn=$('fxRebirthConfirm');
 if(!fxRebirthArmed){fxRebirthArmed=true;btn.textContent='再按一次，真的轉生';return} // 雙重確認：第一下武裝、第二下才送出
 btn.disabled=true;btn.textContent='轉生中…';
 try{const d=await api('/rebirth',{});
  const me=cacheGet('home')||{};me.cash=d.cash;me.coins=d.coins;me.rebirthCount=d.rebirthCount;me.rebirthTitle=d.title;
  me.totalAssets=d.cash+(me.landValue||0);noteHomeDataUpdated();cacheSet('home',me);renderHome(me);syncCoins(d.coins);
  boardCache={};boardRows=[]; // 排行榜標記與資產榜重抓，不顯示轉生前快取
  $('fxRebirthModal').classList.add('hidden');$('pModal').classList.add('hidden');
  toast('⟳ 轉生成功！稱號「'+d.title+'」，現金重置回 100 萬');
  refreshHome(true);
 }catch(e){const err=$('fxRebirthErr');err.textContent=e.message;err.classList.remove('hidden');
  fxRebirthArmed=false;btn.disabled=false;btn.textContent='確認轉生'}}
/* --- 每日任務 --- */
function fxRenderTasks(){const box=$('fxTaskList');if(!box)return;
 if(!fxTasks){box.innerHTML='<p class="fx-empty">載入中…</p>';return}
 box.innerHTML=fxTasks.tasks.map(t=>{
  const pct=t.target?Math.min(100,t.progress/t.target*100):0;
  const btn=t.claimed?'<span class="fx-claimed">✓</span>':t.done?'<button type="button" class="fx-claim" data-task="'+esc(t.id)+'">領'+t.reward+'</button>':'<span class="fx-prog-num">'+t.progress+'/'+t.target+'</span>';
  return '<div class="fx-task-row"><span class="fx-task-name" title="'+esc(t.name)+'">'+esc(t.name)+'</span><span class="fx-bar"><i style="width:'+pct+'%"></i></span>'+btn+'</div>'}).join('');
 const all=$('fxTaskAll');
 if(fxTasks.allClaimed){all.disabled=true;all.textContent='全完成 ✓'}
 else if(fxTasks.allDone){all.disabled=false;all.textContent='領全完成 +'+fxTasks.allReward}
 else{all.disabled=true;all.textContent='全完成 +'+fxTasks.allReward}}
async function fxClaimTask(taskId,btn){
 if(btn)btn.disabled=true;
 try{const d=await api('/tasks/claim',{taskId});syncCoins(d.balance);
  if(fxTasks){if(taskId==='all')fxTasks.allClaimed=true;else{const t=fxTasks.tasks.find(x=>x.id===taskId);if(t)t.claimed=true}}
  fxRenderTasks();toast(d.claimed?'🪙 任務獎勵 +'+d.coins+' 法人幣':'這個獎勵已領過了');
 }catch(e){toast('⚠️ '+e.message);fxRenderTasks()}}
/* --- 新手引導 --- */
function fxRenderGuide(){const box=$('fxGuide');if(!box)return;
 const mt=document.querySelector('#homePage .modetitle');
 const homeActive=$('boardView').classList.contains('hidden')&&$('shopView').classList.contains('hidden')&&$('achView').classList.contains('hidden')&&$('mapView').classList.contains('hidden');
 if(!fxGuide){box.classList.add('hidden');if(mt&&homeActive)mt.classList.remove('hidden');return}
 const allClaimed=fxGuide.allClaimed&&fxGuide.modes.every(m=>m.claimed);
 box.classList.toggle('hidden',allClaimed);
 if(mt&&homeActive)mt.classList.toggle('hidden',!allClaimed); // 引導未領完時暫代「選擇交易模式」標題列省高度，領完恢復
 if(allClaimed)return; // 全部領完卡片消失，空間還給模式格
 $('fxGuideChips').innerHTML=fxGuide.modes.map(m=>{
  if(m.claimed)return '<span class="fx-chip done">'+esc(m.name)+' ✓</span>';
  if(m.done)return '<button type="button" class="fx-chip claim" data-guide="'+esc(m.mode)+'">'+esc(m.name)+' 領'+m.reward+'</button>';
  return '<span class="fx-chip">'+esc(m.name)+'</span>'}).join('')
  +(fxGuide.allClaimed?'<span class="fx-chip done">全完成 ✓</span>':fxGuide.allDone?'<button type="button" class="fx-chip claim" data-guide="all">全完成領'+fxGuide.allReward+'</button>':'<span class="fx-chip">全完成 +'+fxGuide.allReward+'</span>')}
async function fxClaimGuide(mode,btn){
 if(btn)btn.disabled=true;
 try{const d=await api('/guide/claim',{mode});syncCoins(d.balance);
  if(fxGuide){if(mode==='all')fxGuide.allClaimed=true;else{const m=fxGuide.modes.find(x=>x.mode===mode);if(m)m.claimed=true}}
  fxRenderGuide();toast(d.claimed?'🪙 引導獎勵 +'+d.coins+' 法人幣':'這個獎勵已領過了');
 }catch(e){toast('⚠️ '+e.message);fxRenderGuide()}}
/* --- 結算分享卡 --- */
function fxCaptureSettle(r){ // showSettle 呼叫：本機 result 無 mode/stockName，從 S 補；後端 result 欄位齊全直接用
 const mode=r.mode||(S&&S.mode)||null;
 fxLastSettle={...r,mode,stockName:r.stockName||(S&&S.stock&&S.stock.name)||null,stockId:r.stockId||(S&&S.stock&&S.stock.id)||null,playerName:r.playerName||localStorage.getItem('t4-name')||''};
 $('stSub').textContent=fxLastSettle.playerName+(mode==='daily'?'・每日挑戰':mode==='challenge'?'・段位挑戰賽':'')}
/*FX-SHARE-START*/
function fxShareSpec(r){const modeNames={swing:'波段交易場',day:'當沖交易場',futures:'期貨交易場',us:'美股專區',crypto:'虛擬幣交易場',challenge:'段位挑戰賽',daily:'每日挑戰'};
 const rate=r.returnRate||0,profit=r.profit||0;
 return{w:1080,h:1350,game:'《第四法人》',url:'https://xiaojuji0112.github.io/THE-4TH-INSTITUTION/',
  player:r.playerName||'第四法人',mode:modeNames[r.mode]||'交易場',
  stock:(r.stockName||'')+(r.stockId?' '+r.stockId:''),
  rateText:(rate>=0?'+':'')+(rate*100).toFixed(2)+'%',
  profitText:(profit>0?'+':'')+fmt(profit),
  cashText:fmt(r.initialCash||0)+' → '+fmt(r.finalCash||0),
  color:profit>=0?'#ff5a5a':'#2ecc71',motto:r.motto||''}}
function fxDrawShare(ctx,s){ // 1080x1350（4:5，Threads/IG 直式貼文尺寸）；只用 spec 欄位，方便本機抽出驗證
 const g=ctx.createLinearGradient(0,0,0,s.h);g.addColorStop(0,'#0d1426');g.addColorStop(1,'#0a0f1c');
 ctx.fillStyle=g;ctx.fillRect(0,0,s.w,s.h);
 ctx.strokeStyle='#f5c542';ctx.lineWidth=6;ctx.strokeRect(36,36,s.w-72,s.h-72);
 ctx.textAlign='center';
 const fit=(text,maxW,size,weight)=>{let z=size;ctx.font=weight+' '+z+'px "Microsoft JhengHei","微軟正黑體",sans-serif';
  while(ctx.measureText(text).width>maxW&&z>36){z-=8;ctx.font=weight+' '+z+'px "Microsoft JhengHei","微軟正黑體",sans-serif'}return z};
 ctx.fillStyle='#f5c542';fit(s.game,920,84,'900');ctx.fillText(s.game,s.w/2,190);
 ctx.fillStyle='#8fa0c2';fit(s.mode+(s.stock?'・'+s.stock:''),920,40,'700');ctx.fillText(s.mode+(s.stock?'・'+s.stock:''),s.w/2,270);
 ctx.fillStyle='#ffffff';fit(s.player,920,64,'900');ctx.fillText(s.player,s.w/2,380);
 ctx.fillStyle='#8fa0c2';ctx.font='700 38px "Microsoft JhengHei","微軟正黑體",sans-serif';ctx.fillText('本場報酬率',s.w/2,500);
 ctx.fillStyle=s.color;fit(s.rateText,920,170,'900');ctx.fillText(s.rateText,s.w/2,660);
 fit(s.profitText,920,76,'900');ctx.fillText(s.profitText,s.w/2,780);
 ctx.fillStyle='#c7d2ea';fit(s.cashText,920,42,'700');ctx.fillText(s.cashText,s.w/2,870);
 ctx.fillStyle='#f5c542';ctx.font='700 40px "Microsoft JhengHei","微軟正黑體",sans-serif';
 const lines=[];let line='';
 for(const ch of s.motto){if(line&&ctx.measureText(line+ch).width>880){lines.push(line);line=ch}else line+=ch}
 if(line)lines.push(line);
 lines.slice(0,3).forEach((l,i)=>ctx.fillText(l,s.w/2,990+i*58));
 ctx.fillStyle='#8fa0c2';ctx.font='700 34px "Microsoft JhengHei","微軟正黑體",sans-serif';
 ctx.fillText('三大法人決定方向，第四法人決定命運',s.w/2,1210);
 ctx.fillStyle='#7aa2ff';ctx.font='700 32px sans-serif';ctx.fillText(s.url,s.w/2,1270);
 return s}
/*FX-SHARE-END*/
let fxShareBlob=null,fxShareUrl=null,fxShareSpecCache=null;
function fxDownloadShare(){if(!fxShareBlob)return toast('戰績圖尚未產生');
 const url=URL.createObjectURL(fxShareBlob);const a=document.createElement('a');a.href=url;a.download='第四法人戰績.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
 toast('戰績圖已下載')}
async function fxShareResult(){
 const r=fxLastSettle;if(!r)return toast('沒有結算資料可分享');
 const btn=$('shareResult');btn.disabled=true;btn.textContent='產生戰績圖中…';
 try{
  const spec=fxShareSpec({...r,motto:($('stMotto').textContent||'').replace(/^「|」$/g,'')});
  const cv=document.createElement('canvas');cv.width=spec.w;cv.height=spec.h;
  fxDrawShare(cv.getContext('2d'),spec);
  const blob=await new Promise(res=>cv.toBlob?cv.toBlob(res,'image/png'):res(null));
  if(!blob)throw new Error('產圖失敗');
  fxShareBlob=blob;fxShareSpecCache=spec;
  if(fxShareUrl)URL.revokeObjectURL(fxShareUrl);
  fxShareUrl=URL.createObjectURL(blob);$('fxShareImg').src=fxShareUrl;
  $('fxShareModal').classList.remove('hidden'); // 先給預覽，點擊一定有可見回饋
 }catch(e){toast('⚠️ 戰績圖產生失敗：'+e.message)}
 finally{btn.disabled=false;btn.textContent='📤 分享戰績'}}
async function fxDoShare(){
 if(!fxShareBlob)return toast('戰績圖尚未產生');
 const file=new File([fxShareBlob],'第四法人戰績.png',{type:'image/png'});
 if(navigator.canShare&&navigator.canShare({files:[file]})){
  try{await navigator.share({files:[file],title:'《第四法人》戰績',text:fxShareSpecCache.player+' '+fxShareSpecCache.mode+' 報酬率 '+fxShareSpecCache.rateText+' '+fxShareSpecCache.url});toast('已開啟分享');return}
  catch(e){if(e&&e.name==='AbortError'){toast('已取消分享，可改下載圖片');return}} // 取消不強迫下載，其餘失敗 fallback 下載
 }
 fxDownloadShare()} // 不支援 Web Share（如桌面瀏覽器）直接下載並提示
/* --- fx 接線 --- */
$('fxDailyCard').onclick=()=>{fxRenderDailyModal();$('fxDailyModal').classList.remove('hidden');if(!fxDaily)loadHomeExtras()};
$('fxDailyClose').onclick=()=>$('fxDailyModal').classList.add('hidden');
$('fxDailyModal').onclick=e=>{if(e.target.id==='fxDailyModal')$('fxDailyModal').classList.add('hidden')};
$('fxDailyStart').onclick=fxStartDaily;
$('fxDailyPendingBtn').onclick=e=>fxClaimDailyReward(e.currentTarget);
$('fxDailyRewardClaim').onclick=e=>fxClaimDailyReward(e.currentTarget);
$('fxDailyRewardClose').onclick=fxCloseDailyReward;
$('fxDailyRewardModal').onclick=e=>{if(e.target.id==='fxDailyRewardModal')fxCloseDailyReward()};
$('fxRebirthBtn').onclick=fxOpenRebirth;
$('fxRebirthCancel').onclick=()=>$('fxRebirthModal').classList.add('hidden');
$('fxRebirthConfirm').onclick=fxDoRebirth;
$('fxRebirthModal').onclick=e=>{if(e.target.id==='fxRebirthModal')$('fxRebirthModal').classList.add('hidden')};
$('fxTaskList').onclick=e=>{const b=e.target.closest('[data-task]');if(b)fxClaimTask(b.dataset.task,b)};
$('fxTaskAll').onclick=e=>fxClaimTask('all',e.currentTarget);
$('fxGuideChips').onclick=e=>{const b=e.target.closest('[data-guide]');if(b)fxClaimGuide(b.dataset.guide,b)};
$('shareResult').onclick=fxShareResult;
$('fxShareClose').onclick=()=>$('fxShareModal').classList.add('hidden');
$('fxShareModal').onclick=e=>{if(e.target.id==='fxShareModal')$('fxShareModal').classList.add('hidden')};
$('fxShareDo').onclick=fxDoShare;
$('fxShareDl').onclick=fxDownloadShare;
