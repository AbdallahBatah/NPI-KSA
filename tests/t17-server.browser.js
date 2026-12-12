// SERVER MODE (real PostgreSQL + server rules). Changes of 2026-12-12:
//  - QR stamps issued by the server and the public verification page;
//  - client approval links without an account (accept / reject / ask for a review), and who may create or change them;
//  - overrun for an item outside the budget, proforma invoice, prices hidden from the engineer;
//  - expense vouchers tied to budget lines and issue dates, enforced by the server; advance payment waiver.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t17-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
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

 // ---- A. QR stamp: generated by the server, verification page open to whoever scans it
 await as('gm','project-'+D);await tab('docs');
 let [resp]=await Promise.all([pg.waitForResponse(x=>x.url().includes('/api/stamps')&&x.request().method()==='POST'),pg.locator('[data-act="doc"][data-k="contract"]').first().click()]);
 const sid=(await resp.json()).id;ok(resp.status()===200&&/^[a-z0-9]{10}$/.test(sid),'A the server issues a stamp for the document ('+sid+')');
 ok(await waitDoc()&&await pg.locator('#sheet [data-stamp="live"]').count()===1&&(await pg.locator('#sheet [data-stamp]').innerText()).includes('NPI-'+sid.toUpperCase().slice(0,5)),'A the document shows its serial and says the QR opens the verification page');
 require('fs').mkdirSync(require('path').join(__dirname,'out'),{recursive:true});
 {const imgs=await pg.locator('#sheet .pdf-pages img').evaluateAll(a=>a.map(i=>i.src));require('fs').writeFileSync(require('path').join(__dirname,'out',`t17-contract-${TAG}.jpg`),Buffer.from(imgs[1].split(',')[1],'base64'));require('fs').writeFileSync(require('path').join(__dirname,'out',`t17-stamp-${TAG}.txt`),U+'v/'+sid)}
 await closeSheet();
 r=await get('/v/'+sid);ok(r.st===200&&r.t.includes('مستند صادر من النظام')&&r.t.includes('CT-2026-004')&&r.t.includes('اعتماد العقد')&&r.t.includes('تسلسل اعتمادات المشروع')&&r.t.includes('NPI-'+sid.toUpperCase().slice(0,5)),'A scanning opens a page with the approvals, the project sequence and the serial, without signing in');
 ok(/\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}/.test(r.t)&&r.t.includes('المدير العام'),'A approvals carry the name, the date and the time');
 ok((r.h['content-security-policy']||'').includes("default-src 'none'")&&(r.h['x-robots-tag']||'').includes('noindex')&&!r.html.includes('<script'),'A the public page has no scripts and is closed to search engines');
 [resp]=await Promise.all([pg.waitForResponse(x=>x.url().includes('/api/stamps')&&x.request().method()==='POST'),pg.locator('[data-act="doc"][data-k="contract"]').first().click()]);ok((await resp.json()).id===sid,'A printing the same document again keeps the same stamp');await waitDoc();await closeSheet();
 r=await get('/v/'+sid);ok(r.t.includes('أُعيد إصداره'),'A the page counts the reprints');
 r=await get('/v/zzzzzzzzzz');ok(r.st===404&&r.t.includes('غير موجود'),'A an unknown code is refused');
 r=(await ctxP.request.post(U+'api/stamps',{data:{title:'x'}})).status();ok(r===401,'A a stamp cannot be created without signing in ('+r+')');
 quiet=true;r=await pg.evaluate(async()=>{const x=await fetch('/api/stamps',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'<script>alert(1)</script><b>عنوان</b>',kind:'x',ref:'x:1',rows:[['<i>a</i>','"b"']],signers:[{t:'<img src=x onerror=alert(1)>',n:'n',at:'2026-12-01T10:00:00Z',s:'ok'}]})});return x.json()});quiet=false;
 r=await get('/v/'+r.id);ok(r.st===200&&!/<script>alert|<img src=x/.test(r.html)&&r.html.includes('&lt;script&gt;'),'A text sent to a stamp is shown as text, never as markup');
 await as('eng2','home');quiet=true;r=await pg.evaluate(async D=>{const x=await fetch('/api/stamps',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'t',kind:'k',ref:'r',project:D})});return x.status},D);quiet=false;ok(r===403,'A an engineer cannot stamp a document of a project that is not his ('+r+')');
 await as('eng1','project-'+D);await tab('docs');[resp]=await Promise.all([pg.waitForResponse(x=>x.url().includes('/api/stamps')),pg.locator('[data-act="doc"][data-k="plan"]').first().click()]);ok(resp.status()===200&&await waitDoc(),'A the project engineer prints the execution plan with a server stamp');
 r=await get('/v/'+(await resp.json()).id);ok(r.t.includes('خطة التنفيذ')&&r.t.includes('CT-2026-004')&&r.t.includes('اعتماد الخطة'),'A the plan page shows the contract number and the plan approval');await closeSheet();

 // ---- B. client approval link
 await as('gm','project-'+D);await tab('contract');await click('#clientContract [data-act="clientLink"]');
 const url=await pg.inputValue('#clUrl');const tok=url.split('/c/')[1];ok(/^http.+\/c\/[a-f0-9]{32}$/.test(url)&&url.startsWith(U),'B the link is generated on the server address ('+url.slice(0,40)+'…)');
 ok(await pg.locator('#sheet svg[aria-label="رمز QR"]').count()===1&&(await pg.locator('#sheet a[href^="https://wa.me/"]').getAttribute('href')).includes(encodeURIComponent(url))&&await pg.locator('#sheet a[href^="mailto:"]').count()===1,'B the sheet offers copy, WhatsApp and e-mail with the link, and a QR');await closeSheet();
 r=await get('/c/'+tok);ok(r.st===200&&r.t.includes('بانتظار ردّكم')&&r.t.includes('CT-2026-004')&&r.t.includes('إجمالي قيمة العقد')&&r.t.includes('الدفعة الأولى')&&await pub.locator('button[name=decision]').count()===3,'B the client opens the page without an account: contract, value, payments and three choices');
 ok(await pub.locator('details').count()===1&&r.t.includes('تسلسل اعتمادات المشروع'),'B the page carries the contract text and the approvals sequence');
 if(VW<700){const o=await pub.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);ok(o<=1,'B the client page fits a phone screen ('+o+')')}
 await pub.locator('button[value=accept]').click({noWaitAfter:false}).catch(()=>{});await pub.waitForTimeout(300);ok(await pub.locator('button[name=decision]').count()===3,'B the browser asks for the name before sending');
 await pub.fill('#n','خالد المطيري');await pub.locator('button[value=reject]').click();await pub.waitForLoadState();ok((await pub.locator('body').innerText()).includes('اكتب سبب'),'B refusing needs a reason');
 await pub.fill('#n','خالد المطيري');await pub.fill('#t','نطلب تعديل مدة التنفيذ');await pub.locator('button[value=review]').click();await pub.waitForLoadState();r={t:await pub.locator('body').innerText()};
 ok(r.t.includes('رد العميل: طلب مراجعة')&&r.t.includes('خالد المطيري')&&r.t.includes('نطلب تعديل مدة التنفيذ')&&await pub.locator('svg').count()===1&&await pub.locator('form').count()===0,'B the answer is recorded and the page shows it with a QR, the form is gone');
 r=await(await ctxP.request.post(U+'c/'+tok,{form:{decision:'accept',name:'Someone Else'}})).text();ok(r.includes('سبق تسجيل الرد')&&r.includes('طلب مراجعة'),'B an answer cannot be changed once given');
 r=(await ctxP.request.post(U+'c/'+tok,{form:{decision:'accept',name:'Someone Else'},headers:{Origin:'https://evil.example'}})).status();ok(r===403,'B a form posted from another site is refused ('+r+')');
 s=await ST();let ap=s.approvals[tok];ok(ap.status==='review'&&ap.decision.name==='خالد المطيري'&&ap.decision.at&&JSON.stringify(s.audit).includes('العميل: خالد المطيري'),'B the application sees the answer, and the audit trail records it');
 await as('gm','home');ok(await has(`#myTasks [data-act="clientShow"][data-id="${tok}"]`),'B the answer reaches the managers as a task');
 r=await put('approvals',tok,{...ap,status:'accepted',decision:{status:'accepted',name:'مزوّر',at:now()}});s=await ST();ok(s.approvals[tok].status==='review'&&s.approvals[tok].decision.name==='خالد المطيري','B staff cannot overwrite the client\'s answer ('+r[0]+')');
 const t2='ab'.repeat(16);r=await put('approvals',t2,{project:D,kind:'contract',ref:D,title:'عقد',view:{title:'عقد تجريبي',rows:[['أ','ب']]},status:'accepted',decision:{status:'accepted',name:'x',at:now()}});s=await ST();
 ok(r[0]===200&&s.approvals[t2].status==='pending'&&!s.approvals[t2].decision&&s.approvals[t2].by===who.admin.id,'B a new link always starts pending, whatever is sent');
 r=await put('approvals','short',{project:D,kind:'contract',ref:D,title:'x',view:{title:'x'},status:'pending'});ok(r[0]===403,'B a link needs a long random code ('+r[0]+')');
 r=await put('approvals',t2,{...s.approvals[t2],status:'cancelled'});r=await get('/c/'+t2);ok(r.st===404&&r.t.includes('أُلغي'),'B a cancelled link stops working');
 r=await get('/c/'+'0'.repeat(32));ok(r.st===404,'B an unknown link is refused');
 await as('eng1','home');r=await mine();ok(!Object.keys(r.approvals||{}).length,'B engineers do not receive the client links');
 quiet=true;r=await put('approvals','cd'.repeat(16),{project:D,kind:'contract',ref:D,title:'x',view:{title:'x'},status:'pending'});quiet=false;ok(r[0]===403,'B and cannot create one ('+r[0]+')');
 // a second link after the review, accepted this time
 await as('gm','project-'+D);await tab('contract');ok((await pg.locator('#clientContract').innerText()).includes('العميل: طلب مراجعة')&&await has('#clientContract [data-new]'),'B the contract shows the review request and offers a new link');
 await click('#clientContract [data-new]');const url2=await pg.inputValue('#clUrl');await closeSheet();ok(url2!==url,'B a new link is issued after the changes');
 await pub.goto(url2);await pub.fill('#n','خالد المطيري');await pub.locator('button[value=accept]').click();await pub.waitForLoadState();ok((await pub.locator('body').innerText()).includes('رد العميل: قبول'),'B the client accepts through the new link');
 await as('gm','project-'+D);await tab('contract');ok((await pg.locator('#clientContract').innerText()).includes('العميل: قبول'),'B the contract shows the acceptance');
 await tab('overview');ok((await pg.locator('#trailCard').innerText()).includes('رد العميل (قبول)')&&(await pg.locator('#trailCard').innerText()).includes('رد العميل (طلب مراجعة)'),'B both answers appear in the approvals sequence');

 // ---- C. overrun for a new item: budget, proforma, client link; prices hidden from the engineer
 await as('eng1','project-'+D);await tab('materials');await click('[data-act="reqOverrun"]');await pg.selectOption('#sheet [data-k="ref"]','new');await pg.waitForTimeout(300);await pg.selectOption('#sheet [data-k="item"]','idcc');await pg.fill('#sheet [data-k="extra"]','5');await pg.fill('#sheet [data-k="reason"]','طلب العميل');await btn('إرسال الطلب');
 s=await ST();let ov=Object.values(s.overruns).find(o=>o.kind==='new');ok(ov&&ov.status==='pgm','C the engineer asks for an item outside the budget');
 await as('pgm','project-'+D);await tab('exec');await click(`[data-act="reviewOverrun"][data-id="${ov.id}"]`);await pg.fill('#sheet [data-k="price"]','6000');await btn('موافقة');
 await as('gm','project-'+D);await tab('exec');await click(`[data-act="reviewOverrun"][data-id="${ov.id}"]`);await btn('اعتماد نهائي');s=await ST();ov=s.overruns[ov.id];const pf=s.claims[ov.claimId];const nl=s.projects[D].budget.res.find(l=>l.overrunId===ov.id);
 ok(ov.status==='approved'&&nl&&nl.qty===5&&nl.cost===4500&&pf&&near(pf.total,34500)&&/^PF-/.test(pf.invoiceNo),'C approved on the server: budget line added, proforma '+(pf?.invoiceNo||'')+' issued');
 await as('eng1','home');r=await mine();ok(r.overruns[ov.id]&&r.overruns[ov.id].price===undefined&&r.overruns[ov.id].cost===undefined,'C the engineer does not see the prices of the addition');
 await as('pgm','project-'+D);await tab('exec');await click(`#ovTable [data-act="clientLink"][data-id="${ov.id}"]`);const url3=await pg.inputValue('#clUrl');await closeSheet();
 r=await get(url3.replace(U,'/'));ok(r.t.includes('DC coupling')&&r.t.includes('34,500.00')&&r.t.includes('قيمة العقد بعد الإضافة')&&r.t.includes('قيمة العقد قبل هذه الإضافة'),'C the client sees the items, the value of the addition and its effect on the contract value');

 // ---- D. expense vouchers and issue dates: rules enforced by the server
 await as('finance','project-'+D);const line=seed.projects[D].budget.res.find(l=>l.cat==='equipment');const mat=seed.projects[D].budget.res.find(l=>l.cat==='material');
 r=await put('costs','xbad1',{project:D,cat:'equipment',date:iso(1),amount:100,desc:'بلا بند',by:who.finance.id});ok(r[0]===409&&r[1].includes('بند من بنود موازنة'),'D an expense without a budget line is refused by the server');
 r=await put('costs','xbad2',{project:D,resId:mat.id,cat:'material',date:iso(1),amount:100,by:who.finance.id});ok(r[0]===409,'D an expense on a material line is refused');
 r=await put('costs','xbad3',{project:D,resId:line.id,cat:'labor',date:iso(1),amount:100,by:who.finance.id});ok(r[0]===409&&r[1].includes('تصنيف'),'D the category must match the line');
 r=await put('costs','xbad4',{project:D,resId:line.id,cat:'equipment',date:iso(-3),amount:100,by:who.finance.id});ok(r[0]===409&&r[1].includes('تاريخ'),'D a future expense date is refused');
 await tab('cost');await click(`#expLines [data-act="addCost"][data-r="${line.id}"]`);await pg.fill('#sheet [data-k="amount"]','1750');await btn('حفظ السند');s=await ST();const ex=Object.values(s.costs).find(c=>c.resId===line.id);
 ok(ex&&/^EXP-\d{4}-001$/.test(ex.code)&&/^3\d{3}$/.test(ex.lineCode)&&s.projects[D].budget.res.every(l=>/^\d{4}$/.test(l.code||'')),'D the voucher is saved with its number on the numbered line ('+(ex?.code||'')+' / '+(ex?.lineCode||'')+')');
 await as('finance','reports');await click('[data-act="rtab"][data-k="expenses"]');await pg.selectOption('#flt-reports-xcode',ex.lineCode);await pg.waitForTimeout(400);ok(await pg.locator('#repExpenses tbody tr').count()===1,'D the report filters the movements by line number');
 {const [dl]=await Promise.all([pg.waitForEvent('download',{timeout:20000}),pg.locator('[data-act="exp"][data-k="repExpenses"]').click()]);ok(dl.suggestedFilename().endsWith('.xlsx'),'D the expense report downloads as Excel: '+dl.suggestedFilename())}
 // issue date
 await as('eng1','project-'+D);await tab('materials');await click('[data-act="newMreq"]');await pg.fill(`#sheet [data-k="q.${nl.id}"]`,'2');await pg.fill('#sheet [data-k="date"]',iso(3));await btn('إرسال لمدير المشاريع');s=await ST();const mr=Object.values(s.mreqs).find(m=>(m.lines||[]).some(l=>l.resId===nl.id));
 await as('pgm','project-'+D);await tab('materials');await click(`[data-act="reviewMreq"][data-id="${mr.id}"]`);await btn('اعتماد');
 await as('store','home');r=await put('moves','buyd',{itemId:'idcc',qty:10,from:'SUP',to:'MAIN',kind:'grn',ref:'GRN-T',cost:4500,at:now()});
 r=await put('issues','isbad1',{code:'IS-X1',mreq:mr.id,project:D,date:iso(-3),lines:[{itemId:'idcc',resId:nl.id,qty:1}],status:'sent',by:who.store.id,at:now()});ok(r[0]===409&&r[1].includes('تاريخ الصرف'),'D a future issue date is refused by the server');
 r=await put('issues','isbad2',{code:'IS-X2',mreq:mr.id,project:D,date:iso(9),lines:[{itemId:'idcc',resId:nl.id,qty:1}],status:'sent',by:who.store.id,at:now()});ok(r[0]===409&&r[1].includes('لا يسبق'),'D an issue dated before its request is refused');
 await pg.reload();await pg.locator('.content').waitFor();await pg.waitForTimeout(400);await click(`[data-act="fulfillMreq"][data-id="${mr.id}"]`);await pg.fill('#sheet [data-k="date"]',iso(1));await btn('تنفيذ');s=await ST();const is=Object.values(s.issues).find(i=>i.mreq===mr.id);
 ok(is&&is.date===iso(1)&&s.mreqs[mr.id].date===iso(3),'D the issue keeps its own date ('+is?.date+'), the request keeps its date ('+s.mreqs[mr.id].date+')');

 // ---- E. advance payment waiver
 await as('pgm','project-'+Q);await click('[data-act="acceptQuote"]');await pg.fill('#sheet [data-k="ref"]','خطاب موافقة 91');await btn('ترحيل');
 await as('gm','project-'+Q);await click('[data-act="approveContract"]');
 await as('finance','project-'+Q);await click('[data-act="reqAdvWaiver"]');await pg.fill('#sheet [data-k="reason"]','عميل قديم موثوق');await btn('رفع للمدير العام');s=await ST();ok(s.projects[Q].setup?.advWaiver?.status==='gm','E finance asks for the advance to be waived');
 await as('gm','home');await click(`#myTasks [data-act="decideAdvWaiver"][data-id="${Q}"]`);await btn('اعتماد');s=await ST();const wc=Object.values(s.claims).find(c=>c.project===Q&&c.waived);
 ok(s.projects[Q].setup.advWaiver.status==='approved'&&wc&&wc.status==='issued'&&wc.total>0,'E approved by the general manager: the advance becomes an amount due ('+wc?.total+')');
 await as('finance','finance');ok((await pg.locator('.content').innerText()).includes('مقدمة مستثناة'),'E finance sees the waived advance among the amounts to collect');
 await as('finance','project-'+Q);await click('[data-act="finSetup"]');ok(!(await pg.locator('#sheet [data-k="adv"]').count()),'E registering the client no longer asks for the advance');await btn('حفظ');
 await as('pgm','project-'+Q);await click('[data-act="assignEng"]');await pg.selectOption('#sheet [data-k="eng"]',{index:1}).catch(()=>{});await btn('تعيين');s=await ST();
 ok(s.projects[Q].stage==='planning','E the project moves to planning without the advance ('+s.projects[Q].stage+')');

 ok(!errs.length,'no page errors or unexpected refusals '+errs.join(' ; '));
 await b.close();try{srv.kill()}catch(e){}console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})();
