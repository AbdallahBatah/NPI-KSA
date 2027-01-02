// SERVER MODE (real PostgreSQL + server rules): the date of a stock movement is the date of its document, an
// intermediate warehouse, and a substitute item approved by the general manager.
//  - a note keyed in late is received on its own date; its movements cannot be recorded twice although they are dated
//    before the note was keyed in;
//  - only the administration opens a warehouse; the storekeeper moves stock between warehouses within what is free, and
//    issues a request from a warehouse that exists;
//  - a substitute item is requested by the engineer, the storekeeper or the projects manager and decided by the general
//    manager alone.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t32-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
const PORT=Number(process.env.TEST_SERVER_PORT||5035);const U=`http://127.0.0.1:${PORT}/`;const OWNER=require('crypto').randomBytes(32).toString('hex');const fs=require('fs');
const seed=JSON.parse(fs.readFileSync(require('path').join(__dirname,'..','seed','seed.json')));
const T=d=>d+'T08:00:00.000Z';
{const p=JSON.parse(JSON.stringify(seed.projects.pdemo4));Object.assign(p,{id:'palt',code:'NPI-2026-095',name:'مشروع اختبار البدائل',log:[]});delete p.handover;delete p.materialsDone;
 p.budget.res.find(r=>r.id==='r002w').qty=2;p.budget.res.push({id:'rx',cat:'material',name:'محول 560 كيلوواط',unit:'عدد',itemId:'ix',qty:2,cost:10000,inQuote:false});seed.projects.palt=p}
