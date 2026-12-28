// One contract for its projects in the projects list, the value of the stock, changing the project engineer before he
// starts, and tying budget material lines to stock items after approval (local preview mode), both sizes.
//  - the projects of one contract sit under a single line that opens, with one contract number that is corrected once for all;
//  - stock balances show each item's quantity, unit cost and value, the project sites summed in one column that opens;
//  - the engineer is replaced only while he has no daily report and no material request on the project;
//  - a material line without a stock item is tied to one (all of it or part of it), one by one or by name on every running project.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
const T=d=>d+'T08:00:00.000Z';const G=['pg1','pg2','pg3','pg4'];
G.forEach((id,i)=>{const p=JSON.parse(JSON.stringify(seed.projects.pdemo4));Object.assign(p,{id,code:'NPI-2026-09'+(i+1),name:`محطات الاختبار — مشروع ${i+1} من 4`,gid:'g-t',gname:'عقد محطات الاختبار',gno:'G-2026-001',log:[],createdAt:`2026-11-0${i+2}T08:00:00.000Z`});delete p.handover;delete p.materialsDone;p.contract={...p.contract,no:''};
 const res=p.budget.res;if(id!=='pg3'){const mc=res.find(r=>r.id==='r0037');mc.name='موصلات mc4';delete mc.itemId}
 if(id==='pg1'){const inv=res.find(r=>r.id==='r002w');inv.name='محولات الطاقه الشمسيه';inv.qty=2;delete inv.itemId}
 seed.projects[id]=p});
