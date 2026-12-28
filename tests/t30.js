// First-in-first-out costing of what leaves the main warehouse, and the way the actual cost of a labour / equipment /
// indirect budget line is worked out (local preview mode), both sizes.
//  - an issue is priced at the oldest stock still in the warehouse, across layers when it spans them;
//  - a movement that left before its stock arrived takes the next arrival;
//  - finance chooses per line: vouchers only, a formula at the budget price until a voucher replaces it, or a formula
//    at an actual rate (executed quantity × rate), where vouchers stay on record but are not added twice.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
const T=(d)=>d+'T08:00:00.000Z';
{const p=JSON.parse(JSON.stringify(seed.projects.pdemo4));Object.assign(p,{id:'pexe',code:'NPI-2026-097',name:'مشروع بلا مواد بالموقع',log:[],createdAt:'2026-11-02T08:00:00.000Z'});delete p.handover;delete p.materialsDone;p.contract={...p.contract,no:'CT-2026-097'};seed.projects.pexe=p}
Object.assign(seed.items,{ifx:{id:'ifx',code:'T-FX',name:'صنف اختبار الطبقات',unit:'عدد',cost:0},ify:{id:'ify',code:'T-FY',name:'صنف صُرف قبل وصوله',unit:'عدد',cost:0}});
Object.assign(seed.moves,{fx1:{id:'fx1',itemId:'ifx',qty:100,from:'SUP',to:'MAIN',kind:'grn',ref:'T1',cost:10,at:T('2026-01-01')},fx2:{id:'fx2',itemId:'ifx',qty:100,from:'SUP',to:'MAIN',kind:'grn',ref:'T2',cost:20,at:T('2026-02-01')},
 fy0:{id:'fy0',itemId:'ify',qty:30,from:'MAIN',to:'P:pdemo4',kind:'issue',ref:'T0',cost:7,at:T('2026-01-05')},fy1:{id:'fy1',itemId:'ify',qty:50,from:'SUP',to:'MAIN',kind:'grn',ref:'T1',cost:7,at:T('2026-01-10')},fy2:{id:'fy2',itemId:'ify',qty:50,from:'SUP',to:'MAIN',kind:'grn',ref:'T2',cost:9,at:T('2026-01-20')},
 fc1:{id:'fc1',itemId:'ic6',qty:1000,from:'SUP',to:'MAIN',kind:'grn',ref:'T-NEW',cost:9,at:T('2026-10-05')}});
