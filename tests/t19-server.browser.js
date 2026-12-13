// SERVER MODE (real PostgreSQL + server rules): e-mail notifications through Resend.
//  - a task that appears for another user because of an action is e-mailed to that user, once;
//  - the server owns the addresses: never the sender, never unknown ids or free addresses; text is escaped;
//  - the client's answer on an approval link is e-mailed to whoever sent the link;
//  - off without RESEND_API_KEY; trial mode (MAIL_TEST_TO); errors from Resend shown to the administrator.
// The Resend API is replaced by a local stand-in, so no message is really sent.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t19-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
const PORT=Number(process.env.TEST_SERVER_PORT||5035);const U=`http://127.0.0.1:${PORT}/`;const OWNER=require('crypto').randomBytes(32).toString('hex');const fs=require('fs');
// a stand-in for the Resend API: records what the server sends (no message leaves this machine)
const KEY='re_test_'+require('crypto').randomBytes(8).toString('hex');const MOCK={box:[],fail:null};
MOCK.srv=require('http').createServer((q,a)=>{let d='';q.on('data',c=>d+=c);q.on('end',()=>{let body={};try{body=JSON.parse(d)}catch(e){}if(MOCK.fail){a.writeHead(MOCK.fail.status,{'content-type':'application/json'});return a.end(JSON.stringify(MOCK.fail.body))}MOCK.box.push({auth:q.headers.authorization,idem:q.headers['idempotency-key']||'',body});a.writeHead(200,{'content-type':'application/json'});a.end(JSON.stringify({id:'mock-'+MOCK.box.length}))})}).listen(PORT+500,'127.0.0.1');
Object.assign(process.env,{RESEND_API_KEY:KEY,RESEND_API_URL:`http://127.0.0.1:${PORT+500}/emails`,MAIL_FROM:'',MAIL_TEST_TO:'',APP_URL:''});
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

 const inbox=()=>MOCK.box;const waitMail=async(n,ms=7000)=>{const t0=Date.now();while(MOCK.box.length<n&&Date.now()-t0<ms)await new Promise(r=>setTimeout(r,150));return MOCK.box.length>=n};
 const post=async(path,body)=>{quiet=true;try{return await pg.evaluate(async([path,body])=>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});let j={};try{j=await r.json()}catch(e){}return[r.status,j]},[path,body])}finally{await pg.waitForTimeout(60);quiet=false}};
 const getJ=async path=>pg.evaluate(p=>fetch(p).then(async r=>[r.status,await r.json().catch(()=>({}))]),path);
 const MAILS={admin:'gm@npi-test.example',pgm:'pgm@npi-test.example',finance:'fin@npi-test.example',store:'store@npi-test.example'};

 // ---- A. set-up: addresses live in the user accounts; the key never reaches the browser
 await as('gm','admin');s=await ST();
 ok(await pg.locator('#mailCard').count()===1&&(await pg.locator('#mailCard').innerText()).includes('مفعّل')&&await pg.locator('#mailNo').count()===1,'A the administrator sees that e-mail is on and who has no address yet');
 let stt=[];for(const [u,e] of Object.entries(MAILS)){const m=who[u];stt.push((await put('team',m.id,{...s.team[m.id],email:e}))[0])}ok(stt.every(x=>x===200),'A addresses are saved on the user accounts ('+stt.join(',')+')');
 r=await getJ('/api/mail/status');ok(r[0]===200&&r[1].enabled===true&&r[1].from.includes('onboarding@resend.dev')&&r[1].trial===true&&!JSON.stringify(r[1]).includes(KEY),'A status for the administrator: on, sender shown, trial sender flagged, no key');
 const page=await pg.content();ok(!page.includes(KEY),'A the key is not in the page');
 r=await post('/api/mail/test',{});ok(r[0]===200&&r[1].ok===true&&r[1].to===MAILS.admin&&await waitMail(1),'A the test message goes to the administrator\'s own address');
 let m=inbox()[0];ok(m.auth==='Bearer '+KEY&&m.body.from==='NPI <onboarding@resend.dev>'&&m.body.to.length===1&&m.body.to[0]===MAILS.admin&&m.body.subject.includes('رسالة تجريبية')&&m.body.html.includes('dir="rtl"')&&m.body.text.length>20,'A the request to Resend carries the key in the header, the sender, one recipient, HTML and text');

 // ---- B. an action that creates a task for someone else e-mails that person
 let n0=inbox().length;
 await as('finance','purchasing');r=await getJ('/api/mail/status');ok(r[1].enabled===true&&r[1].testTo===undefined&&r[1].lastError===undefined&&r[1].sent===undefined&&!JSON.stringify(r[1]).includes(KEY),'B other users learn that e-mail is on and the sender, not the service details');
 await click('[data-act="reviewPR"][data-id="pr004t"]');await pg.fill('#sheet [data-k="terms.adv"]','0');await btn('موافقة وتحويل');
 ok(await waitMail(n0+1),'B finance passes a purchase request on: a message is sent');m=inbox().slice(n0).find(x=>x.body.to[0]===MAILS.admin);
 ok(m&&m.body.subject.includes('اعتماد نهائي لطلب شراء')&&m.body.html.includes('فتح في النظام')&&m.body.html.includes(`http://127.0.0.1:${PORT}/#home`)&&m.body.html.includes('الإجراء من:')&&m.body.text.includes('اعتماد نهائي'),'B the general manager is told which request waits for him, with a link ('+(m&&m.body.subject)+')');
 ok(!inbox().slice(n0).some(x=>x.body.to[0]===MAILS.finance),'B nobody is written to about his own action');
 await pg.waitForTimeout(1800);const n1=inbox().length;
 await as('pgm','home');await click('#myTasks [data-act="reviewMreq"][data-id="mr004e"]');await btn('اعتماد');ok(await waitMail(n1+1),'B the projects manager approves a material request: a message is sent');
 m=inbox().slice(n1).find(x=>x.body.to[0]===MAILS.store);ok(m&&m.body.html.includes('MR-')&&m.body.html.includes(seed.projects.pdemo4.name.slice(0,12)),'B the storekeeper is told to prepare the materials, with the project name ('+(m&&m.body.subject)+')');
 ok(!inbox().slice(n1).some(x=>x.body.to[0]===MAILS.pgm),'B the approver himself gets nothing');
 await as('gm','home');await pg.waitForTimeout(2500);const n2=inbox().length;await pg.reload();await pg.waitForTimeout(2500);ok(inbox().length===n2,'B reloading or browsing sends nothing');

 // ---- C. the server decides who is written to
 const it={to:who.pgm.id,key:'test|k1',pj:'مشروع <b>تجربة</b>',title:'عنوان <script>alert(1)</script>',sub:'تفاصيل',go:'project-pdemo4'};
 r=await post('/api/notify',{items:[it]});ok(r[0]===200&&r[1].sent===1&&await waitMail(n2+1),'C a reported task is sent once');
 m=inbox()[inbox().length-1];ok(m.body.to[0]===MAILS.pgm&&!m.body.html.includes('<script>')&&m.body.html.includes('&lt;script&gt;')&&m.body.html.includes('/#project-pdemo4'),'C text is escaped and the link opens the project');
 r=await post('/api/notify',{items:[it]});ok(r[1].sent===0,'C the same task is not sent twice');
 const n3=inbox().length;r=await post('/api/notify',{items:[{...it,key:'k2',to:who.admin.id},{...it,key:'k3',to:'nobody'},{...it,key:'k4',to:who.eng1.id},{...it,key:'k5',to:'someone@evil.example'},{...it,key:'k6',go:'javascript:alert(1)'}]});await pg.waitForTimeout(700);
 ok(r[1].sent===1&&inbox().length===n3+1&&inbox()[n3].body.to[0]===MAILS.pgm&&inbox()[n3].body.html.includes('/#home')&&!inbox()[n3].body.html.includes('javascript:'),'C not to the sender, not to unknown ids or free addresses, not to a user without an address; a bad link falls back to the home page');
 r=(await ctxP.request.post(U+'api/notify',{data:{items:[it]}})).status();ok(r===401,'C a visitor without a session cannot send ('+r+')');
 await as('eng1','home');r=await post('/api/mail/test',{});ok(r[0]===403,'C only the administrator can send the test message ('+r[0]+')');

 // ---- D. the client's answer reaches whoever sent the link
 await as('gm','project-'+D);await tab('contract');await click('#clientContract [data-act="clientLink"]');await pg.waitForTimeout(700);s=await ST();const ap=Object.entries(s.approvals||{}).map(([id,a])=>({...a,id})).find(a=>a.kind==='contract');await closeSheet();
 const n4=inbox().length;r=await(await ctxP.request.post(U+'c/'+ap.id,{form:{decision:'review',name:'ممثل العميل',note:'نرجو تعديل جدول الدفعات'}})).text();ok(r.includes('ممثل العميل')&&await waitMail(n4+1),'D the client answers the approval link: a message is sent');
 m=inbox().slice(n4).find(x=>x.body.to[0]===MAILS.admin);ok(m&&m.body.subject.includes('رد العميل')&&m.body.subject.includes('طلب مراجعة')&&m.body.html.includes('نرجو تعديل جدول الدفعات')&&m.body.html.includes('/#project-'+D),'D it names the answer, the note and the project');

 // ---- E. Resend refuses a message: the administrator sees why, nothing breaks
 MOCK.fail={status:403,body:{statusCode:403,name:'validation_error',message:'You can only send testing emails to your own email address'}};
 await as('gm','admin');r=await post('/api/mail/test',{});ok(r[0]===200&&r[1].ok===false&&r[1].error.includes('testing emails'),'E a refusal from Resend is reported to the administrator');MOCK.fail=null;
 await pg.reload();await pg.waitForTimeout(900);ok(await pg.locator('#mailErr').count()===1&&(await pg.locator('#mailErr').innerText()).includes('testing emails'),'E the last error is shown on the administration page');

 // ---- F. other configurations on the same database
 const other=async(port,env)=>{const p=require('child_process').spawn(process.execPath,[require('path').join(__dirname,'..','server.js')],{env:{...process.env,PORT:String(port),DATABASE_URL:DB,BOOTSTRAP_OWNER_TOKEN:OWNER,REPLIT_DOMAINS:'',...env},stdio:['ignore','pipe','pipe']});let out='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>out+=d);process.on('exit',()=>{try{p.kill()}catch(e){}});for(let i=0;i<80&&!out.includes('listening');i++)await new Promise(r=>setTimeout(r,100));
  const c=await b.newContext();const base=`http://127.0.0.1:${port}/`;const lg=await c.request.post(base+'api/auth/login',{data:{username:'admin',password:'Owner@2026x'},headers:{Origin:base.slice(0,-1)}});return{p,c,base,login:lg.status(),H:{Origin:base.slice(0,-1)}}};
 const n5=inbox().length;
 let o=await other(PORT+20,{RESEND_API_KEY:''});r=await(await o.c.request.get(o.base+'api/mail/status')).json();const r2=await(await o.c.request.post(o.base+'api/notify',{data:{items:[{...it,key:'k9'}]},headers:o.H})).json();const r3=await(await o.c.request.post(o.base+'api/mail/test',{data:{},headers:o.H})).json();
 ok(o.login===200&&r.enabled===false&&r2.enabled===false&&r2.sent===0&&r3.ok===false&&inbox().length===n5,'F without the key everything stays off and nothing is sent');try{o.p.kill()}catch(e){}
 o=await other(PORT+21,{MAIL_TEST_TO:'trial@npi-test.example',MAIL_FROM:'NPI <notifications@mail.npi-test.example>',APP_URL:'https://crm.npi-test.example/'});r=await(await o.c.request.post(o.base+'api/mail/test',{data:{},headers:o.H})).json();await waitMail(n5+1);m=inbox()[inbox().length-1];
 ok(r.ok===true&&r.to==='trial@npi-test.example'&&m.body.to[0]==='trial@npi-test.example'&&m.body.subject.startsWith('[إلى: '+MAILS.admin+']')&&m.body.from==='NPI <notifications@mail.npi-test.example>'&&m.body.html.includes('https://crm.npi-test.example/#home'),'F trial mode: every message goes to the trial address, names the real recipient, uses the configured sender and address');try{o.p.kill()}catch(e){}

 if(process.env.MAIL_DUMP)fs.writeFileSync(process.env.MAIL_DUMP,JSON.stringify(MOCK.box));
 ok(!errs.length,'no page errors '+errs.slice(0,4).join(' || '));
 await b.close();try{srv.kill()}catch(e){}MOCK.srv.close();console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})().catch(e=>{console.error(e);process.exit(1)});
