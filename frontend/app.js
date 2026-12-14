const sel={g:'m',style:0,hair:0,top:0,pants:0};

document.getElementById('guest').onclick=()=>{document.querySelector('.stage').classList.add('hidden');document.getElementById('charScreen').classList.remove('hidden')};
document.getElementById('code').addEventListener('keydown',e=>{if(e.key==='Enter')alert('以備用碼登入：'+e.target.value.trim());});


const PAL={hair:['#4a2c17','#111','#ffd94d','#f08a24','#d33','#36c','#93c','#3a3'],top:['#1b2452','#777','#fff','#e6d3ae','#2a2','#d33','#73c','#189'],pants:['#111','#333','#5a3a22','#d8c58a','#6a7a4a','#36c','#345','#722']};
function drawChar(cv){if(cv.tagName==='IMG'){const hue=[0,0,45,20,0,220,270,120][sel.hair];cv.style.filter=`hue-rotate(${hue}deg) saturate(${sel.hair===1?0.2:1.2})`;cv.style.transform=sel.g==='f'?'scaleX(-1)':'none';return}const x=cv.getContext('2d');x.clearRect(0,0,200,260);const px=(a,b,w,hh,c)=>{x.fillStyle=c;x.fillRect(a*5,b*5,w*5,hh*5)};
const hc=PAL.hair[sel.hair],tc=PAL.top[sel.top],pc=PAL.pants[sel.pants];
px(14,40,5,9,pc);px(21,40,5,9,pc);px(13,49,6,3,'#5a3a22');px(21,49,6,3,'#5a3a22');
px(11,27,18,14,tc);px(17,27,6,10,'#fff');px(19,28,2,7,'#d33');px(7,28,4,11,tc);px(29,28,4,11,tc);px(7,39,4,3,'#f2c79b');px(29,39,4,3,'#f2c79b');
px(10,7,20,19,'#f2c79b');px(8,14,2,5,'#f2c79b');px(30,14,2,5,'#f2c79b');
px(12,20,3,2,'#f5a');px(25,20,3,2,'#f5a');px(13,16,3,4,'#222');px(24,16,3,4,'#222');px(14,16,1,1,'#fff');px(25,16,1,1,'#fff');px(18,23,4,1,'#c66');
if(sel.g==='m'){px(9,4,22,5,hc);px(9,9,3,4,hc);px(28,9,3,4,hc);if(sel.style===1){px(13,2,3,3,hc);px(19,1,3,4,hc);px(25,2,3,3,hc)}if(sel.style===2)px(10,5,20,2,hc);if(sel.style===3){px(9,4,7,6,hc);px(24,4,7,6,hc)}}
else{px(8,3,24,6,hc);px(8,9,4,17,hc);px(28,9,4,17,hc);if(sel.style===1)px(29,7,4,20,hc);if(sel.style===2)px(16,0,8,4,hc);if(sel.style===3){px(5,9,4,15,hc);px(31,9,4,15,hc)}}}
function buildChar(){
document.querySelectorAll('.gbtn').forEach(b=>b.onclick=()=>{sel.g=b.dataset.g;document.querySelectorAll('.gbtn').forEach(x=>x.classList.toggle('on',x===b));buildChar()});
const sr=document.getElementById('styleRow');sr.innerHTML='';
for(let i=0;i<4;i++){const b=document.createElement('button');if(i===sel.style)b.className='sel';const cv=document.createElement('canvas');cv.width=200;cv.height=260;const old=sel.style;sel.style=i;drawChar(cv);sel.style=old;b.appendChild(cv);b.onclick=()=>{sel.style=i;buildChar()};sr.appendChild(b)}
[['hairRow','hair'],['topRow','top'],['pantsRow','pants']].forEach(([id,key])=>{const el=document.getElementById(id);el.innerHTML='';PAL[key].forEach((col,i)=>{const b=document.createElement('button');b.style.background=col;if(i===sel[key])b.className='sel';b.onclick=()=>{sel[key]=i;buildChar()};el.appendChild(b)})});
drawChar(document.getElementById('avatar'));}
document.getElementById('createBtn2').onclick=()=>{const n=document.getElementById('charName2').value.trim();if(!n)return document.getElementById('charName2').focus();document.getElementById('createBtn2').textContent='創建完成：'+n};
buildChar();
