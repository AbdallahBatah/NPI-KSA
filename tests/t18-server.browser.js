// SERVER MODE (real PostgreSQL + server rules). Second batch of 2026-12-12:
//  - material requests: raised by the projects manager, approved by the general manager;
//  - supplier payment terms saved on the purchase request, payables tab, payment request capped by the order;
//  - statistics dashboard and who may open it;
//  - one contract for several projects: creation, one client approval page, one contract number, one advance.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t18-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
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

 // ---- A. material request raised by the projects manager, approved by the general manager
 s=await ST();
 await as('pgm','project-'+D);ok(await has('[data-act="newMreq"]'),'A the projects manager can raise a material request');
 await as('gm','home');r=await put('mreqs','mr004e',{...s.mreqs.mr004e,status:'approved',approvedBy:who.admin.id,approvedAt:now()});ok(r[0]===403,'A the server refuses approval by the general manager: material requests go to the projects manager ('+r[0]+' '+r[1]+')');ok(!(await has('#myTasks [data-act="reviewMreq"]')),'A and it is not in his tasks');
 await as('pgm','home');ok(await has('#myTasks [data-act="reviewMreq"][data-id="mr004e"]'),'A the waiting request is in the projects manager\'s tasks');
 await click('#myTasks [data-act="reviewMreq"][data-id="mr004e"]');await btn('اعتماد');s=await ST();ok(s.mreqs.mr004e.status==='approved'&&s.mreqs.mr004e.approvedBy===who.pgm.id,'A the projects manager approves it');

 // ---- B. supplier payment terms and payables
 await as('finance','purchasing');await click('[data-act="reviewPR"][data-id="pr004t"]');ok(await pg.locator('#poTermsBox').count()===1,'B the purchase request asks for payment terms');
 await pg.fill('#sheet [data-k="terms.adv"]','25');await pg.selectOption('#sheet [data-k="terms.mode"]','days');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="terms.days"]','90');await btn('موافقة وتحويل');
 s=await ST();ok(s.prs.pr004t.terms?.adv===25&&s.prs.pr004t.terms.mode==='days'&&s.prs.pr004t.terms.days===90&&s.prs.pr004t.status==='gm','B terms are saved and the request moves to the general manager ('+s.prs.pr004t.status+')');
 await as('gm','purchasing');await click('[data-act="reviewPR"][data-id="pr004t"]');await btn('اعتماد');s=await ST();const po=s.prs.pr004t;ok(po.status==='po'&&po.poNo&&po.terms.days===90,'B the purchase order keeps its terms ('+po.poNo+')');
 await as('finance','finance');await click('[data-act="ftab"][data-k="payables"]');ok(await pg.locator('#payables tbody tr').count()===2&&await pg.locator('#payKpi .kpi').count()===6,'B finance sees payables per purchase order');
 await click('[data-act="poStatement"][data-id="pr004t"]');const stx=await pg.locator('#sheet').innerText();ok(await pg.locator('#poSch tbody tr').count()>=1&&stx.includes('25% مقدم'),'B the order statement shows the advance due on issue');await closeSheet();
 await click('[data-act="reqSupPay"][data-po="pr004t"]');const left=Number(await pg.inputValue('#sheet [data-k="amount"]'));await pg.fill('#sheet [data-k="amount"]',String(left+10));await btn('رفع للاعتماد');ok((await shErr()).includes('مبلغ'),'B a payment request cannot exceed what is left on the order');
 const part=Math.round(left/4);await pg.fill('#sheet [data-k="amount"]',String(part));await btn('رفع للاعتماد');s=await ST();const sp=Object.entries(s.spay).map(([id,x])=>({id,...x})).find(x=>x.poId==='pr004t');ok(sp&&sp.amount===part,'B the payment request is saved against the order ('+(sp&&sp.status)+')');
 await as('gm','finance');await click('[data-act="ftab"][data-k="spay"]');await click(`[data-act="reviewSupPay"][data-id="${sp.id}"]`);await btn('اعتماد الدفعة');
 await as('finance','finance');await click('[data-act="ftab"][data-k="spay"]');await click(`[data-act="execSupPay"][data-id="${sp.id}"]`);await pg.fill('#sheet [data-k="ref"]','TRF-S1');await btn('تسجيل التحويل');
 await click('[data-act="ftab"][data-k="payables"]');await click('[data-act="poStatement"][data-id="pr004t"]');ok(await pg.locator('#poPays tbody tr').count()===1&&(await pg.locator('#poPays').innerText()).includes('PV-'),'B the transfer appears on the order statement with its voucher');await closeSheet();
 await click('[data-act="reqSupPay"][data-po="pr004t"]');r=Number(await pg.inputValue('#sheet [data-k="amount"]'));ok(near(r,left-part,0.05),'B what is left on the order went down by the transfer ('+r+')');await closeSheet();

 // ---- C. statistics dashboard
 await as('gm','reports');await click('[data-act="rtab"][data-k="stats"]');ok(await pg.locator('#statKpi .kpi').count()===12&&await pg.locator('#chFlow .mc-g').count()===6&&await pg.locator('#chEarned .hb-r').count()>=1,'C the general manager opens the dashboard: figures and charts');
 await click('#chEarned .hb-r');ok(await pg.locator('#statP').count()===1,'C a project opens its own figures');await closeSheet();
 await as('eng1','reports');ok(!(await has('[data-act="rtab"][data-k="stats"]')),'C an engineer has no dashboard');

 // ---- D. one contract for several projects
 await as('pgm','home');await pg.evaluate(()=>document.querySelector('[data-act="newOpp"]')?.click());await pg.waitForTimeout(400);s=await ST();const cid=Object.keys(s.clients)[0];
 await pg.selectOption('#sheet [data-k="clientId"]',cid);await pg.waitForTimeout(250);await pg.selectOption('#sheet [data-k="multi"]','1');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="gname"]','عقد محطات المزارع');await pg.fill('#sheet [data-k="names"]','محطة البئر 1\nمحطة البئر 2\nمحطة البئر 3');await btn('حفظ الفرصة');await pg.waitForTimeout(700);
 s=await ST();let G=Object.entries(s.projects).filter(([,p])=>p.gname==='عقد محطات المزارع').map(([id,p])=>({...p,id})).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
 ok(G.length===3&&new Set(G.map(p=>p.gid)).size===1&&new Set(G.map(p=>p.code)).size===3&&G.every(p=>p.stage==='study'),'D three projects are saved under one contract ('+G.map(p=>p.code).join(', ')+')');const ids=G.map(p=>p.id);
 // budgets and quotations are prepared directly (as the general manager) to keep the test short
 await as('gm','home');const dq=s.projects[Q];let st=[];for(let i=0;i<3;i++){const p={...s.projects[ids[i]],study:dq.study,budget:{...dq.budget,status:'approved',approvedBy:who.admin.id,approvedAt:now()},quote:{...dq.quote,no:'NPI91'+i,status:'open'},stage:'quote'};st.push((await put('projects',ids[i],p)).join(' '))}ok(st.every(x=>x.startsWith('200')),'D each project holds its own approved budget and quotation ('+st.join(',')+')');
 await as('pgm','project-'+ids[0]);ok(await pg.locator('#groupTable tbody tr').count()===3,'D the project page lists the contract\'s projects');await click('[data-act="acceptQuote"]');await pg.fill('#sheet [data-k="ref"]','خطاب 77');await btn('ترحيل');await pg.waitForTimeout(900);
 s=await ST();ok(ids.every(id=>s.projects[id].stage==='contract_review'&&s.projects[id].contract?.status==='draft'),'D the client\'s acceptance moves the three projects to the general manager');
 await as('gm','project-'+ids[1]);await click('[data-act="approveContract"]');await pg.waitForTimeout(900);s=await ST();const CNO=s.projects[ids[0]].contract?.no||'';ok(/^CT-/.test(CNO)&&ids.every(id=>s.projects[id].stage==='setup'&&s.projects[id].contract.no===CNO),'D one approval, one contract number for the three ('+CNO+')');
 await tab('contract');await click('#clientContract [data-act="clientLink"]');await pg.waitForTimeout(800);s=await ST();const ga=Object.entries(s.approvals||{}).map(([id,a])=>({...a,id})).find(a=>a.kind==='contract'&&String(a.ref).startsWith('g:'));ok(ga&&ga.view.lines.rows.length===3,'D one client link covers the whole contract');await closeSheet();
 if(ga){r=await get('c/'+ga.id);ok(r.st===200&&['محطة البئر 1','محطة البئر 2','محطة البئر 3','الدفعات'].every(t=>r.t.includes(t))&&r.html.includes('بيان الدفعات'),'D the client page lists the three projects and the payment statement');
  r=await(await ctxP.request.post(U+'c/'+ga.id,{form:{decision:'accept',name:'مدير المزارع'}})).text();ok(r.includes('مدير المزارع'),'D the client accepts the contract once');
  await as('gm','project-'+ids[2]);await tab('contract');ok((await pg.locator('#clientContract').innerText()).includes('مدير المزارع'),'D the answer shows on every project of the contract')}
 await as('finance','project-'+ids[0]);await click('[data-act="finSetup"]');ok(await pg.locator('#sheet [data-gsetup]').count()===1,'D finance registers the client once for the contract');await pg.check('#sheet [data-k="adv"]');await pg.fill('#sheet [data-k="advRef"]','TRF-G');await btn('حفظ');await pg.waitForTimeout(1200);
 s=await ST();const gcl=Object.values(s.claims).filter(c=>ids.includes(c.project));ok(ids.every(id=>s.projects[id].setup?.clientRegistered&&s.projects[id].setup.advanceReceived)&&new Set(ids.map(id=>s.projects[id].setup.costCenter)).size===3&&gcl.length===3&&gcl.every(c=>c.status==='paid'),'D one advance for the contract: three projects registered, each with its share and cost centre ('+gcl.length+')');
 await as('pgm','project-'+ids[0]);await click('[data-act="addGroupProject"]');await pg.fill('#sheet [data-k="name"]','محطة البئر 4');await btn('إضافة المشروع');await pg.waitForTimeout(700);s=await ST();const ax=Object.values(s.projects).find(p=>p.name==='محطة البئر 4');ok(ax&&ax.gid===G[0].gid&&ax.annex===true&&ax.stage==='study','D a project added later joins the contract as an annex');
 await as('finance','clients');await click(`[data-act="editClient"][data-id="${cid}"]`);ok(await pg.locator('#clientTree [data-gtree]').count()===1&&await pg.locator('#clientTree [data-gtree] .task').count()===4,'D the client sheet shows the contract with its four projects');await closeSheet();

 ok(!errs.length,'no page errors '+errs.slice(0,4).join(' || '));
 await b.close();try{srv.kill()}catch(e){}console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})().catch(e=>{console.error(e);process.exit(1)});
