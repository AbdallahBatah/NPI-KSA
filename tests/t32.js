// The date of a stock movement is the date of its document, an intermediate warehouse, and a substitute item approved
// by the general manager (local preview mode), both sizes.
//  - an issue note keyed in late moves the stock on the note's own date and is priced on the stock as it stood then;
//  - the administration opens another warehouse; stock moves between warehouses at its cost, each warehouse keeps its
//    own balance, value and purchase layers, and the storekeeper chooses the warehouse a request is issued from;
//  - an item that is not in the budget is issued in place of a budget line's item once the general manager approves it.
const {chromium,TEST_URL:U}=require('./support/browser');const fs=require('fs');const path=require('path');
const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'..','seed','seed.json')));
const T=d=>d+'T08:00:00.000Z';
{const p=JSON.parse(JSON.stringify(seed.projects.pdemo4));Object.assign(p,{id:'palt',code:'NPI-2026-095',name:'مشروع اختبار البدائل',log:[]});delete p.handover;delete p.materialsDone;
 p.budget.res.find(r=>r.id==='r002w').qty=2;p.budget.res.push({id:'rx',cat:'material',name:'محول 560 كيلوواط',unit:'عدد',itemId:'ix',qty:2,cost:10000,inQuote:false});seed.projects.palt=p}
