const $=id=>document.getElementById(id);
const show=id=>{document.querySelectorAll('main').forEach(m=>m.classList.add('hidden'));$(id).classList.remove('hidden')};
$('login').onclick=()=>alert($('code').value.trim()?('以備用碼登入：'+$('code').value.trim()):'請先輸入備用碼，或使用遊客登入');
$('code').addEventListener('keydown',e=>{if(e.key==='Enter')$('login').click()});
$('guest').onclick=()=>{let c=localStorage.getItem('t4-backup');if(!c){c=Array.from({length:8},()=>'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random()*31)]).join('');localStorage.setItem('t4-backup',c)}$('myCode').textContent=c;show('codePage')};
$('copyCode').onclick=async()=>{try{await navigator.clipboard.writeText($('myCode').textContent);$('copyCode').textContent='已複製 ✓'}catch(e){alert('備用碼：'+$('myCode').textContent)}};
$('confirmCode').onclick=()=>{const n=$('playerName').value.trim();if(!n){alert('請先輸入名字');$('playerName').focus();return}localStorage.setItem('t4-name',n);$('homeName').textContent=n+'・菜鳥交易員';show('homePage')};

$('playerCard').onclick=()=>{const d=$('pDetail');d.classList.toggle('hidden');document.querySelector('.homebox').classList.toggle('expanded',!d.classList.contains('hidden'))};
