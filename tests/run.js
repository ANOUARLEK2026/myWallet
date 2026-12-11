const {JSDOM,VirtualConsole}=require('jsdom');const fs=require('fs');const path=require('path');
const root=path.join(__dirname,'..','www')+'/';
const html=fs.readFileSync(root+'index.html','utf8').replace(/<script src="([^"]+)"><\/script>/g,(m,f)=>'<script>'+fs.readFileSync(root+f,'utf8').replace(/<\/script/g,'<\\/script')+'</script>');
let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++};
function boot(store={}){
  const errs=[];const vc=new VirtualConsole();vc.on('jsdomError',e=>errs.push(String(e.detail||e.message||e).slice(0,300)));
  const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://localhost/',virtualConsole:vc,pretendToBeVisual:true,beforeParse(w){
    Object.entries(store).forEach(([k,v])=>w.localStorage.setItem(k,v));
    Object.defineProperty(w,'crypto',{value:require('crypto').webcrypto,configurable:true});
    w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.matchMedia=w.matchMedia||(()=>({matches:false,addEventListener(){},addListener(){}}));
    w.Element.prototype.scrollTo=function(){};w.scrollTo=()=>{};
  }});
  dom.errs=errs;return dom;
}
const ev=(d,c)=>d.window.eval(c);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const A=()=>(async()=>{
 // 1 fresh
 let d=boot();await sleep(300);
 ok(d.errs.length===0,'fresh boot no errors '+d.errs.join('|'));
 ok(!!d.window.document.getElementById('pinPad'),'pin pad built');
 ok(!!d.window.document.getElementById('proApp'),'pro settings built');
 // 2 legacy data with snap inside main
 const legacy={tx:[{id:1,kind:'Expense',amount:50,category:'Food',date:'2026-12-01',note:'x'},{id:2,kind:'Income',amount:900,category:'Salary',date:'2026-12-02',note:''}],nextId:3,debts:[{id:1,name:'Ali',dir:'owe',amount:100}],snap:{at:new Date().toISOString().replace(/\.\d+Z/,'.000Z'),data:{tx:[],nextId:1}},prefs:{accent:'teal'}};
 d=boot({'mywallet.v3':JSON.stringify(legacy)});await sleep(300);
 ok(d.errs.length===0,'legacy boot no errors '+d.errs.join('|'));
 ok(ev(d,'S.tx.length')===2,'legacy tx kept');
 ok(ev(d,'S.prefs.accent')==='teal','legacy prefs kept');
 ok(!!ev(d,'S.snap&&S.snap.data&&S.snap.data.nextId===1'),'legacy snap read from main blob');
 ev(d,'save()');await sleep(400);
 const main=JSON.parse(d.window.localStorage.getItem('mywallet.v3'));
 ok(main.snap===null,'main blob no longer carries snap');
 ok(!!d.window.localStorage.getItem('mywallet.v3.snap'),'snap in own key');
 ok(!!d.window.localStorage.getItem('mywallet.v3.bak'),'bak created');
 ok(!!d.window.localStorage.getItem('mywallet.v3.pre-debts'),'pre-debts raw copy kept');
 // reload picks snap
 d=boot(Object.fromEntries(Object.keys(d.window.localStorage).map(k=>[k,d.window.localStorage.getItem(k)])));await sleep(200);
 ok(!!ev(d,'S.snap&&S.snap.data&&S.snap.data.nextId===1')&&ev(d,'S.tx.length')===2,'reload ok with split snap');
 // 3 corrupt
 const good=JSON.stringify(legacy);
 d=boot({'mywallet.v3':'{broken','mywallet.v3.bak':good});await sleep(300);
 ok(ev(d,'S.tx.length')===2,'corrupt -> restored from bak');
 ok(Object.keys(d.window.localStorage).some(k=>k.startsWith('mywallet.v3.corrupt.')),'corrupt raw preserved');
 d=boot({'mywallet.v3':'{broken'});await sleep(300);
 ok(ev(d,'S.tx.length')===0&&Object.keys(d.window.localStorage).some(k=>k.startsWith('mywallet.v3.corrupt.')),'corrupt no bak -> raw kept, empty state');
 // 4 pollution
 d=boot({'mywallet.v3':'{"tx":[],"__proto__":{"polluted":1},"prefs":{"constructor":{"x":1}}}'});await sleep(200);
 ok(ev(d,'S.polluted')===undefined&&ev(d,'({}).polluted')===undefined,'proto keys stripped');
 // 5 sanitize
 d=boot();await sleep(200);
 const r=JSON.parse(ev(d,`JSON.stringify((()=>{const x=sanitizeBackup({tx:[{id:1,kind:'Expense',amount:5,date:'2026-01-01'},{id:1,kind:'Expense',amount:6,date:'2026-01-02'},{kind:'Bad',amount:1,date:'2026-01-01'},{id:9,kind:'Income',amount:'x',date:'2026-01-01'},{id:3,kind:'Income',amount:7,date:'bad'}],debts:'oops',budgets:[1]});return {n:x.tx.length,ids:x.tx.map(t=>t.id),sk:x.__skipped,nx:x.nextId,debts:'debts' in x,bud:'budgets' in x}})())`));
 ok(r.n===2&&r.sk===3&&new Set(r.ids).size===2&&r.nx>2&&!r.debts&&!r.bud,'sanitize drops invalid, dedups ids '+JSON.stringify(r));
 ok(ev(d,'sanitizeBackup({tx:"x"})')===null,'sanitize rejects non-array tx');
 // 6 csv
 ev(d,`S.tx=[{id:1,kind:'Expense',amount:5,category:'Food',date:'2026-01-01',note:'=HYPERLINK("x")'},{id:2,kind:'Expense',amount:7,category:'Food',date:'2026-01-02',note:'-5 refund'}];S.nextId=3`);
 let csv='';d.window.download=()=>{};ev(d,'window.__c=null');
 ev(d,'download=async(n,t)=>{window.__c=t}');ev(d,'exportCsv()');csv=ev(d,'window.__c');
 ok(csv.includes("'=HYPERLINK")&&csv.includes("'-5 refund"),'csv export neutralises formulas');
 ev(d,'S.tx=[];S.nextId=1');ev(d,`importCsv(${JSON.stringify(csv)})`);
 ok(ev(d,'S.tx.map(t=>t.note).join("|")')==='=HYPERLINK("x")|-5 refund','csv round trip restores notes');
 // 7 PIN
 ev(d,'window.__pin=null');
 await ev(d,'pinSet("2580")');
 ok(ev(d,'hasPin()')&&ev(d,'lockActive()'),'pin active');
 ok(await ev(d,'pinCheck("2580")')===true&&await ev(d,'pinCheck("1111")')===false,'pin check');
 ok(!JSON.stringify(ev(d,'S.lock')).includes('2580'),'pin not stored in clear');
 ev(d,'showLock()');ok(ev(d,'lockState.locked'),'locked');
 for(let i=0;i<5;i++){for(const k of '1357')await ev(d,`pinPress("${k}")`);}
 ok(ev(d,'lk().fails')===5&&ev(d,'lk().until')>Date.now(),'lockout after 5 fails');
 await ev(d,'pinPress("2")');ok(ev(d,'pinBuf')==='','keys ignored during lockout');
 ev(d,'S.lock.until=0;S.lock.fails=0');
 for(const k of '2580')await ev(d,`pinPress("${k}")`);await sleep(50);
 ok(ev(d,'lockState.locked')===false,'correct PIN unlocks');
 const lk=JSON.parse(d.window.localStorage.getItem('mywallet.v3')).lock;ok(!!lk.pin&&lk.pin.h,'pin persisted immediately');
 // reboot: locked at start
 d=boot(Object.fromEntries(Object.keys(d.window.localStorage).map(k=>[k,d.window.localStorage.getItem(k)])));await sleep(300);
 ok(ev(d,'lockState.locked')&&d.window.document.documentElement.classList.contains('locked'),'boots locked with PIN');
 // 8 encryption
 const rt=await d.window.eval(`(async()=>{const o={tx:[{id:1,kind:'Expense',amount:5,date:'2026-01-01'}]};const f=await __pro.encryptObj(o,'correct horse');const good=await __pro.decryptObj(f,'correct horse');let bad='no';try{await __pro.decryptObj(f,'wrong pass');bad='decrypted'}catch(e){bad='rejected'}return JSON.stringify({g:good.tx[0].amount,bad,plain:JSON.stringify(f).includes('Expense')})})()`);
 const rr=JSON.parse(rt);ok(rr.g===5&&rr.bad==='rejected'&&!rr.plain,'encrypted backup round trip + wrong password rejected');
 // 9 prefs
 d=boot();await sleep(200);
 ev(d,'setPf("radius","round");setPf("density","compact");setPf("amoled",true);setPf("navHide",["plan"]);applyPrefs()');
 const R=d.window.document.documentElement;
 ok(R.dataset.radius==='round'&&R.dataset.density==='compact'&&R.classList.contains('amoled'),'appearance prefs applied');
 ok(d.window.document.querySelector('nav button[data-t=plan]').style.display==='none','tab hidden');
 ev(d,'setPf("accent","custom");setPf("accentCustom","#ff8800");applyPrefs()');
 ok(R.style.getPropertyValue('--arg')==='255,136,0','custom accent applied');
 ev(d,'S.currency="DZD";setPf("numLoc","fr-FR");setPf("curLabel","دج");setPf("curPos","pre")');
 const m=ev(d,'money(1234.5)');ok(/دج/.test(m)&&m.indexOf('دج')<m.indexOf('1'),'money prefix label '+m);
 ev(d,'setPf("numLoc","en");setPf("curPos","post");setPf("curLabel","")');ok(ev(d,'money(1234.5)').includes('1,234.50 DZD'),'money default unchanged');
 })();
