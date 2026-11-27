import { useEffect, useMemo, useRef, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'
import * as XLSX from 'xlsx'

type FormRow = { id: string; name: string }
type SubjectRow = { id: string; name: string }
type StudentRow = { id: string; student_number: string; full_name: string; sex: 'F' | 'M'; form_id: string; academic_year: string }
type ImportRow = { full_name: string; sex: 'F' | 'M'; subjects: string[] }

const yearNow = String(new Date().getFullYear())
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
  const [forms, setForms] = useState<FormRow[]>([])
  const [subjects, setSubjects] = useState<SubjectRow[]>([])
  const [students, setStudents] = useState<StudentRow[]>([])
  const [formId, setFormId] = useState('')
  const [academicYear, setAcademicYear] = useState(yearNow)
  const [fullName, setFullName] = useState('')
  const [sex, setSex] = useState<'F' | 'M'>('F')
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([])
  const [importRows, setImportRows] = useState<ImportRow[]>([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    const [f, s, st] = await Promise.all([
      supabase.from('forms').select('id,name').order('name'),
      supabase.from('subjects').select('id,name').order('name'),
      supabase.from('students').select('id,student_number,full_name,sex,form_id,academic_year').eq('academic_year', academicYear).order('student_number'),
    ])
    if (f.error) setError(f.error.message); else setForms(f.data || [])
    if (s.error) setError(s.error.message); else setSubjects(s.data || [])
    if (st.error) setError(st.error.message); else setStudents(st.data || [])
    setLoading(false)
  }

  useEffect(() => { void load() }, [academicYear])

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
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">Orodha ya Wanafunzi</h2><span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800">{students.length}</span></div>
        {loading ? <p className="text-sm text-slate-500">Inapakia…</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50"><tr><th className="p-3 text-left">Namba</th><th className="p-3 text-left">Jina</th><th className="p-3">Jinsia</th><th className="p-3">Kidato</th></tr></thead><tbody>{students.map(s=><tr key={s.id} className="border-t"><td className="p-3 font-mono">{s.student_number}</td><td className="p-3">{s.full_name}</td><td className="p-3 text-center">{s.sex==='F'?'Msichana':'Mvulana'}</td><td className="p-3 text-center">{forms.find(f=>f.id===s.form_id)?.name||'—'}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  </AppLayout>
}
