/* MyWallet v7 layer: advanced customization, PIN settings, encrypted backups, settings search.
   Loaded BEFORE the main script; everything here is looked up lazily (S, pf, setPf, ... are defined by index.html). */
(()=>{
"use strict";
const $=id=>document.getElementById(id),te=new TextEncoder(),td=new TextDecoder();
const E=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const b64=u=>{let s="";for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s)};
const ub64=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0));

/* ---------- styles ---------- */
const st=document.createElement("style");st.textContent=`
html.amoled[data-theme=dark]{--bg:#000;--panel:#08090d;--panel2:#0b0d12;--border:#171a22;--input:#000}
html[data-radius=sharp] .card,html[data-radius=sharp] .sheet,html[data-radius=sharp] .chip,html[data-radius=sharp] .toast,html[data-radius=sharp] input,html[data-radius=sharp] select{border-radius:5px!important}
html[data-radius=round] .card,html[data-radius=round] .sheet{border-radius:28px!important}
html[data-density=compact] .card{padding:9px 11px;margin-bottom:8px}html[data-density=compact] .tx{padding:6px 4px}html[data-density=compact] .set-item{padding:8px 2px}
html[data-density=roomy] .card{padding:19px;margin-bottom:17px}html[data-density=roomy] .tx{padding:16px 4px}html[data-density=roomy] .set-item{padding:18px 2px}
html[data-font=clean] body{font-family:Tahoma,Arial,system-ui,sans-serif}
html[data-font=serif] body{font-family:"Traditional Arabic","Noto Naskh Arabic",Georgia,serif}
html.no-anim *,html.no-anim *::before,html.no-anim *::after{animation:none!important;transition:none!important}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important}}
button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
#proFind{width:100%;margin:2px 0 12px;padding:11px 14px;border-radius:14px;border:1px solid var(--border);background:var(--input)}
.pro-color{width:44px;height:34px;padding:0;border:0;background:none}
.pro-tabs{display:flex;gap:10px;flex-wrap:wrap}.pro-tabs label{display:flex;gap:5px;align-items:center;font-size:13px}
`;document.head.appendChild(st);

/* ---------- color helpers (custom accent) ---------- */
const h2r=h=>{h=h.replace("#","");return[0,2,4].map(i=>parseInt(h.substr(i,2),16))};
const mix=(a,b,t)=>"#"+a.map((v,i)=>Math.round(v*(1-t)+b[i]*t).toString(16).padStart(2,"0")).join("");
function rotate(rgb,deg){let[r,g,b]=rgb.map(v=>v/255);const mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h=0,s=0,l=(mx+mn)/2;const d=mx-mn;
  if(d){s=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h*=60}
  h=(h+deg)%360;const f=n=>{const k=(n+h/30)%12,a=s*Math.min(l,1-l);return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))))};return[f(0),f(8),f(4)]}
