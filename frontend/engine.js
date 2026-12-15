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
const MARGIN_RATIO=0.6,SHORT_MARGIN=0.9,MARGIN_RATE=0.065/365,BORROW_RATE=0.0003;
function normSt(st){return{cash:st.cash,qty:st.qty||0,avgCost:st.avgCost||0,loan:st.loan||0,shortCollateral:st.shortCollateral||0,shortProceeds:st.shortProceeds||0}}
function equityOf(st,price){st=normSt(st);return Math.round(st.cash+(st.qty>0?st.qty*price-st.loan:0)+(st.qty<0?st.shortCollateral+st.shortProceeds+st.qty*price:0))}
function maintenanceOf(st,price){st=normSt(st);
 if(st.qty>0&&st.loan>0)return st.qty*price/st.loan*100;
 if(st.qty<0)return (st.shortCollateral+st.shortProceeds)/(-st.qty*price)*100;
 return null}
function accrueDay(st,price){st=normSt(st);let cost=0;
 if(st.loan>0)cost+=Math.round(st.loan*MARGIN_RATE);
 if(st.qty<0)cost+=Math.round(-st.qty*price*BORROW_RATE);
 st.cash-=cost;return{...st,accrued:cost}}
function applyTrade(st0,side,qty,price,margin){
 if(!["buy","sell","short","cover"].includes(side))throw new Error("交易方向錯誤");
 if(!Number.isSafeInteger(qty)||qty<=0||qty>1e9)throw new Error("股數異常，已拒絕");
 if(!(price>0))throw new Error("價格異常");
 const st=normSt(st0),amount=Math.round(price*qty),fee=Math.max(20,Math.round(amount*FEE));
 let pnl=0,tax=0;
 if(side==="buy"){
  if(st.qty<0)throw new Error("有融券空單，請先回補");
  const loanAdd=margin?Math.round(amount*MARGIN_RATIO):0,self=amount-loanAdd+fee;
  if(self>st.cash)throw new Error(margin?"自備款不足（需四成）":"可用資金不足");
  st.avgCost=(st.avgCost*st.qty+amount+fee)/(st.qty+qty);st.qty+=qty;st.cash-=self;st.loan+=loanAdd;
 }else if(side==="sell"){
  if(qty>st.qty)throw new Error("賣出股數超過持有數量");
  tax=Math.round(amount*TAX);pnl=amount-fee-tax-Math.round(st.avgCost*qty);
  const repay=st.loan?Math.round(st.loan*qty/st.qty):0;
  st.cash+=amount-fee-tax-repay;st.loan-=repay;st.qty-=qty;if(!st.qty){st.avgCost=0;st.loan=0}
 }else if(side==="short"){
  if(st.qty>0)throw new Error("有持股，請先賣出再融券賣出");
  tax=Math.round(amount*TAX);
  const coll=Math.round(amount*SHORT_MARGIN);
  if(coll+fee+tax>st.cash)throw new Error("融券保證金不足（需九成）");
  const held=-st.qty;
  st.avgCost=(st.avgCost*held+amount)/(held+qty);st.qty-=qty;
  st.cash-=coll+fee+tax;st.shortCollateral+=coll;st.shortProceeds+=amount;
 }else{ // cover 融券回補
  const held=-st.qty;if(held<=0||qty>held)throw new Error("回補股數超過融券數量");
  pnl=Math.round(st.avgCost*qty)-amount-fee;
  const relC=Math.round(st.shortCollateral*qty/held),relP=Math.round(st.shortProceeds*qty/held);
  st.cash+=relC+relP-amount-fee;st.shortCollateral-=relC;st.shortProceeds-=relP;st.qty+=qty;
  if(!st.qty){st.avgCost=0;st.shortCollateral=0;st.shortProceeds=0}
 }
 return {...st,filled:{side,qty,price,amount,fee,tax,pnl,margin:!!margin}};
}
// 維持率<120% 爆倉強制平倉；損失以該單自備款為上限（不足額不扣其他現金）
function checkLiquidation(st0,price){
 const st=normSt(st0),m=maintenanceOf(st,price);
 if(m==null||m>=120||!st.qty)return{...st,liquidated:null,maintenance:m};
 const qty=Math.abs(st.qty),side=st.qty>0?"sell":"cover";
 const r=applyTrade(st,side,qty,price);
 if(r.cash<st.cash&&side==="sell")r.cash=st.cash; // 只賠自備款：平倉不再倒扣
 if(r.cash<0)r.cash=0;
 return{...r,liquidated:{...r.filled,forced:true},maintenance:m};
}
// 整場重算：種子重生行情，逐日計息/借券費、維持率爆倉，逐筆重算，最後強制平倉
function replaySession(stock,seed,startEquity,trades,finalIdx){
 if(!Array.isArray(trades)||trades.length>2000)throw new Error("交易紀錄異常");
 if(!Number.isSafeInteger(finalIdx)||finalIdx<WARM-1||finalIdx>=TOTAL)throw new Error("結算日異常");
 const bars=genBars(stock,seed);
 let st={cash:startEquity,qty:0,avgCost:0,loan:0,shortCollateral:0,shortProceeds:0};
 const filled=[];let ti=0,lastIdx=WARM-1;
 for(let idx=WARM-1;idx<=finalIdx;idx++){
  if(idx>WARM-1)st=accrueDay(st,bars[idx].close);
  while(ti<trades.length&&trades[ti]&&trades[ti].bar_idx===idx){
   const t=trades[ti++];
   const r=applyTrade(st,t.side,Number(t.qty),bars[idx].close,!!t.margin);
   st=normSt(r);filled.push({...r.filled,bar_idx:idx});
  }
  const lq=checkLiquidation(st,bars[idx].close);
  if(lq.liquidated){st=normSt(lq);filled.push({...lq.liquidated,bar_idx:idx})}
 }
 if(ti<trades.length)throw new Error("交易時間異常");
 let forced=null;
 if(st.qty!==0){
  const side=st.qty>0?"sell":"cover";
  const r=applyTrade(st,side,Math.abs(st.qty),bars[finalIdx].close);
  st=normSt(r);forced={...r.filled,bar_idx:finalIdx};filled.push(forced);
 }
 return {finalCash:Math.max(0,st.cash),filled,forced};
}
const T4Engine={EVENTS,WARM,TOTAL,FEE,TAX,MARGIN_RATIO,SHORT_MARGIN,rng,genBars,applyTrade,replaySession,equityOf,maintenanceOf,accrueDay,checkLiquidation,normSt};
if(typeof module!=="undefined"&&module.exports)module.exports=T4Engine;
