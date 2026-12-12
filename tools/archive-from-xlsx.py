#!/usr/bin/env python3
"""Reads the company's yearly project workbooks (one sheet per project: header block, a table of cost lines with
estimated quantity / unit cost / total and the actual cost) and writes one JSON file for the system's
«استيراد مشاريع مؤرشفة» screen. No project data is stored in this script.
usage: archive-from-xlsx.py <year>=<workbook.xlsx> [...] --out archive.json [--report report.txt] [--config cfg.json]
Only finished projects are written (a sheet marked «تم التسليم» / «تم الانتهاء…», or state set in the config);
projects under way are left out. config: {"<year>|<project name>": {"state": "finished", "client": "…", "skip": true}}"""
import sys,json,re,datetime
import openpyxl
def num(v):
    if v is None or isinstance(v,bool): return None
    if isinstance(v,(int,float)): return float(v)
    try: return float(str(v).replace(',','').strip())
    except ValueError: return None
def txt(v): return re.sub(r'\s+',' ',str(v)).strip() if isinstance(v,str) else ''
STATUS=[('تحت التنفيذ','open'),('تم التسليم','delivered'),('تم استلام المحاضر','delivered'),('تم الانتهاء','finished')]
def parse_sheet(ws,year):
    rows=[[c for c in r] for r in ws.iter_rows(values_only=True)]
    hdr=next((i for i,r in enumerate(rows) if any(txt(c)=='البيان' for c in r)),None)
    if hdr is None: return None
    H=rows[hdr];col=lambda *names: next((j for j,c in enumerate(H) if txt(c) in names),None)
    cn=col('البيان');cu=col('الوحدة');cq=col('الكميــة','الكمية');cc=next((j for j,c in enumerate(H) if txt(c).startswith('القيمة')),None);ct=col('اجمالي','الاجمالي')
    ca=col('ما تم صرفة','التكلفة')
    p={'year':year,'sheet':ws.title.strip(),'name':'','contract':None,'est':None,'note':'','start':'','end':'','lines':[]}
    for i,r in enumerate(rows[:hdr]):
        for j,c in enumerate(r):
            t=txt(c)
            if not t: continue
            nxt=next((x for x in r[j+1:] if x is not None and txt(x)!='' or isinstance(x,(int,float))),None)
            if t.startswith('اسم المشروع'): p['name']=txt(nxt)
            elif t.startswith('قيمة التعاقد') or t.startswith('قيمه التعاقد'): p['contract']=num(r[j+1])
            elif t.startswith('التكلفة التقديرية') or t=='التكلفه': p['est']=num(r[j+1])
            elif any(t.startswith(s) for s,_ in STATUS): p['note']=t
            elif t.startswith('تاريخ البدء') and i+1<hdr and isinstance(rows[i+1][j],datetime.datetime): p['start']=rows[i+1][j].date().isoformat()
            elif t.startswith('تاريخ الانتهاء') and i+1<hdr and isinstance(rows[i+1][j],datetime.datetime): p['end']=rows[i+1][j].date().isoformat()
    tot_est=tot_act=None
    for r in rows[hdr+1:]:
        name=(txt(r[cn]) or (txt(r[cn+1]) if cu is not None and cn+1<cu else '')) if cn is not None else ''
        if not name: continue
        if name in('الاجمالي','الإجمالي'):
            tot_est=num(r[ct]);tot_act=num(r[ca]) if ca is not None else None;break
        if name.startswith('متابعة') or name=='البند': break
        qty=num(r[cq]);cost=num(r[cc]);est=num(r[ct]);act=num(r[ca]) if ca is not None else None
        if est is None and act is None and qty is None: continue
        p['lines'].append({'name':name,'unit':txt(r[cu]) if cu is not None else '','qty':qty,'cost':cost,'est':round(est or 0,2),'act':round(act or 0,2)})
    p['sheet_est']=tot_est;p['sheet_act']=tot_act
    return p