seed.items.ix={id:'ix',code:'MAT-T-560',name:'محول اختبار 560 كيلوواط',unit:'عدد',cost:10000};
// the client's example: bought 1 at 10,000 on 2 Dec and 1 at 15,000 on 15 Dec; one already left on 18 Dec
Object.assign(seed.moves,{a1:{id:'a1',itemId:'ix',qty:1,from:'SUP',to:'MAIN',kind:'grn',ref:'T-A1',cost:10000,at:T('2026-12-02')},a2:{id:'a2',itemId:'ix',qty:1,from:'SUP',to:'MAIN',kind:'grn',ref:'T-A2',cost:15000,at:T('2026-12-15')},a3:{id:'a3',itemId:'ix',qty:1,from:'MAIN',to:'P:pdemo4',kind:'issue',ref:'IS-T-OLD',cost:10000,at:T('2026-12-18')}});
seed.mreqs.mqx={id:'mqx',code:'MR-2026-091',project:'palt',date:'2026-12-05',lines:[{resId:'rx',itemId:'ix',name:'محول اختبار 560 كيلوواط',line:'محول 560 كيلوواط',unit:'عدد',qty:1,issued:0,received:0}],note:'',status:'approved',by:'u0005',at:T('2026-12-05')};
seed.mreqs.mqc={id:'mqc',code:'MR-2026-092',project:'palt',date:'2026-12-05',lines:[{resId:'r0038',itemId:'ic6',name:seed.items.ic6.name,line:'كابلات',unit:seed.items.ic6.unit,qty:500,issued:0,received:0}],note:'',status:'approved',by:'u0005',at:T('2026-12-05')};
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
  let s,r;const shot=async k=>{if(process.env.SHOTS)await pg.screenshot({path:path.join(process.env.SHOTS,`t32-${tag}-${k}.png`),fullPage:false})};


  const patch=fn=>pg.evaluate(f=>{const s=JSON.parse(localStorage.getItem('npi-local-v1'));(new Function('s',f))(s);localStorage.setItem('npi-local-v1',JSON.stringify(s))},fn);
  const bal=(s,where,it)=>Object.values(s.moves).reduce((t,m)=>t+(m.itemId===it?(m.to===where?m.qty:0)-(m.from===where?m.qty:0):0),0);const today=new Date().toISOString().slice(0,10);
  const vals=()=>pg.evaluate(()=>{const S=JSON.parse(localStorage.getItem('npi-local-v1'));const k=window.__npi;return k.stockSheet(Object.values(S.items),k.siteList()).map(r=>({id:r.i.id,main:r.main,mainV:r.mainV,whV:r.whV,wh:r.wh.map(w=>[w.id,w.q,w.uc,w.v])}))});

  // ---------- A. the movement takes the date of the issue note ----------
  await as('store','home');ok(near(await npi('fifoCost','ix',1),15000)&&near(await npi('fifoCost','ix',1,'MAIN','2026-12-10T09:00:00.000Z'),10000),`${tag} A the last unit costs 15,000 today, but a unit that left on 10 Dec cost 10,000 (the stock of that day)`);
  ok((await npi('docAt','2026-12-10')).startsWith('2026-12-10T')&&(await npi('docAt',today)).slice(0,10)===today&&(await npi('docAt','2099-01-01')).slice(0,10)===today,`${tag} A a document of an earlier day is dated on that day; today's and a wrong future date on today`);
  await click('[data-act="fulfillMreq"][data-id="mqx"]');await pg.fill('#sheet [data-k="date"]','2026-12-04');await btn('تنفيذ');ok((await err()).includes('لا يسبق تاريخ الطلب'),`${tag} A the note cannot be dated before its request`);
  await pg.fill('#sheet [data-k="date"]','2026-12-10');await btn('تنفيذ');s=await ST();const isx=Object.values(s.issues).find(i=>i.mreq==='mqx');ok(isx&&isx.date==='2026-12-10'&&isx.status==='sent',`${tag} A the storekeeper issues the note dated 10 Dec`);
  await as('eng1','home');await click(`[data-act="confirmIssue"][data-id="${isx.id}"]`);s=await ST();const mvx=Object.values(s.moves).find(m=>m.ref===isx.code);
  ok(mvx&&mvx.at.startsWith('2026-12-10T')&&mvx.rec.slice(0,10)===today&&mvx.issue===isx.id,`${tag} A confirmed today, the movement is dated 10 Dec and keeps the day it was recorded`);
  ok(mvx&&mvx.cost===10000,`${tag} A and is priced 10,000 — the stock of 10 Dec — not 15,000 (the later purchase): ${mvx&&mvx.cost}`);
  await as('gm','stock');await click('[data-act="stab"][data-k="moves"]');await pg.selectOption('#flt-moves-item','ix');await pg.waitForTimeout(400);r=pg.locator('#movesTable tbody tr',{hasText:isx.code}).first();
  ok((await r.locator('[data-rec]').count())===1&&num(await r.locator('[data-mc]').innerText())===10000,`${tag} A the movement log shows it on its date, with the day it was keyed in`);await shot('moves');await click('[data-act="fltClear"]');await click('[data-act="stab"][data-k="balances"]');

  // ---------- B. an intermediate warehouse ----------
  await as('store','stock');ok(!(await has('[data-act="warehouses"]'))&&!(await has('[data-act="whTransfer"]')),`${tag} B the storekeeper does not open warehouses, and has nothing to transfer to yet`);
  await as('gm','stock');const v0=await vals();await click('[data-act="warehouses"]');await pg.fill('#sheet [data-k="list.0.name"]','المستودع الرئيسي');await btn('حفظ');ok((await err()).includes('مكرر'),`${tag} B the main warehouse's name is taken`);
  await pg.fill('#sheet [data-k="list.0.name"]','المستودع الوسيط');await btn('حفظ');s=await ST();const W='W:'+s.meta.warehouses.list[0].id;ok(s.meta.warehouses.list.length===1&&s.meta.warehouses.list[0].name==='المستودع الوسيط',`${tag} B the general manager opens an intermediate warehouse`);
  await as('store','stock');ok(await pg.locator(`#balTable [data-whcol="${W}"]`).count()===1,`${tag} B it has its own column in the balances`);
  await click('[data-act="whTransfer"]');ok(await pg.inputValue('#sheet [data-k="from"]')==='MAIN'&&await pg.inputValue('#sheet [data-k="to"]')===W,`${tag} B transfer sheet: from the main warehouse to the intermediate one`);await ovf('warehouse transfer');await shot('transfer');
  await pg.fill('#sheet [data-k="q.ic6"]','99999');await btn('تنفيذ التحويل');ok((await err()).includes('أكبر من المتاح'),`${tag} B more than the source holds is refused`);
  await pg.fill('#sheet [data-k="q.ic6"]','2000');await pg.fill('#sheet [data-k="q.iinv630"]','1');await btn('تنفيذ التحويل');s=await ST();const wm=Object.values(s.moves).filter(m=>m.kind==='wh');
  ok(wm.length===2&&wm.every(m=>m.from==='MAIN'&&m.to===W&&m.ref===wm[0].ref&&/^WT-/.test(m.ref))&&bal(s,W,'ic6')===2000&&bal(s,'MAIN','ic6')===4000,`${tag} B the stock moves between the two warehouses under one transfer number (${wm[0]&&wm[0].ref})`);
  const v1=await vals();const c6a=v0.find(x=>x.id==='ic6'),c6b=v1.find(x=>x.id==='ic6');ok(near(c6b.wh[0][3],2000*wm.find(m=>m.itemId==='ic6').cost,0.02)&&near(c6b.mainV+c6b.whV,c6a.mainV,0.5),`${tag} B at its cost: the value leaves one warehouse and enters the other (${c6a.mainV} = ${c6b.mainV} + ${c6b.whV})`);
  await as('gm','stock');ok(await pg.locator('#stockVal [data-sval]').count()===4&&near(num(await pg.locator('#stockVal [data-sval="wh"] .v').innerText()),v1.reduce((t,x)=>t+x.whV,0),1)&&near(num(await pg.locator(`#balTable tr[data-bal="ic6"] [data-whq="${W}"]`).innerText()),2000),`${tag} B the balances show the intermediate warehouse's quantity and value`);await ovf('balances with two warehouses');await shot('balances');
  await click('[data-act="warehouses"]');ok(await pg.locator('#whList [data-act="rmLine"]').count()===0&&(await pg.locator('#whList').innerText()).includes('عليه حركات'),`${tag} B a warehouse with movements cannot be removed`);await closeSheet();
  // issuing a request from the intermediate warehouse
  await as('store','home');await click('[data-act="fulfillMreq"][data-id="mqc"]');await pg.selectOption('#sheet [data-k="src"]',W);await pg.waitForTimeout(300);ok(await pg.inputValue('#sheet [data-k="q.0"]')==='500',`${tag} B the storekeeper chooses the warehouse to issue from`);await shot('issue-from');
  await btn('تنفيذ');s=await ST();const isc=Object.values(s.issues).find(i=>i.mreq==='mqc');ok(isc&&isc.from===W&&isc.status==='sent',`${tag} B the note is issued from the intermediate warehouse`);
  await as('store','stock');await click('[data-act="whTransfer"]');await pg.selectOption('#sheet [data-k="from"]',W);await pg.waitForTimeout(300);await pg.selectOption('#sheet [data-k="to"]','MAIN');await pg.waitForTimeout(200);await pg.fill('#sheet [data-k="q.ic6"]','1600');await btn('تنفيذ التحويل');ok((await err()).includes('أكبر من المتاح'),`${tag} B what is held for the note cannot be transferred away`);
  await pg.selectOption('#sheet [data-k="to"]',W);await pg.waitForTimeout(200);await pg.fill('#sheet [data-k="q.ic6"]','10');await btn('تنفيذ التحويل');ok((await err()).includes('مختلفين'),`${tag} B the two warehouses must differ`);await closeSheet();
  await as('eng1','home');await click(`[data-act="confirmIssue"][data-id="${isc.id}"]`);s=await ST();const mvc=Object.values(s.moves).find(m=>m.ref===isc.code);
  ok(mvc&&mvc.from===W&&mvc.to==='P:palt'&&mvc.kind==='issue'&&bal(s,W,'ic6')===1500&&bal(s,'MAIN','ic6')===4000&&near(mvc.cost,wm.find(m=>m.itemId==='ic6').cost),`${tag} B on receipt it leaves that warehouse at that warehouse's cost; the main warehouse is untouched`);

  // ---------- C. a substitute item approved by the general manager ----------
  const cost0=s.projects.palt.budget.res.reduce((t,r)=>t+r.qty*r.cost,0);
  await as('eng1','project-palt');await tab('materials');await click('[data-act="reqAlt"]');ok(await pg.locator('#sheet [data-k="item"] option[value="iinv630"]').count()===0&&await pg.locator('#sheet [data-k="item"] option[value="iinv75"]').count()===1,`${tag} C only items that are not in the budget are offered as a substitute`);await ovf('substitute request');await shot('alt-request');
  await pg.selectOption('#sheet [data-k="ref"]','r002w');await pg.waitForTimeout(250);await pg.selectOption('#sheet [data-k="item"]','iinv75');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="qty"]','5');await pg.fill('#sheet [data-k="reason"]','محول 630 غير متوفر في السوق');await btn('إرسال للمدير العام');ok((await err()).includes('لا تتجاوز المتبقي'),`${tag} C not more than what is left on the line`);
  await pg.fill('#sheet [data-k="qty"]','1');await btn('إرسال للمدير العام');s=await ST();let ov=Object.values(s.overruns).find(o=>o.kind==='alt'&&o.project==='palt');
  ok(ov&&ov.status==='gm'&&ov.refId==='r002w'&&ov.itemId==='iinv75'&&ov.extra===1&&s.projects.palt.budget.res.find(r=>r.id==='r002w').qty===2,`${tag} C the engineer's request waits for the general manager; the budget is untouched`);
  await as('pgm','home');ok(!(await has(`[data-act="reviewOverrun"][data-id="${ov.id}"]`)),`${tag} C the projects manager does not decide it`);
  await as('gm','home');ok((await vis(`[data-act="reviewOverrun"][data-id="${ov.id}"]`).count())>=1&&(await pg.locator('.content').innerText()).includes('طلب صرف صنف بديل'),`${tag} C the general manager has it among his tasks`);
  await click(`[data-act="reviewOverrun"][data-id="${ov.id}"]`);ok(await pg.locator('#altInfo').count()===1&&await pg.locator('#altCost').count()===1,`${tag} C with the line, the substitute, the stock on hand and the expected cost difference`);await ovf('substitute decision');await shot('alt-review');
  await btn('اعتماد');s=await ST();let res=s.projects.palt.budget.res;let i=res.findIndex(x=>x.id==='r002w');
  ok(res[i].qty===1&&res[i+1].altOf==='r002w'&&res[i+1].itemId==='iinv75'&&res[i+1].qty===1&&res[i+1].cost===res[i].cost&&s.overruns[ov.id].status==='approved',`${tag} C approved: one unit of the line becomes a line of its own for the substitute`);
  ok(near(res.reduce((t,r)=>t+r.qty*r.cost,0),cost0)&&!Object.values(s.claims).some(c=>c.overrunId===ov.id),`${tag} C the budget total does not change and no invoice goes to the client`);
  const altId=res[i+1].id;await as('eng1','project-palt');await tab('materials');await click('[data-act="newMreq"]');await pg.fill(`#sheet [data-k="q.${altId}"]`,'2');await btn('إرسال للاعتماد');ok((await err()).includes('تتجاوز الموازنة'),`${tag} C the substitute is requested within its approved quantity`);
  await pg.fill(`#sheet [data-k="q.${altId}"]`,'1');await btn('إرسال للاعتماد');await pg.waitForTimeout(600);await closeSheet();s=await ST();const mra=Object.values(s.mreqs).find(m=>m.project==='palt'&&m.lines.some(l=>l.resId===altId));ok(!!mra&&mra.lines[0].itemId==='iinv75',`${tag} C the engineer requests the substitute from the warehouse`);
  await patch(`s.mreqs['${mra.id}'].status='approved';s.mreqs['${mra.id}'].approvedBy='u0002'`);await as('store','home');await click(`[data-act="fulfillMreq"][data-id="${mra.id}"]`);await btn('تنفيذ');await pg.waitForTimeout(500);await closeSheet();
  await as('eng1','home');await click('[data-act="confirmIssue"]');s=await ST();ok(bal(s,'P:palt','iinv75')===1&&s.mreqs[mra.id].status==='done',`${tag} C and it is issued and received on the site`);
  // the general manager asks himself: approved at once; a refusal leaves the budget as it was
  await as('gm','project-palt');await tab('materials');await click('[data-act="reqAlt"]');await pg.selectOption('#sheet [data-k="ref"]','r0035');await pg.waitForTimeout(250);await pg.selectOption('#sheet [data-k="item"]','idcc');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="reason"]','غير متوفر');await btn('اعتماد البديل');s=await ST();
  res=s.projects.palt.budget.res;i=res.findIndex(x=>x.id==='r0035');ok(res[i].qty===0&&res[i+1].itemId==='idcc'&&res[i+1].qty===2&&Object.values(s.overruns).some(o=>o.itemId==='idcc'&&o.status==='approved'),`${tag} C requested by the general manager it is approved at once, for all that is left on the line by default`);
  await as('pgm','project-palt');await tab('materials');await click('[data-act="reqAlt"]');await pg.selectOption('#sheet [data-k="ref"]','r0036');await pg.waitForTimeout(250);await pg.selectOption('#sheet [data-k="item"]','ifnd');await pg.waitForTimeout(250);await pg.fill('#sheet [data-k="qty"]','1');await pg.fill('#sheet [data-k="reason"]','تجربة');await btn('إرسال للمدير العام');s=await ST();ov=Object.values(s.overruns).find(o=>o.itemId==='ifnd');
  await as('gm','home');await click(`[data-act="reviewOverrun"][data-id="${ov.id}"]`);await btn('رفض');s=await ST();ok(s.overruns[ov.id].status==='rejected'&&s.projects.palt.budget.res.find(r=>r.id==='r0036').qty===4&&!s.projects.palt.budget.res.some(r=>r.itemId==='ifnd'),`${tag} C a refused request leaves the budget as it was`);
  ok(!errs.length,`${tag} no page errors ${errs.slice(0,3).join(' | ')}`);
  await ctx.close();
 }
 await b.close();console.log(`\n${n-fails}/${n} passed`);process.exit(fails?1:0);
})();
