// 第四法人共用引擎：前端本機即時交易與後端結算重算驗證共用同一邏輯（原創實作）
// 後端部署時 deploy.py 將本檔拼接在 worker.js 之前，確保前後端完全一致。
const EVENTS=[["法說會報喜，營收創高",.06],["外資大舉買超",.05],["投信連續加碼",.04],["新產品訂單爆發",.08],["財報優於預期",.07],["獲得大客戶長約",.06],["股利政策優於預期",.04],["產業景氣轉強",.05],["併購題材發酵",.07],["庫藏股實施",.05],["法人調升目標價",.04],["新廠投產順利",.05],["訂單能見度提升",.04],["市場資金回流",.03],["技術突破利多",.09],["財報不如預期",-.07],["外資大舉賣超",-.05],["投信調節持股",-.04],["訂單遞延",-.06],["毛利率下滑",-.06],["法人調降評等",-.05],["產業景氣轉弱",-.05],["大客戶砍單",-.08],["匯損衝擊獲利",-.04],["原物料成本上漲",-.04],["監管調查消息",-.07],["高層人事異動",-.03],["市場避險情緒升溫",-.04],["競爭對手降價搶單",-.05],["供應鏈中斷",-.09]];
const WARM=45,TOTAL=165,FEE=0.001425,TAX=0.003;
const FUTURES={TXF:{name:"台指期・大台",margin:6000000,point:1200,fee:60,base:23000},MTX:{name:"小型台指・小台",margin:1000000,point:200,fee:20,base:23000},TMF:{name:"微型台指・微台",margin:200000,point:40,fee:10,base:23000}};
const FX_RATE=33,LEVS=[1,2,5,10,50]; // 虛擬幣槓桿最高 50 倍（舊場次 100/200 倍僅供結算重算相容，新場後端拒絕）
const US_STOCKS=[["NVDA","輝達",185],["AMD","超微",215],["AVGO","博通",350],["MU","美光",240],["TSM","台積電ADR",300],["ASML","艾司摩爾",1050],["AMAT","應用材料",210],["LRCX","科林研發",155],["KLAC","科磊",1150],["MRVL","邁威爾",95],["INTC","英特爾",38],["QCOM","高通",175],["TXN","德州儀器",195],["ADI","亞德諾",245],["NXPI","恩智浦",225],["MCHP","微芯科技",68],["ON","安森美",52],["SWKS","思佳訊",72],["QRVO","威訊聯合",78],["MPWR","芯源系統",920],["ENTG","英特格",105],["TER","泰瑞達",155],["COHR","高意",165],["WOLF","沃孚半導體",18],["CRUS","凌雲半導體",118],["DIOD","達爾科技",42],["POWI","帕沃英蒂格盛",58],["AMKR","艾克爾",32],["FORM","福姆因子",48],["LSCC","萊迪思",62]].map(([id,name,base])=>({id,name,base,sector:"美股半導體"}));
const CRYPTO_LIST=[["BTC","比特幣",97000],["ETH","以太幣",3400],["SOL","Solana",210],["DOGE","狗狗幣",0.32],["XRP","瑞波幣",2.4],["ADA","Cardano",0.95],["AVAX","Avalanche",38],["LINK","Chainlink",22],["DOT","Polkadot",7],["LTC","萊特幣",105],["NEAR","NEAR",5.2],["PEPE","Pepe",0.000018]].map(([id,name,base])=>({id,name,base,sector:"虛擬幣"}));
const US_EVENTS=[["Fed 降息 1 碼，科技股大漲",.065],["Fed 降息 2 碼，市場狂歡",.10],["Fed 升息，估值遭壓縮",-.065],["Fed 鷹派談話，降息預期降溫",-.04],["FOMC 暗示暫停升息",.05],["CPI 低於預期，通膨降溫",.055],["CPI 高於預期，市場擔憂",-.055],["非農就業過熱，升息疑慮再起",-.035],["俄烏戰爭升級，油價飆漲避險升溫",-.08],["俄烏停火談判傳出進展",.065],["中東衝突擴大，市場恐慌",-.065],["台海軍演，半導體供應鏈承壓",-.10],["美中關稅戰升級",-.07],["AI 晶片出口管制加碼",-.09],["出口管制放寬豁免",.08],["NVIDIA 財報大超預期，半導體噴出",.12],["AI 資料中心資本支出上修",.08],["AI 泡沫疑慮，訂單砍單傳聞",-.08],["財報暴雷＋指引下修",-.16],["財報超預期＋上修指引",.16],["宣布股票分割",.065],["大型併購案宣布",.10],["銀行倒閉引發恐慌（SVB 事件）",-.095],["美債殖利率飆破 5%",-.055],["VIX 飆破 40，恐慌性殺盤",-.085],["迷因股軋空熱潮",.085],["HBM 缺貨，記憶體報價大漲",.08],["晶片庫存調整，需求疲弱",-.065],["先進封裝產能吃緊",.065]];
const CRYPTO_EVENTS=[["現貨 ETF 資金大舉流入",.06],["機構增持比特幣",.05],["鏈上活躍地址增加",.04],["主流支付平台擴大採用",.08],["監管法案通過，合規利多",.07],["穩定幣市值擴張，資金進場",.06],["交易所儲備下降，籌碼緊縮",.04],["巨鯨大額買入",.05],["Layer 2 生態爆發",.07],["質押收益提升，鎖倉增加",.05],["減半預期升溫",.04],["礦工拋壓減輕",.05],["DeFi 總鎖倉量創新高",.04],["主權基金傳出配置加密資產",.03],["空單回補引發軋空",.09],["交易所遭駭客攻擊",-.07],["監管打壓，訴訟消息傳出",-.05],["巨鯨大額轉入交易所",-.04],["穩定幣脫鉤疑慮升溫",-.06],["槓桿多單爆倉潮",-.06],["機構減持加密資產",-.05],["利率上升，風險資金撤出",-.05],["跨鏈橋被盜，損失慘重",-.08],["智能合約漏洞曝光",-.04],["項目方大量解鎖拋壓",-.04],["交易所暫停提領引發恐慌",-.07],["錢包釣魚攻擊頻傳",-.03],["迷因幣退潮，投機資金撤離",-.04],["鏈上活躍度下滑",-.05],["礦工大量拋售持幣",-.09]];
const FUTURES_EVENTS=[["外資期貨淨多單增加",.06],["法人現貨買超，台指走強",.05],["選擇權籌碼偏多",.04],["台積電 ADR 上漲帶動台指",.08],["美股期貨盤前走高",.07],["國際股市大漲，風險偏好回升",.06],["央行寬鬆預期升溫",.04],["新台幣升值，外資回流",.05],["半導體展望上修，權值股領漲",.07],["庫藏股護盤買盤進場",.05],["結算日多方拉抬",.04],["空單回補引發軋空",.05],["技術面突破壓力區",.04],["經濟數據優於預期",.03],["權值股法說報喜，台指噴出",.09],["外資期貨淨空單擴大",-.07],["法人現貨賣超，台指承壓",-.05],["選擇權避險需求大增",-.04],["美股期貨盤前重挫",-.06],["台積電 ADR 下跌拖累台指",-.06],["結算日空方壓低結算",-.05],["央行升息疑慮升溫",-.05],["國際股市大跌，避險情緒升溫",-.08],["新台幣貶值，外資撤出",-.04],["融資斷頭賣壓湧現",-.04],["地緣政治緊張升溫",-.07],["程式交易賣壓湧現",-.03],["技術面跌破支撐",-.04],["經濟數據不如預期",-.05],["權值股財報暴雷，台指重挫",-.09]];
const modeStock=(mode,id)=>{const list=mode==="us"?US_STOCKS:mode==="crypto"?CRYPTO_LIST:null;if(!list)return null;const x=list.find(v=>v.id===id)||list[0];return{id:x.id,name:x.name,sector:x.sector,base_price:x.base*FX_RATE,emerging:0}};
const modeCfg=m=>m==="day"?{warm:0,total:54,tax:0.0015}:m==="futures"?{warm:60,total:120,tax:0.00002}:{warm:45,total:165,tax:TAX}; // swing/us/crypto 皆 45 暖身+120 日
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Content-Type,Authorization","Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const err=(m,s=400)=>J({ok:false,error:m},s);
async function sha(s){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
function rng(seed){let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function tick(p){return p<10?.01:p<50?.05:p<100?.1:p<500?.5:p<1000?1:5}
const roundTick=p=>{const t=tick(p);return Math.max(t,Math.round(p/t)*t)};
function genBarsV1(stock,seed,mode){ // 舊版純隨機引擎：2026-12-18 切換前開的場次結算重算相容用，勿改動（改了舊場次會驗證失敗）
 const cfg=modeCfg(mode),isDay=mode==="day",isFut=mode==="futures",isUS=mode==="us",isCrypto=mode==="crypto",noLim=isUS||isCrypto;
 const r=rng(seed),lim=isFut?0.03:noLim?10:(stock.emerging?0.5:0.10); // 美股/虛擬幣無漲跌停
 let price=(stock.base_price??stock.basePrice)*(isDay?1:(0.85+r()*0.3)),trend=(r()-0.48)*(isDay?0.001:0.004),vol=isDay?0.004+r()*0.008:isFut?0.008+r()*0.012:isUS?0.028:isCrypto?0.05:0.012+r()*0.02;const bars=[];
 const rt=isFut?(p=>Math.max(1,Math.round(p))):noLim?(p=>Math.max(1e-8,Math.round(p*1e8)/1e8)):roundTick;
 for(let i=0;i<cfg.total;i++){
  if(i>0&&i%20===0){trend=(r()-0.48)*(isDay?0.0012:0.005);vol=isDay?0.003+r()*0.009:isFut?0.007+r()*0.013:isUS?0.02+r()*0.016:isCrypto?0.035+r()*0.03:0.01+r()*0.025}
  const prev=price;let ev=null,shock=0;
  if(i>=cfg.warm&&r()<(isDay?0.03:0.09)){const pool=isUS?US_EVENTS:isCrypto?CRYPTO_EVENTS:isFut?FUTURES_EVENTS:EVENTS;const e=pool[Math.floor(r()*pool.length)];ev=e[0];shock=e[1]*(0.5+r())}
  const gap=(r()-0.5)*vol*0.6;
  let open=rt(prev*(1+gap));
  open=Math.min(prev*(1+lim),Math.max(prev*(1-lim),open));
  let ch=trend+(r()+r()+r()-1.5)/1.5*vol+shock;
  ch=Math.max(-lim,Math.min(lim,ch));
  let close=rt(prev*(1+ch));
  close=Math.min(rt(prev*(1+lim)),Math.max(rt(prev*(1-lim)),close));
  const hi=rt(Math.min(prev*(1+lim),Math.max(open,close)*(1+r()*vol*0.5)));
  const lo=rt(Math.max(prev*(1-lim),Math.min(open,close)*(1-r()*vol*0.5)));
  const volume=Math.round((200+r()*4800)*(1+Math.abs(ch)*18+(ev?1.5:0)));
  const dp=noLim?8:2;bars.push({i,open:+open.toFixed(dp),high:+hi.toFixed(dp),low:+lo.toFixed(dp),close:+close.toFixed(dp),volume,event:ev,prevClose:+prev.toFixed(dp)});
  price=close;
 }
 return bars;
}
/* 走勢引擎 v2（2026-12-18 Huang 拍板中度版）：市場狀態機＋量價配合＋支撐壓力＋事件餘波。
   狀態：up 上漲趨勢 / down 下跌趨勢 / range 盤整 / breakout 突破 / panic 恐慌殺盤 / squeeze 逼空急拉。
   狀態維持一段時間後依機率合理轉換（上漲先轉盤整再轉跌、恐慌後反彈、急拉後回檔），
   成交量參與決定後續漂移（帶量延續、無量停滯、爆量長黑續跌但連續爆量後反彈、量縮回檔趨勢不易結束），
   前高前低/整數價位/MA20 形成支撐壓力，事件衝擊分攤到後續數根衰減，指標只做小幅機率修正。
   全部由同一個種子決定性生成，前後端逐根一致；不存狀態、不加 API、不增加 D1 讀寫。 */
const ENGINE_VER=2;
const ENGINE_V2_FROM="2026-12-18 06:30:00"; // UTC（台北 14:30，留後端部署＋前端推送＋Pages 上線窗口；切換前新舊前端皆走 v1）：此時間（含）後開的場次用 v2，之前用 v1；場次 created_at 為 UTC 字串可直接比較
const engVerOf=createdAt=>(createdAt&&String(createdAt)>=ENGINE_V2_FROM)?2:1;
const MKT_STATES={ // drift/volMult/volMultQ(量能倍率) 以模式基準波動 volBase 為單位；dur=[最短,最長] 根
 up:{drift:0.045,vol:0.90,qty:1.05,dur:[14,34]},
 down:{drift:-0.052,vol:1.00,qty:1.10,dur:[14,34]},
 range:{drift:0,vol:0.75,qty:0.65,dur:[12,30]},
 breakout:{drift:0.100,vol:1.15,qty:1.90,dur:[4,9]},
 panic:{drift:-0.175,vol:1.35,qty:2.20,dur:[3,7]},
 squeeze:{drift:0.135,vol:1.30,qty:2.00,dur:[3,8]}};
const MKT_NEXT={ // 狀態到期轉換權重（不含原地續命，續命在下方以剩餘時間處理）：上漲不直接崩盤、恐慌後易反彈/盤整、急拉後易回檔
 up:[["range",46],["up",24],["breakout",10],["squeeze",6],["down",14]],
 down:[["range",44],["down",24],["panic",10],["up",14],["breakout",8]],
 range:[["up",30],["down",28],["range",22],["breakout",11],["panic",4],["squeeze",5]],
 breakout:[["up",48],["range",26],["squeeze",10],["down",16]],
 panic:[["range",42],["up",26],["down",20],["panic",6],["squeeze",6]],
 squeeze:[["range",40],["down",26],["up",22],["squeeze",6],["panic",6]]};
function genBarsV2(stock,seed,mode){
 const cfg=modeCfg(mode),isDay=mode==="day",isFut=mode==="futures",isUS=mode==="us",isCrypto=mode==="crypto",noLim=isUS||isCrypto;
 const r=rng(seed),lim=isFut?0.03:noLim?10:(stock.emerging?0.5:0.10);
 const volRange=isDay?[0.003,0.011]:isFut?[0.006,0.017]:isUS?[0.016,0.028]:isCrypto?[0.028,0.050]:[0.009,0.030];
 const durScale=isDay?0.45:1; // 當沖全場 54 根，狀態段縮短
 const pickW=pairs=>{let t=0;for(const p of pairs)t+=p[1];let x=r()*t;for(const p of pairs){x-=p[1];if(x<=0)return p[0]}return pairs[pairs.length-1][0]};
 let price=(stock.base_price??stock.basePrice)*(isDay?1:(0.85+r()*0.3));
 let state=pickW([["up",28],["down",28],["range",34],["breakout",4],["panic",2],["squeeze",4]]); // 暖身段以趨勢/盤整為主，玩家進場能判讀
 let volBase=volRange[0]+r()*(volRange[1]-volRange[0]);
 let volEff=volBase*MKT_STATES[state].vol;
 const durOf=st=>{const d=MKT_STATES[st].dur;return Math.max(2,Math.round((d[0]+r()*(d[1]-d[0]))*durScale))};
 let stateLeft=Math.max(3,Math.round(durOf(state)*(0.4+r()*0.6))); // 開場狀態已走一段，暖身內就可能轉換
 let after=[]; // 事件餘波佇列：[{left,per}] 每根加入 per，力道衰減
 let prevCh=0,prevVolRatio=1,volHist=[],closes=[],ema12=null,ema26=null,gainAvg=0,lossAvg=0;
 const bars=[];
 const rt=isFut?(p=>Math.max(1,Math.round(p))):noLim?(p=>Math.max(1e-8,Math.round(p*1e8)/1e8)):roundTick;
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 for(let i=0;i<cfg.total;i++){
  const st=MKT_STATES[state];
  volEff+=(volBase*st.vol-volEff)*0.25; // 波動聚集：狀態切換時波動漸變，不跳變
  const vol=volEff,prev=price;
  // 事件：機率與事件池同舊版；衝擊當根 80%，餘波分攤後 4 根（9/6/3/2%），總量與舊版相同
  let ev=null,shockNow=0;
  if(i>=cfg.warm&&r()<(isDay?0.03:0.09)){const pool=isUS?US_EVENTS:isCrypto?CRYPTO_EVENTS:isFut?FUTURES_EVENTS:EVENTS;const e=pool[Math.floor(r()*pool.length)];ev=e[0];const total=e[1]*(0.45+r()*1.2);shockNow=total*0.80;
   after.push({left:4,parts:[0.09,0.06,0.03,0.02].map(f=>total*f)});
   // 重大事件可能觸發狀態切換（利多逼空/突破、利空恐慌），小事件只留餘波
   if(total>0.055&&r()<0.55&&state!=="squeeze"){state=r()<0.6?"squeeze":"breakout";stateLeft=durOf(state)}
   else if(total<-0.055&&r()<0.55&&state!=="panic"){state="panic";stateLeft=durOf(state)}
   else if(total>0.03&&state==="down"&&r()<0.35){state="range";stateLeft=durOf(state)}
   else if(total<-0.03&&state==="up"&&r()<0.35){state="range";stateLeft=durOf(state)}}
  let shock=shockNow;
  for(const a of after)if(a.left>0){shock+=a.parts[4-a.left];a.left--}
  after=after.filter(a=>a.left>0);
  // 漂移：狀態 + 量價 + 支撐壓力 + 指標小修正 + 盤整均值回歸
  let drift=st.drift*vol*(isUS||isCrypto?0.55:isFut?0.85:1); // 美股/虛擬幣波動大，狀態漂移縮放避免複利偏多
  if(i>0){ // 量價配合：前根帶量同向延續、無量上漲停滯、爆量長黑續跌但連續爆量（量比極高）反彈機率上升、量縮回檔不傷趨勢
   const vr=prevVolRatio;
   if(prevCh>0)drift+=vol*(vr>1.35?0.030:vr<0.65?-0.022:0.008);
   else if(prevCh<0)drift+=vol*(vr>2.1?0.020:vr>1.35?-0.030:vr<0.65?0.014:-0.008);
  }
  if(closes.length>=15){ // 支撐壓力：近 40 根前高前低（排除最近 2 根避免自我觸發）
   const win=bars.slice(Math.max(0,i-40),Math.max(0,i-2));
   if(win.length>=10){let res=-1e18,sup=1e18;for(const b of win){if(b.high>res)res=b.high;if(b.low<sup)sup=b.low}
    const dR=(res-prev)/prev,dS=(prev-sup)/prev,band=vol*0.9;
    if(state!=="breakout"&&state!=="squeeze"&&dR>0&&dR<band)drift-=(1-dR/band)*0.045*vol; // 接近壓力漲勢變鈍
    if(state!=="panic"&&dS>0&&dS<band)drift+=(1-dS/band)*0.045*vol; // 接近支撐跌勢變鈍
    if(dR<=0&&prevVolRatio>1.3)drift+=0.035*vol; // 已帶量站上前高，壓力轉支撐、延續
    if(dS<=0&&prevVolRatio>1.3)drift-=0.035*vol; // 已帶量跌破前低，加速
   }
   const step=Math.pow(10,Math.floor(Math.log10(prev))); // 整數價位（如 90/100/110）小幅壓力/支撐
   const above=(Math.floor(prev/step)+1)*step,below=Math.floor(prev/step)*step;
   if((above-prev)/prev<0.004)drift-=0.012*vol;
   if(below>0&&(prev-below)/prev<0.004)drift+=0.012*vol;
  }
  if(closes.length>=20){const ma20=closes.slice(-20).reduce((a,b)=>a+b,0)/20;
   const macd=(ema12??prev)-(ema26??prev);
   if(prev>ma20&&macd>0)drift+=0.014*vol;else if(prev<ma20&&macd<0)drift-=0.014*vol; // 指標只做小幅修正，避免必勝公式
   if(state==="range")drift+=clamp((ma20-prev)/prev,-0.08,0.08)*0.55*vol; // 盤整向均線回歸
   const ret5=closes.length>=6?prev/closes[closes.length-6]-1:0;
   if(ret5>4*vol&&state!=="squeeze")drift-=0.035*vol; // 過熱回檔
   if(ret5<-4*vol&&state!=="panic")drift+=0.035*vol; // 跌深反彈
   const rs=gainAvg+lossAvg>0?gainAvg/(gainAvg+lossAvg):0.5;
   if(rs>0.78)drift-=0.012*vol;else if(rs<0.22)drift+=0.012*vol;
  }
  const gap=(r()-0.5)*vol*0.6+drift*0.25+shockNow*0.30; // 跳空帶一點狀態與事件方向
  let open=rt(prev*(1+gap));
  open=Math.min(prev*(1+lim),Math.max(prev*(1-lim),open));
  let ch=drift+(r()+r()+r()-1.5)/1.5*vol+shock;
  ch=Math.max(-lim,Math.min(lim,ch));
  let close=rt(prev*(1+ch));
  close=Math.min(rt(prev*(1+lim)),Math.max(rt(prev*(1-lim)),close));
  const hi=rt(Math.min(prev*(1+lim),Math.max(open,close)*(1+r()*vol*0.5)));
  const lo=rt(Math.max(prev*(1-lim),Math.min(open,close)*(1-r()*vol*0.5)));
  // 成交量：狀態量能（盤整量縮、突破/恐慌/逼空爆量）× 隨機參與度 × 漲跌放大；量比回饋下一根漂移
  const participation=0.55+r()*0.95;
  const volume=Math.max(1,Math.round((200+r()*4800)*st.qty*participation*(1+Math.abs(ch)*9+(ev?0.8:0))/1.0));
  const dp=noLim?8:2;bars.push({i,open:+open.toFixed(dp),high:+hi.toFixed(dp),low:+lo.toFixed(dp),close:+close.toFixed(dp),volume,event:ev,prevClose:+prev.toFixed(dp)});
  // 更新量比/指標/狀態計時（供下一根）
  const avgVol=volHist.length?volHist.slice(-20).reduce((a,b)=>a+b,0)/Math.min(20,volHist.length):volume;
  prevVolRatio=avgVol>0?volume/avgVol:1;volHist.push(volume);
  prevCh=prev>0?close/prev-1:0;closes.push(close);
  ema12=ema12==null?close:ema12+(close-ema12)*(2/13);ema26=ema26==null?close:ema26+(close-ema26)*(2/27);
  const dlt=close-prev;gainAvg=gainAvg*0.93+Math.max(0,dlt)*0.07;lossAvg=lossAvg*0.93+Math.max(0,-dlt)*0.07;
  price=close;
  // 帶量突破/跌破即時觸發狀態（不等到期）：站上前高且爆量→突破；跌破前低且爆量→恐慌
  let triggered=false;
  if(i>=20&&prevVolRatio>1.45){const win=bars.slice(Math.max(0,i-40),Math.max(0,i-2));
   if(win.length>=10){let res=-1e18,sup=1e18;for(const b of win){if(b.high>res)res=b.high;if(b.low<sup)sup=b.low}
    if(close>res&&state!=="breakout"&&state!=="squeeze"&&r()<0.65){state="breakout";stateLeft=durOf(state);triggered=true}
    else if(close<sup&&state!=="panic"&&r()<0.55){state="panic";stateLeft=durOf(state);triggered=true}}}
  if(!triggered&&--stateLeft<=0){ // 到期轉換：依轉換表，量價與位置微調（無量上漲易轉盤整、爆量下跌易轉恐慌）
   let pairs=MKT_NEXT[state].map(p=>[p[0],p[1]]);
   const adj=(name,f)=>{const p=pairs.find(x=>x[0]===name);if(p)p[1]*=f};
   if(state==="up"&&prevVolRatio<0.7){adj("range",1.7);adj("breakout",0.4)}
   if(state==="down"&&prevVolRatio>1.6)adj("panic",1.8);
   if(state==="range"&&prevVolRatio>1.5){adj("breakout",1.6);adj("panic",1.4)}
   state=pickW(pairs);stateLeft=durOf(state);
   if(r()<0.5)volBase=volRange[0]+r()*(volRange[1]-volRange[0]); // 換段時波動基準有機會重抽（聚集感）
  }
 }
 return bars;
}
function genBars(stock,seed,mode,ver){return ver===1?genBarsV1(stock,seed,mode):genBarsV2(stock,seed,mode)}
const MARGIN_RATIO=0.6,SHORT_MARGIN=0.9,MARGIN_RATE=0.065/365,BORROW_RATE=0.0003;
function normSt(st){return{cash:clampMoney(st.cash),qty:st.qty||0,avgCost:st.avgCost||0,loan:clampMoney(st.loan||0),shortCollateral:clampMoney(st.shortCollateral||0),shortProceeds:clampMoney(st.shortProceeds||0),posLev:st.posLev||1}} // 現金/融資/保證金一律封頂 1e300：封頂後反覆交易不再溢位 Infinity，pnl/fee 等入庫欄位也不會變 Infinity/NaN 被 D1 轉 null 卡結算
const MAX_MONEY=1e300; // 金額上限（float64 安全邊界）：數量不再設絕對上限（京級資產下單數量本來就超過舊上限 1e9 股/1e12 幣/10000 口），開倉受現金/保證金約束、平倉受持倉約束，只擋金額溢位成 Infinity/NaN
const clampMoney=n=>!isFinite(n)?(n>0?MAX_MONEY:0):Math.max(-MAX_MONEY,Math.min(MAX_MONEY,n));
const allocOf=(total,qty,held)=>{const p=total*qty;return isFinite(p)?Math.round(p/held):Math.round(total*(qty/held))}; // 比例分攤：total*qty 會溢位時先算比例再乘金額（回補 pnl 不再被截 0）；未溢位維持舊乘法順序，正常金額結果與舊版逐位一致
// 資產權益＝現在全部平倉的淨值（預扣平倉手續費稅），賣出入帳與顯示一致，不會賣出瞬間再掉一截像重複扣費
function equityOf(st,price,mode,contract){st=normSt(st);
 if(mode==="futures"){const c=FUTURES[contract]||FUTURES.TMF;if(!st.qty||!(price>0))return Math.round(st.cash);
  const q=Math.abs(st.qty),closeFee=c.fee*q,closeTax=Math.round(price*c.point*q*0.00002);
  return clampMoney(Math.max(0,Math.round(st.cash+Math.round((price-st.avgCost)*st.qty*c.point)-closeFee-closeTax)))}
 if(!st.qty||!(price>0))return Math.round(st.cash);
 const amount=clampMoney(Math.round(price*Math.abs(st.qty))),fee=Math.max(20,Math.round(amount*FEE)),tax=Math.round(amount*modeCfg(mode).tax);
 if(st.qty>0)return clampMoney(Math.round(st.cash+(st.loan?Math.max(0,amount-fee-tax-st.loan):amount-fee-tax)));
 return clampMoney(Math.round(st.cash+Math.max(0,st.shortCollateral+st.shortProceeds-amount-fee)))}
// 未實現損益＝現在全部平倉的淨損益，先扣除手續費與稅：多單買進費已含 avgCost，再扣賣出費稅；空單扣開倉費稅＋回補費；期貨扣開倉＋平倉費稅
function unrealizedPnl(st,price,mode,contract){st=normSt(st);if(!st.qty||!(price>0))return 0;
 if(mode==="futures"){const c=FUTURES[contract]||FUTURES.TMF,q=Math.abs(st.qty);
  const openFee=c.fee*q,openTax=Math.round(st.avgCost*c.point*q*0.00002);
  const closeFee=c.fee*q,closeTax=Math.round(price*c.point*q*0.00002);
  return clampMoney(Math.round((price-st.avgCost)*st.qty*c.point)-openFee-openTax-closeFee-closeTax)}
 const amount=Math.round(price*Math.abs(st.qty)),fee=Math.max(20,Math.round(amount*FEE)),tax=Math.round(amount*modeCfg(mode).tax);
 if(st.qty>0)return clampMoney(amount-fee-tax-Math.round(st.avgCost*st.qty));
 const openAmount=Math.round(st.avgCost*Math.abs(st.qty)),openFee=Math.max(20,Math.round(openAmount*FEE)),openTax=Math.round(openAmount*modeCfg(mode).tax);
 return clampMoney(openAmount-amount-openFee-openTax-fee)}
function maintenanceOf(st,price,mode,contract){st=normSt(st);
 if(mode==="futures"){if(!st.qty)return null;const c=FUTURES[contract]||FUTURES.TMF;return equityOf(st,price,mode,contract)/(c.margin*Math.abs(st.qty))*100}
 if(st.qty>0&&st.loan>0)return st.qty*price/st.loan*100;
 if(st.qty<0)return (st.shortCollateral+st.shortProceeds)/(-st.qty*price)*100;
 return null}
function accrueDay(st,price){st=normSt(st);let cost=0;
 if(st.loan>0)cost+=Math.round(st.loan*MARGIN_RATE);
 if(st.qty<0)cost+=Math.round(-st.qty*price*BORROW_RATE);
 st.cash=clampMoney(st.cash-cost);return{...st,accrued:clampMoney(cost)}}
function applyFuturesTrade(st0,side,qty,price,contract){
 const c=FUTURES[contract];if(!c)throw new Error("期貨合約錯誤");
 if(!["buy","sell","short","cover"].includes(side))throw new Error("交易方向錯誤");
 qty=Number(qty);if(!isFinite(qty)||qty<=0||qty!==Math.floor(qty))throw new Error("口數異常，已拒絕");
 if(!(price>0))throw new Error("價格異常");
 const st=normSt(st0);if(!isFinite(st.cash))st.cash=st.cash>0?MAX_MONEY:0;let amount=Math.round(price*c.point*qty);if(!isFinite(amount)||amount>MAX_MONEY){if(side==="buy"||side==="short")throw new Error("金額過大，已拒絕");amount=MAX_MONEY}const fee=c.fee*qty,tax=Math.round(amount*0.00002);let pnl=0; // 平倉金額封頂不拒絕，避免部位卡死無法結算
 if(side==="buy"||side==="short"){
  const dir=side==="buy"?1:-1;
  if(st.qty!==0&&Math.sign(st.qty)!==dir)throw new Error(dir>0?"有空單，請先回補":"有多單，請先平倉");
  const newQty=st.qty+dir*qty;
  if(c.margin*Math.abs(newQty)>st.cash-fee-tax)throw new Error("保證金不足（每口 "+c.margin.toLocaleString()+"）");
  st.avgCost=(st.avgCost*Math.abs(st.qty)+price*qty)/(Math.abs(st.qty)+qty);st.qty=newQty;st.cash-=fee+tax;
 }else{
  const held=side==="sell"?st.qty:-st.qty;
  if(held<=0||qty>held)throw new Error("平倉口數超過持有口數");
  const openFee=c.fee*qty,openTax=Math.round(st.avgCost*c.point*qty*0.00002); // 已實現損益含開倉費稅，與未實現同口徑；開倉費稅開倉時已扣現金，平倉入帳不重扣
  pnl=Math.round((side==="sell"?price-st.avgCost:st.avgCost-price)*qty*c.point)-openFee-openTax-fee-tax;
  pnl=Math.max(pnl,-st.cash-openFee-openTax);st.cash+=pnl+openFee+openTax;st.qty+=side==="sell"?-qty:qty;if(!st.qty)st.avgCost=0;
 }
 st.cash=clampMoney(st.cash);return {...st,filled:{side,qty,price,amount:clampMoney(amount),fee:clampMoney(fee),tax:clampMoney(tax),pnl:clampMoney(pnl),margin:false}};
}
function applyTrade(st0,side,qty,price,margin,mode,contract,lev){
 if(mode==="futures")return applyFuturesTrade(st0,side,qty,price,contract);
 if(!["buy","sell","short","cover"].includes(side))throw new Error("交易方向錯誤");
 qty=Number(qty);if(mode==="crypto"){if(!isFinite(qty)||qty>1e290)throw new Error("數量異常，最小單位 0.000001，已拒絕");qty=Math.round(qty*1e6)/1e6;if(!(qty>=1e-6))throw new Error("數量異常，最小單位 0.000001，已拒絕")}
 else if(!isFinite(qty)||qty<=0||qty!==Math.floor(qty))throw new Error("股數異常，已拒絕");
 if(!(price>0))throw new Error("價格異常");
 const st=normSt(st0);if(!isFinite(st.cash))st.cash=st.cash>0?MAX_MONEY:0;let amount=Math.round(price*qty);if(!isFinite(amount)||amount>MAX_MONEY){if(side==="buy"||side==="short")throw new Error("金額過大，已拒絕");amount=MAX_MONEY}const fee=Math.max(20,Math.round(amount*FEE)); // 平倉金額封頂不拒絕，避免部位卡死無法結算
 if(mode==="us"&&margin)throw new Error("美股專區無融資買進，可現股買進與放空");
 const cLev=mode==="crypto"?([...LEVS,100,200].includes(Number(lev))?Number(lev):1):1; // 100/200 僅相容舊場次重算，新場 UI 最高 50 且後端拒絕新場 >50
 if(mode==="crypto"&&st.qty!==0&&(side==="buy"||side==="short")&&cLev!==(st.posLev||1))throw new Error("持倉中不能調整槓桿，先平倉再改");
 let pnl=0,tax=0;
 if(mode==="day"){ // 當沖信用沖銷：資買須券賣沖銷、券賣須資買回補，不可混倉
  if(side==="buy"&&st.qty>0&&((st.loan>0)!==!!margin))throw new Error(st.loan>0?"融資持股不可混現股買進":"現股持股不可混融資買進");
  if(side==="sell"&&st.loan>0&&!margin)throw new Error("當日融資買進須以融券賣出沖銷");
  if(side==="sell"&&st.qty>0&&!st.loan&&margin)throw new Error("現股持股須以現股賣出");
  if(side==="cover"&&!margin)throw new Error("當日融券賣出須以融資買進回補");
 }
 if(side==="buy"){
  if(st.qty<0)throw new Error("有融券空單，請先回補");
  const loanAdd=mode==="crypto"?(cLev>1?amount-Math.round(amount/cLev):0):margin?Math.round(amount*MARGIN_RATIO):0,self=amount-loanAdd+fee;
  if(self>st.cash)throw new Error(mode==="crypto"&&cLev>1?"保證金不足（需 1/"+cLev+"）":margin?"自備款不足（需四成）":"可用資金不足");
  st.avgCost=(st.avgCost*st.qty+amount+fee)/(st.qty+qty);st.qty+=qty;st.cash-=self;st.loan+=loanAdd;if(mode==="crypto")st.posLev=cLev;
 }else if(side==="sell"){
  if(qty>st.qty+1e-9)throw new Error("賣出股數超過持有數量");qty=Math.min(qty,st.qty);
  tax=Math.round(amount*modeCfg(mode).tax);pnl=amount-fee-tax-Math.round(st.avgCost*qty);
  const repay=st.loan?allocOf(st.loan,qty,st.qty):0;
  if(st.loan){pnl=Math.max(pnl,-Math.max(0,Math.round(st.avgCost*qty)-repay));st.cash+=Math.max(0,amount-fee-tax-repay)}else st.cash+=amount-fee-tax-repay;
  st.loan-=repay;st.qty=Math.round((st.qty-qty)*1e6)/1e6;if(!st.qty){st.avgCost=0;st.loan=0;st.posLev=1}
 }else if(side==="short"){
  if(st.qty>0)throw new Error("有持股，請先賣出再融券賣出");
  tax=Math.round(amount*modeCfg(mode).tax);
  const coll=mode==="crypto"&&cLev>1?Math.round(amount/cLev):Math.round(amount*SHORT_MARGIN);
  if(coll+fee+tax>st.cash)throw new Error(mode==="crypto"&&cLev>1?"保證金不足（需 1/"+cLev+"）":"融券保證金不足（需九成）");
  const held=-st.qty;
  st.avgCost=(st.avgCost*held+amount)/(held+qty);st.qty-=qty;
  st.cash-=coll+fee+tax;st.shortCollateral+=coll;st.shortProceeds+=amount;if(mode==="crypto")st.posLev=cLev;
 }else{ // cover 融券回補
  const held=-st.qty;if(held<=0||qty>held+1e-9)throw new Error("回補股數超過融券數量");qty=Math.min(qty,held);
  const openFeeAlloc=allocOf(Math.max(20,Math.round(st.avgCost*held*FEE)),qty,held),openTaxAlloc=allocOf(Math.round(st.avgCost*held*modeCfg(mode).tax),qty,held); // 已實現含開倉費稅（依回補比例分攤），與未實現同口徑；開倉費稅開倉時已扣現金，回補入帳不重扣
  pnl=Math.round(st.avgCost*qty)-amount-fee-openFeeAlloc-openTaxAlloc;
  const relC=allocOf(st.shortCollateral,qty,held),relP=allocOf(st.shortProceeds,qty,held);
  pnl=Math.max(pnl,-(relC+openFeeAlloc+openTaxAlloc));st.cash+=Math.max(0,relC+relP-amount-fee);st.shortCollateral-=relC;st.shortProceeds-=relP;st.qty=Math.round((st.qty+qty)*1e6)/1e6;
  if(!st.qty){st.avgCost=0;st.shortCollateral=0;st.shortProceeds=0;st.posLev=1}
 }
 st.cash=clampMoney(st.cash);st.loan=clampMoney(st.loan);st.shortCollateral=clampMoney(st.shortCollateral);st.shortProceeds=clampMoney(st.shortProceeds);return {...st,filled:{side,qty,price,amount:clampMoney(amount),fee:clampMoney(fee),tax:clampMoney(tax),pnl:clampMoney(pnl),margin:!!margin,lev:mode==="crypto"?(st.posLev||cLev):undefined}};
}
const liqPrice=st=>{st=normSt(st);if(!st.qty||!(st.posLev>1)||!st.avgCost)return null;return st.qty>0?st.avgCost*(1-1/st.posLev):st.avgCost*(1+1/st.posLev)};
// 維持率<120% 爆倉強制平倉；損失以該單自備款為上限（不足額不扣其他現金）
function checkLiquidation(st0,price,mode,contract){
 const st=normSt(st0);
 if(mode==="crypto"&&st.qty&&st.posLev>1){const liq=liqPrice(st); // 槓桿部位只看強平價，不套融資維持率120%
  if(liq!=null&&((st.qty>0&&price<=liq)||(st.qty<0&&price>=liq))){
   const side=st.qty>0?"sell":"cover",r=applyTrade(st,side,Math.abs(st.qty),price,false,mode,contract,st.posLev);
   r.cash=Math.max(st.cash,Math.min(r.cash,st.cash)); // 爆倉只賠自備款，跳空穿價也不扣其他現金
   return{...r,liquidated:{...r.filled,forced:true},maintenance:null,liqPrice:liq}}
  return{...st,liquidated:null,maintenance:null,liqPrice:liq}}
 const m=maintenanceOf(st,price,mode,contract);
 const line=mode==="futures"?25:120;
 if(m==null||m>=line||!st.qty)return{...st,liquidated:null,maintenance:m};
 const qty=Math.abs(st.qty),side=st.qty>0?"sell":"cover";
 const r=applyTrade(st,side,qty,price,mode==="day"&&(side==="cover"||st.loan>0),mode,contract);
 if(mode!=="futures"&&r.cash<st.cash)r.cash=st.cash; // 只賠自備款：平倉不再倒扣其他現金（多空皆同）
 if(r.cash<0)r.cash=0;
 return{...r,liquidated:{...r.filled,forced:true},maintenance:m};
}
// 整場重算：種子重生行情，逐日計息/借券費、維持率爆倉，逐筆重算，最後強制平倉
function replaySession(stock,seed,startEquity,trades,finalIdx,mode,contract,ver,legacyOrder){ // legacyOrder：v190 前舊重播順序，僅供切換前已開場次結算相容（後端 claimed 相符才接受）
 const cfg=modeCfg(mode),warm=cfg.warm;
 if(!Array.isArray(trades)||trades.length>2000)throw new Error("交易紀錄異常");
 if(!Number.isSafeInteger(finalIdx)||finalIdx<Math.max(0,warm-1)||finalIdx>=cfg.total)throw new Error("結算日異常");
 const bars=genBars(stock,seed,mode,ver);
 let st={cash:startEquity,qty:0,avgCost:0,loan:0,shortCollateral:0,shortProceeds:0};
 const filled=[];let ti=0;
 const liqAt=idx=>{const lq=checkLiquidation(st,bars[idx].close,mode,contract);if(lq.liquidated){st=normSt(lq);filled.push({...lq.liquidated,bar_idx:idx})}};
 for(let idx=Math.max(0,warm-1);idx<=finalIdx;idx++){
  if((mode==="swing"||mode==="crypto"||mode==="challenge"||mode==="daily"||mode==="us")&&idx>warm-1)st=accrueDay(st,bars[idx].close); // daily 波段規則同計息/借券費
  if(!legacyOrder)liqAt(idx); // 與即時一致：advanceBar 進新根先計息+強平檢查，玩家才在該根下單（舊重播先交易後強平，強平後反手單會誤擋結算）
  while(ti<trades.length&&trades[ti]&&trades[ti].bar_idx===idx){
   const t=trades[ti++];
   const r=applyTrade(st,t.side,Number(t.qty),bars[idx].close,!!t.margin,mode,contract,t.lev);
   st=normSt(r);filled.push({...r.filled,bar_idx:idx});
   if(!legacyOrder)liqAt(idx); // 即時 doTrade 每筆後 checkMaint，重播同步逐筆檢查
  }
  if(legacyOrder)liqAt(idx);
 }
 if(ti<trades.length)throw new Error("交易時間異常");
 let forced=null;
 if(st.qty!==0){
  const side=st.qty>0?"sell":"cover";
  const r=applyTrade(st,side,Math.abs(st.qty),bars[finalIdx].close,mode==="day"&&(side==="cover"||st.loan>0),mode,contract,st.posLev);
  st=normSt(r);forced={...r.filled,bar_idx:finalIdx};filled.push(forced);
 }
 return {finalCash:Math.min(MAX_MONEY,Math.max(0,isFinite(st.cash)?st.cash:MAX_MONEY)),filled,forced}; // 現金封頂 1e300，避免溢位 Infinity 入庫；前後端同引擎同封頂，結算一致
}

/* 房地產地圖目錄（前後端共用同一目錄，後端以此驗證價格，防前端竄改） */
const LAND_WORLD={w:12861,h:3644,vRoads:[508,1045,1582,2119,2656,3193,3730,4267,4804,5372,5909,6446,6983,7520,8057,8594,9131,9668,10205,10742,11279,11816,12353],hRoads:[448,896,1344,1852,2300,2748,3196],roadW:92, // 2026-12-16 擴大至 1000 地塊：原 240 塊（10×4 街廓）位置/編號/價格不變，往東（松山・南港・內湖・汐止）與往南（大安・文山）擴成 24×8 街廓，新區每街廓 5 塊（上排 3＋下排 2 寬塊）共新增 760 塊
 vNames:["基隆路","松仁路","市府路","松智路","松勇路","松勤街","松德路","虎林街","永吉路","八德路","南京東路","民生東路","民權東路","成功路","康寧路","內湖路","港墘路","瑞光路","堤頂大道","舊宗路","南港路","經貿二路","研究院路"],hNames:["忠孝東路","信義路","和平東路","莊敬路","吳興街","木柵路","指南路"]};
const LAND_LANDMARKS={62:["台北101",8e16,"t101"],63:["陶朱隱園",5e16,"twist"],57:["國父紀念館",3e16,"hall"],58:["南山廣場",2.5e16,"tower"],64:["新光三越A11",1.2e16,"mall"],69:["信義威秀",1.2e16,"mall"],52:["市政府",2e16,"hall"],70:["微風信義",1.2e16,"mall"]}; // 地標京級定價（1.2–8 京，獎勵制不開放購買）
/* 新增地標（2026-12-16，照原地標模型風格製圖）：鍵＝"街廓欄,街廓列,塊序"，圖示 key 對應 landmark-data.js */
const LAND_LANDMARKS_NEW={"11,0,1":["台北小巨蛋",3e16,"arena"],"14,0,1":["松山機場",5e16,"airport"],"12,1,4":["饒河夜市",1.5e16,"raohe"],"10,1,0":["松山文創園區",2e16,"songyan"],"16,2,1":["南港展覽館",4e16,"expo"],"15,2,4":["南港車站",3.5e16,"nangangst"],"18,5,1":["中央研究院",2.5e16,"sinica"],"13,3,4":["台北流行音樂中心",3e16,"music"],"1,5,4":["大安森林公園",6e16,"daanpark"],"0,6,1":["國立臺灣大學",4.5e16,"ntu"],"6,4,2":["象山",2e16,"elephant"],"19,0,1":["美麗華摩天輪",3.5e16,"miramar"],"17,1,1":["內湖科學園區",8e16,"neihu"],"12,2,0":["松山慈祐宮",1.8e16,"ciyou"],"20,1,4":["大湖公園",2.5e16,"dahu"],"4,4,3":["四四南村",1.2e16,"south44"]};
const LAND_NAMES=["信義首席公館","冠德信義","皇翔御琚","信義富邦","聯合大於","信義之星","松濤苑","信義國寶","帝璽","文心信義","琢白","國泰信義經貿","松高華廈","逸仙名邸","永吉華廈","松德名邸","虎林公館","吳興華廈","莊敬名邸","光復華廈","仁愛名邸","敦化華廈","復興公館","安和名邸","延吉華廈","大安公館","和平名邸","瑞安華廈","新生公館","建國名邸"];
const LAND_SUFFIX=["","二期","三期","東棟","西棟","A棟","B棟","C棟","四期","五期","南棟","北棟","D棟","E棟","F棟","G棟","H棟","甲區","乙區"]; // 前 4 個順序與原 240 塊命名相同，勿更動
/* 東側擴大區建案名（參考台灣新建案案名風格，40 案名 × 空地/二期/三期＝120 塊，全部唯一） */
const LAND_NAMES_EAST=["德運元鼎","德運安和","敦南詠樂","西華璞園","文心天母","信義聯勤","西華富邦","敦南霖園","台北信義","基泰信義","信義富鼎","昇陽國寶","御之苑","國王與我","維也納廣場","花園城堡","富邦國際館","勤美之森","由鉅大恆","寶輝秋紅谷","聯聚瑞和","謙臻邸","華固名鑄","潤泰敦峰","國泰禾","元利群英","璞真之道","忠泰玉光","富邦藝庭","松裔","敦睦","世界明珠","昆陽","後山埤","永春","象山","玉成","成德","福德","松隆"];
/* 2026-12-16 新增 760 塊案名（40 案名 × 19 後綴，全部唯一；地標塊改用地標名） */
const LAND_NAMES_NEW=["敦南樸真","信義嘉品","松山臻邸","南港馥境","內湖映月","大安逸境","文山翠庭","汐止雲邸","象山晴空","永春澄品","後山埤境","昆陽朗邸","玉成豐年","成德安居","福德新境","松隆雅舍","虎林清風","吳興和風","莊敬靜好","光復晨曦","仁愛圓滿","敦化御品","復興首璽","安和樂居","延吉小築","和平清境","瑞安書香","新生綠意","建國宏圖","基隆河畔","成功臻品","康寧養生","港墘水岸","瑞光映照","堤頂雲端","舊宗新城","經貿首府","研究院旁","木柵茶香","指南山居"];
/* 東側擴大區地段（往松山・南港方向先降後升，南港核心為第二價格中心） */
const LAND_ZONES_EAST=[["邊陲地段",38000000],["松山外圍",30000000],["南港門戶",45000000],["南港精華",8e9],["南港核心",5e12]];
/* 新增區地段定價（2026-12-16）：東區南港/內湖、南方大安/文山、東南汐止/深坑 */
function landZoneNew(c,r){
 if(r<4)return c<=12?["南港核心",5e12,"南港區"]:c<=16?["內湖科技園區",2e12,"內湖區"]:c<=20?["內湖精華",5e9,"內湖區"]:["汐止門戶",45000000,"汐止區"];
 if(c<10)return r===4?["信義南段",8.5e9,"信義區"]:r===5?(c<5?["大安精華",20e12,"大安區"]:["信義外圍",6e9,"信義區"]):r===6?["文山門戶",2.5e8,"文山區"]:["文山精華",38000000,"文山區"];
 return c<=13?["南港南段",7e9,"南港區"]:c<=17?["汐止精華",55000000,"汐止區"]:c<=20?["汐止門戶",42000000,"汐止區"]:["深坑門戶",30000000,"深坑區"];
}
/* 地產四級定價（2026-12-16 Huang 定）：京級 ≥1 京（地標＋信義核心）、兆級 ≥1 兆（市府商圈/信義精華/大安精華/南港核心/內湖科技園區）、億級 ≥1 億（精華外圍）、千萬級 <1 億（邊陲外圍）；同地段 ±18%，依量級取整（京 0.01 京、兆 0.01 兆、億/千萬 100 萬） */
const landTierOf=price=>price>=1e16?"京級":price>=1e12?"兆級":price>=1e8?"億級":"千萬級";
const landTierPrice=(base,vary)=>{const unit=base>=1e16?1e14:base>=1e12?1e10:1000000;return Math.round(base*vary/unit)*unit};
function landPlots(){
 const xs=[0,...LAND_WORLD.vRoads,LAND_WORLD.w],ys=[0,...LAND_WORLD.hRoads,LAND_WORLD.h],plots=[];
 let newBlock=0;
 for(let r=0;r<ys.length-1;r++)for(let c=0;c<xs.length-1;c++){
  const old=c<10&&r<4; // 原 240 塊範圍：座標/編號/名稱/價格與擴大前完全相同
  const x0=c===0?31:xs[c]+LAND_WORLD.roadW/2+14;
  const x1=old?(c===9?5312-31:xs[c+1]-LAND_WORLD.roadW/2-14):(c===9?5312-31:c===xs.length-2?LAND_WORLD.w-31:xs[c+1]-LAND_WORLD.roadW/2-14);
  const y0=r===0?60:ys[r]+LAND_WORLD.roadW/2+14;
  const y1=old?(r===3?1792-60:ys[r+1]-LAND_WORLD.roadW/2-14):(r===3?1792-60:r===ys.length-2?LAND_WORLD.h-60:ys[r+1]-LAND_WORLD.roadW/2-14);
  const gap=12;
  if(old){
   const cols=3,rows=2,lw=(x1-x0-gap*(cols-1))/cols,lh=(y1-y0-gap*(rows-1))/rows;
   const baseId=c<5?(r*5+c)*6:120+(r*5+(c-5))*6;
   for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const id=baseId+j*cols+i;
    const x=x0+i*(lw+gap),y=y0+j*(lh+gap),cx=x+lw/2,cy=y+lh/2;
    const dist=Math.hypot(cx-1314,cy-896)/1700,lm=LAND_LANDMARKS[id];
    const zone=c<5?(dist<0.20?["信義核心",2.5e16]:dist<0.35?["市府商圈",60e12]:dist<0.50?["信義精華",15e12]:dist<0.68?["信義外圍",6e9]:["邊陲地段",38000000]):LAND_ZONES_EAST[c-5];
    const vary=0.82+(((id*2654435761)>>>0)%1000)/1000*0.36;
    const price=lm?lm[1]:landTierPrice(zone[1],vary);
    const name=lm?lm[0]:c<5?(LAND_NAMES[id%LAND_NAMES.length].replace(/華廈|公館|名邸|大樓/g,"")+"空地"+LAND_SUFFIX[Math.floor(id/LAND_NAMES.length)%LAND_SUFFIX.length])
     :(LAND_NAMES_EAST[(id-120)%LAND_NAMES_EAST.length]+"空地"+["","二期","三期"][Math.floor((id-120)/LAND_NAMES_EAST.length)]);
    plots.push({id,name,x:Math.round(x),y:Math.round(y),w:Math.round(lw),h:Math.round(lh),type:lm?"landmark":"land",shape:lm?lm[2]:null,price,tier:landTierOf(price),zone:lm?"地標":zone[0],district:c<5?"信義區":"松山・南港",rentRate:lm?0.0000015:0,seed:(id*2654435761)>>>0});
   }
  }else{
   // 新區街廓 5 塊：上排 3 塊（131×158）＋下排 2 寬塊（202×158），編號 240~999 連續
   const lw=(x1-x0-gap*2)/3,lh=(y1-y0-gap)/2,bw=(x1-x0-gap)/2;
   const cells=[[x0,y0,lw],[x0+lw+gap,y0,lw],[x0+(lw+gap)*2,y0,lw],[x0,y0+lh+gap,bw],[x0+bw+gap,y0+lh+gap,bw]];
   const zone=landZoneNew(c,r);
   cells.forEach((cell,k)=>{
    const id=240+newBlock*5+k,n=id-240;
    const lm=LAND_LANDMARKS_NEW[c+","+r+","+k];
    const vary=0.82+(((id*2654435761)>>>0)%1000)/1000*0.36;
    const price=lm?lm[1]:landTierPrice(zone[1],vary);
    const name=lm?lm[0]:LAND_NAMES_NEW[n%LAND_NAMES_NEW.length]+"空地"+LAND_SUFFIX[Math.floor(n/LAND_NAMES_NEW.length)%LAND_SUFFIX.length];
    plots.push({id,name,x:Math.round(cell[0]),y:Math.round(cell[1]),w:Math.round(cell[2]),h:Math.round(lh),type:lm?"landmark":"land",shape:lm?lm[2]:null,price,tier:landTierOf(price),zone:lm?"地標":zone[0],district:zone[2],rentRate:lm?0.0000015:0,seed:(id*2654435761)>>>0});
   });
   newBlock++;
  }
 }
 return plots.sort((a,b)=>a.id-b.id); // 陣列順序＝編號，前端以 plots[id] 對應後端資料
}
const LAND_PLOTS=landPlots();
const landPlot=id=>LAND_PLOTS.find(p=>p.id===Number(id))||null;
/* 可選建築類型（Huang 提供 7 種建物圖，各 Lv.1~5）：建造成本依現實金額固定定價，後端以此驗證。
   精緻住宅依地段 1~2 千萬（見 landBuildBase）；其餘固定：住宅大樓 1 億、商辦 10 億、購物中心 50 億、科技園區 500 億、豪華酒店 30 億、金融總部 300 億 */
const LAND_BUILDINGS={
 townhouse:{name:"精緻住宅",icon:"🏡",cost:15000000,rentRate:0.06,hue:24},
 apartment:{name:"住宅大樓",icon:"🏢",cost:100000000,rentRate:0.08,hue:212},
 office:{name:"商業辦公大樓",icon:"🏙️",cost:1000000000,rentRate:0.10,hue:222},
 mall:{name:"購物中心",icon:"🛍️",cost:5000000000,rentRate:0.11,hue:320},
 tech:{name:"科技園區",icon:"💠",cost:50000000000,rentRate:0.125,hue:196},
 hotel:{name:"豪華酒店",icon:"🏨",cost:3000000000,rentRate:0.14,hue:44},
 finance:{name:"金融總部",icon:"🏦",cost:30000000000,rentRate:0.17,hue:262}};
const LAND_MAX_LEVEL=5;
const LAND_RENT_MULT=[0,1,1.9,3.2,5,8];       // Lv.1~5 租金倍率（視覺高度同步成長）
const LAND_UPGRADE_MULT=[0,1.2,2,3.2,5];        // Lv.1→2 … Lv.4→5 升級成本（×建造成本基準）
// 建造成本基準：精緻住宅依地段 1,000 萬~2,000 萬（地價越高成本越高）；其餘類型固定現實金額
const landBuildBase=(plot,type)=>{
 const b=LAND_BUILDINGS[type]||LAND_BUILDINGS.apartment;
 if(type==="townhouse")return Math.round((10000000+Math.min(10000000,plot.price*0.03))/100000)*100000;
 return b.cost;
};
// 蓋房租金：以建造成本為基準 6%–17%/日（2026-12-15 提高 10 倍，成本越高租金越高）；地標租金價格 0.00015%/日；未蓋房（level 0）租金 0
const landRentPerDay=(plot,level,type)=>{
 if(plot.type==="landmark")return Math.round(plot.price*0.0000015); // 地標京級定價，租金改價格 0.00015%/日（台北101 約 1,200 億/日），避免京級價格×1.5% 爆量
 const lv=Math.max(0,Math.min(LAND_MAX_LEVEL,level||0));if(lv<=0)return 0;
 const b=LAND_BUILDINGS[type]||LAND_BUILDINGS.apartment;
 return Math.round(landBuildBase(plot,type)*b.rentRate*LAND_RENT_MULT[lv]);
};
// 建造/升級成本：level 0→1 為建造成本基準；升級依倍率同步調高（Lv.1→2 ×1.2、→3 ×2、→4 ×3.2、→5 ×5）
const landBuildCost=(plot,level,type)=>{
 const base=landBuildBase(plot,type);
 if(level<=0)return base;
 return Math.round(base*(LAND_UPGRADE_MULT[level]||5));
};
const T4Engine={LAND_WORLD,LAND_PLOTS,LAND_BUILDINGS,LAND_MAX_LEVEL,LAND_RENT_MULT,landPlot,landRentPerDay,landBuildCost,EVENTS,US_EVENTS,CRYPTO_EVENTS,FUTURES_EVENTS,US_STOCKS,CRYPTO_LIST,FX_RATE,LEVS,modeStock,WARM,TOTAL,FEE,TAX,MARGIN_RATIO,SHORT_MARGIN,FUTURES,modeCfg,rng,genBars,genBarsV1,genBarsV2,ENGINE_VER,engVerOf,applyTrade,applyFuturesTrade,replaySession,equityOf,unrealizedPnl,maintenanceOf,accrueDay,checkLiquidation,liqPrice,normSt,MAX_MONEY};
if(typeof module!=="undefined"&&module.exports)module.exports=T4Engine;
