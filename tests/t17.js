// December 12 changes (local preview mode), laptop and phone sizes.
//  1 one QR code on every PDF: who approved, when, and the document serial
//  2 tasks at the top of the home screen: project, task, action; a pulsing dot until the task is opened, green after
//  3 the general manager can waive the advance payment: the project starts and the advance stays due from the client
//  4 an approved overrun raises the budget (also for an item that is not in it) and issues a proforma invoice
//  5 client approval links without an account (accept / reject / ask for a review), with the approvals sequence
//  6 the execution plan prints as a PDF with the contract number
//  7 the material request shows its PDF when sent; the issue date is chosen by the storekeeper
//  8 every expense voucher has a number and is booked on a numbered budget line; movements can be filtered by line
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const near=(a,b,e=0.02)=>Math.abs(Number(a)-Number(b))<=e;
const D='pdemo4',Q='pdemo3';const ENG=seed.projects[D].setup.engineerId;const engUser=Object.values(seed.team).find(t=>t.id===ENG).username;
// a second project whose contract is approved, registered and staffed, still waiting for its advance payment
const base=JSON.parse(JSON.stringify(seed));
Object.assign(base.projects[Q],{stage:'setup',setup:{clientRegistered:true,clientCode:'C-003',costCenter:'CC-2026003',engineerId:'u0006',assignedAt:new Date().toISOString()},
  contract:{...JSON.parse(JSON.stringify(seed.projects[D].contract)),no:'CT-2026-003',schedule:[{id:'qa',label:'الدفعة الأولى',pct:30,trigger:'signing',at:0},{id:'qb',label:'الدفعة الثانية',pct:50,trigger:'materials',at:80},{id:'qc',label:'الدفعة الثالثة',pct:20,trigger:'handover',at:100}]}});
