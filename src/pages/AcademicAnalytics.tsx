import { useEffect, useMemo, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

type ResultRow = { id:string; student_number:string; student_name:string; form:string; year:string; exam_type:string; sex:string|null; division:string|null; total_average:number|null; subjects:Record<string,unknown>|null }
const pct=(n:number,d:number)=>d?Math.round(n/d*100):0
export default function AcademicAnalytics(){
 const [rows,setRows]=useState<ResultRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const [year,setYear]=useState(''),[form,setForm]=useState(''),[exam,setExam]=useState('')
  useEffect(()=>{
   let active=true
   ;(async()=>{
    setLoading(true);setError('')
    const allRows:ResultRow[]=[]
    const pageSize=1000
    try{
     for(let offset=0;;offset+=pageSize){
      const {data,error}=await supabase.from('results_school')
       .select('id,student_number,student_name,form,year,exam_type,sex,division,total_average,subjects')
       .order('id',{ascending:true}).range(offset,offset+pageSize-1)
      if(error)throw error
      const page=(data||[]) as ResultRow[]
      allRows.push(...page)
      if(page.length<pageSize)break
     }
     if(active)setRows(allRows)
    }catch(e){
     if(active)setError(e instanceof Error?e.message:'Imeshindikana kupakia matokeo yote.')
    }finally{if(active)setLoading(false)}
   })()
   return()=>{active=false}
  },[])
 const years=useMemo(()=>Array.from(new Set(rows.map(r=>String(r.year)))).sort().reverse(),[rows])
 const forms=useMemo(()=>Array.from(new Set(rows.map(r=>r.form).filter(Boolean))).sort(),[rows])
 const exams=useMemo(()=>Array.from(new Set(rows.map(r=>r.exam_type).filter(Boolean))).sort(),[rows])
 const filtered=useMemo(()=>rows.filter(r=>(!year||String(r.year)===year)&&(!form||r.form===form)&&(!exam||r.exam_type===exam)),[rows,year,form,exam])
 const stats=useMemo(()=>{const valid=filtered.filter(r=>r.division&&r.division!=='ABS');const passed=valid.filter(r=>['I','II','III','IV'].includes(String(r.division).toUpperCase()));const averages=filtered.map(r=>r.total_average).filter((n):n is number=>n!==null&&Number.isFinite(n)&&n>=0);const divisions=['I','II','III','IV','0','ABS'];return {total:filtered.length,passed:passed.length,passRate:pct(passed.length,valid.length),average:averages.length?(averages.reduce((a,b)=>a+b,0)/averages.length).toFixed(1):'—',divisions:divisions.map(d=>({name:d,count:filtered.filter(r=>String(r.division||'ABS').toUpperCase()===d).length}))}},[filtered])
  const subjects=useMemo(()=>{
   const names=Array.from(new Set(filtered.flatMap(r=>Object.keys(r.subjects||{}))))
   return names.map(name=>{
    const grades=filtered.map(r=>r.subjects?.[name]).map(value=>{
     const raw=String(value??'').trim().toUpperCase()
     if(!raw||['ABS','ABSENT','INC','INCOMPLETE','-','--'].includes(raw))return null
     const parts=raw.split('|')
     const grade=parts[0].trim()
     const mark=Number((parts.length>1?parts[parts.length-1]:parts[0]).trim())
     if(!Number.isFinite(mark)||mark<0||mark>100)return null
     if(['A','B','C','D','F'].includes(grade))return grade
     if(/^\d+(\.\d+)?$/.test(grade))return mark>=75?'A':mark>=65?'B':mark>=45?'C':mark>=30?'D':'F'
     return null
    }).filter((grade):grade is string=>grade!==null)
    const passed=grades.filter(g=>['A','B','C','D'].includes(g)).length
    return {name,count:grades.length,passed,rate:pct(passed,grades.length)}
   }).sort((a,b)=>a.rate-b.rate)
  },[filtered])
 return <AppLayout><div className="mx-auto max-w-7xl space-y-5">
 <header className="rounded-2xl bg-gradient-to-r from-slate-950 to-indigo-900 p-6 text-white"><p className="text-xs uppercase tracking-widest text-indigo-200">MWISECO · Academic Intelligence</p><h1 className="mt-2 text-2xl font-bold">Academic Analytics</h1><p className="mt-1 text-sm text-indigo-100">Uchambuzi wa matokeo ya shule kwa mwaka, kidato, mtihani na somo.</p></header>
 <section className="grid gap-3 rounded-2xl border bg-white p-4 shadow-sm sm:grid-cols-3"><label className="text-sm font-semibold">Mwaka<select className="mt-1 w-full rounded-lg border p-2.5" value={year} onChange={e=>setYear(e.target.value)}><option value="">Miaka yote</option>{years.map(v=><option key={v}>{v}</option>)}</select></label><label className="text-sm font-semibold">Kidato<select className="mt-1 w-full rounded-lg border p-2.5" value={form} onChange={e=>setForm(e.target.value)}><option value="">Vidato vyote</option>{forms.map(v=><option key={v}>{v}</option>)}</select></label><label className="text-sm font-semibold">Mtihani<select className="mt-1 w-full rounded-lg border p-2.5" value={exam} onChange={e=>setExam(e.target.value)}><option value="">Mitihani yote</option>{exams.map(v=><option key={v}>{v}</option>)}</select></label></section>
 {error&&<p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
 {loading?<p className="rounded-xl border bg-white p-6">Inapakia uchambuzi…</p>:<><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Rekodi za wanafunzi',stats.total],['Waliopita',stats.passed],['Pass rate',stats.passRate+'%'],['Wastani wa jumla',stats.average]].map(([k,v])=><div key={String(k)} className="rounded-2xl border bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">{k}</p><p className="mt-2 text-3xl font-bold text-slate-900">{v}</p></div>)}</section>
 <section className="grid gap-4 lg:grid-cols-2"><div className="rounded-2xl border bg-white p-5"><h2 className="font-bold">Mgawanyo wa Division</h2><div className="mt-4 space-y-3">{stats.divisions.map(d=><div key={d.name}><div className="mb-1 flex justify-between text-sm"><span>Division {d.name}</span><b>{d.count}</b></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-600" style={{width:pct(d.count,stats.total)+'%'}}/></div></div>)}</div></div>
 <div className="rounded-2xl border bg-white p-5"><h2 className="font-bold">Ufaulu kwa somo</h2>{subjects.length?<div className="mt-4 max-h-80 space-y-3 overflow-auto">{subjects.map(s=><div key={s.name}><div className="mb-1 flex justify-between gap-3 text-sm"><span>{s.name}</span><b>{s.rate}%</b></div><div className="h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600" style={{width:s.rate+'%'}}/></div><p className="mt-1 text-xs text-slate-500">{s.passed}/{s.count} wamefaulu · {s.rate<50?'Inahitaji ufuatiliaji':'Inaendelea vizuri'}</p></div>)}</div>:<p className="mt-4 text-sm text-slate-500">Hakuna data za masomo kwa vichujio hivi.</p>}</div></section>
 <p className="text-xs text-slate-500">Uchambuzi huu unategemea matokeo yaliyopo kwenye results_school. Matokeo ya staging ya walimu hayahesabiwi kama matokeo rasmi yaliyopitishwa.</p></>}
 </div></AppLayout>
}
