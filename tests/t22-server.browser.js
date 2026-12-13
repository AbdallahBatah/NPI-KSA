// SERVER MODE (real PostgreSQL + server rules): budgets of a multi-project contract in one screen.
//  - a tab per project of the contract; each project keeps its own lines and is stored as its own budget;
//  - a project can start from the lines of another project of the contract, or empty;
//  - a mistake in one project stops the whole save; each budget is sent for approval on its own.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t22-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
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

 // ---- A. a contract of three projects, created by the projects manager
 await as('pgm','home');await pg.evaluate(()=>document.querySelector('[data-act="newOpp"]')?.click());await pg.waitForTimeout(400);
 await pg.selectOption('#sheet [data-k="clientId"]',Object.keys(seed.clients)[0]);await pg.waitForTimeout(300);await pg.selectOption('#sheet [data-k="multi"]','1');await pg.waitForTimeout(300);
 await pg.fill('#sheet [data-k="gname"]','عقد محطات الاختبار');await pg.fill('#sheet [data-k="names"]','محطة 1\nمحطة 2\nمحطة 3');await btn('حفظ الفرصة');await pg.waitForTimeout(900);
 s=await ST();const G=Object.values(s.projects).filter(p=>p.gname==='عقد محطات الاختبار').sort((a,b)=>a.createdAt.localeCompare(b.createdAt));const ids=G.map(p=>p.id);ok(G.length===3&&G.every(p=>p.stage==='study'),'A three projects under one contract are stored, all in study');

 // ---- B. the shared budget screen: project 1 from a template, project 2 from the lines of project 1
 await as('pgm','project-'+ids[0]);await click('[data-act="startBudget"]');await btn('متابعة');await pg.waitForTimeout(900);
 ok(await sheetOpen()&&await pg.locator('#gbTabs button').count()===3,'B the budget screen shows a tab per project of the contract');
 const rows1=await pg.locator('#sheet input[data-k^="res."][data-k$=".name"]').count();
 await click('#gbTabs button[data-id="'+ids[1]+'"]');await click('#gbStart [data-act="gbInit"][data-src="'+ids[0]+'"]');ok(await pg.locator('#sheet input[data-k^="res."][data-k$=".name"]').count()===rows1&&rows1>3,'B project 2 starts with the lines of project 1 ('+rows1+')');
 const q0=await pg.inputValue('#sheet [data-k="res.0.qty"]');await pg.fill('#sheet [data-k="res.0.qty"]',String(Number(q0)*3));await pg.fill('#sheet [data-k="res.0.name"]','بند خاص بالمحطة 2');await pg.waitForTimeout(200);
 await click('#gbTabs button[data-id="'+ids[0]+'"]');ok(await pg.inputValue('#sheet [data-k="res.0.qty"]')===q0,'B project 1 keeps its own quantities');
 await btn('حفظ موازنات العقد');await pg.waitForTimeout(1200);s=await ST();const P1=s.projects[ids[0]],P2=s.projects[ids[1]],P3=s.projects[ids[2]];
 ok(P1.stage==='budget'&&P2.stage==='budget'&&P3.stage==='study'&&!P3.budget,'B one save stored on the server: projects 1 and 2 in budget preparation, project 3 still in study');
 ok(P2.budget.res.length===P1.budget.res.length&&P2.budget.res[0].name==='بند خاص بالمحطة 2'&&near(P2.budget.res[0].qty,P1.budget.res[0].qty*3)&&P1.budget.res[0].name!==P2.budget.res[0].name,'B each project holds its own lines on the server');
 const idsA=new Set([...P1.budget.res,...P1.budget.boq].map(l=>l.id));ok([...P2.budget.res,...P2.budget.boq].every(l=>!idsA.has(l.id)),'B copied lines have their own identity');

 // ---- C. project 3 from the same screen; a mistake stops the whole save
 await as('pgm','project-'+ids[1]);await click('[data-act="editBudget"]');ok((await pg.locator('#gbTabs button.on').innerText()).includes('محطة 2'),'C opening from project 2 shows its tab');
 await click('#gbTabs button[data-id="'+ids[2]+'"]');await click('#gbStart [data-act="gbInit"][data-src=""]');await click('#sheet [data-act="addLine"][data-k="res"]');await pg.fill('#sheet [data-k="res.0.name"]','أعمال مدنية');await pg.selectOption('#sheet [data-k="res.0.cat"]','labor');await pg.waitForTimeout(300);await pg.fill('#sheet [data-k="res.0.cost"]','5000');
 await btn('حفظ موازنات العقد');r=await pg.locator('#sheet').innerText();s=await ST();ok(r.includes('«محطة 3»')&&s.projects[ids[2]].stage==='study','C a missing work item in project 3 is reported by name; nothing is stored');
 await click('#sheet [data-act="addLine"][data-k="boq"]');await pg.fill('#sheet [data-k="boq.0.name"]','أعمال مدنية');await pg.fill('#sheet [data-k="boq.0.share"]','100');await btn('حفظ موازنات العقد');await pg.waitForTimeout(1200);s=await ST();
 ok(s.projects[ids[2]].stage==='budget'&&s.projects[ids[2]].budget.res.length===1&&near(s.projects[ids[2]].budget.res[0].cost,5000)&&s.projects[ids[1]].budget.res[0].name==='بند خاص بالمحطة 2','C after the fix project 3 is stored with its single line; project 2 unchanged');

 // ---- D. the budgets of the contract go to the general manager together, and he decides once
 await as('pgm','project-'+ids[0]);await click('[data-act="submitBudget"]');ok(await pg.locator('#gbSend tbody tr').count()===3,'D sending opens one sheet for the three projects');await btn('إرسال 3 مشاريع للمدير العام');await pg.waitForTimeout(1200);s=await ST();
 ok(ids.every(id=>s.projects[id].stage==='budget_review')&&new Set(ids.map(id=>s.projects[id].budget.batch)).size===1,'D the three budgets are stored as one submission waiting for the general manager');
 await as('gm','project-'+ids[1]);await click('[data-act="reviewGroupBudget"]');ok(await pg.locator('#gbrTabs button').count()===3&&await pg.locator('#gbrBody table.gbro tbody tr').count()>3,'D the general manager reviews the three budgets in one screen, each with its table');
 await pg.locator('#sheet [data-k="ret.'+ids[2]+'"]').count();await click('#gbrTabs button[data-id="'+ids[2]+'"]');await pg.locator('#sheet [data-k="ret.'+ids[2]+'"]').check();await pg.fill('#sheet [data-k="notes.'+ids[2]+'"]','راجع بند الأعمال المدنية');await btn('اعتماد وإصدار عرض السعر');await pg.waitForTimeout(1500);s=await ST();
 ok(s.projects[ids[0]].stage==='quote'&&s.projects[ids[1]].stage==='quote'&&s.projects[ids[2]].stage==='budget'&&s.projects[ids[2]].budget.status==='returned'&&s.projects[ids[0]].quote.no!==s.projects[ids[1]].quote.no,'D one decision: two approved with their quotations, the third returned for changes');
 await as('eng1','project-'+ids[1]);ok(!(await has('[data-act="editBudget"]'))&&!(await has('[data-act="submitBudget"]')),'D a site engineer has no budget editing');

 ok(!errs.length,'no page errors '+errs.slice(0,4).join(' || '));
 await b.close();try{srv.kill()}catch(e){}console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})().catch(e=>{console.error(e);process.exit(1)});
