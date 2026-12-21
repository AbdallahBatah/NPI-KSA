// SERVER MODE (real PostgreSQL + server rules): import of running projects with their history.
//  - an administrator loads a bundle: projects arrive in execution with budget, vouchers, executed quantities and stock;
//  - the same bundle loaded again changes nothing; a record that was not imported is never overwritten;
//  - other roles cannot import; an import can be withdrawn until something is entered on its projects.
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
 const T='imp-test';
 const P1=(k,of,sub,extra={})=>({key:k,src:'9',sub,of,name:of>1?`عقد تجريبي — مشروع ${sub} من ${of}`:'مشروع مستورد مفرد',client:'c001',clientName:'عميل الاستيراد',date:'2026-03-10',value:500000,gname:of>1?'عقد تجريبي':'',
   res:[{id:'r01',cat:'material',name:'الواح الطاقه الشمسيه',unit:'عدد',qty:100,cost:300,inQuote:true,item:'MAT-PNL-650'},{id:'r02',cat:'labor',name:'تركيب الالواح',unit:'عدد',qty:100,cost:25,inQuote:true,boqId:'direct',code:'2015'},{id:'r03',cat:'indirect',name:'مصرفات تقديريه',unit:'عدد',qty:1,cost:5000,inQuote:true,boqId:'direct',code:'4002'}],
   boq:[{id:'wpanels',code:'panels',name:'تركيب الألواح',unit:'لوح',qty:100,share:35}],...extra});
 const BUNDLE={format:'npi-active-import',version:1,tag:T,title:'ملف تجريبي',engineerHint:'ياسر',clients:[{key:'c001',name:'عميل الاستيراد'}],
  items:[{code:'MAT-PNL-650',name:'لوح شمسي 650',unit:'عدد'},{code:'MAT-NEW-01',name:'صنف جديد من الملف',unit:'عدد'}],
  projects:[P1('it-p1',1,1),P1('it-p2a',2,1),P1('it-p2b',2,2)],
  costs:[{key:'it-x0001',project:'it-p1',resId:'r03',lineCode:'4002',lineName:'مصرفات تقديريه',cat:'indirect',date:'2026-04-01',amount:1500.5,desc:'مصروف مستورد'},{key:'it-x0002',project:'it-p1',resId:'r02',lineCode:'2015',lineName:'تركيب الالواح',cat:'labor',date:'2026-04-02',amount:-200,desc:'رد قيد'},{key:'it-x0003',project:'it-p2a',resId:'r03',lineCode:'4002',lineName:'مصرفات تقديريه',cat:'indirect',date:'2026-04-03',amount:700,desc:'حصة'}],
  dlogs:[{key:'it-d0001',project:'it-p1',date:'2026-04-05',entries:[{boqId:'wpanels',qty:40}]}],
  moves:[{key:'it-mo1',item:'MAT-NEW-01',qty:5,from:'SUP',to:'MAIN',kind:'open',ref:'رصيد افتتاحي',cost:10,at:'2025-12-31T08:00:00.000Z'},{key:'it-mb1',item:'MAT-PNL-650',qty:1000,from:'SUP',to:'MAIN',kind:'grn',ref:'مشتريات',cost:310,at:'2026-03-01T08:00:00.000Z'},
   {key:'it-mi1',item:'MAT-PNL-650',qty:100,from:'MAIN',to:'P:it-p1',kind:'issue',ref:'صرف',cost:310,at:'2026-03-20T08:00:00.000Z'}]};
 const pick=async obj=>{await pg.setInputFiles('#impFile',{name:'bundle.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(obj))});await pg.waitForTimeout(700)};
 const openImport=async un=>{await as(un,'settings');await click('[data-act="settab"][data-k="data"]')};
 const post=async(path,body)=>{quiet=true;try{return await pg.evaluate(async([path,body])=>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});let j={};try{j=await r.json()}catch(e){}return[r.status,j.error||'',j]},[path,body])}finally{await pg.waitForTimeout(60);quiet=false}};
 s=await ST();const main0=bal(s,'MAIN','ipnl'),nProj0=Object.keys(s.projects).length,nCli0=Object.keys(s.clients||{}).length,nItems0=Object.keys(s.items).length;

 // ---- A. who may import
 await as('store','settings');ok(!(await has('#impCard')),'A the storekeeper has no import card');
 r=await post('/api/import/bundle',{tag:T,records:{projects:{}}});ok(r[0]===403,'A and the server refuses his import ('+r[0]+')');
 await as('finance','home');r=await post('/api/import/bundle',{tag:T,records:{projects:{}}});ok(r[0]===403,'A finance cannot import running projects ('+r[0]+')');
 // ---- B. the administrator loads the bundle through the screen
 await openImport('gm');ok(await has('#impCard'),'B the general manager sees «استيراد مشاريع جارية»');
 await pick({format:'something-else'});ok((await pg.locator('#toast').innerText()).includes('ليس ملف استيراد'),'B another file is refused');
 await pick(BUNDLE);ok(await sheetOpen()&&(await pg.locator('#sheet').innerText()).includes('3')&&(await pg.locator('#impSum').innerText()).includes('1,500,000'),'B the review sheet shows the projects and the contracts total');
 ok(await pg.inputValue('#sheet [data-k="eng"]')===who.eng1.id,'B the engineer named in the file is preselected');
 await btn('استيراد 3 مشروع');await pg.waitForTimeout(3500);await pg.locator('.dash-h h1, .content').first().waitFor({timeout:20000});
 s=await ST();const p1=s.projects['it-p1'],pa2=s.projects['it-p2a'],pb2=s.projects['it-p2b'];
 ok(p1&&p1.stage==='execution'&&p1.imp===T&&p1.setup.engineerId===who.eng1.id&&p1.budget.status==='approved'&&p1.budget.res.length===3&&p1.budget.res[0].itemId==='ipnl','B the project arrives in execution with its budget, engineer and the existing item');
 ok(/^NPI-\d{4}-\d{3}$/.test(p1.code)&&new Set([p1.code,pa2.code,pb2.code]).size===3&&!Object.values(s.projects).some(p=>p.id!=='it-p1'&&p.code===p1.code),'B each project takes a new number ('+[p1.code,pa2.code,pb2.code].join(', ')+')');
 ok(pa2.gid&&pa2.gid===pb2.gid&&pa2.gno===pb2.gno&&!p1.gid,'B the projects of one contract share its group ('+pa2.gno+')');
 ok(Object.keys(s.projects).length===nProj0+3&&Object.keys(s.clients).length===nCli0+1&&Object.keys(s.items).length===nItems0+1,'B one new client and one new item; the known item is reused');
 ok(s.costs['it-x0001'].amount===1500.5&&s.costs['it-x0002'].amount===-200&&s.costs['it-x0001'].imp===T&&s.dlogs['it-d0001'].entries[0].qty===40,'B vouchers and executed quantities are stored');
 ok(bal(s,'MAIN','ipnl')===main0+900&&bal(s,'P:it-p1','ipnl')===100,'B purchases enter the warehouse and issues reach the site ('+bal(s,'MAIN','ipnl')+' / '+bal(s,'P:it-p1','ipnl')+')');
 await as('gm','project-it-p1');const txt=await pg.locator('.content').innerText();ok(txt.includes('مشروع مستورد مفرد')&&txt.includes('40'),'B the project page opens and shows 40% progress');
 await tab('materials');ok((await pg.locator('.content').innerText()).includes('100'),'B its materials tab shows the issued panels');
 await as('eng1','home');s=await mine();ok(!!s.projects['it-p1']&&!!s.projects['it-p2b'],'B the assigned engineer sees the imported projects');
 await as('eng2','home');s=await mine();ok(!s.projects['it-p1'],'B another engineer does not');
 // ---- C. loading the same bundle again adds nothing; foreign records are safe
 await openImport('gm');await pick(BUNDLE);ok((await pg.locator('#sheet').innerText()).includes('سبق استيرادها'),'C the sheet says the projects were imported before');
 await btn('استيراد 3 مشروع');await pg.waitForTimeout(3500);await pg.locator('.dash-h h1, .content').first().waitFor({timeout:20000});
 s=await ST();ok(Object.keys(s.projects).length===nProj0+3&&s.projects['it-p1'].code===p1.code&&bal(s,'MAIN','ipnl')===main0+900&&Object.keys(s.costs).filter(k=>k.startsWith('it-')).length===3,'C nothing is duplicated and the numbers stay');
 r=await post('/api/import/bundle',{tag:T,records:{projects:{[D]:{...s.projects['it-p1'],name:'استبدال'}}}});ok(r[0]===409,'C a project that was not imported cannot be overwritten ('+r[0]+')');
 r=await post('/api/import/bundle',{tag:T,records:{costs:{zz1:{project:'no-such',amount:5,date:'2026-01-01'}}}});ok(r[0]===400,'C a voucher on an unknown project is refused ('+r[0]+')');
 r=await post('/api/import/bundle',{tag:T,records:{team:{u9:{name:'x'}}}});ok(r[0]===400,'C other collections cannot be imported ('+r[0]+')');
 s=await ST();ok(s.projects[D].name!=='استبدال'&&!s.costs.zz1,'C and nothing of the refused bundles was written');
 // ---- D. withdrawing the import
 await as('eng1','project-it-p1');r=await put('dlogs','after1',{project:'it-p1',kind:'work',date:now().slice(0,10),entries:[{boqId:'wpanels',qty:1}],notes:'',obstacles:'',photos:[],by:who.eng1.id,at:now()});ok(r[0]===200,'D the engineer records work on an imported project ('+r[0]+' '+r[1]+')');
 await as('gm','home');r=await post('/api/import/undo',{tag:T});ok(r[0]===409,'D the import cannot be withdrawn once work was entered on it ('+r[0]+')');
 quiet=true;r=await pg.evaluate(()=>fetch('/api/data/dlogs/after1',{method:'DELETE'}).then(x=>x.status));quiet=false;
 if(r!==200){const {Client}=require('pg');const c=new Client({connectionString:DB});await c.connect();await c.query("DELETE FROM npi_records WHERE collection='dlogs' AND id='after1'");await c.end()}
 await as('store','home');r=await post('/api/import/undo',{tag:T});ok(r[0]===403,'D the storekeeper cannot withdraw it ('+r[0]+')');
 await openImport('gm');ok(await has('[data-act="impUndo"][data-tag="imp-test"]'),'D the card offers to withdraw the import');
 await click('[data-act="impUndo"][data-tag="imp-test"]');await btn('حذف ما استُورد');ok((await shErr()).includes('أكّد'),'D the deletion asks for an explicit confirmation');
 await pg.locator('#sheet [data-k="ok"]').check();await btn('حذف ما استُورد');await pg.waitForTimeout(3500);await pg.locator('.dash-h h1, .content').first().waitFor({timeout:20000});
 s=await ST();ok(Object.keys(s.projects).length===nProj0&&!Object.keys(s.costs).some(k=>k.startsWith('it-'))&&!Object.keys(s.dlogs).some(k=>k.startsWith('it-'))&&bal(s,'MAIN','ipnl')===main0,'D the projects, vouchers, quantities and stock of the import are gone; the rest is untouched');

 // ---- E. trial movements entered before an import are cleared: only what belongs to no living project
 {const {Client}=require('pg');const c=new Client({connectionString:DB});await c.connect();
  const ins=(col,id,data)=>c.query("INSERT INTO npi_records(collection,id,data) VALUES($1,$2,$3::jsonb)",[col,id,JSON.stringify(data)]);
  await ins('moves','tr-m1',{itemId:'ipnl',qty:500,from:'SUP',to:'MAIN',kind:'grn',ref:'GRN-TRIAL',cost:300,at:'2026-01-10T08:00:00.000Z'});
  await ins('moves','tr-m2',{itemId:'ipnl',qty:40,from:'MAIN',to:'P:gone-trial',kind:'issue',ref:'IS-TRIAL',cost:300,at:'2026-01-11T08:00:00.000Z'});
  await ins('moves','tr-m3',{itemId:'ipnl',qty:40,from:'P:gone-trial',to:'MAIN',kind:'return',ref:'حذف مشروع',cost:300,at:'2026-01-12T08:00:00.000Z'});
  await ins('grns','tr-g1',{code:'GRN-TRIAL',place:'MAIN',status:'invoiced',lines:[{itemId:'ipnl',qty:500}],invoice:{total:150000},at:'2026-01-10T08:00:00.000Z'});
  await ins('spay','tr-s1',{amount:1000,supplierId:'s1',at:'2026-01-15T08:00:00.000Z'});await ins('cpay','tr-c1',{code:'OA-TRIAL',amount:500,at:'2026-01-16T08:00:00.000Z'});await c.end()}
 await openImport('gm');await pick(BUNDLE);await btn('استيراد 3 مشروع');await pg.waitForTimeout(3500);await pg.locator('.dash-h h1, .content').first().waitFor({timeout:20000});
 s=await ST();const sitesBefore=Object.values(s.moves).filter(m=>!m.imp&&[m.from,m.to].some(x=>String(x).startsWith('P:')&&s.projects[String(x).slice(2)])).length,balT=bal(s,'MAIN','ipnl');
 ok(!!s.moves['tr-m1']&&!!s.grns['tr-g1'],'E trial movements are in the way before the clean-up');
 await as('store','home');r=await post('/api/import/clear-older',{tag:T,dry:true});ok(r[0]===403,'E the storekeeper cannot clear them ('+r[0]+')');
 await as('gm','home');r=await post('/api/import/clear-older',{tag:'no-such-tag',dry:true});ok(r[0]===404,'E an unknown import is refused ('+r[0]+')');
 r=await post('/api/import/clear-older',{tag:T,dry:true});const dryCounts=r[2].counts||{};s=await ST();
 ok(r[0]===200&&r[2].dry===true&&dryCounts.moves>=3&&dryCounts.grns>=1&&dryCounts.spay>=1&&dryCounts.cpay>=1&&!!s.moves['tr-m1'],'E a dry run counts them and deletes nothing ('+JSON.stringify(dryCounts)+', kept '+JSON.stringify(r[2].kept)+')');
 r=await post('/api/import/clear-older',{tag:T});s=await ST();
 ok(r[0]===200&&JSON.stringify(r[2].counts)===JSON.stringify(dryCounts)&&!s.moves['tr-m1']&&!s.moves['tr-m2']&&!s.moves['tr-m3']&&!s.grns['tr-g1']&&!(s.spay||{})['tr-s1']&&!(s.cpay||{})['tr-c1'],'E the run removes exactly what the dry run counted');
 ok(!!s.moves['it-mb1']&&!!s.moves['it-mi1']&&!!s.costs['it-x0001']&&Object.values(s.moves).filter(m=>!m.imp&&[m.from,m.to].some(x=>String(x).startsWith('P:')&&s.projects[String(x).slice(2)])).length===sitesBefore&&!!s.projects[D],'E imported records and everything on living projects stay');
 ok(!Object.values(s.moves).some(m=>!m.imp&&m.at<r[2].cutoff&&![m.from,m.to].some(x=>String(x).startsWith('P:')&&s.projects[String(x).slice(2)])),'E no unlinked trial movement is left before the import');
 r=await post('/api/import/clear-older',{tag:T});ok(r[0]===200&&r[2].total===0,'E a second run finds nothing more ('+r[2].total+')');

 ok(!errs.length,'no page errors '+errs.slice(0,4).join(' || '));
 await b.close();try{srv.kill()}catch(e){}console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})().catch(e=>{console.error(e);process.exit(1)});
