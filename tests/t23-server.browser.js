// SERVER MODE (real PostgreSQL + server rules): reversals and returns for the accountant.
//  - a reversal is a mirrored entry (never a deletion or an edit) and needs the permission "fin.reverse";
//  - the server refuses reversing more than the original, a reversal without a reason, one that does not match
//    its original, and any change to a stored reversal;
//  - sales return: quantities back to the main warehouse, one movement per returned line;
//  - purchase return: quantities leave the place that received them; debit note or replacement.
// Needs TEST_DATABASE_URL (empty database with db/schema.sql applied).
const {chromium}=require('./support/browser');
const DB=process.env.TEST_DATABASE_URL;if(!DB){console.log('SKIP t23-server.browser.js: set TEST_DATABASE_URL to an empty database with db/schema.sql applied');process.exit(0)}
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

 const day=iso(0);const at=now();const fin=who.finance.id,store=who.store.id;let r2s;
 const fill=async(k,v)=>{await pg.fill(`#sheet [data-k="${k}"]`,String(v));await pg.waitForTimeout(120)};
 const ftab=async k=>click(`[data-act="ftab"][data-k="${k}"]`);
 const npi=(fn,...a)=>pg.evaluate(([fn,a])=>{const f=new Function('n','a','return ('+fn+')(n,...a)');return f(window.__npi,a)},[fn,a]);
 const mainBal=(d,id)=>bal(d,'MAIN',id);

 // ---- A. preparing: a paid supplier payment, a collected material sale, an order received on the project site
 await as('admin','home');s=await ST();const ignd=s.items.ignd,inv75=s.items.iinv75;
 r=await put('prs','po2',{id:'po2',code:'PR-2026-009',poNo:'PO-2026-009',project:D,place:'P:'+D,supplierId:'safkar',currency:'SAR',rate:1,vat:true,lines:[{itemId:'iinv75',name:inv75.name,unit:'',qty:4,price:5800}],status:'received',received:{iinv75:4},by:store,at,gmAt:at});
 const r1=await put('grns','g2',{id:'g2',code:'GRN-2026-002',poId:'po2',supplierId:'safkar',place:'P:'+D,project:D,date:day,dn:'77',lines:[{itemId:'iinv75',qty:4,damaged:0,price:5800}],notes:'',status:'fin',by:store,at});
 const r2=await put('moves','mvg2',{id:'mvg2',itemId:'iinv75',qty:4,from:'SUP',to:'P:'+D,kind:'site',ref:'GRN-2026-002',cost:5800,at});
 ok(r[0]===200&&r1[0]===200&&r2[0]===200,`A an order received on the project site is stored (${r[0]} ${r1[0]} ${r2[0]})`);
 await as('store','home');const sale0={id:'s1',code:'SO-2026-001',status:'fin',buyer:{name:'مؤسسة الاختبار التجارية',country:'السعودية',city:'الرياض'},lines:[{itemId:'ignd',name:ignd.name,unit:ignd.unit||'',qty:4}],by:store,at};
 r=await put('sales','s1',sale0);ok(r[0]===200,'A the storekeeper prepares a material sale ('+r[0]+' '+r[1]+')');
 await as('finance','home');r=await put('moves','mvs1',{id:'mvs1',itemId:'ignd',qty:4,from:'MAIN',to:'SALE',kind:'sale',ref:'SO-2026-001',saleId:'s1',cost:800,at,by:fin});
 const sale1={...sale0,lines:[{...sale0.lines[0],price:1000}],currency:'SAR',rate:1,taxType:'local',invoiceNo:'SI-2026-001',invoiceDate:day,payMode:'cash',dueDate:day,payTerms:'',status:'invoiced',finBy:fin,finAt:at,payments:[],amount:4000,vat:600,total:4600};
 const r3=await put('sales','s1',sale1);const sale2={...sale1,payments:[{amount:4600,date:day,method:'تحويل بنكي',ref:'T-1',files:[],by:fin}],status:'paid'};const r4=await put('sales','s1',sale2);
 ok(r[0]===200&&r3[0]===200&&r4[0]===200,`A finance invoices it and collects it in full (${r[0]} ${r3[0]} ${r4[0]} ${r3[1]}${r4[1]})`);
 r=await put('spay','sp1',{id:'sp1',supplierId:'safkar',grnId:'g004u',poId:'',amount:50000,purpose:'سداد فاتورة AFK-DEMO-1',status:'paid',gmAt:at,paidAt:at,paidBy:fin,paidDate:day,ref:'TRX-1',by:fin,at});ok(r[0]===200,'A a paid supplier payment is stored ('+r[0]+')');

 // ---- B. expense voucher: reversed through the screen; the server checks who and how much
 s=await ST();const line=s.projects[D].budget.res.find(l=>l.cat==='equipment');
 await as('finance','project-'+D);await tab('cost');await click(`[data-act="addCost"][data-r="${line.id}"]`);await fill('amount','1000');await fill('desc','أجرة رافعة');await btn('حفظ السند');await closeSheet();
 s=await ST();const exp=Object.values(s.costs).find(c=>c.code&&c.amount===1000);ok(!!exp,'B an expense voucher of 1,000 is stored');
 const mirror=(amount,note)=>({id:'rvx'+Math.random().toString(36).slice(2,8),code:'REV-2026-900',project:D,resId:exp.resId,lineCode:exp.lineCode,lineName:exp.lineName,cat:exp.cat,date:day,amount,desc:'عكس',rev:{of:exp.id,ofCode:exp.code,note},by:fin,at});
 await as('pgm','home');let m=mirror(-300,'تجربة');r=await put('costs',m.id,m);ok(r[0]===403,'B the projects manager cannot reverse an expense ('+r[0]+')');
 await as('finance','project-'+D);await tab('cost');await click(`#expList [data-act="revCost"][data-id="${exp.id}"]`);await fill('amount','300');await fill('note','فاتورة مكررة من المؤجر');await btn('تسجيل العكس');await pg.waitForTimeout(700);
 s=await ST();const rv=Object.values(s.costs).find(c=>c.rev&&c.rev.of===exp.id);ok(!!rv&&near(rv.amount,-300)&&/^REV-\d{4}-001$/.test(rv.code)&&near(s.costs[exp.id].amount,1000),'B finance reverses 300: a mirrored voucher '+(rv?.code||'')+' is stored');
 m=mirror(-800,'أكثر من المتبقي');r=await put('costs',m.id,m);ok([400,409].includes(r[0])&&/يتجاوز/.test(r[1]),'B the server refuses reversing more than the voucher ('+r[0]+')');
 m=mirror(-100,'  ');r=await put('costs',m.id,m);ok([400,409].includes(r[0])&&/سبب/.test(r[1]),'B and a reversal without a reason');
 m=mirror(-100,'بند آخر');m.cat='labor';r=await put('costs',m.id,m);ok([400,409].includes(r[0])&&/لا يطابق/.test(r[1]),'B and one that does not match the voucher');
 r=await put('costs',rv.id,{...rv,amount:-1});ok([400,409].includes(r[0])&&/لا يُعدَّل/.test(r[1]),'B a stored reversal cannot be edited');
 m={id:'neg1',code:'EXP-2026-777',project:D,resId:exp.resId,lineCode:exp.lineCode,lineName:exp.lineName,cat:exp.cat,date:day,amount:-50,desc:'سالب بلا مرجع',by:fin,at};r=await put('costs',m.id,m);ok([400,409].includes(r[0]),'B a negative voucher that reverses nothing is refused ('+r[0]+')');

 // ---- C. receipt voucher of a project claim
 await as('finance','finance');await click(`[data-act="revReceipt"][data-ref="claim:cl003o"]`);await fill('amount','100000');await fill('note','شيك مرتجع من البنك');await btn('تسجيل العكس');await pg.waitForTimeout(900);
 s=await ST();let cl=s.claims.cl003o;ok(cl.payments.length===2&&near(cl.payments[1].amount,-100000)&&cl.status==='partial'&&s.projects[D].setup.advanceReceived===false,'C the receipt is reversed by 100,000 on the server; the advance is no longer received in full');
 r=await put('claims','cl003o',{...cl,payments:[cl.payments[0]],status:'paid'});ok([400,409].includes(r[0])&&/لا تُعدَّل/.test(r[1]),'C the reversal entry cannot be removed ('+r[0]+')');
 r=await put('claims','cl003o',{...cl,payments:[...cl.payments,{amount:-400000,date:day,ref:'',rev:{of:0,code:'REV-2026-901',note:'أكثر'},by:fin,at}],status:'issued'});ok([400,409].includes(r[0])&&/يتجاوز/.test(r[1]),'C reversing more than the receipt is refused');
 await as('pgm','home');r=await put('claims','cl003o',{...cl,payments:[...cl.payments,{amount:-10,date:day,ref:'',rev:{of:0,code:'REV-2026-902',note:'تجربة'},by:fin,at}]});ok(r[0]===403,'C the projects manager cannot reverse a receipt ('+r[0]+')');

 // ---- D. supplier payment voucher
 await as('finance','finance');await ftab('spay');await click(`[data-act="revPay"][data-ref="spay:sp1"]`);await fill('amount','20000');await fill('note','تحويل مرتد من بنك المورد');await btn('تسجيل العكس');await pg.waitForTimeout(900);
 s=await ST();const rsp=Object.values(s.spay).find(x=>x.rev);ok(!!rsp&&near(rsp.amount,-20000)&&rsp.status==='paid'&&rsp.rev.of==='sp1','D the supplier payment is reversed by 20,000');
 r=await put('spay','rsp2',{...rsp,id:'rsp2',amount:-40000,rev:{...rsp.rev,code:'REV-2026-903'}});ok([400,409].includes(r[0])&&/يتجاوز/.test(r[1]),'D reversing more than was paid is refused');
 r=await put('spay','rsp3',{...rsp,id:'rsp3',amount:-10,supplierId:'slongi',rev:{...rsp.rev,code:'REV-2026-904'}});ok([400,409].includes(r[0])&&/لا يطابق/.test(r[1]),'D and a reversal booked on another supplier');
 await ftab('supp');r=(await pg.locator('tr',{hasText:'GRN-2026-001'}).first().innerText()).replace(/\s+/g,' ');ok(r.includes('30,000')&&r.includes('98,800'),'D the supplier invoice shows 30,000 paid, 98,800 remaining');

 // ---- E. sales return
 s=await ST();const m0=mainBal(s,'ignd');
 await as('finance','sales');await click('[data-act="saleReturn"][data-id="s1"]');await fill('q.ignd','1');await fill('refund','1150');await fill('note','صنف تالف عند الاستلام');await btn('تسجيل المردود');await pg.waitForTimeout(1100);
 s=await ST();let sl=s.sales.s1;const back=Object.values(s.moves).filter(x=>x.kind==='sale_return');
 ok(sl.returns?.length===1&&near(sl.returns[0].total,1150)&&sl.payments.length===2&&near(sl.payments[1].amount,-1150)&&sl.status==='paid','E the return and the money handed back are stored on the invoice');
 ok(back.length===1&&back[0].from==='SALE'&&back[0].to==='MAIN'&&near(mainBal(s,'ignd'),m0+1),'E one unit is back in the main warehouse');
 r=await put('moves','dup1',{id:'dup1',itemId:'ignd',qty:1,from:'SALE',to:'MAIN',kind:'sale_return',ref:'SO-2026-001',saleId:'s1',cost:800,at,by:fin});ok(r[0]===403,'E a second movement for the same return is refused ('+r[0]+')');
 const ret2={code:'REV-2026-905',date:day,lines:[{itemId:'ignd',name:ignd.name,unit:'',qty:9,price:1000}],sub:9000,vat:1350,total:10350,refund:0,note:'أكثر من المباع',by:fin,at};
 r=await put('sales','s1',{...sl,returns:[...sl.returns,ret2],status:'paid'});ok(r[0]===403,'E returning more than was sold is refused ('+r[0]+')');
 r=await put('sales','s1',{...sl,returns:[],payments:[sl.payments[0]],status:'paid'});ok(r[0]===403,'E a stored return cannot be removed ('+r[0]+')');
 r=await put('sales','s1',{...sl,payments:[...sl.payments,{amount:-5000,date:day,method:'',ref:'',rev:{of:0,code:'REV-2026-906',note:'أكثر'},by:fin,at}],status:'partial'});ok(r[0]===403,'E reversing more than the receipt is refused ('+r[0]+')');
 await as('pgm','home');r=await put('sales','s1',{...sl,returns:[...sl.returns,{...ret2,lines:[{...ret2.lines[0],qty:1}],sub:1000,vat:150,total:1150}],status:'paid'});ok(r[0]===403,'E the projects manager cannot record a sales return ('+r[0]+')');
 await as('finance','finance');await ftab('revs');await click('#revActs [data-act="revReceipt"]');await pg.selectOption('#sheet [data-k="ref"]','sale:s1:0');await pg.waitForTimeout(300);await fill('amount','450');await fill('note','خصم متفق عليه يُرد للعميل');await btn('تسجيل العكس');await pg.waitForTimeout(900);
 s=await ST();sl=s.sales.s1;ok(sl.payments.length===3&&near(sl.payments[2].amount,-450)&&sl.status==='partial','E a sale receipt is reversed by 450: the invoice is partly collected again');
 await as('finance','sales');await click('[data-act="paySale"][data-id="s1"]');ok(near(await pg.inputValue('#sheet [data-k="amount"]'),450),'E the 450 is due again');await btn('تسجيل التحصيل');await pg.waitForTimeout(900);s=await ST();ok(s.sales.s1.status==='paid','E collected again against the invoice net of the return');

 // ---- F. purchase return from the main warehouse
 s=await ST();const i0=mainBal(s,'iinv630');let g=s.grns.g004u;
 const pret=(qty,note)=>({code:'REV-2026-907',date:day,mode:'credit',lines:[{li:0,itemId:'iinv630',qty,price:56000}],sub:qty*56000,total:qty*56000*1.15,credit:qty*56000*1.15,note,by:fin,at});
 r=await put('grns','g004u',{...g,returns:[pret(3,'أكثر من المستلم')]});ok([400,409].includes(r[0])&&/أكبر من المستلم/.test(r[1]),'F returning more than was received is refused ('+r[0]+')');
 await as('pgm','home');r=await put('grns','g004u',{...g,returns:[pret(1,'تجربة')]});ok(r[0]===403,'F the projects manager cannot record a purchase return ('+r[0]+')');
 await as('finance','finance');await ftab('supp');await click('[data-act="purchaseReturn"][data-id="g004u"]');await fill('q.0','1');await fill('note','عيب مصنعي');await btn('تسجيل المردود');await pg.waitForTimeout(1100);
 s=await ST();g=s.grns.g004u;const pm=Object.values(s.moves).filter(x=>x.kind==='preturn'&&x.ref==='GRN-2026-001');
 ok(g.returns?.length===1&&near(g.returns[0].credit,64400)&&pm.length===1&&pm[0].to==='SUP'&&near(mainBal(s,'iinv630'),i0-1),'F a debit note of 64,400 is stored and one unit left the main warehouse');
 r=await put('moves','dup2',{id:'dup2',itemId:'iinv630',qty:1,from:'MAIN',to:'SUP',kind:'preturn',ref:'GRN-2026-001',cost:56000,at,by:fin});ok([400,409].includes(r[0])&&/لا تُكرر/.test(r[1]),'F a second movement for the same return is refused');
 await as('store','home');r=await put('moves','dup3',{id:'dup3',itemId:'iinv630',qty:1,from:'MAIN',to:'SUP',kind:'preturn',ref:'GRN-2026-001',cost:56000,at,by:store});ok(r[0]===403,'F the storekeeper cannot send materials back to a supplier on his own ('+r[0]+')');
 await as('finance','finance');await ftab('supp');r=(await pg.locator('tr',{hasText:'GRN-2026-001'}).first().innerText()).replace(/\s+/g,' ');ok(r.includes('64,400')&&r.includes('34,400'),'F the supplier invoice is 64,400 with 34,400 remaining');

 // ---- G. purchase return from the project site, as a replacement
 await as('finance','finance');await ftab('revs');await click('#revActs [data-act="purchaseReturn"]');await pg.selectOption('#sheet [data-k="id"]','g2');await pg.waitForTimeout(300);await pg.selectOption('#sheet [data-k="mode"]','replace');await pg.waitForTimeout(200);await fill('q.0','1');await fill('note','محول معيب يُستبدل');await btn('تسجيل المردود');await pg.waitForTimeout(1200);
 s=await ST();ok(s.grns.g2.returns?.length===1&&s.grns.g2.returns[0].mode==='replace'&&s.prs.po2.status==='partial'&&s.prs.po2.received.iinv75===3&&near(bal(s,'P:'+D,'iinv75'),3),'G the unit left the site and the order is open again for one unit');
 const out=Object.values(s.moves).filter(x=>x.kind==='preturn'&&x.ref==='GRN-2026-002');ok(out.length===1&&out[0].from==='P:'+D&&out[0].to==='SUP'&&near(out[0].cost,5800),'G the movement out of the site carries the purchase price (5,800)');
 s=await ST();ok(s.projects[D].log.some(l=>JSON.stringify(l).includes('مردود مشتريات')),'G the project log records the return');

 // ---- H. the log, the audit trail, other roles
 await as('finance','finance');await ftab('revs');ok(await pg.locator('#revs tbody tr').count()===7,'H the log lists the seven operations');
 s=await ST();const codes=[...Object.values(s.costs).filter(c=>c.rev).map(c=>c.code),...Object.values(s.claims).flatMap(c=>(c.payments||[]).filter(x=>x.rev).map(x=>x.rev.code)),...Object.values(s.sales).flatMap(x=>[...(x.payments||[]).filter(y=>y.rev&&!y.rev.ret).map(y=>y.rev.code),...(x.returns||[]).map(y=>y.code)]),...Object.values(s.spay).filter(x=>x.rev).map(x=>x.rev.code),...Object.values(s.grns).flatMap(x=>(x.returns||[]).map(y=>y.code))];ok(new Set(codes).size===7&&codes.every(c=>/^REV-\d{4}-00[1-7]$/.test(c)),'H numbered REV-…-001 to 007 ('+codes.join(' ')+')');
 await as('eng1','home');const mineE=await mine();ok(!JSON.stringify(mineE.sales||{}).includes('"total"'),'H a site engineer sees no sale amounts');await as('eng1','finance');ok(!(await has('#revActs')),'H and has no reversal operations');
 await as('admin','home');const au=await pa.evaluate(()=>fetch('/api/data').then(r=>r.json()).then(d=>Object.values(d.audit||{}).length));ok(au>0,'H the audit trail holds the writes ('+au+')');

 ok(!errs.length,'no page errors '+errs.slice(0,4).join(' || '));
 await b.close();try{srv.kill()}catch(e){}console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})().catch(e=>{console.error(e);process.exit(1)});