const D='pdemo4';
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',m);if(!c)fails++};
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
  const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
  const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(200)}};
  const btn=async label=>{const l=pg.locator('#sheet footer button',{hasText:label});if(!(await l.count())){ok(false,`${tag} no sheet button «${label}» @${cur}: `+(await pg.locator('#sheet footer button').allInnerTexts()).join('|'));return}await l.first().click();await pg.waitForTimeout(700)};
  const err=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').last().innerText():'';
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const bal=(s,where,id)=>Math.round(Object.values(s.moves).reduce((t,m)=>m.itemId!==id?t:t+(m.to===where?m.qty:0)-(m.from===where?m.qty:0),0)*100)/100;
  const near=(a,b,e=0.006)=>Math.abs(a-b)<=e;const npi=(fn,...a)=>pg.evaluate(([fn,a])=>window.__npi[fn](...a),[fn,a]);
  const tab=async k=>{await click(`[data-act="ptab"][data-k="${k}"]`)};const has=async sel=>(await vis(sel).count())>0;
  const D='pdemo4';const P0=seed.projects[D];const line=P0.budget.res.find(x=>x.id==='r002y');const panels=P0.budget.boq.find(x=>x.code==='panels');const struct=P0.budget.boq.find(x=>x.code==='structure');
  const done=id=>Object.values(seed.dlogs).filter(d=>d.project===D&&d.kind==='work').reduce((t,d)=>t+(d.entries||[]).filter(e=>e.boqId===id).reduce((a,e)=>a+e.qty,0),0);
  let s,r;

  // ---------- A. first in, first out ----------
  await as('store','stock');
  ok(near(await npi('fifoCost','ifx',50),10)&&near(await npi('fifoCost','ifx',100),10),`${tag} A what leaves first is priced at the oldest purchase (10)`);
  ok(near(await npi('fifoCost','ifx',150),(100*10+50*20)/150),`${tag} A an issue across two purchases takes each at its own price (${await npi('fifoCost','ifx',150)})`);
  ok(near(await npi('unitCost','ifx'),15),`${tag} A the stock on hand is valued at its own layers (${await npi('unitCost','ifx')})`);
  ok(near(await npi('fifoCost','ifx',260),(100*10+100*20+60*20)/260),`${tag} A beyond the stock the last purchase price stands in`);
  r=await npi('fifoLayers','ify');ok(r.layers.length===2&&near(r.layers[0].q,20)&&r.layers[0].c===7&&near(r.layers[1].q,50)&&r.layers[1].c===9,`${tag} A a movement that left before its stock arrived takes the next arrival (${JSON.stringify(r.layers)})`);
  ok(near(await npi('fifoCost','ify',40),(20*7+20*9)/40),`${tag} A and the next issue starts from what is left of it (${await npi('fifoCost','ify',40)})`);
  // the storekeeper's issue carries the FIFO price, not the average of all purchases
  const cab=P0.budget.res.find(x=>x.itemId==='ic6');await as('eng1','project-pexe');await tab('materials');await click('[data-act="newMreq"]');await pg.fill(`#sheet [data-k="q.${cab.id}"]`,'3000');await btn('إرسال للاعتماد');if(await sheetOpen())console.log('MREQ ERR',await err(),'|',(await pg.locator('#sheet').innerText()).slice(0,400).replace(/\n/g,' '));
  s=await ST();const mr=Object.values(s.mreqs).find(m=>m.project==='pexe');await as('pgm','home');await click(`[data-act="reviewMreq"][data-id="${mr.id}"]`);await btn('اعتماد');
  await as('store','home');const exp=await npi('fifoCost','ic6',3000);const avgAll=(()=>{const b=Object.values(seed.moves).filter(m=>m.itemId==='ic6'&&m.from==='SUP');return b.reduce((t,m)=>t+m.qty*m.cost,0)/b.reduce((t,m)=>t+m.qty,0)})();
  await click(`[data-act="fulfillMreq"][data-id="${mr.id}"]`);await btn('تنفيذ');s=await ST();ok(!Object.values(s.moves).some(m=>m.ref===Object.values(s.issues).find(i=>i.mreq===mr.id).code),`${tag} A nothing leaves the warehouse before the engineer confirms the receipt`);
  await as(Object.values(seed.team).find(t=>t.id===s.projects.pexe.setup.engineerId).username,'home');await click('[data-act="confirmIssue"]');await pg.waitForTimeout(400);await as('store','home');s=await ST();const mv=Object.values(s.moves).filter(m=>m.itemId==='ic6'&&m.kind==='issue'&&m.to==='P:pexe').sort((a,b)=>String(b.at).localeCompare(String(a.at)))[0];
  ok(!!mv&&mv.qty===3000&&near(mv.cost,exp,0.0002)&&near(exp,3.8,0.0002)&&!near(exp,avgAll,0.05),`${tag} A the issue note is priced first-in-first-out: ${mv&&mv.cost} (the older stock at 3.8), not the overall average ${avgAll.toFixed(2)}`);
  s=await ST();const left38=bal(s,'MAIN','ic6')-1000;ok(near(await npi('unitCost','ic6'),(left38*3.8+1000*9)/(left38+1000)),`${tag} A what stays in the warehouse keeps its own layers: ${left38} at 3.8 and the newer 1,000 at 9 (${await npi('unitCost','ic6')})`);

  // ---------- B. how a line's actual cost is worked out ----------
  const dP=done(panels.id),dS=done(struct.id);
  await as('pgm','project-'+D);await tab('cost');ok(await has('#expLines')&&!(await has('[data-act="actMode"]')),`${tag} B the projects manager sees the lines but cannot change the costing method`);
  await as('finance','project-'+D);await tab('cost');const row=`#expLines tr[data-line="${line.id}"]`;
  ok(await has(`${row} [data-act="actMode"]`)&&(await pg.locator(`${row} [data-mode]`).getAttribute('data-mode'))==='auto',`${tag} B a line that follows a work item starts as «formula at the budget price»`);
  ok(near(+(await pg.locator(`${row} [data-act-v]`).getAttribute('data-act-v')),dP/panels.qty*line.qty*line.cost,0.02),`${tag} B its actual cost is the executed share of the budget amount (${dP}/${panels.qty} × ${line.qty*line.cost})`);
  const total0=(await npi('lineAct',P0,line)).v;
  await click(`${row} [data-act="actMode"]`);await pg.selectOption('#sheet [data-k="mode"]','rate');await pg.waitForTimeout(250);await pg.selectOption('#sheet [data-k="boq"]',struct.id);await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="rate"]','30');await pg.waitForTimeout(250);
  ok((await pg.locator('#amPrev').innerText()).replace(/,/g,'').includes(String(dS*30)),`${tag} B the sheet previews executed quantity × the rate (${dS} × 30)`);await ovf('costing method sheet');
  await pg.fill('#sheet [data-k="rate"]','0');await btn('حفظ');ok((await err()).includes('السعر الفعلي'),`${tag} B a formula at an actual rate needs the rate`);
  await pg.fill('#sheet [data-k="rate"]','30');await btn('حفظ');s=await ST();let l=s.projects[D].budget.res.find(x=>x.id===line.id);
  ok(l.actRate===30&&l.boqId===struct.id&&s.projects[D].log.some(e=>(e.text||'').includes('طريقة حساب التكلفة الفعلية')),`${tag} B the rate and the work item are saved on the line and logged`);
  await tab('cost');ok((await pg.locator(`${row} [data-mode]`).getAttribute('data-mode'))==='rate'&&near(+(await pg.locator(`${row} [data-act-v]`).getAttribute('data-act-v')),dS*30,0.02),`${tag} B the line's actual cost is now ${dS} × 30 = ${dS*30}`);
  // a voucher on that line stays on record and is not added twice
  await click(`${row} [data-act="addCost"]`);await pg.fill('#sheet [data-k="amount"]','500');await btn('حفظ السند');await tab('cost');
  ok(near(+(await pg.locator(`${row} [data-act-v]`).getAttribute('data-act-v')),dS*30,0.02)&&(await pg.locator(row).innerText()).replace(/,/g,'').includes('500'),`${tag} B a voucher on a rated line shows as spent but does not change the actual cost`);
  await click(`${row} [data-act="actMode"]`);ok((await pg.locator('#amPrev').innerText()).includes('لا تدخل التكلفة'),`${tag} B the sheet warns that the line's vouchers are not counted while the formula applies`);
  await pg.selectOption('#sheet [data-k="mode"]','voucher');await pg.waitForTimeout(250);await btn('حفظ');s=await ST();l=s.projects[D].budget.res.find(x=>x.id===line.id);await tab('cost');
  ok(l.boqId==='direct'&&l.actRate===undefined&&(await pg.locator(`${row} [data-mode]`).getAttribute('data-mode'))==='voucher'&&near(+(await pg.locator(`${row} [data-act-v]`).getAttribute('data-act-v')),500),`${tag} B «vouchers only»: the actual cost is the vouchers (500)`);
  await click(`${row} [data-act="actMode"]`);await pg.selectOption('#sheet [data-k="mode"]','auto');await pg.waitForTimeout(250);await pg.selectOption('#sheet [data-k="boq"]',panels.id);await btn('حفظ');await tab('cost');
  ok((await pg.locator(`${row} [data-mode]`).getAttribute('data-mode'))==='auto'&&near(+(await pg.locator(`${row} [data-act-v]`).getAttribute('data-act-v')),500)&&(await pg.locator(row).innerText()).includes('حلّت محل المعادلة'),`${tag} B «formula at the budget price»: once a voucher exists it takes the formula's place`);
  await ovf('cost tab');
  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);if(fails)process.exitCode=1})().catch(e=>{console.error(e);process.exit(1)});
