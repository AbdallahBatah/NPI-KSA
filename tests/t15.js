// Review of 2026-12 (local preview mode), laptop and phone sizes:
//  1 estimate templates from saved projects      2 payment statement in the quotation and contract
//  3 execution plan before the advance (finance/GM ask, GM approves; execution still waits for the advance)
//  4,5 work is tied to the materials received on site and consumes them
//  6 attachments (the control; the real upload is covered on the server in t15-server.browser.js)
//  7,8 no issue beyond the request, no repeated receipt, no negative balance
//  9 collection receipt and supplier payment voucher as PDF     10,11 cost reports
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');
const seed=JSON.parse(fs.readFileSync(require('path').join(__dirname,'..','seed','seed.json')));
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const near=(a,b,e=0.02)=>Math.abs(Number(a)-Number(b))<=e;
const D='pdemo4',Q='pdemo3',LEAD='pdemo1';
const boqD=Object.fromEntries(seed.projects[D].budget.boq.map(b=>[b.code,b.id]));
(async()=>{
 const b=await chromium.launch();
 for(const [vw,vh,tag] of [[1366,860,'lap'],[390,844,'mob']]){
  const ctx=await b.newContext({viewport:{width:vw,height:vh}});const pg=await ctx.newPage();
  let cur='';const errs=[];pg.on('pageerror',e=>errs.push('PAGEERR '+e.message+' @'+cur));pg.on('console',m=>{if(m.type()==='error'&&!m.text().includes('ERR_FAILED'))errs.push('CONSOLE '+m.text()+' @'+cur)});
  await pg.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
  await pg.goto(U);await pg.evaluate(s=>{localStorage.clear();localStorage.setItem('npi-local-v1',JSON.stringify(s))},seed);
  const ST=()=>pg.evaluate(()=>JSON.parse(localStorage.getItem('npi-local-v1')));
  const as=async(un,h='home')=>{cur=un+'@'+h;const m=Object.values(seed.team).find(t=>t.username===un);await pg.evaluate(m=>localStorage.setItem('npi-sess',JSON.stringify({id:m.id,sig:m.passHash.slice(0,16)})),m);await pg.goto(U.replace('?e2e=1','?e2e=1#'+h));await pg.reload();await pg.waitForTimeout(280)};
  // edit the stored snapshot directly (after the app's own pending save), then reload
  const patch=async fn=>{await pg.waitForTimeout(1700);await pg.evaluate(src=>{const s=JSON.parse(localStorage.getItem('npi-local-v1'));(new Function('s','('+src+')(s)'))(s);localStorage.setItem('npi-local-v1',JSON.stringify(s))},fn.toString());await pg.reload();await pg.waitForTimeout(300)};
  const vis=sel=>pg.locator(sel+':visible');
  const click=async sel=>{await vis(sel).first().click();await pg.waitForTimeout(200)};
  const has=async sel=>(await vis(sel).count())>0;
  const tab=async k=>{await click(`[data-act="ptab"][data-k="${k}"]`)};
  const shErr=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').first().innerText():'';
  const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
  const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(150)}};
  const toast=async()=>(await pg.locator('#toast').innerText().catch(()=>''))||'';
  const btn=async label=>{const l=pg.locator('#sheet footer button',{hasText:label});if(!(await l.count())){ok(false,`${tag} no sheet button «${label}» @${cur}: `+(await pg.locator('#sheet footer button').allInnerTexts()).join('|'));return}await l.first().click();await pg.waitForTimeout(350)};
  const twice=async sel=>{await pg.evaluate(sel=>{const all=[...document.querySelectorAll(sel)].filter(e=>e.offsetParent!==null);const x=all[0];x.click();x.click()},sel);await pg.waitForTimeout(600)};
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow ${name} ${o}`)};
  const bal=(s,where,id)=>Math.round(Object.values(s.moves).reduce((t,m)=>m.itemId!==id?t:t+(m.to===where?m.qty:0)-(m.from===where?m.qty:0),0)*100)/100;
  const done=(s,pid,boqId)=>Object.values(s.dlogs).filter(d=>d.project===pid&&d.kind==='work').reduce((t,d)=>t+d.entries.filter(e=>e.boqId===boqId).reduce((a,e)=>a+e.qty,0),0);
  let s;

  // ---------- 4,5) work is tied to the materials received on site ----------
  await as('eng1','project-'+D);await click('[data-act="logWork"]');
  ok((await pg.locator('#sheet thead').innerText()).includes('تسمح به المواد'),`${tag} 4 daily sheet shows what the site materials allow`);
  const room=(await pg.locator(`#sheet [data-room="${boqD.electrical}"]`).innerText()).replace(/,/g,'');
  ok(near(room,3496,0.5),`${tag} 4 electrical work allowed by the best-covered material on site = ${room} (the inverter is on site; only half the cables are)`);
  ok((await pg.locator(`#sheet [data-room="${boqD.piling}"]`).innerText()).trim()==='—',`${tag} 4 a work line with no linked material is not limited`);
  ok((await pg.locator('#sheet').innerText()).includes('الإرفاق غير متاح في المعاينة المحلية'),`${tag} 6 local preview says attachments need the server`);
  await ovf('daily work sheet');
  await pg.fill(`#sheet [data-k="q.${boqD.electrical}"]`,'500');await btn('حفظ الإنجاز');
  let e=await pg.locator('#toast').innerText();s=await ST();ok(!(await sheetOpen())&&near(done(s,D,boqD.electrical),3104)&&e.includes('تنبيه')&&e.includes('كابلات'),`${tag} 4 electrical work goes on with the materials that arrived; a warning names the cables still short: ${e.slice(0,90)}`);
  ok(await pg.evaluate(([pid])=>{const k=window.__npi;return ['ic6','ic70'].every(id=>k.bal('P:'+pid,id)>=0)},[D]),`${tag} 4 no site balance goes below zero`);
  await as('eng1','project-'+D);await click('[data-act="logWork"]');await pg.fill(`#sheet [data-k="q.${boqD.electrical}"]`,'400');await btn('حفظ الإنجاز');s=await ST();
  ok(!(await sheetOpen())&&near(done(s,D,boqD.electrical),3504),`${tag} 4 a second entry on the same work item is saved`);
  await tab('materials');const mt=await pg.locator('.content').innerText();
  ok(mt.includes('المستهلك بالتنفيذ')&&/1,100/.test(mt)&&/\b130\b/.test(mt),`${tag} 5 materials tab shows what execution consumed (panels 1,100) and what is left on site (130)`);await ovf('materials tab');
  await click('[data-act="newReturn"]');const rt=await pg.locator('#sheet').innerText();ok(/\b130\b/.test(rt)&&!/1,230/.test(rt),`${tag} 5 only unconsumed stock can be returned (130 panels, not 1,230)`);await closeSheet();
  await as('eng1','projects');if(await has('[data-act="dailyForm"]')){await click('[data-act="dailyForm"]');ok(await pg.locator(`#sheet [data-k="q.${D}.${boqD.electrical}"]`).count()===1,`${tag} 4 the multi-site daily form lists the work item`);await closeSheet()}else ok(false,`${tag} no multi-site daily form button`);

  // ---------- 7) issue: never beyond the request, never twice ----------
  s=await ST();const mr=Object.values(s.mreqs).find(m=>m.code==='MR-2026-002');
  await as('pgm','project-'+D);await tab('materials');await click(`[data-act="reviewMreq"][data-id="${mr.id}"]`);await btn('اعتماد');
  await as('store','home');await click(`[data-act="fulfillMreq"][data-id="${mr.id}"]`);
  await pg.fill('#sheet [data-k="q.0"]','2600');await btn('تنفيذ');e=await shErr();
  ok(await sheetOpen()&&e.includes('لا يمكن صرف أكثر من الكمية المطلوبة'),`${tag} 7 issuing more than requested is refused: ${e.slice(0,80)}`);
  await pg.fill('#sheet [data-k="q.0"]','1000');await twice('#sheet footer button');s=await ST();
  let iss=Object.values(s.issues).filter(i=>i.mreq===mr.id);
  ok(iss.length===1&&iss[0].status==='received'&&s.mreqs[mr.id].lines[0].issued===1000&&s.mreqs[mr.id].lines[0].received===1000&&s.mreqs[mr.id].status==='partial',`${tag} 7 a double click issues once (${iss.length} issue, issued ${s.mreqs[mr.id].lines[0].issued})`);
  ok(Object.values(s.moves).filter(m=>m.ref===iss[0].code).length===iss[0].lines.length&&bal(s,'P:'+D,'ic6')===4000&&bal(s,'MAIN','ic6')===5000,`${tag} 7 the issued cables enter the site's stock at once, without a confirmation from the site (site ${bal(s,'P:'+D,'ic6')}, main ${bal(s,'MAIN','ic6')})`);
  await as('eng1','home');ok(!(await has('[data-act="confirmIssue"]')),`${tag} 7 nothing is left for the engineer to confirm`);
  // the rest of the request; the warehouse cannot issue what it does not hold
  await as('store','home');await click(`[data-act="fulfillMreq"][data-id="${mr.id}"]`);ok(await pg.inputValue('#sheet [data-k="q.0"]')==='1500',`${tag} 7 the form offers only the remaining 1,500`);await closeSheet();
  await patch(s=>{s.moves.drain={id:'drain',itemId:'ic6',qty:4900,from:'MAIN',to:'ADJ',kind:'adj',ref:'TEST',cost:0,at:new Date().toISOString()}});
  await as('store','home');await click(`[data-act="fulfillMreq"][data-id="${mr.id}"]`);ok(await pg.inputValue('#sheet [data-k="q.0"]')==='100',`${tag} 8 with 100 left in the warehouse the form offers 100`);await pg.fill('#sheet [data-k="q.0"]','1500');await btn('تنفيذ');e=await shErr();s=await ST();
  ok(await sheetOpen()&&e.includes('غير متوفرة')&&bal(s,'MAIN','ic6')===100,`${tag} 8 an issue that would drive the warehouse negative is refused: ${e.slice(0,70)}`);await closeSheet();
  await patch(s=>{delete s.moves.drain});await as('store','home');await click(`[data-act="fulfillMreq"][data-id="${mr.id}"]`);await btn('تنفيذ');s=await ST();
  ok(bal(s,'MAIN','ic6')===3500&&bal(s,'P:'+D,'ic6')===5500&&s.mreqs[mr.id].status==='done'&&Object.values(s.issues).filter(i=>i.mreq===mr.id).every(i=>i.status==='received'),`${tag} 7 with stock available the rest is issued straight to the site and the request is complete`);
  ok(Object.values(s.items).every(i=>bal(s,'MAIN',i.id)>=0&&bal(s,'P:'+D,i.id)>=0),`${tag} 8 no balance is negative after the whole sequence`);
  // a balance left negative by old data is flagged, and the stock count fixes it
  await patch(s=>{s.moves.old={id:'old',itemId:'ipnl',qty:500,from:'MAIN',to:'ADJ',kind:'adj',ref:'حركة قديمة',cost:0,at:new Date().toISOString()}});
  await as('store','stock');await pg.waitForTimeout(1900);s=await ST();const heal=Object.values(s.moves).filter(m=>m.auto&&m.itemId==='ipnl');
  ok(bal(s,'MAIN','ipnl')===0&&heal.length===1&&heal[0].qty===230&&heal[0].kind==='adj'&&heal[0].to==='MAIN',`${tag} 8 a balance left negative by old data is corrected to zero by an explicit adjustment (−230 → ${bal(s,'MAIN','ipnl')})`);
  ok(await pg.locator('[data-healed="1"]').count()===1&&(await pg.locator('[data-healed]').innerText()).includes('ألواح')&&!(await pg.evaluate(()=>[...document.querySelectorAll('.content td.n')].some(td=>/^\s*[-−]/.test(td.textContent)))),`${tag} 8 the store keeper is told which item was corrected; no negative figure on the stock page`);await ovf('stock balances');
  await pg.reload();await pg.waitForTimeout(1900);s=await ST();ok(Object.values(s.moves).filter(m=>m.auto).length===1&&bal(s,'MAIN','ipnl')===0,`${tag} 8 the correction is made once`);
  await click('[data-act="stab"][data-k="moves"]');ok((await pg.locator('.content').innerText()).includes('تصحيح آلي لرصيد سالب'),`${tag} 8 the correction is visible in the movement log`);await click('[data-act="stab"][data-k="balances"]');
  await click('[data-act="stockAdjust"]');await pg.selectOption('#sheet [data-k="itemId"]','ipnl');await pg.waitForTimeout(150);await pg.fill('#sheet [data-k="count"]','270');await pg.fill('#sheet [data-k="reason"]','تصحيح رصيد سالب');await btn('تسجيل التسوية');
  s=await ST();ok(bal(s,'MAIN','ipnl')===270&&await pg.locator('[data-healed]').count()===0,`${tag} 8 a real stock count sets the true balance and clears the notice`);
  // the main warehouse is no longer a transfer source
  await click('[data-act="newTransfer"]');ok(!(await sheetOpen())&&(await toast()).includes('طلب مواد معتمد'),`${tag} 7 no free transfer out of the main warehouse (one site only)`);

  // ---------- 2) payment statement ----------
  await as('pgm','project-'+Q);await tab('quote');let ps=await pg.locator('[data-paystmt]').first().innerText();
  ok(ps.includes('الدفعة الأولى: 50% من قيمة العقد، تُدفع عند توقيع العقد')&&ps.includes('الدفعة الثالثة: 20% من قيمة العقد، تُدفع بعد تسليم المشروع'),`${tag} 2 quotation shows a payment statement (share + when due)`);
  await click('[data-act="editQuote"]');ok((await pg.locator('#sheet').innerText()).includes('«البيان» هو ما يقرؤه العميل'),`${tag} 2 editor explains statement vs. internal trigger`);
  await pg.fill('#sheet [data-k="schedule.0.label"]','دفعة مقدمة 50% عند توقيع العقد');await pg.fill('#sheet [data-k="schedule.1.label"]','دفعة توريد المواد');await btn('حفظ');
  ps=await pg.locator('[data-paystmt]').first().innerText();
  ok(ps.includes('دفعة مقدمة 50% عند توقيع العقد')&&!ps.includes('دفعة مقدمة 50% عند توقيع العقد —')&&ps.includes('دفعة توريد المواد — 30%'),`${tag} 2 a typed statement is shown as written (share appended only when missing)`);
  const tok=await pg.evaluate(id=>{const k=window.__npi;const p=k.P(id);return{pay:k.contractTokens(p).payments,st:(p.quote.schedule||[]).map((m,i)=>k.payStatement(m,i))}},Q);
  ok(tok.pay.includes('وبيانها: دفعة مقدمة 50% عند توقيع العقد.')&&tok.pay.includes('يتم دفعها بعد تسليم المشروع'),`${tag} 2 contract clause carries the statement`);
  const qd=await pg.evaluate(async id=>{const k=window.__npi;await k.pdfFonts();const r=await k.DOCS.quote(id);await r.d.finish();return{n:r.d.pages.length,name:r.name}},Q);ok(qd.n>=1&&qd.name.includes('عرض-سعر'),`${tag} 2 quotation PDF builds with the statement (${qd.n} page)`);
  await as('gm','project-'+D);await tab('contract');const ch=await pg.locator('.content').innerText();ok(ch.includes('بيان الدفعة')&&!ch.includes('شرط الاستحقاق')&&(await pg.locator('td[data-paystmt]').count())===3,`${tag} 2 contract tab lists payment statements instead of triggers`);

  // ---------- 3) plan before the advance ----------
  await as('pgm','project-'+Q);await click('[data-act="acceptQuote"]');await pg.fill('#sheet [data-k="ref"]','خطاب موافقة 77');await btn('ترحيل');
  await as('gm','project-'+Q);await click('[data-act="approveContract"]');
  await as('finance','project-'+Q);await click('[data-act="finSetup"]');ok((await pg.locator('#sheet').innerText()).includes('تأكيد استلام الدفعة المقدمة'),`${tag} 3 finance form offers the advance`);await btn('حفظ');
  await as('pgm','project-'+Q);ok(!(await has('[data-act="reqEarlyPlan"]')),`${tag} 3 only finance or the GM may ask to plan before the advance`);await click('[data-act="assignEng"]');await btn('تعيين');
  s=await ST();ok(s.projects[Q].stage==='setup'&&s.projects[Q].setup.clientRegistered&&!s.projects[Q].setup.advanceReceived,`${tag} 3 without the advance the project stays in setup`);
  const eng=Object.values(seed.team).find(t=>t.id===s.projects[Q].setup.engineerId).username;
  await as('finance','project-'+Q);await click('[data-act="reqEarlyPlan"]');await btn('رفع للمدير العام');ok((await shErr()).includes('السبب'),`${tag} 3 a reason is required`);
  await pg.fill('#sheet [data-k="reason"]','العميل طلب بدء التجهيز والدفعة قيد التحويل');await btn('رفع للمدير العام');s=await ST();
  ok(s.projects[Q].setup.earlyPlan?.status==='gm'&&s.projects[Q].stage==='setup'&&!(await has('[data-act="reqEarlyPlan"]')),`${tag} 3 finance request waits for the GM`);
  await as('gm','home');ok(await has(`[data-act="decideEarlyPlan"][data-id="${Q}"]`),`${tag} 3 GM inbox has the request`);
  await click(`[data-act="decideEarlyPlan"][data-id="${Q}"]`);await btn('رفض');ok((await shErr()).includes('سبب الرفض'),`${tag} 3 rejecting needs a note`);await pg.fill('#sheet [data-k="note"]','ننتظر إشعار التحويل');await btn('رفض');
  s=await ST();ok(s.projects[Q].setup.earlyPlan.status==='rejected'&&s.projects[Q].stage==='setup',`${tag} 3 GM can reject; project stays in setup`);
  await as('finance','project-'+Q);ok((await pg.locator('[data-early="rejected"]').innerText()).includes('ننتظر إشعار التحويل'),`${tag} 3 finance sees the rejection note`);
  await click('[data-act="reqEarlyPlan"]');await pg.fill('#sheet [data-k="reason"]','وصل إشعار مبدئي من العميل');await btn('رفع للمدير العام');
  await as('gm','project-'+Q);await click('[data-act="decideEarlyPlan"]');await btn('اعتماد');s=await ST();
  ok(s.projects[Q].stage==='planning'&&s.projects[Q].setup.earlyPlan.status==='approved'&&!s.projects[Q].setup.advanceReceived,`${tag} 3 GM approval opens planning before the advance`);
  await as(eng,'project-'+Q);ok(await pg.locator('[data-early="planning"]').count()===1,`${tag} 3 engineer sees that execution waits for the advance`);
  await click('[data-act="editPlan"]');await btn('حفظ');await click('[data-act="submitPlan"]');
  await as('pgm','project-'+Q);ok((await vis('[data-act="approvePlan"]').first().innerText()).includes('التنفيذ بعد تحصيل المقدمة'),`${tag} 3 approval button says execution follows the advance`);await click('[data-act="approvePlan"]');
  s=await ST();ok(s.projects[Q].stage==='planning'&&s.projects[Q].plan.status==='approved',`${tag} 3 plan approved, execution not started`);
  await as(eng,'project-'+Q);ok(!(await has('[data-act="logWork"]'))&&!(await has('[data-act="newMreq"]'))&&!(await has('[data-act="editPlan"]')),`${tag} 3 no work, no material request and no plan edits before the advance`);
  await as('finance','home');ok((await pg.locator('.content').innerText()).includes('تسجيل تحصيل الدفعة المقدمة'),`${tag} 3 finance task: record the advance`);
  await as('finance','project-'+Q);await click('[data-act="finSetup"]');await pg.check('#sheet [data-k="adv"]');await pg.fill('#sheet [data-k="advRef"]','TRF-ADV-9');await btn('حفظ');s=await ST();
  const advClaim=Object.values(s.claims).find(c=>c.project===Q);
  ok(s.projects[Q].stage==='execution'&&s.projects[Q].setup.advanceReceived&&advClaim?.status==='paid',`${tag} 3 recording the advance starts execution`);
  await as(eng,'project-'+Q);ok(await has('[data-act="logWork"]')&&await has('[data-act="newMreq"]'),`${tag} 3 engineer can now work and request materials`);

  // ---------- 7) transfer between two sites: only what was not consumed ----------
  await as('store','stock');await click('[data-act="newTransfer"]');ok(await sheetOpen()&&(await pg.locator('#sheet [data-k="from"] option').allInnerTexts()).every(t=>t.startsWith('موقع')),`${tag} 7 transfer is between sites only`);
  await pg.selectOption('#sheet [data-k="from"]','P:'+D);await pg.waitForTimeout(150);await pg.selectOption('#sheet [data-k="to"]',Q);await pg.waitForTimeout(150);
  await pg.fill('#sheet [data-k="q.ipnl"]','200');await btn('إصدار إذن التحويل');ok((await shErr()).includes('أكبر من المتاح'),`${tag} 7 consumed materials cannot be transferred (130 free, 200 asked)`);
  await pg.fill('#sheet [data-k="q.ipnl"]','100');await btn('إصدار إذن التحويل');await as(eng,'home');await click('[data-act="confirmIssue"]');s=await ST();
  ok(bal(s,'P:'+D,'ipnl')===1130&&bal(s,'P:'+Q,'ipnl')===100,`${tag} 7 site-to-site transfer moves the stock after the receiving engineer confirms`);

  // ---------- 1) estimate templates from saved projects ----------
  await as('pgm','settings');await click('[data-act="settab"][data-k="templates"]');await click('[data-act="saveTemplate"]:not([data-id])');
  await pg.selectOption('#sheet [data-k="src"]',D);await pg.fill('#sheet [data-k="name"]','');await btn('حفظ النموذج');ok((await shErr()).includes('اسم النموذج'),`${tag} 1 template needs a name`);
  await pg.fill('#sheet [data-k="name"]','نموذج بئر 799 ك.و');await pg.fill('#sheet [data-k="kw"]','799.5');await btn('حفظ النموذج');s=await ST();
  const tp=Object.values(s.templates).find(t=>t.name==='نموذج بئر 799 ك.و');
  ok(tp&&tp.res.length===s.projects[D].budget.res.length&&tp.boq.length===4&&tp.fromProject===D&&Object.keys(s.templates).length===3,`${tag} 1 a saved project's budget becomes a template (${tp?.res.length} cost lines)`);
  ok((await pg.locator('.content').innerText()).includes('نموذج بئر 799 ك.و'),`${tag} 1 the template is listed in settings`);
  await as('pgm','project-'+D);await tab('budget');ok(await has(`[data-act="saveTemplate"][data-id="${D}"]`),`${tag} 1 «save as template» on the project budget`);
  await as('eng1','project-'+D);await tab('budget');ok(!(await has('[data-act="saveTemplate"]')),`${tag} 1 engineers cannot create templates`);
  await as('pgm','project-'+LEAD);await click('[data-act="setNeg"][data-v="accepted"]');if(await sheetOpen())await pg.locator('#sheet footer button').first().click();await pg.waitForTimeout(250);
  s=await ST();ok(s.projects[LEAD].stage==='study',`${tag} 1 lead converted to an opportunity (${s.projects[LEAD].stage})`);
  await as('pgm','project-'+LEAD);await click('[data-act="startBudget"]');const sb=await pg.locator('#sheet').innerText();ok(sb.includes('نموذج بئر 799 ك.و')&&sb.includes('نسخ موازنة مشروع محفوظ'),`${tag} 1 budget start offers templates and saved projects`);await ovf('start budget');
  await pg.locator('#sheet input[name="tpl"][value="proj"]').check();await pg.selectOption('#sheet [data-k="src"]',D);await btn('متابعة');await pg.waitForTimeout(400);await closeSheet();s=await ST();
  const nb=s.projects[LEAD].budget;ok(nb&&nb.res.length===s.projects[D].budget.res.length&&nb.sourceProject===D&&nb.status==='draft'&&s.projects[LEAD].stage==='budget',`${tag} 1 budget copied from a saved project (${nb?.res.length} lines), original untouched`);
  ok(s.projects[D].budget.status==='approved',`${tag} 1 the source project's budget keeps its status`);

  // ---------- 9) receipts and payment vouchers ----------
  await as('finance','finance');ok(await has('[data-act="doc"][data-k="receipt"]'),`${tag} 9 collection receipt button on collected claims`);
  await click(`[data-act="doc"][data-k="receipt"][data-id="claim:${advClaim.id}:0"]`);await pg.locator('#sheet .pdf-pages img').first().waitFor({timeout:20000});
  ok((await pg.locator('#sheet').innerText()).includes('إيصال تحصيل')&&await pg.locator('#sheet .pdf-pages img').count()===1,`${tag} 9 collection receipt opens as a one-page PDF`);await closeSheet();
  await click('[data-act="ftab"][data-k="supp"]');await click('[data-act="reqSupPay"]');await btn('رفع');
  await as('gm','home');await click('[data-act="reviewSupPay"]');await btn('اعتماد');
  await as('finance','home');await click('[data-act="execSupPay"]');await pg.fill('#sheet [data-k="ref"]','TRF-SUP-5');await btn('تسجيل');
  await as('finance','finance');await click('[data-act="ftab"][data-k="spay"]');s=await ST();const sp=Object.values(s.spay).find(x=>x.status==='paid');
  ok(sp&&await has(`[data-act="doc"][data-k="payVoucher"][data-id="spay:${sp.id}"]`),`${tag} 9 payment voucher button on executed supplier payments`);
  await click(`[data-act="doc"][data-k="payVoucher"][data-id="spay:${sp.id}"]`);await pg.locator('#sheet .pdf-pages img').first().waitFor({timeout:20000});ok((await pg.locator('#sheet').innerText()).includes('إيصال سداد'),`${tag} 9 supplier payment voucher opens as PDF`);await closeSheet();
  await click('[data-act="ftab"][data-k="receipts"]');const rc=await pg.locator('#receipts tbody tr').count();const rtx=await pg.locator('#receipts').innerText();
  ok(rc===3&&rtx.includes('قبض من عميل')&&rtx.includes('سداد لمورد')&&/PV-\d{4}-001/.test(rtx)&&rtx.includes('RV-INV-DEMO-01-1'),`${tag} 9 one list of all receipts and vouchers (${rc})`);await ovf('receipts tab');
  const lst=await pg.evaluate(()=>window.__npi.receiptList().map(r=>[r.dir,r.no,r.amount]));ok(lst.filter(r=>r[0]==='in').length===2&&lst.filter(r=>r[0]==='out').length===1&&near(lst.find(r=>r[0]==='out')[2],sp.amount),`${tag} 9 voucher amounts match the recorded payments`);
  await as('gm','project-'+Q);await tab('docs');ok((await pg.locator('.content').innerText()).includes('إيصال تحصيل'),`${tag} 9 receipts also listed among the project documents`);
  await as('eng1','project-'+D);await tab('docs');ok(!(await pg.locator('.content').innerText()).includes('إيصال تحصيل'),`${tag} 9 receipts hidden from roles without money access`);

  // ---------- 10,11) reports ----------
  await as('gm','reports');ok(await pg.locator('nav a[href="#reports"]').count()>=1||vw<700,`${tag} 11 reports page in the menu`);
  const rows=await pg.locator('#repProjects tbody tr').count();const rp=await pg.locator('#repProjects').innerText();
  ok(rows===2&&rp.includes(seed.projects[D].name)&&rp.includes('الربحية حتى التاريخ')&&rp.includes('التكلفة التقديرية'),`${tag} 11 projects report lists projects with status, estimate, actual and profitability (${rows})`);await ovf('projects report');
  const nums=await pg.evaluate(id=>{const k=window.__npi;const p=k.P(id);const c=k.costLines(p);const old=new Date(Date.now()-400*864e5).toISOString().slice(0,10); /* before the project's first delivery, whatever day the suite runs */return{act:c.act,est:c.est,ac:k.actualCost(p).total,bc:k.bCost(p).total,old:k.costLines(p,old).act,pOld:k.progressAt(p,old),pNow:k.progressAt(p,''),rows:c.rows.length,extra:c.rows.filter(r=>r.extra).length,exp:k.EXPORTS.repProjects(),old_:old}},D);
  ok(near(nums.act,nums.ac,0.05)&&near(nums.est,nums.bc,0.05),`${tag} 10 per-line report totals equal the project's cost (${nums.act} = ${nums.ac}; estimate ${nums.est})`);
  ok(nums.old<nums.act&&nums.pOld<nums.pNow,`${tag} 11 «up to a date» gives the cost and progress as of that date (${Math.round(nums.old)} < ${Math.round(nums.act)})`);
  ok(nums.exp.cols.includes('الربحية حتى التاريخ')&&nums.exp.rows.length===2&&nums.exp.rows[0].length===nums.exp.cols.length,`${tag} 11 projects report exports to Excel`);
  const kBefore=await pg.locator('.kpi .v').nth(2).innerText();await pg.fill('#flt-reports-to',nums.old_);await pg.waitForTimeout(400);const kAfter=await pg.locator('.kpi .v').nth(2).innerText();
  ok(kBefore!==kAfter,`${tag} 11 the date filter changes the actual cost on screen (${kBefore} → ${kAfter})`);await pg.fill('#flt-reports-to','');await pg.waitForTimeout(300);
  await click('[data-act="doc"][data-k="repProjects"]');await pg.locator('#sheet .pdf-pages img').first().waitFor({timeout:20000});ok(await pg.locator('#sheet .pdf-pages img').count()>=1,`${tag} 11 projects report as PDF`);await closeSheet();
  await click('[data-act="rtab"][data-k="lines"]');await pg.selectOption('#flt-reports-project',D);await pg.waitForTimeout(300);
  const lt=await pg.locator('#repLines').innerText();const grp=await pg.locator('#repLines tr.grp').count();
  ok(grp>=3&&lt.includes('التكلفة التقديرية')&&lt.includes('التكلفة الفعلية')&&lt.includes('الفرق')&&await pg.locator('#repLines tbody tr').count()===nums.rows+grp,`${tag} 10 estimated vs actual for every cost line (${nums.rows} lines in ${grp} groups, ${nums.extra} outside the budget)`);await ovf('cost lines report');
  const ex=await pg.evaluate(()=>{const x=window.__npi.EXPORTS.repLines();return{n:x.rows.length,c:x.cols.length,last:x.rows[x.rows.length-1]}});ok(ex.n===nums.rows+1&&ex.last[1]==='الإجمالي'&&near(ex.last[7],nums.act,0.05),`${tag} 10 cost lines export to Excel with the same total`);
  await click('[data-act="doc"][data-k="repLines"]');await pg.locator('#sheet .pdf-pages img').first().waitFor({timeout:20000});ok(await pg.locator('#sheet .pdf-pages img').count()>=1,`${tag} 10 cost lines report as PDF`);await closeSheet();
  await as('gm','project-'+D);await tab('cost');const ct=await pg.locator('.content').innerText();const byCat=await pg.evaluate(id=>{const k=window.__npi;const c=k.costLines(k.P(id));return Object.values(c.by).filter(v=>v.act>0).map(v=>(+v.act).toLocaleString('en-US',{maximumFractionDigits:0}))},D);
  ok(byCat.length>=2&&byCat.every(v=>ct.includes(v)),`${tag} 10 the report's category totals match the project's cost tab (${byCat.join(' | ')})`);
  await as('eng1','reports');ok(await pg.locator('.state h1').count()===1&&await pg.locator('nav a[href="#reports"]').count()===0,`${tag} 11 reports are not available to roles without money access`);
  await as('finance','reports');ok(await pg.locator('#repProjects, #repLines').count()===1,`${tag} 11 finance can open the reports`);

  ok(!errs.length,`${tag} no page errors ${errs.join(' ; ')}`);await ctx.close()}
 await b.close();console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})();