const hex=rgb=>"#"+rgb.map(v=>v.toString(16).padStart(2,"0")).join("");
function applyCustomAccent(dark){
  const c=pf("accentCustom");if(pf("accent")!=="custom"||!/^#[0-9a-f]{6}$/i.test(c||""))return;
  const R=document.documentElement,rgb=h2r(c),a2=rotate(rgb,35),base=dark?mix(rgb,[255,255,255],.12):c;
  R.style.setProperty("--accent",base);R.style.setProperty("--accent2",hex(a2));R.style.setProperty("--arg",rgb.join(","));
  R.style.setProperty("--hero1",dark?mix(rgb,[7,12,25],.8):mix(rgb,[255,255,255],.85));
  R.style.setProperty("--hero2",dark?mix(a2,[7,12,25],.8):mix(a2,[255,255,255],.85));
  const mt=document.querySelector("meta[name=theme-color]");if(mt&&!dark)mt.content=c;
}


/* ---------- contrast guard: every accent colour (preset or custom) is nudged until text/white-on-fill reach WCAG AA 4.5:1 ---------- */
const lum=h=>{const r=h2r(h).map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*r[0]+.7152*r[1]+.0722*r[2]};
const cr=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const minCr=(c,l)=>Math.min(...l.map(b=>cr(c,b)));
function nudge(c,list,dir){let o=c;for(let t=1;t<=24&&minCr(o,list)<4.5;t++)o=mix(h2r(c),dir>0?[255,255,255]:[0,0,0],t*.04);return o}
function fixContrast(dark,amoled){
  const R=document.documentElement,g=n=>(R.style.getPropertyValue(n)||"").trim(),ok=h=>/^#[0-9a-f]{6}$/i.test(h);
  const a=g("--accent"),a2=g("--accent2");if(!ok(a)||!ok(a2))return;
  const bgs=dark?(amoled?["#000000","#08090d","#0b0d12"]:["#070c19","#0f1729","#121c33"]):["#edf1f8","#ffffff","#f5f7fc"];
  const hero=[g("--hero1"),g("--hero2")].filter(ok),W=["#ffffff"];
  R.style.setProperty("--accent-t",nudge(a,bgs.concat(hero),dark?1:-1));
  R.style.setProperty("--accent",nudge(a,W,-1));R.style.setProperty("--accent2",nudge(a2,W,-1));
}
/* ---------- apply preferences ---------- */
const NAVS=[["stats","الإحصاء"],["wealth","الثروة"],["debts","الديون"],["plan","التخطيط"]];
function apply(){
  const R=document.documentElement;
  R.dataset.radius=pf("radius")||"normal";R.dataset.density=pf("density")||"normal";R.dataset.font=pf("font")||"system";
  R.classList.toggle("amoled",!!pf("amoled"));R.classList.toggle("no-anim",pf("anim")==="off");
  applyCustomAccent(R.dataset.theme==="dark");
  fixContrast(R.dataset.theme==="dark",R.classList.contains("amoled"));
  const hid=pf("navHide")||[];
  NAVS.forEach(([t])=>{const b=document.querySelector(`nav button[data-t="${t}"]`);if(b)b.style.display=hid.includes(t)?"none":""});
}

/* ---------- settings UI ---------- */
const NUMS=[["en","1,234.00"],["fr-FR","1 234,00"],["de-DE","1.234,00"],["ar-EG","١٬٢٣٤٫٠٠"]];
const ROWS=[
 {k:"amoled",ico:"🌑",t:"أسود كامل (AMOLED)",s:"في الوضع الداكن — يوفر البطارية",sw:1},
 {k:"radius",ico:"⬜",t:"شكل الزوايا",s:"حادة أو عادية أو مستديرة",seg:[["sharp","حادة"],["normal","عادية"],["round","مستديرة"]],d:"normal"},
 {k:"density",ico:"↕️",t:"كثافة العرض",s:"المسافات بين العناصر",seg:[["compact","مضغوط"],["normal","عادي"],["roomy","واسع"]],d:"normal"},
 {k:"font",ico:"🔤",t:"نوع الخط",s:"خطوط الجهاز المتوفرة فقط (بدون إنترنت)",seg:[["system","افتراضي"],["clean","واضح"],["serif","نسخ"]],d:"system"},
 {k:"anim",ico:"🎞️",t:"الحركات والتأثيرات",s:"إيقافها يسرّع الأجهزة الضعيفة",seg:[["auto","تلقائي"],["off","إيقاف"]],d:"auto"},
 {k:"numLoc",ico:"🔢",t:"شكل الأرقام",s:"يؤثر على عرض المبالغ",sel:NUMS,d:"en"},
 {k:"curLabel",ico:"💱",t:"رمز العملة المعروض",s:"مثال: دج أو $ — لا يغيّر بياناتك",txt:1},
 {k:"curPos",ico:"↔️",t:"مكان العملة",s:"قبل المبلغ أو بعده",seg:[["post","بعد"],["pre","قبل"]],d:"post"},
 {k:"hideLaunch",ico:"🙈",t:"إخفاء الأرصدة عند فتح التطبيق",s:"خصوصية عند الفتح أمام الآخرين",sw:1}
];
function rowHtml(r){
  const ctl=r.sw?`<input type="checkbox" class="sw" data-pk="${r.k}">`
   :r.seg?`<div class="seg neutral" data-pseg="${r.k}">${r.seg.map(o=>`<button data-v="${o[0]}">${o[1]}</button>`).join("")}</div>`
   :r.sel?`<select data-pk="${r.k}" style="width:auto">${r.sel.map(o=>`<option value="${o[0]}">${o[1]}</option>`).join("")}</select>`
   :`<input type="text" data-pk="${r.k}" maxlength="6" style="width:80px">`;
  return `<div class="set-item"><div class="sl"><span class="si">${r.ico}</span><div>${r.t}<small>${r.s}</small></div></div>${ctl}</div>`;
}
let built=false;
function build(){
  const t=$("t-set");if(!t||built)return;built=true;
  const fd=document.createElement("input");fd.id="proFind";fd.type="search";fd.placeholder="🔍 ابحث في الإعدادات";fd.setAttribute("aria-label","Search settings");
  t.insertBefore(fd,t.firstChild);
  const heads=[...t.querySelectorAll(".set-h")],sec=heads.find(h=>h.textContent.trim()==="الأمان"),data=heads.find(h=>h.textContent.trim()==="البيانات والنسخ الاحتياطي");
  const ap=document.createElement("div");ap.id="proApp";
  ap.innerHTML=`<div class="set-h">تخصيص متقدم</div><div class="card">
   <div class="set-item"><div class="sl"><span class="si">🎨</span><div>لون مخصص<small>اختر أي لون للتطبيق</small></div></div><input type="color" class="pro-color" id="proColor" aria-label="Custom accent color"></div>
   ${ROWS.map(rowHtml).join("")}
   <div class="set-item"><div class="sl"><span class="si">🧭</span><div>التبويبات الظاهرة<small>الرئيسية والمزيد ثابتتان</small></div></div></div>
   <div class="pro-tabs" id="proTabs" style="padding:0 4px 8px">${NAVS.map(n=>`<label><input type="checkbox" data-nav="${n[0]}"> ${n[1]}</label>`).join("")}</div>
   <div class="set-item"><div class="sl"><span class="si">♻️</span><div>إعادة المظهر الافتراضي<small>لا تلمس بياناتك</small></div></div><button id="proReset">إعادة</button></div></div>`;
  if(sec)t.insertBefore(ap,sec);else t.appendChild(ap);
  const sc=document.createElement("div");sc.id="proSec";
  sc.innerHTML=`<div class="card" style="margin-top:-4px">
   <div class="set-item"><div class="sl"><span class="si">🔢</span><div>رمز PIN<small id="pinInfo"></small></div></div><div style="display:flex;gap:6px"><button id="pinSetBtn">تعيين</button><button id="pinRmBtn" style="display:none">حذف</button></div></div>
   <div class="set-item" id="pinShufRow"><div class="sl"><span class="si">🔀</span><div>خلط أزرار الأرقام<small>يصعّب التجسس على رمزك</small></div></div><input type="checkbox" class="sw" id="pinShuf"></div>
   <div class="set-item"><div class="sl"><span class="si">🛡️</span><div>نسخة احتياطية مشفّرة<small>AES-256 بكلمة مرور — لا يمكن فتحها بدونها</small></div></div><button id="encBtn">حفظ</button></div></div>`;
  if(data)t.insertBefore(sc,data);else t.appendChild(sc);
}
function render(){
  build();
  document.querySelectorAll("#proApp [data-pk]").forEach(e=>{const k=e.dataset.pk,r=ROWS.find(x=>x.k===k),v=pf(k);if(e.type==="checkbox")e.checked=!!v;else e.value=v==null||v===""?(r.d||""):v});
  document.querySelectorAll("#proApp [data-pseg]").forEach(g=>{const k=g.dataset.pseg,r=ROWS.find(x=>x.k===k),cur=pf(k)||r.d;g.querySelectorAll("button").forEach(b=>b.classList.toggle("on",b.dataset.v===cur))});
  const hid=pf("navHide")||[];document.querySelectorAll("#proTabs [data-nav]").forEach(c=>c.checked=!hid.includes(c.dataset.nav));
  const c=pf("accentCustom");if($("proColor"))$("proColor").value=/^#[0-9a-f]{6}$/i.test(c||"")?c:"#3b6bff";
  const cl=$("curLabelFix");void cl;
  renderPin();
}
function renderPin(){
  if(!$("pinInfo"))return;const on=!!(lk().pin&&lk().pin.h);
  $("pinInfo").textContent=pinSupported()?(on?"مفعّل — يُطلب عند الفتح":"احمِ التطبيق برمز من 4 إلى 8 أرقام"):"غير متاح في هذا المتصفح";
  $("pinSetBtn").textContent=on?"تغيير":"تعيين";$("pinSetBtn").disabled=!pinSupported();
  $("pinRmBtn").style.display=on?"":"none";$("pinShufRow").style.display=on?"flex":"none";$("pinShuf").checked=!!lk().shuffle;
  const act=lockActive();$("lockDelayRow").style.display=$("lockHideRow").style.display=act?"flex":"none";
}
function ask(title,fields,ok){
  openSheet(`<h2>${title}</h2>${fields.map(f=>`<div class="field"><label>${f.l}</label><input type="password" id="pa_${f.id}" autocomplete="off" ${f.num?'inputmode="numeric" maxlength="8" pattern="[0-9]*"':""}></div>`).join("")}<div class="btns"><button id="paX">إلغاء</button><button class="pri" id="paS">حفظ</button></div>`);
  $("paX").onclick=closeSheet;$("paS").onclick=()=>ok(Object.fromEntries(fields.map(f=>[f.id,$("pa_"+f.id).value])));
  setTimeout(()=>{const f=$("pa_"+fields[0].id);f&&f.focus()},50);
}
async function setPinFlow(){
  const has=!!(lk().pin&&lk().pin.h);
  const go=()=>ask(has?"تغيير رمز PIN":"تعيين رمز PIN",[{id:"a",l:"الرمز الجديد (4–8 أرقام)",num:1},{id:"b",l:"أعد كتابته",num:1}],async v=>{
    if(!/^\d{4,8}$/.test(v.a))return toast("PIN must be 4 to 8 digits");
    if(v.a!==v.b)return toast("PINs do not match");
    if(/^(\d)\1+$/.test(v.a)||"01234567890".includes(v.a)||"09876543210".includes(v.a))return toast("PIN is too easy to guess");
    await pinSet(v.a);closeSheet();toast("PIN is set");renderPin();});
  if(!has)return go();
  ask("تأكيد الرمز الحالي",[{id:"c",l:"الرمز الحالي",num:1}],async v=>{if(await pinCheck(v.c))go();else toast("Wrong PIN")});
}
/* ---------- encrypted backup ---------- */
async function deriveKey(pw,salt,it,use){const km=await crypto.subtle.importKey("raw",te.encode(pw),"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:it},km,{name:"AES-GCM",length:256},false,[use])}
async function encryptObj(o,pw){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),it=250000;
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},await deriveKey(pw,salt,it,"encrypt"),te.encode(JSON.stringify(o))));
  return{app:"MyWallet",enc:1,kdf:"PBKDF2-SHA256",it,salt:b64(salt),iv:b64(iv),data:b64(ct)}}
