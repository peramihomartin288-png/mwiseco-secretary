import { useEffect, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

type FormRow={id:string;name:string}
type SubjectRow={id:string;name:string}
type Teacher={id:string;full_name:string;subject:string|null;forms:string[]|null}
export default function ResultsRequests(){
 const [forms,setForms]=useState<FormRow[]>([]),[subjects,setSubjects]=useState<SubjectRow[]>([]),[teachers,setTeachers]=useState<Teacher[]>([])
 const [formId,setFormId]=useState(''),[year,setYear]=useState(String(new Date().getFullYear())),[title,setTitle]=useState(''),[examType,setExamType]=useState('Terminal'),[dueAt,setDueAt]=useState('')
 const [assigned,setAssigned]=useState<Record<string,string[]>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const form=forms.find(f=>f.id===formId)
 useEffect(()=>{(async()=>{const [f,s,t]=await Promise.all([supabase.from('forms').select('id,name').order('name'),supabase.from('subjects').select('id,name').order('name'),supabase.from('profiles').select('id,full_name,subject,forms,role').order('full_name')]);if(f.data)setForms(f.data);if(s.data)setSubjects(s.data);if(t.data)setTeachers((t.data as Teacher[]).filter(p=>['mwalimu','teacher'].some(role=>String((p as any).role||'').toLowerCase().includes(role))))})()},[])
 const normalizeSubject=(value:string)=>{const key=value.trim().toLowerCase().replace(/\s+/g,' ');return key==='english'?'english language':key}
 const subjectLabel=(value:string)=>normalizeSubject(value)==='english language'?'English Language':value
 const eligible=(subject:SubjectRow)=>teachers.filter(t=>(t.forms||[]).some(x=>x===form?.name)&&String(t.subject||'').split(/[,;|]/).map(normalizeSubject).includes(normalizeSubject(subject.name)))
 useEffect(()=>{if(!form){setAssigned({});return}setAssigned(Object.fromEntries(subjects.map(s=>[s.id,eligible(s).map(t=>t.id)])))},[formId,subjects,teachers])
 function toggleTeacher(subjectId:string,profileId:string){setAssigned(v=>{const current=v[subjectId]||[];return {...v,[subjectId]:current.includes(profileId)?current.filter(id=>id!==profileId):[...current,profileId]}})}
 async function submit(){
  setError('');setNotice('')
  if(!form||!title.trim()){setError('Chagua kidato na jaza jina la ombi.');return}
  const chosen=subjects.filter(s=>(assigned[s.id]||[]).length>0)
  if(!chosen.length){setError('Chagua angalau somo moja na mwalimu mmoja.');return}
  setBusy(true)
  try{
   const roster=await supabase.from('students').select('id,student_number,full_name').eq('form_id',form.id).eq('academic_year',year).eq('is_active',true)
   if(roster.error)throw roster.error
   if(!roster.data?.length)throw new Error('Hakuna wanafunzi waliohifadhiwa kwenye '+form.name+' kwa mwaka '+year+'. Nenda Usimamizi > Wanafunzi, pakia Excel yenye Jina, Jinsia na Masomo, kisha jaribu tena.')
   const prepared: Array<{subject:SubjectRow;students:typeof roster.data}> = []
   for(const subject of chosen){
    const enrollment=await supabase.from('student_subjects').select('student_id').eq('subject_id',subject.id).eq('academic_year',year).in('student_id',roster.data.map(s=>s.id))
    if(enrollment.error)throw enrollment.error
    const ids=new Set((enrollment.data||[]).map(x=>x.student_id))
    const students=roster.data.filter(s=>ids.has(s.id))
    if(!students.length)throw new Error('Hakuna wanafunzi waliounganishwa na somo '+subjectLabel(subject.name)+' katika '+form.name+' kwa mwaka '+year+'. Kagua safu ya Masomo kwenye Excel ya wanafunzi.')
    prepared.push({subject,students})
   }
   const req=await supabase.from('result_requests').insert({title:title.trim(),exam_type:examType,form:form.name,year,instructions:'Ingiza alama kwa wanafunzi waliopo kwenye orodha.',due_at:dueAt||null,status:'open',created_by:'secretary'}).select('id').single()
   if(req.error)throw req.error
   for(const {subject,students} of prepared){
    for(const teacherId of assigned[subject.id]||[]){
     const link=await supabase.from('result_request_subjects').insert({request_id:req.data.id,subject_id:subject.id,subject_name:subjectLabel(subject.name),assigned_profile_id:teacherId}).select('id').single()
     if(link.error)throw link.error
     const snapshot=await supabase.from('result_request_students').insert(students.map(s=>({request_subject_id:link.data.id,student_id:s.id,student_number:s.student_number,student_name:s.full_name})))
     if(snapshot.error)throw snapshot.error
     const progress=await supabase.from('teacher_result_progress').insert({request_subject_id:link.data.id,profile_id:teacherId,students_total:students.length,students_entered:0,status:'in_progress'})
     if(progress.error)throw progress.error
     const notification=await supabase.from('teacher_notifications').insert({profile_id:teacherId,request_id:req.data.id,request_subject_id:link.data.id,title:'Ombi jipya la matokeo',message:'Unaombwa kuingiza matokeo ya '+subjectLabel(subject.name)+' — '+form.name+'.'})
     if(notification.error)throw notification.error
     const adminToken=localStorage.getItem('mwiseco_admin_session')||''
     if(adminToken){
      const pushResult=await supabase.functions.invoke('staff-communication',{body:{action:'staff_notify_result_request',token:adminToken,teacherProfileId:teacherId,requestId:req.data.id,requestSubjectId:link.data.id,title:'Ombi jipya la matokeo',message:'Unaombwa kuingiza matokeo ya '+subjectLabel(subject.name)+' — '+form.name+'.'}})
      if(pushResult.error||pushResult.data?.error)console.warn('Push delivery could not be confirmed:',pushResult.error?.message||pushResult.data?.error)
     }
    }
   }
   setNotice('Ombi limetumwa kwa walimu '+chosen.reduce((n,s)=>n+(assigned[s.id]||[]).length,0)+'. Wanafunzi wamefungwa kwenye orodha ya kila mwalimu kwa kila somo.')
   setTitle('');setAssigned({})
  }catch(e){
   const value=e as {message?:unknown;details?:unknown;hint?:unknown;code?:unknown}
   const parts=[value?.message,value?.details,value?.hint].filter(x=>typeof x==='string'&&x.trim()).map(String)
   setError(parts.length?parts.join(' — '):'Ombi halikufanikiwa. Tafadhali hakikisha kikao cha Secretary bado kipo, kisha jaribu tena.')
   console.error('Results request submission failed',value?.code,value?.message,value?.details)
  }
  finally{setBusy(false)}
 }
 return <AppLayout><div className="mx-auto max-w-5xl space-y-5">
  <header className="rounded-2xl bg-gradient-to-r from-indigo-950 to-blue-900 p-6 text-white"><p className="text-xs uppercase tracking-widest text-blue-200">Examination Workflow</p><h1 className="mt-2 text-2xl font-bold">Maombi ya Matokeo</h1><p className="mt-1 text-sm text-blue-100">Chagua kidato; walimu wanaoonekana ni wale wenye somo hilo kwenye profiles.subject na kidato kwenye profiles.forms.</p></header>
  {error&&<p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice&&<p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
  <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-4">
   <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Kidato<select className="mt-1 w-full rounded-lg border p-3" value={formId} onChange={e=>setFormId(e.target.value)}><option value="">Chagua kidato</option>{forms.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label className="text-sm font-semibold">Mwaka<input className="mt-1 w-full rounded-lg border p-3" value={year} onChange={e=>setYear(e.target.value)} maxLength={4}/></label><label className="text-sm font-semibold">Jina la ombi<input className="mt-1 w-full rounded-lg border p-3" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Mf. Terminal Examination"/></label><label className="text-sm font-semibold">Aina ya mtihani<select className="mt-1 w-full rounded-lg border p-3" value={examType} onChange={e=>setExamType(e.target.value)}>{['Midterm','Terminal','Midannual','Annual','Mock','Other'].map(x=><option key={x}>{x}</option>)}</select></label><label className="text-sm font-semibold sm:col-span-2">Tarehe ya mwisho (hiari)<input type="datetime-local" className="mt-1 w-full rounded-lg border p-3" value={dueAt} onChange={e=>setDueAt(e.target.value)}/></label></div>
  </section>
  <section className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="mb-3 text-lg font-bold">Masomo na walimu wake</h2><p className="mb-3 text-sm text-slate-600">Walimu wanaolingana na somo na kidato huwekwa tayari. Ondoa tiki kwa mwalimu usiyetaka kumtumia ombi.</p>{!form?<p className="text-sm text-slate-500">Chagua kidato kwanza.</p>:<div className="space-y-3">{subjects.map(s=>{const list=eligible(s);const selected=assigned[s.id]||[];return <div key={s.id} className="rounded-xl border p-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{subjectLabel(s.name)}</p><p className="text-xs text-slate-500">{selected.length} / {list.length} walimu wamechaguliwa</p></div>{list.length===0?<p className="text-sm text-amber-700">Hakuna mwalimu aliyepangiwa somo hili katika {form?.name}.</p>:<div className="grid gap-2 sm:grid-cols-2">{list.map(t=><label key={t.id} className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm"><input type="checkbox" checked={selected.includes(t.id)} onChange={()=>toggleTeacher(s.id,t.id)}/><span>{t.full_name}</span></label>)}</div>}</div>})}</div>}<button disabled={busy||!formId} onClick={submit} className="mt-5 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?'Inatuma maombi…':'Tuma maombi kwa walimu'}</button></section>
 </div></AppLayout>
}
