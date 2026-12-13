// Budgets of a multi-project contract in one screen (local preview mode), laptop and phone sizes.
//  - the budget editor of a project that shares a contract shows a tab per project of the contract;
//  - each project keeps its own lines: a project can start from the lines of another one of the contract or empty;
//  - one save stores every changed budget; a project left without a budget stays in study;
//  - a mistake in one project is reported with its name; a project outside a contract keeps the plain editor.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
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
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const tabsTxt=async()=>(await pg.locator('#gbTabs').innerText()).replace(/\s+/g,' ');
  let s;

  // ---------- a contract of three projects ----------
  await as('pgm','home');await pg.evaluate(()=>document.querySelector('[data-act="newOpp"]')?.click());await pg.waitForTimeout(300);
  await pg.selectOption('#sheet [data-k="clientId"]',Object.keys(seed.clients)[0]);await pg.waitForTimeout(250);await pg.selectOption('#sheet [data-k="multi"]','1');await pg.waitForTimeout(250);
  await pg.fill('#sheet [data-k="gname"]','عقد محطات الاختبار');await pg.fill('#sheet [data-k="names"]','محطة 1\nمحطة 2\nمحطة 3');await btn('حفظ الفرصة');
  s=await ST();const G=Object.values(s.projects).filter(p=>p.gname==='عقد محطات الاختبار').sort((a,b)=>a.createdAt.localeCompare(b.createdAt));const ids=G.map(p=>p.id);ok(G.length===3&&G.every(p=>p.stage==='study'),`${tag} three projects under one contract, all in study`);

  // ---------- project 1 starts from a template; the editor shows the three projects ----------
  await as('pgm','project-'+ids[0]);await click('[data-act="startBudget"]');await btn('متابعة');await pg.waitForTimeout(500);
  ok(await sheetOpen()&&await pg.locator('#gbTabs button').count()===3&&(await pg.locator('#gbTabs button.on').innerText()).includes('محطة 1'),`${tag} the budget screen opens with a tab per project of the contract`);await ovf('contract budgets');
  const rows1=await pg.locator('#sheet input[data-k^="res."][data-k$=".name"]').count();ok(rows1>3&&(await tabsTxt()).includes('لم تبدأ'),`${tag} project 1 holds its lines (${rows1}); the others have not started`);
  ok((await pg.locator('#gbHead').innerText()).includes('1 من 3 مشاريع لها موازنة'),`${tag} the header sums the contract (1 of 3 so far)`);

  // ---------- project 2 starts from the lines of project 1, then gets its own quantities ----------
  await click('#gbTabs button[data-id="'+ids[1]+'"]');ok(await has('#gbStart')&&await pg.locator('#gbStart [data-act="gbInit"]').count()===2,`${tag} project 2 offers: copy the lines of project 1, or start empty`);
  await click('#gbStart [data-act="gbInit"][data-src="'+ids[0]+'"]');const rows2=await pg.locator('#sheet input[data-k^="res."][data-k$=".name"]').count();ok(rows2===rows1&&!(await has('#gbStart')),`${tag} the lines are copied into project 2 (${rows2})`);
  const q0=await pg.inputValue('#sheet [data-k="res.0.qty"]');await pg.fill('#sheet [data-k="res.0.qty"]',String(Number(q0)*2));await pg.fill('#sheet [data-k="res.0.name"]','بند خاص بالمحطة 2');await pg.waitForTimeout(200);
  await click('#gbTabs button[data-id="'+ids[0]+'"]');ok(await pg.inputValue('#sheet [data-k="res.0.qty"]')===q0&&!(await pg.inputValue('#sheet [data-k="res.0.name"]')).includes('المحطة 2'),`${tag} project 1 keeps its own lines after project 2 was changed`);
  await click('#gbTabs button[data-id="'+ids[1]+'"]');ok(await pg.inputValue('#sheet [data-k="res.0.qty"]')===String(Number(q0)*2)&&(await pg.inputValue('#sheet [data-k="res.0.name"]'))==='بند خاص بالمحطة 2',`${tag} and project 2 keeps what was typed while moving between tabs`);
  ok((await pg.locator('#gbHead').innerText()).includes('2 من 3 مشاريع لها موازنة'),`${tag} the contract total now covers two projects`);

  // ---------- one save for the contract; project 3 untouched ----------
  await btn('حفظ موازنات العقد');s=await ST();const P1=s.projects[ids[0]],P2=s.projects[ids[1]],P3=s.projects[ids[2]];
  ok(P1.stage==='budget'&&P2.stage==='budget'&&P3.stage==='study'&&!P3.budget,`${tag} one save: projects 1 and 2 are in budget preparation, project 3 still in study`);
  ok(P2.budget.res.length===P1.budget.res.length&&P2.budget.res[0].name==='بند خاص بالمحطة 2'&&near(P2.budget.res[0].qty,P1.budget.res[0].qty*2)&&P1.budget.res[0].name!==P2.budget.res[0].name,`${tag} each project stored its own lines`);
  const idsA=new Set([...P1.budget.res,...P1.budget.boq].map(l=>l.id));ok([...P2.budget.res,...P2.budget.boq].every(l=>!idsA.has(l.id))&&P2.budget.res.filter(r=>r.boqId&&r.boqId!=='direct').every(r=>P2.budget.boq.some(b=>b.id===r.boqId)),`${tag} copied lines got their own identity and keep their links to the work items`);
  const c1=await pg.evaluate(ids=>ids.map(id=>window.__npi.bCost(window.__npi.P(id)).total),[ids[0],ids[1]]);ok(c1[1]>c1[0],`${tag} the cost of project 2 differs from project 1 (${Math.round(c1[0])} / ${Math.round(c1[1])})`);

  // ---------- reopening from another project; a mistake is reported with the project's name ----------
  await as('pgm','project-'+ids[1]);await click('[data-act="editBudget"]');ok((await pg.locator('#gbTabs button.on').innerText()).includes('محطة 2')&&await pg.inputValue('#sheet [data-k="res.0.name"]')==='بند خاص بالمحطة 2',`${tag} opening from project 2 shows its tab first`);
  await click('#gbTabs button[data-id="'+ids[2]+'"]');await click('#gbStart [data-act="gbInit"][data-src=""]');ok(await pg.locator('#sheet input[data-k^="res."][data-k$=".name"]').count()===0&&!(await has('#gbStart')),`${tag} project 3 starts empty`);
  await click('#sheet [data-act="addLine"][data-k="res"]');await pg.fill('#sheet [data-k="res.0.name"]','أعمال مدنية');await pg.selectOption('#sheet [data-k="res.0.cat"]','labor');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="res.0.cost"]','5000');
  await click('#gbTabs button[data-id="'+ids[1]+'"]');await btn('حفظ موازنات العقد');const et=await pg.locator('#sheet').innerText();ok(et.includes('«محطة 3»')&&et.includes('بنود الأعمال')&&(await pg.locator('#gbTabs button.on').innerText()).includes('محطة 3'),`${tag} a missing work item in project 3 is reported by name and its tab is shown`);
  s=await ST();ok(s.projects[ids[2]].stage==='study',`${tag} nothing is saved while one project has a mistake`);
  await click('#sheet [data-act="addLine"][data-k="boq"]');await pg.fill('#sheet [data-k="boq.0.name"]','أعمال مدنية');await pg.fill('#sheet [data-k="boq.0.share"]','100');await btn('حفظ موازنات العقد');s=await ST();
  ok(s.projects[ids[2]].stage==='budget'&&s.projects[ids[2]].budget.res.length===1&&near(s.projects[ids[2]].budget.res[0].cost,5000)&&s.projects[ids[1]].budget.res[0].name==='بند خاص بالمحطة 2',`${tag} after the fix project 3 is saved with its single line; the others are unchanged`);

  // ---------- the budgets of the contract are sent to the general manager together ----------
  await as('pgm','project-'+ids[0]);await click('[data-act="submitBudget"]');ok(await sheetOpen()&&await pg.locator('#gbSend tbody tr').count()===3,`${tag} sending opens one sheet for the three projects of the contract`);await btn('إرسال 3 مشاريع للمدير العام');s=await ST();
  ok(ids.every(id=>s.projects[id].stage==='budget_review'&&s.projects[id].budget.status==='submitted')&&new Set(ids.map(id=>s.projects[id].budget.batch)).size===1,`${tag} the three budgets wait for the general manager as one submission`);
  await as('pgm','project-'+ids[1]);ok(!(await has('[data-act="editBudget"]')),`${tag} a budget sent for approval is no longer editable`);
  // ---------- a project outside a contract keeps the plain editor ----------
  await as('pgm','project-pdemo1');if(await has('[data-act="setNeg"][data-v="accepted"]')){await click('[data-act="setNeg"][data-v="accepted"]')}
  s=await ST();const solo=Object.values(s.projects).find(p=>!p.gid&&p.stage==='study');if(solo){await as('pgm','project-'+solo.id);await click('[data-act="startBudget"]');await btn('متابعة');await pg.waitForTimeout(500);ok(await sheetOpen()&&!(await has('#gbHead'))&&await has('#sheet footer button'),`${tag} a project outside a contract opens the plain budget editor`);await closeSheet()}else ok(true,`${tag} (no single project in study to check)`);

  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
