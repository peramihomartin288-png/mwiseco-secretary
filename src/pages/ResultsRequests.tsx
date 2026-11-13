import { useEffect, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

type FormRow={id:string;name:string}
type SubjectRow={id:string;name:string}
type Teacher={id:string;full_name:string;subject:string|null;forms:string[]|null}
export default function ResultsRequests(){
 const [forms,setForms]=useState<FormRow[]>([]),[subjects,setSubjects]=useState<SubjectRow[]>([]),[teachers,setTeachers]=useState<Teacher[]>([])
 const [formId,setFormId]=useState(''),[year,setYear]=useState(String(new Date().getFullYear())),[title,setTitle]=useState(''),[examType,setExamType]=useState('Terminal'),[dueAt,setDueAt]=useState('')
 const [assigned,setAssigned]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const form=forms.find(f=>f.id===formId)
 useEffect(()=>{(async()=>{const [f,s,t]=await Promise.all([supabase.from('forms').select('id,name').order('name'),supabase.from('subjects').select('id,name').order('name'),supabase.from('profiles').select('id,full_name,subject,forms,role').order('full_name')]);if(f.data)setForms(f.data);if(s.data)setSubjects(s.data);if(t.data)setTeachers((t.data as Teacher[]).filter(p=>['mwalimu','teacher'].some(role=>String((p as any).role||'').toLowerCase().includes(role))))})()},[])
 const eligible=(subject:SubjectRow)=>teachers.filter(t=>(t.forms||[]).some(x=>x===form?.name)&&String(t.subject||'').split(/[,;|]/).map(x=>x.trim().toLowerCase()).includes(subject.name.trim().toLowerCase()))
 function setTeacher(subjectId:string,profileId:string){setAssigned(v=>({...v,[subjectId]:profileId}))}
 async function submit(){
  setError('');setNotice('')
  if(!form||!title.trim()){setError('Chagua kidato na jaza jina la ombi.');return}
  const chosen=subjects.filter(s=>assigned[s.id])
  if(!chosen.length){setError('Chagua angalau somo moja na mwalimu wake.');return}
  setBusy(true)
  try{
   const roster=await supabase.from('students').select('id,student_number,full_name').eq('form_id',form.id).eq('academic_year',year).eq('is_active',true)
   if(roster.error)throw roster.error
   if(!roster.data?.length)throw new Error('Hakuna wanafunzi wa kidato hiki kwa mwaka '+year+'.')
   const req=await supabase.from('result_requests').insert({title:title.trim(),exam_type:examType,form:form.name,year,instructions:'Ingiza alama kwa wanafunzi waliopo kwenye orodha.',due_at:dueAt||null,status:'open',created_by:'secretary'}).select('id').single()
   if(req.error)throw req.error
   for(const subject of chosen){
    const teacherId=assigned[subject.id]
    const enrollment=await supabase.from('student_subjects').select('student_id').eq('subject_id',subject.id).eq('academic_year',year).in('student_id',roster.data.map(s=>s.id))
    if(enrollment.error)throw enrollment.error
    const ids=new Set((enrollment.data||[]).map(x=>x.student_id))
    const students=roster.data.filter(s=>ids.has(s.id))
    if(!students.length)throw new Error('Hakuna wanafunzi wa '+subject.name+' kwenye kidato hiki.')
    const link=await supabase.from('result_request_subjects').insert({request_id:req.data.id,subject_id:subject.id,subject_name:subject.name,assigned_profile_id:teacherId}).select('id').single()
    if(link.error)throw link.error
    const snapshot=await supabase.from('result_request_students').insert(students.map(s=>({request_subject_id:link.data.id,student_id:s.id,student_number:s.student_number,student_name:s.full_name})))
    if(snapshot.error)throw snapshot.error
    const progress=await supabase.from('teacher_result_progress').insert({request_subject_id:link.data.id,profile_id:teacherId,students_total:students.length,students_entered:0,status:'in_progress'})
    if(progress.error)throw progress.error
    const notification=await supabase.from('teacher_notifications').insert({profile_id:teacherId,request_id:req.data.id,request_subject_id:link.data.id,title:'Ombi jipya la matokeo',message:'Unaombwa kuingiza matokeo ya '+subject.name+' — '+form.name+'.'})
    if(notification.error)throw notification.error
    const adminToken = localStorage.getItem('mwiseco_admin_session') || ''
    if (adminToken) {
      const pushResult = await supabase.functions.invoke('staff-communication', {
        body: {
          action: 'staff_notify_result_request',
          token: adminToken,
          teacherProfileId: teacherId,
          requestId: req.data.id,
          requestSubjectId: link.data.id,
          title: 'Ombi jipya la matokeo',
          message: 'Unaombwa kuingiza matokeo ya ' + subject.name + ' — ' + form.name + '.',
        },
      })
      if (pushResult.error || pushResult.data?.error) {
        console.warn('Push delivery could not be confirmed:', pushResult.error?.message || pushResult.data?.error)
      }
    }
   }
   setNotice('Ombi limetumwa kwa walimu '+chosen.length+'. Wanafunzi wamefungwa kwenye orodha ya kila somo.')
   setTitle('');setAssigned({})
  }catch(e){setError(e instanceof Error?e.message:'Ombi halikufanikiwa.')}
  finally{setBusy(false)}
 }
 return <AppLayout><div className="mx-auto max-w-5xl space-y-5">
  <header className="rounded-2xl bg-gradient-to-r from-indigo-950 to-blue-900 p-6 text-white"><p className="text-xs uppercase tracking-widest text-blue-200">Examination Workflow</p><h1 className="mt-2 text-2xl font-bold">Maombi ya Matokeo</h1><p className="mt-1 text-sm text-blue-100">Chagua kidato; walimu wanaoonekana ni wale wenye somo hilo kwenye profiles.subject na kidato kwenye profiles.forms.</p></header>
  {error&&<p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice&&<p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
  <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-4">
   <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Kidato<select className="mt-1 w-full rounded-lg border p-3" value={formId} onChange={e=>setFormId(e.target.value)}><option value="">Chagua kidato</option>{forms.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label className="text-sm font-semibold">Mwaka<input className="mt-1 w-full rounded-lg border p-3" value={year} onChange={e=>setYear(e.target.value)} maxLength={4}/></label><label className="text-sm font-semibold">Jina la ombi<input className="mt-1 w-full rounded-lg border p-3" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Mf. Terminal Examination"/></label><label className="text-sm font-semibold">Aina ya mtihani<select className="mt-1 w-full rounded-lg border p-3" value={examType} onChange={e=>setExamType(e.target.value)}>{['Midterm','Terminal','Midannual','Annual','Mock','Other'].map(x=><option key={x}>{x}</option>)}</select></label><label className="text-sm font-semibold sm:col-span-2">Tarehe ya mwisho (hiari)<input type="datetime-local" className="mt-1 w-full rounded-lg border p-3" value={dueAt} onChange={e=>setDueAt(e.target.value)}/></label></div>
  </section>
  <section className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="mb-3 text-lg font-bold">Chagua walimu kwa kila somo</h2>{!form?<p className="text-sm text-slate-500">Chagua kidato kwanza.</p>:<div className="space-y-3">{subjects.map(s=>{const list=eligible(s);return <div key={s.id} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-2 sm:items-center"><div><p className="font-semibold">{s.name}</p><p className="text-xs text-slate-500">{list.length} walimu wanaolingana</p></div><select className="rounded-lg border p-3 text-sm" value={assigned[s.id]||''} onChange={e=>setTeacher(s.id,e.target.value)}><option value="">Usimpe mwalimu</option>{list.map(t=><option key={t.id} value={t.id}>{t.full_name}</option>)}</select></div>})}</div>}<button disabled={busy||!formId} onClick={submit} className="mt-5 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?'Inatuma maombi…':'Tuma maombi kwa walimu'}</button></section>
 </div></AppLayout>
}