const B=()=>(async()=>{
 const d=boot();await sleep(300);const w=d.window,doc=w.document;
 for(const t of ['dash','tx','stats','wealth','debts','plan','set']){ev(d,`showTab("${t}")`);}
 ok(d.errs.length===0,'all tabs render '+d.errs.join('|'));
 // PIN flow through UI
 doc.getElementById('pinSetBtn').click();await sleep(50);
 doc.getElementById('pa_a').value='2580';doc.getElementById('pa_b').value='2580';doc.getElementById('paS').click();await sleep(600);
 ok(ev(d,'hasPin()'),'PIN set through UI');
 doc.getElementById('pinSetBtn').click();await sleep(50);
 doc.getElementById('pa_c').value='0000';doc.getElementById('paS').click();await sleep(600);
 ok(doc.getElementById('pa_a')===null,'wrong current PIN blocks change');
 // easy pin rejected
 ev(d,'pinRemove()');doc.getElementById('pinSetBtn').click();await sleep(50);
 doc.getElementById('pa_a').value='1234';doc.getElementById('pa_b').value='1234';doc.getElementById('paS').click();await sleep(300);
 ok(!ev(d,'hasPin()'),'easy PIN rejected');
 // settings search
 const f=doc.getElementById('proFind');f.value='PIN';f.dispatchEvent(new w.Event('input',{bubbles:true}));
 const vis=[...doc.querySelectorAll('#t-set .set-item')].filter(i=>i.style.display!=='none').length;ok(vis>=1&&vis<6,'settings search filters ('+vis+')');
 // restore via sanitized backup with prefs poison
 ev(d,`restoreData({tx:[{id:1,kind:'Expense',amount:3,date:'2026-02-02'}],prefs:{"__proto__":{"z":1}}})`);ok(ev(d,'S.tx.length')===1&&ev(d,'({}).z')===undefined,'restore sanitised');
 console.log(fails?'FAILED':'ALL PASS (section)');
})();

