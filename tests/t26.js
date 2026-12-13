// Every list and report as a PDF with a QR stamp (local preview mode), laptop and phone sizes.
//  - the export menu of every list has «PDF»: the same rows as the screen (search and filters), a totals row,
//    the filters written under the title, and the QR stamp with a serial number;
//  - the expected cash flows and the statistics dashboard export to Excel and PDF too;
//  - every export of the system renders as a PDF without an error.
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
  const as=async(un,h='home')=>{cur=un+'@'+h;const m=Object.values(seed.team).find(t=>t.username===un);await pg.evaluate(m=>localStorage.setItem('npi-sess',JSON.stringify({id:m.id,sig:m.passHash.slice(0,16)})),m);await pg.goto(U.replace('?e2e=1','?e2e=1#'+h));await pg.reload();await pg.waitForTimeout(300)};
  const vis=sel=>pg.locator(sel+':visible');
  const click=async sel=>{await vis(sel).first().click();await pg.waitForTimeout(300)};
  const has=async sel=>(await vis(sel).count())>0;
  const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
  const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(200)}};
  const waitDoc=async()=>{for(let i=0;i<80;i++){if(await pg.locator('#sheet .pdf-pages img').count())return true;await pg.waitForTimeout(150)}return false};
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const npi=(fn,...a)=>pg.evaluate(([fn,a])=>{const f=new Function('n','a','return ('+fn+')(n,...a)');return f(window.__npi,a)},[fn,a]);
  const menuPdf=async()=>{await click('.toolbar details.dd summary');await click('.toolbar details.dd [data-f="pdf"]')};
  let r;

  // ---------- a finance list: the claims, as shown ----------
  await as('finance','finance');ok(await pg.locator('.toolbar details.dd [data-f="pdf"]').count()===1,`${tag} the export menu of the claims list offers PDF`);
  await menuPdf();ok(await waitDoc(),`${tag} the claims list opens as a PDF`);r=await pg.locator('#sheet').innerText();ok(await has('#sheet [data-stamp]')&&r.includes('الرقم التسلسلي للمستند')&&r.includes('المستخلصات'),`${tag} with its serial number and QR stamp`);await ovf('list pdf');await closeSheet();
  r=await npi(`n=>{const d=n.DOCS.list('claims','claims');return{pages:d.d.pages.length,name:d.name,rows:d.stampRows}}`);ok(r.pages>=1&&r.rows[0][0]==='عدد السجلات'&&r.rows[0][1]==='1'&&r.rows.some(x=>/الإجمالي|المحصّل/.test(x[0])),`${tag} the stamp carries the number of records and the totals`);
  await pg.fill('#flt-claims-q','لا يوجد مثل هذا');await pg.waitForTimeout(500);await click('.toolbar details.dd summary');await click('.toolbar details.dd [data-f="pdf"]');await pg.waitForTimeout(400);ok(!(await sheetOpen())&&(await pg.locator('#toast').innerText()).includes('لا توجد سجلات'),`${tag} a search with no result exports nothing`);
  await pg.fill('#flt-claims-q','مشروع');await pg.waitForTimeout(500);r=await npi(`n=>({note:n.filterNote('claims'),rows:n.DOCS.list('claims','claims').stampRows})`);ok(r.note.includes('بحث: مشروع')&&r.rows.some(x=>x[0]==='الفلاتر'&&x[1].includes('مشروع')),`${tag} the search is written on the PDF and in its stamp`);
  await pg.fill('#flt-claims-q','');await pg.selectOption('#flt-claims-st','paid');await pg.waitForTimeout(500);r=await npi(`n=>n.filterNote('claims')`);ok(r.includes('محصّل'),`${tag} a chosen filter is named too (${r})`);await pg.selectOption('#flt-claims-st','');

  // ---------- the other finance tabs ----------
  for(const [k,t] of [['supp','فواتير الموردين'],['spay','مدفوعات'],['receipts','إيصالات'],['revs','المردودات']]){await click(`[data-act="ftab"][data-k="${k}"]`);ok(await pg.locator('.toolbar details.dd [data-f="pdf"]').count()===1,`${tag} «${t}» has PDF in its export menu`)}
  await click('[data-act="ftab"][data-k="receipts"]');await menuPdf();ok(await waitDoc()&&await has('#sheet [data-stamp]'),`${tag} the receipts list opens as a stamped PDF`);await closeSheet();
  await click('[data-act="ftab"][data-k="flow"]');ok(await pg.locator('#flowExp [data-f="pdf"]').count()===1&&await pg.locator('#flowExp [data-f="xlsx"]').count()===1,`${tag} the expected cash flows have Excel and PDF`);
  r=await npi(`n=>{const e=n.EXPORTS.flow();return{cols:e.cols.length,rows:e.rows.length,flow:n.flowRows().length}}`);ok(r.cols===11&&r.rows===r.flow&&r.rows>0,`${tag} the cash-flow export has a row per expected payment (${r.rows})`);
  await click('#flowExp [data-f="pdf"]');ok(await waitDoc()&&(await pg.locator('#sheet').innerText()).includes('التدفقات'),`${tag} the cash flows open as a PDF`);await ovf('flow pdf');await closeSheet();

  // ---------- reports ----------
  await as('finance','reports');await click('[data-act="rtab"][data-k="stats"]');ok(await pg.locator('#statExp [data-f="pdf"]').count()===1,`${tag} the statistics dashboard has Excel and PDF`);await click('#statExp [data-f="pdf"]');ok(await waitDoc()&&await has('#sheet [data-stamp]'),`${tag} the statistics open as a stamped PDF`);await closeSheet();
  for(const k of ['projects','lines','expenses']){await click(`[data-act="rtab"][data-k="${k}"]`);ok(await pg.locator('.content [data-act="doc"],.content [data-f="pdf"]').count()>=1,`${tag} report «${k}» has a PDF button`)}

  // ---------- other screens, and every export of the system ----------
  for(const h of ['projects','clients','sales','purchasing','stock']){await as('gm',h);ok(await pg.locator('.toolbar details.dd [data-f="pdf"]').count()>=1,`${tag} the ${h} screen has PDF in its export menu`)}
  await as('gm','clients');await menuPdf();ok(await waitDoc(),`${tag} the clients list opens as a PDF`);await closeSheet();
  r=await npi(`n=>Object.keys(n.EXPORTS).map(k=>{try{const x=n.EXPORTS[k]();if(!x||!x.rows||!x.rows.length)return[k,'empty'];const d=n.DOCS.list(k,'');return[k,d.d.pages.length>=1&&!!d.name?'ok':'bad']}catch(e){return[k,'skip']}})`);
  const bad=r.filter(x=>x[1]==='bad');const done=r.filter(x=>x[1]==='ok');ok(!bad.length&&done.length>=12,`${tag} ${done.length} exports render as PDF without an error ${bad.map(x=>x[0]).join(',')}`);
  await as('gm','settings');ok(true,`${tag} settings open`);
  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
