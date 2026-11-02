/* eslint-disable no-irregular-whitespace */
import { useEffect, useMemo, useState } from 'react'
import AppLayout from '../../components/layout/AppLayout'
import { supabase } from '../../lib/supabase'

type Student = {
  id: string; student_number: string; student_name: string; form: string
  exam_type: string; year: string; sex: string; points: string
  division: string; subjects: Record<string, unknown> | null
}
type ReportInfo = {
  school_name: string; council_name: string; phone: string; email: string
  postal_address: string; report_date: string; school_closed_date: string; school_open_date: string; return_items: string; class_teacher_name: string
  class_teacher_comment: string; headteacher_name: string; headteacher_comment: string
}
const emptyInfo: ReportInfo = {
  school_name: 'MWISHO WA SHAMBA SECONDARY SCHOOL', council_name: 'KOROGWE DISTRICT COUNCIL',
  phone: '', email: '', postal_address: '', report_date: '',
  class_teacher_comment: "", headteacher_name: "", headteacher_comment: "",
  school_closed_date: "", school_open_date: "", return_items: "", class_teacher_name: ""
}
const FORMS = ['Form 1', 'Form 2', 'Form 3', 'Form 4']
const EXAMS = ['Midterm', 'Terminal', 'Midannual', 'Annual']
const examLabel = (e: string) => e;
const clean = (v: unknown) => String(v ?? '').trim()
const gradeInfo = (grade: string) => ({ A: 'Vizuri sana', B: 'Vizuri', C: 'Wastani', D: 'Dhaifu', F: 'Mbaya' }[grade.toUpperCase()] || '')

