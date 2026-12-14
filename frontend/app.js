const sel={g:'m',style:0,hair:0,top:0,pants:0};

document.getElementById('guest').onclick=()=>{document.querySelector('.stage').classList.add('hidden');document.getElementById('charScreen').classList.remove('hidden')};
document.getElementById('code').addEventListener('keydown',e=>{if(e.key==='Enter')alert('以備用碼登入：'+e.target.value.trim());});


const PAL={hair:['#4a2c17','#111','#ffd94d','#f08a24','#d33','#36c','#93c','#3a3'],top:['#1b2452','#777','#fff','#e6d3ae','#2a2','#d33','#73c','#189'],pants:['#111','#333','#5a3a22','#d8c58a','#6a7a4a','#36c','#345','#722']};
function drawChar(cv){
 if(cv.id==='avatar'){const img=document.getElementById('sprite');const x=cv.getContext('2d');
  const render=()=>{x.drawImage(img,0,0,232,464);const d=x.getImageData(0,0,232,464),a=d.data;
   const hex=h=>{if(h.length===4)h='#'+h[1]+h[1]+h[2]+h[2]+h[3]+h[3];return[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]};
   const targets=[hex(PAL.hair[sel.hair]),hex(PAL.top[sel.top]),hex(PAL.pants[sel.pants])];
   for(let i=0;i<a.length;i+=4){const px=(i/4)%232,py=Math.floor(i/4/232);const r=a[i],g=a[i+1],b=a[i+2];
    let zone=-1;
    if(py<150&&r>50&&r<170&&g>30&&g<120&&b<90&&r>g)zone=0;
    else if(py>=170&&py<330&&r<70&&g<80&&b<110)zone=1;
    else if(py>=330&&py<430&&r<80&&g<80&&b<90)zone=2;
    if(zone>=0){const lum=(r+g+b)/3/140;const t=targets[zone];a[i]=Math.min(255,t[0]*lum+20);a[i+1]=Math.min(255,t[1]*lum+20);a[i+2]=Math.min(255,t[2]*lum+20)}}
   x.putImageData(d,0,0);cv.style.transform=sel.g==='f'?'scaleX(-1)':'none'};
  if(img.complete)render();else img.onload=render;return}
 const x=cv.getContext('2d');x.clearRect(0,0,200,260);const px=(a,b,w,hh,c)=>{x.fillStyle=c;x.fillRect(a*5,b*5,w*5,hh*5)};
 const hc=PAL.hair[sel.hair],tc=PAL.top[sel.top],pc=PAL.pants[sel.pants];
 px(10,7,20,19,'#f2c79b');px(9,4,22,5,hc);px(13,16,3,4,'#222');px(24,16,3,4,'#222');px(11,27,18,14,tc);px(14,40,5,9,pc);px(21,40,5,9,pc);}
function buildChar(){
document.querySelectorAll('.gbtn').forEach(b=>b.onclick=()=>{sel.g=b.dataset.g;document.querySelectorAll('.gbtn').forEach(x=>x.classList.toggle('on',x===b));buildChar()});
const sr=document.getElementById('styleRow');sr.innerHTML='';
for(let i=0;i<4;i++){const b=document.createElement('button');if(i===sel.style)b.className='sel';const cv=document.createElement('canvas');cv.width=200;cv.height=260;const old=sel.style;sel.style=i;drawChar(cv);sel.style=old;b.appendChild(cv);b.onclick=()=>{sel.style=i;buildChar()};sr.appendChild(b)}
[['hairRow','hair'],['topRow','top'],['pantsRow','pants']].forEach(([id,key])=>{const el=document.getElementById(id);el.innerHTML='';PAL[key].forEach((col,i)=>{const b=document.createElement('button');b.style.background=col;if(i===sel[key])b.className='sel';b.onclick=()=>{sel[key]=i;buildChar()};el.appendChild(b)})});
drawChar(document.getElementById('avatar'));}
document.getElementById('createBtn2').onclick=()=>{const n=document.getElementById('charName2').value.trim();if(!n)return document.getElementById('charName2').focus();document.getElementById('createBtn2').textContent='創建完成：'+n};
buildChar();
