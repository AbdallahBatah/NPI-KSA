// Payments on account from clients (local preview mode), laptop and phone sizes.
//  - finance records a payment for a saved client at any stage, earmarks it for one or several of his projects or
//    leaves it as the client's balance, and gets a receipt voucher; it is kept in the client's file;
//  - when a claim is issued the system proposes settling it from the payments on account, the accountant confirms
//    or changes the amount; the money earmarked for the project is used before the client's free balance;
//  - a settlement is not a second receipt; the advance of a contract can be settled from payments on account;
//  - the distribution can be changed later, never below what was settled; the free balance can be handed back.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
const D='pdemo4',C='cdemo4';
{const p=JSON.parse(JSON.stringify(seed.projects[D]));Object.assign(p,{id:'pset',code:'NPI-2026-099',name:'مشروع تحت التجهيز',stage:'setup',setup:{engineerId:'u0005'},log:[],createdAt:'2026-11-01T08:00:00.000Z'});delete p.plan;delete p.handover;delete p.materialsDone;p.contract={...p.contract,no:'CT-2026-099'};seed.projects.pset=p}
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const near=(a,b,e=0.05)=>Math.abs(Number(a)-Number(b))<=e;
(async()=>{
 const b=await chromium.launch();
 for(const [vw,vh,tag] of [[1366,860,'lap'],[390,844,'mob']]){
  const ctx=await b.newContext({viewport:{width:vw,height:vh}});const pg=await ctx.newPage();
  let cur='';const errs=[];pg.on('pageerror',e=>errs.push('PAGEERR '+e.message+' @'+cur));pg.on('console',m=>{if(m.type()==='error'&&!m.text().includes('ERR_FAILED'))errs.push('CONSOLE '+m.text()+' @'+cur)});
  await pg.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
  await pg.goto(U);await pg.evaluate(s=>{localStorage.clear();localStorage.setItem('npi-local-v1',JSON.stringify(s))},seed);
  const ST=()=>pg.evaluate(()=>JSON.parse(localStorage.getItem('npi-local-v1')));
  const as=async(un,h='home')=>{cur=un+'@'+h;const m=Object.values(seed.team).find(t=>t.username===un);await pg.evaluate(m=>localStorage.setItem('npi-sess',JSON.stringify({id:m.id,sig:m.passHash.slice(0,16)})),m);await pg.goto(U.replace('?e2e=1','?e2e=1#'+h));await pg.reload();await pg.waitForTimeout(300)};
  const vis=sel=>pg.locator(sel+':visible');
  const click=async sel=>{await vis(sel).first().click();await pg.waitForTimeout(300)};
  const has=async sel=>(await vis(sel).count())>0;
  const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
  const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(200)}};
  const btn=async label=>{const l=pg.locator('#sheet footer button',{hasText:label});if(!(await l.count())){ok(false,`${tag} no sheet button «${label}» @${cur}: `+(await pg.locator('#sheet footer button').allInnerTexts()).join('|'));return}await l.first().click();await pg.waitForTimeout(700)};
  const err=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').last().innerText():'';
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const npi=(fn,...a)=>pg.evaluate(([fn,a])=>{const f=new Function('n','a','return ('+fn+')(n,...a)');return f(window.__npi,a)},[fn,a]);
  const ftab=async k=>click(`[data-act="ftab"][data-k="${k}"]`);
  const fill=async(k,v)=>{await pg.fill(`#sheet [data-k="${k}"]`,String(v));await pg.waitForTimeout(120)};
  const pays=s=>Object.values(s.cpay||{}).sort((a,b)=>String(a.at).localeCompare(String(b.at)));
  let s,r,y;

  // ---------- A. who records ----------
  await as('pgm','finance');await ftab('oa');ok(await has('#oaList')&&!(await has('#oaNewBtn')),`${tag} A the projects manager sees the payments on account but cannot record one`);
  await as('gm','finance');await ftab('oa');ok(!(await has('#oaNewBtn')),`${tag} A nor the general manager: recording is for finance`);
  await as('finance','finance');await ftab('oa');ok(await has('#oaNewBtn'),`${tag} A finance has «دفعة على الحساب»`);await ovf('payments on account tab');

  // ---------- B. recording: part earmarked for a project, the rest left as the client's balance ----------
  await click('#oaNewBtn');await fill('amount','100000');await btn('حفظ الدفعة');ok((await err()).includes('اختر العميل'),`${tag} B a client must be chosen from the saved clients`);
  await pg.selectOption('#sheet [data-k="clientId"]',C);await pg.waitForTimeout(300);ok(await pg.locator('#oaDist tbody tr').count()===2,`${tag} B the client's two projects are listed for the distribution`);await ovf('new payment sheet');
  await fill('al.'+D,'150000');await btn('حفظ الدفعة');ok((await err()).includes('أكبر من المبلغ'),`${tag} B distributing more than was received is refused`);
  await fill('al.'+D,'60000');await pg.waitForTimeout(200);r=(await pg.locator('#sheet .tot').last().innerText()).replace(/\s+/g,' ');ok(r.includes('60,000')&&r.includes('40,000'),`${tag} B 60,000 for the project, 40,000 left as the client's balance`);
  await fill('ref','TRF-7001');await btn('حفظ الدفعة');s=await ST();y=pays(s)[0];
  ok(!!y&&/^OA-\d{4}-001$/.test(y.code)&&y.clientId===C&&near(y.amount,100000)&&y.alloc.length===1&&y.alloc[0].project===D&&near(y.alloc[0].amount,60000)&&!y.applied.length,`${tag} B the payment ${y?.code} is saved in the client's file`);
  ok(s.projects[D].log.some(l=>JSON.stringify(l).includes('دفعة على الحساب')),`${tag} B the project log records its share`);
  r=await npi(`(n,id)=>{const d=n.DOCS.oaReceipt(id);return d.d.pages.length>=1&&d.name.includes('OA-')}`,y.id);ok(r===true,`${tag} B it has a receipt voucher`);
  ok(near(await npi(`(n,p)=>n.oaAvail(p)`,D),100000)&&near(await npi(`(n,p)=>n.oaAvail(p)`,'pset'),40000)&&near(await npi(`(n,p)=>n.oaAvail(p)`,'pdemo1'),0),`${tag} B available: 100,000 for the project, 40,000 for the client's other project, nothing for another client`);
  await as('finance','finance');await ftab('oa');r=(await pg.locator('#oaList').innerText()).replace(/\s+/g,' ');ok(r.includes(y.code)&&r.includes('رصيد للعميل: 40,000')&&r.includes('100,000'),`${tag} B the list shows the payment, its distribution and its balance`);
  await ftab('receipts');ok((await pg.locator('#receipts').innerText()).includes(y.code),`${tag} B it is a receipt voucher in the receipts list`);

  // ---------- C. the client's file and the project ----------
  await as('finance','clients');await vis(`[data-act="editClient"][data-id="${C}"]`).first().click({position:{x:12,y:12}});await pg.waitForTimeout(400);r=(await pg.locator('#sheet').innerText()).replace(/\s+/g,' ');ok(r.includes('دفعات على الحساب')&&r.includes(y.code)&&r.includes('الرصيد')&&await has('#sheet [data-act="oaNew"]'),`${tag} C the client's card lists his payments on account and the balance`);await ovf('client card');await closeSheet();
  await as('finance','project-'+D);await click('[data-act="ptab"][data-k="claims"]');r=(await pg.locator('#oaProject').innerText()).replace(/\s+/g,' ');ok(r.includes('المتاح للتسوية')&&r.includes('100,000')&&r.includes('60,000'),`${tag} C the project's payments tab shows what is available for it`);

  // ---------- C2. the payment is deducted from what the client owes and shows in the cash flows ----------
  r=await npi(`(n,p)=>{const du=n.projDue(n.P(p));const f=n.flowNet().filter(x=>x.p.id===p);return{oa:du.oa,net:n.duNet(du),gross:du.open+du.unbilled,rows:f.map(x=>[x.rem,x.cover,x.net]),cash:n.oaCash().reduce((t,x)=>t+x.v,0)}}`,D);
  ok(near(r.oa,60000)&&near(r.gross-r.net,60000),`${tag} C2 the project owes 60,000 less: ${Math.round(r.gross)} → ${Math.round(r.net)}`);
  ok(r.rows.length===2&&near(r.rows[0][1],100000)&&near(r.rows[0][2],r.rows[0][0]-100000)&&near(r.rows[1][1],0),`${tag} C2 the expected cash flow of the next payment falls by the whole 100,000 (project share, then the client's balance)`);
  ok(near(r.cash,100000),`${tag} C2 the 100,000 counts as cash received on its date`);
  await as('finance','finance');await ftab('flow');r=(await pg.locator('#flowOA').innerText()).replace(/\s+/g,' ');ok(r.includes('مدفوع مقدماً على الحساب')&&r.includes('100,000')&&(await pg.locator('#flowTable thead').innerText()).includes('الصافي المتوقع'),`${tag} C2 the cash-flow screen shows what is paid on account and the net expected`);await ovf('cash flows');
  r=await npi(`n=>{const e=n.EXPORTS.flow();return{cols:e.cols.length,cover:e.rows.reduce((t,x)=>t+x[9],0)}}`);ok(r.cols===11&&near(r.cover,100000),`${tag} C2 and so does its export`);
  await as('finance','clients');await vis(`[data-act="editClient"][data-id="${C}"]`).first().click({position:{x:12,y:12}});await pg.waitForTimeout(400);r=(await pg.locator('#oaClientDue').innerText()).replace(/\s+/g,' ');ok(r.includes('صافي المستحق على العميل')&&r.includes('100,000'),`${tag} C2 the client's card shows what he owes after his payments on account`);await closeSheet();

  // ---------- D. a claim is issued: the system proposes the settlement, the accountant changes the amount ----------
  await as('finance','finance');await click(`[data-act="issueClaim"][data-id="${D}"]`);await fill('no','INV-7001');await btn('إصدار');await pg.waitForTimeout(700);
  ok(await sheetOpen()&&(await pg.locator('#sheet').innerText()).includes('تسوية من دفعات على الحساب')&&near(await pg.inputValue('#sheet [data-k="amount"]'),100000),`${tag} D after issuing the claim the settlement is proposed with 100,000`);await ovf('settlement sheet');
  await fill('amount','120000');await btn('تأكيد التسوية');ok((await err()).includes('الحد الأقصى'),`${tag} D more than is available is refused`);
  await fill('amount','70000');await btn('تأكيد التسوية');s=await ST();const cl=Object.values(s.claims).find(c=>c.invoiceNo==='INV-7001');y=pays(s)[0];
  ok(cl.payments.length===1&&near(cl.payments[0].amount,70000)&&cl.payments[0].oa.id===y.id&&cl.status==='partial',`${tag} D the claim carries a settlement of 70,000 and is partly collected`);
  ok(near(y.applied[0].amount,70000)&&y.applied[0].claim===cl.id&&near(y.alloc.find(a=>a.project===D).amount,70000)&&near(await npi(`(n,id)=>{const y=JSON.parse(localStorage.getItem('npi-local-v1')).cpay[id];return n.oaFree(y)}`,y.id),30000),`${tag} D the 60,000 of the project was used first, then 10,000 of the client's balance: 30,000 stay free`);
  r=await npi(`n=>({cut:n.oaRecvCut(),coll:n.statsData().coll.reduce((t,x)=>t+x.v,0)})`);ok(near(r.cut,30000)&&near(r.coll,486884.26+100000),`${tag} D receivables fall by the 30,000 still on account; cash collected counts the payment once, not its settlement (${Math.round(r.coll)})`);
  await as('finance','home');r=(await pg.locator('.content').innerText()).replace(/\s+/g,' ');ok(r.includes('بعد خصم')&&r.includes('دفعات على الحساب'),`${tag} D the finance dashboard says the receivables are after payments on account`);
  await as('finance','finance');await ftab('receipts');r=await pg.locator('#receipts').innerText();ok(!r.includes('RV-INV-7001')&&(r.match(new RegExp(y.code,'g'))||[]).length===1,`${tag} D the settlement is not a second receipt`);
  await ftab('claims');ok(await has(`[data-act="doc"][data-k="oaReceipt"][data-id="${y.id}"]`)&&await has(`[data-act="oaApply"][data-id="${cl.id}"]`),`${tag} D the claim shows the voucher it was settled from, and offers the rest`);
  await ftab('revs');await click('#revActs [data-act="revReceipt"]');ok(!(await pg.locator('#sheet [data-k="ref"]').innerText()).includes('INV-7001'),`${tag} D a settlement is not offered for reversal as a receipt`);await closeSheet();

  // ---------- E. the accountant's task; the rest of the balance ----------
  await as('finance','home');ok(await has(`#myTasks [data-act="oaApply"][data-id="${cl.id}"]`),`${tag} E finance has a task to settle the claim from the remaining balance`);
  await click(`#myTasks [data-act="oaApply"][data-id="${cl.id}"]`);ok(near(await pg.inputValue('#sheet [data-k="amount"]'),30000),`${tag} E it proposes the 30,000 left`);await btn('تأكيد التسوية');s=await ST();y=pays(s)[0];
  ok(near(y.applied.reduce((t,a)=>t+a.amount,0),100000)&&near(await npi(`(n,p)=>n.oaAvail(p)`,D),0)&&near(await npi(`(n,c)=>n.oaClientBal(c)`,C),0),`${tag} E the payment is used up`);
  await as('finance','home');ok(!(await has('#myTasks [data-act="oaApply"]')),`${tag} E and the task is gone`);
  await as('finance','finance');ok(!(await has('[data-act="oaApply"]'))&&await has(`[data-act="payClaim"][data-id="${cl.id}"]`),`${tag} E the rest of the claim is collected the usual way`);

  // ---------- F. a payment left as the client's balance, distributed later, part handed back ----------
  await ftab('oa');await click('#oaNewBtn');await pg.selectOption('#sheet [data-k="clientId"]',C);await pg.waitForTimeout(300);await fill('amount','50000');await btn('حفظ الدفعة');s=await ST();let y2=pays(s)[1];
  ok(!!y2&&y2.alloc.length===0&&/^OA-\d{4}-002$/.test(y2.code),`${tag} F a second payment is kept as the client's balance, with no project`);
  await as('finance','finance');await ftab('oa');await click(`[data-act="oaDist"][data-id="${y2.id}"]`);await fill('al.pset','20000');await btn('حفظ التوزيع');s=await ST();y2=pays(s)[1];ok(y2.alloc.length===1&&y2.alloc[0].project==='pset'&&near(y2.alloc[0].amount,20000),`${tag} F it is distributed later: 20,000 for the project under preparation`);
  ok(!(await has(`[data-act="oaDist"][data-id="${pays(s)[0].id}"]`)),`${tag} F a payment that is used up offers no distribution`);
  await click(`[data-act="oaRefund"][data-id="${y2.id}"]`);ok(near(await pg.inputValue('#sheet [data-k="amount"]'),30000),`${tag} F the free 30,000 can be handed back`);await fill('amount','40000');await fill('note','طلب العميل');await btn('تسجيل الرد');ok((await err()).includes('المتاح'),`${tag} F not more than the free balance`);
  await fill('amount','30000');await btn('تسجيل الرد');s=await ST();y2=pays(s)[1];ok(y2.refunds.length===1&&near(y2.refunds[0].amount,30000)&&/^REV-/.test(y2.refunds[0].code),`${tag} F the refund is recorded with a reason and a number`);
  await as('finance','finance');await ftab('revs');ok((await pg.locator('#revs').innerText()).includes('رد دفعة على الحساب'),`${tag} F and listed with the reversals`);

  // ---------- G. the advance of a contract settled from payments on account ----------
  await ftab('oa');await click('#oaNewBtn');await pg.selectOption('#sheet [data-k="clientId"]',C);await pg.waitForTimeout(300);await fill('amount','480000');await fill('al.pset','480000');await btn('حفظ الدفعة');
  await as('finance','home');await click('#myTasks [data-act="finSetup"][data-id="pset"]');ok(await has('#advOA')&&(await pg.locator('#advOA').innerText()).includes('500,000'),`${tag} G registering the client offers settling the advance from his payments on account (500,000 available)`);
  await pg.locator('#advOA input').check();await btn('حفظ');s=await ST();const adv=Object.values(s.claims).find(c=>c.project==='pset');
  ok(!!adv&&adv.status==='paid'&&adv.payments.every(p=>p.oa)&&near(adv.payments.reduce((t,p)=>t+p.amount,0),adv.total)&&s.projects.pset.setup.advanceReceived===true,`${tag} G the advance claim is settled in full from the payments on account`);
  ok(near(await npi(`(n,p)=>n.oaAvail(p)`,'pset'),500000-adv.total),`${tag} G what is left stays available for the project (${Math.round(500000-adv.total)})`);

  // ---------- G2. from inside a project: the button, and the amount goes to that project ----------
  await as('finance','project-pdemo3');ok(await has('[data-act="oaNew"][data-project="pdemo3"]'),`${tag} G2 a project before its contract has «دفعة على الحساب» for finance`);
  await click('[data-act="oaNew"][data-project="pdemo3"]');ok(await pg.inputValue('#sheet [data-k="clientId"]')==='cdemo3'&&(await pg.locator('#sheet').innerText()).includes('دفعة على الحساب —'),`${tag} G2 it opens for the project's client`);
  await fill('amount','25000');await pg.waitForTimeout(250);ok(await pg.inputValue('#sheet [data-k="al.pdemo3"]')==='25000',`${tag} G2 the amount is put on that project`);await btn('حفظ الدفعة');s=await ST();y=pays(s).find(z=>z.clientId==='cdemo3');
  ok(!!y&&y.alloc.length===1&&y.alloc[0].project==='pdemo3'&&near(y.alloc[0].amount,25000)&&near(await npi(`(n,p)=>n.oaAvail(p)`,'pdemo3'),25000),`${tag} G2 saved for the project before any contract or claim`);
  await as('pgm','project-pdemo3');ok(!(await has('[data-act="oaNew"]')),`${tag} G2 the projects manager has no such button`);
  await as('finance','project-'+D);await click('[data-act="ptab"][data-k="claims"]');ok(await has('#oaProject [data-act="oaNew"]'),`${tag} G2 the project's payments tab has the button too`);

  // ---------- H. exports ----------
  r=await npi(`n=>{const e=n.EXPORTS.oa();return{cols:e.cols.length,rows:e.rows.length}}`);ok(r.cols===10&&r.rows===4,`${tag} H the payments on account export (4 rows)`);
  await as('finance','finance');await ftab('oa');ok(await pg.locator('.toolbar details.dd [data-f="pdf"]').count()===1,`${tag} H with PDF in the export menu`);
  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
