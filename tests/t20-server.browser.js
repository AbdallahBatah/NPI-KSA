// SERVER MODE (real PostgreSQL + server rules): archived projects.
//  - import through the screen stores closed projects with their own estimate and actual figures (invented data);
//  - only whoever may import data and see all projects and their money can create or change them;
//  - an archive record is always closed, carries no contract, and a running project cannot become one;
//  - removal is for the general manager; importing again restores without duplicates.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t20-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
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

 const L=(name,unit,qty,cost,est,act,cat)=>({name,unit,qty,cost,est,act,cat});
 const ARCHIVE={format:'npi-archive-1',projects:[
  {name:'محطة تجريبية أ',year:2024,client:'عميل الأرشيف الأول',contract:100000,est:70000,act:64000,state:'delivered',note:'تم التسليم',sheet:'ورقة أ',lines:[L('ألواح','عدد',100,400,40000,39000,'material'),L('تركيب الهياكل','عدد',100,150,15000,17000,'labor'),L('ايجار رافعة','يوم',5,1000,5000,4000,'equipment'),L('مصرفات تقديرية','تقديري',1,10000,10000,4000,'indirect')]},
  {name:'محطة تجريبية ب',year:2025,client:'عميل الأرشيف الثاني',contract:250000.5,est:200000,act:180000.25,state:'finished',note:'',lines:[L('ألواح','عدد',500,300,150000,140000.25,'material'),L('نقل','عدد',1,50000,50000,40000,'indirect')]}]};
 const pick=async obj=>{await pg.setInputFiles('#archFile',{name:'archive.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(obj))});await pg.waitForTimeout(600)};
 const openImport=async un=>{await as(un,'settings');await click('[data-act="settab"][data-k="data"]')};
 const arch=d=>Object.entries(d.projects).filter(([,p])=>p.arch).map(([id,p])=>({...p,id})).sort((a,b)=>a.code.localeCompare(b.code));

 // ---- A. import through the screen, as finance
 await as('eng1','settings');ok(!(await has('#archCard')),'A an engineer has no archive import');
 await openImport('finance');ok(await has('#archCard'),'A finance sees the archive import');await pick(ARCHIVE);ok(await pg.locator('#archPrev tbody tr').count()===2,'A the file is previewed');
 await btn('استيراد 2 مشروع');await pg.waitForTimeout(900);s=await ST();let A=arch(s);
 ok(A.length===2&&A[0].code==='ARC-2024-001'&&A[1].code==='ARC-2025-001'&&A.every(p=>p.stage==='closed'&&p.arch.lines.length>=2)&&near(A[1].arch.act,180000.25),'A the server stores the archived projects ('+A.map(p=>p.code).join(', ')+')');
 ok(Object.values(s.clients).filter(c=>c.name.startsWith('عميل الأرشيف')).length===2&&A[0].client.name==='عميل الأرشيف الأول','A with their clients');
 ok(await pg.locator(VW>700?'table tbody tr':'.mcard').count()===2&&(await pg.locator('.content').innerText()).includes('مؤرشف 2024'),'A the projects list shows the archive');
 await openImport('finance');await pick(ARCHIVE);ok(await pg.locator('#archPrev .pill.info').count()===2,'A loading the file again offers updates only');await btn('استيراد 2 مشروع');await pg.waitForTimeout(900);s=await ST();ok(arch(s).length===2&&arch(s)[0].id===A[0].id,'A and does not duplicate');
 await as('finance','project-'+A[0].id);ok(await pg.locator('#archKpi .kpi').count()===4&&await pg.locator('#archLines tbody tr').count()===4&&!(await has('[data-act="archDelete"]')),'A the archive sheet opens; finance has no delete button');
 await as('finance','reports');await click('[data-act="rtab"][data-k="projects"]');await pg.selectOption('#flt-reports-sc','arch');await pg.waitForTimeout(400);ok(await pg.locator('#repProjects tbody tr').count()===2,'A the projects report lists the archive on request');await pg.selectOption('#flt-reports-sc','');await pg.waitForTimeout(300);

 // ---- B. what the server refuses
 const rec=id=>{const p={...s.projects[id]};return p};
 await as('eng1','home');r=await put('projects','px1',{...rec(A[0].id),code:'ARC-2024-900',name:'x'});ok(r[0]===403,'B an engineer cannot create an archived project ('+r[0]+')');
 r=await put('projects',A[0].id,{...rec(A[0].id),name:'تعديل'});ok(r[0]===403,'B nor change one ('+r[0]+')');
 await as('store','home');r=await put('projects','px2',{...rec(A[0].id),code:'ARC-2024-901',name:'y'});ok(r[0]===403,'B the storekeeper may import items, not archived projects ('+r[0]+')');
 await as('finance','home');
 r=await put('projects','px3',{code:'NPI-X',name:'مغلق بلا أرشيف',stage:'closed',client:{name:'x'}});ok(r[0]===403,'B a new project cannot be created closed without being an archive record ('+r[0]+')');
 r=await put('projects','px4',{...rec(A[0].id),code:'ARC-2024-902',name:'أرشيف في التنفيذ',stage:'execution'});ok(r[0]===403,'B an archive record must be closed ('+r[0]+')');
 r=await put('projects','px5',{...rec(A[0].id),code:'ARC-2024-903',name:'أرشيف بعقد',contract:{status:'approved',no:'CT-X'}});ok(r[0]===403,'B an archive record carries no contract, setup or plan ('+r[0]+')');
 r=await put('projects',D,{...s.projects[D],arch:A[0].arch,stage:'closed'});ok(r[0]===403,'B a running project cannot be turned into an archive record ('+r[0]+')');
 r=await put('projects',A[0].id,{...rec(A[0].id),stage:'execution'});ok(r[0]===403,'B an archived project cannot be reopened ('+r[0]+')');
 const noArch={...rec(A[0].id)};delete noArch.arch;r=await put('projects',A[0].id,noArch);ok(r[0]===403,'B nor lose its archive figures ('+r[0]+')');
 quiet=true;r=await pg.evaluate(id=>fetch('/api/data/projects/'+id,{method:'DELETE'}).then(x=>x.status),A[0].id);await pg.waitForTimeout(80);quiet=false;ok(r===403,'B finance cannot delete an archived project ('+r+')');
 s=await ST();ok(arch(s).length===2&&s.projects[D].stage!=='closed'&&!s.projects.px1&&!s.projects.px3,'B nothing changed after the refused attempts');

 // ---- C. removal by the general manager, and import again
 await as('gm','project-'+A[1].id);await click('[data-act="archDelete"]');await btn('حذف نهائي');await pg.waitForTimeout(700);s=await ST();ok(arch(s).length===1&&!s.projects[A[1].id],'C the general manager removes an archived project');
 await openImport('gm');await pick(ARCHIVE);ok(await pg.locator('#archPrev .pill.ok').count()===1&&await pg.locator('#archPrev .pill.info').count()===1,'C the file brings back the removed one');await btn('استيراد 2 مشروع');await pg.waitForTimeout(900);s=await ST();ok(arch(s).length===2&&arch(s)[1].code==='ARC-2025-001','C and it is stored again');
 await as('gm','home');ok(!(await pg.locator('.content').innerText()).includes('محطة تجريبية'),'C the home page does not show the archive');

 ok(!errs.length,'no page errors '+errs.slice(0,4).join(' || '));
 await b.close();try{srv.kill()}catch(e){}console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})().catch(e=>{console.error(e);process.exit(1)});
