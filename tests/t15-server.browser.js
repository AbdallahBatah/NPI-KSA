// SERVER MODE (real PostgreSQL + server rules). Review of 2026-12:
//  - stock integrity enforced by the server even for direct API calls and simultaneous requests (no issue beyond the
//    request, no repeated receipt, no negative balance), work tied to site materials, transfer between two sites;
//  - attachments stored by the server (upload, view, type and size limits, sign-in required);
//  - plan before the advance (GM), templates from saved projects, receipts and reports with real downloads.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t15-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
const PORT=Number(process.env.TEST_SERVER_PORT||5035);const U=`http://127.0.0.1:${PORT}/`;const OWNER=require('crypto').randomBytes(32).toString('hex');const fs=require('fs');
const seed=JSON.parse(fs.readFileSync(require('path').join(__dirname,'..','seed','seed.json')));
const VW=+(process.argv[2]||1366),VH=+(process.argv[3]||860),TAG=VW<700?'mob':'lap';
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',TAG,m);if(!c)fails++};
const D='pdemo4',Q='pdemo3';const boqD=Object.fromEntries(seed.projects[D].budget.boq.map(b=>[b.code,b.id]));
// a balance left negative by old data (7 below zero) travels with the first-run import: the server must correct it
const mainOf=id=>Object.values(seed.moves).reduce((t,m)=>m.itemId!==id?t:t+(m.to==='MAIN'?m.qty:0)-(m.from==='MAIN'?m.qty:0),0);
seed.moves.legacyneg={id:'legacyneg',itemId:'icmb',qty:mainOf('icmb')+7,from:'MAIN',to:'ADJ',kind:'adj',ref:'حركة قديمة',cost:0,at:new Date().toISOString()};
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
 const now=()=>new Date().toISOString();let s,r;
 // ---- 0. no negative balance survives on the server
 s=await ST();const healed=Object.values(s.moves).filter(m=>m.auto&&m.itemId==='icmb');
 ok(bal(s,'MAIN','icmb')===0&&healed.length===1&&healed[0].qty===7&&healed[0].by==='system'&&healed[0].ref==='تصحيح آلي لرصيد سالب','0 a negative balance from old data is corrected to zero by the server ('+bal(s,'MAIN','icmb')+')');
 ok(JSON.stringify(s.audit||{}).includes('تصحيح آلي لرصيد سالب'),'0 the correction is recorded in the audit trail');
 ok(Object.values(s.items).every(i=>bal(s,'MAIN',i.id)>=0),'0 every main-warehouse balance is zero or more');

 // ---- A. plan before the advance: the GM decides directly
 await as('pgm','project-'+Q);await click('[data-act="acceptQuote"]');await pg.fill('#sheet [data-k="ref"]','خطاب موافقة 91');await btn('ترحيل');
 await as('gm','project-'+Q);await click('[data-act="approveContract"]');
 await as('finance','project-'+Q);await click('[data-act="finSetup"]');await btn('حفظ');
 await as('pgm','project-'+Q);await click('[data-act="assignEng"]');await pg.selectOption('#sheet [data-k="eng"]',who.eng2.id);await btn('تعيين');
 s=await ST();ok(s.projects[Q].stage==='setup'&&s.projects[Q].setup.engineerId===who.eng2.id,'A client registered and engineer assigned, advance not collected → still in setup');
 await as('gm','project-'+Q);await click('[data-act="reqEarlyPlan"]');await pg.fill('#sheet [data-k="reason"]','العميل حكومي والدفعة تحت الإجراء');await btn('اعتماد بدء الخطة');
 s=await ST();ok(s.projects[Q].stage==='planning'&&s.projects[Q].setup.earlyPlan?.status==='approved'&&s.projects[Q].setup.earlyPlan.decidedBy===who.admin.id,'A the GM opens planning before the advance in one step');
 await as('eng2','project-'+Q);await click('[data-act="editPlan"]');await btn('حفظ');await click('[data-act="submitPlan"]');
 await as('pgm','project-'+Q);await click('[data-act="approvePlan"]');s=await ST();ok(s.projects[Q].stage==='planning'&&s.projects[Q].plan.status==='approved','A plan approved; execution waits for the advance');
 await as('eng2','project-'+Q);ok(!(await has('[data-act="logWork"]'))&&!(await has('[data-act="newMreq"]')),'A engineer cannot start work or request materials yet');
 r=await put('mreqs','mx1',{code:'MR-X',project:Q,lines:[],status:'pgm',by:who.eng2.id,at:now()});
 await as('finance','project-'+Q);await click('[data-act="finSetup"]');await pg.check('#sheet [data-k="adv"]');await pg.fill('#sheet [data-k="advRef"]','TRF-ADV-91');await btn('حفظ');
 s=await ST();ok(s.projects[Q].stage==='execution'&&s.projects[Q].setup.advanceReceived===true,'A recording the advance starts execution');
 // ---- A2. the material request carries the date chosen by the user (never a future one)
 const past=new Date(Date.now()-10*864e5).toISOString().slice(0,10);
 await as('eng2','project-'+Q);await tab('materials');await click('[data-act="newMreq"]');await pg.fill('#sheet [data-k="date"]',past);await pg.locator('#sheet input[data-k^="q."]').first().fill('5');await btn('إرسال للاعتماد');
 s=await ST();const dated=Object.values(s.mreqs).find(m=>m.project===Q&&m.date===past);ok(!!dated&&dated.lines.length===1&&dated.at.slice(0,10)!==past,'A2 request saved on the server with the chosen date '+past);
 const mrq=(id,date)=>({code:'MR-D-'+id,project:Q,date,lines:dated.lines,status:'pgm',by:who.eng2.id,at:now()});
 r=await put('mreqs','mrd1',mrq('1','2099-01-01'));ok(r[0]===409&&r[1].includes('تاريخ طلب المواد'),'A2 server refuses a future request date: '+r[1]);
 r=await put('mreqs','mrd2',mrq('2','10/12/2026'));ok(r[0]===409,'A2 server refuses a malformed date ('+r[0]+')');
 await as('pgm','project-'+Q);await tab('materials');await click(`[data-act="reviewMreq"][data-id="${dated.id}"]`);const past2=new Date(Date.now()-15*864e5).toISOString().slice(0,10);await pg.fill('#sheet [data-k="date"]',past2);await btn('رفض');
 s=await ST();ok(s.mreqs[dated.id].date===past2&&s.mreqs[dated.id].status==='rejected','A2 the projects manager can correct the date ('+s.mreqs[dated.id].date+')');

 // ---- B. issue rules on the server (direct API calls as the store keeper)
 s=await ST();const mr=Object.values(s.mreqs).find(m=>m.code==='MR-2026-002');const L0=mr.lines[0]; // cables 6mm, 2,500 requested
 await as('pgm','project-'+D);await tab('materials');await click(`[data-act="reviewMreq"][data-id="${mr.id}"]`);await btn('اعتماد');
 await as('store','home');
 const issue=(id,qty,extra={})=>({code:'IS-T-'+id,mreq:mr.id,project:D,lines:[{itemId:L0.itemId,resId:L0.resId,qty}],status:'sent',by:who.store.id,at:now(),...extra});
 r=await put('issues','isA',issue('A',2600));ok(r[0]===409&&r[1].includes('أكثر من الكمية المطلوبة'),'B server refuses an issue larger than the request: '+r[1].slice(0,70));
 r=await put('issues','isB',{code:'IS-T-B',project:D,lines:[{itemId:'ipnl',qty:10}],status:'sent',by:who.store.id,at:now()});ok(r[0]===409&&r[1].includes('طلب مواد معتمد'),'B server refuses a main-warehouse issue without an approved request');
 r=await put('issues','isC',{...issue('C',10),lines:[{itemId:'ipnl',resId:'nope',qty:10}]});ok(r[0]===409,'B server refuses an item that is not in the request ('+r[0]+')');
 // two simultaneous issues of 1,500 each: together they exceed the 2,500 requested → exactly one is accepted
 quiet=true;const race=await pg.evaluate(async([a,b2])=>Promise.all([['isR1',a],['isR2',b2]].map(([id,body])=>fetch('/api/data/issues/'+id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.status))),[issue('R1',1500),issue('R2',1500)]);quiet=false;
 ok(race.filter(x=>x===200).length===1&&race.filter(x=>x===409).length===1,'B two simultaneous issues that together exceed the request: one accepted, one refused ('+race.join(',')+')');
 s=await ST();const open=Object.values(s.issues).find(i=>i.mreq===mr.id&&i.status==='sent');
 r=await put('issues','isD',issue('D',1100));ok(r[0]===409,'B the remainder is 1,000: a further 1,100 is refused');
 r=await put('moves','mvNeg',{itemId:'ipnl',qty:99999,from:'MAIN',to:'ADJ',kind:'adj',ref:'TEST',cost:0,at:now()});ok(r[0]===409&&r[1].includes('رصيد سالب'),'B server refuses a movement that would make the balance negative: '+r[1].slice(0,60));
 // ---- C. receipt rules (direct API calls as the engineer)
 await as('eng1','home');const mv=(qty,extra={})=>({itemId:L0.itemId,qty,from:'MAIN',to:'P:'+D,kind:'issue',ref:open.code,cost:0,at:now(),...extra});
 r=await put('moves','mvC1',mv(1500));ok(r[0]===200,'C engineer records the receipt of the open issue');
 r=await put('moves','mvC2',mv(1500));ok(r[0]===409&&r[1].includes('لا تُكرر'),'C the same receipt cannot be recorded twice: '+r[1].slice(0,50));
 r=await put('issues',open.id,{...open,status:'received',receivedAt:now(),receivedBy:who.eng1.id});ok(r[0]===200,'C issue closed as received');
 r=await put('moves','mvC3',mv(1500));ok(r[0]===409||r[0]===403,'C nothing more can be moved against a closed issue ('+r[0]+')');
 s=await ST();ok(bal(s,'P:'+D,'ic6')===4500&&bal(s,'MAIN','ic6')===4500,'C stock moved exactly once (site 4,500 / main 4,500)');
 // ---- D. work is tied to the site materials (server side)
 const log=(id,qty)=>({project:D,kind:'work',date:now().slice(0,10),entries:[{boqId:boqD.electrical,qty}],notes:'',obstacles:'',photos:[],by:who.eng1.id,at:now()});
 r=await put('dlogs','dlX',log('X',2000));ok(r[0]===200,'D the server accepts work that the inverter on site covers, although only part of the cables arrived ('+r[0]+' '+r[1].slice(0,60)+')');
 s=await ST();ok(bal(s,'P:'+D,'ic6')>=0&&bal(s,'P:'+D,'ic70')>=0,'D no site balance goes below zero');
 r=await put('dlogs','dlNeg',log('N',-5));ok(r[0]===409,'D negative quantities refused');
 r=await put('dlogs','dlOk',log('O',300));ok(r[0]===200,'D work within the site materials is accepted');
 r=await put('returns','rtX',{code:'RT-T-1',project:D,lines:[{itemId:'ipnl',qty:500}],status:'pending',by:who.eng1.id,at:now()});ok(r[0]===409&&r[1].includes('المتاح للإرجاع'),'D consumed materials cannot be returned (500 panels asked, 130 free)');
 // the screen path: sheet shows the allowance and the save goes through the server
 await as('eng1','project-'+D);await click('[data-act="logWork"]');await pg.fill(`#sheet [data-k="q.${boqD.electrical}"]`,'5000');await btn('حفظ الإنجاز');ok((await shErr()).includes('تجاوز كمية الموازنة')||(await shErr()).includes('مواد الموقع'),'D the screen stops the entry before it reaches the server');

 // ---- E. attachments on the server
 await pg.fill(`#sheet [data-k="q.${boqD.electrical}"]`,'50');
 ok((await pg.locator('#sheet label.upl').first().innerText()).includes('إرفاق')&&!(await pg.locator('#sheet input[data-upload="photos"]').isDisabled()),'E attachments are enabled on the server');
 await pg.setInputFiles('#sheet input[data-upload="photos"]',{name:'صورة الموقع.png',mimeType:'image/png',buffer:PNG});await pg.locator('#sheet .thumbs a').first().waitFor({timeout:15000});
 const href=await pg.locator('#sheet .thumbs a').first().getAttribute('href');ok(/^\/_blob\/f[0-9a-f]{32}$/.test(href),'E photo uploaded and shown in the form ('+href+')');
 // a large photo is reduced in the browser before upload
 const big=Buffer.from(await pg.evaluate(()=>{const c=document.createElement('canvas');c.width=2600;c.height=1900;const g=c.getContext('2d');const im=g.createImageData(2600,1900);for(let i=0;i<im.data.length;i++)im.data[i]=i%4===3?255:(Math.random()*255)|0;g.putImageData(im,0,0);return c.toDataURL('image/jpeg',0.95).split(',')[1]}),'base64');
 await pg.setInputFiles('#sheet input[data-upload="photos"]',{name:'big.jpg',mimeType:'image/jpeg',buffer:big});await pg.locator('#sheet .thumbs a').nth(1).waitFor({timeout:30000});
 const href2=await pg.locator('#sheet .thumbs a').nth(1).getAttribute('href');const meta2=await pg.evaluate(async u=>{const r=await fetch(u);const bl=await r.blob();const bm=await createImageBitmap(bl);return{size:bl.size,type:r.headers.get('content-type'),w:bm.width,h:bm.height}},href2);
 ok(meta2.type==='image/jpeg'&&meta2.w===1920&&meta2.size<big.length,`E a ${Math.round(big.length/1024)} KB photo is stored as ${Math.round(meta2.size/1024)} KB (${meta2.w}×${meta2.h})`);
 quiet=true;await pg.setInputFiles('#sheet input[data-upload="photos"]',{name:'run.html',mimeType:'text/html',buffer:Buffer.from('<script>alert(1)</script>')});await pg.waitForTimeout(900);quiet=false;
 ok(await pg.locator('#sheet .thumbs a').count()===2&&(await pg.locator('#toast').innerText()).includes('نوع الملف غير مدعوم'),'E a web page is not accepted as an attachment');
 await btn('حفظ الإنجاز');s=await ST();const dl=Object.values(s.dlogs).find(d=>d.project===D&&(d.photos||[]).length===2);ok(!!dl&&dl.photos[0].name==='صورة الموقع.png','E the daily log is saved with its two photos');
 await tab('exec');ok(await pg.locator(`.content img[src="${href}"]`).count()>=1||await pg.locator(`.content a[href="${href}"]`).count()>=1,'E the photos appear in the project log');
 const head=await pg.evaluate(async u=>{const r=await fetch(u);return{st:r.status,type:r.headers.get('content-type'),sniff:r.headers.get('x-content-type-options'),csp:r.headers.get('content-security-policy'),len:(await r.arrayBuffer()).byteLength}},href);
 ok(head.st===200&&head.type==='image/png'&&head.sniff==='nosniff'&&/sandbox/.test(head.csp||'')&&head.len===PNG.length,'E the file is served back intact with safe headers');
 const up=async(name,body,type)=>{quiet=true;try{return await pg.evaluate(async([name,b64,type])=>{const bin=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const r=await fetch('/api/files',{method:'POST',headers:{'Content-Type':type,'X-File-Name':encodeURIComponent(name)},body:bin});let j={};try{j=await r.json()}catch(e){}return[r.status,j.contentType||j.error||'']},[name,body.toString('base64'),type])}finally{await pg.waitForTimeout(60);quiet=false}};
 r=await up('x.svg',Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),'image/svg+xml');ok(r[0]===415,'E SVG refused ('+r[0]+')');
 r=await up('photo.png',Buffer.from('<html><script>alert(1)</script></html>'),'image/png');ok(r[0]===415,'E content is checked, not the declared type or name ('+r[0]+')');
 r=await up('كشف.xlsx',Buffer.from('PK\u0003\u0004 not really a workbook'),'application/octet-stream');ok(r[0]===200&&r[1]==='application/octet-stream','E Office files are accepted as downloads');
 r=await up('contract.pdf',Buffer.from('%PDF-1.4\n%test'),'application/pdf');ok(r[0]===200&&r[1]==='application/pdf','E PDF accepted');
 r=await up('huge.pdf',Buffer.concat([Buffer.from('%PDF-1.4\n'),Buffer.alloc(8*1024*1024+10)]),'application/pdf');ok(r[0]===413,'E files above 8 MB refused ('+r[0]+')');
 r=await put('_file','x',{b64:'AAAA'});ok(r[0]===404,'E stored files cannot be written through the data API');
 const dataKeys=Object.keys(await mine());ok(!dataKeys.includes('_file')&&!JSON.stringify(await ST()).includes('"b64"'),'E file contents never travel with the data set');
 const anon=await b.newContext();const pn=await anon.newPage();const resp=await pn.goto(U.replace(/\/$/,'')+href);ok(resp.status()===401,'E a file link does not open without signing in ('+resp.status()+')');await anon.close();

 // ---- F. the screen path for issue + receipt, and a transfer between two sites
 await as('store','home');await click(`[data-act="fulfillMreq"][data-id="${mr.id}"]`);ok(await pg.inputValue('#sheet [data-k="q.0"]')==='1000','F form offers only the remaining 1,000 cables');await btn('تنفيذ');
 await pg.waitForTimeout(2500);
 s=await ST();const isO=Object.values(s.issues).find(i=>i.mreq===mr.id&&i.status==='sent');ok(!!isO&&bal(s,'MAIN','ic6')===4500&&bal(s,'P:'+D,'ic6')===4500,'F the issue note waits for the site: nothing left the warehouse yet (main '+bal(s,'MAIN','ic6')+', site '+bal(s,'P:'+D,'ic6')+')');
 if(isO){r=await put('issues',isO.id,{...isO,status:'received',receivedBy:who.store.id,receivedAt:new Date().toISOString()});ok(r[0]===403,'F the storekeeper cannot close his own issue note as received ('+r[0]+')');
  r=await put('moves','mv-'+isO.id+'-0',{id:'mv-'+isO.id+'-0',itemId:isO.lines[0].itemId,qty:isO.lines[0].qty,from:'MAIN',to:'P:'+D,kind:'issue',ref:isO.code,cost:1,at:new Date().toISOString()});ok(r[0]===403,'F nor record the stock movement of the issue himself ('+r[0]+')')}
 await as('eng1','home');await pg.evaluate(()=>{const x=[...document.querySelectorAll('[data-act="confirmIssue"]')].find(e=>e.offsetParent!==null);x.click();x.click()});await pg.waitForTimeout(2500);
 s=await ST();ok(bal(s,'P:'+D,'ic6')===5500&&bal(s,'MAIN','ic6')===3500&&Object.values(s.issues).filter(i=>i.mreq===mr.id).every(i=>i.status==='received')&&['done','issued'].includes(s.mreqs[mr.id].status),'F double click on «confirm receipt» moves the stock once (site '+bal(s,'P:'+D,'ic6')+', main '+bal(s,'MAIN','ic6')+', request '+s.mreqs[mr.id].status+')');
 await as('store','stock');await click('[data-act="newTransfer"]');await pg.selectOption('#sheet [data-k="from"]','P:'+D);await pg.waitForTimeout(250);await pg.selectOption('#sheet [data-k="to"]',Q);await pg.waitForTimeout(250);
 await pg.fill('#sheet [data-k="q.ipnl"]','200');await btn('إصدار إذن التحويل');ok((await shErr()).includes('أكبر من المتاح'),'F only unconsumed site stock can be transferred');
 await pg.fill('#sheet [data-k="q.ipnl"]','100');await btn('إصدار إذن التحويل');
 await as('eng2','home');ok(await has('[data-act="confirmIssue"]'),'F receiving engineer gets the transfer to confirm');await click('[data-act="confirmIssue"]');await pg.waitForTimeout(1200);
 s=await ST();ok(bal(s,'P:'+D,'ipnl')===1130&&bal(s,'P:'+Q,'ipnl')===100,'F transfer between two sites confirmed by the receiving engineer (source 1,130 / destination 100)');
 const mine2=await mine();ok(Object.values(mine2.moves||{}).some(m=>m.to==='P:'+Q&&m.from==='P:'+D)&&!mine2.projects[D],'F the receiving engineer sees the received stock without seeing the other project');
 ok(Object.values(s.items).every(i=>bal(s,'MAIN',i.id)>=0&&bal(s,'P:'+D,i.id)>=0&&bal(s,'P:'+Q,i.id)>=0),'F no negative balance anywhere after all the attempts');

 // ---- G. templates, receipts and reports
 await as('pgm','settings');await click('[data-act="settab"][data-k="templates"]');await click('[data-act="saveTemplate"]:not([data-id])');await pg.selectOption('#sheet [data-k="src"]',D);await pg.fill('#sheet [data-k="name"]','نموذج من مشروع البئر');await btn('حفظ النموذج');
 s=await ST();ok(Object.values(s.templates).some(t=>t.name==='نموذج من مشروع البئر'&&t.res.length===s.projects[D].budget.res.length),'G template saved from a stored project');
 await as('store','home');r=await put('templates','tx',{name:'x',boq:[],res:[]});ok(r[0]===403,'G a store keeper cannot create templates');
 await as('finance','finance');await click('[data-act="ftab"][data-k="receipts"]');const rc=await pg.locator('#receipts tbody tr').count();ok(rc===2,'G receipts tab lists the two collections ('+rc+')');
 await click('#receipts [data-act="doc"][data-k="receipt"]');await pg.locator('#sheet .pdf-pages img').first().waitFor({timeout:20000});
 {const [d1]=await Promise.all([pg.waitForEvent('download',{timeout:20000}),pg.locator('#sheet footer button',{hasText:'تنزيل PDF'}).click()]);const f=await d1.path();ok(d1.suggestedFilename().startsWith('إيصال-تحصيل')&&d1.suggestedFilename().endsWith('.pdf')&&fs.readFileSync(f).subarray(0,5).toString()==='%PDF-','G collection receipt downloads as PDF: '+d1.suggestedFilename())}
 await closeSheet();
 await click('[data-act="ftab"][data-k="supp"]');await click('[data-act="reqSupPay"]');await btn('رفع');await as('gm','home');await click('[data-act="reviewSupPay"]');await btn('اعتماد');
 await as('finance','home');await click('[data-act="execSupPay"]');await pg.fill('#sheet [data-k="ref"]','TRF-SUP-15');await btn('تسجيل');
 await as('finance','finance');await click('[data-act="ftab"][data-k="spay"]');await click('[data-act="doc"][data-k="payVoucher"]');await pg.locator('#sheet .pdf-pages img').first().waitFor({timeout:20000});
 {const [d2]=await Promise.all([pg.waitForEvent('download',{timeout:20000}),pg.locator('#sheet footer button',{hasText:'تنزيل PDF'}).click()]);ok(d2.suggestedFilename().startsWith('إيصال-سداد')&&fs.statSync(await d2.path()).size>3000,'G supplier payment voucher downloads as PDF: '+d2.suggestedFilename())}
 await closeSheet();
 await as('gm','reports');ok(await pg.locator('#repProjects tbody tr').count()===2,'G projects report on the server lists both running projects');
 {const [d3]=await Promise.all([pg.waitForEvent('download',{timeout:20000}),pg.locator('[data-act="exp"][data-k="repProjects"]').click()]);ok(d3.suggestedFilename().endsWith('.xlsx')&&fs.statSync(await d3.path()).size>1500,'G projects report downloads as Excel: '+d3.suggestedFilename())}
 await click('[data-act="rtab"][data-k="lines"]');await pg.selectOption('#flt-reports-project',D);await pg.waitForTimeout(400);ok(await pg.locator('#repLines tr.grp').count()>=3,'G estimated vs actual per line on the server');
 await pg.selectOption('#flt-reports-project',Q);await pg.waitForTimeout(400);const actQ=Number((await pg.locator('.kpi .v').nth(1).innerText()).replace(/[^\d]/g,''));
 ok(actQ>=100*300,'G materials transferred to the second project count in its actual cost ('+actQ+')');await pg.selectOption('#flt-reports-project',D);await pg.waitForTimeout(300);
 {const [d4]=await Promise.all([pg.waitForEvent('download',{timeout:20000}),pg.locator('[data-act="exp"][data-k="repLines"]').click()]);ok(d4.suggestedFilename().endsWith('.xlsx'),'G cost lines download as Excel: '+d4.suggestedFilename())}
 await as('eng1','reports');ok(await pg.locator('.state h1').count()===1,'G reports refused to roles without money access');

 ok(!errs.length,'no page errors or unexpected refusals '+errs.join(' ; '));
 await b.close();try{srv.kill()}catch(e){}console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})();