EQUIP=('ايجار','إيجار')
LABOR=('تركيب','تنفيذ','اعمال','أعمال','حفر','عمالة','عماله','اجور','أجور')
INDIRECT=('توصيل','نقل','مصرفات','مصروفات','نسبة','نسبه','عمولة','تمويل','شحن','تنقلات')
def category(name):
    """equipment: anything rented; labour / indirect: what the line starts with (after «تكلفة» and «ال»); else material"""
    if any(k in name for k in EQUIP): return 'equipment'
    n=re.sub(r'^(تكلفه|تكلفة)\s+','',name.strip());n=re.sub(r'^ال','',n)
    if n.startswith(LABOR): return 'labor'
    if n.startswith(INDIRECT): return 'indirect'
    return 'material'
def state_of(note):
    for s,v in STATUS:
        if note.startswith(s): return v
    return ''
def client_of(name):
    n=re.sub(r'^(الشيخ|السيدة|السيد|الدكتور|المهندس)\s*/?\s*','',name).strip()
    n=re.sub(r'^م\s+','',n).strip()
    if ' - ' in n:
        a,b=[x.strip() for x in n.split(' - ',1)]
        n=b if b.startswith(('مؤسسة','شركة')) else a
    return re.sub(r'\s*-\s*(الثاني|\d+)$','',n).strip()
def main(a):
    out=a[a.index('--out')+1];rep=a[a.index('--report')+1] if '--report' in a else None
    projects=[];summary={}
    for spec in [x for x in a if '=' in x and not x.startswith('--')]:
        year,f=spec.split('=',1);wb=openpyxl.load_workbook(f,data_only=True)
        s=wb.worksheets[0]
        for r in s.iter_rows(values_only=True):
            n=txt(r[1]) if len(r)>1 else ''
            if n and n not in('اسم المشروع','الاجمالي') and num(r[2]) is not None: summary[(year,n)]={'contract':num(r[2]),'est':num(r[3]),'act':num(r[4]) or 0}
        for ws in wb.worksheets[1:]:
            p=parse_sheet(ws,int(year))
            if p: projects.append(p)
    lines=[]
    for p in projects:
        sm=summary.get((str(p['year']),p['name']))
        le=round(sum(l['est'] for l in p['lines']),2);la=round(sum(l['act'] for l in p['lines']),2)
        p['act']=la
        chk=[]
        if sm is None: chk.append('NOT IN SUMMARY SHEET')
        else:
            if abs((sm['contract'] or 0)-(p['contract'] or 0))>1: chk.append(f"contract differs from summary {sm['contract']}")
            if abs((sm['est'] or 0)-(p['est'] or 0))>1: chk.append(f"estimate differs from summary {sm['est']}")
            if abs((sm['act'] or 0)-la)>1: chk.append(f"actual: lines {la} vs summary {sm['act']}")
        if abs(le-(p['est'] or 0))>1: chk.append(f"estimate: lines {le} vs header {p['est']}")
        if p['sheet_act'] is not None and abs(la-p['sheet_act'])>1: chk.append(f"actual: lines {la} vs sheet total {p['sheet_act']}")
        p['checks']=chk
        lines.append(f"{p['year']} | {p['name']:<52} | contract {p['contract']:>12,.2f} | est {p['est']:>12,.2f} | act {la:>12,.2f} | lines {len(p['lines']):>2} | {p['note'] or '—'} | {'; '.join(chk) or 'ok'}")
    cfg=json.load(open(a[a.index('--config')+1],encoding='utf8')) if '--config' in a else {}
    keep=[]
    for p in projects:
        key=f"{p['year']}|{p['name']}";c=cfg.get(key,{})
        st=c.get('state') or state_of(p['note'])
        p['state']=st;p['client']=c.get('client') or client_of(p['name'])
        for l in p['lines']: l['cat']=category(l['name'])
        if st in('delivered','finished') and not c.get('skip'):
            keep.append({k:p[k] for k in('name','year','client','contract','est','act','state','note','start','end','sheet','lines')})
    json.dump({'format':'npi-archive-1','projects':keep},open(out,'w',encoding='utf8'),ensure_ascii=False,indent=1)
    lines.append(f"\nARCHIVED {len(keep)} of {len(projects)}; not included: "+', '.join(p['name'] for p in projects if p['state'] not in('delivered','finished') or cfg.get(f"{p['year']}|{p['name']}",{}).get('skip')))
    if rep: open(rep,'w',encoding='utf8').write('\n'.join(lines)+'\n')
    print('\n'.join(lines))
if __name__=='__main__': main(sys.argv[1:])