const CC=()=>(async()=>{
 const d=boot();await sleep(300);const R=d.window.document.documentElement;
 const lumF=h=>{const r=[1,3,5].map(i=>parseInt(h.substr(i,2),16)/255).map(v=>v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*r[0]+.7152*r[1]+.0722*r[2]};
 const cr=(a,b)=>{const x=lumF(a),y=lumF(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
 const names=ev(d,'Object.keys(ACCENTS)');let worst=99,worstW=99;
 for(const th of ['light','dark','amoled']){
  for(const ac of [...names,'custom']){
   ev(d,`S.theme="${th==='light'?'light':'dark'}";setPf("amoled",${th==='amoled'});setPf("accentCustom","#ffcc00");setPf("accent","${ac}");applyTheme()`);
   const g=n=>R.style.getPropertyValue(n).trim();
   const bgs=th==='light'?['#edf1f8','#ffffff','#f5f7fc']:th==='dark'?['#070c19','#0f1729','#121c33']:['#000000','#08090d','#0b0d12'];
   const all=bgs.concat([g('--hero1'),g('--hero2')]);
   const t=Math.min(...all.map(b=>cr(g('--accent-t'),b))),w=Math.min(cr(g('--accent'),'#ffffff'),cr(g('--accent2'),'#ffffff'));
   worst=Math.min(worst,t);worstW=Math.min(worstW,w);
  }}
 ok(worst>=4.5,'accent text contrast >=4.5 on every accent/theme (worst '+worst.toFixed(2)+')');
 ok(worstW>=4.5,'white text on accent fills >=4.5 (worst '+worstW.toFixed(2)+')');
 const e=boot();await sleep(300);ok(e.window.document.getElementById('dEmpty').style.display==='','empty-state shown on a blank home');
 ev(e,'S.tx.push({id:1,kind:"Expense",amount:5,category:"Food",date:today(),note:""});refreshAll()');ok(e.window.document.getElementById('dEmpty').style.display==='none','empty-state hidden once data exists');
 ok(e.errs.length===0,'home renders without errors '+e.errs.join('|'));
})();

(async()=>{await A();await B();await CC();console.log(fails?'FAILED '+fails:'ALL TESTS PASS');process.exit(fails?1:0)})();
