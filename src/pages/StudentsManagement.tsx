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
  const [activeService, setActiveService] = useState<'single'|'excel'|'roster'|'subjects'|'progression'|null>(null)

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
    <div className="mx-auto max-w-6xl space-y-5 px-1 sm:px-0">
      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-900 p-5 text-white shadow-sm sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-200">Secretary · Student registry</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Usimamizi wa Wanafunzi</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">Chagua huduma unayotaka kufanya. Kila huduma itafunguka kivyake ili kurahisisha kazi.</p>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-white/10 p-3"><p className="text-xs text-blue-100">Wanafunzi kwenye orodha</p><p className="mt-1 text-2xl font-bold">{students.length}</p></div>
          <div className="rounded-xl bg-white/10 p-3"><p className="text-xs text-blue-100">Masomo ya lazima</p><p className="mt-1 text-2xl font-bold">Kiotomatiki</p></div>
          <div className="col-span-2 rounded-xl bg-white/10 p-3 sm:col-span-1"><p className="text-xs text-blue-100">Mwaka unaosimamiwa</p><p className="mt-1 text-2xl font-bold">{academicYear}</p></div>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><b>Kuna tatizo:</b> {error}</div>}
      {message && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{message}</div>}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3"><h2 className="font-bold text-slate-900">Chagua kidato na mwaka</h2><p className="text-xs text-slate-500">Mipangilio hii itatumika kwenye huduma utakayochagua.</p></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">Kidato
            <select className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" value={formId} onChange={e=>setFormId(e.target.value)}>
              <option value="">Chagua kidato</option>{forms.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">Mwaka wa masomo
            <input className="mt-1.5 w-full rounded-xl border border-slate-300 p-3 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" value={academicYear} onChange={e=>setAcademicYear(e.target.value)} inputMode="numeric" maxLength={4}/>
          </label>
        </div>
      </section>

      <section>
        <div className="mb-3"><h2 className="text-lg font-bold text-slate-900">Huduma za usimamizi</h2><p className="text-sm text-slate-500">Bonyeza card moja kufungua huduma husika.</p></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button type="button" onClick={()=>setActiveService('single')} className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${activeService==='single'?'border-blue-500 bg-blue-50 ring-2 ring-blue-100':'border-slate-200 bg-white'}`}>
            <span className="text-2xl">👤</span><h3 className="mt-2 font-bold text-slate-900">Sajili mwanafunzi mmoja</h3><p className="mt-1 text-sm text-slate-500">Ingiza majina na jinsia ya mwanafunzi mmoja.</p><span className="mt-3 inline-block text-sm font-semibold text-blue-700">Fungua huduma →</span>
          </button>
          <button type="button" onClick={()=>setActiveService('excel')} className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${activeService==='excel'?'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100':'border-slate-200 bg-white'}`}>
            <span className="text-2xl">📄</span><h3 className="mt-2 font-bold text-slate-900">Sajili wanafunzi wengi</h3><p className="mt-1 text-sm text-slate-500">Ingiza orodha ya wanafunzi kwa kutumia Excel.</p><span className="mt-3 inline-block text-sm font-semibold text-emerald-700">Fungua huduma →</span>
          </button>
          <button type="button" onClick={()=>setActiveService('roster')} className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${activeService==='roster'?'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100':'border-slate-200 bg-white'}`}>
            <span className="text-2xl">📋</span><h3 className="mt-2 font-bold text-slate-900">Orodha ya wanafunzi</h3><p className="mt-1 text-sm text-slate-500">Angalia majina, namba, jinsia na idadi ya masomo.</p><span className="mt-3 inline-block text-sm font-semibold text-indigo-700">Fungua huduma →</span>
          </button>
          <button type="button" onClick={()=>setActiveService('subjects')} className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${activeService==='subjects'?'border-violet-500 bg-violet-50 ring-2 ring-violet-100':'border-slate-200 bg-white'}`}>
            <span className="text-2xl">📚</span><h3 className="mt-2 font-bold text-slate-900">Ongeza masomo ya ziada</h3><p className="mt-1 text-sm text-slate-500">Ongeza masomo ya kuchagua kwa wanafunzi waliopo kupitia Excel B.</p><span className="mt-3 inline-block text-sm font-semibold text-violet-700">Fungua huduma →</span>
          </button>
          <button type="button" onClick={()=>setActiveService('progression')} className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${activeService==='progression'?'border-amber-500 bg-amber-50 ring-2 ring-amber-100':'border-amber-200 bg-white'}`}>
            <span className="text-2xl">🎓</span><h3 className="mt-2 font-bold text-slate-900">Endeleza kidato kwa mwaka</h3><p className="mt-1 text-sm text-slate-500">Hamisha wanafunzi kwenda kidato kinachofuata.</p><span className="mt-3 inline-block text-sm font-semibold text-amber-700">Fungua huduma →</span>
          </button>
        </div>
      </section>

      {activeService && <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50 px-4 py-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Huduma iliyochaguliwa</p><p className="font-bold text-slate-900">{({single:'Sajili mwanafunzi mmoja',excel:'Sajili wanafunzi wengi kwa Excel',roster:'Orodha ya wanafunzi',subjects:'Ongeza masomo ya ziada',progression:'Uendelezaji wa kidato'})[activeService]}</p></div><button type="button" onClick={()=>setActiveService(null)} className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700">Funga huduma ✕</button></div>}
      {!activeService && <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center"><p className="text-3xl">☝️</p><p className="mt-2 font-semibold text-slate-800">Chagua huduma unayotaka kuanza nayo</p><p className="mt-1 text-sm text-slate-500">Sehemu za kazi zitaonekana baada ya kuchagua card hapo juu.</p></div>}

      {activeService==='single' && <section className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-4 font-bold text-slate-900">Sajili mwanafunzi mmoja</h2>
          <form onSubmit={addOne} className="rounded-xl border border-blue-100 bg-blue-50/40 p-4">
            <div className="mb-3 flex items-center gap-2"><span className="text-xl">👤</span><h3 className="font-bold text-slate-900">Ongeza mwanafunzi mmoja</h3></div>
            <label className="block text-sm font-medium text-slate-700">Majina matatu kamili
              <input required value={fullName} onChange={e=>setFullName(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3" placeholder="Mfano: Asha Juma Mushi"/>
            </label>
            <label className="mt-3 block text-sm font-medium text-slate-700">Jinsia
              <select value={sex} onChange={e=>setSex(e.target.value as 'F'|'M')} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3"><option value="F">Msichana</option><option value="M">Mvulana</option></select>
            </label>
            <details className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700">Masomo ya ziada (hiari)</summary>
              <p className="my-2 text-xs text-slate-500">Masomo ya lazima ya mtaala mpya huongezwa na mfumo moja kwa moja. Tumia hapa tu kwa masomo mengine ya mwanafunzi.</p>
              <div className="grid grid-cols-2 gap-2">{optionalSubjects.map(s=><label key={s.id} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={selectedSubjects.includes(s.id)} onChange={()=>toggleSubject(s.id)} className="mt-0.5"/><span>{s.name}</span></label>)}</div>
            </details>
            <button disabled={busy || !formId} className="mt-4 w-full rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white shadow-sm disabled:opacity-50">{busy?'Inahifadhi…':'Hifadhi mwanafunzi'}</button>
            {!formId && <p className="mt-2 text-xs text-amber-700">Chagua kidato kwanza ili kuendelea.</p>}
          </form>
      </section>}

      {activeService==='excel' && <section className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-4 font-bold text-slate-900">Sajili wanafunzi wengi kwa Excel</h2>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
            <div className="mb-3 flex items-center gap-2"><span className="text-xl">📄</span><h3 className="font-bold text-slate-900">Ingiza wanafunzi wengi kwa Excel</h3></div>
            <p className="text-sm leading-6 text-slate-600">Tumia njia hii ikiwa una orodha ya wanafunzi. Faili linahitaji safu mbili tu: <b>Jina</b> na <b>Jinsia</b>. Mfumo utapuuza safu nyingine.</p>
            <div className="mt-3 rounded-lg bg-white p-3 text-xs text-slate-600"><b>Muundo wa Excel:</b><p className="mt-1">Jina | Jinsia</p><p>Asha Juma Mushi | F</p><p>John Peter Mrema | M</p></div>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" onChange={e=>e.target.files?.[0]&&parseWorkbook(e.target.files[0])} className="mt-4 block w-full rounded-lg border border-slate-200 bg-white p-2 text-sm"/>
            {importRows.length>0 && <div className="mt-3 space-y-3"><p className="text-sm font-semibold text-emerald-800">{importRows.length} wamehakikiwa na wako tayari kuingizwa.</p><div className="max-h-52 overflow-auto rounded-lg border bg-white"><table className="w-full text-sm"><thead className="bg-slate-100"><tr><th className="p-2 text-left">Jina</th><th className="p-2">Jinsia</th></tr></thead><tbody>{importRows.slice(0,100).map((r,i)=><tr key={i} className="border-t"><td className="p-2">{r.full_name}</td><td className="p-2 text-center">{r.sex}</td></tr>)}</tbody></table></div><button disabled={busy||!formId} onClick={importExcel} className="w-full rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?'Inaingiza…':'Thibitisha na hifadhi orodha'}</button></div>}
            {!formId && <p className="mt-2 text-xs text-amber-700">Chagua kidato kwanza kabla ya kuingiza Excel.</p>}
          </div>
      </section>}

      {activeService==='roster' && "      <section className=\"rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5\">\n        <div className=\"mb-4 flex flex-wrap items-center justify-between gap-3\">\n          <div className=\"flex items-center gap-3\"><span className=\"flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-lg\">3</span><div><h2 className=\"font-bold text-slate-900\">Orodha ya wanafunzi</h2><p className=\"text-xs text-slate-500\">{forms.find(f=>f.id===formId)?.name || 'Chagua kidato'} · Mwaka {academicYear}</p></div></div>\n          <span className=\"rounded-full bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-800\">Jumla: {students.length}</span>\n        </div>\n        {!formId ? <p className=\"rounded-xl bg-amber-50 p-3 text-sm text-amber-800\">Chagua kidato na mwaka hapo juu ili kuona orodha.</p> : loading ? <p className=\"py-6 text-center text-sm text-slate-500\">Inapakia orodha…</p> : students.length===0 ? <p className=\"rounded-xl bg-slate-50 p-4 text-sm text-slate-500\">Hakuna wanafunzi wa {forms.find(f=>f.id===formId)?.name || 'kidato hiki'} kwa mwaka {academicYear}.</p> : <div className=\"overflow-x-auto rounded-xl border\"><table className=\"w-full text-sm\"><thead className=\"bg-slate-50\"><tr><th className=\"p-3 text-left\">Namba</th><th className=\"p-3 text-left\">Jina</th><th className=\"p-3 text-center\">Jinsia</th><th className=\"p-3 text-center\">Masomo</th></tr></thead><tbody>{students.map(s=><tr key={s.id} className=\"border-t hover:bg-slate-50\"><td className=\"whitespace-nowrap p-3 font-mono text-xs\">{s.student_number}</td><td className=\"min-w-44 p-3 font-medium\">{s.full_name}</td><td className=\"p-3 text-center\">{s.sex==='F'?'Msichana':'Mvulana'}</td><td className=\"p-3 text-center\"><span className=\"rounded-full bg-slate-100 px-3 py-1 font-semibold\">{s.subject_count}</span></td></tr>)}</tbody></table></div>}\n      </section>"}

      {activeService==='subjects' && "      <details className=\"rounded-2xl border border-slate-200 bg-white shadow-sm\">\n        <summary className=\"cursor-pointer list-none p-4 sm:p-5\"><div className=\"flex items-center justify-between gap-3\"><div><p className=\"text-xs font-semibold uppercase tracking-wider text-slate-500\">Mipangilio ya ziada</p><h2 className=\"mt-1 font-bold text-slate-900\">Kazi za ziada za usajili</h2><p className=\"mt-1 text-xs text-slate-500\">Fungua hapa kwa kazi ambazo hazitumiki kila siku.</p></div><span className=\"rounded-full bg-slate-100 px-3 py-2 text-sm\">Fungua +</span></div></summary>\n        <div className=\"space-y-4 border-t p-4 sm:p-5\">\n          <details className=\"rounded-xl border p-4\">\n            <summary className=\"cursor-pointer font-semibold text-slate-800\">Ongeza masomo kwa wanafunzi waliopo (Excel B)</summary>\n            <div className=\"mt-4 space-y-3\">\n              <p className=\"text-sm text-slate-600\">Hii haitengenezi wanafunzi wapya. Inalinganisha majina na orodha ya wanafunzi wa kidato na mwaka uliochagua.</p>\n              <div className=\"grid gap-3 sm:grid-cols-2\">\n                <label className=\"flex gap-2 rounded-xl border p-3 text-sm\"><input type=\"radio\" checked={subjectImportMode==='single'} onChange={()=>{setSubjectImportMode('single');setSubjectImportRows([])}}/><span><b>Somo moja</b><span className=\"block text-xs text-slate-500\">Kwa mfano Physics pekee.</span></span></label>\n                <label className=\"flex gap-2 rounded-xl border p-3 text-sm\"><input type=\"radio\" checked={subjectImportMode==='matrix'} onChange={()=>{setSubjectImportMode('matrix');setSubjectImportRows([])}}/><span><b>Jedwali la masomo</b><span className=\"block text-xs text-slate-500\">Faili moja lenye tiki za masomo.</span></span></label>\n              </div>\n              {subjectImportMode==='single'&&<label className=\"block text-sm font-medium\">Somo<select className=\"mt-1 w-full rounded-xl border p-3\" value={subjectImportId} onChange={e=>setSubjectImportId(e.target.value)}><option value=\"\">Chagua somo</option>{optionalSubjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}\n              <p className=\"rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600\">{subjectImportMode==='single'?'Excel iwe na Jina na Jinsia; wanafunzi wataongezewa somo ulilochagua.':'Excel iwe na Jina, Jinsia na safu za masomo. Weka ✓, X, 1 au Ndiyo kwenye masomo anayochagua. Safu tupu hazifuti uchaguzi wa awali.'}</p>\n              <input ref={subjectFileRef} type=\"file\" accept=\".xlsx,.xls\" onChange={e=>e.target.files?.[0]&&parseSubjectWorkbook(e.target.files[0])} className=\"block w-full text-sm\"/>\n              {subjectImportRows.length>0&&<div className=\"space-y-3\"><p className=\"text-sm font-semibold\">{subjectImportRows.length} wanafunzi wamefananishwa na orodha.</p><div className=\"max-h-52 overflow-auto rounded-lg border\"><table className=\"w-full text-sm\"><thead className=\"bg-slate-50\"><tr><th className=\"p-2 text-left\">Jina</th><th className=\"p-2\">Masomo</th></tr></thead><tbody>{subjectImportRows.slice(0,100).map((r,i)=><tr key={i} className=\"border-t\"><td className=\"p-2\">{r.full_name}</td><td className=\"p-2\">{r.subject_ids.map(id=>subjects.find(s=>s.id===id)?.name).filter(Boolean).join(', ')}</td></tr>)}</tbody></table></div><button disabled={busy||!formId} onClick={importSubjectRows} className=\"w-full rounded-xl bg-indigo-700 px-5 py-3 font-semibold text-white disabled:opacity-50\">{busy?'Inahifadhi…':'Thibitisha na hifadhi masomo'}</button></div>}\n              <p className=\"text-xs text-amber-700\">Masomo mapya yanawekwa Pending Approval. Miunganisho iliyopo haifutwi.</p>\n            </div>\n          </details>\n\n          <details className=\"rounded-xl border border-amber-200 bg-amber-50/40 p-4\">\n            <summary className=\"cursor-pointer font-semibold text-slate-800\">Uendelezaji wa kidato kwenda mwaka unaofuata</summary>\n            <div className=\"mt-3 space-y-3\"><p className=\"text-sm leading-6 text-slate-600\">Hii ni kazi ya kila mwaka, si ya usajili wa kawaida. Mfumo huhamisha Form 1→2, Form 2→3 na Form 3→4, huhifadhi historia na masomo ya miaka iliyopita, na kuweka Form Four kuwa inactive.</p><p className=\"text-xs font-semibold text-amber-800\">Tahadhari: hatua hii inahusu wanafunzi wote hai wa mwaka uliochaguliwa.</p><button type=\"button\" onClick={advanceAcademicYear} disabled={progressionBusy || loading} className=\"w-full rounded-xl bg-amber-700 px-5 py-3 font-semibold text-white disabled:opacity-50\">{progressionBusy ? \"Inaendeleza wanafunzi…\" : \"Endeleza \" + academicYear + \" kwenda \" + (Number(academicYear)+1)}</button></div>\n          </details>\n        </div>\n      </details>"}
    </div>
  </AppLayout>
}