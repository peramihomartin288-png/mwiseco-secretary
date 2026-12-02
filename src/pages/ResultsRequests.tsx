import { useEffect, useMemo, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

type FormRow={id:string;name:string}
type SubjectRow={id:string;name:string}
type Teacher={id:string;full_name:string;subject:string|null;forms:string[]|null}
type Student={id:string;student_number:string;full_name:string;sex:string|null}
type Range={start:number;end:number}
type AllocationMap=Record<string,Record<string,Range>>

export default function ResultsRequests(){
 const [forms,setForms]=useState<FormRow[]>([])
 const [subjects,setSubjects]=useState<SubjectRow[]>([])
 const [teachers,setTeachers]=useState<Teacher[]>([])
 const [students,setStudents]=useState<Student[]>([])
 const [registrations,setRegistrations]=useState<{student_id:string;subject_id:string}[]>([])
 const [rosterLoading,setRosterLoading]=useState(false)
 const [formId,setFormId]=useState('')
 const [year,setYear]=useState(String(new Date().getFullYear()))
 const [title,setTitle]=useState('')
 const [examType,setExamType]=useState('Annual')
 const [otherExamType,setOtherExamType]=useState('')
 const [dueAt,setDueAt]=useState('')
 const [examDate,setExamDate]=useState('')
 const [maxMarks,setMaxMarks]=useState('100')
 const [gradeA,setGradeA]=useState('75'),[gradeB,setGradeB]=useState('65'),[gradeC,setGradeC]=useState('45'),[gradeD,setGradeD]=useState('30')
 const [allocations,setAllocations]=useState<AllocationMap>({})
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const examTypes=['Midterm','Terminal','Midannual','Annual','Mock','Other']
 const form=forms.find(f=>f.id===formId)

 useEffect(()=>{(async()=>{
  const [f,s,t]=await Promise.all([
   supabase.from('forms').select('id,name').order('name'),
   supabase.from('subjects').select('id,name').order('name'),
   supabase.from('profiles').select('id,full_name,subject,forms,role').order('full_name')
  ])
  if(f.data)setForms(f.data)
  if(s.data)setSubjects(s.data)
  if(t.data)setTeachers((t.data as Teacher[]).filter(p=>['mwalimu','teacher','mkuu wa shule','head teacher','headteacher'].some(role=>String((p as any).role||'').trim().toLowerCase().includes(role))))
 })()},[])

 const normalizeSubject=(value:string)=>{const key=value.trim().toLowerCase().replace(/\s+/g,' ');return key==='english'?'english language':key}
 const normalizeForm=(value:string)=>value.trim().toLowerCase().replace(/\s+/g,' ')
 const subjectLabel=(value:string)=>normalizeSubject(value)==='english language'?'English Language':value
 const eligible=(subject:SubjectRow)=>teachers.filter(t=>(t.forms||[]).some(x=>normalizeForm(x)===normalizeForm(form?.name||''))&&String(t.subject||'').split(/[,;|]/).map(normalizeSubject).includes(normalizeSubject(subject.name)))

 useEffect(()=>{
  if(!formId||!/^\d{4}$/.test(year)){setStudents([]);setRegistrations([]);setAllocations({});return}
  let live=true
  setRosterLoading(true)
  ;(async()=>{
   const [st,ss]=await Promise.all([
    supabase.from('students').select('id,student_number,full_name,sex').eq('form_id',formId).eq('academic_year',year).eq('is_active',true).order('student_number'),
    supabase.from('student_subjects').select('student_id,subject_id,approval_status').eq('academic_year',year).in('approval_status',['approved','pending'])
   ])
   if(!live)return
   if(st.error){setError('Imeshindikana kupakia orodha ya wanafunzi: '+st.error.message);setStudents([])}
   else setStudents((st.data||[]).sort((a:any,b:any)=>String(a.student_number).localeCompare(String(b.student_number),'en',{numeric:true})))
   if(ss.error){setError('Imeshindikana kusoma usajili wa masomo: '+ss.error.message);setRegistrations([])}
   else setRegistrations((ss.data||[]).map((x:any)=>({student_id:x.student_id,subject_id:x.subject_id})))
   setRosterLoading(false)
  })()
  return()=>{live=false}
 },[formId,year])

 const studentIds=useMemo(()=>new Set(students.map(s=>s.id)),[students])
 const studentsBySubject=useMemo(()=>{
  const map:Record<string,Student[]>={}
  subjects.forEach(subject=>{
   const enrolled=new Set(registrations.filter(r=>r.subject_id===subject.id&&studentIds.has(r.student_id)).map(r=>r.student_id))
   map[subject.id]=students.filter(st=>enrolled.has(st.id))
  })
  return map
 },[subjects,registrations,students,studentIds])
 const subjectCounts=useMemo(()=>{
  const counts:Record<string,number>={}
  Object.entries(studentsBySubject).forEach(([id,list])=>{counts[id]=list.length})
  return counts
 },[studentsBySubject])
 const subjectsForForm=useMemo(()=>subjects.filter(s=>(subjectCounts[s.id]||0)>0||eligible(s).length>0),[subjects,subjectCounts,teachers,formId])
 const selectedIds=(subjectId:string)=>Object.keys(allocations[subjectId]||{})

 useEffect(()=>{
  if(!form){setAllocations({});return}
  const next:AllocationMap={}
  subjectsForForm.forEach(subject=>{
   const first=eligible(subject)[0]
   const count=subjectCounts[subject.id]||0
   next[subject.id]=first&&count>0?{[first.id]:{start:1,end:count}}:{}
  })
  setAllocations(next)
 },[formId,year,subjectsForForm,subjectCounts,teachers])

 function redistribute(subjectId:string,ids:string[]){
  const count=subjectCounts[subjectId]||0
  const next:Record<string,Range>={}
  const chunk=ids.length?Math.ceil(count/ids.length):0
  ids.forEach((id,index)=>{
   const start=index*chunk+1
   const end=Math.min(count,(index+1)*chunk)
   if(start<=end&&count>0)next[id]={start,end}
  })
  setAllocations(v=>({...v,[subjectId]:next}))
 }
 function toggleTeacher(subjectId:string,profileId:string){
  const ids=selectedIds(subjectId)
  redistribute(subjectId,ids.includes(profileId)?ids.filter(id=>id!==profileId):[...ids,profileId])
 }
 function updateRange(subjectId:string,profileId:string,key:'start'|'end',value:number){
  setAllocations(v=>({...v,[subjectId]:{...(v[subjectId]||{}),[profileId]:{...(v[subjectId]?.[profileId]||{start:1,end:1}),[key]:value}}}))
 }
 function explainRequestError(error:unknown):string {
  const e=error as {message?:unknown;details?:unknown;hint?:unknown;code?:unknown}
  const raw=[e?.message,e?.details,e?.hint].filter(x=>typeof x==='string'&&x.trim()).map(String).join(' | ')
  const code=String(e?.code||''),msg=raw.toLowerCase()
  if(code==='42501'||msg.includes('row-level security')||msg.includes('permission denied'))return 'Ruhusa zimekataliwa na Supabase. Kagua ruhusa za akaunti ya Secretary. '+raw
  if(code==='23503'||msg.includes('foreign key'))return 'Baadhi ya taarifa za mwanafunzi, somo au mwalimu hazipo tena. '+raw
  if(code==='23502'||msg.includes('not-null'))return 'Sehemu ya lazima haijajazwa. '+raw
  if(code==='22P02'||msg.includes('invalid input syntax'))return 'Baadhi ya taarifa zimetumwa katika muundo usiotambulika. '+raw
  if(msg.includes('failed to fetch')||msg.includes('network'))return 'Imeshindikana kuwasiliana na Supabase. Angalia intaneti. '+raw
  return raw?'Ombi halijafanikiwa: '+raw:'Ombi halijafanikiwa. Angalia intaneti na ruhusa za akaunti.'
 }

 async function submit(){
  setError('');setNotice('')
  if(!form||!title.trim()){setError('Chagua kidato na jaza jina la ombi.');return}
  if(examType==='Other'&&!otherExamType.trim()){setError('Andika jina la aina nyingine ya mtihani.');return}
  if(!/^\d{4}$/.test(year)){setError('Weka mwaka sahihi wenye tarakimu nne.');return}
  const maximum=Number(maxMarks)
  if(!Number.isFinite(maximum)||maximum<=0||maximum>10000){setError('Alama za juu lazima ziwe kati ya 1 na 10000.');return}
  const bands=[Number(gradeA),Number(gradeB),Number(gradeC),Number(gradeD)]
  if(bands.some(n=>!Number.isFinite(n)||n<0||n>100)||!(bands[0]>bands[1]&&bands[1]>bands[2]&&bands[2]>bands[3])){setError('Viwango vya madaraja viwe kati ya 0–100 na vipungue kutoka A hadi D.');return}
  if(!students.length){setError('Hakuna wanafunzi hai waliopatikana kwenye kidato na mwaka huu.');return}
  const chosen=subjectsForForm.filter(s=>(subjectCounts[s.id]||0)>0)
  if(!chosen.length){setError('Hakuna somo lenye wanafunzi waliosajiliwa kwenye kidato hiki.');return}
  const assignments=[]
  for(const subject of chosen){
   const count=subjectCounts[subject.id]||0
   const current=allocations[subject.id]||{}
   const ids=Object.keys(current)
   if(!ids.length&&eligible(subject).length){setError('Chagua angalau mwalimu mmoja wa '+subjectLabel(subject.name)+'.');return}
   const ranges=ids.map(id=>({id,...current[id]})).sort((a,b)=>a.start-b.start)
   if(ids.length){
    let next=1
    for(const range of ranges){
     if(!Number.isInteger(range.start)||!Number.isInteger(range.end)||range.start!==next||range.end<range.start||range.end>count){
      setError('Mgawanyo wa '+subjectLabel(subject.name)+' haujakamilika au una namba zinazojirudia. Hakikisha unaanzia 1 hadi '+count+' bila mapengo.');return
     }
     next=range.end+1
    }
    if(next!==count+1){setError('Mgawanyo wa '+subjectLabel(subject.name)+' lazima uwafikie wanafunzi wote '+count+'.');return}
   }
   assignments.push({
    subjectId:subject.id,
    teacherAssignments:ranges.map(range=>({teacherId:range.id,studentIds:(studentsBySubject[subject.id]||[]).slice(range.start-1,range.end).map(st=>st.id)}))
   })
  }
  const token=localStorage.getItem('mwiseco_admin_session')||''
  if(!/^[a-f0-9]{64}$/i.test(token)){setError('Kikao cha Secretary kimeisha. Ingia tena kisha ujaribu.');return}
  setBusy(true)
  try{
   const gradingScale=[
    {grade:'A',min:bands[0],max:100},
    {grade:'B',min:bands[1],max:Number((bands[0]-0.01).toFixed(2))},
    {grade:'C',min:bands[2],max:Number((bands[1]-0.01).toFixed(2))},
    {grade:'D',min:bands[3],max:Number((bands[2]-0.01).toFixed(2))},
    {grade:'F',min:0,max:Number((bands[3]-0.01).toFixed(2))}
   ]
   const {data,error:invokeError}=await supabase.functions.invoke('result-request-admin',{body:{
    token,formId:form.id,year,title:title.trim(),examType:examType==='Other'?otherExamType.trim():examType,
    examDate:examDate||null,dueAt:dueAt?new Date(dueAt).toISOString():null,maxMarks:maximum,gradingScale,
    instructions:'Ingiza alama kwa wanafunzi waliopangiwa wewe tu. Orodha kamili ya somo inaonekana kwa takwimu.',
    assignments
   }})
   if(invokeError)throw invokeError
   if(data?.error)throw new Error(String(data.error))
   if(!data?.ok||!data?.requestId)throw new Error('Supabase haijathibitisha kuhifadhi ombi.')
   const teacherCount=assignments.reduce((n:any,a:any)=>n+a.teacherAssignments.length,0)
   const waiting=assignments.filter((a:any)=>!a.teacherAssignments.length).length
   setNotice('Ombi limetumwa. Walimu '+teacherCount+' wamepangiwa sehemu za orodha; masomo '+waiting+' yatasubiri mwalimu anayekidhi masharti akipatikana.')
   setTitle('');setOtherExamType('')
  }catch(e){setError(explainRequestError(e));console.error('Results request submission failed',e)}
  finally{setBusy(false)}
 }

 return <AppLayout><div className="mx-auto max-w-6xl space-y-5">
  <header className="rounded-2xl bg-gradient-to-r from-indigo-950 to-blue-900 p-6 text-white"><p className="text-xs uppercase tracking-widest text-blue-200">Examination Workflow</p><h1 className="mt-2 text-2xl font-bold">Maombi ya Matokeo</h1><p className="mt-1 text-sm text-blue-100">Chagua kidato na mwaka; mfumo utaonyesha wanafunzi wote, masomo na idadi ya wanafunzi kwa kila somo.</p></header>
  {error&&<p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice&&<p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
  <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-4">
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="text-sm font-semibold">Kidato<select className="mt-1 w-full rounded-lg border p-3" value={formId} onChange={e=>setFormId(e.target.value)}><option value="">Chagua kidato</option>{forms.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
    <label className="text-sm font-semibold">Mwaka<input className="mt-1 w-full rounded-lg border p-3" value={year} onChange={e=>setYear(e.target.value)} maxLength={4}/></label>
    <label className="text-sm font-semibold">Jina la ombi<input className="mt-1 w-full rounded-lg border p-3" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Mf. Terminal Examination"/></label>
    <label className="text-sm font-semibold">Aina ya mtihani<select className="mt-1 w-full rounded-lg border p-3" value={examType} onChange={e=>{setExamType(e.target.value);setOtherExamType('')}}>{examTypes.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
    {examType==='Other'&&<label className="text-sm font-semibold">Andika jina la mtihani<input required className="mt-1 w-full rounded-lg border p-3" value={otherExamType} onChange={e=>setOtherExamType(e.target.value)} maxLength={80}/></label>}
    <label className="text-sm font-semibold">Tarehe ya mtihani<input type="date" className="mt-1 w-full rounded-lg border p-3" value={examDate} onChange={e=>setExamDate(e.target.value)}/></label>
    <label className="text-sm font-semibold">Alama za juu<input type="number" min="1" max="10000" className="mt-1 w-full rounded-lg border p-3" value={maxMarks} onChange={e=>setMaxMarks(e.target.value)}/></label>
    <div className="sm:col-span-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4"><p className="mb-2 text-sm font-bold text-indigo-950">Viwango vya madaraja (%)</p><p className="mb-3 text-xs text-indigo-800">Viwango vya kawaida ni A 75, B 65, C 45, D 30; unaweza kuvibadilisha kwa mtihani huu.</p><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['A',gradeA,setGradeA],['B',gradeB,setGradeB],['C',gradeC,setGradeC],['D',gradeD,setGradeD]].map(([label,value,setter]:any)=><label key={label} className="text-xs font-semibold text-slate-700">Daraja {label}<input type="number" min="0" max="100" className="mt-1 w-full rounded-lg border p-2.5" value={value} onChange={e=>setter(e.target.value)}/></label>)}</div></div>
    <label className="text-sm font-semibold sm:col-span-2">Tarehe ya mwisho (hiari)<input type="datetime-local" className="mt-1 w-full rounded-lg border p-3" value={dueAt} onChange={e=>setDueAt(e.target.value)}/></label>
   </div>
  </section>
  {form&&<section className="rounded-2xl border bg-white p-5 shadow-sm">
   <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Orodha ya wanafunzi wa {form.name}</h2><span className="rounded-full bg-indigo-50 px-3 py-1 text-sm font-bold text-indigo-800">{students.length} wanafunzi</span></div>
   {rosterLoading?<p className="text-sm text-slate-500">Inapakia orodha ya wanafunzi na usajili wa masomo…</p>:<details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-semibold">Tazama orodha kamili ya wanafunzi ({students.length})</summary><div className="mt-3 max-h-72 overflow-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Na.</th><th className="p-2">Namba</th><th className="p-2">Jina la mwanafunzi</th><th className="p-2">Jinsia</th></tr></thead><tbody>{students.map((st,i)=><tr key={st.id} className="border-b"><td className="p-2">{i+1}</td><td className="p-2">{st.student_number}</td><td className="p-2">{st.full_name}</td><td className="p-2">{st.sex||'—'}</td></tr>)}</tbody></table></div></details>}
  </section>}
  <section className="rounded-2xl border bg-white p-5 shadow-sm">
   <h2 className="mb-2 text-lg font-bold">Masomo na mgawanyo wa wanafunzi kwa walimu</h2>
   <p className="mb-4 text-sm text-slate-600">Chagua walimu zaidi ya mmoja kwa somo moja. Mfumo utagawa namba za wanafunzi mfululizo; unaweza kurekebisha mwanzo na mwisho wa kila mwalimu. Kila mwalimu ataona jumla ya somo, lakini ataingiza alama kwa wanafunzi wake tu.</p>
   {!form?<p className="text-sm text-slate-500">Chagua kidato kwanza.</p>:rosterLoading?<p className="text-sm text-slate-500">Inapakia…</p>:!subjectsForForm.length?<p className="text-sm text-amber-700">Hakuna masomo yaliyopatikana kwa kidato na mwaka huu.</p>:<div className="space-y-4">{subjectsForForm.map(subject=>{
    const count=subjectCounts[subject.id]||0, list=eligible(subject), selected=allocations[subject.id]||{}, ids=Object.keys(selected)
    return <article key={subject.id} className="rounded-xl border p-4">
     <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">{subjectLabel(subject.name)}</h3><p className="text-xs text-slate-500">{count} wanafunzi wamesajiliwa kwenye somo hili</p></div><span className="text-xs font-semibold text-slate-600">{ids.length} walimu wamechaguliwa</span></div>
     {count===0?<p className="text-sm text-amber-700">Hakuna mwanafunzi aliyesajiliwa kwenye somo hili kwa sasa.</p>:list.length===0?<p className="text-sm text-amber-700">Hakuna mwalimu anayekidhi somo na kidato hiki. Somo litasubiri na litapangiwa mwalimu akipatikana.</p>:<div className="space-y-2">{list.map(t=>{
      const range=selected[t.id]
      const subjectRoster=studentsBySubject[subject.id]||[]
      const first=range?subjectRoster[range.start-1]?.student_number:''
      const last=range?subjectRoster[range.end-1]?.student_number:''
      return <div key={t.id} className="rounded-lg bg-slate-50 p-3">
       <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={!!range} onChange={()=>toggleTeacher(subject.id,t.id)}/>{t.full_name}</label>
       {range&&<div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="text-xs text-slate-600">Kuanzia namba<input type="number" min="1" max={count} value={range.start} onChange={e=>updateRange(subject.id,t.id,'start',Number(e.target.value))} className="mt-1 w-full rounded-lg border p-2"/></label>
        <label className="text-xs text-slate-600">Mpaka namba<input type="number" min="1" max={count} value={range.end} onChange={e=>updateRange(subject.id,t.id,'end',Number(e.target.value))} className="mt-1 w-full rounded-lg border p-2"/></label>
        <p className="col-span-2 self-end text-xs text-indigo-700 sm:pb-2">{first||'—'} hadi {last||'—'}</p>
       </div>}
      </div>
     })}</div>}
     {count>0&&ids.length===0&&<p className="mt-2 text-xs text-amber-700">Hakuna mwalimu aliyechaguliwa; mfumo utatafuta mwalimu anayekidhi masharti au utaacha ombi likisubiri.</p>}
    </article>
   })}</div>}
   <button disabled={busy||!formId||rosterLoading||!students.length} onClick={submit} className="mt-5 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?'Inatuma maombi…':'Tuma maombi kwa walimu'}</button>
  </section>
 </div></AppLayout>
}
