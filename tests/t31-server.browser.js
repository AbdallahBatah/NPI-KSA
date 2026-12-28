// SERVER MODE (real PostgreSQL + server rules): one contract for its projects, the value of the stock, changing the
// project engineer before he starts, and tying budget material lines to stock items.
//  - the server refuses a new engineer once the current one has a daily report or a material request on the project,
//    and an engineer cannot hand his project to someone else;
//  - a changed engineer changes who sees the project;
//  - contract number, item links (one line, and by name on every running project) are saved through the server.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t31-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
const PORT=Number(process.env.TEST_SERVER_PORT||5035);const U=`http://127.0.0.1:${PORT}/`;const OWNER=require('crypto').randomBytes(32).toString('hex');const fs=require('fs');
const seed=JSON.parse(fs.readFileSync(require('path').join(__dirname,'..','seed','seed.json')));
const T=d=>d+'T08:00:00.000Z';const G=['pg1','pg2','pg3','pg4'];
G.forEach((id,i)=>{const p=JSON.parse(JSON.stringify(seed.projects.pdemo4));Object.assign(p,{id,code:'NPI-2026-09'+(i+1),name:`محطات الاختبار — مشروع ${i+1} من 4`,gid:'g-t',gname:'عقد محطات الاختبار',gno:'G-2026-001',log:[],createdAt:`2026-11-0${i+2}T08:00:00.000Z`});delete p.handover;delete p.materialsDone;p.contract={...p.contract,no:''};
 const res=p.budget.res;if(id!=='pg3'){const mc=res.find(r=>r.id==='r0037');mc.name='موصلات mc4';delete mc.itemId}
 if(id==='pg1'){const inv=res.find(r=>r.id==='r002w');inv.name='محولات الطاقه الشمسيه';inv.qty=2;delete inv.itemId}
 seed.projects[id]=p});
