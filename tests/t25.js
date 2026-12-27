// Budgets of a multi-project contract: one submission and one review (local preview mode), laptop and phone sizes.
//  - the budget tab shows the budgets of the whole contract; a project in a budget stage opens on that tab;
//  - the projects manager sends every budget of the contract together, and only when all are complete;
//  - the general manager gets one task and one screen with each project's table, and decides once:
//    approve all, return all, or approve the rest while returning chosen projects;
//  - a returned project is sent again on its own; a later project joins the contract or starts a new one.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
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
  const has=async sel=>(await vis(sel).count())>0;
  const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
  const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(200)}};
  const btn=async label=>{const l=pg.locator('#sheet footer button',{hasText:label});if(!(await l.count())){ok(false,`${tag} no sheet button «${label}» @${cur}: `+(await pg.locator('#sheet footer button').allInnerTexts()).join('|'));return}await l.first().click();await pg.waitForTimeout(700)};
  const err=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').last().innerText():'';
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const tabOn=async()=>(await vis('.tabs [data-act="ptab"].on').first().innerText().catch(()=>''));
  const cid=Object.keys(seed.clients)[0];let s,r;

  // ---------- a contract of three projects for a saved client ----------
  await as('pgm','clients');await click(`[data-act="newProject"][data-client="${cid}"]`);await pg.selectOption('#sheet [data-k="multi"]','1');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="gname"]','عقد محطات المزرعة');await pg.fill('#sheet [data-k="names"]','محطة 1\nمحطة 2\nمحطة 3');await btn('حفظ المشروع وبدء الدراسة');
  s=await ST();const ids=Object.values(s.projects).filter(p=>p.gname==='عقد محطات المزرعة').sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).map(p=>p.id);
  ok(ids.length===3&&(await tabOn()).includes('الموازنة')&&await has('#gbCard')&&await pg.locator('#gbCard tbody tr').count()===3,`${tag} the new contract opens on the budget tab with the three projects listed`);await ovf('contract budgets card');
  await click('[data-act="startBudget"]');await btn('متابعة');await pg.waitForTimeout(500);await click('#gbTabs button[data-id="'+ids[1]+'"]');await click('#gbStart [data-act="gbInit"][data-src="'+ids[0]+'"]');await btn('حفظ موازنات العقد');

  // ---------- nothing is sent until every project of the contract has a complete budget ----------
  await as('pgm','project-'+ids[0]);ok((await vis('[data-act="submitBudget"]').first().innerText()).includes('موازنات العقد'),`${tag} the send button speaks of the contract's budgets`);
  await click('[data-act="submitBudget"]');r=await pg.locator('#sheet').innerText();ok(await pg.locator('#gbSend tbody tr').count()===3&&r.includes('غير مكتملة')&&r.includes('«محطة 3»')&&await pg.locator('#sheet footer button',{hasText:'للمدير العام'}).count()===0,`${tag} sending is refused while project 3 has no budget, and says which`);await ovf('send sheet');await closeSheet();
  s=await ST();ok(ids.every(id=>s.projects[id].stage!=='budget_review'),`${tag} nothing was sent`);
  await as('pgm','project-'+ids[0]);await click('[data-act="ptab"][data-k="budget"]');await click('#gbCard [data-act="editBudget"]');await click('#gbTabs button[data-id="'+ids[2]+'"]');await click('#gbStart [data-act="gbInit"][data-src="'+ids[0]+'"]');await btn('حفظ موازنات العقد');

  // ---------- one submission ----------
  await as('pgm','project-'+ids[2]);await click('[data-act="submitBudget"]');r=await pg.locator('#sheet').innerText();ok(!r.includes('غير مكتملة')&&(r.match(/جاهزة/g)||[]).length>=3,`${tag} with the three budgets complete the sheet shows them ready, with the contract totals`);
  await btn('إرسال 3 مشاريع للمدير العام');s=await ST();ok(ids.every(id=>s.projects[id].stage==='budget_review'&&s.projects[id].budget.status==='submitted')&&new Set(ids.map(id=>s.projects[id].budget.batch)).size===1,`${tag} the three budgets are sent to the general manager in one step`);
  await as('pgm','projects');await click('[data-act="pfilter"][data-k="pre"]');await click('[data-act="gtoggle"]');await click(`[data-act="nav"][data-r="project-${ids[1]}"]`);ok((await tabOn()).includes('الموازنة')&&(await pg.locator('.content').innerText()).includes('بانتظار المدير العام')&&await pg.locator('.content table').count()>=2,`${tag} the projects manager opens a project of the contract straight on its budget table`);
  ok(!(await has('[data-act="editBudget"]'))&&!(await has('[data-act="submitBudget"]')),`${tag} and cannot edit or resend while it waits`);

  // ---------- the general manager: one task, one screen, each project's table ----------
  await as('gm','home');r=(await pg.locator('.content').innerText()).replace(/\s+/g,' ');ok(r.includes('اعتماد موازنات العقد — عقد محطات المزرعة (3 مشاريع)')&&!r.includes('اعتماد الموازنة التقديرية — محطة 1'),`${tag} the general manager has one task for the contract, not one per project`);
  await as('gm','projects');await click('[data-act="pfilter"][data-k="pre"]');await click('[data-act="gtoggle"]');await click(`[data-act="nav"][data-r="project-${ids[0]}"]`);ok((await tabOn()).includes('الموازنة')&&await has('#gbCard [data-act="reviewGroupBudget"]')&&(await pg.locator('.content').innerText()).includes('الموازنة التقديرية'),`${tag} opening the project shows him the budget table and the contract's budgets`);
  await click('[data-act="reviewGroupBudget"]');ok(await pg.locator('#gbrTabs button').count()===3&&await pg.locator('#gbrBody table.gbro tbody tr').count()>3&&(await pg.locator('#gbrHead').innerText()).includes('3 مشاريع'),`${tag} the review screen has a tab per project with its budget table and the contract totals`);await ovf('review sheet');
  await click('#gbrTabs button[data-id="'+ids[1]+'"]');ok((await pg.locator('#gbrBody').innerText()).includes('محطة 2'),`${tag} moving between the projects shows each one's table`);
  await pg.locator('#sheet [data-k="ret.'+ids[1]+'"]').check();await click('#gbrTabs button[data-id="'+ids[0]+'"]');await btn('اعتماد وإصدار عرض السعر');r=await err();ok(r.includes('«محطة 2»')&&(await pg.locator('#gbrTabs button.on').innerText()).includes('محطة 2'),`${tag} returning a project needs its notes, and its tab is shown`);
  await pg.fill('#sheet [data-k="notes.'+ids[1]+'"]','خفّض تكلفة الهياكل');await btn('اعتماد وإصدار عرض السعر');s=await ST();
  ok(s.projects[ids[0]].stage==='quote'&&s.projects[ids[2]].stage==='quote'&&s.projects[ids[0]].quote.no!==s.projects[ids[2]].quote.no&&s.projects[ids[0]].budget.status==='approved',`${tag} approve the rest: projects 1 and 3 are approved with their quotations`);
  ok(s.projects[ids[1]].stage==='budget'&&s.projects[ids[1]].budget.status==='returned'&&s.projects[ids[1]].budget.note==='خفّض تكلفة الهياكل',`${tag} and project 2 is back with the projects manager, with the note`);

  // ---------- the returned project goes again on its own; return all; approve ----------
  await as('pgm','project-'+ids[1]);await click('[data-act="submitBudget"]');ok(await pg.locator('#gbSend tbody tr').count()===1,`${tag} the returned project is sent again on its own`);await btn('إرسال للمدير العام');
  await as('gm','home');ok((await pg.locator('.content').innerText()).replace(/\s+/g,' ').includes('اعتماد موازنات العقد — عقد محطات المزرعة'),`${tag} the general manager gets the task again`);
  await as('gm','project-'+ids[1]);await click('[data-act="reviewGroupBudget"]');ok(await pg.locator('#gbrTabs button').count()===1,`${tag} only the waiting project is in the review`);await btn('إعادة الكل للتعديل');ok((await err()).includes('سبب الإعادة'),`${tag} returning all needs a reason`);
  await pg.fill('#sheet [data-k="note"]','الهامش ما زال منخفضاً');await btn('إعادة الكل للتعديل');s=await ST();ok(s.projects[ids[1]].stage==='budget'&&s.projects[ids[1]].budget.note==='الهامش ما زال منخفضاً',`${tag} «إعادة الكل» returns what was waiting`);
  await as('pgm','project-'+ids[1]);await click('[data-act="submitBudget"]');await btn('إرسال للمدير العام');await as('gm','project-'+ids[1]);await click('[data-act="reviewGroupBudget"]');await btn('اعتماد وإصدار عرض السعر');s=await ST();
  ok(ids.every(id=>s.projects[id].stage==='quote'&&s.projects[id].quote?.status==='open'),`${tag} after the last approval the three projects stand at the quotation, ready for one contract`);

  // ---------- a later project: joins the contract, or starts its own ----------
  await as('pgm','projects');await click('.ph [data-act="newProject"]');await pg.selectOption('#sheet [data-k="clientId"]',cid);await pg.waitForTimeout(300);ok(await pg.locator('#sheet [data-k="attach"] option').count()===2,`${tag} a new project for this client asks: a new contract, or the existing one`);
  await pg.selectOption('#sheet [data-k="attach"]',s.projects[ids[0]].gid);await pg.waitForTimeout(300);ok(await pg.locator('#sheet [data-k="multi"]').count()===0&&await has('#attachHint'),`${tag} joining the existing contract asks only for the project names`);await ovf('new project sheet');
  await btn('حفظ المشروع وبدء الدراسة');ok((await err()).includes('اسم المشروع'),`${tag} a name is required`);await pg.fill('#sheet [data-k="names"]','محطة 4');await btn('حفظ المشروع وبدء الدراسة');s=await ST();
  const p4=Object.values(s.projects).find(p=>p.name==='محطة 4');ok(!!p4&&p4.gid===s.projects[ids[0]].gid&&p4.gno===s.projects[ids[0]].gno&&p4.stage==='study'&&!p4.annex&&p4.clientId===cid,`${tag} project 4 joins the same contract`);
  await click('[data-act="startBudget"]');await btn('متابعة');await pg.waitForTimeout(500);ok(await sheetOpen()&&!(await has('#gbHead')),`${tag} its budget is prepared alone (the others are approved)`);await btn('حفظ الموازنة');await closeSheet();
  await as('pgm','project-'+p4.id);await click('[data-act="submitBudget"]');ok(await pg.locator('#gbSend tbody tr').count()===1,`${tag} and sent alone`);await btn('إرسال للمدير العام');await as('gm','project-'+p4.id);await click('[data-act="reviewGroupBudget"]');await btn('اعتماد وإصدار عرض السعر');s=await ST();ok(s.projects[p4.id].stage==='quote',`${tag} approved: four projects of the contract at the quotation`);
  await as('pgm','projects');await click('.ph [data-act="newProject"]');await pg.selectOption('#sheet [data-k="clientId"]',cid);await pg.waitForTimeout(300);await pg.fill('#sheet [data-k="name"]','مشروع بعقد مستقل');await btn('حفظ المشروع وبدء الدراسة');s=await ST();
  const solo=Object.values(s.projects).find(p=>p.name==='مشروع بعقد مستقل');ok(!!solo&&!solo.gid&&solo.clientId===cid,`${tag} «عقد جديد مستقل» starts a project outside the contract`);

  // ---------- a project outside a contract: the approval sheet shows its table too ----------
  await as('gm','project-pdemo2');ok(await has('[data-act="approveBudget"]')&&!(await has('[data-act="reviewGroupBudget"]')),`${tag} a single project keeps its own approval`);await click('[data-act="approveBudget"]');ok(await pg.locator('#sheet table.gbro tbody tr').count()>3,`${tag} whose sheet now shows the budget table`);await ovf('single approval');await closeSheet();
  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