export default function ReportsPage() {
  const [checking, setChecking] = useState(true)
  const [hasResults, setHasResults] = useState(false)
  const [form, setForm] = useState('')
  const [exam, setExam] = useState('')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [students, setStudents] = useState<Student[]>([])
  const [selected, setSelected] = useState<Student | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [years, setYears] = useState<string[]>([])
  const [info, setInfo] = useState<ReportInfo>(emptyInfo)
  const [infoSaved, setInfoSaved] = useState(false)
  const [editingInfo, setEditingInfo] = useState(true)

  
  useEffect(() => {
    const checkResults = async () => {
      const { count } = await supabase.from('results_school').select('*', { count: 'exact', head: true })
      setHasResults(!!count && count > 0)
      setChecking(false)
    }
    checkResults()
  }, [])

  const targetExam = exam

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
      if (key && !unique.has(key)) unique.set(key, s)
    })
    setStudents(Array.from(unique.values()).sort((a,b) => a.student_name.localeCompare(b.student_name)))
    const ys = Array.from(new Set(all.map(s => clean(s.year)).filter(Boolean))).sort((a,b) => b.localeCompare(a))
    setYears(ys)
    if (ys.length && !ys.includes(year)) setYear(ys[0])
    setLoading(false)
  }

  const report = async (student: Student) => {
    setLoading(true); setError('')
    
    // 1. Tambua aina ya mtihani na table sahihi
    const isFull = exam === 'Terminal' || exam === 'Annual'
    const dbExamType = exam === 'Midterm' ? 'March' : exam === 'Midannual' ? 'October' : exam
    const table = isFull ? (exam === 'Terminal' ? 'terminal_results' : 'annual_results') : 'results_school'
    
    const [result, savedInfo, fallback] = await Promise.all([
      supabase.from(table).select('*').eq('form', form).eq('year', year).eq('student_number', student.student_number).maybeSingle(),
      supabase.from('report_info').select('*').eq('form', form).eq('exam_type', exam).eq('year', year).maybeSingle(),
      supabase.from('results_school').select('*').eq('form', form).eq('year', year).eq('student_number', student.student_number).order('created_at', { ascending: false }).limit(1).maybeSingle()
    ])
    
    if (result.error) setError(result.error.message)
    else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let baseData: any = result.data || fallback.data || student
      
      // Kama ni Midterm au Midannual (ambayo iko kwenye results_school), 
      // tunahitaji kuunda muundo wa { subject: { march: alama } }
      if (!isFull && result.data) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const rawSubjects = result.data.subjects || {}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const formattedSubjects: Record<string, any> = {}
        for (const key in rawSubjects) {
          formattedSubjects[key] = { [dbExamType.toLowerCase()]: rawSubjects[key] }
        }
        baseData = { ...result.data, subjects: formattedSubjects }
      }
      
      setSelected({ ...baseData, exam_type: exam, year, points: result.data ? baseData.points : '', division: result.data ? baseData.division : '', subjects: baseData.subjects || null })
      const saved = savedInfo.data as Partial<ReportInfo> | null
      setInfo({ ...emptyInfo, ...(saved || {}) })
      setInfoSaved(!!saved)
      setEditingInfo(!saved)
    }
    setLoading(false)
  }

  const saveInfo = async () => {
    setLoading(true); setError('')
    const payload = { form, exam_type: targetExam, year, ...info, updated_at: new Date().toISOString() }
    const { error } = await supabase.from('report_info').upsert(payload, { onConflict: 'form,exam_type,year' })
    if (error) setError(error.message)
    else { setInfoSaved(true); setEditingInfo(false) }
    setLoading(false)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const subjectRows = useMemo(() => {
    if (!selected?.subjects) return [];
    const isFull = selected.exam_type === "Terminal" || selected.exam_type === "Annual";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return Object.entries(selected.subjects).map(([name, value]: [string, any]) => {
      const march = isFull ? (value.march ?? value.october ?? null) : (selected.exam_type === "Midterm" || selected.exam_type === "Midannual" ? value : null);
      const june = isFull ? (value.june ?? value.december ?? null) : null;
      
      let wastani = null;
      if (march !== null && june !== null) wastani = (Number(march) + Number(june)) / 2;
      else if (march !== null) wastani = Number(march);
      else if (june !== null) wastani = Number(june);
      
      const finalMark = wastani !== null ? wastani : 0;
      let grade = "F";
      if (finalMark >= 75) grade = "A";
      else if (finalMark >= 65) grade = "B";
      else if (finalMark >= 45) grade = "C";
      else if (finalMark >= 30) grade = "D";
      
      return { name, march, june, wastani: wastani !== null ? wastani.toFixed(1) : "-", grade, comment: gradeInfo(grade), isFull };
    });
  }, [selected]);

  const field = (label: string, key: keyof ReportInfo, placeholder = '') => (
    <label className="block text-xs font-semibold text-slate-700">{label}
      <input value={info[key]} onChange={e => setInfo(prev => ({ ...prev, [key]: e.target.value }))} placeholder={placeholder} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm font-normal" />
    </label>
  )

  return <AppLayout>
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-900 to-blue-900 p-6 text-white print:hidden">
        <p className="text-xs font-bold uppercase tracking-widest text-blue-200">MWISECO · Secretary</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Ripoti za Wanafunzi</h1>
        <p className="mt-2 text-sm text-blue-100">Chagua kidato na mtihani, kisha tengeneza ripoti ya kila mwanafunzi.</p>
      </div>

      {checking ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm print:hidden">
          <p className="text-slate-600">Inakagua matokeo...</p>
        </div>
      ) : !hasResults ? (
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-5 text-center print:hidden">
          <h2 className="text-lg font-bold text-red-950">Hakuna Matokeo Kwa Sasa</h2>
          <p className="mt-2 text-sm text-red-900">Tafadhali ingiza matokeo ya wanafunzi kwanza kabla ya kutengeneza ripoti.</p>
        </div>
      ) : null}

      {!checking && hasResults && !selected && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
          <h2 className="font-bold text-slate-800">Chagua taarifa za ripoti</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-semibold text-slate-700">Aina ya ripoti
              <select value={exam} onChange={e => { setExam(e.target.value); setStudents([]); setForm('') }} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3">
                <option value="">Chagua aina ya ripoti</option>
                {EXAMS.map(x => <option key={x} value={x}>{examLabel(x)}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">Kidato
              <select value={form} onChange={e => { setForm(e.target.value); setStudents([]) }} disabled={!exam} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 disabled:opacity-50">
                <option value="">Chagua kidato</option>
                {FORMS.map(x => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">Mwaka
              <select value={year} onChange={e => setYear(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3">
                <option value={String(new Date().getFullYear())}>{String(new Date().getFullYear())}</option>
                {years.filter(x => x !== String(new Date().getFullYear())).map(x => <option key={x}>{x}</option>)}
              </select>
            </label>
          </div>
          <button onClick={() => void loadStudents()} disabled={!form || !exam || loading} className="mt-4 rounded-xl bg-indigo-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">
            {loading ? 'Inapakia...' : 'Tafuta Wanafunzi'}
          </button>
          {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
        </section>
      )}

      {!checking && hasResults && !selected && students.length > 0 && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:hidden">
        <div className="border-b border-slate-100 p-4"><h2 className="font-bold text-slate-800">Orodha ya {form}</h2><p className="text-sm text-slate-500">Wanafunzi {students.length} · {exam} · {year}</p></div>
        <div className="divide-y divide-slate-100">{students.map((s,i) => <div key={s.student_number} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-xs text-slate-500">{i+1}. {s.student_number}</p><p className="font-semibold text-slate-800">{s.student_name}</p></div><button onClick={() => void report(s)} disabled={loading} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Tengeneza Report</button></div>)}</div>
      </section>}
      {!checking && hasResults && !loading && !error && form && students.length === 0 && <p className="rounded-xl bg-white p-6 text-center text-sm text-slate-600 print:hidden">Hakuna wanafunzi wa {form}. Ingiza matokeo ya mtihani mmoja kwanza.</p>}

      {selected && <section className="space-y-4">
        <div className="flex flex-wrap justify-between gap-2 print:hidden">
          <button onClick={() => setSelected(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">← Rudi kwenye orodha</button>
          <button onClick={() => window.print()} disabled={!infoSaved} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Chapisha / Pakua PDF</button>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold text-slate-800">Taarifa za ripoti</h2><p className="text-xs text-slate-500">Taarifa hizi zitahifadhiwa kwa {form} · {exam} · {year} na zitatumika kwa wanafunzi wote wa kundi hili.</p></div>{infoSaved && <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">Zimehifadhiwa</span>}</div>
          {editingInfo ? <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {field('Jina la shule','school_name')}{field('Halmashauri / Wilaya','council_name')}{field('Simu','phone')}{field('Barua pepe','email')}{field('S.L.P','postal_address')}{field('Tarehe ya ripoti','report_date','Mfano: Jumapili, Mei 31, 2026')}{field('Jina la mwalimu wa darasa','class_teacher_name')}{field('Maoni ya mwalimu wa darasa','class_teacher_comment')}{field('Jina la mkuu wa shule','headteacher_name')}{field('Maoni ya mkuu wa shule','headteacher_comment')}
            {field("Shule imefungwa tarehe","school_closed_date","Mfano: Jumanne, Juni 30, 2026")}{field("Shule itafunguliwa tarehe","school_open_date","Mfano: Jumatatu, Julai 15, 2026")}{field("Atakaporudi aje na","return_items","Mfano: I - Vitabu, II - Sare")}
            <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3"><button onClick={() => void saveInfo()} disabled={loading} className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{loading ? 'Inahifadhi...' : 'Hifadhi taarifa za ripoti'}</button>{infoSaved && <button onClick={() => setEditingInfo(false)} className="rounded-lg border px-4 py-2.5 text-sm font-semibold">Ghairi mabadiliko</button>}</div>
          </div> : <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">Taarifa zimehifadhiwa. Hutahitaji kuzijaza tena kwa ripoti nyingine za kundi hili.</p><button onClick={() => setEditingInfo(true)} className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-bold text-indigo-700">Badilisha taarifa</button></div>}
          {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
        </section>

        <article id="student-report" className="report-sheet mx-auto bg-white p-4 text-blue-950 shadow-lg sm:p-7">
          <header className="text-center font-bold">
            <p className="text-[11px] sm:text-sm">THE PRESIDENT'S OFFICE REGIONAL ADMINISTRATION AND LOCAL GOVERNMENT</p>
            <p className="text-base sm:text-lg">{info.council_name || 'KOROGWE DISTRICT COUNCIL'}</p>
            <p className="mt-2 text-sm sm:text-base">RIPOTI YA MAENDELEO KITAALUMA KIDATO CHA {form.toUpperCase()} · {exam.toUpperCase()} · {year}</p>
          </header>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] sm:text-xs"><p>SIMU: {info.phone || '................................'}</p><p className="text-right">S.L.P: {info.postal_address || '........................'}</p><p>Email: {info.email || '................................'}</p><p className="text-right font-bold">KOROGWE</p><p className="col-span-2 text-right">{info.report_date}</p></div>
          <div className="mt-3 border-y-4 border-double border-blue-900 py-1.5 text-xs font-bold sm:text-sm">KWA MZAZI WA: {selected.student_name}</div>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] sm:text-xs"><p><b>Jina:</b> {selected.student_name}</p><p><b>Namba:</b> {selected.student_number}</p><p><b>Kidato:</b> {form}</p><p><b>Jinsia:</b> {selected.sex || '—'}</p><p><b>Mtihani:</b> {exam}</p><p><b>Mwaka:</b> {year}</p></div>
          <table className={`mt-3 w-full border-collapse ${subjectRows.length > 9 ? 'text-[8px] sm:text-[10px]' : 'text-[10px] sm:text-xs'}`}>
            <thead>
              <tr className="bg-blue-100">
                <th className="border border-blue-950 px-1 py-1" rowSpan={2}>NO</th>
                <th className="border border-blue-950 px-1 py-1 text-left" rowSpan={2}>SOMO</th>
                {subjectRows[0]?.isFull ? (
                  <th className="border border-blue-950 px-1 py-1" colSpan={3}>ALAMA ZA</th>
                ) : (
                  <th className="border border-blue-950 px-1 py-1">ALAMA</th>
                )}
                <th className="border border-blue-950 px-1 py-1" rowSpan={2}>DARAJA</th>
                <th className="border border-blue-950 px-1 py-1" rowSpan={2}>MAONI</th>
              </tr>
              {subjectRows[0]?.isFull && (
                <tr className="bg-blue-100">
                  <th className="border border-blue-950 px-1 py-1">MANOJEEO</th>
                  <th className="border border-blue-950 px-1 py-1">MINJUA</th>
                  <th className="border border-blue-950 px-1 py-1">WASTANI</th>
                </tr>
              )}
            </thead>
            <tbody>
              {subjectRows.map((s, i) => (
                <tr key={s.name}>
                  <td className="border border-blue-950 px-1 py-1 text-center">{i + 1}</td>
                  <td className="border border-blue-950 px-1 py-1 font-semibold">{s.name}</td>
                  {s.isFull ? (
                    <>
                      <td className="border border-blue-950 px-1 py-1 text-center">{s.march !== null ? s.march : '-'}</td>
                      <td className="border border-blue-950 px-1 py-1 text-center">{s.june !== null ? s.june : '-'}</td>
                      <td className="border border-blue-950 px-1 py-1 text-center">{s.wastani}</td>
                    </>
                  ) : (
                    <td className="border border-blue-950 px-1 py-1 text-center">{s.march !== null ? s.march : s.june}</td>
                  )}
                  <td className="border border-blue-950 px-1 py-1 text-center">{s.grade}</td>
                  <td className="border border-blue-950 px-1 py-1 text-center">{s.comment}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] sm:text-xs"><p><b>Jumla ya Alama:</b> {selected.points || '................'}</p><p><b>Division:</b> {selected.division || '................'}</p><p><b>Nafasi ya mwanafunzi:</b> ................</p><p><b>Points:</b> {selected.points || '................'}</p></div>
          <div className="mt-3 space-y-2 text-[10px] sm:text-xs"><p>Jina la mwalimu wa Darasa: {info.class_teacher_name || '................................................'}  Sahihi: ........................</p><p>Maoni ya mwalimu wa Darasa: {info.class_teacher_comment || '........................................................................'}</p><p>Jina la Mkuu wa Shule: {info.headteacher_name || '................................................'}  Sahihi: ........................</p><p>Maoni ya Mkuu wa Shule: {info.headteacher_comment || '........................................................................'}</p></div>
          <p><b>Shule imefungwa tarehe:</b> {info.school_closed_date || ""}</p>
          <p><b>Shule itafunguliwa tarehe:</b> {info.school_open_date || ""}</p>
          <p><b>Atakaporudi shule aje na:</b> {info.return_items || ""}</p>
          <footer className="mt-4 border-t-4 border-double border-blue-900 pt-2 text-center"><p className="text-xs font-bold sm:text-sm">mwiseso.us.ci | www.mwiseco.us.ci</p><p className="text-sm font-extrabold sm:text-base">{info.school_name || 'MWISHO WA SHAMBA SECONDARY SCHOOL'}</p></footer>
        </article>
      </section>}
    </div>
    <style>{`@page { size: A4 portrait; margin: 8mm; } @media print { body * { visibility: hidden !important; } #student-report, #student-report * { visibility: visible !important; } #student-report { position: absolute; left: 0; top: 0; width: 100%; margin: 0; padding: 0 !important; box-shadow: none !important; } .report-sheet { color: #101f70 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
  </AppLayout>
}
