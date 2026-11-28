import { useEffect, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'
type Exam={id:string;title:string;exam_type:string;form:string;year:string;due_at:string|null;status:string;workflow_status?:string;created_at:string;max_marks?:number}
type LinkRow={id:string;request_id:string;subject_name:string;assigned_profile_id:string|null}
type Progress={request_subject_id:string;students_total:number;students_entered:number;status:string}
const stages=['open','submitted','reviewed','approved','published']
const labels:Record<string,string>={draft:'Rasimu',open:'Inaendelea',submitted:'Imewasilishwa',reviewed:'Imekaguliwa',approved:'Imeidhinishwa',published:'Imechapishwa',closed:'Imefungwa'}
export default function ExaminationManagement(){
 const [items,setItems]=useState<Exam[]>([]),[links,setLinks]=useState<LinkRow[]>([]),[progress,setProgress]=useState<Progress[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[error,setError]=useState('')
 async function load(){setLoading(true);setError('');const [e,l,p]=await Promise.all([supabase.from('result_requests').select('id,title,exam_type,form,year,due_at,status,workflow_status,created_at,max_marks').order('created_at',{ascending:false}).limit(300),supabase.from('result_request_subjects').select('id,request_id,subject_name,assigned_profile_id').limit(2000),supabase.from('teacher_result_progress').select('request_subject_id,students_total,students_entered,status').limit(3000)]);if(e.error||l.error||p.error)setError(e.error?.message||l.error?.message||p.error?.message||'Imeshindikana kupakia mitihani');else{setItems((e.data||[]) as Exam[]);setLinks((l.data||[]) as LinkRow[]);setProgress((p.data||[]) as Progress[])}setLoading(false)}
 useEffect(()=>{void load()},[])
 async function move(item:Exam,next:string){
  if(!stages.includes(next))return;
  const order=['open','submitted','reviewed','approved','published'];
  const current=item.workflow_status||'open';
  if(order.indexOf(next)!==order.indexOf(current)+1){setError('Hatua lazima zifuatane: Inaendelea → Imewasilishwa → Imekaguliwa → Imeidhinishwa → Imechapishwa.');return}
  setBusy(item.id);setError('');
  try{
    if(next==='published'){
      const {data,error}=await supabase.functions.invoke('mwiseco-admin-api',{body:{action:'publish_exam_results',requestId:item.id}});
      if(error)throw error;
      if(!data?.ok)throw new Error(data?.error||'Imeshindikana kuchapisha matokeo.');
    }else{
      const now=new Date().toISOString();const patch:any={workflow_status:next};
      if(next==='submitted')patch.submitted_at=now;
      if(next==='reviewed')patch.reviewed_at=now;
      if(next==='approved')patch.approved_at=now;
      const {error}=await supabase.from('result_requests').update(patch).eq('id',item.id);
      if(error)throw error;
    }
    await load();
  }catch(e){setError(e instanceof Error?e.message:'Imeshindikana kusasisha hatua ya mtihani.')}
  finally{setBusy('')}
}
 return <AppLayout><div className="mx-auto max-w-6xl space-y-5"><header className="rounded-2xl bg-gradient-to-r from-indigo-950 to-blue-900 p-6 text-white"><p className="text-xs uppercase tracking-widest text-blue-200">Examination Control Centre</p><h1 className="mt-2 text-2xl font-bold">Advanced Examination Management</h1><p className="mt-1 text-sm text-blue-100">Fuatilia mitihani, walimu, uingizaji wa alama na hatua za uhakiki.</p></header>{error&&<p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{loading?<p className="rounded-xl border bg-white p-6">Inapakia mitihani…</p>:items.length===0?<div className="rounded-2xl border bg-white p-8 text-center text-slate-500">Hakuna mtihani ulioundwa. Tumia “Tuma Maombi ya Matokeo” kuanzisha mtihani.</div>:<div className="space-y-3">{items.map(item=>{const subjectLinks=links.filter(l=>l.request_id===item.id);const prog=subjectLinks.map(l=>progress.find(p=>p.request_subject_id===l.id)).filter(Boolean) as Progress[];const total=prog.reduce((s,p)=>s+p.students_total,0),entered=prog.reduce((s,p)=>s+p.students_entered,0);const stage=item.workflow_status||'open';const stageIndex=stages.indexOf(stage);const next=stageIndex>=0?stages[stageIndex+1]:undefined;return <article key={item.id} className="rounded-2xl border bg-white p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">{item.exam_type}</span><span className="rounded-full bg-slate-100 px-3 py-1 text-xs">{item.year}</span><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">{labels[stage]||stage}</span></div><h2 className="mt-2 text-lg font-bold">{item.title}</h2><p className="text-sm text-slate-500">{item.form} · Kikomo {item.max_marks||100} · {item.due_at?'Mwisho: '+new Date(item.due_at).toLocaleString('sw-TZ'):'Hakuna tarehe ya mwisho'}</p></div><div className="text-right"><p className="text-2xl font-bold">{total?Math.round(entered/total*100):0}%</p><p className="text-xs text-slate-500">alama zimejazwa</p></div></div><div className="mt-4 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-indigo-600" style={{width:(total?Math.min(100,entered/total*100):0)+'%'}}/></div><div className="mt-4 flex flex-wrap gap-2">{subjectLinks.map(l=>{const p=progress.find(x=>x.request_subject_id===l.id);return <span key={l.id} className="rounded-lg border px-2.5 py-1.5 text-xs">{l.subject_name}: {p?.students_entered||0}/{p?.students_total||0}</span>})}</div>{next&&<button disabled={busy===item.id|| (next==='submitted'&&(subjectLinks.length===0||prog.length!==subjectLinks.length||prog.some(p=>p.status!=='completed')))} onClick={()=>void move(item,next)} className="mt-4 rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{busy===item.id?'Inahifadhi…':({submitted:'Thibitisha kupokea',reviewed:'Weka kuwa imekaguliwa',approved:'Idhinisha matokeo',published:'Chapisha na funga mtihani'} as Record<string,string>)[next]}</button>}{stage==='published'&&<p className="mt-3 text-sm font-semibold text-emerald-700">Mtihani umeidhinishwa, kuchapishwa na kufungwa.</p>}</article>})}</div>}</div></AppLayout>
}
