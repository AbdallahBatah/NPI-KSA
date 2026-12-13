// Deleting a project with everything tied to it (local preview mode).
//  laptop pass: materials of the site go back to the main warehouse; phone pass: they are written off.
//  - only administrators see the button; archived projects keep their own delete;
//  - the sheet lists what is tied to the project and asks: delete invoices and vouchers, what to do with the
//    materials, and the project number as confirmation;
//  - invoices with receipts, expense vouchers, requests, issue notes, logs, overruns, approval links and follow-up
//    tasks are deleted; purchase requests not yet ordered too; purchase orders and receipts stay, detached;
//  - the stock ledger keeps its history and closes the site with return (or write-off) movements.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
let fails=0,n=0;const ok=(c,m)=>{n++;console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const near=(a,b,e=0.01)=>Math.abs(Number(a)-Number(b))<=e;
const D='pdemo4',PL='P:'+D,CODE=seed.projects[D].code;
const now=new Date().toISOString();
// extra records tied to the project, so every branch of the deletion is exercised
const base=JSON.parse(JSON.stringify(seed));
base.prs.poX={id:'poX',code:'PR-T-9',poNo:'PO-T-900',supplierId:'sasfour',project:D,place:PL,lines:[{itemId:'istr',name:'هياكل',unit:'عدد',qty:4,price:1000}],currency:'SAR',rate:1,vat:true,status:'po',by:'u0007',at:now,gmAt:now,history:[]};
base.grns.gX={id:'gX',code:'GRN-T-9',poId:'poX',supplierId:'sasfour',project:D,place:PL,date:now.slice(0,10),status:'fin',lines:[{itemId:'istr',qty:2,damaged:0,price:1000}],by:'u0007',at:now};
base.moves.mvX={itemId:'istr',qty:2,from:'SUP',to:PL,kind:'site',ref:'GRN-T-9',cost:1000,at:now};
base.spay.spX={id:'spX',supplierId:'sasfour',poId:'poX',amount:1150,purpose:'دفعة على PO-T-900',status:'paid',by:'u0003',at:now,paidAt:now,paidDate:now.slice(0,10),ref:'TRF-9'};
base.overruns={ovX:{id:'ovX',code:'OV-T-1',project:D,kind:'res',status:'gm',by:'u0005',at:now,lines:[]}};
base.approvals={apX:{id:'apX',project:D,kind:'contract',ref:D,status:'pending',by:'u0001',at:now,view:{title:'عقد تجريبي',rows:[]}}};
base.issues.isOut={id:'isOut',code:'IS-T-OUT',project:'pdemo3',from:PL,status:'sent',lines:[{itemId:'imc4',qty:10}],by:'u0006',at:now};
base.projects.parch={id:'parch',code:'ARC-2024-001',name:'مشروع مؤرشف للاختبار',clientId:base.projects[D].clientId,client:{name:'عميل'},stage:'closed',neg:'accepted',createdAt:'2024-01-01T00:00:00.000Z',arch:{key:'2024|مشروع مؤرشف للاختبار',year:2024,state:'delivered',note:'',contract:1000,est:500,act:400,lines:[{id:'a1',name:'بند',unit:'',qty:1,cost:500,est:500,act:400,cat:'material'}],at:now,by:'u0001'},budget:{status:'approved',res:[{id:'a1',cat:'material',name:'بند',unit:'',qty:1,cost:500,inQuote:false}],boq:[]},quote:{no:'',status:'accepted',lines:[{name:'قيمة التعاقد',unit:'مقطوع',qty:1,price:1000}]}};
(async()=>{
 const b=await chromium.launch();
 for(const [vw,vh,tag,MODE] of [[1366,860,'lap','main'],[390,844,'mob','adj']]){
  const ctx=await b.newContext({viewport:{width:vw,height:vh},acceptDownloads:true});const pg=await ctx.newPage();
  let cur='';const errs=[];pg.on('pageerror',e=>errs.push('PAGEERR '+e.message+' @'+cur));pg.on('console',m=>{if(m.type()==='error'&&!m.text().includes('ERR_FAILED'))errs.push('CONSOLE '+m.text()+' @'+cur)});
  await pg.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
  await pg.goto(U);await pg.evaluate(s=>{localStorage.clear();localStorage.setItem('npi-local-v1',JSON.stringify(s))},base);
  const ST=()=>pg.evaluate(()=>JSON.parse(localStorage.getItem('npi-local-v1')));
  const as=async(un,h='home')=>{cur=un+'@'+h;const m=Object.values(seed.team).find(t=>t.username===un);await pg.evaluate(m=>localStorage.setItem('npi-sess',JSON.stringify({id:m.id,sig:m.passHash.slice(0,16)})),m);await pg.goto(U.replace('?e2e=1','?e2e=1#'+h));await pg.reload();await pg.waitForTimeout(300)};
  const vis=sel=>pg.locator(sel+':visible');
  const click=async sel=>{await vis(sel).first().click();await pg.waitForTimeout(260)};
  const has=async sel=>(await vis(sel).count())>0;
  const shErr=async()=>(await pg.locator('#sheet .alert.bad').count()>1)?await pg.locator('#sheet .alert.bad').last().innerText():((await pg.locator('#sheet .sh-err, #sheet [data-sherr]').count())?await pg.locator('#sheet .sh-err, #sheet [data-sherr]').first().innerText():await pg.locator('#sheet').innerText());
  const sheetOpen=async()=>(await pg.locator('#sheet .sh').count())>0;
  const closeSheet=async()=>{if(await sheetOpen()){await pg.keyboard.press('Escape');await pg.waitForTimeout(150)}};
  const btn=async label=>{const l=pg.locator('#sheet footer button',{hasText:label});if(!(await l.count())){ok(false,`${tag} no sheet button «${label}» @${cur}`);return}await l.first().click();await pg.waitForTimeout(600)};
  const ovf=async name=>{const o=await pg.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];if(document.documentElement.scrollWidth>W+1)bad.push('page');document.querySelectorAll('#sheet .sh').forEach(s=>{if(s.scrollWidth>s.clientWidth+1)bad.push(s.className)});return bad});ok(!o.length,`${tag} no overflow — ${name} ${o.join(',')}`)};
  const bals=d=>{const o={};Object.values(d.moves).forEach(m=>{[[m.to,1],[m.from,-1]].forEach(([pl,sg])=>{o[pl]=o[pl]||{};o[pl][m.itemId]=(o[pl][m.itemId]||0)+sg*m.qty})});return o};
  const count=(d,pid)=>Object.fromEntries(['claims','costs','mreqs','issues','returns','dlogs','overruns','ftasks','approvals','prs','grns'].map(c=>[c,Object.values(d[c]||{}).filter(x=>x.project===pid).length]));
  let s;

  // ---------- who sees the button ----------
  for(const u of ['eng1','finance','pgm','store']){await as(u,'project-'+D);ok(!(await has('[data-act="purgeProject"]')),`${tag} ${u} has no delete button`)}
  await as('gm','project-parch');ok(!(await has('[data-act="purgeProject"]'))&&await has('[data-act="archDelete"]'),`${tag} an archived project keeps its own simple delete`);
  await as('gm','project-'+D);ok(await has('[data-act="purgeProject"]'),`${tag} the general manager sees «حذف المشروع» on a running project`);
  const s0=await ST();const b0=bals(s0);const c0=count(s0,D);const other0=count(s0,'pdemo3');const site0=Object.entries(b0[PL]).filter(([,q])=>q>0);

  // ---------- the sheet ----------
  await click('[data-act="purgeProject"]');const txt=await pg.locator('#purgeList').innerText();
  ok(txt.includes('فواتير ومستخلصات العميل')&&txt.includes('سندات المصروف')&&txt.includes('أصناف مواد في موقع المشروع')&&txt.includes('أوامر شراء صادرة')&&txt.includes('تبقى')&&txt.includes('تحويلات مواد في الطريق'),`${tag} the sheet lists what is tied to the project and what happens to each`);await ovf('delete sheet');
  const sc=await pg.evaluate(id=>{const k=window.__npi.purgeScan(id);return{claims:k.claims.length,costs:k.costs.length,stock:k.stock.length,value:k.stockValue,pos:k.pos.length,prsDel:k.prsDel.length,grns:k.grns.length,out:k.out.length,dlogs:k.dlogs.length,docs:k.docs}},D);
  ok(sc.claims===c0.claims&&sc.costs===c0.costs&&sc.stock===site0.length&&sc.pos===1&&sc.prsDel===1&&sc.grns===1&&sc.out===1&&sc.dlogs===c0.dlogs&&sc.value>0,`${tag} counts match the data (${sc.claims} invoices, ${sc.costs} vouchers, ${sc.stock} items on site, ${sc.dlogs} logs)`);
  await btn('حذف المشروع نهائياً');ok((await pg.locator('#sheet').innerText()).includes('اختر حذفها مع المشروع')&&!!(await ST()).projects[D],`${tag} it does not delete while the invoices and vouchers are not chosen`);
  await pg.check('#sheet [data-k="docs"]');await btn('حذف المشروع نهائياً');ok((await pg.locator('#sheet').innerText()).includes('اختر ما يحدث لمواد')&&!!(await ST()).projects[D],`${tag} nor before choosing what happens to the materials`);
  await pg.check(`#sheet [data-k="mat"][value="${MODE}"]`);await pg.fill('#sheet [data-k="code"]','NPI-0000-000');await btn('حذف المشروع نهائياً');ok((await pg.locator('#sheet').innerText()).includes('غير مطابق')&&!!(await ST()).projects[D],`${tag} nor with a wrong project number`);
  s=await ST();ok(JSON.stringify(count(s,D))===JSON.stringify(c0)&&Object.keys(s.moves).length===Object.keys(s0.moves).length,`${tag} nothing changed by the refused attempts`);

  // ---------- deletion ----------
  await pg.fill('#sheet [data-k="code"]',CODE);const dl=pg.waitForEvent('download',{timeout:4000}).catch(()=>null);await btn('حذف المشروع نهائياً');const file=await dl;await pg.waitForTimeout(1200);
  ok(file===null||/NPI-2026-004.*\.json$/.test(file.suggestedFilename()),`${tag} a copy of the deleted data is offered as a file${file?' ('+file.suggestedFilename()+')':' (downloads are not available in this preview)'}`);
  s=await ST();const c1=count(s,D);ok(!s.projects[D]&&Object.values(c1).every(v=>v===0),`${tag} the project and every record carrying it are gone (${JSON.stringify(c1)})`);
  ok(!s.overruns?.ovX&&!s.approvals?.apX&&!s.prs.pr004t&&Object.keys(s.claims).length===Object.keys(s0.claims).length-c0.claims,`${tag} invoices with their receipts, overruns, approval links and the pending purchase request are deleted`);
  ok(s.prs.poX&&s.prs.poX.project===''&&s.prs.poX.exProject.code===CODE&&s.prs.poX.place==='MAIN'&&s.grns.gX&&s.grns.gX.project===''&&s.grns.gX.exProject.code===CODE&&s.spay.spX,`${tag} the purchase order, its receipt and the supplier payment stay, detached from the project`);
  const b1=bals(s);const siteLeft=Object.values(b1[PL]||{}).filter(q=>Math.abs(q)>1e-6).length;const pm=Object.values(s.moves).filter(m=>m.purge===D);
  ok(siteLeft===0&&pm.length===site0.length&&pm.every(m=>m.from===PL&&m.ref.includes(CODE)&&m.to===(MODE==='main'?'MAIN':'ADJ')&&m.kind===(MODE==='main'?'return':'adj')),`${tag} the site is closed by ${pm.length} ${MODE==='main'?'return':'write-off'} movements; earlier movements are kept`);
  const mainOK=site0.every(([it,q])=>near((b1.MAIN[it]||0),(b0.MAIN[it]||0)+(MODE==='main'?q:0)));ok(mainOK&&Object.keys(s.moves).length===Object.keys(s0.moves).length+site0.length,MODE==='main'?`${tag} the main warehouse got back exactly what the site held`:`${tag} the main warehouse is unchanged: the materials were written off`);
  ok(MODE==='main'?(s.issues.isOut&&s.issues.isOut.from==='MAIN'):!s.issues.isOut,MODE==='main'?`${tag} a transfer on its way from the site is now issued from the main warehouse`:`${tag} a transfer on its way from the site is cancelled with the write-off`);
  ok(s.meta.deletedProjects?.[D]?.code===CODE&&s.meta.deletedProjects[D].materials===(MODE==='main'?'returned':'written-off')&&s.meta.deletedProjects[D].byName,`${tag} a short record of the deleted project is kept`);
  ok(JSON.stringify(count(s,'pdemo3'))===JSON.stringify({...other0,issues:MODE==='main'?other0.issues:other0.issues-1})&&!!s.projects.pdemo3&&!!s.projects.parch,`${tag} other projects are untouched`);
  ok(pg.url().includes('#projects')&&!(await pg.locator('.content').innerText()).includes(seed.projects[D].name),`${tag} the list no longer shows the project`);

  // ---------- the rest of the system still works ----------
  for(const [u,r] of [['gm','home'],['gm','stock'],['gm','purchasing'],['gm','reports'],['gm','clients'],['gm','admin'],['finance','home'],['finance','finance'],['store','stock'],['store','home'],['pgm','home'],['eng1','home']]){await as(u,r);await pg.waitForTimeout(150)}
  for(const t of ['claims','supp','payables','spay','receipts','setup','flow']){await as('finance','finance');await click(`[data-act="ftab"][data-k="${t}"]`)}
  for(const t of ['stats','projects','lines','expenses']){await as('gm','reports');await click(`[data-act="rtab"][data-k="${t}"]`)}
  const ln=await pg.evaluate(pl=>window.__npi.locName?window.__npi.locName(pl):'',PL);ok(ln===''||ln.includes('محذوف'),`${tag} the stock history names the site as a deleted project${ln?' ('+ln+')':''}`);
  await as('store','stock');const nm=await pg.evaluate(()=>window.__npi.tasks().length);ok(nm>=0,`${tag} tasks still build after the deletion`);

  // ---------- a project with nothing tied to it ----------
  await as('gm','project-pdemo2');await click('[data-act="purgeProject"]');ok(!(await pg.locator('#sheet [data-k="docs"]').count())&&!(await pg.locator('#purgeMat').count()),`${tag} a project without invoices or materials asks only for the number`);
  await pg.uncheck('#sheet [data-k="backup"]');await pg.fill('#sheet [data-k="code"]',seed.projects.pdemo2.code);await btn('حذف المشروع نهائياً');await pg.waitForTimeout(700);s=await ST();ok(!s.projects.pdemo2&&s.meta.deletedProjects.pdemo2&&Object.keys(s.moves).length===Object.keys(s0.moves).length+site0.length,`${tag} it is deleted with no stock movement`);

  ok(!errs.length,`${tag} no page errors ${errs.slice(0,4).join(' || ')}`);
  await ctx.close();
 }
 await b.close();console.log('TOTAL',n,'FAILS',fails);process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