async function decryptObj(f,pw){const it=Math.min(Math.max(+f.it||250000,1e5),2e6);
  const pt=await crypto.subtle.decrypt({name:"AES-GCM",iv:ub64(f.iv)},await deriveKey(pw,ub64(f.salt),it,"decrypt"),ub64(f.data));return JSON.parse(td.decode(pt))}
function exportEnc(){
  if(!window.crypto||!crypto.subtle)return toast("Encryption is not available here");
  ask("نسخة احتياطية مشفّرة",[{id:"a",l:"كلمة المرور (8 أحرف على الأقل)"},{id:"b",l:"أعد كتابتها"}],async v=>{
    if(v.a.length<8)return toast("Password must be at least 8 characters");
    if(v.a!==v.b)return toast("Passwords do not match");
    try{flushSave();const o={app:"MyWallet",version:5,exported:new Date().toISOString(),currency:S.currency,prefs:S.prefs,...snapObj()};
      const f=await encryptObj(o,v.a);closeSheet();setPf("lastBackup",today());
      await download(`mywallet_backup_${today()}.enc.json`,JSON.stringify(f),"application/json");toast("Backup saved");
    }catch(e){toast("Could not encrypt")}
  });
}
function importJson(t){
  let o;try{o=JSON.parse(t)}catch(_){return toast("Invalid file")}
  if(o&&o.enc===1&&o.salt&&o.iv&&o.data){
    return ask("ملف مشفّر",[{id:"a",l:"كلمة المرور"}],async v=>{
      try{const d=await decryptObj(o,v.a);closeSheet();restoreData(d)}catch(_){toast("Wrong password or damaged file")}});
  }
  restoreData(o);
}

