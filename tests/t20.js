// Archived projects (local preview mode), laptop and phone sizes.
//  - import of finished projects of earlier years from an archive file (invented data below, no company figures);
//  - an archived project carries its own estimate and actual cost per line and takes no part in the work cycle;
//  - importing the same file again updates and never duplicates; open projects and bad files are refused;
//  - reports and statistics cover the running projects by default and the archive on request.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const near=(a,b,e=0.05)=>Math.abs(Number(a)-Number(b))<=e;
const L=(name,unit,qty,cost,est,act,cat)=>({name,unit,qty,cost,est,act,cat});
const ARCHIVE={format:'npi-archive-1',projects:[
 {name:'محطة تجريبية أ',year:2024,client:'عميل الأرشيف الأول',contract:100000,est:70000,act:64000,state:'delivered',note:'تم التسليم',start:'2024-02-01',end:'2024-06-30',sheet:'ورقة أ',lines:[L('ألواح','عدد',100,400,40000,39000,'material'),L('تركيب الهياكل','عدد',100,150,15000,17000,'labor'),L('ايجار رافعة','يوم',5,1000,5000,4000,'equipment'),L('مصرفات تقديرية','تقديري',1,10000,10000,2500,'indirect'),L('قواعد خرسانية','',null,null,0,1500,'material')]},
 {name:'محطة تجريبية ب',year:2024,client:'عميل الأرشيف الأول',contract:50000,est:45000,act:52000,state:'finished',note:'',lines:[L('كابلات','م ط',200,4,740,900,'material'),L('أعمال الكهرباء','عدد',10,4426,44260,51100,'labor')]},
 {name:'محطة تجريبية ج',year:2025,client:'عميل الأرشيف الثاني',contract:250000.5,est:200000,act:180000.25,state:'finished',note:'تم الانتهاء بانتظار محضر التسليم',lines:[L('ألواح','عدد',500,300,150000,140000.25,'material'),L('نقل','عدد',1,50000,50000,40000,'indirect')]}]};
