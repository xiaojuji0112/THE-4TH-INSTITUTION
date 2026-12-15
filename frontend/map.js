/* 房地產地圖（獨立模組）：Canvas 2D 俯視、拖拽/縮放、2.5D 建築、LOD 標籤。
   地塊目錄與價格來自共用引擎 LAND_PLOTS；持有人/買賣/租金以後端為準。 */
(function(){
const W=T4Engine.LAND_WORLD,plots=T4Engine.LAND_PLOTS.map(p=>({...p,owner:null,mine:false,listPrice:null,level:p.type==='landmark'?1:0,buildingType:null,rentPerDay:0}));
/* 建物圖（Huang 提供 7 種×Lv.1~5，裁切去背後懶載入；未載入時用程式繪製備援） */
const spriteImgs={};let spritesLoading=false;
function ensureSprites(){if(spritesLoading||window.T4_BUILDINGS)return;spritesLoading=true;
 const sc=document.createElement('script');sc.src='frontend/building-data.js?v=123';
 sc.onload=()=>{Object.entries(window.T4_BUILDINGS||{}).forEach(([k,src])=>{const im=new Image();im.onload=()=>draw();im.src=src;spriteImgs[k]=im})};
 document.head.appendChild(sc)}
let cam={x:1200,y:850,scale:.32},sel=null,loaded=false,loading=false,raf=0;
const cv=()=>$('mapCanvas'),ctx=()=>cv().getContext('2d');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function resize(){const c=cv(),r=c.parentElement.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1);
 c.width=Math.max(1,Math.round(r.width*d));c.height=Math.max(1,Math.round(r.height*d));c.style.width=r.width+'px';c.style.height=r.height+'px';draw()}
function view(){const c=cv(),d=Math.min(2,devicePixelRatio||1);return{w:c.width/d,h:c.height/d}}
function clampCam(){const v=view(),hw=v.w/cam.scale/2,hh=v.h/cam.scale/2;
 cam.x=hw>=W.w/2?W.w/2:clamp(cam.x,hw-160,W.w-hw+160);
 cam.y=hh>=W.h/2?W.h/2:clamp(cam.y,hh-160,W.h-hh+160)}
function toWorld(px,py){const v=view();return{x:cam.x+(px-v.w/2)/cam.scale,y:cam.y+(py-v.h/2)/cam.scale}}
function draw(){cancelAnimationFrame(raf);raf=requestAnimationFrame(render)}
function rr(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
function render(){
 const c=cv();if(!c||$('mapView').classList.contains('hidden'))return;
 clampCam();const g=ctx(),d=Math.min(2,devicePixelRatio||1),v=view();
 g.setTransform(d,0,0,d,0,0);
 const bg=g.createLinearGradient(0,0,0,v.h);bg.addColorStop(0,'#0b1526');bg.addColorStop(1,'#07101f');
 g.fillStyle=bg;g.fillRect(0,0,v.w,v.h);
 g.translate(v.w/2,v.h/2);g.scale(cam.scale,cam.scale);g.translate(-cam.x,-cam.y);
 // 地面街廓
 g.fillStyle='#12233a';g.fillRect(-200,-200,W.w+400,W.h+400);
 g.fillStyle='#162c47';g.fillRect(0,0,W.w,W.h);
 drawRoads(g);
 // 依 y 排序畫建築（近處蓋遠處）
 [...plots].sort((a,b)=>a.y-b.y).forEach(p=>drawPlot(g,p));
 drawRoadNames(g);
 if(cam.scale>=.34)plots.forEach(p=>drawLabel(g,p));
 if(sel)drawLabel(g,sel,true);
}
function drawRoads(g){
 const rw=W.roadW;
 // 人行道
 g.fillStyle='#3a465c';
 W.vRoads.forEach(x=>g.fillRect(x-rw/2-14,-60,rw+28,W.h+120));
 W.hRoads.forEach(y=>g.fillRect(-60,y-rw/2-14,W.w+120,rw+28));
 // 柏油
 g.fillStyle='#232a35';
 W.vRoads.forEach(x=>g.fillRect(x-rw/2,-60,rw,W.h+120));
 W.hRoads.forEach(y=>g.fillRect(-60,y-rw/2,W.w+120,rw));
 g.fillStyle='rgba(255,255,255,.045)';
 W.vRoads.forEach(x=>g.fillRect(x-rw/2,-60,rw/2,W.h+120));
 W.hRoads.forEach(y=>g.fillRect(-60,y-rw/2,W.w+120,rw/2));
 // 黃色雙實線
 g.strokeStyle='#e8b93c';g.lineWidth=3;
 W.vRoads.forEach(x=>[-5,5].forEach(o=>{g.beginPath();g.moveTo(x+o,-60);g.lineTo(x+o,W.h+60);g.stroke()}));
 W.hRoads.forEach(y=>[-5,5].forEach(o=>{g.beginPath();g.moveTo(-60,y+o);g.lineTo(W.w+60,y+o);g.stroke()}));
 // 白色虛線車道
 g.strokeStyle='rgba(240,245,255,.75)';g.lineWidth=3;g.setLineDash([26,22]);
 W.vRoads.forEach(x=>[-rw/4,rw/4].forEach(o=>{g.beginPath();g.moveTo(x+o,-60);g.lineTo(x+o,W.h+60);g.stroke()}));
 W.hRoads.forEach(y=>[-rw/4,rw/4].forEach(o=>{g.beginPath();g.moveTo(-60,y+o);g.lineTo(W.w+60,y+o);g.stroke()}));
 g.setLineDash([]);
 // 斑馬線
 g.fillStyle='rgba(245,248,255,.82)';
 W.vRoads.forEach(x=>W.hRoads.forEach(y=>{
  for(let i=-3;i<=3;i++){g.fillRect(x+i*12-4,y-rw/2-24,8,18);g.fillRect(x+i*12-4,y+rw/2+6,8,18);
   g.fillRect(x-rw/2-24,y+i*12-4,18,8);g.fillRect(x+rw/2+6,y+i*12-4,18,8)}
 }));
}
function drawRoadNames(g){
 if(cam.scale<.22)return;
 g.fillStyle='rgba(220,232,255,.72)';g.font='700 25px "Microsoft JhengHei",sans-serif';g.textAlign='center';
 W.hRoads.forEach((y,i)=>{for(let x=180;x<W.w;x+=620)g.fillText(W.hNames[i],x,y+34)});
 g.save();
 W.vRoads.forEach((x,i)=>{for(let y=150;y<W.h;y+=560){g.save();g.translate(x-30,y);g.rotate(-Math.PI/2);g.fillText(W.vNames[i],0,0);g.restore()}});
 g.restore();
}
function seeded(p,n){let a=(p.seed+n*1013904223)>>>0;a=Math.imul(a^a>>>15,2246822519);return((a^a>>>13)>>>0)/4294967296}
function drawPlot(g,p){
 const owned=!!p.owner;
 // 地塊底（只畫在地塊範圍內，不外擴到人行道/馬路）
 g.fillStyle=p.mine?'#274b2e':owned?'#20334f':'#1c3d2c';rr(g,p.x,p.y,p.w,p.h,8);g.fill();
 if(p.type!=='landmark'&&p.level===0){drawEmpty(g,p)}
 else if(p.shape)drawLandmark(g,p);
 else drawBuilding(g,p);
 if(p.level>=5&&p.type!=='landmark'){const bx=p.x+p.w/2,by=p.y+p.h-14;
  g.fillStyle='rgba(20,14,2,.92)';rr(g,bx-42,by-11,84,22,11);g.fill();
  g.strokeStyle='#f5c542';g.lineWidth=1.6;g.stroke();
  g.fillStyle='#ffd968';g.font='900 13px sans-serif';g.textAlign='center';g.fillText('★ Lv.5 MAX',bx,by+5)}
 if(sel&&sel.id===p.id){g.strokeStyle='#f5c542';g.lineWidth=4/cam.scale;rr(g,p.x+2,p.y+2,p.w-4,p.h-4,8);g.stroke()}
 if(p.listPrice){g.fillStyle='#f5c542';g.beginPath();g.arc(p.x+p.w-3,p.y+3,9,0,7);g.fill();
  g.fillStyle='#1a1405';g.font='900 13px sans-serif';g.textAlign='center';g.fillText('售',p.x+p.w-3,p.y+8)}
}
function drawEmpty(g,p){
 const grad=g.createLinearGradient(p.x,p.y,p.x,p.y+p.h);grad.addColorStop(0,'#2e6b3e');grad.addColorStop(1,'#1e4d2c');
 g.fillStyle=grad;rr(g,p.x,p.y,p.w,p.h,6);g.fill();
 g.strokeStyle='rgba(255,255,255,.14)';g.lineWidth=2;
 for(let i=1;i<4;i++){g.beginPath();g.moveTo(p.x+p.w*i/4,p.y+4);g.lineTo(p.x+p.w*i/4,p.y+p.h-4);g.stroke()}
 // 工地圍籬（黃黑斜紋）
 g.save();rr(g,p.x,p.y,p.w,p.h,6);g.clip();
 g.fillStyle='rgba(245,197,66,.9)';
 for(let x=p.x-p.h;x<p.x+p.w;x+=22){g.save();g.translate(x,p.y+p.h-13);g.rotate(-.6);g.fillRect(0,0,11,26);g.restore()}
 g.fillStyle='rgba(20,24,32,.92)';g.fillRect(p.x,p.y+p.h-13,p.w,4);g.restore();
 if(cam.scale<.5&&!(sel&&sel.id===p.id)){g.fillStyle='rgba(255,255,255,.75)';g.font='700 17px "Microsoft JhengHei",sans-serif';g.textAlign='center';
 g.fillText('空地',p.x+p.w/2,p.y+p.h/2+6)}
}
function spriteFor(p){return p.buildingType&&p.level>0?spriteImgs[p.buildingType+p.level]:null}
function spriteW(p){return p.w*(1.02+Math.max(0,p.level-1)*.045)}
function buildingH(p){
 if(p.type==='landmark')return p.shape==='t101'?265:p.shape==='twist'?205:p.shape==='tower'?200:p.shape==='hall'?118:118;
 if(p.level<=0)return 8;
 const im=spriteFor(p);
 if(im&&im.complete&&im.naturalWidth)return spriteW(p)*im.naturalHeight/im.naturalWidth;
 return 62+p.level*46;
}
function drawBuilding(g,p){
 const im=spriteFor(p);
 if(im&&im.complete&&im.naturalWidth){
  const w=spriteW(p),h=w*im.naturalHeight/im.naturalWidth;
  const x=p.x+p.w/2-w/2,y=p.y+p.h-h+8;
  g.fillStyle='rgba(0,0,0,.35)';g.beginPath();g.ellipse(p.x+p.w/2,p.y+p.h+4,p.w*.52,11,0,0,7);g.fill();
  if(p.mine){g.save();g.shadowColor='rgba(74,222,128,.55)';g.shadowBlur=16}
  g.drawImage(im,x,y,w,h);
  if(p.mine)g.restore();
  return;
 }
 const h=buildingH(p),inset=7,x=p.x+inset,y=p.y+inset,w=p.w-inset*2,dep=p.h-inset*2,top=y-h*.55,dx=h*.28;
 const hue=(T4Engine.LAND_BUILDINGS[p.buildingType]||{}).hue??[212,222,196,262,18,44][p.id%6];
 // 投影
 g.fillStyle='rgba(0,0,0,.38)';rr(g,x+dx*.7,y+dep*.35,w,dep*.72,7);g.fill();
 // 右側面
 g.fillStyle=`hsl(${hue} 34% ${p.mine?30:23}%)`;
 g.beginPath();g.moveTo(x+w,top);g.lineTo(x+w+dx,top+h*.28);g.lineTo(x+w+dx,y+dep+h*.28);g.lineTo(x+w,y+dep);g.closePath();g.fill();
 // 正面
 const fg=g.createLinearGradient(x,top,x,y+dep);fg.addColorStop(0,`hsl(${hue} 38% ${p.mine?38:30}%)`);fg.addColorStop(1,`hsl(${hue} 42% 17%)`);
 g.fillStyle=fg;g.fillRect(x,top,w,dep+h*.55);
 // 屋頂（2.5D 厚度）
 const rg=g.createLinearGradient(x,top,x+w,top);rg.addColorStop(0,`hsl(${hue} 30% 52%)`);rg.addColorStop(1,`hsl(${hue} 34% 38%)`);
 g.fillStyle=rg;g.beginPath();g.moveTo(x,top);g.lineTo(x+dx,top-h*.28);g.lineTo(x+w+dx,top-h*.28);g.lineTo(x+w,top);g.closePath();g.fill();
 g.strokeStyle=p.mine?'#4ade80':p.owner?'rgba(122,162,255,.65)':'rgba(245,197,66,.55)';g.lineWidth=2;g.stroke();
 // 發光窗戶
 const cols=Math.max(2,Math.floor(w/17)),rows=Math.max(3,Math.floor((dep+h*.55)/19));
 for(let r=0;r<rows;r++)for(let cix=0;cix<cols;cix++){
  const lit=seeded(p,r*31+cix*7)>(.62-p.level*.07);
  g.fillStyle=lit?'rgba(255,214,120,.92)':'rgba(150,190,235,.28)';
  g.fillRect(x+6+cix*(w-10)/cols,top+7+r*(dep+h*.55-12)/rows,Math.max(4,(w-10)/cols-5),7);
 }
}
function drawLandmark(g,p){
 const cx=p.x+p.w/2,base=p.y+p.h-6;
 g.fillStyle='rgba(0,0,0,.42)';g.beginPath();g.ellipse(cx+18,base+6,p.w*.58,14,0,0,7);g.fill();
 // 等角地台（2.5D 立體底座）
 const bw=p.w*.96,bh=26;
 g.fillStyle='#2a3a56';g.beginPath();g.moveTo(cx-bw/2,base-bh/2);g.lineTo(cx,base-bh);g.lineTo(cx+bw/2,base-bh/2);g.lineTo(cx,base);g.closePath();g.fill();
 g.fillStyle='#1c2a44';g.beginPath();g.moveTo(cx-bw/2,base-bh/2);g.lineTo(cx,base);g.lineTo(cx,base+9);g.lineTo(cx-bw/2,base-bh/2+9);g.closePath();g.fill();
 g.fillStyle='#141f33';g.beginPath();g.moveTo(cx+bw/2,base-bh/2);g.lineTo(cx,base);g.lineTo(cx,base+9);g.lineTo(cx+bw/2,base-bh/2+9);g.closePath();g.fill();
 g.strokeStyle=p.mine?'rgba(74,222,128,.8)':'rgba(245,197,66,.55)';g.lineWidth=2;
 g.beginPath();g.moveTo(cx-bw/2,base-bh/2);g.lineTo(cx,base-bh);g.lineTo(cx+bw/2,base-bh/2);g.lineTo(cx,base);g.closePath();g.stroke();
 g.save();g.shadowColor='rgba(245,197,66,.35)';g.shadowBlur=18;
 if(p.shape==='t101'){
  let y=base,w=p.w*.62;
  for(let i=0;i<8;i++){const hh=25,ww=w*(1-i*.075);
   const gr=g.createLinearGradient(cx-ww/2,y-hh,cx+ww/2,y);gr.addColorStop(0,'#3d7f8c');gr.addColorStop(.55,'#69b7a8');gr.addColorStop(1,'#245c68');
   g.fillStyle=gr;g.beginPath();g.moveTo(cx-ww/2,y);g.lineTo(cx-ww*.42,y-hh);g.lineTo(cx+ww*.42,y-hh);g.lineTo(cx+ww/2,y);g.closePath();g.fill();
   g.fillStyle='rgba(255,224,150,.9)';g.fillRect(cx-ww*.42,y-hh,ww*.84,3);y-=hh}
  g.strokeStyle='#bfe8dc';g.lineWidth=4;g.beginPath();g.moveTo(cx,y);g.lineTo(cx,y-58);g.stroke();
 }else if(p.shape==='twist'){
  for(let i=0;i<11;i++){const y=base-i*17,off=Math.sin(i/10*Math.PI)*13,w=p.w*.58*(1-Math.abs(i-5)*.018);
   g.fillStyle=i%2?'#4c6f8f':'#6f96ad';rr(g,cx-w/2+off,y-17,w,17,4);g.fill();
   g.fillStyle='rgba(140,220,190,.75)';g.fillRect(cx-w/2+off+4,y-12,w-8,3)}
 }else if(p.shape==='hall'){
  g.fillStyle='#d8d2c2';g.fillRect(p.x+8,base-48,p.w-16,48);
  g.fillStyle='#8b93a3';for(let i=0;i<5;i++)g.fillRect(p.x+14+i*(p.w-28)/4,base-44,6,40);
  g.fillStyle='#c84f3d';g.beginPath();g.moveTo(p.x+2,base-48);g.lineTo(cx,base-92);g.lineTo(p.x+p.w-2,base-48);g.closePath();g.fill();
  g.fillStyle='#e8b93c';g.fillRect(cx-3,base-108,6,18);
 }else{ // tower / mall
  const h=p.shape==='tower'?196:112,w=p.w*.72,x=cx-w/2,top=base-h;
  const gr=g.createLinearGradient(x,top,x+w,base);gr.addColorStop(0,'#546f9e');gr.addColorStop(1,'#22365c');
  g.fillStyle=gr;rr(g,x,top,w,h,8);g.fill();
  g.fillStyle='rgba(255,214,120,.9)';
  for(let r=0;r<Math.floor(h/22);r++)for(let cix=0;cix<4;cix++)if(seeded(p,r*13+cix)>.35)g.fillRect(x+8+cix*(w-14)/4,top+10+r*22,(w-14)/4-6,9);
  g.strokeStyle='#f5c542';g.lineWidth=3;rr(g,x,top,w,h,8);g.stroke();
 }
 g.restore();
 // 地標金色星標
 g.fillStyle='#ffd968';g.font='900 17px sans-serif';g.textAlign='center';
 g.fillText('★',cx,base-buildingH(p)-8);
}
/* 空地標籤黑框只畫在空地範圍內（不壓到馬路）：文字依地塊寬換行、字級依地塊高縮小 */
function drawEmptyLabel(g,p,lines,force){
 const maxW=p.w-8,maxH=p.h-8;
 let fs=force?16:15,wrapped=[],w=0,h=0;
 for(;fs>=9;fs--){
  g.font=`700 ${fs}px "Microsoft JhengHei",sans-serif`;
  wrapped=[];
  lines.forEach((t,li)=>{
   let cur='';
   for(const ch of t){
    if(cur&&g.measureText(cur+ch).width>maxW-14){wrapped.push({t:cur,li});cur=ch}
    else cur+=ch;
   }
   if(cur)wrapped.push({t:cur,li});
  });
  w=Math.min(maxW,Math.max(...wrapped.map(o=>g.measureText(o.t).width))+16);
  h=wrapped.length*(fs+4)+10;
  if(h<=maxH)break;
 }
 const x=p.x+(p.w-w)/2,y=p.y+4;
 g.fillStyle='rgba(8,15,30,.88)';rr(g,x,y,w,h,9);g.fill();
 g.strokeStyle=p.mine?'#4ade80':'rgba(245,197,66,.7)';g.lineWidth=1.6;g.stroke();
 g.textAlign='center';
 wrapped.forEach((o,i)=>{g.fillStyle=o.li===0?'#fff':o.li===1?'#f5c542':'#aebbd6';
  g.font=`${o.li===0?800:600} ${o.li===0?fs:fs-2}px "Microsoft JhengHei",sans-serif`;
  g.fillText(o.t,x+w/2,y+fs+3+i*(fs+4))});
}
function drawLabel(g,p,force){
 if(!force&&cam.scale<.5&&p.type!=='landmark')return;
 const price=p.listPrice||p.price;
 const bt=T4Engine.LAND_BUILDINGS[p.buildingType];
 const sub=p.type==='landmark'?'地標':p.level>0?((bt?bt.name:'建築')+' Lv.'+p.level+(p.level>=5?' ★MAX':'')):'空地';
 const lines=[p.name,fmt(price)+(p.listPrice?'（掛牌）':''),sub+'・'+(p.owner?('持有者：'+p.owner):'系統出售')];
 if(p.type!=='landmark'&&p.level===0){drawEmptyLabel(g,p,lines,force);return}
 const fs=force?17:15;g.font=`700 ${fs}px "Microsoft JhengHei",sans-serif`;
 const w=Math.max(...lines.map(t=>g.measureText(t).width))+20,h=lines.length*(fs+5)+12;
 const x=clamp(p.x+p.w/2-w/2,4,W.w-w-4),y=Math.max(4,p.y-buildingH(p)-h-16);
 g.fillStyle='rgba(8,15,30,.88)';rr(g,x,y,w,h,9);g.fill();
 g.strokeStyle=p.mine?'#4ade80':'rgba(245,197,66,.7)';g.lineWidth=1.6;g.stroke();
 g.textAlign='center';
 lines.forEach((t,i)=>{g.fillStyle=i===0?'#fff':i===1?'#f5c542':'#aebbd6';
  g.font=`${i===0?800:600} ${i===0?fs:fs-2}px "Microsoft JhengHei",sans-serif`;
  g.fillText(t,x+w/2,y+fs+4+i*(fs+5))});
}
function applyData(d){
 (d.plots||[]).forEach(r=>{const p=plots[r.id];if(p)Object.assign(p,r)});
 if($('mapCash'))$('mapCash').textContent=fmt(d.cash);
 if($('mapCoins'))$('mapCoins').textContent=(d.coins||0).toLocaleString();
 if($('mapMine'))$('mapMine').textContent=(d.myCount||0)+' 處・'+fmt(d.myValue||0);
 const me=cacheGet('home');if(me){me.cash=d.cash;me.coins=d.coins;me.landCount=d.myCount;cacheSet('home',me);renderHome(me)}
 if(sel)sel=plots[sel.id];
 renderPanel();draw();
}
async function loadMap(){
 if(loading)return;loading=true;
 try{const d=await api('/lands');loaded=true;applyData(d);
  const got=(d.claimedRent||0)+(d.claimedPending||0);
  if(got>0)toast('🏠 房地產入帳 '+fmt(got)+(d.claimedRent?'（含租金 '+fmt(d.claimedRent)+'）':''));
 }catch(e){toast('地圖載入失敗：'+e.message)}
 finally{loading=false;resize()}
}
function panelBtn(id,label,cls,fn,disabled){
 return `<button type="button" class="map-btn ${cls||''}" data-act="${id}" ${disabled?'disabled':''}>${label}</button>`;
}
function renderPanel(){
 const el=$('mapPanel');if(!el)return;
 if(!sel){el.innerHTML='<div class="map-panel-empty">點擊任意地塊：買地 → 自選建築蓋房 → 收租，建築可升級至 Lv.5</div>';return}
 const p=sel,price=p.listPrice||p.price;
 const bt=T4Engine.LAND_BUILDINGS[p.buildingType];
 const typeName=p.type==='landmark'?'地標':p.level>0?((bt?bt.icon+' '+bt.name:'建築')+' Lv.'+p.level+(p.level>=5?' ★MAX':'')):(p.mine?'已購空地（未開發）':'空地');
 const rent=p.rentPerDay||T4Engine.landRentPerDay(p,p.level,p.buildingType);
 let actions='',picker='';
 if(!p.owner)actions=panelBtn('buy','購買 '+(p.type==='landmark'?'地標 ':'空地 ')+fmt(price),'gold');
 else if(p.mine){
  if(p.type!=='landmark'&&p.level===0){
   picker='<div class="map-picker"><div class="map-picker-title">選擇建築類型（蓋房後開始收租）</div><div class="map-picker-row">'
    +Object.entries(T4Engine.LAND_BUILDINGS).map(([key,b])=>{
      const cost=T4Engine.landBuildCost(p,0,key),r=T4Engine.landRentPerDay(p,1,key);
      return `<button type="button" class="map-build-card" data-act="build" data-type="${key}"><span class="mb-icon">${b.icon}</span><b>${b.name}</b><span>建造 ${fmt(cost)}</span><span class="mb-rent">租金 ${fmt(r)}/日</span></button>`}).join('')
    +'</div></div>';
  }else if(p.type!=='landmark'&&p.level<T4Engine.LAND_MAX_LEVEL){
   const cost=T4Engine.landBuildCost(p,p.level,p.buildingType);
   const nextRent=T4Engine.landRentPerDay(p,p.level+1,p.buildingType);
   actions+=panelBtn('build','升級 Lv.'+(p.level+1)+' '+fmt(cost)+'（租金→'+fmt(nextRent)+'/日）','gold');
  }else if(p.type!=='landmark')actions+='<span class="map-max">★ Lv.5 滿級</span>';
  actions+=p.listPrice?panelBtn('unlist','取消掛牌'):panelBtn('list','掛牌出售');
 }else{
  actions=p.listPrice?panelBtn('buy','購買掛牌 '+fmt(p.listPrice),'gold'):panelBtn('force','強制收購 '+fmt(p.price*2),'danger');
 }
 el.innerHTML=`<button type="button" class="map-panel-x" data-act="close">✕</button>
  <div class="map-panel-main"><b>${esc(p.name)}</b><span>${typeName}・信義區</span>
  <div class="map-panel-grid"><div><span>價格</span><b>${fmt(price)}</b></div>
  <div><span>持有者</span><b>${p.owner?esc(p.owner)+(p.mine?'（你）':''):'系統出售'}</b></div>
  <div><span>租金/日</span><b>${p.type!=='landmark'&&p.level===0?'蓋房後產生':fmt(rent)}</b></div></div>
  ${picker}</div>
  <div class="map-panel-actions">${actions}</div>`;
}
async function act(kind,btype){
 if(kind==='close'){sel=null;renderPanel();draw();return}
 if(!sel)return;
 try{
  let d;
  if(kind==='buy')d=await api('/lands/buy',{plotId:sel.id});
  else if(kind==='force'){if(!confirm('以 2 倍價 '+fmt(sel.price*2)+' 強制收購「'+sel.name+'」？'))return;
   d=await api('/lands/buy',{plotId:sel.id,force:true})}
  else if(kind==='build'){
   const bt=T4Engine.LAND_BUILDINGS[btype||sel.buildingType];
   const cost=T4Engine.landBuildCost(sel,sel.level,btype||sel.buildingType);
   const label=sel.level===0?('建造「'+(bt?bt.name:'建築')+'」Lv.1'):'升級至 Lv.'+(sel.level+1);
   if(!confirm(label+'，花費 '+fmt(cost)+'？'))return;
   d=await api('/lands/build',{plotId:sel.id,buildingType:btype||sel.buildingType||undefined})}
  else if(kind==='unlist')d=await api('/lands/list',{plotId:sel.id,price:null});
  else if(kind==='list'){
   const v=prompt('掛牌價（上限原價 10 倍：'+fmt(sel.price*10)+'）',String(Math.round(sel.price*1.5)));
   if(v==null)return;const price=Number(String(v).replace(/[,，\s]/g,''));
   if(!price||price<=0)return alert('請輸入正確金額');
   d=await api('/lands/list',{plotId:sel.id,price});
  }
  applyData(d);
  toast(kind==='buy'||kind==='force'?'🏠 已買下「'+sel.name+'」'+(sel.type==='landmark'?'':'，點地塊選擇建築蓋房'):kind==='build'?'🏗️ 建造完成 Lv.'+sel.level+(sel.level>=5?' ★MAX':'')+'，開始收租':kind==='list'?'已掛牌出售':'已取消掛牌');
 }catch(e){alert(e.message);loadMap()}
}
function bind(){
 const c=cv();if(!c||c._bound)return;c._bound=true;
 const pointers=new Map();let down=null,pinch=null;
 c.style.touchAction='none';
 c.addEventListener('pointerdown',e=>{c.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY});
  if(pointers.size===1)down={x:e.offsetX,y:e.offsetY,t:Date.now(),moved:false};
  if(pointers.size===2){const a=[...pointers.values()];pinch={d:Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y),scale:cam.scale,cx:(a[0].x+a[1].x)/2,cy:(a[0].y+a[1].y)/2};down=null}});
 c.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;
  const prev=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY});
  if(pointers.size===2&&pinch){const a=[...pointers.values()],d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);
   const cx=(a[0].x+a[1].x)/2,cy=(a[0].y+a[1].y)/2,before=toWorld(cx,cy);
   cam.scale=clamp(pinch.scale*d/Math.max(1,pinch.d),.12,1.6);
   const after=toWorld(cx,cy);cam.x+=before.x-after.x;cam.y+=before.y-after.y;draw();return}
  if(pointers.size===1&&down){
   const dx=e.offsetX-prev.x,dy=e.offsetY-prev.y;
   if(Math.hypot(e.offsetX-down.x,e.offsetY-down.y)>6)down.moved=true;
   if(down.moved){cam.x-=dx/cam.scale;cam.y-=dy/cam.scale;draw()}}});
 const up=e=>{pointers.delete(e.pointerId);
  if(pointers.size<2)pinch=null;
  if(down&&!down.moved&&Date.now()-down.t<600){
   const w=toWorld(e.offsetX,e.offsetY);
   const hit=[...plots].reverse().find(p=>w.x>=p.x-6&&w.x<=p.x+p.w+6&&w.y>=p.y-buildingH(p)-10&&w.y<=p.y+p.h+6);
   sel=hit||null;renderPanel();draw()}
  if(pointers.size===0)down=null};
 c.addEventListener('pointerup',up);c.addEventListener('pointercancel',up);
 c.addEventListener('wheel',e=>{e.preventDefault();
  const before=toWorld(e.offsetX,e.offsetY);
  cam.scale=clamp(cam.scale*Math.exp(-e.deltaY*.0012),.12,1.6);
  const after=toWorld(e.offsetX,e.offsetY);cam.x+=before.x-after.x;cam.y+=before.y-after.y;draw()},{passive:false});
 $('mapPanel').addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b)act(b.dataset.act,b.dataset.type)});
 const zin=$('mapZoomIn'),zout=$('mapZoomOut'),home=$('mapHome');
 if(zin)zin.onclick=()=>{cam.scale=clamp(cam.scale*1.3,.12,1.6);draw()};
 if(zout)zout.onclick=()=>{cam.scale=clamp(cam.scale/1.3,.12,1.6);draw()};
 if(home)home.onclick=()=>{cam={x:1200,y:850,scale:.32};draw()};
 addEventListener('resize',()=>{if(!$('mapView').classList.contains('hidden'))resize()});
}
window.T4Map={open(){bind();ensureSprites();resize();loadMap()},draw,plots:()=>plots};
})();
