import { useEffect, useMemo, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

type Profile = { id: string; full_name: string; role: string | null; subject: string | null; forms: string[] | null }
type FormRow = { id: string; name: string }

export default function TeacherAssignments() {
  const [profiles,setProfiles]=useState<Profile[]>([])
  const [forms,setForms]=useState<FormRow[]>([])
  const [teacherId,setTeacherId]=useState('')
  const [selectedForms,setSelectedForms]=useState<string[]>([])
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const teacher=profiles.find(p=>p.id===teacherId)
  const subjects=useMemo(()=>teacher?.subject||'—',[teacher])
  async function load(){
    setLoading(true)
    const [p,f]=await Promise.all([
      supabase.from('profiles').select('id,full_name,role,subject,forms').order('full_name'),
      supabase.from('forms').select('id,name').order('name'),
    ])
    if(p.error)setError(p.error.message);else setProfiles((p.data||[]).filter(x=>['mwalimu','teacher','mkuu wa shule'].some(role=>String(x.role||'').trim().toLowerCase().includes(role))))
    if(f.error)setError(f.error.message);else setForms(f.data||[])
    setLoading(false)
  }
  useEffect(()=>{void load()},[])
  useEffect(()=>{setSelectedForms(teacher?.forms||[])},[teacherId,profiles])
  function toggle(id:string){setSelectedForms(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id])}
  async function save(){
    if(!teacher)return
    setSaving(true);setError('');setNotice('')
    const {data:sessionToken}= {data: window.localStorage.getItem('mwiseco_admin_session')}
    const {data,error:e}=await supabase.functions.invoke('mwiseco-admin-api',{body:{action:'save_teacher_forms',token:sessionToken,teacher_id:teacher.id,forms:selectedForms}})
    if(e)setError(e.message)
    else if(data?.error)setError(data.error)
    else {setNotice('Vidato vya '+teacher.full_name+' vimehifadhiwa. Masomo yanaendelea kusomwa kutoka profiles.subject.');await load()}
    setSaving(false)
  }
  return <AppLayout><div className="mx-auto max-w-4xl space-y-5">
    <header className="rounded-2xl bg-slate-900 p-6 text-white"><p className="text-xs uppercase tracking-widest text-blue-200">Teacher Assignment</p><h1 className="mt-2 text-2xl font-bold">Walimu na Vidato</h1><p className="mt-1 text-sm text-blue-100">Masomo yanatoka moja kwa moja kwenye profiles.subject; hapa unaongeza vidato tu.</p></header>
    {error&&<p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice&&<p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-4">
      <label className="block text-sm font-semibold">Chagua mwalimu<select className="mt-1 w-full rounded-lg border p-3" value={teacherId} onChange={e=>setTeacherId(e.target.value)}><option value="">Chagua mwalimu</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
      {teacher&&<><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Masomo yanayotoka profiles.subject</p><p className="font-semibold">{subjects}</p></div><div><h2 className="mb-2 font-semibold">Vidato anavyofundisha</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{forms.map(f=><label key={f.id} className="flex items-center gap-2 rounded-lg border p-3 text-sm"><input type="checkbox" checked={selectedForms.includes(f.name)} onChange={()=>toggle(f.name)}/>{f.name}</label>)}</div></div><button disabled={saving} onClick={save} className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{saving?'Inahifadhi…':'Hifadhi vidato'}</button></>}
      {loading&&<p className="text-sm text-slate-500">Inapakia walimu…</p>}
    </section>
  </div></AppLayout>
}
