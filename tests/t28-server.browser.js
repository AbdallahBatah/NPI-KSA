// SERVER MODE (real PostgreSQL + server rules): materials issued by the warehouse and confirmed on the site.
//  - issued materials are shown in the project as waiting for confirmation and do not count in the site's stock;
//  - the receipt is confirmed by the project's engineer or by the projects manager, never by another role, never twice.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t28-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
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

 // ---- the warehouse issues an approved request; the receipt on the site is confirmed by the engineer or the projects manager
 s=await ST();const mr=s.mreqs.mr004e;const at=now();
 await as('pgm','home');r=await put('mreqs','mr004e',{...mr,status:'approved',approvedBy:who.pgm.id,approvedAt:at});ok(r[0]===200,'the projects manager approves the material request ('+r[0]+' '+r[1]+')');
 await as('store','home');const lines=mr.lines.map(l=>({resId:l.resId,itemId:l.itemId,qty:l.qty}));
 r=await put('issues','isS1',{id:'isS1',code:'IS-2026-077',project:D,mreq:'mr004e',status:'sent',lines,by:who.store.id,at,date:at.slice(0,10)});ok(r[0]===200,'the storekeeper issues it ('+r[0]+' '+r[1]+')');
 r=await put('mreqs','mr004e',{...mr,status:'issued',approvedBy:who.pgm.id,approvedAt:at,lines:mr.lines.map(l=>({...l,issued:l.qty}))});ok(r[0]===200,'and marks the request as issued ('+r[0]+' '+r[1]+')');
 s=await ST();const site0=bal(s,'P:'+D,lines[0].itemId);
 await as('gm','project-'+D);await tab('materials');ok(await has('#transitCard')&&!(await has('#transitCard [data-act="confirmIssue"]')),'the general manager sees the materials waiting for confirmation, without a button');
 r=await put('issues','isS1',{...s.issues.isS1,status:'received',receivedBy:who.admin.id,receivedAt:now()});ok(r[0]===403,'and the server refuses a confirmation by him ('+r[0]+')');
 // a deleted project left stock moves behind under the same note number: they must not stand in the way of this receipt
 {const {Client}=require('pg');const c=new Client({connectionString:DB});await c.connect();let k=0;for(const l of lines)await c.query("INSERT INTO npi_records(collection,id,data) VALUES('moves',$1,$2::jsonb)",['mv-old-'+(k++),JSON.stringify({itemId:l.itemId,qty:l.qty,from:'MAIN',to:'P:gone-project',kind:'issue',ref:'IS-2026-077',cost:0,at:'2026-01-05T08:00:00.000Z'})]);
  k=0;for(const l of lines)await c.query("INSERT INTO npi_records(collection,id,data) VALUES('moves',$1,$2::jsonb)",['mv-old-back-'+(k++),JSON.stringify({itemId:l.itemId,qty:l.qty,from:'P:gone-project',to:'MAIN',kind:'return',ref:'RT-OLD',cost:0,at:'2026-01-06T08:00:00.000Z'})]);await c.end()}
 await as('pgm','project-'+D);await tab('materials');ok(await has('#transitCard [data-act="confirmIssue"][data-id="isS1"]'),'the projects manager has «تأكيد الاستلام»');
 await click('#transitCard [data-act="confirmIssue"][data-id="isS1"]');await pg.waitForTimeout(2500);s=await ST();
 ok(s.issues.isS1.status==='received'&&s.issues.isS1.receivedBy===who.pgm.id&&bal(s,'P:'+D,lines[0].itemId)===site0+lines[0].qty,'his confirmation moves the materials to the site ('+s.issues.isS1.status+')');
 ok(!(await has('#transitCard')),'and the notice is gone');
 r=await put('moves','dupT',{itemId:lines[0].itemId,qty:lines[0].qty,from:'MAIN',to:'P:'+D,kind:'issue',ref:'IS-2026-077',cost:0,at:now()});ok(r[0]===409||r[0]===403,'the same receipt cannot be recorded twice ('+r[0]+')');
 ok(Object.keys(s.moves).filter(k=>k.startsWith('mv-old-')).length===lines.length*2,'although old moves of a deleted project carry the same note number ('+Object.keys(s.moves).filter(k=>k.startsWith('mv-old-')).length+')');
 // a second note: only the site closes it
 s=await ST();const m0=s.mreqs.mr004e;const eng=s.projects[D].setup.engineerId;const engU=Object.values(s.team).find(t=>t.id===eng).username;
 await as(engU,'home');r=await put('mreqs','mrS2',{...m0,id:'mrS2',code:'MR-2026-098',status:'pgm',date:now().slice(0,10),by:eng,at:now(),approvedBy:undefined,approvedAt:undefined,lines:m0.lines.slice(0,1).map(l=>({...l,qty:1,issued:0,received:0}))});const mk=r;
 await as('pgm','home');s=await ST();let mr5=s.mreqs.mrS2;if(mr5){r=await put('mreqs','mrS2',{...mr5,status:'approved',approvedBy:who.pgm.id,approvedAt:now()});mr5=(await ST()).mreqs.mrS2}
 ok(!!mr5&&mr5.status==='approved','a second request is raised and approved ('+mk[0]+' '+mk[1]+')');
 if(mr5){
  await as('store','home');const l5=mr5.lines.slice(0,1).map(l=>({resId:l.resId,itemId:l.itemId,qty:1}));r=await put('issues','isS2',{id:'isS2',code:'IS-2026-079',project:D,mreq:mr5.id,status:'sent',lines:l5,by:who.store.id,at:now(),date:now().slice(0,10)});
  ok(r[0]===200,'the storekeeper issues a second note and leaves it open ('+r[0]+' '+r[1]+')');
  if(r[0]===200){await pg.reload();await pg.waitForTimeout(1500);s=await ST();const sb=bal(s,'P:'+D,l5[0].itemId);ok(!(await has('[data-act="confirmIssue"]')),'the storekeeper cannot confirm the receipt of his own note');
   r=await put('issues','isS2',{...s.issues.isS2,status:'received',receivedBy:who.store.id,receivedAt:now()});ok(r[0]===403,'and the server refuses him closing it ('+r[0]+')');
   await as(engU,'home');await click('[data-act="confirmIssue"][data-id="isS2"]');await pg.waitForTimeout(2500);s=await ST();ok(s.issues.isS2.status==='received'&&bal(s,'P:'+D,l5[0].itemId)===sb+1,'the engineer\'s confirmation moves it into the site\'s stock ('+s.issues.isS2.status+')')}
  }
 // new numbers follow the highest number in use, also when it survives only on stock moves
 await as('store','home');const nx=await pg.evaluate(()=>window.__npi?window.__npi.nextCode('IS','issues'):null);ok(nx===null||nx==='IS-2026-078','the next issue number does not repeat a used one ('+nx+')');

 ok(!errs.length,'no page errors '+errs.slice(0,4).join(' || '));
 await b.close();try{srv.kill()}catch(e){}console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})().catch(e=>{console.error(e);process.exit(1)});
