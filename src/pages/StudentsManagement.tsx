import { useEffect, useMemo, useRef, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'
import * as XLSX from 'xlsx'

type FormRow = { id: string; name: string }
type SubjectRow = { id: string; name: string }
type StudentRow = { id: string; student_number: string; full_name: string; sex: 'F' | 'M'; form_id: string; academic_year: string; subject_count: number }
type ImportRow = { full_name: string; sex: 'F' | 'M'; subjects: string[] }
type SubjectImportRow = { full_name:string; sex:'F'|'M'; student_id:string; subject_ids:string[] }

const yearNow = String(Math.max(new Date().getFullYear(), 2027))
const norm = (value: unknown) => String(value ?? '').trim()
const key = (value: unknown) => norm(value).toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[._-]/g, ' ').replace(/\s+/g, ' ').trim()

function parseSex(value: unknown): 'F' | 'M' | null {
  const v = key(value)
  if (['f', 'female', 'girl', 'msichana', 'ke'].includes(v)) return 'F'
  if (['m', 'male', 'boy', 'mvulana', 'me'].includes(v)) return 'M'
  return null
}

export default function StudentsManagement() {
  const fileRef = useRef<HTMLInputElement>(null)
  const subjectFileRef = useRef<HTMLInputElement>(null)
  const [forms, setForms] = useState<FormRow[]>([])
  const [subjects, setSubjects] = useState<SubjectRow[]>([])
  const [students, setStudents] = useState<StudentRow[]>([])
  const [formId, setFormId] = useState('')
  const [academicYear, setAcademicYear] = useState(yearNow)
  const [fullName, setFullName] = useState('')
  const [sex, setSex] = useState<'F' | 'M'>('F')
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([])
  const [importRows, setImportRows] = useState<ImportRow[]>([])
  const [subjectImportMode,setSubjectImportMode]=useState<'single'|'matrix'>('single')
  const [subjectImportId,setSubjectImportId]=useState('')
  const [subjectImportRows,setSubjectImportRows]=useState<SubjectImportRow[]>([])
  const [busy, setBusy] = useState(false)
  const [progressionBusy, setProgressionBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    const [f, s] = await Promise.all([
      supabase.from('forms').select('id,name').order('name'),
      supabase.from('subjects').select('id,name').order('name'),
    ])
    if (f.error) setError(f.error.message); else setForms(f.data || [])
    if (s.error) setError(s.error.message); else setSubjects(s.data || [])
    if (!formId) {
      setStudents([])
      setLoading(false)
      return
    }
    const st = await supabase.from('students')
      .select('id,student_number,full_name,sex,form_id,academic_year')
      .eq('academic_year', academicYear)
      .eq('form_id', formId)
      .order('student_number', { ascending: true })
    if (st.error) {
      setError(st.error.message)
      setStudents([])
      setLoading(false)
      return
    }
    const studentRows = st.data || []
    const ids = studentRows.map(row => row.id)
    let counts = new Map<string, number>()
    if (ids.length) {
      const registrations = await supabase.from('student_subjects')
        .select('student_id')
        .eq('academic_year', academicYear)
        .in('student_id', ids)
      if (registrations.error) setError(registrations.error.message)
      else {
        counts = new Map<string, number>()
        for (const row of registrations.data || []) counts.set(row.student_id, (counts.get(row.student_id) || 0) + 1)
      }
    }
    setStudents(studentRows.map(row => ({ ...row, subject_count: counts.get(row.id) || 0 })))
    setLoading(false)
  }

  useEffect(() => { void load() }, [academicYear, formId])

  const subjectMap = useMemo(() => new Map<string, string>(subjects.map(s => [key(s.name), s.id] as [string, string])), [subjects])
  
  function toggleSubject(id: string) {
    setSelectedSubjects(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id])
  }

  function parseWorkbook(file: File) {
    setError(''); setMessage('')
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const workbook = XLSX.read(reader.result, { type: 'array' })
        const sheet = workbook.Sheets[workbook.SheetNames[0]]
        if (!sheet) throw new Error('Excel haina worksheet yenye taarifa.')
        const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
        const nameHeaders = ['jina', 'majina', 'majina kamili', 'jina kamili', 'jina la mwanafunzi', 'majina ya mwanafunzi', 'full name', 'fullname', 'student name', 'name']
        const sexHeaders = ['jinsia', 'jinsia ya mwanafunzi', 'sex', 'gender']
        const subjectHeaders = ['masomo', 'subjects', 'subject']
        const findValue = (row: Record<string, unknown>, aliases: string[]) => Object.entries(row).find(([header]) => aliases.includes(key(header)))?.[1]
        const parsed: ImportRow[] = []
        const invalidRows: number[] = []
        raw.forEach((row, index) => {
          const name = norm(findValue(row, nameHeaders)).replace(/\s+/g, ' ')
          const gender = parseSex(findValue(row, sexHeaders))
          const subjectText = norm(findValue(row, subjectHeaders))
          const list = subjectText ? subjectText.split(/[,;|]/).map(key).filter(Boolean) : []
          if (!name && !norm(findValue(row, sexHeaders))) return
          if (!name || !gender) { invalidRows.push(index + 2); return }
          parsed.push({ full_name: name, sex: gender, subjects: list })
        })
        if (invalidRows.length) {
          setImportRows([])
          setError('Safu ya Jina au Jinsia haijakamilika kwenye mistari: ' + invalidRows.slice(0, 12).join(', ') + (invalidRows.length > 12 ? '…' : '') + '. Hakikisha Excel ina vichwa Jina na Jinsia.')
          return
        }
        if (!parsed.length) { setImportRows([]); setError('Hakuna wanafunzi waliotambulika. Excel lazima iwe na safu za Jina na Jinsia.'); return }
        setImportRows(parsed)
      } catch (e) { setImportRows([]); setError(e instanceof Error ? e.message : 'Imeshindikana kusoma Excel. Hakikisha ni .xlsx au .xls.') }
    }
    reader.onerror = () => setError('Imeshindikana kusoma faili la Excel.')
    reader.readAsArrayBuffer(file)
  }


  const optionalSubjectNames=['Literature in English','Elimu ya Dini ya Kiislamu','Fasihi ya Kiswahili','Biology','Physics','Chemistry','Computer Science']
  const optionalSubjects=subjects.filter(s=>optionalSubjectNames.some(n=>key(n)===key(s.name)))
  const ticked=(v:unknown)=>['✓','✔','☑','x','yes','y','1','true','ndio','ndiyo','selected','tick'].includes(norm(v).toLowerCase())

  function parseSubjectWorkbook(file:File){
    setError('');setMessage('');setSubjectImportRows([])
    if(!formId){setError('Chagua kidato kabla ya kupakia Excel B.');return}
    if(subjectImportMode==='single'&&!subjectImportId){setError('Chagua somo kwanza.');return}
    const reader=new FileReader()
    reader.onload=()=>{
      try{
        const wb=XLSX.read(reader.result,{type:'array'}), sheet=wb.Sheets[wb.SheetNames[0]]
        if(!sheet)throw new Error('Excel haina worksheet.')
        const raw=XLSX.utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:''})
        const names=['jina','majina','majina kamili','jina kamili','jina la mwanafunzi','majina ya mwanafunzi','full name','fullname','student name','name']
        const sexes=['jinsia','jinsia ya mwanafunzi','sex','gender']
        const val=(row:Record<string,unknown>,aliases:string[])=>Object.entries(row).find(([h])=>aliases.includes(key(h)))?.[1]
        const columns=Object.keys(raw[0]||{}).filter(h=>optionalSubjects.some(s=>key(s.name)===key(h)))
        if(subjectImportMode==='matrix'&&!columns.length)throw new Error('Excel lazima iwe na safu za masomo kati ya masomo saba ya kuchagua.')
        const rows:{full_name:string;sex:'F'|'M';subject_ids:string[]}[]=[]
        const invalid:number[]=[]
        raw.forEach((row,i)=>{
          const full_name=norm(val(row,names)).replace(/\s+/g,' '), sex=parseSex(val(row,sexes))
          if(!full_name&&!norm(val(row,sexes)))return
          if(!full_name||!sex){invalid.push(i+2);return}
          const ids=subjectImportMode==='single'?[subjectImportId]:optionalSubjects.filter(s=>ticked(Object.entries(row).find(([h])=>key(h)===key(s.name))?.[1])).map(s=>s.id)
          rows.push({full_name,sex,subject_ids:[...new Set(ids)]})
        })
        if(invalid.length)throw new Error('Jina au jinsia haijakamilika kwenye mistari: '+invalid.slice(0,10).join(', '))
        if(!rows.length)throw new Error('Hakuna wanafunzi waliopatikana.')
        const matched:SubjectImportRow[]=[],missing:string[]=[],ambiguous:string[]=[]
        rows.forEach(row=>{
          const found=students.filter(s=>key(s.full_name)===key(row.full_name)&&s.sex===row.sex&&s.form_id===formId&&s.academic_year===academicYear)
          if(!found.length)missing.push(row.full_name)
          else if(found.length>1)ambiguous.push(row.full_name)
          else if(row.subject_ids.length)matched.push({...row,student_id:found[0].id})
        })
        if(missing.length)throw new Error('Hawajapatikana kwenye Excel A: '+missing.slice(0,8).join(', '))
        if(ambiguous.length)throw new Error('Majina yanajirudia, hivyo hayawezi kulinganishwa kwa uhakika: '+ambiguous.slice(0,8).join(', '))
        if(!matched.length)throw new Error('Hakuna masomo yaliyowekwa. Weka tiki angalau somo moja.')
        setSubjectImportRows(matched)
      }catch(e){setSubjectImportRows([]);setError(e instanceof Error?e.message:'Imeshindikana kusoma Excel B.')}
    }
    reader.onerror=()=>setError('Imeshindikana kusoma faili.')
    reader.readAsArrayBuffer(file)
  }

  async function importSubjectRows(){
    setBusy(true);setError('');setMessage('')
    try{
      if(!subjectImportRows.length)throw new Error('Pakia Excel B kwanza.')
      const batch=await supabase.from('student_import_batches').insert({file_name:subjectImportMode==='single'?'Excel B - Somo moja':'Excel B - Jedwali la masomo',academic_year:academicYear,total_rows:subjectImportRows.length,status:'processing'}).select('id').single()
      if(batch.error)throw batch.error
      const links=subjectImportRows.flatMap(r=>r.subject_ids.map(subject_id=>({student_id:r.student_id,subject_id,academic_year:academicYear,approval_status:'pending',import_batch_id:batch.data.id})))
      if(!links.length)throw new Error('Hakuna miunganisho ya somo ya kuhifadhi.')
      const saved=await supabase.from('student_subjects').upsert(links,{onConflict:'student_id,subject_id,academic_year',ignoreDuplicates:true})
      if(saved.error)throw saved.error
      const count=await supabase.from('student_subjects').select('id',{count:'exact',head:true}).eq('import_batch_id',batch.data.id)
      if(count.error)throw count.error
      const imported=count.count||0
      const update=await supabase.from('student_import_batches').update({imported_rows:imported,skipped_rows:links.length-imported,status:'completed'}).eq('id',batch.data.id)
      if(update.error)throw update.error
      setSubjectImportRows([]);if(subjectFileRef.current)subjectFileRef.current.value=''
      setMessage(`Excel B imehifadhiwa: miunganisho mipya ${imported} iko Pending Approval; ${links.length-imported} ilikuwa tayari ipo na imerukwa.`)
    }catch(e){setError(e instanceof Error?e.message:'Imeshindikana kuhifadhi masomo.')}
    finally{setBusy(false)}
  }

  async function saveRows(rows: ImportRow[]) {
    if (!formId) throw new Error('Chagua kidato kwanza.')
    if (!rows.length) throw new Error('Hakuna wanafunzi wa kuhifadhi.')
    const unknownSubjects = [...new Set(rows.flatMap(row => row.subjects).map(key).filter(subject => !subjectMap.has(subject)))]
    if (unknownSubjects.length) throw new Error('Masomo haya hayapo kwenye jedwali la Subjects: ' + unknownSubjects.join(', '))
    const sorted = [...rows].sort((a, b) => (a.sex === b.sex ? a.full_name.localeCompare(b.full_name, 'en', { sensitivity: 'base' }) : a.sex === 'F' ? -1 : 1))
    const batchResult = await supabase.from('student_import_batches').insert({
      file_name: 'Secretary student entry',
      academic_year: academicYear,
      total_rows: sorted.length,
      status: 'processing',
    }).select('id').single()
    if (batchResult.error) throw batchResult.error
    const batchId = batchResult.data.id
    let inserted = 0
    try {
      for (const row of sorted) {
        const existing = await supabase.from('students').select('id').eq('form_id', formId).eq('academic_year', academicYear).ilike('full_name', row.full_name).limit(1)
        if (existing.error) throw existing.error
        if (existing.data?.length) continue
        const student = await supabase.from('students').insert({
          full_name: row.full_name,
          sex: row.sex,
          form_id: formId,
          academic_year: academicYear,
          import_batch_id: batchId,
        }).select('id').single()
        if (student.error) throw student.error
        const ids = (row.subjects || []).map(s => subjectMap.get(s)).filter((id): id is string => Boolean(id))
        if (ids.length) {
          const linked = await supabase.from('student_subjects').insert(ids.map(subject_id => ({
            student_id: student.data.id, subject_id, academic_year: academicYear,
          })))
          if (linked.error) throw linked.error
        }
        inserted++
      }
      const updated = await supabase.from('student_import_batches').update({
        imported_rows: inserted, skipped_rows: sorted.length - inserted, status: 'completed',
      }).eq('id', batchId)
      if (updated.error) throw updated.error
    } catch (e) {
      await supabase.from('student_import_batches').update({ imported_rows: inserted, skipped_rows: sorted.length - inserted, status: 'failed' }).eq('id', batchId)
      throw e
    }
    await load()
    setImportRows([])
    setFullName('')
    setSelectedSubjects([])
    if (fileRef.current) fileRef.current.value = ''
    setMessage(`Wanafunzi ${inserted} wamehifadhiwa. Namba za usajili zimetengenezwa moja kwa moja na mfumo kwa kidato na mwaka wa masomo.`)
  }

  async function advanceAcademicYear() {
    const fromYear = Number(academicYear)
    if (!Number.isInteger(fromYear) || fromYear < 2000 || fromYear > 9998) {
      setError('Weka mwaka sahihi wa masomo kwanza.')
      return
    }
    const toYear = fromYear + 1
    const confirmed = window.confirm('Una uhakika unataka kuendeleza wanafunzi wote hai wa mwaka ' + fromYear + ' kwenda ' + toYear + '? Form 1→2, Form 2→3, Form 3→4; Form 4 watahitimu na kuwa inactive. Masomo ya mwaka uliopita na historia vitahifadhiwa.')
    if (!confirmed) return
    setProgressionBusy(true); setError(''); setMessage('')
    try {
      const result = await supabase.rpc('advance_students_academic_year', { p_from_year: fromYear, p_to_year: toYear })
      if (result.error) throw result.error
      const data = result.data as { promoted_students?: number; graduated_students?: number; copied_subject_registrations?: number }
      setAcademicYear(String(toYear))
      setMessage('Mwaka ' + fromYear + ' umeendelezwa kwenda ' + toYear + '. Wanafunzi waliohamia kidato kinachofuata: ' + (data.promoted_students ?? 0) + '; waliohitimu Form Four: ' + (data.graduated_students ?? 0) + '; usajili wa masomo ulionakiliwa kwa mwaka mpya: ' + (data.copied_subject_registrations ?? 0) + '. Historia ya mwaka uliopita imehifadhiwa.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Imeshindikana kuendeleza wanafunzi.') }
    finally { setProgressionBusy(false) }
  }

  async function addOne(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      const names = fullName.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean)
      if (names.length !== 3) throw new Error('Andika majina matatu kamili ya mwanafunzi (mfano: Asha Juma Mushi).')
      await saveRows([{ full_name: names.join(' '), sex, subjects: selectedSubjects.map(id => subjects.find(s => s.id === id)?.name || '').filter(Boolean) }])
    } catch (e) { setError(e instanceof Error ? e.message : 'Imeshindikana kuhifadhi mwanafunzi.') }
    finally { setBusy(false) }
  }

  async function importExcel() {
    setBusy(true); setError(''); setMessage('')
    try { await saveRows(importRows) }
    catch (e) { setError(e instanceof Error ? e.message : 'Excel import imeshindikana.') }
    finally { setBusy(false) }
  }

  return <AppLayout>
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="rounded-2xl bg-gradient-to-r from-slate-900 to-blue-900 p-6 text-white">
        <p className="text-xs uppercase tracking-widest text-blue-200">Student Registry</p>
        <h1 className="mt-2 text-2xl font-bold">Usimamizi wa Wanafunzi</h1>
        <p className="mt-1 text-sm text-blue-100">Ingiza wanafunzi mmoja mmoja kwa majina matatu au pakia Excel yenye majina na jinsia.</p>
      </header>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
      <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-4">
        <h2 className="text-lg font-bold">Mipangilio ya Orodha</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Kidato
            <select className="mt-1 w-full rounded-lg border p-3" value={formId} onChange={e=>setFormId(e.target.value)}>
              <option value="">Chagua kidato</option>{forms.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">Mwaka wa masomo
            <input className="mt-1 w-full rounded-lg border p-3" value={academicYear} onChange={e=>setAcademicYear(e.target.value)} inputMode="numeric" maxLength={4}/>
          </label>
        </div>
      </section>
      <section className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm space-y-3">
        <div><h2 className="text-lg font-bold">Uendelezaji wa Kidato kwa Mwaka</h2><p className="text-sm text-slate-600">Chagua mwaka wa sasa kisha endeleza kundi lote mara moja. Mfumo utahamisha Form 1→2, Form 2→3 na Form 3→4, huku ukihifadhi historia na masomo ya miaka iliyopita.</p></div>
        <button type="button" onClick={advanceAcademicYear} disabled={progressionBusy || loading} className="rounded-xl bg-indigo-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{progressionBusy ? "Inaendeleza wanafunzi…" : "Endeleza wanafunzi wa " + academicYear + " kwenda " + (Number(academicYear)+1)}</button>
        <p className="text-xs text-amber-700">Hatua hii inahusu wanafunzi wote hai wa mwaka uliochaguliwa. Hakikisha umechagua mwaka sahihi kabla ya kuthibitisha.</p>
      </section>
      <section className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={addOne} className="rounded-2xl border bg-white p-5 shadow-sm space-y-3">
          <h2 className="text-lg font-bold">Ongeza Mwanafunzi Mmoja</h2>
          <label className="block text-sm font-medium">Majina matatu
            <input required value={fullName} onChange={e=>setFullName(e.target.value)} className="mt-1 w-full rounded-lg border p-3" placeholder="Asha Juma Mushi"/>
          </label>
          <label className="block text-sm font-medium">Jinsia
            <select value={sex} onChange={e=>setSex(e.target.value as 'F'|'M')} className="mt-1 w-full rounded-lg border p-3"><option value="F">Msichana</option><option value="M">Mvulana</option></select>
          </label>
          <div><p className="mb-2 text-sm font-medium">Masomo anayosomea (si lazima)</p><div className="grid grid-cols-2 gap-2">{subjects.map(s=><label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selectedSubjects.includes(s.id)} onChange={()=>toggleSubject(s.id)}/>{s.name}</label>)}</div></div>
          <button disabled={busy || !formId} className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?'Inahifadhi…':'Hifadhi mwanafunzi'}</button>
        </form>
        <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-3">
          <h2 className="text-lg font-bold">Pakia Orodha ya Excel</h2>
          <p className="text-sm text-slate-600">Safu zinazohitajika ni <b>Jina</b> na <b>Jinsia</b> pekee. Excel inaweza kuwa na safu nyingine kama namba, tarehe au taarifa za ziada; mfumo utachukua majina na jinsia na kupuuza nyingine. Masomo ni hiari.</p>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" onChange={e=>e.target.files?.[0]&&parseWorkbook(e.target.files[0])} className="block w-full text-sm"/>
          {importRows.length>0 && <><p className="text-sm font-semibold">{importRows.length} wanafunzi tayari kwa kuingizwa</p><div className="max-h-64 overflow-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Jina</th><th className="p-2">Jinsia</th><th className="p-2 text-left">Masomo</th></tr></thead><tbody>{importRows.slice(0,100).map((r,i)=><tr key={i} className="border-t"><td className="p-2">{r.full_name}</td><td className="p-2 text-center">{r.sex}</td><td className="p-2">{r.subjects.join(', ')}</td></tr>)}</tbody></table></div><button disabled={busy||!formId} onClick={importExcel} className="rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?'Inaingiza…':'Thibitisha na hifadhi Excel'}</button></>}
        </section>
      </section>

      <section className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm space-y-4">
        <div><p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">Excel B · Uchaguzi wa Masomo</p><h2 className="mt-1 text-lg font-bold">Pakia masomo ya wanafunzi waliosajiliwa</h2><p className="text-sm text-slate-600">Hii haitengenezi wanafunzi wapya; inalinganisha na Excel A kwa jina, jinsia, kidato na mwaka.</p></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex gap-2 rounded-xl border p-3 text-sm"><input type="radio" checked={subjectImportMode==='single'} onChange={()=>{setSubjectImportMode('single');setSubjectImportRows([])}}/><span><b>Aina 1: Somo moja</b><span className="block text-slate-500">Faili la wanafunzi wa Physics pekee, au somo jingine moja.</span></span></label>
          <label className="flex gap-2 rounded-xl border p-3 text-sm"><input type="radio" checked={subjectImportMode==='matrix'} onChange={()=>{setSubjectImportMode('matrix');setSubjectImportRows([])}}/><span><b>Aina 2: Jedwali la masomo</b><span className="block text-slate-500">Faili moja lenye tiki za masomo kwa kila mwanafunzi.</span></span></label>
        </div>
        {subjectImportMode==='single'&&<label className="block text-sm font-medium">Somo<select className="mt-1 w-full rounded-lg border p-3" value={subjectImportId} onChange={e=>setSubjectImportId(e.target.value)}><option value="">Chagua somo</option>{optionalSubjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{subjectImportMode==='single'?'Excel iwe na Jina na Jinsia tu; wanafunzi wote kwenye faili wataongezewa somo ulilochagua.':'Excel iwe na Jina, Jinsia na safu za masomo. Weka ✓, X, 1 au Ndiyo kwenye masomo anayochagua mwanafunzi. Safu tupu hazifuti uchaguzi wa awali.'}</p>
        <input ref={subjectFileRef} type="file" accept=".xlsx,.xls" onChange={e=>e.target.files?.[0]&&parseSubjectWorkbook(e.target.files[0])} className="block w-full text-sm"/>
        {subjectImportRows.length>0&&<div className="space-y-3"><p className="text-sm font-semibold">{subjectImportRows.length} wanafunzi wamefananishwa na Excel A</p><div className="max-h-64 overflow-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Jina</th><th className="p-2">Jinsia</th><th className="p-2 text-left">Masomo</th></tr></thead><tbody>{subjectImportRows.slice(0,100).map((r,i)=><tr key={i} className="border-t"><td className="p-2">{r.full_name}</td><td className="p-2 text-center">{r.sex}</td><td className="p-2">{r.subject_ids.map(id=>subjects.find(s=>s.id===id)?.name).filter(Boolean).join(', ')}</td></tr>)}</tbody></table></div><button disabled={busy||!formId} onClick={importSubjectRows} className="rounded-xl bg-indigo-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?'Inahifadhi…':'Thibitisha na hifadhi Excel B'}</button></div>}
        <p className="text-xs text-amber-700">Masomo mapya yanawekwa Pending Approval. Miunganisho iliyopo haifutwi wala kubadilishwa.</p>
      </section>
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="text-lg font-bold">Orodha ya Wanafunzi</h2><p className="text-sm text-slate-600">{forms.find(f=>f.id===formId)?.name || 'Chagua kidato'} · Mwaka {academicYear}</p></div>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800">Jumla: {students.length}</span>
        </div>
        {!formId ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Chagua kidato na mwaka wa masomo hapo juu ili kuona orodha ya wanafunzi.</p> : loading ? <p className="text-sm text-slate-500">Inapakia…</p> : students.length===0 ? <p className="text-sm text-slate-500">Hakuna wanafunzi wa {forms.find(f=>f.id===formId)?.name || 'kidato hiki'} kwa mwaka {academicYear}.</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50"><tr><th className="p-3 text-left">Namba</th><th className="p-3 text-left">Jina</th><th className="p-3 text-center">Jinsia</th><th className="p-3 text-center">Idadi ya Masomo</th></tr></thead><tbody>{students.map(s=><tr key={s.id} className="border-t"><td className="p-3 font-mono">{s.student_number}</td><td className="p-3">{s.full_name}</td><td className="p-3 text-center">{s.sex==='F'?'Msichana':'Mvulana'}</td><td className="p-3 text-center font-semibold">{s.subject_count}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  </AppLayout>
}