const TWIN=seed.projects.pdemo4.name;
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
  const click=async sel=>{await vis(sel).first().click();await pg.waitForTimeout(260)};
  const has=async sel=>(await vis(sel).count())>0;
  const shErr=async()=>(await pg.locator('#sheet .alert.bad').count())?await pg.locator('#sheet .alert.bad').first().innerText():'';
  const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
  const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(150)}};
  const btn=async label=>{const l=pg.locator('#sheet footer button',{hasText:label});if(!(await l.count())){ok(false,`${tag} no sheet button «${label}» @${cur}`);return}await l.first().click();await pg.waitForTimeout(500)};
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const toastTxt=async()=>(await pg.locator('#toast').textContent())||'';
  const pick=async(obj,name='archive.json')=>{await pg.setInputFiles('#archFile',{name,mimeType:'application/json',buffer:Buffer.from(typeof obj==='string'?obj:JSON.stringify(obj))});await pg.waitForTimeout(450)};
  const openImport=async un=>{await as(un,'settings');await click('[data-act="settab"][data-k="data"]')};
  const homeKpi=async()=>(await pg.locator('.dash-h').locator('xpath=..').innerText()).replace(/\s+/g,' ');
  let s;

  // ---------- who may import ----------
  await as('eng1','settings');ok(!(await has('#archCard')),`${tag} an engineer has no archive import`);
  await openImport('gm');ok(await has('#archCard')&&(await pg.locator('#archCard').innerText()).includes('0 مشروع مؤرشف'),`${tag} the general manager sees the archive card, empty at first`);await ovf('settings data');
  const tasks0=await pg.evaluate(()=>window.__npi.tasks().length);const home0=await pg.evaluate(()=>{const k=window.__npi;return Object.values(JSON.parse(localStorage.getItem('npi-local-v1')).projects).filter(p=>p.contract?.status==='approved').length});

  // ---------- files that are refused ----------
  await pick('{not json');ok((await toastTxt()).includes('JSON')&&!(await sheetOpen()),`${tag} a broken file is refused`);
  await pick({format:'other',projects:[]});ok((await toastTxt()).includes('npi-archive-1'),`${tag} another kind of file is refused`);
  await pick({format:'npi-archive-1',projects:[{...ARCHIVE.projects[0],state:'open'}]});ok((await toastTxt()).includes('المفتوحة')&&!(await sheetOpen()),`${tag} a project still under way is refused`);
  await pick({format:'npi-archive-1',projects:[{...ARCHIVE.projects[0],contract:-5}]});ok((await toastTxt()).includes('قيمة التعاقد'),`${tag} a negative amount is refused`);
  await pick({format:'npi-archive-1',projects:[ARCHIVE.projects[0],ARCHIVE.projects[0]]});ok((await toastTxt()).includes('مكرر'),`${tag} the same project twice in one file is refused`);
  s=await ST();ok(!Object.values(s.projects).some(p=>p.arch),`${tag} nothing was saved by the refused files`);

  // ---------- preview and import ----------
  await pick({format:'npi-archive-1',projects:[...ARCHIVE.projects,{...ARCHIVE.projects[1],name:TWIN,year:2023}]});
  ok(await sheetOpen()&&await pg.locator('#archPrev tbody tr').count()===4&&await pg.locator('#archPrev .pill.ok').count()===3&&await pg.locator('#archPrev .pill.warn').count()===1,`${tag} preview: three new projects and one that carries the name of a running project`);await ovf('import preview');
  const sm=await pg.locator('#archSum').innerText();ok(sm.includes('400,00')&&sm.includes('315,000')&&sm.includes('296,000'),`${tag} preview totals leave the doubtful one out (contract 400,000.50, estimate 315,000, actual 296,000.25)`);
  await btn('استيراد 3 مشروع');s=await ST();let A=Object.values(s.projects).filter(p=>p.arch).sort((a,b)=>a.code.localeCompare(b.code));
  ok(A.length===3&&A.map(p=>p.code).join()==='ARC-2024-001,ARC-2024-002,ARC-2025-001'&&A.every(p=>p.stage==='closed'&&!p.contract&&!p.setup&&!p.plan),`${tag} three archived projects are saved closed, numbered by year (${A.map(p=>p.code).join(', ')})`);
  const cl=Object.values(s.clients).filter(c=>c.name.startsWith('عميل الأرشيف'));ok(cl.length===2&&A[0].clientId===A[1].clientId&&A[0].clientId!==A[2].clientId&&A[0].client.name==='عميل الأرشيف الأول',`${tag} clients are created once and shared between their projects`);
  ok(A[0].arch.lines.length===5&&near(A[0].arch.act,64000)&&A[0].arch.note==='تم التسليم'&&A[0].arch.start==='2024-02-01'&&A[0].budget.res.length===4&&A[0].quote.lines[0].price===100000,`${tag} every line is kept with its estimate and actual; a line with no estimate is not a budget line`);
  ok(A[1].budget.res.find(r=>r.name==='كابلات').qty===1&&A[1].budget.res.find(r=>r.name==='كابلات').cost===740,`${tag} a line whose quantity × price is not its total keeps the total`);
  ok(pg.url().includes('#projects')&&await has('[data-act="pfilter"][data-k="arch"]')&&await pg.locator(vw>700?'table tbody tr':'.mcard').count()===3&&(await pg.locator('.content').innerText()).includes('مؤرشف 2024')&&await has('#archHint')&&(await pg.locator('.content').innerText()).includes('100,000')&&!(await pg.locator('.content').innerText()).includes('115,000'),`${tag} the projects list opens on the archive with the three projects, values before VAT as in the company's sheets`);await ovf('archive list');
  await click('[data-act="pfilter"][data-k="closed"]');ok(!(await pg.locator('.content').innerText()).includes('محطة تجريبية'),`${tag} archived projects are not mixed with the closed projects of the system`);
  await click('[data-act="pfilter"][data-k="active"]');ok(!(await pg.locator('.content').innerText()).includes('محطة تجريبية'),`${tag} nor with the running ones`);

  // ---------- figures ----------
  const fg=await pg.evaluate(ids=>ids.map(id=>{const k=window.__npi;const p=k.P(id);const c=k.costLines(p);const a=k.actualCost(p);return{est:c.est,act:c.act,by:c.by,b:k.bCost(p).total,a:a.total,ab:a.by,net:k.cTotals(p).sub,tot:k.qTotals(p.quote).total,rows:c.rows.length}}),A.map(p=>p.id));
  ok(near(fg[0].est,70000)&&near(fg[0].act,64000)&&near(fg[0].b,70000)&&near(fg[0].a,64000)&&near(fg[0].net,100000)&&near(fg[0].tot,115000)&&fg[0].rows===5,`${tag} estimate, actual and contract value come from the archive record`);
  ok(near(fg[0].by.material.act,40500)&&near(fg[0].by.labor.act,17000)&&near(fg[0].by.equipment.est,5000)&&near(fg[0].by.indirect.act,2500)&&near(fg[0].ab.material,40500),`${tag} cost is split by category`);
  ok(near(fg[1].b,45000)&&near(fg[1].est,45000)&&near(fg[2].act,180000.25)&&near(fg[2].net,250000.5),`${tag} totals agree to the halala`);
  const t1=await pg.evaluate(()=>window.__npi.tasks().length);ok(t1===tasks0,`${tag} archived projects create no tasks`);
  for(const u of ['finance','pgm','store']){await as(u,'home');const tk=await pg.evaluate(()=>window.__npi.allTasks().filter(t=>/تجريبية/.test(t.full+t.pj+t.sub)).length);ok(tk===0,`${tag} no task for ${u} either`)}

  // ---------- the archive page ----------
  await as('gm','project-'+A[0].id);ok(await has('#archKpi')&&await pg.locator('#archKpi .kpi').count()===4&&await pg.locator('#archLines tbody tr').count()===5&&!(await has('[data-act="ptab"]')),`${tag} an archived project opens as an archive sheet without the work-cycle tabs`);await ovf('archive page');
  const kp=await pg.locator('#archKpi').innerText();ok(kp.includes('100,000')&&kp.includes('70,000')&&kp.includes('64,000')&&kp.includes('36,000')&&kp.includes('36%'),`${tag} it shows contract, estimate, actual, profit and margin`);
  const pgText=await pg.locator('.content').innerText();ok(pgText.includes('تم التسليم')&&pgText.includes('ورقة أ')&&pgText.includes('2024/02/01')&&pgText.includes('ايجار رافعة')&&pgText.includes('المعدات'),`${tag} with status, source sheet, dates and the category of each line`);
  ok((await pg.locator('#archLines tfoot').innerText()).includes('70,000.00')&&(await pg.locator('#archLines tfoot').innerText()).includes('64,000.00'),`${tag} the table totals match`);

  // ---------- importing again ----------
  await openImport('finance');ok(await has('#archCard')&&(await pg.locator('#archCard').innerText()).includes('3 مشروع مؤرشف'),`${tag} finance can import too and sees three archived projects`);
  const again=JSON.parse(JSON.stringify(ARCHIVE));again.projects[0].lines[0].act=41000;again.projects[0].note='تم التسليم — محدث';
  await pick(again);ok(await pg.locator('#archPrev .pill.info').count()===3&&await pg.locator('#archPrev .pill.ok').count()===0,`${tag} the same file again: three updates, nothing new`);await btn('استيراد 3 مشروع');
  s=await ST();const A2=Object.values(s.projects).filter(p=>p.arch).sort((a,b)=>a.code.localeCompare(b.code));ok(A2.length===3&&A2[0].id===A[0].id&&A2[0].code==='ARC-2024-001'&&near(A2[0].arch.act,66000)&&A2[0].arch.note.includes('محدث')&&Object.values(s.clients).filter(c=>c.name.startsWith('عميل الأرشيف')).length===2,`${tag} projects are updated in place: no duplicate project, no duplicate client`);
  await openImport('finance');await pick({format:'npi-archive-1',projects:[{...ARCHIVE.projects[2],name:'محطة تجريبية د'}]});await btn('استيراد 1 مشروع');s=await ST();ok(Object.values(s.projects).find(p=>p.arch?.key==='2025|محطة تجريبية د')?.code==='ARC-2025-002',`${tag} a later file continues the numbering (ARC-2025-002)`);

  // ---------- reports and statistics ----------
  await as('gm','reports');await click('[data-act="rtab"][data-k="projects"]');const r0=await pg.locator('#repProjects tbody tr').count();ok(await has('#flt-reports-sc')&&!(await pg.locator('#repProjects').innerText()).includes('تجريبية'),`${tag} the projects report covers the running projects by default`);
  await pg.selectOption('#flt-reports-sc','arch');await pg.waitForTimeout(350);ok(await pg.locator('#repProjects tbody tr').count()===4&&(await pg.locator('#repProjects').innerText()).includes('محطة تجريبية ب'),`${tag} scope «الأرشيف»: the four archived projects`);await ovf('archive report');
  const rr=await pg.evaluate(()=>{const e=window.__npi.EXPORTS.repProjects();return{n:e.rows.length,cols:e.cols.length}});ok(rr.n===4,`${tag} the export follows the scope`);
  const row=await pg.locator('#repProjects tbody tr',{hasText:'محطة تجريبية ب'}).innerText();ok(row.includes('50,000')&&row.includes('45,000')&&row.includes('52,000')&&row.includes('-2,000')&&row.includes('100%'),`${tag} a losing archived project shows its loss (50,000 − 52,000)`);
  await pg.selectOption('#flt-reports-sc','all');await pg.waitForTimeout(350);ok(await pg.locator('#repProjects tbody tr').count()===r0+4,`${tag} scope «الحالية والأرشيف»: both together`);
  const pdf=await pg.evaluate(async()=>{const k=window.__npi;await k.pdfFonts();const r=await k.DOCS.repProjects();await r.d.finish();return r.d.pages.length});ok(pdf>=1,`${tag} the report prints`);
  await click('[data-act="rtab"][data-k="stats"]');ok(await has('#statScope')&&(await pg.locator('#statScope').innerText()).includes('الأرشيف'),`${tag} the statistics say which projects they cover`);
  const kAll=await pg.evaluate(()=>window.__npi.statsData().ps.length);await pg.selectOption('#flt-reports-sc','');await pg.waitForTimeout(350);const kCur=await pg.evaluate(()=>window.__npi.statsData().ps.length);await pg.selectOption('#flt-reports-sc','arch');await pg.waitForTimeout(350);const sa=await pg.evaluate(()=>{const s=window.__npi.statsData();return{n:s.ps.length,net:s.T('net'),act:s.T('act'),earned:s.T('earned'),loss:s.loss}});
  ok(kAll===kCur+4&&sa.n===4&&near(sa.net,650001)&&near(sa.earned,650001)&&near(sa.loss,2000),`${tag} statistics by scope: ${kCur} running, 4 archived worth ${sa.net}, one loss of 2,000`);await ovf('archive statistics');
  await click('#chEarned .hb-r');ok(await has('#statP'),`${tag} an archived project opens its figures from the chart`);await closeSheet();
  await click('[data-act="rtab"][data-k="lines"]');await pg.selectOption('#flt-reports-project',A[0].id);await pg.waitForTimeout(350);const lt=await pg.locator('.content').innerText();ok(lt.includes('ايجار رافعة')&&lt.includes('قواعد خرسانية'),`${tag} the cost-lines report shows the lines of an archived project`);
  const pdf2=await pg.evaluate(async()=>{const k=window.__npi;const r=await k.DOCS.repLines();await r.d.finish();return r.d.pages.length});ok(pdf2>=1,`${tag} and prints`);
  await pg.evaluate(()=>{const f=JSON.parse(localStorage.getItem('npi-flt')||'{}');delete f.reports;localStorage.setItem('npi-flt',JSON.stringify(f))});

  // ---------- the rest of the system is not disturbed ----------
  await as('gm','home');s=await ST();ok(Object.values(s.projects).filter(p=>p.contract?.status==='approved').length===home0&&!(await pg.locator('.content').innerText()).includes('تجريبية'),`${tag} the home page and its contract totals do not count the archive`);
  for(const t of ['claims','supp','payables','spay','receipts','setup','flow']){await as('finance','finance');await click(`[data-act="ftab"][data-k="${t}"]`);ok(!(await pg.locator('.content').innerText()).includes('محطة تجريبية'),`${tag} finance «${t}» has no archived project`)}
  await as('finance','clients');const cid=Object.values(s.clients).find(c=>c.name==='عميل الأرشيف الأول').id;await click(`[data-act="editClient"][data-id="${cid}"]`);ok((await pg.locator('#clientTree').innerText()).includes('محطة تجريبية أ')&&(await pg.locator('#clientTree').innerText()).includes('مؤرشف 2024'),`${tag} the client's history lists his archived projects`);await closeSheet();
  for(const r of ['projects','stock','purchasing','pipeline','admin']){await as('gm',r);await pg.waitForTimeout(150)}

  // ---------- removing one ----------
  await as('finance','project-'+A[1].id);ok(!(await has('[data-act="archDelete"]')),`${tag} finance cannot remove an archived project`);
  await as('gm','project-'+A[1].id);await click('[data-act="archDelete"]');await btn('حذف نهائي');s=await ST();ok(!s.projects[A[1].id]&&Object.values(s.projects).filter(p=>p.arch).length===3,`${tag} the general manager removes one; the others stay`);

  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
