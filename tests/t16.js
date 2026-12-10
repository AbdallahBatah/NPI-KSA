// Actual cost and request date (local preview mode), laptop and phone sizes.
//  - Company data usually has no cost on the item card and stock moves without a price: materials delivered to a
//    site must still count in the actual cost (average purchase price → item reference cost → budget price).
//  - Recorded work must show in the actual cost: labour / equipment lines follow the work line their name points to
//    unless «مصروفات مباشرة» was chosen.
//  - The material request carries a date chosen by the user (not after today); the projects manager can correct it.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');
const seed=JSON.parse(fs.readFileSync(require('path').join(__dirname,'..','seed','seed.json')));
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const near=(a,b,e=0.02)=>Math.abs(Number(a)-Number(b))<=e;
const D='pdemo4',Q='pdemo3';
// a second running project, and — like the company's real data — no cost on any item or stock move
const base=JSON.parse(JSON.stringify(seed));
Object.values(base.items).forEach(i=>i.cost=0);Object.values(base.moves).forEach(m=>m.cost=0);
Object.assign(base.projects[Q],{stage:'execution',setup:{clientRegistered:true,clientCode:'C-003',costCenter:'CC-2026003',advanceReceived:true,advanceDate:'2026-11-01',advanceRef:'TRF-T',engineerId:'u0006',assignedAt:new Date().toISOString()},plan:{status:'approved',tasks:[]},contract:{...JSON.parse(JSON.stringify(seed.projects[D].contract)),no:'CT-T16'}});
const boqQ=Object.fromEntries(base.projects[Q].budget.boq.map(b=>[b.code,b.id]));
const iso=d=>new Date(Date.now()-d*864e5-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
(async()=>{
 const b=await chromium.launch();
 for(const [vw,vh,tag] of [[1366,860,'lap'],[390,844,'mob']]){
  const ctx=await b.newContext({viewport:{width:vw,height:vh}});const pg=await ctx.newPage();
  let cur='';const errs=[];pg.on('pageerror',e=>errs.push('PAGEERR '+e.message+' @'+cur));pg.on('console',m=>{if(m.type()==='error'&&!m.text().includes('ERR_FAILED'))errs.push('CONSOLE '+m.text()+' @'+cur)});
  await pg.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
  await pg.goto(U);await pg.evaluate(s=>{localStorage.clear();localStorage.setItem('npi-local-v1',JSON.stringify(s))},base);
  const ST=()=>pg.evaluate(()=>JSON.parse(localStorage.getItem('npi-local-v1')));
  const as=async(un,h='home')=>{cur=un+'@'+h;const m=Object.values(seed.team).find(t=>t.username===un);await pg.evaluate(m=>localStorage.setItem('npi-sess',JSON.stringify({id:m.id,sig:m.passHash.slice(0,16)})),m);await pg.goto(U.replace('?e2e=1','?e2e=1#'+h));await pg.reload();await pg.waitForTimeout(280)};
  const patch=async fn=>{await pg.waitForTimeout(1700);await pg.evaluate(src=>{const s=JSON.parse(localStorage.getItem('npi-local-v1'));(new Function('s','('+src+')(s)'))(s);localStorage.setItem('npi-local-v1',JSON.stringify(s))},fn.toString());await pg.reload();await pg.waitForTimeout(300)};
  const vis=sel=>pg.locator(sel+':visible');
  const click=async sel=>{await vis(sel).first().click();await pg.waitForTimeout(220)};
  const has=async sel=>(await vis(sel).count())>0;
  const tab=async k=>click(`[data-act="ptab"][data-k="${k}"]`);
  const shErr=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').first().innerText():'';
  const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
  const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(150)}};
  const btn=async label=>{const l=pg.locator('#sheet footer button',{hasText:label});if(!(await l.count())){ok(false,`${tag} no sheet button «${label}» @${cur}: `+(await pg.locator('#sheet footer button').allInnerTexts()).join('|'));return}await l.first().click();await pg.waitForTimeout(350)};
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow ${name} ${o}`)};
  const cost=id=>pg.evaluate(id=>{const k=window.__npi;const p=k.P(id);const c=k.costLines(p);return{act:c.act,by:c.by,total:k.actualCost(p).total,rows:c.rows.map(r=>({name:r.name,cat:r.cat,act:r.act,actQty:r.actQty,bp:!!r.bp,np:!!r.np,follows:r.follows||''}))}},id);
  let s,c;

  // ---------- 1) materials on site are never free ----------
  await as('gm','reports');c=await cost(D);const pan=c.rows.find(r=>r.name.includes('الواح الطاقه'));
  ok(near(pan.act,1230*319)&&pan.bp&&pan.actQty===1230,`${tag} 1 panels on site with no purchase price and no item cost are valued at the budget price (${pan.act})`);
  ok(c.by.material.act>500000&&c.rows.filter(r=>r.cat==='material').every(r=>!r.np),`${tag} 1 material actual cost is not zero any more (${c.by.material.act})`);
  ok(near(c.act,c.total,0.05),`${tag} 1 report total = project actual cost (${c.act})`);
  await click('[data-act="rtab"][data-k="lines"]');await pg.selectOption('#flt-reports-project',D);await pg.waitForTimeout(300);
  ok(await pg.locator('#repLines [data-bp]').count()>=5&&(await pg.locator('.hint').last().innerText()).includes('بسعر الموازنة'),`${tag} 1 the report says which lines were priced at the budget price`);await ovf('cost lines report');
  // a real purchase price wins over the budget price; an item reference cost wins when nothing was bought
  await patch(s=>{s.moves.buy1={id:'buy1',itemId:'ipnl',qty:100,from:'SUP',to:'MAIN',kind:'grn',ref:'GRN-T',cost:300,at:new Date().toISOString()};s.moves.buy2={id:'buy2',itemId:'ipnl',qty:300,from:'SUP',to:'MAIN',kind:'grn',ref:'GRN-T2',cost:340,at:new Date().toISOString()};s.items.ic6.cost=4});
  await as('gm','reports');c=await cost(D);const pan2=c.rows.find(r=>r.name.includes('الواح الطاقه'));const cab=c.rows.find(r=>r.name.includes('6 مللي'));
  ok(near(pan2.act,1230*330)&&!pan2.bp,`${tag} 1 with purchases recorded the average purchase price is used (100×300 + 300×340 → 330; ${pan2.act})`);
  ok(near(cab.act,3000*4)&&!cab.bp,`${tag} 1 an item reference cost is used when nothing was purchased (${cab.act})`);
  ok(near(await pg.evaluate(()=>window.__npi.unitCost('ipnl')),330)&&near(await pg.evaluate(()=>window.__npi.unitCost('ic70')),0),`${tag} 1 unit cost: average purchase price, or zero when unknown`);

  // ---------- 2) recorded work shows in the actual cost ----------
  c=await cost(D);const lab=c.rows.find(r=>r.name.includes('تنفيذ تركيب'));
  ok(near(lab.act,1100/1230*1230*25)&&lab.follows.includes('تركيب الألواح'),`${tag} 2 a line tied to a work line earns its cost with progress (${lab.act})`);
  // the link is not set in the budget: the name decides
  await patch(s=>{const r=s.projects.pdemo4.budget.res;r.forEach(x=>{if(x.cat!=='material')delete x.boqId});r.push({id:'rx1',name:'تنفيذ اعمال الكهرباء',cat:'labor',unit:'م ط',qty:6100,cost:2},{id:'rx2',name:'تركيب الالواح',cat:'labor',unit:'لوح',qty:1230,cost:10},{id:'rx3',name:'ايجار ماكينه ودق',cat:'equipment',unit:'عدد',qty:328,cost:5},{id:'rx4',name:'تركيب الهياكل',cat:'labor',unit:'لوح',qty:1230,cost:8})});
  await as('gm','reports');c=await cost(D);const row=nm=>c.rows.find(r=>r.name===nm);
  ok(near(row('تنفيذ اعمال الكهرباء').act,2604*2)&&row('تنفيذ اعمال الكهرباء').follows.includes('الكهرباء'),`${tag} 2 «تنفيذ اعمال الكهرباء» follows the electrical work line (${row('تنفيذ اعمال الكهرباء').act})`);
  ok(near(row('تركيب الالواح').act,1100*10)&&near(row('تركيب الهياكل').act,1230*8)&&near(row('ايجار ماكينه ودق').act,328*5),`${tag} 2 panels, structures and piling lines follow their work lines by name`);
  ok(row('ايجارات نقل للموقع').act===0&&!row('ايجارات نقل للموقع').follows&&!row('مصرفات تقديريه').follows,`${tag} 2 lines that are not installation work stay direct expenses`);
  const links=await pg.evaluate(()=>{const k=window.__npi;const b=k.P('pdemo4').budget;const L=n=>k.resLink(b,{name:n,cat:'labor'})?.code||'';return[L('تركيب الألواح'),L('تركيب الهياكل والألواح'),L('أعمال الكهرباء'),L('دق البوستات'),L('صندوق تجميع'),L('اكسسوارات وتمديدات الكهرباء'),k.resLink(b,{name:'تركيب الألواح',cat:'labor',boqId:'direct'})?.code||'',k.resLink(b,{name:'تركيب الألواح',cat:'material'})?.code||'']});
  ok(links.join('|')==='panels|structure|electrical|piling||||',`${tag} 2 name matching is narrow, and «مصروفات مباشرة» or a material line is never linked (${links.join('|')})`);
  await as('gm','project-'+D);await tab('cost');const ct=await pg.locator('.content').innerText();const labTot=(c.by.labor.act).toLocaleString('en-US',{maximumFractionDigits:0});ok(ct.includes(labTot),`${tag} 2 the project's cost tab shows the same labour cost (${labTot})`);

  // ---------- 3) the reported case: second project, materials transferred to it, work recorded ----------
  c=await cost(Q);ok(c.act===0,`${tag} 3 new project starts with no actual cost`);
  await as('store','stock');await click('[data-act="newTransfer"]');await pg.selectOption('#sheet [data-k="from"]','P:'+D);await pg.waitForTimeout(150);await pg.selectOption('#sheet [data-k="to"]',Q);await pg.waitForTimeout(150);
  await pg.fill('#sheet [data-k="q.ipnl"]','100');await btn('إصدار إذن التحويل');await as('eng2','home');await click('[data-act="confirmIssue"]');
  s=await ST();const tm=Object.values(s.moves).find(m=>m.to==='P:'+Q&&m.itemId==='ipnl');c=await cost(Q);
  ok(tm&&near(tm.cost,330)&&near(c.act,100*330)&&near(c.total,100*330),`${tag} 3 transferred materials raise the receiving project's actual cost (${c.act}); the move carries the unit cost`);
  const dAfter=await cost(D);ok(near(dAfter.rows.find(r=>r.name.includes('الواح الطاقه')).act,1130*330),`${tag} 3 and lower the source project's cost by the same value`);
  await as('eng2','project-'+Q);await click('[data-act="logWork"]');await pg.fill(`#sheet [data-k="q.${boqQ.panels}"]`,'50');await btn('حفظ الإنجاز');
  ok(!(await sheetOpen()),`${tag} 3 work recorded within the transferred materials `+(await shErr()));c=await cost(Q);
  ok(near(c.by.labor.act,50/1230*1230*25)&&near(c.act,100*330+50*25)&&near(c.total,c.act,0.05),`${tag} 3 recorded work raises the actual cost (labour ${c.by.labor.act}; total ${c.act})`);
  await as('gm','reports');await click('[data-act="rtab"][data-k="lines"]');await pg.selectOption('#flt-reports-project',Q);await pg.waitForTimeout(300);
  const kpi=(await pg.locator('.kpi .v').nth(1).innerText()).replace(/[^\d]/g,'');ok(Number(kpi)===Math.round(c.act),`${tag} 3 the report screen shows the actual cost (${kpi})`);
  await click('[data-act="rtab"][data-k="projects"]');ok((await pg.locator('#repProjects').innerText()).includes((Math.round(c.act)).toLocaleString('en-US')),`${tag} 3 and so does the projects report`);

  // ---------- 4) material request date ----------
  await as('eng2','project-'+Q);await tab('materials');await click('[data-act="newMreq"]');
  ok(await pg.inputValue('#sheet [data-k="date"]')===iso(0),`${tag} 4 request date offered, today by default`);await ovf('material request');
  const first=pg.locator('#sheet input[data-k^="q."]').first();await first.fill('5');
  await pg.fill('#sheet [data-k="date"]',iso(-3));await btn('إرسال لمدير المشاريع');ok((await shErr()).includes('بعد تاريخ اليوم'),`${tag} 4 a future date is refused`);
  await pg.fill('#sheet [data-k="date"]','');await btn('إرسال لمدير المشاريع');ok((await shErr()).includes('اختر تاريخ الطلب'),`${tag} 4 the date is required`);
  await pg.fill('#sheet [data-k="date"]',iso(12));await btn('إرسال لمدير المشاريع');s=await ST();let mr=Object.values(s.mreqs).find(m=>m.project===Q);
  ok(mr&&mr.date===iso(12)&&mr.at.slice(0,10)!==mr.date,`${tag} 4 the request is saved with the chosen date (${mr?.date}), not the entry day`);
  const cell1=await pg.locator('[data-mrdate]').first().innerText();
  const doc=await pg.evaluate(async id=>{const k=window.__npi;await k.pdfFonts();const r=await k.DOCS.mreq(id);await r.d.finish();return r.d.pages.length},mr.id);ok(doc>=1,`${tag} 4 request form prints`);
  await as('pgm','project-'+Q);await tab('materials');await click(`[data-act="reviewMreq"][data-id="${mr.id}"]`);
  ok(await pg.inputValue('#sheet [data-k="date"]')===iso(12),`${tag} 4 the projects manager sees the request date`);
  await pg.fill('#sheet [data-k="date"]',iso(-2));await btn('اعتماد');ok((await shErr()).includes('تاريخ الطلب غير صحيح'),`${tag} 4 the manager cannot set a future date either`);
  await pg.fill('#sheet [data-k="date"]',iso(20));await btn('اعتماد');s=await ST();mr=s.mreqs[mr.id];
  ok(mr.status==='approved'&&mr.date===iso(20),`${tag} 4 the manager can correct the date when approving (${mr.date})`);
  const cell2=await pg.locator('[data-mrdate]').first().innerText();ok(cell1&&cell2&&cell1!==cell2,`${tag} 4 the list shows the request date (${cell1} → ${cell2})`);
  await as('store','home');await click(`[data-act="fulfillMreq"][data-id="${mr.id}"]`);ok((await pg.locator('#sheet').innerText()).includes('تاريخ الطلب'),`${tag} 4 the store keeper sees the request date on the issue form`);await closeSheet();
  // a request saved before this change (no date field) shows its entry day
  s=await ST();const old=Object.values(s.mreqs).find(m=>m.project===D);ok(!old.date,`${tag} 4 older requests keep working without the field`);
  await as('eng1','project-'+D);await tab('materials');ok(await pg.locator('[data-mrdate]').count()>=2&&!(await pg.locator('[data-mrdate]').allInnerTexts()).some(t=>!t.trim()||t.includes('—')),`${tag} 4 older requests show the day they were entered`);

  ok(!errs.length,`${tag} no page errors ${errs.join(' ; ')}`);await ctx.close()}
 await b.close();console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})();
