// SERVER MODE (real PostgreSQL + server rules): payments on account from clients.
//  - recorded, distributed, settled and refunded by finance only; other roles read them only if they see finance;
//  - the amount, client and date never change; what is earmarked and handed back never exceeds the amount; what is
//    settled on a project's claims never exceeds what is earmarked for it; settlements and refunds are only added;
//  - deleting a project returns what was earmarked for it to the client's balance.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t27-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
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

 const day=iso(0);const at=now();const fin=who.finance.id;const C='cdemo4';
 const fill=async(k,v)=>{await pg.fill(`#sheet [data-k="${k}"]`,String(v));await pg.waitForTimeout(120)};
 const ftab=async k=>click(`[data-act="ftab"][data-k="${k}"]`);
 const post=async(path,body)=>{quiet=true;try{return await pg.evaluate(async([path,body])=>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});let j={};try{j=await r.json()}catch(e){}return[r.status,j]},[path,body])}finally{await pg.waitForTimeout(60);quiet=false}};
 const pays=d=>Object.values(d.cpay||{}).sort((a,b)=>String(a.at).localeCompare(String(b.at)));
 const no=x=>[400,409].includes(x[0]);

 // ---- A. finance records a payment on account through the screen; nobody else can
 await as('finance','finance');await ftab('oa');await click('#oaNewBtn');await pg.selectOption('#sheet [data-k="clientId"]',C);await pg.waitForTimeout(300);await fill('amount','100000');await fill('al.'+D,'60000');await fill('ref','TRF-7001');await btn('حفظ الدفعة');await pg.waitForTimeout(1200);await closeSheet();
 s=await ST();let y=pays(s)[0];ok(!!y&&/^OA-\d{4}-001$/.test(y.code)&&y.clientId===C&&near(y.amount,100000)&&near(y.alloc[0].amount,60000),'A the payment '+(y?.code||'')+' is stored with 60,000 for the project');
 const fresh=(o={})=>({id:'oa'+Math.random().toString(36).slice(2,8),code:'OA-2026-900',clientId:C,clientName:'x',date:day,amount:1000,method:'',ref:'',note:'',files:[],alloc:[],applied:[],refunds:[],by:fin,at,...o});
 await as('pgm','finance');await ftab('oa');ok(await has('#oaList')&&!(await has('#oaNewBtn')),'A the projects manager sees the list without the button');let f=fresh();r=await put('cpay',f.id,f);ok(r[0]===403,'A and the server refuses a payment recorded by him ('+r[0]+')');
 await as('gm','home');f=fresh();r=await put('cpay',f.id,f);ok(r[0]===403,'A or by the general manager ('+r[0]+')');
 await as('eng1','home');const mineE=await mine();ok(!Object.keys(mineE.cpay||{}).length,'A a site engineer does not receive the payments on account');

 // ---- B. the server keeps the payment consistent
 await as('finance','home');f=fresh({clientId:'nope'});r=await put('cpay',f.id,f);ok(no(r)&&/العميل/.test(r[1]),'B a payment needs a saved client');
 f=fresh({amount:-5});r=await put('cpay',f.id,f);ok(no(r),'B and a positive amount');
 f=fresh({alloc:[{project:'pdemo1',amount:100}]});r=await put('cpay',f.id,f);ok(no(r)&&/ليس لهذا العميل/.test(r[1]),'B it cannot be earmarked for a project of another client');
 f=fresh({alloc:[{project:D,amount:5000}]});r=await put('cpay',f.id,f);ok(no(r)&&/يتجاوزان/.test(r[1]),'B nor for more than its amount');
 r=await put('cpay',y.id,{...y,amount:90000});ok(no(r)&&/لا يُعدَّل/.test(r[1]),'B its amount cannot be changed after saving');

 // ---- C. settling a claim from it: proposed, confirmed, checked by the server
 await as('finance','finance');await click(`[data-act="issueClaim"][data-id="${D}"]`);await fill('no','INV-7001');await btn('إصدار');await pg.waitForTimeout(1500);
 ok(await sheetOpen()&&near(await pg.inputValue('#sheet [data-k="amount"]'),100000),'C after issuing a claim the settlement is proposed (100,000)');await fill('amount','70000');await btn('تأكيد التسوية');await pg.waitForTimeout(1500);
 s=await ST();const cl=Object.values(s.claims).find(c=>c.invoiceNo==='INV-7001');y=pays(s)[0];
 ok(!!cl&&cl.payments.length===1&&near(cl.payments[0].amount,70000)&&cl.payments[0].oa?.id===y.id&&cl.status==='partial','C the claim carries the settlement of 70,000');
 ok(y.applied.length===1&&near(y.applied[0].amount,70000)&&near(y.alloc.find(a=>a.project===D).amount,70000),'C the payment records it: the project share first, then 10,000 of the free balance');
 r=await put('cpay',y.id,{...y,applied:[]});ok(no(r)&&/لا تُعدَّل/.test(r[1]),'C a stored settlement cannot be removed');
 r=await put('cpay',y.id,{...y,applied:[...y.applied,{claim:cl.id,project:D,amount:50000,date:day,by:fin,at}]});ok(no(r)&&/يتجاوز المخصص/.test(r[1]),'C nor can more be settled than is earmarked for the project');
 r=await put('cpay',y.id,{...y,alloc:[{project:D,amount:10}]});ok(no(r),'C the project share cannot fall below what was settled');
 r=await put('cpay',y.id,{...y,applied:[...y.applied,{claim:'cl003o',project:'pdemo1',amount:10,date:day,by:fin,at}]});ok(no(r)&&/لا تطابق/.test(r[1]),'C a settlement must match a claim of the project');
 await as('finance','finance');await ftab('receipts');r=await pg.locator('#receipts').innerText();ok(r.includes(y.code)&&!r.includes('RV-INV-7001'),'C the receipts list has the payment on account, not a second receipt for the settlement');

 // ---- D. refund of the free balance; distribution to a new project; deleting that project
 await ftab('oa');await click(`[data-act="oaRefund"][data-id="${y.id}"]`);await fill('amount','10000');await fill('note','طلب العميل');await btn('تسجيل الرد');await pg.waitForTimeout(1200);s=await ST();y=pays(s)[0];ok(y.refunds.length===1&&near(y.refunds[0].amount,10000),'D 10,000 of the free balance is handed back');
 r=await put('cpay',y.id,{...y,refunds:[...y.refunds,{code:'REV-2026-950',amount:30000,date:day,note:'أكثر',by:fin,at}]});ok(no(r)&&/يتجاوزان/.test(r[1]),'D not more than what is left');
 await as('pgm','home');r=await put('projects','pnew',{id:'pnew',code:'NPI-2026-098',name:'مشروع جديد للعميل',clientId:C,client:s.projects[D].client,stage:'study',neg:'accepted',createdAt:at,createdBy:who.pgm.id,log:[]});ok(r[0]===200,'D a new project of the same client is stored ('+r[0]+')');
 await as('finance','finance');await ftab('oa');await click(`[data-act="oaDist"][data-id="${y.id}"]`);await fill('al.pnew','20000');await btn('حفظ التوزيع');await pg.waitForTimeout(1200);s=await ST();y=pays(s)[0];ok(near(y.alloc.find(a=>a.project==='pnew')?.amount,20000),'D the rest (20,000) is earmarked for a project still in study');
 await as('gm','home');r=await post('/api/projects/purge',{id:'pnew',code:'NPI-2026-098',returnMaterials:true});s=await ST();y=pays(s)[0];ok(r[0]===200&&!s.projects.pnew&&!y.alloc.some(a=>a.project==='pnew')&&near(y.alloc.reduce((t,a)=>t+a.amount,0),70000),'D deleting that project returns its 20,000 to the client\'s balance ('+r[0]+')');

 ok(!errs.length,'no page errors '+errs.slice(0,4).join(' || '));
 await b.close();try{srv.kill()}catch(e){}console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})().catch(e=>{console.error(e);process.exit(1)});
