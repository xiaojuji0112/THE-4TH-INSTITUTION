/* 房地產地圖（獨立模組）：Canvas 2D 俯視、拖拽/縮放、2.5D 建築、LOD 標籤。
   地塊目錄與價格來自共用引擎 LAND_PLOTS；持有人/買賣/租金以後端為準。 */
(function(){
const W=T4Engine.LAND_WORLD,plots=T4Engine.LAND_PLOTS.map(p=>({...p,owner:null,mine:false,listPrice:null,level:p.type==='landmark'?1:0,buildingType:null,rentPerDay:0}));
/* 建物圖（Huang 提供 7 種×Lv.1~5，裁切去背後懶載入；未載入時用程式繪製備援） */
const spriteImgs={};let spritesLoading=false;
function loadSpriteData(src,globalKey,prefix){
 const sc=document.createElement('script');sc.src=src;
 sc.onload=()=>{Object.entries(window[globalKey]||{}).forEach(([k,url])=>{const im=new Image();im.onload=()=>draw();im.src=url;spriteImgs[prefix+k]=im})};
 document.head.appendChild(sc)}
function ensureSprites(){if(spritesLoading)return;spritesLoading=true;
 if(!window.T4_BUILDINGS)loadSpriteData('frontend/building-data.js?v=126','T4_BUILDINGS','');
 if(!window.T4_LANDMARKS)loadSpriteData('frontend/landmark-data.js?v=161','T4_LANDMARKS','lm_')}
let cam={x:1314,y:896,scale:.48},sel=null,loaded=false,loading=false,raf=0,myCount=0,landCap=100,assetInfo=null,lmInfo={need:8,reward:500,radius:700,claimed:[]}; // 初始放大顯示，標籤直接可見；myCount/landCap 後端回傳（持有上限 100）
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
 // 只畫可視範圍內地塊（地圖擴大兩倍後維持流暢）；依 y 排序畫建築（近處蓋遠處）
 const vx0=cam.x-v.w/cam.scale/2-220,vx1=cam.x+v.w/cam.scale/2+220,vy0=cam.y-v.h/cam.scale/2-260,vy1=cam.y+v.h/cam.scale/2+120;
 const vis=plots.filter(p=>p.x+p.w>vx0&&p.x<vx1&&p.y+p.h>vy0&&p.y<vy1);
 [...vis].sort((a,b)=>a.y-b.y).forEach(p=>drawPlot(g,p));
 drawRoadNames(g);
 if(cam.scale>=.34)vis.forEach(p=>drawLabel(g,p));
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
 g.fillStyle='rgba(220,232,255,.72)';g.font='700 24px "Microsoft JhengHei",sans-serif';g.textAlign='center';g.textBaseline='middle';
 // 路名放在每段馬路（兩端路口/邊界之間）的正中間，不壓路口與地塊
 const xs=[0,...W.vRoads,W.w],ys=[0,...W.hRoads,W.h],v=view();
 const vx0=cam.x-v.w/cam.scale/2-300,vx1=cam.x+v.w/cam.scale/2+300,vy0=cam.y-v.h/cam.scale/2-300,vy1=cam.y+v.h/cam.scale/2+300;
 W.hRoads.forEach((y,i)=>{if(y<vy0||y>vy1)return;for(let s=0;s<xs.length-1;s++){const mx=(xs[s]+xs[s+1])/2;if(mx>=vx0&&mx<=vx1)g.fillText(W.hNames[i],mx,y)}});
 W.vRoads.forEach((x,i)=>{if(x<vx0||x>vx1)return;for(let s=0;s<ys.length-1;s++){const my=(ys[s]+ys[s+1])/2;if(my<vy0||my>vy1)continue;g.save();g.translate(x,my);g.rotate(-Math.PI/2);g.fillText(W.vNames[i],0,0);g.restore()}});
 g.textBaseline='alphabetic';
}
function seeded(p,n){let a=(p.seed+n*1013904223)>>>0;a=Math.imul(a^a>>>15,2246822519);return((a^a>>>13)>>>0)/4294967296}
function drawPlot(g,p){
 const owned=!!p.owner;
 // 地塊底（只畫在地塊範圍內，不外擴到人行道/馬路）
 g.fillStyle=p.mine?'#274b2e':owned?'#20334f':'#1c3d2c';rr(g,p.x,p.y,p.w,p.h,8);g.fill();
 if(p.type!=='landmark'&&p.level===0){drawEmpty(g,p)}
 else if(p.shape)drawLandmark(g,p);
 else drawBuilding(g,p);
 if(p.owner)drawOwnerTag(g,p); // 持有人名牌直接顯示在建築圖標上，不用放大就看得到
 if(sel&&sel.id===p.id){g.strokeStyle='#f5c542';g.lineWidth=4/cam.scale;rr(g,p.x+2,p.y+2,p.w-4,p.h-4,8);g.stroke()}
 if(p.listPrice){g.fillStyle='#f5c542';g.beginPath();g.arc(p.x+p.w-3,p.y+3,9,0,7);g.fill();
  g.fillStyle='#1a1405';g.font='900 13px sans-serif';g.textAlign='center';g.fillText('售',p.x+p.w-3,p.y+8)}
}
/* 持有人名牌：疊在地塊圖標底部，字級隨縮放反向補償（螢幕上約 11px），
   初始倍率不用放大就看得到；自己的地塊綠框、他人金框 */
function drawOwnerTag(g,p){
 const fs=clamp(11/cam.scale,15,34);
 g.font=`800 ${fs}px "Microsoft JhengHei",sans-serif`;
 let label='👤'+p.owner;
 const maxW=p.w-6;
 while(label.length>2&&g.measureText(label).width>maxW-14)label=label.slice(0,-2)+'…';
 const w=Math.min(maxW,g.measureText(label).width+16),h=fs+9;
 const x=p.x+(p.w-w)/2,y=p.y+p.h-h-4;
 g.fillStyle='rgba(6,12,24,.92)';rr(g,x,y,w,h,h/2);g.fill();
 g.strokeStyle=p.mine?'#4ade80':'#f5c542';g.lineWidth=Math.max(1.6,1.4/cam.scale);g.stroke();
 g.fillStyle=p.mine?'#bbf7d0':'#ffe9a8';g.textAlign='center';g.textBaseline='middle';
 g.fillText(label,x+w/2,y+h/2+1);g.textBaseline='alphabetic';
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
/* 已建造地塊標籤只佔上方小條（建築優先）：小格子 44px、大格子 62px，
   房子完整顯示在標籤下方，不再被黑框蓋住；標籤未顯示（縮遠）時不預留 */
function labelReserve(p){
 if(p.type==='landmark'||p.level<=0)return 0;
 if(cam.scale<.5&&!(sel&&sel.id===p.id))return 0;
 return p.h<=110?44:62;
}
/* 建物圖等比縮放封頂：寬不超出地塊；標籤顯示時高不進入標籤區，
   未顯示標籤時高最多超出地塊上方 28px，避免蓋住上方建築 */
function spriteSize(p){
 const im=spriteFor(p);if(!im||!im.complete||!im.naturalWidth)return null;
 const reserve=labelReserve(p);
 const maxH=reserve?p.h-reserve+6:p.h+36;
 const scale=Math.min(p.w*.96/im.naturalWidth,maxH/im.naturalHeight);
 return{w:im.naturalWidth*scale,h:im.naturalHeight*scale};
}
function landmarkKey(p){return spriteImgs['lm_'+p.shape]?p.shape:p.shape==='t101'?'t101':p.shape==='twist'?'taozhu':p.name.includes('國父')?'memorial':p.name.includes('市政府')?'cityhall':p.shape==='tower'?'nanshan':p.name.includes('威秀')?'vieshow':p.name.includes('微風')?'breeze':'shinkong'}
/* 地標微縮圖等比封頂：寬不超出地塊、高不進入上方標籤區，避免黑框壓住建築 */
function landmarkSize(p){
 const im=spriteImgs['lm_'+landmarkKey(p)];
 if(!im||!im.complete||!im.naturalWidth)return null;
 const scale=Math.min(p.w*.96/im.naturalWidth,(p.h-58)/im.naturalHeight);
 return{im,w:im.naturalWidth*scale,h:im.naturalHeight*scale};
}
function buildingH(p){
 if(p.type==='landmark'){const s=landmarkSize(p);if(s)return s.h;
  return p.shape==='t101'?185:p.shape==='twist'?190:p.shape==='tower'?182:p.shape==='hall'?118:150}
 if(p.level<=0)return 8;
 const s=spriteSize(p);
 if(s)return s.h;
 return p.h+27;
}
function drawBuilding(g,p){
 const im=spriteFor(p),sz=spriteSize(p);
 if(im&&sz){
  const w=sz.w,h=sz.h;
  const x=p.x+p.w/2-w/2,y=p.y+p.h-h+8;
  g.fillStyle='rgba(0,0,0,.35)';g.beginPath();g.ellipse(p.x+p.w/2,p.y+p.h+4,p.w*.52,11,0,0,7);g.fill();
  if(p.mine){g.save();g.shadowColor='rgba(74,222,128,.55)';g.shadowBlur=16}
  g.drawImage(im,x,y,w,h);
  if(p.mine)g.restore();
  return;
 }
 const reserve=labelReserve(p);
 const h=34+p.level*3,inset=7,x=p.x+inset,y=p.y+reserve+inset,w=p.w-inset*2,dep=Math.max(24,p.h-reserve-inset*2),top=reserve?y:y-h*.55,dx=h*.28,frontH=reserve?dep:dep+h*.55;
 const hue=(T4Engine.LAND_BUILDINGS[p.buildingType]||{}).hue??[212,222,196,262,18,44][p.id%6];
 // 投影
 g.fillStyle='rgba(0,0,0,.38)';rr(g,x+dx*.7,y+dep*.35,w,dep*.72,7);g.fill();
 // 右側面
 g.fillStyle=`hsl(${hue} 34% ${p.mine?30:23}%)`;
 g.beginPath();g.moveTo(x+w,top);g.lineTo(x+w+dx,top+h*.28);g.lineTo(x+w+dx,y+dep+h*.28);g.lineTo(x+w,y+dep);g.closePath();g.fill();
 // 正面
 const fg=g.createLinearGradient(x,top,x,y+dep);fg.addColorStop(0,`hsl(${hue} 38% ${p.mine?38:30}%)`);fg.addColorStop(1,`hsl(${hue} 42% 17%)`);
 g.fillStyle=fg;g.fillRect(x,top,w,frontH);
 // 屋頂（2.5D 厚度）
 const rg=g.createLinearGradient(x,top,x+w,top);rg.addColorStop(0,`hsl(${hue} 30% 52%)`);rg.addColorStop(1,`hsl(${hue} 34% 38%)`);
 g.fillStyle=rg;g.beginPath();g.moveTo(x,top);g.lineTo(x+dx,top-h*.28);g.lineTo(x+w+dx,top-h*.28);g.lineTo(x+w,top);g.closePath();g.fill();
 g.strokeStyle=p.mine?'#4ade80':p.owner?'rgba(122,162,255,.65)':'rgba(245,197,66,.55)';g.lineWidth=2;g.stroke();
 // 發光窗戶
 const cols=Math.max(2,Math.floor(w/17)),rows=Math.max(3,Math.floor(frontH/19));
 for(let r=0;r<rows;r++)for(let cix=0;cix<cols;cix++){
  const lit=seeded(p,r*31+cix*7)>(.62-p.level*.07);
  g.fillStyle=lit?'rgba(255,214,120,.92)':'rgba(150,190,235,.28)';
  g.fillRect(x+6+cix*(w-10)/cols,top+7+r*(frontH-12)/rows,Math.max(4,(w-10)/cols-5),7);
 }
}
function drawLandmark(g,p){
 const cx=p.x+p.w/2,base=p.y+p.h-6;
 const ls=landmarkSize(p);
 if(ls){ // Huang 地標微縮圖（裁切去背）；未載入時用下方程式繪製備援
  const x=cx-ls.w/2,y=p.y+p.h-ls.h+8;
  g.fillStyle='rgba(0,0,0,.4)';g.beginPath();g.ellipse(cx,base+8,ls.w*.52,11,0,0,7);g.fill();
  g.save();g.shadowColor=p.mine?'rgba(74,222,128,.6)':'rgba(245,197,66,.45)';g.shadowBlur=16;
  g.drawImage(ls.im,x,y,ls.w,ls.h);g.restore();
  g.fillStyle='#ffd968';g.font='900 16px sans-serif';g.textAlign='center';
  g.fillText('★',x+ls.w-6,y+16);
  return;
 }
 g.fillStyle='rgba(0,0,0,.42)';g.beginPath();g.ellipse(cx+18,base+6,p.w*.58,14,0,0,7);g.fill();
 // 等角地台（2.5D 立體底座）
 const bw=p.w*.96,bh=26;
 g.fillStyle='#2a3a56';g.beginPath();g.moveTo(cx-bw/2,base-bh/2);g.lineTo(cx,base-bh);g.lineTo(cx+bw/2,base-bh/2);g.lineTo(cx,base);g.closePath();g.fill();
 g.fillStyle='#1c2a44';g.beginPath();g.moveTo(cx-bw/2,base-bh/2);g.lineTo(cx,base);g.lineTo(cx,base+9);g.lineTo(cx-bw/2,base-bh/2+9);g.closePath();g.fill();
 g.fillStyle='#141f33';g.beginPath();g.moveTo(cx+bw/2,base-bh/2);g.lineTo(cx,base);g.lineTo(cx,base+9);g.lineTo(cx+bw/2,base-bh/2+9);g.closePath();g.fill();
 g.strokeStyle=p.mine?'rgba(74,222,128,.8)':'rgba(245,197,66,.55)';g.lineWidth=2;
 g.beginPath();g.moveTo(cx-bw/2,base-bh/2);g.lineTo(cx,base-bh);g.lineTo(cx+bw/2,base-bh/2);g.lineTo(cx,base);g.closePath();g.stroke();
 g.save();g.shadowColor='rgba(245,197,66,.35)';g.shadowBlur=14;
 const poly=(pts,fill)=>{g.fillStyle=fill;g.beginPath();g.moveTo(pts[0][0],pts[0][1]);pts.slice(1).forEach(q=>g.lineTo(q[0],q[1]));g.closePath();g.fill()};
 const wins=(x,y,w,h,cols,rows,col)=>{for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){if(seeded(p,r*17+c*3)>.3){g.fillStyle=col;g.fillRect(x+3+c*w/cols,y+3+r*h/rows,Math.max(2,w/cols-5),Math.max(2,h/rows-5))}}};
 const grad=(x0,x1,c0,c1,c2)=>{const gr=g.createLinearGradient(x0,0,x1,0);gr.addColorStop(0,c0);gr.addColorStop(.55,c1);gr.addColorStop(1,c2);return gr};
 if(p.shape==='t101'){ // 台北101：八節寶塔＋裙樓＋尖塔（原創繪製）
  poly([[cx-p.w*.44,base],[cx-p.w*.38,base-26],[cx+p.w*.38,base-26],[cx+p.w*.44,base]],'#2c5a66');
  wins(cx-p.w*.36,base-24,p.w*.72,20,6,1,'rgba(255,224,150,.9)');
  let y=base-24;const w0=p.w*.56;
  for(let i=0;i<8;i++){const hh=16,ww=w0*(1-i*.07),tw=ww*.8;
   poly([[cx-ww/2,y],[cx-tw/2,y-hh],[cx,y-hh],[cx,y]],grad(cx-ww/2,cx,'#2f6b78','#5da89b','#5da89b'));
   poly([[cx,y],[cx,y-hh],[cx+tw/2,y-hh],[cx+ww/2,y]],grad(cx,cx+ww/2,'#3d8577','#2a5f6e','#1e4a58'));
   g.fillStyle='rgba(255,224,150,.95)';g.fillRect(cx-tw/2,y-hh,tw,2.5);
   g.fillStyle='rgba(190,240,225,.5)';g.fillRect(cx-1,y-hh,2,hh);y-=hh}
  poly([[cx-9,y],[cx,y-16],[cx+9,y]],'#69b7a8');
  g.strokeStyle='#d8f4ea';g.lineWidth=3;g.beginPath();g.moveTo(cx,y-14);g.lineTo(cx,y-40);g.stroke();
  g.fillStyle='#ffd968';g.beginPath();g.arc(cx,y-42,3,0,7);g.fill();
 }else if(p.shape==='twist'){ // 陶朱隱園：雙螺旋扭轉＋陽台綠化
  for(let i=0;i<16;i++){const y=base-i*10.5,off=Math.sin(i/15*Math.PI*1.15)*p.w*.16,w=p.w*.52;
   poly([[cx-w/2+off,y],[cx-w/2+off+7,y-11],[cx+off,y-11],[cx+off,y]],i%2?'#5d84a0':'#7ba3b8');
   poly([[cx+off,y],[cx+off,y-11],[cx+w/2+off-7,y-11],[cx+w/2+off,y]],i%2?'#41657f':'#557d97');
   g.fillStyle='rgba(120,220,160,.85)';
   for(let k=0;k<3;k++)g.beginPath(),g.arc(cx-w/2+off+8+k*w/3,y-3,2.6,0,7),g.fill();
   g.fillStyle='rgba(255,224,160,.8)';g.fillRect(cx-w/2+off+5,y-8,w-10,2)}
  poly([[cx-p.w*.3,base-168],[cx,base-182],[cx+p.w*.3,base-168],[cx,base-158]],'#7ba3b8');
 }else if(p.name.includes('國父')){ // 國父紀念館：黃瓦飛簷＋紅柱＋石基
  const w=p.w*.92,x=cx-w/2;
  g.fillStyle='#cfc8b4';g.fillRect(x+4,base-16,w-8,16);
  g.fillStyle='#e6dfca';g.fillRect(x+10,base-52,w-20,38);
  g.fillStyle='#b8432f';for(let i=0;i<6;i++)g.fillRect(x+14+i*(w-28)/5,base-50,5,36);
  wins(x+16,base-46,w-32,26,5,2,'rgba(90,70,40,.55)');
  poly([[x-2,base-52],[cx,base-84],[x+w+2,base-52],[cx,base-64]],'#d9a441');
  poly([[x+10,base-78],[cx,base-104],[x+w-10,base-78],[cx,base-88]],'#e8b93c');
  g.fillStyle='#8a5a1e';g.fillRect(cx-2,base-116,4,14);
  g.fillStyle='#ffd968';g.beginPath();g.arc(cx,base-118,3.5,0,7);g.fill();
 }else if(p.name.includes('市政府')){ // 台北市政府：雙塔＋中央連橋
  const w=p.w*.86,x=cx-w/2,tw=w*.36;
  [x,x+w-tw].forEach(tx=>{
   poly([[tx,base],[tx,base-132],[tx+tw,base-132],[tx+tw,base]],grad(tx,tx+tw,'#7d8ea6','#aebccf','#66788f'));
   wins(tx+3,base-126,tw-6,118,3,9,'rgba(255,224,150,.85)');
   g.fillStyle='#54677f';g.fillRect(tx-2,base-140,tw+4,9)});
  g.fillStyle='#93a5ba';g.fillRect(x+tw,base-96,w-tw*2,34);
  wins(x+tw+2,base-92,w-tw*2-4,26,3,2,'rgba(190,225,255,.9)');
  g.fillStyle='#c8d4e4';g.fillRect(x+tw,base-44,w-tw*2,44);
  g.fillStyle='#f5c542';g.font='900 12px sans-serif';g.textAlign='center';g.fillText('市政府',cx,base-24);
 }else if(p.shape==='tower'){ // 南山廣場：合掌收分＋玻璃帷幕
  const w=p.w*.78;
  poly([[cx-w/2,base],[cx-w*.3,base-158],[cx,base-168],[cx,base]],grad(cx-w/2,cx,'#33506e','#5d84a8','#5d84a8'));
  poly([[cx,base],[cx,base-168],[cx+w*.3,base-158],[cx+w/2,base]],grad(cx,cx+w/2,'#46698c','#2a425e','#1d3049'));
  g.strokeStyle='rgba(190,225,255,.55)';g.lineWidth=1.6;
  for(let i=-3;i<=3;i++){g.beginPath();g.moveTo(cx+i*w/7,base);g.lineTo(cx+i*w/11,base-160);g.stroke()}
  wins(cx-w*.34,base-150,w*.68,140,5,11,'rgba(255,224,150,.75)');
  g.fillStyle='#f5c542';g.fillRect(cx-w*.3,base-166,w*.6,4);
 }else{ // 百貨/影城：A11、威秀、微風各異
  const w=p.w*.9,x=cx-w/2,h=118,top=base-h;
  const cine=p.name.includes('威秀'),breeze=p.name.includes('微風');
  poly([[x,base],[x,top+14],[cx,top],[x+w,top+14],[x+w,base]],grad(x,x+w,cine?'#5a4a72':'#546f9e',breeze?'#8a7a4a':'#7d9cc4','#2a3c5e'));
  wins(x+6,top+22,w-12,h-52,Math.max(3,Math.floor(w/22)),5,'rgba(255,224,150,.85)');
  g.fillStyle=cine?'#c0392b':breeze?'#c9a227':'#e8eef7';rr(g,x+4,base-30,w-8,20,5);g.fill();
  g.fillStyle=cine||breeze?'#fff':'#24365c';g.font='900 13px sans-serif';g.textAlign='center';
  g.fillText(cine?'威秀影城':breeze?'微風信義':p.name,cx,base-16);
  if(cine){g.fillStyle='#ffd968';for(let i=0;i<7;i++)g.beginPath(),g.arc(x+12+i*(w-24)/6,base-34,2.4,0,7),g.fill()}
  g.strokeStyle='rgba(245,197,66,.8)';g.lineWidth=2.4;rr(g,x,top+8,w,h-8,8);g.stroke();
 }
 g.restore();
 // 地標金色星標
 g.fillStyle='#ffd968';g.font='900 17px sans-serif';g.textAlign='center';
 g.fillText('★',cx,base-buildingH(p)-8);
}
/* 所有地塊標籤黑框只畫在地塊範圍內上方（空地/建築/地標一致），
   不再畫到建築上方壓住上方地塊的文字；文字依地塊寬換行、字級依地塊高縮小 */
function drawInPlotLabel(g,p,lines,force,compact){
 const maxW=p.w-8,maxH=compact?labelReserve(p)-4:p.h-8;
 let fs=compact?(p.h<=110?12:14):force?16:15,wrapped=[],w=0,h=0;
 for(;fs>=8;fs--){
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
  w=Math.min(maxW,Math.max(...wrapped.map(o=>g.measureText(o.t).width))+(compact?10:16));
  h=wrapped.length*(compact?fs+1:fs+3)+(compact?4:10);
  if(h<=maxH)break;
 }
 const x=p.x+(p.w-w)/2,y=p.y+4;
 g.fillStyle='rgba(8,15,30,.88)';rr(g,x,y,w,h,9);g.fill();
 g.strokeStyle=p.mine?'#4ade80':'rgba(245,197,66,.7)';g.lineWidth=1.6;g.stroke();
 g.textAlign='center';
 const NC_HEX={nc_gold:'#f5c542',nc_ice:'#7dd3fc',nc_rose:'#f9a8d4',nc_violet:'#c084fc',nc_rainbow:'#ff7ad9'};
 wrapped.forEach((o,i)=>{g.fillStyle=o.li===0?'#fff':o.li===1?'#f5c542':(NC_HEX[p.ownerColor]||'#aebbd6');
  g.font=`${o.li===0?800:600} ${o.li===0?fs:Math.max(8,fs-2)}px "Microsoft JhengHei",sans-serif`;
  g.fillText(o.t,x+w/2,y+fs+(compact?2:3)+i*(compact?fs+1:fs+3))});
}
function drawLabel(g,p,force){
 if(!force&&cam.scale<.5&&p.type!=='landmark')return;
 const price=p.listPrice||p.valuation||p.price;
 const bt=T4Engine.LAND_BUILDINGS[p.buildingType];
 const sub=p.type==='landmark'?((p.lmClaimed?'地標・獎勵已領':'地標・周邊 '+(p.lmMine||0)+'/'+lmInfo.need+' 領獎 🪙'+lmInfo.reward)):p.level>0?(bt?bt.name:'建築'):(p.tier?p.tier+'・':'')+'空地'; // 標籤顯示地產等級（京/兆/億/千萬級），不顯示建築等級
 const owner=p.owner?('持有者：'+p.owner):'系統出售';
 /* 已建造：標籤縮成上方小條讓房子完整露出。小格子三行短字（名稱／價格／持有者），
    大格子三行但高度封頂；完整資訊點地塊在下方資訊卡看 */
 if(p.type!=='landmark'&&p.level>0){
  const lines=[p.name,fmt(price)+(p.listPrice?'（掛牌）':''),p.owner||'系統出售']; // 已建造標籤只顯示持有人名字，不顯示等級
  drawInPlotLabel(g,p,lines,force,true);return;
 }
 const lines=[p.name,fmt(price)+(p.listPrice?'（掛牌）':''),p.w<90?owner:sub+'・'+owner];
 drawInPlotLabel(g,p,lines,force);
}
function applyData(d){
 (d.plots||[]).forEach(r=>{const p=plots[r.id];if(p)Object.assign(p,r)});
 if(d.landmark)lmInfo=d.landmark;
 plots.forEach(p=>{if(p.type!=='landmark')return;const cx=p.x+p.w/2,cy=p.y+p.h/2;
  p.lmMine=plots.filter(q=>q.mine&&q.type!=='landmark'&&Math.hypot(q.x+q.w/2-cx,q.y+q.h/2-cy)<=lmInfo.radius).length;
  p.lmClaimed=(lmInfo.claimed||[]).includes(p.id)}); // 地標周邊進度（資料載入時算一次，不在繪圖迴圈算）
 if($('mapCash'))$('mapCash').textContent=fmt(d.cash);
 if(typeof syncCoins==='function')syncCoins(d.coins);else if($('mapCoins'))$('mapCoins').textContent=(d.coins||0).toLocaleString();
 myCount=d.myCount||0;landCap=d.landCap||100;assetInfo={cash:d.cash,coins:d.coins||0,myValue:d.myValue||0,totalAssets:d.totalAssets};
 if($('mapMine'))$('mapMine').textContent=myCount+' / '+landCap+' 處・'+fmt(d.myValue||0);
 const me=cacheGet('home');if(me){me.cash=d.cash;me.coins=d.coins;me.landCount=d.myCount;if(d.landValue!=null)me.landValue=d.landValue;me.totalAssets=d.totalAssets!=null?d.totalAssets:d.cash+(me.landValue||0);me.cumReturn=(me.totalAssets-1000000)/1000000;me.peakCash=Math.max(me.peakCash||0,me.totalAssets);noteHomeDataUpdated();cacheSet('home',me);renderHome(me)}else refreshHome(true); // 買地/蓋房/領租後主頁總資產（現金＋地產市值）即時同步，舊 /me 回應不得蓋回；無快取則強制重抓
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
function cooldownText(p){const left=(p.forceCooldownUntil||0)-Date.now();if(left<=0)return null;const mins=Math.ceil(left/6e4);return Math.floor(mins/60)+' 小時 '+(mins%60)+' 分'}
function panelBtn(id,label,cls,fn,disabled){
 return `<button type="button" class="map-btn ${cls||''}" data-act="${id}" ${disabled?'disabled':''}>${label}</button>`;
}
function renderPanel(){
 const el=$('mapPanel');if(!el)return;
 if(!sel){el.innerHTML='<div class="map-panel-empty">點擊地塊查看價格與交易選項</div>';return}
 const p=sel,price=p.listPrice||p.price;
 const bt=T4Engine.LAND_BUILDINGS[p.buildingType];
 const typeName=p.type==='landmark'?'地標':p.level>0?((bt?bt.icon+' '+bt.name:'建築')+' Lv.'+p.level+(p.level>=5?' ★MAX':'')):(p.mine?'已購空地（未開發）':'空地');
 const rent=p.rentPerDay||T4Engine.landRentPerDay(p,p.level,p.buildingType);
 let actions='',picker='';
 if(p.type==='landmark')actions=p.lmClaimed?'<span class="map-max">★ 地標獎勵已領取 🪙'+lmInfo.reward+'</span>'
  :(p.lmMine||0)>=lmInfo.need?panelBtn('landmark','領取地標獎勵 🪙'+lmInfo.reward+' 法人幣','gold')
  :panelBtn('landmark','周邊持有 '+(p.lmMine||0)+' / '+lmInfo.need+' 塊・達標領 🪙'+lmInfo.reward,'','',true);
 else if(!p.owner)actions=myCount>=landCap?panelBtn('buy','已達持有上限 '+landCap+' 地塊','','',true):panelBtn('buy','購買空地 '+fmt(price),'gold');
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
  const cd=cooldownText(p);
  actions=myCount>=landCap?panelBtn('buy','已達持有上限 '+landCap+' 地塊','','',true)
   :p.listPrice?panelBtn('buy','購買掛牌 '+fmt(p.listPrice),'gold')
   :cd?panelBtn('force','⚔️ 強制收購冷卻中（約 '+cd+'後）','','',true)
   :panelBtn('force','⚔️ 強制收購 '+fmt(p.forcePrice||Math.max(p.price*5,(p.valuation||p.price)*2)),'gold');
 }
 el.innerHTML=`<button type="button" class="map-panel-x" data-act="close">✕</button>
  <div class="map-panel-main"><b>${esc(p.name)}</b><span>${typeName}${p.tier?'・'+esc(p.tier):''}・${p.district||(p.id<120?'信義區':'松山・南港')}${p.zone?'・'+esc(p.zone):''}</span>
  <div class="map-panel-grid">${p.type==='landmark'
   ?'<div><span>地標獎勵</span><b>🪙'+lmInfo.reward+' 法人幣</b></div><div><span>周邊持有</span><b>'+(p.lmMine||0)+' / '+lmInfo.need+' 塊</b></div><div><span>領取狀態</span><b>'+(p.lmClaimed?'已領取 ✓':'未領取')+'</b></div>'
   :'<div><span>購入價'+(p.tier?'（'+esc(p.tier)+'）':'')+'</span><b>'+fmt(p.price)+'</b></div><div><span>建築投入</span><b>'+fmt(p.invested||0)+'</b></div><div><span>地產估值</span><b>'+fmt(p.valuation||p.price)+'</b></div><div><span>強制收購價</span><b>'+(p.owner?fmt(p.forcePrice||0):'—')+'</b></div><div><span>持有者</span><b class="'+(p.ownerColor||'')+'">'+(p.owner?esc(p.owner)+(p.mine?'（你）':''):'系統出售')+'</b></div><div><span>租金/日</span><b>'+(p.level===0?'蓋房後產生':fmt(rent))+'</b></div>'+(p.listPrice?'<div><span>掛牌價</span><b>'+fmt(p.listPrice)+'</b></div>':'')}</div>
  ${picker}</div>
  <div class="map-panel-actions">${actions}</div>`;
}
let acting=false,listTarget=null;
function openAssetModal(kind){
 const body=$('mapAssetBody'),title=$('mapAssetTitle');if(!body||!title)return;
 const full=n=>Math.round(n||0).toLocaleString()+' 元';
 const row=(k,v)=>'<div class="map-asset-row"><span>'+k+'</span><b>'+v+'</b></div>';
 if(!assetInfo){title.textContent='載入中';body.innerHTML='<div class="map-asset-empty">地圖資料載入中，請稍候再點</div>'}
 else if(kind==='cash'){title.textContent='💰 資產';
  body.innerHTML=row('可用現金',fmt(assetInfo.cash))+row('完整金額',full(assetInfo.cash))+row('地產市值',fmt(assetInfo.myValue))+row('總資產（含房地產）',fmt(assetInfo.totalAssets!=null?assetInfo.totalAssets:assetInfo.cash+assetInfo.myValue))}
 else if(kind==='coins'){title.textContent='🪙 法人幣';
  body.innerHTML=row('法人幣',(assetInfo.coins||0).toLocaleString()+' 枚')}
 else{title.textContent='🏠 我的地產';
  const mine=plots.filter(p=>p.mine);
  body.innerHTML=row('持有地產',myCount+' / '+landCap+' 處')+row('地產市值',fmt(assetInfo.myValue))+row('完整金額',full(assetInfo.myValue))
   +(mine.length?'<div class="map-asset-list">'+mine.map(p=>{const bt=T4Engine.LAND_BUILDINGS[p.buildingType];return '<div class="map-asset-item">'+esc(p.name)+'・'+(p.level>0?((bt?bt.icon+' '+bt.name:'建築')+' Lv.'+p.level):'空地（未開發）')+(p.listPrice?'・掛牌 '+fmt(p.listPrice):'')+'</div>'}).join('')+'</div>':'<div class="map-asset-empty">尚未持有地產，點地圖上的空地即可購買</div>')}
 $('mapAssetModal').classList.remove('hidden')}
function closeAssetModal(){$('mapAssetModal').classList.add('hidden')}
function openListModal(target){listTarget=target;
 $('landListName').textContent=target.name;
 const val=target.valuation||target.price;
 $('landListHint').textContent='地產估值 '+fmt(val)+'（購入價 '+fmt(target.price)+'＋建築投入 '+fmt(target.invested||0)+'）・掛牌範圍估值～估值 10 倍（'+fmt(val*10)+'）';
 $('landListInput').value=String(Math.round(val*1.5));
 $('landListErr').classList.add('hidden');$('landListModal').classList.remove('hidden');
 setTimeout(()=>{$('landListInput').focus();$('landListInput').select()},50)}
function closeListModal(){if(acting)return;listTarget=null;$('landListModal').classList.add('hidden')}
async function confirmList(){if(!listTarget||acting)return;
 const target=listTarget,err=$('landListErr'),btn=$('landListConfirm');
 const price=Number(String($('landListInput').value).replace(/[,，\s]/g,''));
 const fail=m=>{err.textContent=m;err.classList.remove('hidden')};
 if(!Number.isFinite(price)||price<=0)return fail('請輸入正確金額');
 if(!Number.isSafeInteger(Math.round(price)))return fail('掛牌價過大，請輸入較小金額');
 const val=target.valuation||target.price;
 if(Math.round(price)<val)return fail('掛牌價不得低於地產估值 '+fmt(val)+'，避免誤賣');
 if(Math.round(price)>val*10)return fail('掛牌價上限為地產估值 10 倍（'+fmt(val*10)+'）');
 acting=true;btn.disabled=true;btn.textContent='處理中…';err.classList.add('hidden');
 try{const d=await api('/lands/list',{plotId:target.id,price:Math.round(price)});
  applyData(d);listTarget=null;$('landListModal').classList.add('hidden');
  toast('已掛牌出售「'+target.name+'」'+fmt(Math.round(price)));
 }catch(e){fail(e.message||'掛牌失敗，請再試一次');loadMap()}
 finally{acting=false;btn.disabled=false;btn.textContent='確認掛牌'}}
async function act(kind,btype){
 if(kind==='close'){sel=null;renderPanel();draw();return}
 if(!sel||acting)return;
 /* 先抓住目標地塊：等待後端期間使用者點掉面板（sel=null）或改點別塊，
    完成訊息仍用原地塊，不讀已變空的 sel.level/name */
 const target=sel;if(kind==='list'){openListModal(target);return}acting=true;
 try{
  let d;
  if(kind==='landmark')d=await api('/lands/landmark-claim',{plotId:target.id});
  else if(kind==='buy')d=await api('/lands/buy',{plotId:target.id});
  else if(kind==='force'){
   const fp=target.forcePrice||Math.max(target.price*5,(target.valuation||target.price)*2);
   if(!confirm('強制收購「'+target.name+'」？\n地產估值 '+fmt(target.valuation||target.price)+'（購入價 '+fmt(target.price)+'＋建築投入 '+fmt(target.invested||0)+'）\n強制收購價＝土地購入價 5 倍與估值 2 倍取高＝'+fmt(fp)+'\n原持有人將收到 95%（'+fmt(Math.round(fp*.95))+'）＋已累積租金。\n成交後估值以成交價計，下次強制收購更高，且此地塊 24 小時內不可再被強制收購。'))return;
   d=await api('/lands/buy',{plotId:target.id,force:true});}
  else if(kind==='build'){
   const bt=T4Engine.LAND_BUILDINGS[btype||target.buildingType];
   const cost=T4Engine.landBuildCost(target,target.level,btype||target.buildingType);
   const label=target.level===0?('建造「'+(bt?bt.name:'建築')+'」Lv.1'):'升級至 Lv.'+(target.level+1);
   if(!confirm(label+'，花費 '+fmt(cost)+'？'))return;
   d=await api('/lands/build',{plotId:target.id,buildingType:btype||target.buildingType||undefined})}
  else if(kind==='unlist')d=await api('/lands/list',{plotId:target.id,price:null});
  applyData(d);
  const done=plots[target.id]||target;
  toast(kind==='landmark'?'★ 地標獎勵入帳 🪙'+(d.reward||lmInfo.reward)+' 法人幣':kind==='force'?'⚔️ 已強制收購「'+done.name+'」（'+fmt(d.paid)+'），24 小時冷卻後下次強制收購需 '+fmt(done.forcePrice||0):kind==='buy'?'🏠 已買下「'+done.name+'」，點地塊選擇建築蓋房':kind==='build'?'🏗️ 建造完成 Lv.'+done.level+(done.level>=5?' ★MAX':'')+'，開始收租':'已取消掛牌');
 }catch(e){alert(e.message);loadMap()}
 finally{acting=false}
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
 $('landListClose').onclick=closeListModal;$('landListCancel').onclick=closeListModal;
 $('landListModal').onclick=e=>{if(e.target.id==='landListModal')closeListModal()};
 $('landListInput').onkeydown=e=>{if(e.key==='Enter')confirmList()};
 $('landListConfirm').onclick=confirmList;
 document.querySelectorAll('.map-asset').forEach(b=>b.onclick=()=>openAssetModal(b.dataset.asset));
 $('mapAssetClose').onclick=closeAssetModal;$('mapAssetOk').onclick=closeAssetModal;
 $('mapAssetModal').onclick=e=>{if(e.target.id==='mapAssetModal')closeAssetModal()};
 const zin=$('mapZoomIn'),zout=$('mapZoomOut'),home=$('mapHome');
 if(zin)zin.onclick=()=>{cam.scale=clamp(cam.scale*1.3,.12,1.6);draw()};
 if(zout)zout.onclick=()=>{cam.scale=clamp(cam.scale/1.3,.12,1.6);draw()};
 if(home)home.onclick=()=>{cam={x:1314,y:896,scale:.48};draw()};
 addEventListener('resize',()=>{if(!$('mapView').classList.contains('hidden'))resize()});
}
function maybeShowIntro(){try{if(localStorage.getItem('t4-map-intro-skip')==='1')return}catch(e){}
 const m=$('mapIntroModal');if(m)m.classList.remove('hidden')}
function closeIntro(){const m=$('mapIntroModal'),ck=$('mapIntroSkip');
 try{if(ck&&ck.checked)localStorage.setItem('t4-map-intro-skip','1')}catch(e){}
 if(m)m.classList.add('hidden')}
window.T4Map={open(){bind();ensureSprites();resize();loadMap();maybeShowIntro()},draw,plots:()=>plots};
// 說明彈窗：第一次進地圖跳出，勾選「下次不再提示」後不再跳
document.addEventListener('click',e=>{if(e.target.id==='mapIntroOk'||e.target.id==='mapIntroClose'||e.target.id==='mapIntroModal')closeIntro()});
})();
