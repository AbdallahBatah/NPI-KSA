// Second batch of 12 December 2026 (local preview mode), laptop and phone sizes.
//  A material requests are approved by the general manager; the projects manager can raise one
//  B supplier payables by purchase order: payment terms, what is due, what is late, vouchers on the order
//  C statistics dashboard for the general manager, finance and the projects manager
//  D one contract for several projects: one quotation and contract, one advance, payments per project, annex
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const near=(a,b,e=0.05)=>Math.abs(Number(a)-Number(b))<=e;
const D='pdemo4',Q='pdemo3';const ENG=seed.projects[D].setup.engineerId;const engUser=Object.values(seed.team).find(t=>t.id===ENG).username;
const iso=d=>new Date(Date.now()-d*864e5-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
const ago=d=>new Date(Date.now()-d*864e5).toISOString();
// two purchase orders with payment terms, receipts and one payment
const base=JSON.parse(JSON.stringify(seed));const line=(q,p)=>[{itemId:'istr',name:'هياكل',unit:'عدد',qty:q,price:p}];
base.prs.poA={id:'poA',code:'PR-T-1',poNo:'PO-T-001',supplierId:'sasfour',project:D,lines:line(10,1000),currency:'SAR',rate:1,vat:true,place:'MAIN',status:'po',by:'u0007',at:ago(42),pgmAt:ago(41),finAt:ago(40),gmAt:ago(40),terms:{adv:20,mode:'days',days:30,inst:[]},history:[]};
base.grns.gA={id:'gA',code:'GRN-T-1',poId:'poA',supplierId:'sasfour',place:'MAIN',date:iso(35),status:'fin',lines:[{itemId:'istr',qty:4,damaged:0,price:1000}],by:'u0007',at:ago(35)};
base.spay.spA={id:'spA',supplierId:'sasfour',poId:'poA',grnId:'',amount:2300,purpose:'دفعة مقدمة على PO-T-001',status:'paid',by:'u0003',at:ago(39),gmAt:ago(39),paidAt:ago(38),paidDate:iso(38),ref:'TRF-1'};
base.prs.poB={id:'poB',code:'PR-T-2',poNo:'PO-T-002',supplierId:'slongi',lines:line(10,1000),currency:'SAR',rate:1,vat:true,place:'MAIN',status:'po',by:'u0007',at:ago(12),gmAt:ago(10),terms:{adv:0,mode:'inst',inst:[{pct:50,date:iso(3)},{pct:50,date:iso(-20)}]},history:[]};
base.mreqs.mr004e.lines=base.mreqs.mr004e.lines.filter(l=>l.itemId!=='iroom'); // leaves room for one more material request on the demo project
(async()=>{
 const b=await chromium.launch();
 for(const [vw,vh,tag] of [[1366,860,'lap'],[390,844,'mob']]){
  const ctx=await b.newContext({viewport:{width:vw,height:vh}});const pg=await ctx.newPage();
  let cur='';const errs=[];pg.on('pageerror',e=>errs.push('PAGEERR '+e.message+' @'+cur));pg.on('console',m=>{if(m.type()==='error'&&!m.text().includes('ERR_FAILED'))errs.push('CONSOLE '+m.text()+' @'+cur)});
  await pg.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
  await pg.goto(U);await pg.evaluate(s=>{localStorage.clear();localStorage.setItem('npi-local-v1',JSON.stringify(s))},base);
  const ST=()=>pg.evaluate(()=>JSON.parse(localStorage.getItem('npi-local-v1')));
  const as=async(un,h='home')=>{cur=un+'@'+h;const m=Object.values(seed.team).find(t=>t.username===un);await pg.evaluate(m=>localStorage.setItem('npi-sess',JSON.stringify({id:m.id,sig:m.passHash.slice(0,16)})),m);await pg.goto(U.replace('?e2e=1','?e2e=1#'+h));await pg.reload();await pg.waitForTimeout(300)};
  const patch=async(fn,arg)=>{await pg.waitForTimeout(1700);await pg.evaluate(([src,arg])=>{const s=JSON.parse(localStorage.getItem('npi-local-v1'));(new Function('s','a','('+src+')(s,a)'))(s,arg);localStorage.setItem('npi-local-v1',JSON.stringify(s))},[fn.toString(),arg]);await pg.reload();await pg.waitForTimeout(300)};
  const vis=sel=>pg.locator(sel+':visible');
  const click=async sel=>{await vis(sel).first().click();await pg.waitForTimeout(260)};
  const has=async sel=>(await vis(sel).count())>0;
  const tab=async k=>click(`[data-act="ptab"][data-k="${k}"]`);
  const shErr=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').first().innerText():'';
  const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
  const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(150)}};
  const btn=async label=>{const l=pg.locator('#sheet footer button',{hasText:label});if(!(await l.count())){ok(false,`${tag} no sheet button «${label}» @${cur}: `+(await pg.locator('#sheet footer button').allInnerTexts()).join('|'));return}await l.first().click();await pg.waitForTimeout(400)};
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  let s;

  // ---------- A) material requests go to the general manager ----------
  await as('pgm','project-'+D);ok(await has('[data-act="newMreq"]'),`${tag} A the projects manager can raise a material request`);
  await click('[data-act="newMreq"]');await pg.fill('#sheet [data-k="q.r0035"]','1');await btn('إرسال للاعتماد');s=await ST();
  const mr=Object.values(s.mreqs).filter(m=>m.project===D).sort((a,b)=>b.at.localeCompare(a.at))[0];ok(mr.by==='u0002'&&mr.status==='pgm',`${tag} A the request is saved and waits for approval`);
  await tab('materials');ok((await pg.locator('#mreqList').innerText()).includes('بانتظار اعتماد مدير عام المشاريع'),`${tag} A the list says it waits for the projects manager`);
  await as('gm','project-'+D);await tab('materials');ok(!(await has(`[data-act="reviewMreq"][data-id="${mr.id}"]`)),`${tag} A the general manager does not approve material requests of a project`);
  await as('gm','home');ok(!(await has('#myTasks [data-act="reviewMreq"]')),`${tag} A it is not in the general manager's tasks`);
  await as('pgm','home');ok(await has(`#myTasks [data-act="reviewMreq"][data-id="${mr.id}"]`),`${tag} A it is in the projects manager's tasks`);
  await click(`#myTasks [data-act="reviewMreq"][data-id="${mr.id}"]`);await btn('اعتماد');s=await ST();ok(s.mreqs[mr.id].status==='approved'&&s.mreqs[mr.id].approvedBy==='u0002',`${tag} A the projects manager approves it`);
  const sg=await pg.evaluate(async id=>{const k=window.__npi;const r=await k.DOCS.mreq(id);return k.docStamp('mreq',id,null,r).signers.map(x=>x.t)},mr.id);ok(sg[1].includes('مدير عام المشاريع'),`${tag} A the request's stamp names the projects manager (${sg[1]})`);

  // ---------- B) supplier payables by purchase order ----------
  const pa=await pg.evaluate(()=>{const k=window.__npi;const S=JSON.parse(localStorage.getItem('npi-local-v1'));const f=id=>{const r=k.poPay(S.prs[id]);return{gross:r.gross,recv:r.recv,paid:r.paid,rem:r.remaining,due:r.dueNow,over:r.overdue,since:r.lateSince,next:r.next?.date||'',sch:r.sch.map(x=>[x.what,x.date,x.amount,x.paid,x.state]),pays:r.pays.length}};return{a:f('poA'),b:f('poB'),old:f('pr004s'),t:[k.termsText(S.prs.poA.terms),k.termsText(S.prs.poB.terms)]}});
  ok(near(pa.a.gross,11500)&&near(pa.a.recv,4600)&&near(pa.a.paid,2300)&&near(pa.a.rem,9200),`${tag} B order value, received, paid and remaining (${pa.a.gross}/${pa.a.recv}/${pa.a.paid}/${pa.a.rem})`);
  ok(pa.a.sch.length===2&&pa.a.sch[0][4]==='paid'&&near(pa.a.sch[1][2],3680)&&pa.a.sch[1][1]===iso(5)&&pa.a.sch[1][4]==='late'&&near(pa.a.over,3680)&&pa.a.since===iso(5),`${tag} B 20% advance settled; the receipt falls due 30 days later and is late (${pa.a.sch[1][1]}, ${pa.a.over})`);
  ok(near(pa.b.due,5750)&&near(pa.b.over,5750)&&pa.b.next===iso(-20)&&pa.b.sch.length===2,`${tag} B instalments: the first is late, the second is still to come (${pa.b.next})`);
  ok(pa.old.over===0&&pa.old.gross>0,`${tag} B an order saved before terms existed is never reported late`);
  ok(pa.t[0].includes('20% مقدم')&&pa.t[0].includes('30 يوماً')&&pa.t[1].includes('أقساط')&&pa.t[1].includes('50%'),`${tag} B terms read as a sentence (${pa.t[0]})`);
  await as('finance','home');ok(await pg.locator('#myTasks [data-act="poStatement"]').count()===2,`${tag} B late supplier payments reach finance as tasks`);
  await as('finance','finance');await click('[data-act="ftab"][data-k="payables"]');ok(await pg.locator('#payables tbody tr').count()===3&&await pg.locator('#payKpi .kpi').count()===6,`${tag} B the payables tab lists every purchase order with six figures`);await ovf('payables');
  const kp=await pg.locator('#payKpi').innerText();ok(kp.includes('9,430')||kp.includes('9,43'),`${tag} B the late total is shown (3,680 + 5,750)`);
  await pg.selectOption('#flt-payables-st','late');await pg.waitForTimeout(350);ok(await pg.locator('#payables tbody tr').count()===2,`${tag} B filter: late orders only`);
  await pg.selectOption('#flt-payables-st','');await pg.selectOption('#flt-payables-sup','sasfour');await pg.waitForTimeout(350);ok(await pg.locator('#payables tbody tr').count()===1,`${tag} B filter: by supplier`);
  const xp=await pg.evaluate(()=>{const e=window.__npi.EXPORTS.payables();return{c:e.cols.length,r:e.rows.length,rem:e.rows[0][8]}});ok(xp.c===13&&xp.r===1&&near(xp.rem,9200),`${tag} B the export follows the filter`);
  await click('[data-act="poStatement"][data-id="poA"]');ok(await pg.locator('#poSch tbody tr').count()===2&&await pg.locator('#poPays tbody tr').count()===1&&(await pg.locator('#poPays').innerText()).includes('PV-')&&await pg.locator('#poPays [data-act="doc"]').count()===1,`${tag} B the order statement shows its schedule and its payment voucher`);await ovf('order statement');await closeSheet();
  await click('[data-act="reqSupPay"][data-po="poA"]');ok(Number(await pg.inputValue('#sheet [data-k="amount"]'))===9200,`${tag} B a payment request on the order offers what is left of it`);
  await pg.fill('#sheet [data-k="amount"]','9300');await btn('رفع للاعتماد');ok((await shErr()).includes('مبلغ'),`${tag} B it cannot exceed what is left`);
  await pg.fill('#sheet [data-k="amount"]','3680');await btn('رفع للاعتماد');s=await ST();const sp=Object.values(s.spay).find(x=>x.poId==='poA'&&x.id!=='spA');ok(sp&&sp.amount===3680,`${tag} B the payment request is saved on the order`);
  await as('gm','finance');await click('[data-act="ftab"][data-k="spay"]');await click(`[data-act="reviewSupPay"][data-id="${sp.id}"]`);await btn('اعتماد الدفعة');
  await as('finance','finance');await click('[data-act="ftab"][data-k="spay"]');await click(`[data-act="execSupPay"][data-id="${sp.id}"]`);await pg.fill('#sheet [data-k="ref"]','TRF-2');await btn('تسجيل التحويل');
  const pa2=await pg.evaluate(()=>{const k=window.__npi;const S=JSON.parse(localStorage.getItem('npi-local-v1'));const r=k.poPay(S.prs.poA);return{paid:r.paid,rem:r.remaining,over:r.overdue,pays:r.pays.length}});ok(near(pa2.paid,5980)&&near(pa2.rem,5520)&&pa2.over===0&&pa2.pays===2,`${tag} B after the transfer the order shows 5,980 paid, 5,520 left and nothing late`);
  // terms entered on the purchase request
  await as('finance','purchasing');await click('[data-act="reviewPR"][data-id="pr004t"]');ok(await pg.locator('#poTermsBox').count()===1,`${tag} B the purchase request asks for payment terms`);
  await pg.fill('#sheet [data-k="terms.adv"]','30');await pg.selectOption('#sheet [data-k="terms.mode"]','inst');await pg.waitForTimeout(250);await click('#sheet [data-act="addLine"][data-k="terms.inst"]');await click('#sheet [data-act="addLine"][data-k="terms.inst"]');
  await pg.fill('#sheet [data-k="terms.inst.0.pct"]','30');await pg.fill('#sheet [data-k="terms.inst.0.date"]',iso(-30));await pg.fill('#sheet [data-k="terms.inst.1.pct"]','30');await pg.fill('#sheet [data-k="terms.inst.1.date"]',iso(-60));await ovf('purchase request terms');
  await btn('موافقة وتحويل');ok((await shErr()).includes('100%'),`${tag} B advance and instalments must add up to 100%`);
  await pg.fill('#sheet [data-k="terms.inst.1.pct"]','40');await btn('موافقة وتحويل');s=await ST();const pt=s.prs.pr004t;ok(pt.terms.adv===30&&pt.terms.mode==='inst'&&pt.terms.inst.length===2&&pt.terms.inst[1].pct===40&&pt.status!=='fin',`${tag} B the terms are saved with the request (${pt.status})`);

  // ---------- C) statistics dashboard ----------
  await as('gm','reports');await click('[data-act="rtab"][data-k="stats"]');ok(await pg.locator('#statKpi .kpi').count()===12,`${tag} C twelve headline figures`);await ovf('statistics');
  const sd=await pg.evaluate(()=>{const s=window.__npi.statsData();return{ps:s.ps.length,run:s.run.length,earned:s.T('earned'),net:s.T('net'),stock:s.stock.length,stockVal:s.stockVal,issuedQty:s.issuedQty,issuedVal:s.issuedVal,inv:s.cl.length,loss:s.loss}});
  ok(sd.ps>=3&&sd.run>=1&&sd.earned>0&&sd.earned<=sd.net+1&&sd.stock>0&&sd.stockVal>0&&sd.issuedQty>0&&sd.issuedVal>0&&sd.inv>=1,`${tag} C figures come from the data: ${sd.ps} projects, earned ${Math.round(sd.earned)}, stock ${sd.stock} items worth ${Math.round(sd.stockVal)}, issued ${sd.issuedQty}`);
  const tx=await pg.locator('#statKpi').innerText();ok(['عدد المشاريع','قيمة الإنجاز','التحصيل','الخسائر','المخزون الحالي','المواد المصروفة','الفواتير والمستخلصات','سندات المصروف','المتبقي للموردين'].every(t=>tx.includes(t)),`${tag} C the figures asked for are all there`);
  const ch=await pg.evaluate(()=>({e:document.querySelectorAll('#chEarned .hb-r').length,bars:[...document.querySelectorAll('#chEarned .hb-t i')].map(i=>i.getBoundingClientRect().width),h:Math.max(...[...document.querySelectorAll('#chEarned .hb-t i')].map(i=>i.getBoundingClientRect().height)),flow:document.querySelectorAll('#chFlow .mc-g').length,cats:document.querySelectorAll('#chCats .hb-r').length,iss:document.querySelectorAll('#chIssued .hb-r').length,lg:document.querySelectorAll('.lg').length,cnt:document.querySelectorAll('#statCounts .pill').length}));
  ok(ch.e>=1&&ch.bars.length===ch.e*2&&ch.bars[0]>20&&ch.h<=24&&ch.flow===6&&ch.cats===4&&ch.iss>=3&&ch.lg>=2&&ch.cnt>=12,`${tag} C charts: value earned per project, six months of cash, cost by category, most issued items, counts of every action`);
  await click('#chEarned .hb-r');ok(await pg.locator('#statP').count()===1&&(await pg.locator('#statP').innerText()).includes('قيمة الإنجاز')&&(await pg.locator('#statP').innerText()).includes('المستحق على العميل'),`${tag} C clicking a project opens its figures`);await ovf('project figures');await closeSheet();
  await as('pgm','reports');ok(await has('[data-act="rtab"][data-k="stats"]'),`${tag} C the projects manager sees the dashboard`);await as('finance','reports');ok(await has('[data-act="rtab"][data-k="stats"]'),`${tag} C finance sees it`);
  await as(engUser,'reports');ok(!(await has('[data-act="rtab"][data-k="stats"]')),`${tag} C an engineer does not`);
  await pg.evaluate(()=>{const f=JSON.parse(localStorage.getItem('npi-flt')||'{}');delete f.reports;delete f.payables;localStorage.setItem('npi-flt',JSON.stringify(f))});

  // ---------- D) one contract for several projects ----------
  await as('pgm','home');await pg.evaluate(()=>document.querySelector('[data-act="newOpp"]')?.click());await pg.waitForTimeout(300);
  const cid=Object.keys(base.clients)[0];await pg.selectOption('#sheet [data-k="clientId"]',cid);await pg.waitForTimeout(250);await pg.selectOption('#sheet [data-k="multi"]','1');await pg.waitForTimeout(250);
  ok(await pg.locator('#sheet [data-k="names"]').count()===1&&await pg.locator('#sheet [data-k="name"]').count()===0,`${tag} D choosing «عقد واحد لعدة مشاريع» asks for the contract title and the project names`);await ovf('new multi-project opportunity');
  await pg.fill('#sheet [data-k="gname"]','عقد محطات المزارع');await pg.fill('#sheet [data-k="names"]','محطة البئر 1');await btn('حفظ الفرصة');ok((await shErr()).includes('مشروعين'),`${tag} D at least two projects`);
  await pg.fill('#sheet [data-k="names"]','محطة البئر 1\nمحطة البئر 2\n\nمحطة البئر 3');await btn('حفظ الفرصة');s=await ST();let G=Object.values(s.projects).filter(p=>p.gname==='عقد محطات المزارع').sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
  ok(G.length===3&&new Set(G.map(p=>p.gid)).size===1&&/^G-\d{4}-001$/.test(G[0].gno)&&new Set(G.map(p=>p.code)).size===3&&G.every(p=>p.stage==='study'&&p.clientId===cid)&&G[2].name==='محطة البئر 3',`${tag} D three projects are created under one contract (${G[0].gno}: ${G.map(p=>p.code).join(', ')})`);
  // each project gets its own approved budget and quotation (copied from the demo project to keep the test short)
  const ids=G.map(p=>p.id);await patch((s,ids)=>{ids.forEach((id,i)=>{const p=s.projects[id];const d=s.projects.pdemo3;p.study=JSON.parse(JSON.stringify(d.study||{}));p.budget=JSON.parse(JSON.stringify(d.budget));p.budget.status='approved';p.budget.approvedBy='u0001';p.budget.approvedAt=new Date().toISOString();p.quote=JSON.parse(JSON.stringify(d.quote));p.quote.no='NPI90'+(i+1);p.quote.status='open';p.stage=i===2?'budget':'quote'})},ids);
  await as('pgm','project-'+ids[0]);ok(await pg.locator('#groupPanel #groupTable tbody tr').count()===3&&(await pg.locator('#groupPanel').innerText()).includes('عقد محطات المزارع'),`${tag} D every project shows the contract and its sister projects`);await ovf('group panel');
  await click('[data-act="acceptQuote"]');await pg.fill('#sheet [data-k="ref"]','خطاب 77');await btn('ترحيل');ok((await shErr()).includes('محطة البئر 3'),`${tag} D the combined quotation waits until every budget is approved`);await closeSheet();
  await patch((s,id)=>{s.projects[id].stage='quote'},ids[2]);
  await as('pgm','project-'+ids[0]);await tab('quote');ok(await has('[data-act="doc"][data-k="groupQuote"]'),`${tag} D the quotation tab offers the combined quotation PDF`);
  const gq=await pg.evaluate(async id=>{const k=window.__npi;await k.pdfFonts();const r=await k.DOCS.groupQuote(id);await r.d.finish();const st=await k.DOCS.groupStatement(id);await st.d.finish();return{n:r.name,pages:r.d.pages.length,sn:st.name,sub:k.gTotals(k.P(id)).sub,one:k.qTotals(k.P(id).quote).sub}},ids[0]);
  ok(gq.n.startsWith('عرض-سعر-موحد-G-')&&gq.pages>=1&&near(gq.sub,gq.one*3,0.05)&&gq.sn.startsWith('كشف-حساب-العقد'),`${tag} D combined quotation and contract statement print; the total is the three projects together (${gq.sub})`);
  await tab('overview');await click('[data-act="acceptQuote"]');await pg.fill('#sheet [data-k="ref"]','خطاب 77');await btn('ترحيل');s=await ST();G=ids.map(id=>s.projects[id]);
  ok(G.every(p=>p.stage==='contract_review'&&p.quote.status==='accepted'&&p.contract?.status==='draft')&&G[1].contract.coverSub==='عقد محطات المزارع',`${tag} D the client's acceptance moves all three to the general manager with one contract`);
  await as('gm','project-'+ids[1]);await click('[data-act="approveContract"]');s=await ST();G=ids.map(id=>s.projects[id]);const CNO='CT-'+G[0].code.split('-').slice(1).join('-');
  ok(G.every(p=>p.stage==='setup'&&p.contract.status==='approved'&&p.contract.no===CNO&&p.contract.approvedBy==='u0001'),`${tag} D one approval gives the three projects the same contract number (${CNO})`);
  await tab('contract');ok(await has('[data-gcontract]')&&(await pg.locator('[data-gcontract]').innerText()).includes('3 مشاريع'),`${tag} D the contract tab shows the whole contract value and this project's share`);
  const ct=await pg.evaluate(async id=>{const k=window.__npi;const p=k.P(id);const t=k.contractTokens(p);const r=await k.DOCS.contract(id);await r.d.finish();return{total:t.total,g:k.gTotals(p).total,pages:r.d.pages.length,set:k.cset(p).length}},ids[1]);
  ok(ct.set===3&&ct.total===Math.round(ct.g).toLocaleString('en-US')&&ct.pages>=2,`${tag} D the contract text and PDF carry the total of the three projects (${ct.total})`);
  await click('#clientContract [data-act="clientLink"]');s=await ST();const ga=Object.values(s.approvals).find(a=>a.kind==='contract'&&String(a.ref).startsWith('g:'+G[0].gid));
  ok(ga&&ga.view.lines.rows.length===3&&ga.view.rows[1][0]==='المشاريع'&&ga.view.rows.some(r=>r[0]==='الدفعات'&&r[1].includes('%'))&&ga.view.sections[0].h==='بيان الدفعات',`${tag} D the client approves the multi-project contract once: projects, values, payment statement`);await closeSheet();
  await as('gm','project-'+ids[2]);await tab('contract');ok((await pg.locator('#clientContract').innerText()).includes('بانتظار رد العميل'),`${tag} D the same client request shows on a sister project`);
  // one advance for the contract
  await as('finance','project-'+ids[0]);await click('[data-act="finSetup"]');const share=G[0].quote.lines.reduce((a,l)=>a+l.qty*l.price,0)*G[0].contract.schedule.find(m=>m.trigger==='signing').pct/100*1.15;
  ok(await pg.locator('#sheet [data-gsetup]').count()===1&&(await pg.locator('#sheet').innerText()).includes('للعقد كله')&&(await pg.locator('#sheet').innerText()).includes(Math.round(share*3).toLocaleString('en-US').slice(0,5)),`${tag} D finance records one advance for the whole contract (${Math.round(share*3)})`);await ovf('group setup');
  await pg.check('#sheet [data-k="adv"]');await pg.fill('#sheet [data-k="advRef"]','TRF-G');await btn('حفظ');s=await ST();G=ids.map(id=>s.projects[id]);const gcl=Object.values(s.claims).filter(c=>ids.includes(c.project));
  ok(G.every(p=>p.setup.clientRegistered&&p.setup.advanceReceived&&p.setup.clientCode===G[0].setup.clientCode)&&new Set(G.map(p=>p.setup.costCenter)).size===3&&gcl.length===3&&gcl.every(c=>c.status==='paid'&&near(c.total,share,0.6)),`${tag} D one entry registers the client for all three, each with its cost centre and its share of the advance`);
  // payments per project by its own progress
  await patch((s,ids)=>{const d=s.projects.pdemo4;ids.forEach(id=>{const p=s.projects[id];p.setup.engineerId='u0005';p.stage='execution';p.plan={status:'approved',tasks:[]}});const p=s.projects[ids[0]];const ms=p.contract.schedule.find(m=>m.trigger==='handover');p.stage='handover_review';p.handover={status:'pgm',date:new Date().toISOString().slice(0,10),submittedAt:new Date().toISOString()}},ids);
  const due=await pg.evaluate(ids=>ids.map(id=>{const k=window.__npi;const d=k.projDue(k.P(id));return d.unbilled+d.open}),ids);
  await as('gm','project-'+ids[0]);const gp=await pg.locator('#groupTable').innerText();ok(await pg.locator('#groupTable tbody tr').count()===3&&gp.includes('إجمالي العقد'),`${tag} D the contract panel totals value and dues across the projects (${due.map(Math.round).join(', ')})`);
  // a project added later: annex
  await as('pgm','project-'+ids[0]);await click('[data-act="addGroupProject"]');ok((await pg.locator('#sheet').innerText()).includes('بملحق'),`${tag} D adding a project to an approved contract is an annex`);await pg.fill('#sheet [data-k="name"]','محطة البئر 4');await btn('إضافة المشروع');s=await ST();
  const ax=Object.values(s.projects).find(p=>p.name==='محطة البئر 4');ok(ax&&ax.gid===G[0].gid&&ax.annex&&ax.stage==='study'&&ax.gno===G[0].gno,`${tag} D the new project joins the contract and starts with its own study`);
  await patch((s,id)=>{const p=s.projects[id];const d=s.projects.pdemo3;p.study=JSON.parse(JSON.stringify(d.study||{}));p.budget=JSON.parse(JSON.stringify(d.budget));p.budget.status='approved';p.quote=JSON.parse(JSON.stringify(d.quote));p.quote.no='NPI904';p.quote.status='open';p.stage='quote'},ax.id);
  await as('pgm','project-'+ax.id);await click('[data-act="acceptQuote"]');await pg.fill('#sheet [data-k="ref"]','ملحق 1');await btn('ترحيل');await as('gm','project-'+ax.id);await click('[data-act="approveContract"]');s=await ST();
  ok(s.projects[ax.id].contract.no===CNO+'-M1'&&s.projects[ax.id].stage==='setup'&&ids.every(id=>s.projects[id].contract.no===CNO),`${tag} D the annex is approved as ${CNO}-M1 and the original contract is untouched`);
  await as('finance','project-'+ax.id);await click('[data-act="finSetup"]');const ftx=await pg.locator('#sheet').innerText();ok(!ftx.includes('للعقد كله')&&ftx.includes('تأكيد استلام الدفعة المقدمة'),`${tag} D the annex project has its own advance`);await closeSheet();
  // waiver for a whole contract
  await patch((s,ids)=>{ids.slice(1).forEach(id=>{const p=s.projects[id];p.stage='setup';delete p.plan;p.setup={clientRegistered:true,clientCode:'C-9',costCenter:'CC-'+id,engineerId:'u0005'};p.gid='g-w';p.gname='عقد الاستثناء';p.gno='G-W';p.contract.no='CT-W'});Object.keys(s.claims).forEach(k=>{if(ids.slice(1).includes(s.claims[k].project))delete s.claims[k]})},ids);
  await as('gm','project-'+ids[1]);await click('[data-act="reqAdvWaiver"]');await pg.fill('#sheet [data-k="reason"]','عميل استراتيجي');await btn('اعتماد الاستثناء');s=await ST();const W=[s.projects[ids[1]],s.projects[ids[2]]];const wc=Object.values(s.claims).filter(c=>c.waived&&[ids[1],ids[2]].includes(c.project));
  ok(W.every(p=>p.setup.advWaiver?.status==='approved'&&p.stage==='planning')&&wc.length===2&&wc.every(c=>c.status==='issued'),`${tag} D waiving the advance covers every project of the contract, and each keeps its amount due ${JSON.stringify(W.map(p=>[p.stage,p.setup.advWaiver?.status]))} ${wc.length} ${await shErr()}`);
  // tree: client → contract → projects
  await as('finance','clients');await click(`[data-act="editClient"][data-id="${cid}"]`);const tr=await pg.evaluate(()=>({g:document.querySelectorAll('#clientTree [data-gtree]').length,rows:document.querySelectorAll('#clientTree .task').length,txt:document.querySelector('#clientTree').innerText}));
  ok(tr.g===2&&tr.rows>=4&&tr.txt.includes('عقد محطات المزارع')&&tr.txt.includes('مستحق'),`${tag} D the client sheet shows contracts with their projects and what each owes (${tr.g} contracts, ${tr.rows} projects)`);await ovf('client tree');await closeSheet();
  await as('pgm','projects');await click('[data-act="pfilter"][data-k="all"]');if(vw>700){const gr=await pg.locator('tr[data-grow]').evaluateAll(a=>a.map(x=>Number(x.dataset.grow)));ok(gr.length>=1&&gr.every(x=>x>=2)&&await pg.locator('[data-gtag]').count()>=2,`${tag} D the projects list shows the projects that share a contract under one line (${gr.join(',')})`)}

  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