Object.assign(seed.moves,{sv1:{id:'sv1',itemId:'ic6',qty:1000,from:'SUP',to:'MAIN',kind:'grn',ref:'T-SV',cost:4,at:T('2026-11-10')},sv2:{id:'sv2',itemId:'ic6',qty:100,from:'MAIN',to:'P:pg2',kind:'issue',ref:'T-SV2',cost:4,at:T('2026-11-12')}});
seed.mreqs.mq4={id:'mq4',code:'MR-2026-090',project:'pg4',date:'2026-11-15',lines:[{resId:'r0037',name:'موصلات mc4',line:'موصلات mc4',unit:'عدد',qty:20,issued:0,received:0}],note:'',status:'approved',by:'u0005',at:T('2026-11-15')};
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',m);if(!c)fails++};
(async()=>{
 const b=await chromium.launch();
 for(const [vw,vh,tag] of [[1366,860,'lap'],[390,844,'mob']]){
  const ctx=await b.newContext({viewport:{width:vw,height:vh}});const pg=await ctx.newPage();const lap=vw>700;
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
  const hasBtn=async label=>(await pg.locator('#sheet footer button',{hasText:label}).count())>0;
  const err=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').last().innerText():'';
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const near=(a,b,e=0.006)=>Math.abs(a-b)<=e;const npi=(fn,...a)=>pg.evaluate(([fn,a])=>window.__npi[fn](...a),[fn,a]);
  const tab=async k=>{await click(`[data-act="ptab"][data-k="${k}"]`)};const has=async sel=>(await vis(sel).count())>0;
  const num=t=>Number(String(t).replace(/[^\d.\-]/g,''));
  const rowSel=lap?'tr':'.mcard';const grow=()=>vis(`${rowSel}[data-grow]`);const kid=id=>vis(`${rowSel}[data-r="project-${id}"]`);
  let s,r;const shot=async k=>{if(process.env.SHOTS)await pg.screenshot({path:path.join(process.env.SHOTS,`t31-${tag}-${k}.png`),fullPage:false})};

  // ---------- A. one line for the contract in the projects list ----------
  await as('gm','projects');
  ok(await grow().count()===1&&await grow().first().getAttribute('data-grow')==='4',`${tag} A the four projects of the contract sit under one line`);
  ok(await kid('pg1').count()===0&&await kid('pdemo4').count()===1,`${tag} A its projects are folded; a project with its own contract stays a line`);
  r=await grow().first().innerText();ok(r.includes('عقد محطات الاختبار')&&r.includes('G-2026-001')&&r.includes('4 مشاريع'),`${tag} A the contract line carries its name, one number and the count: ${r.replace(/\s+/g,' ').slice(0,90)}`);
  if(lap){const cells=await grow().first().locator('td').allInnerTexts();const one=num((await kid('pdemo4').first().locator('td').allInnerTexts())[4]);ok(near(num(cells[4]),one*4,4),`${tag} A the contract value is the sum of its projects (${cells[4]} = 4 × ${one})`)}
  await grow().first().click();await pg.waitForTimeout(300);ok(await kid('pg1').count()===1&&await kid('pg4').count()===1&&await vis('.gkid').count()===4,`${tag} A opening the contract shows its four projects`);
  await ovf('projects list with a contract open');await shot('list-open');
  await grow().first().click();await pg.waitForTimeout(300);ok(await kid('pg2').count()===0,`${tag} A and folds again`);
  await vis('.toolbar input[type="search"],.toolbar input.in').first().fill('مشروع 2 من 4');await pg.waitForTimeout(500);
  ok(await kid('pg2').count()===1&&await kid('pg1').count()===0&&await grow().count()===0&&(!lap||(await vis('[data-gtag]').first().innerText()).includes('G-2026-001')),`${tag} A a search for one project shows it alone, with its contract`);
  await vis('.toolbar input[type="search"],.toolbar input.in').first().fill('G-2026-001');await pg.waitForTimeout(500);ok(await grow().count()===1&&await vis('.gkid').count()===4&&await kid('pdemo4').count()===0,`${tag} A a search by contract number shows the contract opened on its projects`);
  await kid('pg2').first().click();await pg.waitForTimeout(400);ok((await pg.locator('h1').first().innerText()).includes('مشروع 2 من 4'),`${tag} A a project under the contract opens`);
  await as('gm','projects');await vis('.toolbar input[type="search"],.toolbar input.in').first().fill('');await pg.waitForTimeout(400);

  // ---------- B. the contract of the project: its projects and one number ----------
  await as('gm','project-pg1');r=await vis('[data-cinfo]').first().innerText();ok(r.includes('عقد محطات الاختبار')&&r.includes('G-2026-001')&&r.includes('4 مشاريع'),`${tag} B the project shows its contract, its number and the count`);
  await click('[data-act="contractInfo"]');ok(await pg.locator('#cinfoList tbody tr.click').count()===4&&await pg.locator('#cinfoList [data-ctotal]').count()===1,`${tag} B the contract sheet lists its four projects and their total`);await ovf('contract sheet');await shot('contract');
  await btn('حفظ');s=await ST();ok(G.every(id=>s.projects[id].contract.no===''&&s.projects[id].log.length===0),`${tag} B saving without a change writes nothing`);await closeSheet();
  await click('[data-act="contractInfo"]');await pg.fill('#sheet [data-k="no"]','CT-2026-004');await btn('حفظ');ok((await err()).includes('مستخدم في مشروع آخر'),`${tag} B a number of another contract is refused`);
  await pg.fill('#sheet [data-k="no"]','NPI2602002');await pg.fill('#sheet [data-k="gname"]','عقد المحطات الأربع');await btn('حفظ');s=await ST();
  ok(G.every(id=>s.projects[id].contract.no==='NPI2602002'&&s.projects[id].gname==='عقد المحطات الأربع')&&s.projects.pdemo4.contract.no==='CT-2026-004',`${tag} B one number and one name saved on the four projects, nothing else touched`);
  ok(s.projects.pg3.log[0].text.includes('NPI2602002')&&await npi('cno',s.projects.pg2)==='NPI2602002',`${tag} B logged on each project`);
  await as('gm','projects');r=await grow().first().innerText();ok(r.includes('NPI2602002')&&r.includes('عقد المحطات الأربع')&&!r.includes('G-2026-001'),`${tag} B the list shows the corrected number`);
  await as('gm','project-pdemo4');r=await vis('[data-cinfo]').first().innerText();ok(r.includes('CT-2026-004'),`${tag} B a single project shows its own contract number`);
  await as('eng1','project-pg1');await click('[data-act="contractInfo"]');ok(await sheetOpen()&&!(await hasBtn('حفظ'))&&await pg.locator('#sheet [data-k="no"]').count()===0,`${tag} B the engineer reads the contract and cannot change it`);await closeSheet();

  // ---------- C. changing the project engineer before he starts ----------
  ok(!(await has('[data-act="changeEng"]')),`${tag} C the engineer has no button to change the engineer`);
  await as('gm','project-pdemo4');await click('[data-act="changeEng"]');ok(await pg.locator('#engLock').count()===1&&!(await hasBtn('تغيير المهندس')),`${tag} C refused once the engineer has daily reports and requests on the project`);
  r=await pg.locator('#engLock').innerText();ok(r.includes('12 تقرير تنفيذ')&&r.includes('2 طلب مواد'),`${tag} C with the reason: ${r.replace(/\s+/g,' ').slice(0,110)}`);await closeSheet();
  await as('gm','project-pg1');await click('[data-act="changeEng"]');r=await pg.locator('#sheet [data-k="eng"] option').allInnerTexts();ok(r.length===1&&r[0].includes(seed.team.u0006.name),`${tag} C the other active engineers are offered`);
  ok(await pg.locator('#sheet [data-k="all"]').count()===1&&(await pg.locator('#sheet .check').innerText()).includes('(2)'),`${tag} C the rest of the contract is offered, without the project he already works on`);await ovf('change engineer sheet');await shot('eng');
  await pg.fill('#sheet [data-k="note"]','إعادة توزيع');await btn('تغيير المهندس');s=await ST();
  ok(s.projects.pg1.setup.engineerId==='u0006'&&s.projects.pg1.setup.engLog.length===1&&s.projects.pg1.setup.engLog[0].from==='u0005'&&s.projects.pg2.setup.engineerId==='u0005',`${tag} C this project only moves to the new engineer`);
  ok(s.projects.pg1.log[0].text.includes('تغيير مهندس المشروع')&&s.projects.pg1.log[0].text.includes('إعادة توزيع'),`${tag} C logged with the reason`);
  await as('pgm','project-pg2');await click('[data-act="changeEng"]');await pg.check('#sheet [data-k="all"]');await btn('تغيير المهندس');s=await ST();
  ok(s.projects.pg2.setup.engineerId==='u0006'&&s.projects.pg3.setup.engineerId==='u0006'&&s.projects.pg4.setup.engineerId==='u0005',`${tag} C with the rest of the contract: all but the one he works on`);
  await as('eng2','projects');await click('[data-act="pfilter"][data-k="all"]');ok(await grow().count()===1&&await grow().first().getAttribute('data-grow')==='3'&&(await grow().first().innerText()).includes('3 من 4'),`${tag} C the new engineer sees his three projects of the contract`);
  await as('eng1','projects');await click('[data-act="pfilter"][data-k="all"]');ok(await grow().count()===0&&await kid('pg4').count()===1&&await kid('pg1').count()===0&&(lap?await vis('[data-gtag]').count()===1:true),`${tag} C the former engineer keeps only the project he works on, shown with its contract`);

  await pg.evaluate(()=>{const s=JSON.parse(localStorage.getItem('npi-local-v1'));s.projects.pg3.setup.engineerId='';localStorage.setItem('npi-local-v1',JSON.stringify(s))});
  await as('gm','project-pg3');ok((await vis('[data-act="changeEng"]').first().innerText()).includes('تعيين مهندس'),`${tag} C a running project without an engineer offers to assign one`);
  await click('[data-act="changeEng"]');await pg.selectOption('#sheet [data-k="eng"]','u0006');await btn('تعيين المهندس');s=await ST();ok(s.projects.pg3.setup.engineerId==='u0006'&&s.projects.pg3.log[0].text.includes('تعيين المهندس'),`${tag} C and he is assigned`);

  // ---------- D. stock balances with their value ----------
  await as('gm','stock');const sheet=await pg.evaluate(()=>window.__npi.stockSheet(Object.values(JSON.parse(localStorage.getItem('npi-local-v1')).items),window.__npi.siteList()).map(r=>({id:r.i.id,main:r.main,uc:r.uc,mainV:r.mainV,sq:r.sq,sv:r.sv,per:r.per.map(x=>[x.p.id,x.q,x.v])})));
  const c6=sheet.find(x=>x.id==='ic6');ok(await pg.locator('#stockVal [data-sval]').count()===3,`${tag} D three totals: main warehouse, project sites, all`);
  ok(await pg.locator('#balTable thead th').count()===10,`${tag} D one column for all project sites instead of a column per project`);
  r=await pg.locator('#balTable tr[data-bal="ic6"]');ok(near(num(await r.locator('[data-uc]').innerText()),c6.uc,0.006)&&near(num(await r.locator('[data-mv]').innerText()),c6.mainV)&&near(c6.mainV,c6.main*c6.uc,c6.main*0.0001)&&c6.mainV>0,`${tag} D each item shows its unit cost and the value of its balance (${c6.main} × ${c6.uc} = ${c6.mainV})`);
  const p2=c6.per.find(x=>x[0]==='pg2');ok(p2&&p2[1]===100&&near(p2[2],400),`${tag} D what is on a site is valued at the cost it was issued at (100 × 4)`);
  ok(near(num(await r.locator('[data-sv]').innerText()),c6.sv)&&near(num(await r.locator('[data-tv]').innerText()),c6.mainV+c6.sv),`${tag} D site value and total value on the line`);
  const tot=sheet.reduce((t,x)=>t+x.mainV+x.sv,0);ok(near(num(await pg.locator('#stockVal [data-sval="total"] .v').innerText()),tot,1)&&near(num(await pg.locator('#balTotal td').last().innerText()),tot,0.02),`${tag} D the totals add up (${Math.round(tot*100)/100})`);
  await ovf('stock balances');await shot('stock');
  await r.locator('[data-act="balSites"]').click();await pg.waitForTimeout(300);r=await pg.locator('#balSites').innerText();ok(r.includes('مشروع 2 من 4')&&r.includes('100')&&r.includes('400'),`${tag} D the sites of an item open with quantity and value per project`);await ovf('sites of an item');await shot('sites');await closeSheet();
  // the cost of every movement, to review what an issue was priced at
  await as('gm','stock');await click('[data-act="stab"][data-k="moves"]');ok(await pg.locator('#movesTable thead th').count()===9,`${tag} D stock movements show unit cost and value`);
  await pg.selectOption('#flt-moves-item','ic6');await pg.waitForTimeout(400);await pg.selectOption('#flt-moves-kind','issue');await pg.waitForTimeout(400);
  s=await ST();const iss=Object.values(s.moves).filter(m=>m.itemId==='ic6'&&m.kind==='issue');const iq=iss.reduce((t,m)=>t+m.qty,0);
  r=await pg.locator('#movesTable tbody tr',{hasText:'T-SV2'}).first();ok(num(await r.locator('[data-mc]').innerText())===4&&num(await r.locator('[data-mval]').innerText())===400,`${tag} D an issue shows the cost it left the warehouse at and its value`);
  r=await pg.locator('#movesTotal td').allInnerTexts();ok(await pg.locator('#movesTable tbody tr').count()===iss.length+1&&near(num(r[1]),iq)&&num(r[3])>0&&near(num(r[2]),num(r[3])/iq,0.006),`${tag} D filtered by item and kind: total quantity, average cost and value (${r[1]} × ${r[2]} = ${r[3]})`);await ovf('stock movements');await shot('moves');
  await click('[data-act="fltClear"]');
  await as('store','stock');await click('[data-act="stab"][data-k="moves"]');ok(await pg.locator('#movesTable thead th').count()===7&&await pg.locator('#movesTotal').count()===0,`${tag} D the storekeeper sees movements without costs`);await click('[data-act="stab"][data-k="balances"]');
  await as('store','stock');ok(await pg.locator('#stockVal').count()===0&&await pg.locator('#balTable thead th').count()===6&&await pg.locator('#balTable [data-uc]').count()===0,`${tag} D without the money permission: quantities only`);

  // ---------- E. tying a budget material line to a stock item ----------
  await as('gm','project-pg1');await shot('overview');await tab('materials');await shot('materials');ok(await vis('[data-unlinked]').count()===2&&await vis('[data-act="linkRes"]').count()>=2,`${tag} E unlinked material lines are marked with a button to tie them`);
  const cost0=await pg.evaluate(()=>{const p=JSON.parse(localStorage.getItem('npi-local-v1')).projects.pg1;return p.budget.res.reduce((t,r)=>t+r.qty*r.cost,0)});
  await click('tr[data-res="r002w"] [data-act="linkRes"]');ok(await sheetOpen()&&await pg.locator('#sheet [data-k="item"] option[value="iroom"]').count()===0&&await pg.locator('#sheet [data-k="item"] option[value="iinv630"]').count()===1,`${tag} E items already tied to another line are not offered`);await ovf('link sheet');await shot('link');
  await btn('ربط');ok((await err()).includes('اختر الصنف'),`${tag} E an item is required`);
  await pg.selectOption('#sheet [data-k="item"]','iinv630');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="qty"]','3');await btn('ربط');ok((await err()).includes('لا تتجاوز كمية البند'),`${tag} E not more than the line quantity`);
  await pg.fill('#sheet [data-k="qty"]','1');await btn('ربط');s=await ST();let res=s.projects.pg1.budget.res;let i=res.findIndex(x=>x.id==='r002w');
  ok(res[i].itemId==='iinv630'&&res[i].qty===1&&res[i+1].name===res[i].name&&res[i+1].qty===1&&!res[i+1].itemId&&res[i+1].cost===res[i].cost&&res[i+1].id!==res[i].id,`${tag} E part of the line is tied; the rest stays a line of its own`);
  ok(near(res.reduce((t,x)=>t+x.qty*x.cost,0),cost0),`${tag} E the budget total does not change`);
  const rest=res[i+1].id;await tab('materials');await click(`tr[data-res="${rest}"] [data-act="linkRes"]`);ok(await pg.locator('#sheet [data-k="item"] option[value="iinv630"]').count()===0,`${tag} E the item just tied is no longer offered`);
  await pg.selectOption('#sheet [data-k="item"]','iinv75');await pg.waitForTimeout(250);await btn('ربط');s=await ST();ok(s.projects.pg1.budget.res.find(x=>x.id===rest).itemId==='iinv75',`${tag} E the rest is tied to another item`);
  await tab('materials');ok(await vis('[data-unlinked]').count()===1&&(await vis(`tr[data-res="${rest}"] [data-act="linkRes"]`).first().innerText()).includes('تغيير الصنف'),`${tag} E a tied line with nothing requested can still change its item`);
  await as('gm','project-pdemo4');await tab('materials');ok(await vis('tr[data-res="r002u"] [data-act="linkRes"]').count()===0,`${tag} E a line with materials received keeps its item`);
  await as('eng2','project-pg1');await tab('materials');ok(!(await has('[data-act="linkRes"]')),`${tag} E the engineer does not tie lines`);
  await click('[data-act="newMreq"]');r=await pg.locator('#mreqItems').innerText();ok(r.includes(seed.items.iinv630.name)&&r.includes(seed.items.iinv75.name),`${tag} E the tied items can now be requested from the warehouse`);await closeSheet();
  // by name, on every running project
  await as('admin','settings');await click('[data-act="settab"][data-k="data"]');ok(await pg.locator('#linkCard').count()===0,`${tag} E the system administrator does not tie budget lines`);
  await as('gm','settings');await click('[data-act="settab"][data-k="data"]');ok(await pg.locator('#linkCard [data-unl]').getAttribute('data-unl')==='3',`${tag} E settings count the unlinked lines of running projects`);
  await click('[data-act="bulkLink"]');ok(await pg.locator('#bulkLink tbody tr').count()===1&&(await pg.locator('#bulkLink tbody tr').first().innerText()).includes('موصلات mc4'),`${tag} E one line per name with its number of projects`);await ovf('bulk link sheet');await shot('bulk');
  await btn('تطبيق الربط');ok((await err()).includes('اختر صنفاً'),`${tag} E nothing chosen, nothing done`);
  await pg.selectOption('#sheet [data-k="m.0"]','imc4');await pg.waitForTimeout(200);await btn('تطبيق الربط');await pg.waitForTimeout(600);s=await ST();
  ok(['pg1','pg2','pg4'].every(id=>s.projects[id].budget.res.find(x=>x.id==='r0037').itemId==='imc4'),`${tag} E the name is tied on the three projects that carry it`);
  ok(s.mreqs.mq4.lines[0].itemId==='imc4'&&s.mreqs.mq4.lines[0].name===seed.items.imc4.name,`${tag} E an open request on the line now carries the item`);
  await as('gm','settings');await click('[data-act="settab"][data-k="data"]');ok(await pg.locator('#linkCard [data-unl]').getAttribute('data-unl')==='0'&&await pg.locator('[data-act="bulkLink"]').count()===0,`${tag} E nothing left to tie`);
  await as('store','stock');await click('[data-act="stab"][data-k="queue"]');await click('[data-act="fulfillMreq"][data-id="mq4"]');await btn('تنفيذ');s=await ST();
  ok(Object.values(s.issues).some(i=>i.mreq==='mq4'&&i.status==='sent'&&i.lines[0].itemId==='imc4')&&!Object.values(s.moves).some(m=>m.to==='P:pg4'&&m.itemId==='imc4'),`${tag} E the storekeeper issues it; nothing moves before the engineer's receipt`);
  await as('eng1','home');await click('[data-act="confirmIssue"]');s=await ST();ok(Object.values(s.moves).some(m=>m.to==='P:pg4'&&m.itemId==='imc4'&&m.qty===20)&&s.mreqs.mq4.status==='done',`${tag} E the engineer confirms and it enters the site's stock`);
  ok(!errs.length,`${tag} no page errors ${errs.slice(0,3).join(' | ')}`);
  await ctx.close();
 }
 await b.close();console.log(`\n${n-fails}/${n} passed`);process.exit(fails?1:0);
})();
