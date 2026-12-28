// Materials are requested and consumed by warehouse item, not by work line (local preview mode), both sizes.
//  - the material request lists the warehouse items of the project; one item can be asked for without the others;
//  - a work item goes on with the materials that have arrived (cables before inverters): the entry is saved with a
//    warning naming what has not arrived; it is refused only when none of its materials is on the site;
//  - a material that has not arrived is not consumed: no site balance goes below zero.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
const D='pdemo4';
{const p=JSON.parse(JSON.stringify(seed.projects[D]));Object.assign(p,{id:'pexe',code:'NPI-2026-097',name:'مشروع بلا مواد بالموقع',log:[],createdAt:'2026-11-02T08:00:00.000Z'});delete p.handover;delete p.materialsDone;p.contract={...p.contract,no:'CT-2026-097'};seed.projects.pexe=p}
seed.issues.isT={id:'isT',code:'IS-T-9',project:'pexe',mreq:'',from:'MAIN',status:'sent',lines:[{itemId:'iinv630',qty:1}],by:Object.values(seed.team).find(m=>m.role==='store').id,at:'2026-12-01T08:00:00.000Z'}; // issued by the warehouse, not yet confirmed on the site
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
  let s,r;const P0=seed.projects.pexe;const elec=P0.budget.boq.find(x=>x.code==='electrical');const cab=P0.budget.res.find(x=>x.itemId==='ic6');const inv=P0.budget.res.find(x=>x.itemId==='iinv630');

  // ---------- the request is by warehouse item ----------
  await as('eng1','project-pexe');await click('[data-act="ptab"][data-k="materials"]');await click('[data-act="newMreq"]');
  r=await pg.locator('#mreqItems').innerText();ok(r.includes('الصنف بالمستودع')&&r.includes(seed.items.ic6.name)&&r.includes(seed.items.iinv630.name),`${tag} the request lists the warehouse items by their names`);await ovf('material request');
  ok((await pg.locator('#sheet').innerText()).includes('لا يلزم طلب كل مواد البند'),`${tag} and says an item can be asked for on its own`);
  await pg.fill(`#sheet [data-k="q.${cab.id}"]`,'3000');await btn('إرسال للاعتماد');s=await ST();const mr=Object.values(s.mreqs).find(m=>m.project==='pexe');
  ok(!!mr&&mr.lines.length===1&&mr.lines[0].itemId==='ic6'&&mr.lines[0].name===seed.items.ic6.name&&mr.status==='pgm',`${tag} the cables are requested alone, under the item's own name, and wait for the projects manager`);await closeSheet();

  // ---------- nothing on the site: the work item is refused ----------
  await as('eng1','project-pexe');await click('[data-act="logWork"]');await pg.fill(`#sheet [data-k="q.${elec.id}"]`,'100');await btn('حفظ الإنجاز');ok((await err()).includes('مواد الموقع لا تكفي'),`${tag} with no material of the work item on the site the entry is refused`);await closeSheet();

  // ---------- the cables arrive (no inverters): the work goes on, with a warning ----------
  await pg.evaluate(()=>{const s=JSON.parse(localStorage.getItem('npi-local-v1'));s.moves.mvcab={id:'mvcab',itemId:'ic6',qty:3000,from:'MAIN',to:'P:pexe',kind:'issue',ref:'IS-T-1',cost:3.8,at:new Date().toISOString()};localStorage.setItem('npi-local-v1',JSON.stringify(s))});
  await as('eng1','project-pexe');await click('[data-act="logWork"]');ok((await pg.locator('#sheet').innerText()).includes('لا يلزم وصول كل مواد البند'),`${tag} the daily sheet explains the rule`);
  await pg.fill(`#sheet [data-k="q.${elec.id}"]`,'200');await btn('حفظ الإنجاز');const t=await pg.locator('#toast').innerText();s=await ST();const lg=Object.values(s.dlogs).filter(d=>d.project==='pexe'&&d.kind==='work');
  ok(!(await sheetOpen())&&lg.length===1&&lg[0].entries[0].qty===200,`${tag} electrical work is saved with the cables only`);
  ok(t.includes('تنبيه')&&t.includes(seed.items.iinv630.name.slice(0,10)),`${tag} with a warning naming the inverters that have not arrived (${t.slice(0,80)})`);
  r=await pg.evaluate(()=>{const k=window.__npi;const s=JSON.parse(localStorage.getItem('npi-local-v1'));const items=[...new Set(Object.values(s.items).map(i=>i.id||''))];return Object.keys(s.items).map(id=>k.bal('P:pexe',id)).every(v=>v>=0)});ok(r,`${tag} no balance of the site is below zero`);
  await as('eng1','project-pexe');await click('[data-act="ptab"][data-k="materials"]');r=await pg.locator('.content').innerText();ok(!/−\s*\d|-\d/.test(r.replace(/\d{4}-\d{2}-\d{2}|[A-Z]+-\d{4}-\d+|IS-T-\d/g,'')),`${tag} the materials tab shows no negative quantity`);
  await click('[data-act="logWork"]');await pg.fill(`#sheet [data-k="q.${elec.id}"]`,'100');await btn('حفظ الإنجاز');s=await ST();ok(Object.values(s.dlogs).filter(d=>d.project==='pexe'&&d.kind==='work').length===2,`${tag} a second entry on the same work item is saved before the inverters are requested`);
  await as('eng1','project-pexe');await click('[data-act="ptab"][data-k="materials"]');await click('[data-act="newMreq"]');await pg.fill(`#sheet [data-k="q.${inv.id}"]`,'1');await btn('إرسال للاعتماد');s=await ST();ok(Object.values(s.mreqs).filter(m=>m.project==='pexe').some(m=>m.lines.length===1&&m.lines[0].itemId==='iinv630'),`${tag} the inverters are requested later, alone`);await closeSheet();
  // ---------- issued by the warehouse, not yet confirmed on the site: shown in the project as «في الطريق» ----------
  await as('gm','project-pexe');await click('[data-act="ptab"][data-k="materials"]');r=(await pg.locator('#transitCard').innerText()).replace(/\s+/g,' ');
  ok(r.includes('IS-T-9')&&r.includes('لا تُضاف إلى رصيد الموقع')&&r.includes(seed.items.iinv630.name.slice(0,10))&&!(await pg.locator('#transitCard [data-act="confirmIssue"]').count()),`${tag} the project shows what the warehouse issued and who must confirm it; the general manager only sees it`);await ovf('materials in transit');
  ok((await pg.locator('[data-transit="iinv630"]').innerText()).trim()==='1',`${tag} the materials table has «في الطريق» = 1 for the inverter`);
  await as('pgm','project-pexe');await click('[data-act="ptab"][data-k="materials"]');ok(await pg.locator('#transitCard [data-act="confirmIssue"]').count()===1,`${tag} the projects manager can confirm the receipt for the site`);
  s=await ST();const b0=bal(s,'P:pexe','iinv630');await click('#transitCard [data-act="confirmIssue"]');await pg.waitForTimeout(600);s=await ST();
  ok(s.issues.isT.status==='received'&&bal(s,'P:pexe','iinv630')===b0+1&&!(await pg.locator('#transitCard').count()),`${tag} after the confirmation the inverter is in the site's stock and the notice is gone`);
  await as('eng1','project-pexe');await click('[data-act="ptab"][data-k="materials"]');ok((await pg.locator('.content').innerText()).includes('مستلم بالموقع'),`${tag} the engineer sees it as received on the site`);
  // a note left open is closed by the site, never by the storekeeper: the projects manager confirms it on the engineer's behalf
  await pg.waitForTimeout(1800);
  await pg.evaluate(()=>{const s=JSON.parse(localStorage.getItem('npi-local-v1'));const st=Object.values(s.team).find(m=>m.role==='store').id;s.issues.isOld2={id:'isOld2',code:'IS-T-12',project:'pexe',mreq:'',from:'MAIN',status:'sent',lines:[{itemId:'iinv630',qty:1}],by:st,at:'2026-12-02T08:00:00.000Z'};localStorage.setItem('npi-local-v1',JSON.stringify(s))});
  await as('store','home');s=await ST();const sb=bal(s,'P:pexe','iinv630');ok(await pg.locator('[data-act="confirmIssue"]:visible').count()===0,`${tag} the storekeeper cannot confirm the receipt of a note he issued`);
  await as('pgm','project-pexe');await pg.locator('[data-act="ptab"][data-k="materials"]:visible').first().click();await pg.waitForTimeout(400);await pg.locator('#transitCard [data-act="confirmIssue"][data-id="isOld2"]:visible').first().click();await pg.waitForTimeout(700);s=await ST();
  ok(s.issues.isOld2.status==='received'&&bal(s,'P:pexe','iinv630')===sb+1&&!(await pg.locator('[data-act="confirmIssue"][data-id="isOld2"]:visible').count()),`${tag} the site's confirmation closes it: the materials are on the site`);
  // document numbers never repeat: the next number follows the highest one in use, also when that number survives only on stock moves of a deleted project
  await pg.waitForTimeout(1800);const yr=new Date().getFullYear();
  await pg.evaluate(yr=>{const s=JSON.parse(localStorage.getItem('npi-local-v1'));s.moves['mv-left-0']={id:'mv-left-0',itemId:'ic6',qty:10,from:'MAIN',to:'P:gone',kind:'issue',ref:`IS-${yr}-050`,cost:0,at:new Date().toISOString()};s.moves['mv-left-1']={id:'mv-left-1',itemId:'ic6',qty:10,from:'P:gone',to:'MAIN',kind:'return',ref:`RT-${yr}-031`,cost:0,at:new Date().toISOString()};localStorage.setItem('npi-local-v1',JSON.stringify(s))},yr);
  await as('store','home');const nx=await pg.evaluate(()=>[window.__npi.nextCode('IS','issues'),window.__npi.nextCode('RT','returns'),window.__npi.nextCode('MR','mreqs')]);s=await ST();
  const used=new Set([...Object.values(s.issues||{}).map(i=>i.code),...Object.values(s.mreqs||{}).map(i=>i.code)]);
  ok(nx[0]===`IS-${yr}-051`&&nx[1]===`RT-${yr}-032`&&!used.has(nx[2]),`${tag} a new number follows the highest one in use and never repeats (${nx.join(', ')})`);
  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
