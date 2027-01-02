// SERVER MODE: clearing the running work to start over (POST /api/import/wipe-open).
//  - every project that is not archived goes with all that hangs on it, and so do purchases and every stock movement
//    except the opening balances of the main warehouse;
//  - archived projects and what is linked to them, clients, items, suppliers and users stay;
//  - a dry run changes nothing; the real run needs the confirmation word and the administrator's permissions.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t33-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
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
 const post=async(path,body)=>{quiet=true;try{return await pg.evaluate(async([path,body])=>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});let j={};try{j=await r.json()}catch(e){}return[r.status,j.error||'',j]},[path,body])}finally{await pg.waitForTimeout(60);quiet=false}};
 // an archived project with a voucher and a stock movement of its own, straight in the database
 {const {Client}=require('pg');const c=new Client({connectionString:DB});await c.connect();const ins=(col,id,d)=>c.query("INSERT INTO npi_records(collection,id,data) VALUES($1,$2,$3::jsonb)",[col,id,JSON.stringify(d)]);
  const p=JSON.parse(JSON.stringify(seed.projects.pdemo4));Object.assign(p,{arch:true,stage:'closed',code:'NPI-2025-001',name:'مشروع مؤرشف'});delete p.id;await ins('projects','parc',p);
  await ins('costs','carc',{...Object.values(seed.costs)[0],project:'parc',code:'EX-ARC'});await ins('moves','marc',{itemId:'ic6',qty:10,from:'MAIN',to:'P:parc',kind:'issue',ref:'IS-ARC',cost:3.8,at:'2025-06-01T08:00:00.000Z'});
  await ins('prs','prx',{code:'PR-X',lines:[],status:'received',by:'u0001',at:'2026-11-01T08:00:00.000Z'});await ins('spay','spx',{code:'SP-X',amount:100,status:'approved',at:'2026-11-01T08:00:00.000Z'});await c.end()}
 await as('gm','home');s=await ST();const before={p:Object.keys(s.projects).length,m:Object.keys(s.moves).length,items:Object.keys(s.items).length,clients:Object.keys(s.clients||{}).length,sup:Object.keys(s.suppliers).length,team:Object.keys(s.team).length};
 const openMain=Object.values(s.moves).filter(m=>m.kind==='open'&&m.to==='MAIN').length;ok(before.p===5&&s.projects.parc?.arch===true&&openMain===13,'the database holds four running projects and one archived ('+before.p+'), 13 opening balances');
 await as('store','home');r=await post('/api/import/wipe-open',{dry:true});ok(r[0]===403,'the storekeeper cannot clear the running work ('+r[0]+')');
 await as('gm','home');r=await post('/api/import/wipe-open',{dry:true});ok(r[0]===200&&r[2].counts.projects===4&&r[2].kept.projects===1&&r[2].counts.moves===before.m-openMain-1&&r[2].kept.moves===openMain+1&&r[2].kept.costs===1,'a dry run counts what would go and what stays ('+JSON.stringify(r[2].counts)+')');
 s=await ST();ok(Object.keys(s.projects).length===5&&Object.keys(s.moves).length===before.m,'and deletes nothing');
 r=await post('/api/import/wipe-open',{});ok(r[0]===400,'without the confirmation word nothing happens ('+r[0]+')');r=await post('/api/import/wipe-open',{confirm:'yes'});ok(r[0]===400,'nor with a wrong one ('+r[0]+')');
 r=await post('/api/import/wipe-open',{confirm:'WIPE-OPEN'});ok(r[0]===200&&r[2].counts.projects===4,'with it the running work is cleared ('+r[0]+')');
 await pg.reload();await pg.waitForTimeout(1500);s=await ST();
 ok(Object.keys(s.projects).join()==='parc','only the archived project is left');
 ok(Object.values(s.moves).every(m=>(m.kind==='open'&&m.to==='MAIN')||m.to==='P:parc')&&Object.keys(s.moves).length===openMain+1,'stock movements: the opening balances of the main warehouse and the archived project\'s own ('+Object.keys(s.moves).length+')');
 ok(['mreqs','issues','dlogs','claims','overruns','prs','grns','spay','returns'].every(k=>!Object.keys(s[k]||{}).length)&&Object.keys(s.costs).join()==='carc','requests, notes, reports, invoices, purchases and supplier payments are gone; the archived project keeps its voucher');
 ok(Object.keys(s.items).length===before.items&&Object.keys(s.clients||{}).length===before.clients&&Object.keys(s.suppliers).length===before.sup&&Object.keys(s.team).length===before.team,'items, clients, suppliers and users are untouched');
 ok(bal(s,'MAIN','ic6')===Object.values(seed.moves).filter(m=>m.kind==='open'&&m.itemId==='ic6').reduce((t,m)=>t+m.qty,0)-10,'the main warehouse is back to its opening balance');
 for(const h of ['home','projects','stock','finance','settings']){await pg.goto(U+'#'+h);await pg.reload();await pg.waitForTimeout(900)}
 ok(!errs.length,`every page opens on the cleared data ${errs.slice(0,3).join(' | ')}`);
 await b.close();srv.kill();console.log(`\n${n-fails}/${n} passed`);process.exit(fails?1:0);
})().catch(e=>{console.log('FAIL crashed',e.message);process.exit(1)});