Object.assign(seed.moves,{sv1:{id:'sv1',itemId:'ic6',qty:1000,from:'SUP',to:'MAIN',kind:'grn',ref:'T-SV',cost:4,at:T('2026-11-10')},sv2:{id:'sv2',itemId:'ic6',qty:100,from:'MAIN',to:'P:pg2',kind:'issue',ref:'T-SV2',cost:4,at:T('2026-11-12')}});
seed.mreqs.mq4={id:'mq4',code:'MR-2026-090',project:'pg4',date:'2026-11-15',lines:[{resId:'r0037',name:'موصلات mc4',line:'موصلات mc4',unit:'عدد',qty:20,issued:0,received:0}],note:'',status:'approved',by:'u0005',at:T('2026-11-15')};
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
 const E1=who.eng1.id,E2=who.eng2.id;const num=t=>Number(String(t).replace(/[^\d.\-]/g,''));
 // ---------- A. the engineer of a project ----------
 await as('gm','project-'+D);s=await ST();ok(s.projects.pg1&&s.projects.pg1.setup.engineerId===E1&&s.mreqs.mq4,'A the test contract and its four projects are loaded');
 r=await put('projects',D,{...s.projects[D],setup:{...s.projects[D].setup,engineerId:E2}});ok(r[0]===409&&r[1].includes('بدأ المهندس العمل'),`A the server refuses a new engineer once the current one worked on the project (${r[0]} ${r[1].slice(0,50)})`);
 r=await put('projects','pg4',{...s.projects.pg4,setup:{...s.projects.pg4.setup,engineerId:E2}});ok(r[0]===409,`A a material request of his is work too (${r[0]})`);
 r=await put('projects','pg3',{...s.projects.pg3,setup:{...s.projects.pg3.setup,engineerId:'nobody'}});ok(r[0]===409&&r[1].includes('غير موجود'),`A an unknown engineer is refused (${r[0]})`);
 await click('[data-act="changeEng"]');ok(await pg.locator('#engLock').count()===1,'A the sheet explains why the engineer cannot be changed');await closeSheet();
 await as('gm','project-pg1');await click('[data-act="changeEng"]');await pg.check('#sheet [data-k="all"]');await btn('تغيير المهندس');await pg.waitForTimeout(900);s=await ST();
 ok(['pg1','pg2','pg3'].every(id=>s.projects[id].setup.engineerId===E2&&s.projects[id].setup.engLog?.length===1)&&s.projects.pg4.setup.engineerId===E1,'A the engineer changes on the project and on the rest of the contract he has not started');
 await as('eng2','projects');r=await mine();ok(['pg1','pg2','pg3'].every(id=>r.projects[id])&&!r.projects.pg4&&!r.projects[D],'A the new engineer sees exactly his three projects');
 await click('[data-act="pfilter"][data-k="all"]');ok(await vis(`${VW>700?'tr':'.mcard'}[data-grow="3"]`).count()===1,'A listed under one line for their contract');
 r=await put('projects','pg2',{...r.projects.pg2,setup:{...r.projects.pg2.setup,engineerId:E1}});ok(r[0]===403,`A an engineer cannot hand his project to someone else (${r[0]})`);
 await as('eng1','projects');r=await mine();ok(r.projects.pg4&&r.projects[D]&&!r.projects.pg1,'A the former engineer no longer sees them');

 // ---------- B. one contract number ----------
 await as('gm','project-pg2');await click('[data-act="contractInfo"]');ok(await pg.locator('#cinfoList tbody tr.click').count()===4,'B the contract sheet lists its projects');
 await pg.fill('#sheet [data-k="no"]','NPI2602002');await btn('حفظ');await pg.waitForTimeout(900);s=await ST();ok(G.every(id=>s.projects[id].contract.no==='NPI2602002')&&s.projects[D].contract.no==='CT-2026-004','B one contract number saved on the four projects');
 await as('gm','projects');r=await vis(`${VW>700?'tr':'.mcard'}[data-grow="4"]`).first().innerText();ok(r.includes('NPI2602002')&&r.includes('عقد محطات الاختبار'),'B the projects list shows the contract once with its number');

 // ---------- C. tying material lines to stock items ----------
 await as('gm','project-pg1');await tab('materials');ok(await vis('[data-unlinked]').count()===2,'C unlinked material lines are marked');
 await click('tr[data-res="r002w"] [data-act="linkRes"]');await pg.selectOption('#sheet [data-k="item"]','iinv630');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="qty"]','1');await btn('ربط');await pg.waitForTimeout(500);s=await ST();
 let res=s.projects.pg1.budget.res;let i=res.findIndex(x=>x.id==='r002w');ok(res[i].itemId==='iinv630'&&res[i].qty===1&&res[i+1].qty===1&&!res[i+1].itemId,'C part of a line tied through the server, the rest a line of its own');
 await as('gm','settings');await click('[data-act="settab"][data-k="data"]');ok(await pg.locator('#linkCard [data-unl]').getAttribute('data-unl')==='4','C settings count what is left');
 await click('[data-act="bulkLink"]');r=await pg.locator('#bulkLink tbody tr').allInnerTexts();i=r.findIndex(t=>t.includes('موصلات mc4'));ok(r.length===2&&i>=0,'C one line per name');
 await pg.selectOption(`#sheet [data-k="m.${i}"]`,'imc4');await pg.waitForTimeout(200);await btn('تطبيق الربط');await pg.waitForTimeout(1500);s=await ST();
 ok(['pg1','pg2','pg4'].every(id=>s.projects[id].budget.res.find(x=>x.id==='r0037').itemId==='imc4')&&s.mreqs.mq4.lines[0].itemId==='imc4','C the name tied on its three projects and on the open request');
 await as('store','stock');await click('[data-act="stab"][data-k="queue"]');await click('[data-act="fulfillMreq"][data-id="mq4"]');await btn('تنفيذ');await pg.waitForTimeout(900);s=await ST();
 ok(bal(s,'P:pg4','imc4')===0&&Object.values(s.issues).some(i=>i.mreq==='mq4'&&i.status==='sent'),'C the storekeeper issues it; it waits for the engineer\'s receipt');
 ok(await pg.locator('#stockVal').count()===0,'D the storekeeper sees quantities without values');
 await as('eng1','home');await click('[data-act="confirmIssue"]');await pg.waitForTimeout(1500);s=await ST();ok(bal(s,'P:pg4','imc4')===20&&s.mreqs.mq4.status==='done','C the engineer confirms and it enters the site stock');

 // ---------- D. the value of the stock ----------
 await as('gm','stock');ok(await pg.locator('#stockVal [data-sval]').count()===3&&await pg.locator('#balTable thead th').count()===10,'D balances show quantity and value, project sites in one column');
 r=pg.locator('#balTable tr[data-bal="ic6"]');const mv=num(await r.locator('[data-mv]').innerText()),uc=num(await r.locator('[data-uc]').innerText()),mq=num(await r.locator('td').nth(3).innerText());ok(mv>0&&near(mv,mq*uc,mq*0.006),`D value = quantity × unit cost (${mq} × ${uc} = ${mv})`);
 await r.locator('[data-act="balSites"]').click();await pg.waitForTimeout(400);r=await pg.locator('#balSites').innerText();ok(r.includes('مشروع 2 من 4')&&r.includes('400'),'D the sites of an item with their value');await closeSheet();
 ok(!errs.length,`no page errors ${errs.slice(0,3).join(' | ')}`);
 await b.close();srv.kill();console.log(`\n${n-fails}/${n} passed`);process.exit(fails?1:0);
})().catch(e=>{console.log('FAIL crashed',e.message);process.exit(1)});