base.projects[Q].quote={...base.projects[Q].quote,status:'accepted'};
const iso=d=>new Date(Date.now()-d*864e5-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
(async()=>{
 const b=await chromium.launch();
 for(const [vw,vh,tag] of [[1366,860,'lap'],[390,844,'mob']]){
  const ctx=await b.newContext({viewport:{width:vw,height:vh}});const pg=await ctx.newPage();
  let cur='';const errs=[];pg.on('pageerror',e=>errs.push('PAGEERR '+e.message+' @'+cur));pg.on('console',m=>{if(m.type()==='error'&&!m.text().includes('ERR_FAILED'))errs.push('CONSOLE '+m.text()+' @'+cur)});
  await pg.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
  await pg.goto(U);await pg.evaluate(s=>{localStorage.clear();localStorage.setItem('npi-local-v1',JSON.stringify(s))},base);
  const ST=()=>pg.evaluate(()=>JSON.parse(localStorage.getItem('npi-local-v1')));
  const as=async(un,h='home')=>{cur=un+'@'+h;const m=Object.values(seed.team).find(t=>t.username===un);await pg.evaluate(m=>localStorage.setItem('npi-sess',JSON.stringify({id:m.id,sig:m.passHash.slice(0,16)})),m);await pg.goto(U.replace('?e2e=1','?e2e=1#'+h));await pg.reload();await pg.waitForTimeout(300)};
  const patch=async fn=>{await pg.waitForTimeout(1700);await pg.evaluate(src=>{const s=JSON.parse(localStorage.getItem('npi-local-v1'));(new Function('s','('+src+')(s)'))(s);localStorage.setItem('npi-local-v1',JSON.stringify(s))},fn.toString());await pg.reload();await pg.waitForTimeout(300)};
  const vis=sel=>pg.locator(sel+':visible');
  const click=async sel=>{await vis(sel).first().click();await pg.waitForTimeout(240)};
  const has=async sel=>(await vis(sel).count())>0;
  const tab=async k=>click(`[data-act="ptab"][data-k="${k}"]`);
  const shErr=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').first().innerText():'';
  const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
  const sheetTitle=async()=>(await sheetOpen())?await pg.locator('#sheet header h3').innerText():'';
  const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(150)}};
  const btn=async label=>{const l=pg.locator('#sheet footer button',{hasText:label});if(!(await l.count())){ok(false,`${tag} no sheet button «${label}» @${cur}: `+(await pg.locator('#sheet footer button').allInnerTexts()).join('|'));return}await l.first().click();await pg.waitForTimeout(380)};
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const waitDoc=async()=>{for(let i=0;i<40;i++){if(await pg.locator('#sheet .pdf-pages img').count())return true;await pg.waitForTimeout(150)}return false};
  let s;

  // ---------- 1) QR on every PDF ----------
  await as('gm','project-'+D);
  const qr=await pg.evaluate(()=>{const k=window.__npi;const a=k.qrMatrix('https://npi-ksa.replit.app/v/abcdefghij','M');const t=k.qrMatrix('نص عربي للتحقق\n'.repeat(12),'L');const fin=m=>m.m[0].slice(0,7).join('')+m.m[3].slice(0,7).join('');return{n:a.n,v:a.v,tv:t.v,f:fin(a),sq:a.m.every(r=>r.length===a.n)}});
  ok(qr.n===qr.v*4+17&&qr.v<=4&&qr.sq&&qr.f==='11111111011101'&&qr.tv>=7,`${tag} 1 QR matrix: square, finder pattern in place, a link fits a small code (v${qr.v}), long Arabic text a larger one (v${qr.tv})`);
  const st=await pg.evaluate(async D=>{const k=window.__npi;await k.pdfFonts();const mr=Object.values(JSON.parse(localStorage.getItem('npi-local-v1')).mreqs).find(m=>m.project===D);const out={};
    for(const [kind,a] of [['mreq',mr.id],['contract',D],['budget',D],['trail',D]]){const r=await k.DOCS[kind](a);const v=k.docStamp(kind,a,null,r);const tx=k.stampText(v,'NPI-TEST1');out[kind]={title:v.title,rows:v.rows.length,sg:v.signers.map(x=>x.t+'|'+x.n+'|'+x.s),trail:v.trail.length,bytes:new TextEncoder().encode(tx).length,serial:tx.includes('NPI-TEST1'),contract:v.contract}}return out},D);
  ok(st.mreq.sg.length>=2&&st.mreq.sg[0].includes('طلب المواد')&&st.mreq.sg[1].includes('مدير عام المشاريع'),`${tag} 1 a material request lists who asked and who approved (${st.mreq.sg.join(' ; ')})`);
  ok(st.contract.sg[0].includes('اعتماد العقد')&&st.contract.sg[0].endsWith('|ok')&&st.contract.contract==='CT-2026-004',`${tag} 1 the contract stamp names the approving manager and carries the contract number`);
  ok(Object.values(st).every(x=>x.bytes<=262&&x.serial)&&st.trail.trail>=3,`${tag} 1 the text carried by the QR stays short and ends with the serial (${Object.values(st).map(x=>x.bytes).join(',')} bytes)`);
  await tab('docs');const docBtns=await vis('[data-act="doc"]').count();ok(docBtns>=6&&await has('[data-act="doc"][data-k="plan"]')&&await has('[data-act="doc"][data-k="trail"]'),`${tag} 1 documents list has the plan and the approvals record (${docBtns} documents)`);
  for(const k of ['contract','plan','trail']){await click(`[data-act="doc"][data-k="${k}"]`);ok(await waitDoc()&&await pg.locator('#sheet [data-stamp="text"]').count()===1&&/NPI-[0-9A-Z-]{5,}/.test(await pg.locator('#sheet [data-stamp]').innerText()),`${tag} 1 «${k}» opens with its serial and QR note`);
    const dark=await pg.evaluate(()=>new Promise(res=>{const imgs=[...document.querySelectorAll('#sheet .pdf-pages img')];const im=imgs.length>1&&imgs[0].naturalWidth?imgs[1]:imgs[0];const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);const sc=c.width/794;const d=x.getImageData(Math.round(660*sc),Math.round(26*sc),Math.round(84*sc),Math.round(90*sc)).data;let k=0;for(let j=0;j<d.length;j+=4)if(d[j]<90&&d[j+1]<90&&d[j+2]<110)k++;res(k/(d.length/4))};i.src=im.src}));
    ok(dark>0.12&&dark<0.7,`${tag} 1 «${k}» has a QR drawn at the top corner of its first content page (${Math.round(dark*100)}% dark)`);if(k==='plan')await ovf('document sheet');await closeSheet()}
  const planName=await pg.evaluate(async D=>{const k=window.__npi;const r=await k.DOCS.plan(D);await r.d.finish();return r.name},D);ok(planName==='خطة-التنفيذ-CT-2026-004',`${tag} 6 the execution plan PDF is named after the contract number (${planName})`);
  await tab('plan');ok(await has('[data-act="doc"][data-k="plan"]'),`${tag} 6 the plan tab offers the plan PDF`);

  // ---------- 2) tasks: project, task, action; pulsing until opened ----------
  await pg.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('npi-seen-')).forEach(k=>localStorage.removeItem(k)));
  await as('gm','home');const t0=await pg.evaluate(()=>{const rows=[...document.querySelectorAll('#myTasks .task.tk')];const g=document.querySelector('.grid.g4');return{n:rows.length,neu:rows.filter(r=>r.classList.contains('new')).length,first:document.querySelector('#myTasks').compareDocumentPosition(g)&Node.DOCUMENT_POSITION_FOLLOWING?1:0,anim:rows[0]?getComputedStyle(rows[0].querySelector('.dot')).animationName:'',rows:rows.slice(0,6).map(r=>({pj:r.querySelector('.pj').innerText.trim(),t:r.querySelector('.tx b').innerText.trim(),b:r.querySelector('button').innerText.trim()}))}});
  ok(t0.n>=2&&t0.neu===t0.n&&t0.first===1,`${tag} 2 tasks sit above the figures and all start as new (${t0.neu}/${t0.n})`);
  ok(t0.anim==='tkpulse',`${tag} 2 a new task has a pulsing dot (${t0.anim})`);
  const names=Object.values(base.projects).map(p=>p.name);ok(t0.rows.some(r=>names.includes(r.pj))&&t0.rows.every(r=>r.pj&&r.b&&!names.some(nm=>r.t.endsWith(nm))),`${tag} 2 each row shows the project, then the task without repeating the project, then the action (${t0.rows[0].pj} | ${t0.rows[0].t} | ${t0.rows[0].b})`);
  await ovf('home tasks');
  await vis('#myTasks .task.tk.new [data-seen]').first().click();await pg.waitForTimeout(400);await closeSheet();
  await as('gm','home');const t1=await pg.evaluate(()=>{const rows=[...document.querySelectorAll('#myTasks .task.tk')];const seen=rows.filter(r=>r.classList.contains('seen'));const last=rows[rows.length-1];return{neu:rows.filter(r=>r.classList.contains('new')).length,seen:seen.length,lastSeen:last.classList.contains('seen'),dot:seen[0]?getComputedStyle(seen[0].querySelector('.dot')).animationName:'',bg:seen[0]?getComputedStyle(seen[0]).backgroundColor:'',pill:document.querySelector('#myTasks [data-newn]').innerText}});
  ok(t1.seen===1&&t1.neu===t0.n-1&&t1.lastSeen&&t1.dot==='none',`${tag} 2 an opened task stays opened after reload, stops pulsing and moves below the new ones (${t1.pill})`);
  await as('pgm','home');ok(await pg.locator('#myTasks .task.tk.seen').count()===0,`${tag} 2 opened tasks are remembered per user`);

  // ---------- 3) advance payment waiver ----------
  await as('pgm','project-'+Q);ok(await has('[data-act="reqAdvWaiver"]')&&!(await has('[data-act="decideAdvWaiver"]')),`${tag} 3 the projects manager can ask for the advance to be waived`);
  await click('[data-act="reqAdvWaiver"]');await btn('رفع للمدير العام');ok((await shErr()).includes('السبب'),`${tag} 3 a reason is required`);
  await pg.fill('#sheet [data-k="reason"]','عميل حكومي، الدفع بعد التوريد');await btn('رفع للمدير العام');s=await ST();
  ok(s.projects[Q].setup.advWaiver?.status==='gm'&&s.projects[Q].stage==='setup',`${tag} 3 the request waits for the general manager and nothing starts yet`);
  ok(await has('[data-waiver="gm"]'),`${tag} 3 the project shows the pending request`);
  await as('finance','project-'+Q);ok(!(await has('[data-act="reqAdvWaiver"]')),`${tag} 3 a second request cannot be raised while one is pending`);
  await as('gm','home');ok(await has(`#myTasks [data-act="decideAdvWaiver"][data-id="${Q}"]`),`${tag} 3 the general manager gets the task`);
  await click(`#myTasks [data-act="decideAdvWaiver"][data-id="${Q}"]`);ok((await pg.locator('#sheet').innerText()).includes('تبقى مستحقة على العميل'),`${tag} 3 the decision sheet says the advance stays due`);await ovf('waiver decision');
  await btn('اعتماد');s=await ST();const wq=s.projects[Q];const wcl=Object.values(s.claims).find(c=>c.project===Q);const qsub=wq.quote.lines.reduce((a,l)=>a+l.qty*l.price,0);
  ok(wq.setup.advWaiver.status==='approved'&&wq.setup.advWaiver.decidedBy==='u0001'&&wq.stage==='planning'&&!wq.setup.advanceReceived,`${tag} 3 approved: the project moves on without the advance (${wq.stage})`);
  ok(wcl&&wcl.waived&&wcl.status==='issued'&&wcl.msId==='qa'&&near(wcl.total,qsub*0.3*1.15,0.6),`${tag} 3 the advance is recorded as an amount due from the client (${wcl?.total})`);
  await as('gm','project-'+Q);ok(await has('[data-waiver="approved"]')&&(await pg.locator('[data-waiver="approved"]').innerText()).includes('مستحقاً على العميل'),`${tag} 3 the project says the advance is waived and still due`);
  await patch(s=>{const p=s.projects.pdemo3;p.plan={status:'submitted',submittedAt:new Date().toISOString(),tasks:[{id:'t1',name:'دق القواعد',start:'2026-12-15',end:'2026-12-20'}]}});
  await as('pgm','project-'+Q);await click('[data-act="approvePlan"]');s=await ST();ok(s.projects[Q].stage==='execution',`${tag} 3 after the plan is approved execution starts although the advance was not collected`);
  await as('finance','finance');ok((await pg.locator('.content').innerText()).includes('مقدمة مستثناة'),`${tag} 3 finance sees the waived advance among the claims to collect`);
  await click(`[data-act="payClaim"][data-id="${wcl.id}"]`);await pg.fill('#sheet [data-k="ref"]','TRF-ADV');await btn('تسجيل التحصيل');s=await ST();
  ok(s.claims[wcl.id].status==='paid'&&s.projects[Q].setup.advanceReceived===true&&s.claims[wcl.id].payments[0].by==='u0003',`${tag} 3 collecting that claim settles the advance and records who collected it`);

  // ---------- 4) overrun: new item, budget increase, proforma ----------
  const b0=await pg.evaluate(D=>{const k=window.__npi;const p=k.P(D);return{cost:k.bCost(p).total,sub:k.cTotals(p).sub,q:k.qTotals(p.quote).sub}},D);
  await as(engUser,'project-'+D);await tab('materials');ok(await has('[data-act="reqOverrun"]'),`${tag} 4 the engineer can ask for an overrun or an item outside the budget`);
  await click('[data-act="reqOverrun"]');await pg.selectOption('#sheet [data-k="ref"]','new');await pg.waitForTimeout(250);ok(await pg.locator('#sheet [data-k="item"]').count()===1,`${tag} 4 choosing «صنف جديد» asks for the item from the catalogue`);
  const opts=await pg.locator('#sheet [data-k="item"] option').evaluateAll(o=>o.map(x=>x.value));ok(opts.includes('idcc')&&!opts.includes('ipnl'),`${tag} 4 only items that are not in the budget are offered`);
  await pg.selectOption('#sheet [data-k="item"]','idcc');await pg.fill('#sheet [data-k="extra"]','5');await pg.fill('#sheet [data-k="reason"]','طلب العميل زيادة نقاط التجميع');await ovf('overrun request');await btn('إرسال الطلب');
  s=await ST();let ov=Object.values(s.overruns).find(o=>o.project===D&&o.kind==='new');ok(ov&&ov.itemId==='idcc'&&ov.extra===5&&ov.status==='pgm'&&ov.price==null,`${tag} 4 the request is saved for a new item, without prices from the engineer`);
  await as('pgm','project-'+D);await tab('exec');await click(`[data-act="reviewOverrun"][data-id="${ov.id}"]`);
  ok(Number(await pg.inputValue('#sheet [data-k="cost"]'))===4500&&Number(await pg.inputValue('#sheet [data-k="price"]'))>4500&&await pg.isChecked('#sheet [data-k="bill"]'),`${tag} 4 the manager sees the unit cost and a suggested client price, billed to the client by default`);
  await pg.fill('#sheet [data-k="price"]','0');await btn('موافقة');ok((await shErr()).includes('سعر البيع'),`${tag} 4 a billed addition needs a price`);
  await pg.fill('#sheet [data-k="price"]','6000');await pg.waitForTimeout(150);ok((await pg.locator('#sheet [data-out="t"]').innerText()).includes('22,500')&&(await pg.locator('#sheet [data-out="t"]').innerText()).includes('34,500'),`${tag} 4 the sheet shows the budget increase and the amount for the client`);await ovf('overrun decision');
  await btn('موافقة');s=await ST();ok(s.overruns[ov.id].status==='gm'&&s.overruns[ov.id].pgmBy==='u0002'&&s.overruns[ov.id].price===6000,`${tag} 4 a new item always goes up to the general manager`);
  await as('gm','home');await click(`#myTasks [data-act="reviewOverrun"][data-id="${ov.id}"]`);await btn('اعتماد نهائي');s=await ST();ov=s.overruns[ov.id];const nl=s.projects[D].budget.res.find(l=>l.overrunId===ov.id);const pf=s.claims[ov.claimId];
  ok(ov.status==='approved'&&ov.gmBy==='u0001'&&nl&&nl.itemId==='idcc'&&nl.qty===5&&nl.cost===4500&&nl.added&&nl.inQuote===false,`${tag} 4 approved: the item is added to the budget as its own line`);
  ok(pf&&pf.kind==='extra'&&near(pf.amount,30000)&&near(pf.vat,4500)&&near(pf.total,34500)&&/^PF-\d{4}-001$/.test(pf.invoiceNo)&&pf.status==='issued',`${tag} 4 a proforma invoice is issued to the client for the addition (${pf?.invoiceNo} ${pf?.total})`);
  const b1=await pg.evaluate(D=>{const k=window.__npi;const p=k.P(D);return{cost:k.bCost(p).total,sub:k.cTotals(p).sub,sale:0}},D);
  ok(near(b1.cost-b0.cost,22500)&&near(b1.sub-b0.sub,30000),`${tag} 4 the budget value grew by 22,500 and the contract value by 30,000 (${b1.cost} / ${b1.sub})`);
  // an existing line: 5 more panels
  await as(engUser,'project-'+D);await tab('materials');await click('[data-act="reqOverrun"]');const pnl=base.projects[D].budget.res.find(l=>l.itemId==='ipnl');await pg.selectOption('#sheet [data-k="ref"]','r:'+pnl.id);await pg.fill('#sheet [data-k="extra"]','5');await pg.fill('#sheet [data-k="reason"]','خمسة ألواح إضافية');await btn('إرسال الطلب');
  s=await ST();let ov2=Object.values(s.overruns).find(o=>o.project===D&&o.kind==='res');
  await as('pgm','project-'+D);await tab('exec');await click(`[data-act="reviewOverrun"][data-id="${ov2.id}"]`);const pprice=Number(await pg.inputValue('#sheet [data-k="price"]'));ok(Number(await pg.inputValue('#sheet [data-k="cost"]'))===319&&pprice>0,`${tag} 4 an existing line takes its own cost and its quoted price (${pprice})`);
  await btn('موافقة');s=await ST();ov2=s.overruns[ov2.id];if(ov2.status==='gm'){await as('gm','project-'+D);await tab('exec');await click(`[data-act="reviewOverrun"][data-id="${ov2.id}"]`);await btn('اعتماد نهائي');s=await ST();ov2=s.overruns[ov2.id]}
  const b2=await pg.evaluate(D=>{const k=window.__npi;const p=k.P(D);return{cost:k.bCost(p).total,sub:k.cTotals(p).sub}},D);const pf2=s.claims[ov2.claimId];
  ok(ov2.status==='approved'&&s.projects[D].overRes[pnl.id]===5&&near(b2.cost-b1.cost,5*319)&&pf2&&near(pf2.amount,5*pprice,0.05)&&/-002$/.test(pf2.invoiceNo)&&near(b2.sub-b1.sub,pf2.amount,0.05),`${tag} 4 five more panels: budget +${5*319}, a second proforma for ${pf2?.amount}`);
  await as('gm','project-'+D);ok((await pg.locator('.content').innerText()).includes('الإضافات المعتمدة'),`${tag} 4 the project overview shows the contract value with the additions`);
  await tab('exec');ok(await pg.locator('#ovTable [data-act="doc"][data-k="proforma"]').count()===2,`${tag} 4 each addition links to its proforma invoice`);await ovf('overruns table');
  await click(`#ovTable [data-act="doc"][data-k="proforma"][data-id="${pf.id}"]`);ok(await waitDoc()&&(await sheetTitle()).includes('فاتورة مبدئية'),`${tag} 4 the proforma invoice opens as a PDF`);await closeSheet();
  await tab('contract');ok(await has('[data-extras]'),`${tag} 4 the contract tab lists the approved additions`);
  await as(engUser,'project-'+D);await tab('materials');await click('[data-act="newMreq"]');ok(await pg.locator(`#sheet [data-k="q.${nl.id}"]`).count()===1,`${tag} 4 the added item can now be requested for the site`);await closeSheet();

  // ---------- 5) client approval links ----------
  await as('gm','project-'+D);await tab('contract');ok(await has('#clientContract [data-act="clientLink"]')&&(await pg.locator('#clientContract').innerText()).includes('لم يُرسل للعميل'),`${tag} 5 an approved contract offers a client approval link`);
  await click('#clientContract [data-act="clientLink"]');s=await ST();let ap=Object.values(s.approvals||{}).find(a=>a.kind==='contract'&&a.ref===D);
  ok(ap&&/^[a-f0-9]{32}$/.test(ap.id)&&ap.status==='pending'&&ap.view.sections.length>=3&&ap.view.sections[0].t.length>40&&ap.view.totals.length===3&&ap.view.lines.rows.length===3,`${tag} 5 the link record carries the contract text, the payments and the value`);
  ok((await sheetTitle()).includes('رابط موافقة العميل')&&await pg.locator('#sheet [data-act="clientPreview"]').count()===1&&(await pg.locator('#sheet').innerText()).includes('Replit'),`${tag} 5 without the server the sheet offers a preview and says the real link is generated on the server`);await ovf('client link sheet');
  await click('#sheet [data-act="clientPreview"]');ok((await sheetTitle()).includes('معاينة صفحة العميل')&&(await pg.locator('#sheet').innerText()).includes('إجمالي قيمة العقد'),`${tag} 5 the preview shows the client what he is approving`);await ovf('client preview');
  await btn('قبول');ok((await shErr()).includes('الاسم'),`${tag} 5 the client's name is required`);
  await pg.fill('#sheet [data-k="name"]','محمد العتيبي');await btn('عدم قبول');ok((await shErr()).includes('سبب'),`${tag} 5 refusing or asking for a review needs a note`);
  await btn('قبول');await pg.waitForTimeout(500);s=await ST();ap=s.approvals[ap.id];ok(ap.status==='accepted'&&ap.decision.name==='محمد العتيبي'&&ap.decision.preview&&ap.decision.at,`${tag} 5 the answer is recorded with the name, date and time`);await closeSheet();
  await as('gm','project-'+D);await tab('contract');ok((await pg.locator('#clientContract').innerText()).includes('العميل: قبول')&&(await pg.locator('#clientContract').innerText()).includes('محمد العتيبي'),`${tag} 5 the contract shows the client's acceptance`);
  await tab('overview');ok((await pg.locator('#trailCard').innerText()).includes('رد العميل (قبول)')&&(await pg.locator('#trailCard').innerText()).includes('اعتماد العقد'),`${tag} 5 the approvals sequence includes the client's answer`);await ovf('approvals sequence');
  const cs=await pg.evaluate(async D=>{const k=window.__npi;const r=await k.DOCS.contract(D);return k.docStamp('contract',D,null,r).signers.map(x=>x.t+'|'+x.s)},D);ok(cs.some(x=>x.startsWith('رد العميل: قبول')&&x.endsWith('|ok')),`${tag} 5 the contract's QR stamp includes the client's acceptance`);
  await as('gm','home');ok(await has(`#myTasks [data-act="clientShow"][data-id="${ap.id}"]`),`${tag} 5 the client's answer comes back as a task`);await click(`#myTasks [data-act="clientShow"][data-id="${ap.id}"]`);await btn('تم الاطلاع');s=await ST();ok(s.approvals[ap.id].ack?.by==='u0001',`${tag} 5 the task closes once the answer is acknowledged`);
  await as('gm','home');ok(!(await has(`#myTasks [data-act="clientShow"][data-id="${ap.id}"]`)),`${tag} 5 an acknowledged answer leaves the task list`);
  // the client refuses an addition: the proforma can be cancelled
  await as('pgm','project-'+D);await tab('exec');await click(`#ovTable [data-act="clientLink"][data-id="${ov.id}"]`);s=await ST();let ap2=Object.values(s.approvals).find(a=>a.kind==='extra'&&a.ref===ov.id);
  ok(ap2&&ap2.view.totals.length===5&&ap2.view.lines.rows[0][0].includes('DC')&&near(parseFloat(ap2.view.totals[4][1].replace(/,/g,''))-parseFloat(ap2.view.totals[3][1].replace(/,/g,'')),34500,0.05),`${tag} 5 the addition link shows the items, their value and the contract value before and after`);
  await click('#sheet [data-act="clientPreview"]');await pg.fill('#sheet [data-k="name"]','محمد العتيبي');await pg.fill('#sheet [data-k="note"]','السعر مرتفع');await btn('عدم قبول');await pg.waitForTimeout(500);await closeSheet();
  await as('gm','project-'+D);await tab('exec');ok(await has(`[data-act="cancelExtra"][data-id="${ov.id}"]`)&&(await pg.locator('#ovTable').innerText()).includes('العميل: عدم قبول'),`${tag} 5 a refused addition can have its proforma cancelled`);
  await click(`[data-act="cancelExtra"][data-id="${ov.id}"]`);await pg.fill('#sheet [data-k="note"]','رفض العميل السعر');await btn('إلغاء الفاتورة');s=await ST();
  const b3=await pg.evaluate(D=>{const k=window.__npi;const p=k.P(D);return{cost:k.bCost(p).total,sub:k.cTotals(p).sub}},D);
  ok(s.claims[pf.id].cancelled&&s.claims[pf.id].total===0&&s.claims[pf.id].was.total===34500&&near(b2.sub-b3.sub,30000)&&near(b3.cost,b2.cost),`${tag} 5 cancelled: the contract value drops back, the budget increase stays`);

  // ---------- 7) material request PDF and issue date ----------
  await as(engUser,'project-'+D);await pg.evaluate(()=>{window.__npiAutoDoc=true});await tab('materials');await click('[data-act="newMreq"]');await pg.fill(`#sheet [data-k="q.${nl.id}"]`,'2');await pg.fill('#sheet [data-k="date"]',iso(3));await btn('إرسال للاعتماد');
  ok(await waitDoc()&&(await sheetTitle()).includes('طلب مواد'),`${tag} 7 the request form PDF is shown as soon as the request is sent`);await closeSheet();s=await ST();const mr=Object.values(s.mreqs).filter(m=>m.project===D).sort((a,b)=>b.at.localeCompare(a.at))[0];
  await as('pgm','project-'+D);await tab('materials');await click(`[data-act="reviewMreq"][data-id="${mr.id}"]`);await btn('اعتماد');s=await ST();ok(s.mreqs[mr.id].approvedBy==='u0002',`${tag} 7 the approval keeps who approved`);
  await patch(s=>{s.moves.buyd={id:'buyd',itemId:'idcc',qty:10,from:'SUP',to:'MAIN',kind:'grn',ref:'GRN-T',cost:4500,at:new Date().toISOString()}});
  await as('store','home');await click(`[data-act="fulfillMreq"][data-id="${mr.id}"]`);ok(await pg.inputValue('#sheet [data-k="date"]')===iso(0),`${tag} 7 the storekeeper is asked for the issue date, today by default`);await ovf('issue form');
  await pg.fill('#sheet [data-k="date"]',iso(-2));await btn('تنفيذ');ok((await shErr()).includes('بعد تاريخ اليوم'),`${tag} 7 a future issue date is refused`);
  await pg.fill('#sheet [data-k="date"]',iso(6));await btn('تنفيذ');ok((await shErr()).includes('لا يسبق تاريخ الطلب'),`${tag} 7 the issue date cannot be before the request date`);
  await pg.fill('#sheet [data-k="date"]',iso(1));await btn('تنفيذ');s=await ST();const is=Object.values(s.issues).find(i=>i.mreq===mr.id);
  ok(is&&is.date===iso(1)&&s.mreqs[mr.id].date===iso(3)&&is.date!==s.mreqs[mr.id].date,`${tag} 7 request date (${s.mreqs[mr.id].date}) and issue date (${is?.date}) are kept apart`);
  await as(engUser,'project-'+D);await tab('materials');const row=await pg.locator('#mreqList tr',{hasText:mr.code}).innerText();ok(row.includes(iso(3))&&row.includes(iso(1))&&await pg.locator('#mreqList [data-act="doc"][data-k="mreq"]').count()>=3,`${tag} 7 the list shows both dates and a PDF button for every request`);
  const td=await pg.evaluate(async id=>{const k=window.__npi;const r=await k.DOCS.transfer(id);return k.docStamp('transfer',id,null,r).signers.map(x=>x.t+'|'+x.at.slice(0,10)+'|'+x.s)},is.id);ok(td[0].includes('صرف المواد')&&td[0].includes(iso(1))&&td[1].includes('دخول رصيد الموقع مباشرة')&&td[1].endsWith('|ok'),`${tag} 7 the issue note stamp carries the issue date and shows the direct entry into the site's stock`);

  // ---------- 8) expense vouchers on numbered budget lines ----------
  const codes=await pg.evaluate(([D,Q])=>{const k=window.__npi;const a=k.P(D).budget.res,b=k.P(Q).budget.res;const ca=a.map(l=>k.lineCode(l));const same=a.filter(l=>l.cat!=='material').map(l=>{const o=b.find(x=>x.cat===l.cat&&x.name===l.name);return o?[k.lineCode(l),k.lineCode(o)]:null}).filter(Boolean);return{ca,uniq:new Set(ca).size,same,cats:a.map((l,i)=>l.cat[0]+ca[i][0])}},[D,Q]);
  ok(codes.ca.every(c=>/^\d{4}$/.test(c))&&codes.cats.every(x=>({m:'1',l:'2',e:'3',i:'4'})[x[0]]===x[1]),`${tag} 8 every budget line has a four-digit number by category (${codes.ca.slice(0,5).join(', ')}…)`);
  ok(codes.same.every(([x,y])=>x===y),`${tag} 8 the same line has the same number in every project (${codes.same.length} shared lines)`);
  await as('finance','project-'+D);await tab('cost');ok(await pg.locator('#expLines tbody tr').count()>=5&&await has('#expCard [data-act="addCost"]'),`${tag} 8 the cost tab lists the budget lines an expense can be booked on`);await ovf('cost tab');
  const fork=base.projects[D].budget.res.find(l=>l.name.includes('فوركلفت'));const act0=await pg.evaluate(([D,id])=>window.__npi.costLines(window.__npi.P(D)).rows.find(r=>r.resId===id),[D,fork.id]);
  await click(`#expLines [data-act="addCost"][data-r="${fork.id}"]`);ok(await pg.inputValue('#sheet [data-k="resId"]')===fork.id&&await pg.locator('#sheet [data-k="resId"] option').count()===base.projects[D].budget.res.filter(l=>l.cat!=='material').length,`${tag} 8 the voucher form offers only the project's budget lines`);
  await btn('حفظ السند');ok((await shErr()).includes('المبلغ'),`${tag} 8 the amount is required`);
  await pg.fill('#sheet [data-k="amount"]','1750');await pg.fill('#sheet [data-k="desc"]','أجرة فوركلفت يومين');await pg.waitForTimeout(150);ok((await pg.locator('#sheet [data-out="b"]').innerText()).includes('المتبقي'),`${tag} 8 the form shows what is left on the line`);await ovf('expense voucher form');
  await pg.fill('#sheet [data-k="date"]',iso(-1));await btn('حفظ السند');ok((await shErr()).includes('التاريخ'),`${tag} 8 a future date is refused`);
  await pg.fill('#sheet [data-k="date"]',iso(2));await pg.evaluate(()=>{window.__npiAutoDoc=true});await btn('حفظ السند');ok(await waitDoc()&&(await sheetTitle()).includes('سند مصروف'),`${tag} 8 the voucher PDF is shown after saving`);await closeSheet();
  s=await ST();const ex=Object.values(s.costs).find(c=>c.resId===fork.id);ok(ex&&/^EXP-\d{4}-001$/.test(ex.code)&&ex.lineCode===codes.ca[base.projects[D].budget.res.indexOf(fork)]&&ex.cat==='equipment'&&ex.lineName===fork.name,`${tag} 8 the voucher gets a number and the line's number (${ex?.code} on ${ex?.lineCode})`);
  ok(s.projects[D].budget.res.every(l=>/^\d{4}$/.test(l.code||'')),`${tag} 8 line numbers are stored with the budget once the project is saved`);
  const act1=await pg.evaluate(([D,id])=>window.__npi.costLines(window.__npi.P(D)).rows.find(r=>r.resId===id),[D,fork.id]);ok(near(act1.act,1750)&&act1.vouch===1&&!act1.follows,`${tag} 8 a line with vouchers counts the vouchers as its actual cost (${act0.act} → ${act1.act})`);
  await as('finance','project-'+D);await tab('cost');await click(`#expLines [data-act="addCost"][data-r="${fork.id}"]`);await pg.fill('#sheet [data-k="amount"]','250');await btn('حفظ السند');await closeSheet();
  const lab=base.projects[D].budget.res.find(l=>l.cat==='labor');await click(`#expLines [data-act="addCost"][data-r="${lab.id}"]`);await pg.fill('#sheet [data-k="amount"]','900');await btn('حفظ السند');await closeSheet();
  ok(await pg.locator('#expList tbody tr').count()===4&&(await pg.locator('#expList').innerText()).includes('EXP-'),`${tag} 8 the project lists its vouchers with their numbers`);
  await as('finance','reports');await click('[data-act="rtab"][data-k="expenses"]');ok(await pg.locator('#repExpenses tbody tr').count()===4,`${tag} 8 the report lists every expense movement`);await ovf('expense report');
  await pg.selectOption('#flt-reports-xcode',ex.lineCode);await pg.waitForTimeout(350);const rr=await pg.locator('#repExpenses tbody tr').allInnerTexts();ok(rr.length===2&&rr.every(t=>t.includes(ex.lineCode))&&(await pg.locator('#repExpenses tfoot').innerText()).includes('2,000'),`${tag} 8 filtering by the line number shows that line's vouchers and their total`);
  await pg.selectOption('#flt-reports-xcode','');await pg.selectOption('#flt-reports-xcat','labor');await pg.waitForTimeout(350);ok(await pg.locator('#repExpenses tbody tr').count()===1,`${tag} 8 filtering by category works`);
  const xl=await pg.evaluate(()=>{const e=window.__npi.EXPORTS.repExpenses();return{cols:e.cols.length,rows:e.rows.length}});ok(xl.cols===10&&xl.rows===1,`${tag} 8 the export follows the filter`);
  await pg.selectOption('#flt-reports-xcat','');await click('[data-act="rtab"][data-k="lines"]');await pg.selectOption('#flt-reports-project',D);await pg.waitForTimeout(300);ok(await pg.locator('#repLines [data-vouch]').count()===2&&await pg.locator('#repLines [data-lcode]').count()>=10,`${tag} 8 the cost report shows line numbers and marks the lines counted from vouchers`);
  await pg.evaluate(()=>{const f=JSON.parse(localStorage.getItem('npi-flt')||'{}');delete f.reports;localStorage.setItem('npi-flt',JSON.stringify(f))});

  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
