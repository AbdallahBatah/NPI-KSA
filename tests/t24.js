// A new project for a client already saved in the system (local preview mode), laptop and phone sizes.
//  - the projects screen has «مشروع جديد»: the client is chosen from the saved clients, nothing is typed again;
//  - the clients screen starts a project for a client from his row or from his card;
//  - the project starts at the study stage (never as a prospect); a client saved without a phone or a city is accepted;
//  - prospects are still registered from the pipeline screen.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
seed.clients.cbare={id:'cbare',name:'عميل الأرشيف بلا بيانات'};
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
  const err=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').first().innerText():'';
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const cid=Object.keys(seed.clients)[0];const cname=seed.clients[cid].name;let s,before;

  // ---------- the projects screen ----------
  await as('pgm','projects');ok(await has('.ph [data-act="newProject"]')&&!(await has('.ph [data-act="newLead"]'))&&(await vis('.ph [data-act="newProject"]').innerText()).includes('مشروع جديد'),`${tag} the projects screen has «مشروع جديد», not «عميل محتمل جديد»`);
  await click('.ph [data-act="newProject"]');ok(await sheetOpen()&&(await pg.locator('#sheet').innerText()).includes('مشروع جديد')&&await pg.locator('#sheet [data-k="client.name"]').count()===0&&await pg.locator('#sheet [data-k="clientId"] option').count()===Object.keys(seed.clients).length+1,`${tag} the sheet asks to choose one of the saved clients; no client data is typed`);await ovf('new project');
  await btn('حفظ المشروع وبدء الدراسة');ok((await err()).includes('اختر العميل'),`${tag} a client must be chosen`);
  await pg.selectOption('#sheet [data-k="clientId"]',cid);await pg.waitForTimeout(300);ok((await pg.locator('#projClient').innerText()).includes(cname),`${tag} the chosen client's details are shown`);
  await pg.fill('#sheet [data-k="name"]','محطة اختبار جديدة');s=await ST();before=Object.keys(s.projects).length;await btn('حفظ المشروع وبدء الدراسة');s=await ST();
  let p=Object.values(s.projects).find(x=>x.name==='محطة اختبار جديدة');ok(!!p&&p.stage==='study'&&p.neg==='accepted'&&p.clientId===cid&&p.client.name===cname&&Object.keys(s.projects).length===before+1&&Object.keys(s.clients).length===Object.keys(seed.clients).length,`${tag} the project is saved for that client at the study stage; no client is duplicated`);
  ok(pg.url().includes('project-'+p.id)&&await has('[data-act="startBudget"]'),`${tag} it opens ready for the study and the budget`);

  // ---------- the clients screen ----------
  await as('pgm','clients');ok(await vis(`[data-act="newProject"][data-client="${cid}"]`).count()===1,`${tag} every client has «مشروع جديد»`);await ovf('clients');
  await click(`[data-act="newProject"][data-client="cbare"]`);ok(await sheetOpen()&&await pg.inputValue('#sheet [data-k="clientId"]')==='cbare'&&(await pg.locator('#sheet').innerText()).includes('عميل الأرشيف بلا بيانات')&&!(await pg.locator('#sheet').innerText()).includes('عميل محتمل'),`${tag} it opens a new project for that client, not a prospect`);
  await btn('حفظ المشروع وبدء الدراسة');s=await ST();p=Object.values(s.projects).find(x=>x.clientId==='cbare');ok(!!p&&p.stage==='study'&&p.name.includes('عميل الأرشيف'),`${tag} a client saved without a phone or a city gets his project`);
  await as('pgm','clients');await vis(`[data-act="editClient"][data-id="${cid}"]`).first().click({position:{x:12,y:12}});await pg.waitForTimeout(400);ok(await sheetOpen()&&await pg.locator('#sheet footer button',{hasText:'مشروع جديد لهذا العميل'}).count()===1&&await pg.locator('#sheet footer button',{hasText:'عميل محتمل'}).count()===0,`${tag} the client's card offers «مشروع جديد لهذا العميل»`);
  await btn('مشروع جديد لهذا العميل');ok(await pg.inputValue('#sheet [data-k="clientId"]')===cid&&await pg.locator('#sheet footer button',{hasText:'حفظ المشروع وبدء الدراسة'}).count()===1,`${tag} which opens the new-project sheet for him`);
  await pg.selectOption('#sheet [data-k="multi"]','1');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="gname"]','عقد محطات العميل');await pg.fill('#sheet [data-k="names"]','محطة أ\nمحطة ب');await btn('حفظ المشروع وبدء الدراسة');s=await ST();
  const g=Object.values(s.projects).filter(x=>x.gname==='عقد محطات العميل');ok(g.length===2&&g.every(x=>x.clientId===cid&&x.stage==='study'),`${tag} one contract for several projects works from there too`);

  // ---------- prospects and roles ----------
  await as('pgm','pipeline');ok(await has('[data-act="newLead"]'),`${tag} prospects are still registered from the pipeline screen`);
  await click('[data-act="newLead"]');ok(await pg.locator('#sheet [data-k="client.name"]').count()===1,`${tag} where a new client's data is typed`);await closeSheet();
  await as('eng1','projects');ok(!(await has('[data-act="newProject"]')),`${tag} a site engineer has no «مشروع جديد»`);
  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