/* ---------- settings search ---------- */
function find(q){
  q=q.trim().toLowerCase();const t=$("t-set");
  t.querySelectorAll(".card").forEach(c=>{
    const items=c.querySelectorAll(".set-item");let any=!q;
    items.forEach(i=>{const m=!q||i.textContent.toLowerCase().includes(q);i.style.display=m?"":"none";if(m)any=true});
    c.style.display=any?"":"none";const h=c.previousElementSibling;if(h&&h.classList.contains("set-h"))h.style.display=any?"":"none";
  });
}
function bind(){
  build();
  if(window.__recovered==="bak")setTimeout(()=>toast("Your data was damaged and was restored from the last safe copy"),900);
  else if(window.__recovered==="none")setTimeout(()=>toast("Stored data could not be read. A rescue copy was kept on this device"),900);
  if(pf("hideLaunch")&&!pf("hide"))S.prefs=Object.assign(S.prefs||{},{hide:true});
  const t=$("t-set");
  t.addEventListener("input",e=>{if(e.target.id==="proFind")find(e.target.value);
    const k=e.target.dataset&&e.target.dataset.pk;if(k&&e.target.type==="text"){setPf(k,e.target.value.trim().slice(0,6));refreshAll()}});
  t.addEventListener("change",e=>{
    const el=e.target;
    if(el.id==="proColor"){setPf("accentCustom",el.value);setPf("accent","custom");applyPrefs();renderPrefs();return}
    if(el.id==="pinShuf"){S.lock=Object.assign(lk(),{shuffle:el.checked});save();return}
    if(el.dataset.nav){const h=new Set(pf("navHide")||[]);el.checked?h.delete(el.dataset.nav):h.add(el.dataset.nav);setPf("navHide",[...h]);applyPrefs();return}
    const k=el.dataset.pk;if(!k||el.type==="text")return;
    setPf(k,el.type==="checkbox"?el.checked:el.value);applyPrefs();refreshAll();
  });
  t.addEventListener("click",e=>{
    const b=e.target.closest("[data-pseg] button");
    if(b){setPf(b.parentElement.dataset.pseg,b.dataset.v);applyPrefs();refreshAll();render();return}
    const id=(e.target.closest("button")||{}).id;
    if(id==="pinSetBtn")setPinFlow();
    else if(id==="pinRmBtn")ask("حذف رمز PIN",[{id:"c",l:"الرمز الحالي",num:1}],async v=>{if(await pinCheck(v.c)){pinRemove();closeSheet();toast("PIN removed");renderPin()}else toast("Wrong PIN")});
    else if(id==="encBtn")exportEnc();
    else if(id==="proReset"){["accent","accentCustom","radius","density","font","anim","amoled","numLoc","curLabel","curPos","navHide","hideLaunch"].forEach(k=>{if(S.prefs)delete S.prefs[k]});save();applyPrefs();refreshAll();render();toast("Appearance reset")}
  });
}
window.__pro={fixContrast,apply,render,bind,renderPin,importJson,encryptObj,decryptObj};
})();
