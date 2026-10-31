import { useEffect, useMemo, useState } from 'react'
import AppLayout from '../../components/layout/AppLayout'
import { supabase } from '../../lib/supabase'

type Student = {
  id: string
  student_number: string
  student_name: string
  form: string
  exam_type: string
  year: string
  sex: string
  points: string
  division: string
  subjects: Record<string, unknown> | null
}
const FORMS = ['Form 1', 'Form 2', 'Form 3', 'Form 4']
const EXAMS = ['Midterm', 'Terminal', 'Midannual', 'Annual', 'Other']
const clean = (v: unknown) => String(v ?? '').trim()
const gradeInfo = (grade: string) => {
  const g = grade.toUpperCase()
  if (g === 'A') return 'Vizuri sana'
  if (g === 'B') return 'Vizuri'
  if (g === 'C') return 'Wastani'
  if (g === 'D') return 'Dhaifu'
  return g === 'F' ? 'Mbaya' : ''
}
const markGrade = (value: unknown) => {
  const raw = clean(value)
  const match = raw.match(/^([^|]+)(?:\\s*\\|\\s*(.*))?$/)
  return { grade: clean(match?.[1]), marks: clean(match?.[2]) }
}

export default function ReportsPage() {
  const [warning, setWarning] = useState(true)
  const [form, setForm] = useState('')
  const [exam, setExam] = useState('')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [students, setStudents] = useState<Student[]>([])
  const [selected, setSelected] = useState<Student | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [years, setYears] = useState<string[]>([])
  const [schoolName, setSchoolName] = useState('MWISHO WA SHAMBA SECONDARY SCHOOL')

  useEffect(() => {
    let active = true
    const load = async () => {
      const { data, error } = await supabase.from('settings').select('*').limit(1).maybeSingle()
      if (active && !error && data) {
        const name = clean((data as Record<string, unknown>).school_name)
        if (name) setSchoolName(name)
      }
    }
    void load()
    return () => { active = false }
  }, [])

  const loadStudents = async () => {
    if (!form) return
    setLoading(true); setError(''); setSelected(null)
    const { data, error } = await supabase.from('results_school')
      .select('id,student_number,student_name,form,exam_type,year,sex,points,division,subjects')
      .eq('form', form).order('student_name', { ascending: true }).limit(10000)
    if (error) { setError(error.message); setStudents([]); setLoading(false); return }
    const all = (data || []) as Student[]
    const unique = new Map<string, Student>()
    all.forEach(s => {
      const key = clean(s.student_number).toUpperCase()
      if (!key) return
      const prev = unique.get(key)
      if (!prev || Number(s.year) > Number(prev.year)) unique.set(key, s)
    })
    const list = Array.from(unique.values()).sort((a,b) => a.student_name.localeCompare(b.student_name))
    setStudents(list)
    const ys = Array.from(new Set(all.map(s => clean(s.year)).filter(Boolean))).sort((a,b) => b.localeCompare(a))
    setYears(ys)
    if (ys.length && !ys.includes(year)) setYear(ys[0])
    setLoading(false)
  }

  const report = async (student: Student) => {
    setLoading(true); setError('')
    const targetType = `${form} - ${exam}`
    const { data, error } = await supabase.from('results_school').select('*')
      .eq('form', form).eq('exam_type', targetType).eq('year', year)
      .eq('student_number', student.student_number).maybeSingle()
    if (error) setError(error.message)
    else if (!data) {
      setSelected({ ...student, exam_type: targetType, year, subjects: null, points: '', division: '' })
    } else setSelected(data as Student)
    setLoading(false)
  }

  const subjectRows = useMemo(() => Object.entries(selected?.subjects || {}).map(([name, value]) => {
    const parsed = markGrade(value)
    return { name, grade: parsed.grade, marks: parsed.marks, comment: gradeInfo(parsed.grade) }
  }), [selected])

  return <AppLayout>
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-900 to-blue-900 p-6 text-white print:hidden">
        <p className="text-xs font-bold uppercase tracking-widest text-blue-200">MWISECO · Secretary</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Ripoti za Wanafunzi</h1>
        <p className="mt-2 text-sm text-blue-100">Chagua kidato na mtihani, kisha tengeneza ripoti ya kila mwanafunzi.</p>
      </div>

      {warning && <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 print:hidden">
        <h2 className="text-lg font-bold text-amber-950">Tahadhari kabla ya kuendelea</h2>
        <p className="mt-2 text-sm text-amber-900">Hakikisha umeingiza matokeo ya wanafunzi angalau kwa mtihani mmoja (mfano Midterm). Mfumo utatumia majina yaliyopo kwenye matokeo hayo kujenga orodha ya wanafunzi. Aina ya ripoti utakayochagua inaweza kuwa na matokeo au isiwe nayo.</p>
        <button onClick={() => setWarning(false)} className="mt-4 rounded-xl bg-amber-800 px-5 py-2.5 text-sm font-bold text-white">Nimeelewa, endelea</button>
      </div>}

      {!warning && !selected && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
        <h2 className="font-bold text-slate-800">Chagua taarifa za ripoti</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-semibold text-slate-700">Kidato
            <select value={form} onChange={e => { setForm(e.target.value); setStudents([]); setExam('') }} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3">
              <option value="">Chagua kidato</option>{FORMS.map(x => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">Aina ya ripoti
            <select value={exam} onChange={e => setExam(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3">
              <option value="">Chagua mtihani</option>{EXAMS.map(x => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">Mwaka
            <select value={year} onChange={e => setYear(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3">
              <option value={String(new Date().getFullYear())}>{String(new Date().getFullYear())}</option>
              {years.filter(x => x !== String(new Date().getFullYear())).map(x => <option key={x}>{x}</option>)}
            </select>
          </label>
        </div>
        <button onClick={() => void loadStudents()} disabled={!form || loading} className="mt-4 rounded-xl bg-indigo-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{loading ? 'Inapakia...' : 'Tafuta Wanafunzi'}</button>
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      </section>}

      {!warning && !selected && students.length > 0 && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:hidden">
        <div className="border-b border-slate-100 p-4"><h2 className="font-bold text-slate-800">Orodha ya {form}</h2><p className="text-sm text-slate-500">Wanafunzi {students.length} · {exam} · {year}</p></div>
        <div className="divide-y divide-slate-100">{students.map((s,i) => <div key={s.student_number} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div><p className="text-xs text-slate-500">{i+1}. {s.student_number}</p><p className="font-semibold text-slate-800">{s.student_name}</p></div>
          <button onClick={() => void report(s)} disabled={loading} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Tengeneza Report</button>
        </div>)}</div>
      </section>}
      {!warning && !loading && !error && form && students.length === 0 && <p className="rounded-xl bg-white p-6 text-center text-sm text-slate-600 print:hidden">Hakuna majina ya wanafunzi wa {form}. Ingiza matokeo ya mtihani mmoja kwanza, kisha rudi hapa.</p>}

      {selected && <section className="space-y-4">
        <div className="flex flex-wrap justify-between gap-2 print:hidden">
          <button onClick={() => setSelected(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">← Rudi kwenye orodha</button>
          <div className="flex gap-2"><button onClick={() => window.print()} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-bold text-white">Chapisha / Pakua PDF</button></div>
        </div>
        <article id="student-report" className="report-sheet mx-auto bg-white p-5 text-blue-950 shadow-lg sm:p-8">
          <header className="text-center font-bold">
            <p className="text-sm sm:text-base">THE PRESIDENT'S OFFICE REGIONAL ADMINISTRATION AND LOCAL GOVERNMENT</p>
            <p className="text-lg sm:text-xl">KOROGWE DISTRICT COUNCIL</p>
            <p className="mt-3 text-base">RIPOTI YA MAENDELEO KITAALUMA KIDATO CHA {form.toUpperCase()} · MWAKA {year}</p>
          </header>
          <div className="mt-5 grid grid-cols-2 gap-2 text-xs sm:text-sm"><p>SIMU: ........................................</p><p className="text-right">S.L.P ................................</p><p>Email: .......................................</p><p className="text-right font-bold">KOROGWE</p></div>
          <div className="mt-4 border-y-4 border-double border-blue-900 py-2 text-sm font-bold">KWA MZAZI WA: {selected.student_name}</div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm"><p><b>Jina:</b> {selected.student_name}</p><p><b>Namba:</b> {selected.student_number}</p><p><b>Kidato:</b> {form}</p><p><b>Jinsia:</b> {selected.sex || '—'}</p><p><b>Mtihani:</b> {exam}</p><p><b>Mwaka:</b> {year}</p></div>
          <table className="mt-4 w-full border-collapse text-xs sm:text-sm">
            <thead><tr className="bg-blue-100"><th className="border border-blue-950 p-2">NO</th><th className="border border-blue-950 p-2 text-left">SOMO</th><th className="border border-blue-950 p-2">ALAMA</th><th className="border border-blue-950 p-2">DARAJA</th><th className="border border-blue-950 p-2">MAONI</th></tr></thead>
            <tbody>{(subjectRows.length ? subjectRows : Array.from({length:11},(_,i)=>({name:['MATHEMATICS','CIVICS','BIOLOGY','GEOGRAPHY','HISTORY','CHEMISTRY','KISWAHILI','PHYSICS','ENGLISH LANGUAGE','LITERATURE IN ENGLISH','ICS'][i],marks:'',grade:'',comment:''}))).map((s,i)=><tr key={s.name}><td className="border border-blue-950 p-2 text-center">{i+1}</td><td className="border border-blue-950 p-2 font-semibold">{s.name}</td><td className="border border-blue-950 p-2 text-center">{s.marks}</td><td className="border border-blue-950 p-2 text-center">{s.grade}</td><td className="border border-blue-950 p-2 text-center">{s.comment}</td></tr>)}</tbody>
          </table>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm"><p><b>Jumla ya Alama:</b> {selected.points || '................'}</p><p><b>Division:</b> {selected.division || '................'}</p><p><b>Nafasi ya mwanafunzi:</b> ................</p><p><b>Points:</b> {selected.points || '................'}</p></div>
          <div className="mt-5 space-y-3 text-sm"><p>Jina la mwalimu wa Darasa: .................................................... Sahihi: ........................</p><p>Maoni ya mwalimu wa Darasa: ....................................................................................</p><p>Jina la Mkuu wa Shule: ............................................................ Sahihi: ........................</p><p>Maoni ya Mkuu wa Shule: ...........................................................................................</p></div>
          <footer className="mt-6 border-t-4 border-double border-blue-900 pt-3 text-center"><p className="font-bold">mwiseso.us.ci　|　www.mwiseco.us.ci</p><p className="text-lg font-extrabold">{schoolName}</p></footer>
        </article>
      </section>}
    </div>
    <style>{`@page { size: A4 portrait; margin: 10mm; } @media print { body * { visibility: hidden !important; } #student-report, #student-report * { visibility: visible !important; } #student-report { position: absolute; left: 0; top: 0; width: 100%; margin: 0; padding: 0 !important; box-shadow: none !important; } .report-sheet { color: #101f70 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
  </AppLayout>
}