seed.items.ix={id:'ix',code:'MAT-T-560',name:'محول اختبار 560 كيلوواط',unit:'عدد',cost:10000};
// the client's example: bought 1 at 10,000 on 2 Dec and 1 at 15,000 on 15 Dec; one already left on 18 Dec
Object.assign(seed.moves,{a1:{id:'a1',itemId:'ix',qty:1,from:'SUP',to:'MAIN',kind:'grn',ref:'T-A1',cost:10000,at:T('2026-12-02')},a2:{id:'a2',itemId:'ix',qty:1,from:'SUP',to:'MAIN',kind:'grn',ref:'T-A2',cost:15000,at:T('2026-12-15')},a3:{id:'a3',itemId:'ix',qty:1,from:'MAIN',to:'P:pdemo4',kind:'issue',ref:'IS-T-OLD',cost:10000,at:T('2026-12-18')}});
seed.mreqs.mqx={id:'mqx',code:'MR-2026-091',project:'palt',date:'2026-12-05',lines:[{resId:'rx',itemId:'ix',name:'محول اختبار 560 كيلوواط',line:'محول 560 كيلوواط',unit:'عدد',qty:1,issued:0,received:0}],note:'',status:'approved',by:'u0005',at:T('2026-12-05')};
seed.mreqs.mqc={id:'mqc',code:'MR-2026-092',project:'palt',date:'2026-12-05',lines:[{resId:'r0038',itemId:'ic6',name:seed.items.ic6.name,line:'كابلات',unit:seed.items.ic6.unit,qty:500,issued:0,received:0}],note:'',status:'approved',by:'u0005',at:T('2026-12-05')};
const VW=+(process.argv[2]||1366),VH=+(process.argv[3]||860),TAG=VW<700?'mob':'lap';
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',TAG,m);if(!c)fails++};
const D='pdemo4',Q='pdemo3';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
(async()=>{
 const b=await chromium.launch({env:{...process.env,LANG:'C.UTF-8',LC_ALL:'C.UTF-8'}});const ctx=await b.newContext({viewport:{width:VW,height:VH},acceptDownloads:true});const pg=await ctx.newPage();
 let cur='';let quiet=false;const errs=[];pg.on('pageerror',e=>errs.push('PAGEERR '+e.message+' @'+cur));pg.on('console',m=>{if(quiet)return;if(m.type()==='error'&&!m.text().includes('ERR_FAILED')&&!m.text().includes('status of 401'))errs.push('CONSOLE '+m.text()+' @'+cur)});
 await pg.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
 const srv=require('child_process').spawn(process.execPath,[require('path').join(__dirname,'..','server.js')],{env:{...process.env,PORT:String(PORT),DATABASE_URL:DB,BOOTSTRAP_OWNER_TOKEN:OWNER,REPLIT_DOMAINS:''},stdio:['ignore','pipe','pipe']});let srvOut='';srv.stdout.on('data',d=>srvOut+=d);srv.stderr.on('data',d=>srvOut+=d);
 process.on('exit',()=>{try{srv.kill()}catch(e){}});
 for(let i=0;i<60&&!srvOut.includes('listening');i++)await new Promise(r=>setTimeout(r,100));
 pg.on('response',r=>{if(!quiet&&r.status()===403&&r.url().includes('/api/data'))errs.push('HTTP403 '+r.request().method()+' '+r.url().replace(/^.*\/api\//,'/api/')+' @'+cur)});
 await pg.goto(U);await pg.evaluate(s=>{localStorage.clear();localStorage.setItem('npi-local-v1',JSON.stringify(s))},seed);await pg.reload();
 await pg.locator('#setupForm').waitFor();await pg.fill('#suOwnerToken',OWNER);await pg.fill('#suName','المدير العام');await pg.fill('#suUser','admin');await pg.fill('#suPass','Owner@2026x');await pg.fill('#suPass2','Owner@2026x');
 if(await pg.locator('#suImportLocal').count())await pg.locator('#suImportLocal').check();await pg.locator('#setupForm button[type=submit]').click();await pg.locator('.dash-h h1').waitFor({timeout:20000});
 const ctxA=await b.newContext();const pa=await ctxA.newPage();await pa.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());await pa.goto(U);await pa.locator('#loginForm').waitFor();await pa.fill('#lgUser','admin');await pa.fill('#lgPass','Owner@2026x');await pa.locator('#loginForm button[type=submit]').click();await pa.locator('.dash-h h1').waitFor({timeout:20000});
 const ST=async()=>{const d=await pa.evaluate(()=>fetch('/api/data').then(r=>r.json()));for(const k of ['moves','issues','mreqs','dlogs','returns','templates','claims','spay','projects'])d[k]=d[k]||{};return d};
 const mine=()=>pg.evaluate(()=>fetch('/api/data').then(r=>r.json()));
 // direct API call as the signed-in user: returns [status, error text]
 const put=async(col,id,body)=>{quiet=true;try{return await pg.evaluate(async([col,id,body])=>{const r=await fetch(`/api/data/${col}/${id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});let j={};try{j=await r.json()}catch(e){}return[r.status,j.error||'']},[col,id,body])}finally{await pg.waitForTimeout(60);quiet=false}};
 const vis=sel=>pg.locator(sel+':visible');
 const click=async sel=>{await vis(sel).first().click();await pg.waitForTimeout(450)};
 const has=async sel=>(await vis(sel).count())>0;
 const tab=async k=>click(`[data-act="ptab"][data-k="${k}"]`);
 const shErr=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').first().innerText():'';
 const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
 const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(150)}};
 const btn=async label=>{const l=pg.locator('#sheet footer button',{hasText:label});if(!(await l.count())){ok(false,`no sheet button «${label}» @${cur}: `+(await pg.locator('#sheet footer button').allInnerTexts()).join('|'));return}await l.first().click();await pg.waitForTimeout(650)};
 const PWS={admin:'Owner@2026x'};const PW=u=>PWS[u]||'Npi@2026';let curUser='admin';
 const logout=async()=>{await pg.evaluate(()=>fetch('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}));curUser=null;await pg.goto(U+'#home');await pg.reload();await pg.locator('#loginForm').waitFor();await pg.waitForTimeout(300)};
 const login=async(u,p)=>{cur='login '+u;for(let k=0;k<3;k++){await pg.fill('#lgUser',u);await pg.fill('#lgPass',p);await pg.waitForTimeout(80);if(await pg.inputValue('#lgUser')===u&&await pg.inputValue('#lgPass'))break;await pg.waitForTimeout(300)}await pg.locator('#loginForm button[type=submit]').first().click();await pg.waitForTimeout(900);if(await pg.locator('.dash-h h1, #forceForm').count())curUser=u};
 const as=async(un,hash='home')=>{if(un==='gm')un='admin';cur=un+'@'+hash;
  if(curUser!==un){if(curUser)await logout();else{await pg.goto(U);await pg.reload();await pg.locator('#loginForm').waitFor();await pg.waitForTimeout(300)}await login(un,PW(un));
   if(await pg.locator('#forceForm').count()){PWS[un]='Changed2026x';await pg.fill('#fcPass','Changed2026x');await pg.fill('#fcPass2','Changed2026x');await pg.locator('#forceForm button[type=submit]').click();await pg.waitForTimeout(800)}
   if(!(await pg.locator('.dash-h h1').count())){console.log('LOGIN FAILED',un,await pg.locator('#lgErr').innerText().catch(()=>''));throw new Error('login failed '+un)}curUser=un}
  await pg.goto(U+'#'+hash);await pg.reload();await pg.locator('.content').waitFor();await pg.waitForTimeout(350)};
 const who={};Object.values((await ST()).team).forEach(m=>who[m.username]=m);
 const bal=(s,where,id)=>Math.round(Object.values(s.moves).reduce((t,m)=>m.itemId!==id?t:t+(m.to===where?m.qty:0)-(m.from===where?m.qty:0),0)*100)/100;
 const now=()=>new Date().toISOString();let s,r;const iso=d=>new Date(Date.now()-d*864e5-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
 const near=(a,b,e=0.05)=>Math.abs(Number(a)-Number(b))<=e;
 const today=new Date().toISOString().slice(0,10);const nowI=()=>new Date().toISOString();
 // ---------- A. the note's date ----------
 await as('store','home');await click('[data-act="fulfillMreq"][data-id="mqx"]');await pg.fill('#sheet [data-k="date"]','2026-12-10');await btn('تنفيذ');await pg.waitForTimeout(900);s=await ST();const isx=Object.values(s.issues).find(i=>i.mreq==='mqx');
 ok(!!isx&&isx.date==='2026-12-10'&&isx.status==='sent'&&bal(s,'MAIN','ix')===1,'A the storekeeper issues a note dated 10 Dec; nothing moves yet');
 await as('eng1','home');await click(`[data-act="confirmIssue"][data-id="${isx.id}"]`);await pg.waitForTimeout(1500);s=await ST();const mvx=Object.values(s.moves).find(m=>m.ref===isx.code);
 ok(!!mvx&&mvx.at.startsWith('2026-12-10T')&&mvx.rec.slice(0,10)===today&&mvx.cost===10000&&s.issues[isx.id].status==='received','A received today: the movement is dated 10 Dec and priced 10,000, the stock of that day ('+(mvx&&mvx.cost)+')');


 // ---------- B. warehouses ----------
 await as('store','stock');r=await put('meta','warehouses',{id:'warehouses',list:[{id:'w1',name:'مستودع'}]});ok(r[0]===403,'B the storekeeper cannot open a warehouse ('+r[0]+')');
 r=await put('moves','wx0',{id:'wx0',itemId:'ic6',qty:10,from:'MAIN',to:'W:w1',kind:'wh',ref:'WT-X',cost:1,at:nowI()});ok(r[0]===409,'B nor move stock to a warehouse that does not exist ('+r[0]+')');
 await as('gm','stock');await click('[data-act="warehouses"]');await pg.fill('#sheet [data-k="list.0.name"]','المستودع الوسيط');await btn('حفظ');await pg.waitForTimeout(900);s=await ST();const W='W:'+s.meta.warehouses.list[0].id;ok(s.meta.warehouses.list.length===1,'B the general manager opens the intermediate warehouse');
 await as('store','stock');r=await mine();ok(r.meta.warehouses&&await pg.locator(`#balTable [data-whcol="${W}"]`).count()===1,'B every user of the stock sees it');
 await click('[data-act="whTransfer"]');await pg.fill('#sheet [data-k="q.ic6"]','2000');await btn('تنفيذ التحويل');await pg.waitForTimeout(1200);s=await ST();ok(bal(s,W,'ic6')===2000&&bal(s,'MAIN','ic6')===4000&&Object.values(s.moves).some(m=>m.kind==='wh'&&/^WT-/.test(m.ref)),'B the storekeeper transfers stock to it');
 r=await put('moves','wx1',{id:'wx1',itemId:'ic6',qty:5000,from:'MAIN',to:W,kind:'wh',ref:'WT-X',cost:1,at:nowI()});ok(r[0]===409&&r[1].includes('لا يكفي'),'B not more than the source holds ('+r[0]+')');
 r=await put('moves','wx2',{id:'wx2',itemId:'ic6',qty:5,from:W,to:W,kind:'wh',ref:'WT-X',cost:1,at:nowI()});ok(r[0]===409,'B and only between two different warehouses ('+r[0]+')');
 await as('eng1','home');r=await put('moves','wx3',{id:'wx3',itemId:'ic6',qty:5,from:'MAIN',to:W,kind:'wh',ref:'WT-X',cost:1,at:nowI()});ok(r[0]===403,'B an engineer cannot transfer between warehouses ('+r[0]+')');
 await as('store','home');await click('[data-act="fulfillMreq"][data-id="mqc"]');await pg.selectOption('#sheet [data-k="src"]',W);await pg.waitForTimeout(300);await btn('تنفيذ');await pg.waitForTimeout(900);s=await ST();const isc=Object.values(s.issues).find(i=>i.mreq==='mqc');
 ok(!!isc&&isc.from===W&&isc.status==='sent','B a request is issued from the intermediate warehouse');
 r=await put('moves','wx4',{id:'wx4',itemId:'ic6',qty:1600,from:W,to:'MAIN',kind:'wh',ref:'WT-Y',cost:1,at:nowI()});ok(r[0]===409,'B what the note holds cannot be transferred away ('+r[0]+')');
 r=await put('issues','isbad',{id:'isbad',code:'IS-2026-990',project:'palt',mreq:'mqc',from:'W:none',status:'sent',lines:[{itemId:'ic6',resId:'r0038',qty:1}],by:who.store.id,at:nowI(),date:today});ok(r[0]===409,'B an issue from an unknown warehouse is refused ('+r[0]+')');
 // the movement of a note is dated by the note (before the note was keyed in) and still cannot be recorded twice
 await as('pgm','home');const mvd=k=>({id:k,itemId:'ic6',qty:500,from:W,to:'P:palt',kind:'issue',ref:isc.code,cost:3.8,at:'2026-12-20T08:00:00.000Z',rec:'2020-01-01T00:00:00.000Z'});
 r=await put('moves','pm-1',mvd('pm-1'));ok(r[0]===200,'A the projects manager records the receipt on the engineer\'s behalf, dated 20 Dec ('+r[0]+' '+r[1]+')');
 r=await put('moves','pm-2',mvd('pm-2'));ok(r[0]===409&&r[1].includes('سبق تسجيل'),'A the same movement is refused a second time although dated before the note was keyed in ('+r[0]+')');
 s=await ST();ok(s.moves['pm-1'].rec.slice(0,10)===today,'A the server stamps the moment of recording itself');
 r=await put('issues',isc.id,{...s.issues[isc.id],status:'received',receivedBy:who.pgm.id,receivedAt:nowI()});s=await ST();ok(r[0]===200&&bal(s,W,'ic6')===1500&&bal(s,'P:palt','ic6')===500&&bal(s,'MAIN','ic6')===4000,'B it left the intermediate warehouse; the main warehouse is untouched');

 // ---------- C. a substitute item ----------
 const ovr=(id,by,extra={})=>({id,project:'palt',kind:'alt',refId:'r002w',itemId:'iinv75',refName:'بديل',lineName:'محولات',unit:'عدد',extra:1,reason:'غير متوفر',status:'gm',by,at:nowI(),...extra});
 await as('store','home');r=await put('overruns','ovs',ovr('ovs',who.store.id,{itemId:'idcc',refId:'r0035'}));ok(r[0]===200,'C the storekeeper can ask for a substitute ('+r[0]+')');
 r=await put('overruns','ovs',{...ovr('ovs',who.store.id,{itemId:'idcc',refId:'r0035'}),status:'approved'});ok(r[0]===403,'C but not approve it ('+r[0]+')');
 await as('eng1','project-palt');await tab('materials');await click('[data-act="reqAlt"]');await pg.selectOption('#sheet [data-k="ref"]','r002w');await pg.waitForTimeout(250);await pg.selectOption('#sheet [data-k="item"]','iinv75');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="qty"]','1');await pg.fill('#sheet [data-k="reason"]','محول 630 غير متوفر');await btn('إرسال للمدير العام');await pg.waitForTimeout(900);
 s=await ST();const ov=Object.values(s.overruns).find(o=>o.kind==='alt'&&o.itemId==='iinv75');ok(!!ov&&ov.status==='gm','C the engineer asks through the project');
 r=await put('overruns',ov.id,{...ov,status:'approved'});ok(r[0]===403,'C he cannot approve his own request ('+r[0]+')');
 await as('pgm','home');r=await put('overruns',ov.id,{...ov,status:'approved'});ok(r[0]===403,'C nor can the projects manager ('+r[0]+')');
 await as('gm','home');await click(`[data-act="reviewOverrun"][data-id="${ov.id}"]`);await btn('اعتماد');await pg.waitForTimeout(1200);s=await ST();const res=s.projects.palt.budget.res;const i=res.findIndex(x=>x.id==='r002w');
 ok(s.overruns[ov.id].status==='approved'&&res[i].qty===1&&res[i+1].itemId==='iinv75'&&res[i+1].qty===1&&res[i+1].altOf==='r002w','C the general manager approves: the substitute becomes a budget line of its own');
 ok(!errs.length,`no page errors ${errs.slice(0,3).join(' | ')}`);
 await b.close();srv.kill();console.log(`\n${n-fails}/${n} passed`);process.exit(fails?1:0);
})().catch(e=>{console.log('FAIL crashed',e.message);process.exit(1)});
