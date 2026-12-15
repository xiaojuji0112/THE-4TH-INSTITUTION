// 第四法人共用引擎：前端本機即時交易與後端結算重算驗證共用同一邏輯（原創實作）
// 後端部署時 deploy.py 將本檔拼接在 worker.js 之前，確保前後端完全一致。
const EVENTS=[["法說會報喜，營收創高",.06],["外資大舉買超",.05],["投信連續加碼",.04],["新產品訂單爆發",.08],["財報優於預期",.07],["獲得大客戶長約",.06],["股利政策優於預期",.04],["產業景氣轉強",.05],["併購題材發酵",.07],["庫藏股實施",.05],["法人調升目標價",.04],["新廠投產順利",.05],["訂單能見度提升",.04],["市場資金回流",.03],["技術突破利多",.09],["財報不如預期",-.07],["外資大舉賣超",-.05],["投信調節持股",-.04],["訂單遞延",-.06],["毛利率下滑",-.06],["法人調降評等",-.05],["產業景氣轉弱",-.05],["大客戶砍單",-.08],["匯損衝擊獲利",-.04],["原物料成本上漲",-.04],["監管調查消息",-.07],["高層人事異動",-.03],["市場避險情緒升溫",-.04],["競爭對手降價搶單",-.05],["供應鏈中斷",-.09]];
const WARM=45,TOTAL=165,FEE=0.001425,TAX=0.003;
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Content-Type,Authorization","Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const err=(m,s=400)=>J({ok:false,error:m},s);
async function sha(s){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
function rng(seed){let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function tick(p){return p<10?.01:p<50?.05:p<100?.1:p<500?.5:p<1000?1:5}
const roundTick=p=>{const t=tick(p);return Math.max(t,Math.round(p/t)*t)};
function genBars(stock,seed){
 const r=rng(seed),lim=stock.emerging?0.5:0.10;let price=(stock.base_price??stock.basePrice)*(0.85+r()*0.3),trend=(r()-0.48)*0.004,vol=0.012+r()*0.02;const bars=[];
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
function applyTrade(st,side,qty,price){
 if(side!=="buy"&&side!=="sell")throw new Error("交易方向錯誤");
 if(!Number.isSafeInteger(qty)||qty<=0||qty>1e9)throw new Error("股數異常，已拒絕");
 if(!(price>0))throw new Error("價格異常");
 const amount=Math.round(price*qty),fee=Math.max(20,Math.round(amount*FEE));
 let cash=st.cash,held=st.qty,avgCost=st.avgCost,pnl=0,tax=0;
 if(side==="buy"){
  if(amount+fee>cash)throw new Error("可用資金不足");
  avgCost=(avgCost*held+amount+fee)/(held+qty);held+=qty;cash-=amount+fee;
 }else{
  if(qty>held)throw new Error("賣出股數超過持有數量");
  tax=Math.round(amount*TAX);pnl=amount-fee-tax-Math.round(avgCost*qty);
  cash+=amount-fee-tax;held-=qty;if(!held)avgCost=0;
 }
 return {cash,qty:held,avgCost,filled:{side,qty,price,amount,fee,tax,pnl}};
}
// 整場重算：以種子重生行情，逐筆以該根收盤價重算費用/損益，最後強制賣出剩餘持倉
function replaySession(stock,seed,startEquity,trades,finalIdx){
 if(!Array.isArray(trades)||trades.length>2000)throw new Error("交易紀錄異常");
 if(!Number.isSafeInteger(finalIdx)||finalIdx<WARM-1||finalIdx>=TOTAL)throw new Error("結算日異常");
 const bars=genBars(stock,seed);
 let st={cash:startEquity,qty:0,avgCost:0},lastIdx=WARM-1;const filled=[];
 for(const t of trades){
  if(!t||!Number.isSafeInteger(t.bar_idx)||t.bar_idx<WARM-1||t.bar_idx>finalIdx||t.bar_idx<lastIdx)throw new Error("交易時間異常");
  lastIdx=t.bar_idx;
  const r=applyTrade(st,t.side,Number(t.qty),bars[t.bar_idx].close);
  st={cash:r.cash,qty:r.qty,avgCost:r.avgCost};filled.push({...r.filled,bar_idx:t.bar_idx});
 }
 let forced=null;
 if(st.qty>0){
  const r=applyTrade(st,"sell",st.qty,bars[finalIdx].close);
  st={cash:r.cash,qty:r.qty,avgCost:r.avgCost};forced={...r.filled,bar_idx:finalIdx};filled.push(forced);
 }
 return {finalCash:st.cash,filled,forced};
}
const T4Engine={EVENTS,WARM,TOTAL,FEE,TAX,rng,genBars,applyTrade,replaySession};
if(typeof module!=="undefined"&&module.exports)module.exports=T4Engine;
