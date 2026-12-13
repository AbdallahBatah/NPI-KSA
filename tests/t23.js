// Reversals and returns for the accountant (local preview mode), laptop and phone sizes.
//  - nothing is deleted: every reversal is a mirrored entry with its own number (REV-year-nnn) and a reason;
//  - expense voucher → the amount returns to the budget line of the project;
//  - receipt voucher (project claim, material sale) → the amount is due from the customer again;
//  - supplier payment voucher → the amount is owed to the supplier again;
//  - sales return → quantities back to the main warehouse, the invoice reduced, money collected above it handed back;
//  - purchase return → quantities leave the warehouse or the project site, the supplier's account reduced
//    (debit note) or the order reopened to receive a replacement;
//  - only whoever holds "fin.reverse" (finance, general manager, administrator) may do any of it.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed0=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const near=(a,b,e=0.05)=>Math.abs(Number(a)-Number(b))<=e;
const D='pdemo4';const day=new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);const at=new Date().toISOString();
// demo data plus: a paid supplier payment, a collected material sale, and a purchase order received on the project site
function build(){const s=JSON.parse(JSON.stringify(seed0));const fin=Object.values(s.team).find(m=>m.role==='fin').id;const store=Object.values(s.team).find(m=>m.role==='store').id;
 s.spay=s.spay||{};s.spay.sp1={id:'sp1',supplierId:'safkar',grnId:'g004u',poId:'',amount:50000,purpose:'سداد فاتورة AFK-DEMO-1',status:'paid',gmAt:at,paidAt:at,paidBy:fin,paidDate:day,ref:'TRX-1',by:fin,at};
 s.sales=s.sales||{};s.sales.s1={id:'s1',code:'SO-2026-001',status:'paid',buyer:{name:'مؤسسة الاختبار التجارية',country:'السعودية',city:'الرياض'},lines:[{itemId:'ignd',name:s.items.ignd.name,unit:s.items.ignd.unit||'',qty:4,price:1000}],currency:'SAR',rate:1,taxType:'local',invoiceNo:'SI-2026-001',invoiceDate:day,payMode:'cash',dueDate:day,amount:4000,vat:600,total:4600,payments:[{amount:4600,date:day,method:'تحويل بنكي',ref:'T-1',by:fin}],by:store,at,finBy:fin,finAt:at,history:[]};
 s.moves.mvs1={id:'mvs1',itemId:'ignd',qty:4,from:'MAIN',to:'SALE',kind:'sale',ref:'SO-2026-001',saleId:'s1',cost:800,at,by:fin};
 s.prs.po2={id:'po2',code:'PR-2026-009',poNo:'PO-2026-009',project:D,place:'P:'+D,supplierId:'safkar',currency:'SAR',rate:1,vat:true,lines:[{itemId:'iinv75',name:s.items.iinv75.name,unit:'',qty:4,price:5800}],status:'received',received:{iinv75:4},by:store,at,gmAt:at};
 s.grns.g2={id:'g2',code:'GRN-2026-002',poId:'po2',supplierId:'safkar',place:'P:'+D,project:D,date:day,dn:'77',lines:[{itemId:'iinv75',qty:4,damaged:0,price:5800}],notes:'',status:'fin',by:store,at};
 s.moves.mvg2={id:'mvg2',itemId:'iinv75',qty:4,from:'SUP',to:'P:'+D,kind:'site',ref:'GRN-2026-002',cost:5800,at};
 return s}
