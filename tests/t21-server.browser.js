// SERVER MODE (real PostgreSQL + server rules): deleting a project with everything tied to it.
//  - only administrators (admin.org + projects.all); the confirmation number is checked by the server;
//  - one transaction: linked records deleted, site materials returned to the main warehouse or written off,
//    purchase orders kept and detached, QR pages and client links of the project closed, audit entry written;
//  - archived projects are refused here (they keep their own delete).
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t21-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
const PORT=Number(process.env.TEST_SERVER_PORT||5035);const U=`http://127.0.0.1:${PORT}/`;const OWNER=require('crypto').randomBytes(32).toString('hex');const fs=require('fs');
const seed=JSON.parse(fs.readFileSync(require('path').join(__dirname,'..','seed','seed.json')));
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
 const waitDoc=async()=>{for(let i=0;i<60;i++){if(await pg.locator('#sheet .pdf-pages img').count())return true;await pg.waitForTimeout(150)}return false};
 // a visitor with no session: the client, or whoever scans a document
 const ctxP=await b.newContext({viewport:{width:VW,height:VH}});const pub=await ctxP.newPage();
 const get=async path=>{const r=await pub.goto(U+path.replace(/^\//,''));return{st:r.status(),h:r.headers(),t:await pub.locator('body').innerText(),html:await pub.content()}};

 const PL='P:'+D;s=await ST();const CODE=s.projects[D].code;
 const post=async(path,body)=>{quiet=true;try{return await pg.evaluate(async([path,body])=>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});let j={};try{j=await r.json()}catch(e){}return[r.status,j]},[path,body])}finally{await pg.waitForTimeout(60);quiet=false}};
 const bals=d=>{const o={};Object.values(d.moves).forEach(m=>{[[m.to,1],[m.from,-1]].forEach(([pl,sg])=>{o[pl]=o[pl]||{};o[pl][m.itemId]=(o[pl][m.itemId]||0)+sg*m.qty})});return o};
 const count=(d,pid)=>Object.fromEntries(['claims','costs','mreqs','issues','returns','dlogs','overruns','ftasks','approvals','prs','grns'].map(c=>[c,Object.values(d[c]||{}).filter(x=>x.project===pid).length]));

 // ---- A. who may delete
 for(const u of ['eng1','finance','pgm','store']){await as(u,'home');r=await post('/api/projects/purge',{id:D,code:CODE,returnMaterials:true});ok(r[0]===403,`A ${u} cannot delete a project (${r[0]})`)}
 r=(await ctxP.request.post(U+'api/projects/purge',{data:{id:D,code:CODE}})).status();ok(r===401,'A a visitor without a session cannot ('+r+')');
 await as('finance','project-'+D);ok(!(await has('[data-act="purgeProject"]')),'A finance has no delete button');
 await as('gm','project-'+D);ok(await has('[data-act="purgeProject"]'),'A the general manager has it');
 r=await post('/api/projects/purge',{id:D,code:'NPI-0000-000'});ok(r[0]===400&&/غير مطابق/.test(r[1].error||''),'A the server refuses a wrong confirmation number');
 r=await post('/api/projects/purge',{id:'nope',code:'x'});ok(r[0]===404,'A an unknown project is refused ('+r[0]+')');
 s=await ST();ok(!!s.projects[D],'A nothing was deleted by the refused requests');

 // ---- B. a document stamp and a client link of the project, to be removed with it
 await tab('contract');await click('#clientContract [data-act="clientLink"]');await pg.waitForTimeout(700);await closeSheet();
 r=await post('/api/stamps',{kind:'contract',ref:D,project:D,title:'عقد للاختبار',rows:[['المشروع','x']],signers:[]});const stampId=r[1].id;ok(r[0]===200&&!!stampId&&(await get('v/'+stampId)).st===200,'B the project has a QR stamp page');
 s=await ST();const ap=Object.entries(s.approvals||{}).map(([id,a])=>({...a,id})).find(a=>a.project===D);ok(!!ap&&(await get('c/'+ap.id)).st===200,'B and a client approval link');
 const s0=s;const b0=bals(s0);const c0=count(s0,D);const o0=count(s0,'pdemo3');const site0=Object.entries(b0[PL]||{}).filter(([,q])=>q>0);ok(site0.length>0&&c0.dlogs>0&&c0.claims>0,'B the project holds site materials, logs and an invoice ('+site0.length+' items)');

 // ---- C. deletion through the screen
 await as('gm','project-'+D);await click('[data-act="purgeProject"]');ok((await pg.locator('#purgeList').innerText()).includes('فواتير ومستخلصات العميل')&&await pg.locator('#purgeMat').count()===1,'C the sheet lists what is tied to the project');
 await btn('حذف المشروع نهائياً');ok((await pg.locator('#sheet').innerText()).includes('اختر حذفها مع المشروع'),'C invoices and vouchers must be chosen first');
 await pg.check('#sheet [data-k="docs"]');await pg.check('#sheet [data-k="mat"][value="main"]');await pg.uncheck('#sheet [data-k="backup"]');await pg.fill('#sheet [data-k="code"]',CODE);await btn('حذف المشروع نهائياً');await pg.waitForTimeout(1500);
 s=await ST();const c1=count(s,D);ok(!s.projects[D]&&Object.values(c1).every(v=>v===0),'C the project and its records are deleted in the database ('+JSON.stringify(c1)+')');
 const b1=bals(s);const pm=Object.values(s.moves).filter(m=>m.purge===D);
 ok(Object.values(b1[PL]||{}).every(q=>Math.abs(q)<1e-6)&&pm.length===site0.length&&pm.every(m=>m.to==='MAIN'&&m.kind==='return'&&m.by===who.admin.id)&&site0.every(([it,q])=>near((b1.MAIN[it]||0),(b0.MAIN[it]||0)+q,0.01)),'C the site materials are back in the main warehouse, by '+pm.length+' return movements');
 ok(Object.keys(s.moves).length===Object.keys(s0.moves).length+site0.length,'C earlier stock movements are kept');
 ok(!s.prs.pr004t&&!!s.prs.pr004s&&JSON.stringify(count(s,'pdemo3'))===JSON.stringify(o0),'C the pending purchase request went with it; other projects and orders are untouched');
 ok(s.meta.deletedProjects?.[D]?.code===CODE&&s.meta.deletedProjects[D].materials==='returned','C a record of the deletion is kept');
 r=await get('v/'+stampId);const r2=await get('c/'+ap.id);ok(r.st===404&&r2.st===404,'C the QR page and the client link of the project no longer open ('+r.st+', '+r2.st+')');
 const au=Object.values(s.audit||{}).flatMap(x=>x.entries||x.e||[]).filter(e=>e.a==='delete'&&e.c==='projects'&&e.id===D);ok(au.length>=1,'C the deletion is in the audit log');
 ok(pg.url().includes('#projects')&&!(await pg.locator('.content').innerText()).includes(seed.projects[D].name),'C the list no longer shows the project');
 for(const [u,rt] of [['gm','home'],['gm','stock'],['gm','reports'],['finance','finance'],['store','stock'],['eng1','home']]){await as(u,rt);await pg.waitForTimeout(250)}

 // ---- D. write-off instead of return, straight through the API; archived projects are refused
 s=await ST();const m0=Object.keys(s.moves).length;
 await as('gm','home');r=await post('/api/projects/purge',{id:Q,code:s.projects[Q].code,returnMaterials:false});ok(r[0]===200&&r[1].ok&&r[1].materials==='written-off'&&r[1].stockItems===0,'D a project without site materials is deleted with no stock movement');
 s=await ST();ok(!s.projects[Q]&&Object.keys(s.moves).length===m0&&Object.values(s.ftasks||{}).every(f=>f.project!==Q),'D its follow-up tasks went with it');
 const arch={code:'ARC-2024-001',name:'مؤرشف',clientId:Object.keys(s.clients)[0],client:{name:'عميل'},stage:'closed',neg:'accepted',createdAt:'2024-01-01T00:00:00.000Z',arch:{key:'2024|مؤرشف',year:2024,state:'delivered',note:'',contract:1000,est:500,act:400,lines:[{id:'a1',name:'بند',unit:'',qty:1,cost:500,est:500,act:400,cat:'material'}],at:now(),by:who.admin.id},budget:{status:'approved',res:[{id:'a1',cat:'material',name:'بند',unit:'',qty:1,cost:500,inQuote:false}],boq:[]},quote:{no:'',status:'accepted',lines:[{name:'قيمة التعاقد',unit:'مقطوع',qty:1,price:1000}]}};
 r=await put('projects','parch1',arch);ok(r[0]===200,'D an archived project is stored ('+r[0]+')');r=await post('/api/projects/purge',{id:'parch1',code:'ARC-2024-001'});ok(r[0]===400&&/مؤرشف/.test(r[1].error||''),'D the deletion screen does not apply to archived projects');
 await as('gm','project-parch1');ok(!(await has('[data-act="purgeProject"]'))&&await has('[data-act="archDelete"]'),'D they keep their own delete');

 ok(!errs.length,'no page errors '+errs.slice(0,4).join(' || '));
 await b.close();try{srv.kill()}catch(e){}console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})().catch(e=>{console.error(e);process.exit(1)});
