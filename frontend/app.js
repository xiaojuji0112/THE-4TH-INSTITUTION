const code=document.getElementById('code');
document.getElementById('login').onclick=()=>alert(code.value.trim()?('以備用碼登入：'+code.value.trim()):'請先輸入備用碼，或使用遊客登入');
document.getElementById('guest').onclick=()=>alert('下一步：創建角色');
code.addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('login').click()});