(async()=>{
 const b=await chromium.launch();
 for(const [vw,vh,tag] of [[1366,860,'lap'],[390,844,'mob']]){
  const seed=build();const ctx=await b.newContext({viewport:{width:vw,height:vh}});const pg=await ctx.newPage();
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
  const err=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').first().innerText():'';
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const npi=(fn,...a)=>pg.evaluate(([fn,a])=>{const f=new Function('n','a','return ('+fn+')(n,...a)');return f(window.__npi,a)},[fn,a]);
  const revs=()=>npi('n=>n.revList().map(r=>({kind:r.kind,code:r.code,amount:r.amount,ref:r.ref,docNo:r.docNo}))');
  const ftab=async k=>{await click(`[data-act="ftab"][data-k="${k}"]`)};
  const fill=async(k,v)=>{await pg.fill(`#sheet [data-k="${k}"]`,String(v));await pg.waitForTimeout(120)};
  const reason=async t=>fill('note',t);
  let s,r;

  // ---------- A. who may reverse ----------
  await as('pgm','finance');await ftab('revs');ok(await has('#revs')&&!(await has('#revActs')),`${tag} A the projects manager sees the log of reversals but cannot make one`);
  ok(!(await npi('n=>n.canRev()')),`${tag} A and holds no permission for it`);
  await as('eng1','home');ok(!(await npi('n=>n.canRev()')),`${tag} A a site engineer cannot either`);
  await as('gm','finance');await ftab('revs');ok(await has('#revActs'),`${tag} A the general manager can`);
  await as('finance','finance');await ftab('revs');ok(await has('#revActs')&&await pg.locator('#revActs button').count()===5,`${tag} A finance has the five operations`);await ovf('reversals tab');
  ok((await pg.locator('#revs').innerText()).includes('لا توجد عمليات'),`${tag} A the log starts empty`);

  // ---------- B. expense voucher ----------
  s=await ST();const line=s.projects[D].budget.res.find(l=>l.cat==='equipment');
  await as('finance','project-'+D);await click('[data-act="ptab"][data-k="cost"]');await click(`[data-act="addCost"][data-r="${line.id}"]`);await fill('amount','1000');await fill('desc','أجرة رافعة');await btn('حفظ السند');await closeSheet();
  s=await ST();const exp=Object.values(s.costs).find(c=>c.code&&c.amount===1000);const ac0=await npi('(n,pid)=>n.actualCost(n.P(pid)).by.equipment',D);
  ok(!!exp,`${tag} B an expense voucher ${exp?.code} of 1,000 is booked`);
  await click(`#expList [data-act="revCost"][data-id="${exp.id}"]`);ok(await sheetOpen()&&await pg.inputValue('#sheet [data-k="amount"]')==='1000',`${tag} B «عكس» opens with the whole amount`);await ovf('expense reversal');
  await fill('amount','1500');await reason('خطأ');await btn('تسجيل العكس');ok((await err()).includes('المتاح للعكس'),`${tag} B more than the voucher is refused`);
  await fill('amount','300');await reason('');await btn('تسجيل العكس');ok((await err()).includes('سبب'),`${tag} B a reason is required`);
  await reason('فاتورة مكررة من المؤجر');await btn('تسجيل العكس');s=await ST();const rv=Object.values(s.costs).find(c=>c.rev&&c.rev.of===exp.id);
  ok(!!rv&&near(rv.amount,-300)&&/^REV-\d{4}-001$/.test(rv.code)&&rv.resId===line.id&&rv.cat==='equipment'&&rv.project===D&&near(s.costs[exp.id].amount,1000),`${tag} B a mirrored voucher ${rv?.code} of −300 on the same budget line; the original is untouched`);
  const ac1=await npi('(n,pid)=>n.actualCost(n.P(pid)).by.equipment',D);ok(near(ac0-ac1,300),`${tag} B the 300 returned to the project: equipment cost ${ac0} → ${ac1}`);
  await as('finance','project-'+D);await click('[data-act="ptab"][data-k="cost"]');r=await pg.locator('#expList').innerText();ok(r.includes('معكوس جزئياً')&&r.includes(rv.code),`${tag} B the list shows the voucher as partly reversed and the reversal entry`);
  await click(`#expList [data-act="revCost"][data-id="${exp.id}"]`);ok(await pg.inputValue('#sheet [data-k="amount"]')==='700',`${tag} B the rest (700) is what can still be reversed`);await reason('إلغاء السند كاملاً');await btn('تسجيل العكس');
  await as('finance','project-'+D);await click('[data-act="ptab"][data-k="cost"]');ok(!(await has(`#expList [data-act="revCost"][data-id="${exp.id}"]`))&&near(await npi('(n,id)=>n.costLeft(n.P&&JSON.parse(localStorage.getItem("npi-local-v1")).costs[id])',exp.id),0),`${tag} B fully reversed: no more «عكس» on it`);
  ok(near(await npi('(n,pid)=>n.actualCost(n.P(pid)).by.equipment',D),ac0-1000),`${tag} B the whole 1,000 is back in the budget line`);
  s=await ST();ok(s.projects[D].log.some(l=>JSON.stringify(l).includes('عكس سند المصروف')),`${tag} B the project log records the reversal`);

  // ---------- C. receipt voucher of a project claim ----------
  await as('finance','finance');r=await pg.locator(`[data-act="revReceipt"][data-ref="claim:cl003o"]`).count();ok(r>0,`${tag} C the collected claim offers «عكس تحصيل»`);
  await click(`[data-act="revReceipt"][data-ref="claim:cl003o"]`);ok((await pg.inputValue('#sheet [data-k="ref"]'))==='claim:cl003o:0',`${tag} C the receipt of that claim is preselected`);
  await fill('amount','100000');await reason('شيك مرتجع من البنك');await btn('تسجيل العكس');s=await ST();const cl=s.claims.cl003o;
  ok(cl.payments.length===2&&near(cl.payments[1].amount,-100000)&&cl.payments[1].rev.of===0&&cl.status==='partial'&&near(cl.payments[0].amount,486884.26),`${tag} C a negative receipt is added; the claim is partly collected again`);
  ok(s.projects[D].setup.advanceReceived===false,`${tag} C it was the advance payment: the project shows it as not received in full`);
  await ftab('receipts');r=await pg.locator('#receipts').innerText();ok(!r.includes('100,000')&&r.includes('486,884'),`${tag} C the receipts list keeps the original receipt and does not list the reversal as a receipt`);
  await as('finance','finance');ok(await has(`[data-act="payClaim"][data-id="cl003o"]`),`${tag} C the 100,000 can be collected again`);
  await click(`[data-act="payClaim"][data-id="cl003o"]`);ok(near(await pg.inputValue('#sheet [data-k="amount"]'),100000),`${tag} C the remaining amount is 100,000`);await btn('تسجيل التحصيل');s=await ST();ok(s.claims.cl003o.status==='paid'&&s.projects[D].setup.advanceReceived===true,`${tag} C collected again: paid, advance received`);

  // ---------- D. supplier payment voucher ----------
  const due0=await npi(`n=>n.grnInv(JSON.parse(localStorage.getItem('npi-local-v1')).grns.g004u)`);
  await as('finance','finance');await ftab('spay');await click(`[data-act="revPay"][data-ref="spay:sp1"]`);ok(near(await pg.inputValue('#sheet [data-k="amount"]'),50000)&&(await pg.locator('#sheet').innerText()).includes('PV-'),`${tag} D «عكس» on the paid voucher opens with its amount`);
  await fill('amount','20000');await reason('تحويل مرتد من بنك المورد');await btn('تسجيل العكس');s=await ST();const rsp=Object.values(s.spay).find(x=>x.rev);
  ok(!!rsp&&near(rsp.amount,-20000)&&rsp.status==='paid'&&rsp.supplierId==='safkar'&&rsp.grnId==='g004u'&&rsp.rev.of==='sp1'&&near(s.spay.sp1.amount,50000),`${tag} D a mirrored payment of −20,000 to the same supplier and invoice`);
  await as('finance','finance');await ftab('supp');r=(await pg.locator('tr',{hasText:'GRN-2026-001'}).first().innerText()).replace(/\s+/g,' ');ok(r.includes('30,000')&&r.includes('98,800'),`${tag} D the supplier invoice shows 30,000 paid and 98,800 remaining`);
  await ftab('spay');r=await pg.locator('.card table').first().innerText();ok(r.includes('عكس سند صرف'),`${tag} D the payments list marks the reversal`);
  await ftab('receipts');r=await pg.locator('#receipts').innerText();ok(r.includes('PV-')&&!r.includes('20,000'),`${tag} D payment vouchers keep their numbers; the reversal is not a voucher`);

  // ---------- E. sales return ----------
  const m0=await npi(`n=>n.bal('MAIN','ignd')`);
  await as('finance','sales');ok(await has('[data-act="saleReturn"][data-id="s1"]'),`${tag} E the sales invoice offers «مردود»`);await click('[data-act="saleReturn"][data-id="s1"]');await ovf('sales return');
  await fill('q.ignd','5');await reason('تالف');await btn('تسجيل المردود');ok((await err()).includes('أكبر من المتاح'),`${tag} E more than was sold is refused`);
  await fill('q.ignd','1');await pg.waitForTimeout(200);r=(await pg.locator('#sheet .tot').innerText()).replace(/\s+/g,' ');ok(r.includes('1,150')&&r.includes('3,450'),`${tag} E one unit: return 1,150 with tax, invoice 3,450 after it`);
  await fill('refund','2000');await btn('تسجيل المردود');ok((await err()).includes('الزائد'),`${tag} E handing back more than the excess collected is refused`);
  await fill('refund','1150');await reason('صنف تالف عند الاستلام');await btn('تسجيل المردود');s=await ST();let sl=s.sales.s1;
  ok(sl.returns.length===1&&near(sl.returns[0].total,1150)&&near(sl.returns[0].sub,1000)&&sl.returns[0].lines[0].qty===1&&sl.status==='paid',`${tag} E the return is recorded on the invoice (1,150)`);
  ok(sl.payments.length===2&&near(sl.payments[1].amount,-1150)&&sl.payments[1].rev.ret===true,`${tag} E the 1,150 handed back to the customer is recorded`);
  const mv=Object.values(s.moves).find(m=>m.kind==='sale_return');ok(!!mv&&mv.from==='SALE'&&mv.to==='MAIN'&&mv.qty===1&&near(mv.cost,800)&&near(await npi(`n=>n.bal('MAIN','ignd')`),m0+1),`${tag} E one unit is back in the main warehouse at its cost when sold`);
  await as('finance','sales');await click('[data-act="viewSale"][data-id="s1"]');r=(await pg.locator('#sheet').innerText()).replace(/\s+/g,' ');ok(r.includes('المردودات')&&r.includes('صافي الفاتورة')&&r.includes('3,450'),`${tag} E the invoice view shows the return and the net`);await closeSheet();
  await click('[data-act="saleReturn"][data-id="s1"]');await fill('q.ignd','3');await reason('إلغاء باقي الطلب');await btn('تسجيل المردود');s=await ST();sl=s.sales.s1;
  ok(sl.returns.length===2&&near(await npi(`n=>n.saleNet(JSON.parse(localStorage.getItem('npi-local-v1')).sales.s1)`),0)&&near(await npi(`n=>n.bal('MAIN','ignd')`),m0+4),`${tag} E the rest returned: invoice net 0, all four units back`);
  await as('finance','sales');ok(!(await has('[data-act="saleReturn"][data-id="s1"]')),`${tag} E nothing left to return on it`);
  await as('finance','finance');await ftab('revs');await click('#revActs [data-act="revReceipt"]');await pg.selectOption('#sheet [data-k="ref"]','sale:s1:0');await pg.waitForTimeout(300);ok(near(await pg.inputValue('#sheet [data-k="amount"]'),4600),`${tag} E the sale receipt can be reversed from the reversals screen`);
  await fill('amount','3450');await reason('رد باقي المبلغ للعميل');await btn('تسجيل العكس');s=await ST();sl=s.sales.s1;ok(near(sl.payments.reduce((t,p)=>t+p.amount,0),0)&&sl.status==='paid',`${tag} E the customer got everything back; nothing is due either way`);

  // ---------- F. purchase return from the main warehouse (invoiced receipt without an order) ----------
  const i0=await npi(`n=>n.bal('MAIN','iinv630')`);
  await as('finance','finance');await ftab('supp');await click('[data-act="purchaseReturn"][data-id="g004u"]');await ovf('purchase return');
  ok((await pg.locator('#sheet').innerText()).includes('المستودع الرئيسي')&&!(await has('#sheet [data-k="mode"]')),`${tag} F the sheet names where the materials are; no order, so no replacement choice`);
  await fill('q.0','3');await reason('عيب مصنعي');await btn('تسجيل المردود');ok((await err()).includes('أكبر من المستلم'),`${tag} F more than was received is refused`);
  await fill('q.0','1');await btn('تسجيل المردود');s=await ST();let g=s.grns.g004u;
  ok(g.returns.length===1&&g.returns[0].mode==='credit'&&near(g.returns[0].sub,56000)&&near(g.returns[0].total,64400)&&near(g.returns[0].credit,64400),`${tag} F a debit note of 64,400 is recorded on the receipt`);
  const pm=Object.values(s.moves).find(m=>m.kind==='preturn'&&m.ref==='GRN-2026-001');ok(!!pm&&pm.from==='MAIN'&&pm.to==='SUP'&&pm.qty===1&&near(await npi(`n=>n.bal('MAIN','iinv630')`),i0-1),`${tag} F one unit left the main warehouse to the supplier`);
  await as('finance','finance');await ftab('supp');r=(await pg.locator('tr',{hasText:'GRN-2026-001'}).first().innerText()).replace(/\s+/g,' ');ok(r.includes('64,400')&&r.includes('34,400')&&r.includes('عليه مردود'),`${tag} F the supplier invoice is now 64,400 with 34,400 remaining`);

  // ---------- G. purchase return from a project site (purchase order) ----------
  const mat0=await npi('(n,pid)=>n.actualCost(n.P(pid)).by.material',D);const po0=await npi(`n=>{const x=JSON.parse(localStorage.getItem('npi-local-v1')).prs.po2;const y=n.poPay(x);return{gross:y.gross,recv:y.recv}}`);
  ok(near(po0.gross,4*5800*1.15)&&near(po0.recv,4*5800*1.15),`${tag} G the order on the project site: value and received 26,680`);
  await as('finance','finance');await ftab('revs');await click('#revActs [data-act="purchaseReturn"]');await pg.selectOption('#sheet [data-k="id"]','g2');await pg.waitForTimeout(300);ok((await pg.locator('#sheet').innerText()).includes('موقع:')&&await has('#sheet [data-k="mode"]'),`${tag} G the site receipt is offered with the choice: debit note or replacement`);
  await fill('q.0','1');await reason('محول معيب');await btn('تسجيل المردود');s=await ST();
  const mat1=await npi('(n,pid)=>n.actualCost(n.P(pid)).by.material',D);const po1=await npi(`n=>{const x=JSON.parse(localStorage.getItem('npi-local-v1')).prs.po2;const y=n.poPay(x);return{gross:y.gross,recv:y.recv}}`);
  ok(near(mat0-mat1,5800)&&near(await npi(`(n,pid)=>n.bal('P:'+pid,'iinv75')`,D),3),`${tag} G debit note: the unit left the site and the project's material cost fell by 5,800`);
  ok(near(po1.gross,3*5800*1.15)&&near(po1.recv,3*5800*1.15)&&s.prs.po2.status==='received'&&s.prs.po2.received.iinv75===4,`${tag} G the order value and received value fall to 20,010; the order stays closed`);
  await as('finance','finance');await ftab('revs');await click('#revActs [data-act="purchaseReturn"]');await pg.selectOption('#sheet [data-k="id"]','g2');await pg.waitForTimeout(300);await pg.selectOption('#sheet [data-k="mode"]','replace');await fill('q.0','1');await reason('استبدال بموديل أحدث');await btn('تسجيل المردود');s=await ST();
  const po2=await npi(`n=>{const x=JSON.parse(localStorage.getItem('npi-local-v1')).prs.po2;const y=n.poPay(x);return{gross:y.gross,recv:y.recv}}`);
  ok(s.prs.po2.status==='partial'&&s.prs.po2.received.iinv75===3&&near(po2.gross,3*5800*1.15)&&near(po2.recv,2*5800*1.15)&&near(await npi(`(n,pid)=>n.bal('P:'+pid,'iinv75')`,D),2),`${tag} G replacement: the order is open again for one unit, its value unchanged`);
  ok(s.projects[D].log.filter(l=>JSON.stringify(l).includes('مردود مشتريات')).length===2,`${tag} G both returns are in the project log`);

  // ---------- H. the log of reversals ----------
  r=await revs();const kinds=r.reduce((o,x)=>(o[x.kind]=(o[x.kind]||0)+1,o),{});ok(r.length===10&&kinds.expense===2&&kinds.receipt===2&&kinds.payment===1&&kinds.sret===2&&kinds.pret===3,`${tag} H ten operations in the log: ${JSON.stringify(kinds)}`);
  ok(new Set(r.map(x=>x.code)).size===10&&r.every(x=>/^REV-\d{4}-\d{3}$/.test(x.code)),`${tag} H each has its own REV number`);
  const docs=await npi(`n=>n.revList().map(r=>{try{const d=n.DOCS.rev(r.ref);return !!d&&!!d.name}catch(e){return String(e)}})`);ok(docs.every(x=>x===true),`${tag} H every operation has a printable note ${docs.filter(x=>x!==true).slice(0,2).join(' | ')}`);
  await as('finance','finance');await ftab('revs');ok(await pg.locator('#revs tbody tr').count()===10,`${tag} H the screen lists the ten operations`);await ovf('reversals log');
  await pg.selectOption('.toolbar select, [data-fk="kind"]','sret').catch(()=>{});await pg.waitForTimeout(300);
  const ex=await npi(`n=>{const e=n.EXPORTS.revs();return{cols:e.cols.length,rows:e.rows.length}}`);ok(ex.cols===10&&ex.rows>=2,`${tag} H the log exports to Excel (${ex.rows} rows)`);
  await as('finance','stock');await click('[data-act="stab"][data-k="moves"]');r=await pg.locator('.content').innerText();ok(r.includes('مردود مبيعات')&&r.includes('مردود مشتريات للمورد'),`${tag} H stock movements name the returns`);

  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
