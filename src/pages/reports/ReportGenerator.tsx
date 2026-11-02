/* eslint-disable no-irregular-whitespace */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from 'react'
import SignatureCanvas from 'react-signature-canvas'
import AppLayout from '../../components/layout/AppLayout'
import { supabase } from '../../lib/supabase'

type Student = {
  id: string; student_number: string; student_name: string; form: string
  exam_type: string; year: string; sex: string; points: string
  division: string; gpa: number | string; subjects: Record<string, any> | null
  rankings?: Record<string, any>; overallRank?: any; totalStudents?: any;
}

type ReportInfo = {
  school_name: string; council_name: string; phone: string; email: string
  postal_address: string; report_date: string; school_closed_date: string; school_open_date: string; return_items: string; class_teacher_name: string
  class_teacher_comment: string; class_teacher_signature: string; headteacher_name: string; headteacher_comment: string; headteacher_signature: string
}

const emptyInfo: ReportInfo = {
  school_name: 'MWISHO WA SHAMBA SECONDARY SCHOOL', council_name: 'KOROGWE DISTRICT COUNCIL',
  phone: '', email: '', postal_address: '', report_date: '',
  class_teacher_comment: "", class_teacher_signature: "", headteacher_name: "", headteacher_comment: "", headteacher_signature: "",
  school_closed_date: "", school_open_date: "", return_items: "", class_teacher_name: ""
}
const clean = (v: unknown) => String(v ?? '').trim()
const gradeInfo = (grade: string) => ({ A: 'Vizuri sana', B: 'Vizuri', C: 'Wastani', D: 'Dhaifu', F: 'Mbaya' }[grade.toUpperCase()] || '')

export default function ReportGenerator() {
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
  const [schoolInfo, setSchoolInfo] = useState({ phone: '', email: '', school_name: '', postal_address: '' })
  
  // Hizi ni aina za ripoti zinazopatikana (Midterm, Terminal, n.k.)
  const [availableExams, setAvailableExams] = useState<string[]>([])
  const [showSigModal, setShowSigModal] = useState(false)
  const [sigType, setSigType] = useState<'class' | 'head'>('class')
  const classSigRef = useRef<SignatureCanvas>(null)
  const headSigRef = useRef<SignatureCanvas>(null)
  const [availableForms, setAvailableForms] = useState<string[]>([])

  useEffect(() => {
    const checkResults = async () => {
      const [resData, settData] = await Promise.all([
        supabase.from('results_school').select('*', { count: 'exact', head: true }),
        supabase.from('settings').select('contact_phone, contact_email, school_name, contact_address').limit(1).maybeSingle()
      ])
      
      setHasResults(!!resData.count && resData.count > 0)
      
      if (settData.data) {
        setSchoolInfo({
          phone: settData.data.contact_phone || '',
          email: settData.data.contact_email || '',
          school_name: settData.data.school_name || 'MWISHO WA SHAMBA SECONDARY SCHOOL',
          postal_address: settData.data.contact_address || '91'
        })
      }
      setChecking(false)
    }
    checkResults()
  }, [])

  // Angalia aina za mitihani na vidato vilivyopo
  useEffect(() => {
    const loadAvailableData = async () => {
      const { data: allData } = await supabase.from('results_school').select('exam_type, form')
      
      if (allData) {
        // 1. Tafuta aina za mitihani
        const uniqueExamTypes = Array.from(new Set(allData.map((d: any) => d.exam_type).filter(Boolean)))
        
        // Badilisha majina ya database (March, June, n.k.) kuwa majina ya UI (Midterm, Terminal, n.k.)
        const mappedExams = uniqueExamTypes.map((e: string) => {
          if (e === 'March') return 'Midterm'
          if (e === 'June') return 'Terminal'
          if (e === 'October') return 'Midannual'
          if (e === 'December') return 'Annual'
          return e
        })
        // Chuja tu zile zinazojulikana
        const validExams = ['Midterm', 'Terminal', 'Midannual', 'Annual'].filter(ex => mappedExams.includes(ex))
        setAvailableExams(validExams)

        // 2. Tafuta vidato
        const uniqueForms = Array.from(new Set(allData.map((d: any) => d.form).filter(Boolean))).sort()
        setAvailableForms(uniqueForms)
      }
    }
    loadAvailableData()
  }, [])

  const loadStudents = async () => {
    if (!form) return
    setLoading(true); setError(''); setSelected(null)
    
    const { data, error } = await supabase.from('results_school')
      .select('id,student_number,student_name,form,year,sex,points,division,subjects')
      .eq('form', form).limit(10000)
      
    if (error) { setError(error.message); setStudents([]); setLoading(false); return }
    
    const all = (data || []) as any[]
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
    
    // Tambua table na aina ya mtihani kwenye database
    const isFull = exam === 'Terminal' || exam === 'Annual'
    const table = isFull ? (exam === 'Terminal' ? 'terminal_results' : 'annual_results') : 'results_school'
    const dbExamType = exam === 'Midterm' ? 'March' : exam === 'Terminal' ? 'June' : exam === 'Midannual' ? 'October' : 'December'
    
    const [result, savedInfo, rankings, overallRankData] = await Promise.all([
      // Chukua matokeo ya mwanafunzi kwenye table husika
      supabase.from(table).select('*').eq('form', form).eq('year', year).eq('student_number', student.student_number).limit(1),
      // Chukua report_info (limit 1 ili kuepuka kosa la multiple rows)
      supabase.from('report_info').select('*').eq('form', form).eq('exam_type', dbExamType).eq('year', year).limit(1),
      // Chukua nafasi za masomo
      supabase.rpc('get_subject_rankings', { p_form: form, p_year: year, p_exam_type: dbExamType, p_table_name: table }),
      // Chukua nafasi ya jumla
      supabase.rpc('get_student_overall_rank', { p_form: form, p_year: year, p_exam_type: dbExamType, p_table_name: table })
    ])
    
    if (result.error) setError(result.error.message)
    else {
      let baseData: any = result.data && result.data.length > 0 ? result.data[0] : student
      
      // Rekebisha muundo wa subjects kwa Midterm/Midannual (ambayo iko kwenye results_school)
      if (!isFull && result.data && result.data.length > 0) {
        const rawSubjects = result.data[0].subjects || {}
        const formattedSubjects: Record<string, any> = {}
        for (const key in rawSubjects) {
          formattedSubjects[key] = { [dbExamType.toLowerCase()]: rawSubjects[key] }
        }
        baseData = { ...result.data[0], subjects: formattedSubjects }
      }
      
      // Tengeneza data ya nafasi za masomo
      const rankData: Record<string, any> = {}
      if (rankings.data) {
        (rankings.data as any[]).forEach((r) => {
          if (r.student_number === student.student_number) {
            rankData[r.subject_name.toLowerCase()] = { katika: r.rank, katiYa: r.total_students }
          }
        })
      }
      
      // Chukua nafasi ya jumla
      let overallRank = "";
      let totalStudents = "";
      if (overallRankData.data) {
        const myRank = (overallRankData.data as any[]).find((r: any) => r.student_number === student.student_number);
        if (myRank) {
          overallRank = myRank.overall_rank;
          totalStudents = myRank.total_students;
        }
      }
      
      setSelected({ 
        ...baseData, 
        exam_type: exam, 
        year, 
        points: result.data && result.data.length > 0 ? baseData.points : '', 
        division: result.data && result.data.length > 0 ? baseData.division : '', 
        gpa: baseData.gpa || '', 
        subjects: baseData.subjects || null, 
        rankings: rankData, 
        overallRank, 
        totalStudents 
      } as any)
      
      const saved = (savedInfo.data && savedInfo.data.length > 0) ? savedInfo.data[0] as Partial<ReportInfo> : null
      setInfo({ ...emptyInfo, ...(saved || {}) })
      setInfoSaved(!!saved)
      setEditingInfo(!saved)
    }
    setLoading(false)
  }

  const saveInfo = async () => {
    setLoading(true); setError('')
    const dbExamType = exam === 'Midterm' ? 'March' : exam === 'Terminal' ? 'June' : exam === 'Midannual' ? 'October' : 'December'
    const payload = { form, exam_type: dbExamType, year, ...info, updated_at: new Date().toISOString() }
    
    // Futa za zamani kwanza ili kuepuka multiple rows, kisha ingiza mpya
    await supabase.from('report_info').delete().eq('form', form).eq('exam_type', dbExamType).eq('year', year)
    const { error } = await supabase.from('report_info').insert([payload])
    
    if (error) setError(error.message)
    else { setInfoSaved(true); setEditingInfo(false) }
    setLoading(false)
  }

  const subjectRows = useMemo(() => {
    if (!selected?.subjects) return [];
    const isFull = selected.exam_type === "Terminal" || selected.exam_type === "Annual";
    
    return Object.entries(selected.subjects).map(([name, value]: [string, any]) => {
      const isTerminal = selected.exam_type === "Terminal";
      const isAnnual = selected.exam_type === "Annual";
      
      const march = isFull 
        ? (isTerminal 
            ? (value.march !== undefined && value.march !== null ? Number(value.march) : 0)
            : (isAnnual 
                ? (value.october !== undefined && value.october !== null ? Number(value.october) : 0)
                : 0))
        : Number(value);
        
      const june = isFull 
        ? (isTerminal 
            ? (value.june !== undefined && value.june !== null ? Number(value.june) : 0)
            : (isAnnual 
                ? (value.december !== undefined && value.december !== null ? Number(value.december) : 0)
                : 0))
        : 0;
      
      // Wastani: (Manojeo + Minjua) / 2 (kama mmoja haupo, unachukuliwa kama 0)
      const wastani = isFull ? (march + june) / 2 : march;
      
      const finalMark = wastani !== null ? wastani : 0;
      let grade = "F";
      if (finalMark >= 75) grade = "A";
      else if (finalMark >= 65) grade = "B";
      else if (finalMark >= 45) grade = "C";
      else if (finalMark >= 30) grade = "D";
      
      const r = (selected as any).rankings?.[name.toLowerCase()] || {};
      
      return { 
        name, 
        march, 
        june, 
        wastani: wastani !== null ? wastani.toFixed(1) : "-", 
        grade, 
        comment: gradeInfo(grade), 
        isFull, 
        katika: r.katika || "", 
        katiYa: r.katiYa || "" 
      };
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
      </div>

      {checking ? (
        <div className="p-8 text-center text-slate-600">Inakagua matokeo...</div>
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
                {availableExams.map(x => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">Kidato
              <select value={form} onChange={e => { setForm(e.target.value); setStudents([]) }} disabled={!exam} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 disabled:opacity-50">
                <option value="">Chagua kidato</option>
                {availableForms.map(x => <option key={x} value={x}>{x}</option>)}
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

      {!checking && hasResults && !selected && students.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:hidden">
          <div className="border-b border-slate-100 p-4">
            <h2 className="font-bold text-slate-800">Orodha ya {form}</h2>
            <p className="text-sm text-slate-500">Wanafunzi {students.length} · {exam} · {year}</p>
          </div>
          <div className="divide-y divide-slate-100">
            {students.map((s,i) => (
              <div key={s.student_number} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div><p className="text-xs text-slate-500">{i+1}. {s.student_number}</p><p className="font-semibold text-slate-800">{s.student_name}</p></div>
                <button onClick={() => void report(s)} disabled={loading} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Tengeneza Report</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {selected && (
        <section className="space-y-4">
          <div className="flex flex-wrap justify-between gap-2 print:hidden">
            <button onClick={() => setSelected(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">← Rudi kwenye orodha</button>
            <button onClick={() => window.print()} disabled={!infoSaved} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Chapisha / Pakua PDF</button>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-bold text-slate-800">Taarifa za ripoti</h2><p className="text-xs text-slate-500">Taarifa hizi zitahifadhiwa kwa {form} · {exam} · {year}.</p></div>
              {infoSaved && <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">Zimehifadhiwa</span>}
            </div>
            {editingInfo ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {field('Jina la shule','school_name')}{field('Halmashauri / Wilaya','council_name')}{field('Tarehe ya ripoti','report_date','Mfano: Jumapili, Mei 31, 2026')}
                {field('Jina la mwalimu wa darasa','class_teacher_name')}{field('Maoni ya mwalimu wa darasa','class_teacher_comment')}
                {field('Jina la mkuu wa shule','headteacher_name')}{field('Maoni ya mkuu wa shule','headteacher_comment')}
                <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="border rounded-lg p-2">
                    <p className="text-xs font-semibold mb-1">Sahihi ya Mwalimu wa Darasa</p>
                    {info.class_teacher_signature ? (
                      <div className="flex items-center gap-2">
                        <img src={info.class_teacher_signature} alt="Sahihi" className="h-16 border rounded bg-white" />
                        <button type="button" onClick={() => setInfo(prev => ({ ...prev, class_teacher_signature: "" }))} className="text-xs bg-red-200 px-2 py-1 rounded">Futa</button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => { setSigType('class'); setShowSigModal(true); }} className="w-full h-24 border-2 border-dashed rounded flex items-center justify-center text-slate-400">Bonyeza kuchorea sahihi</button>
                    )}
                  </div>
                  <div className="border rounded-lg p-2">
                    <p className="text-xs font-semibold mb-1">Sahihi ya Mkuu wa Shule</p>
                    {info.headteacher_signature ? (
                      <div className="flex items-center gap-2">
                        <img src={info.headteacher_signature} alt="Sahihi" className="h-16 border rounded bg-white" />
                        <button type="button" onClick={() => setInfo(prev => ({ ...prev, headteacher_signature: "" }))} className="text-xs bg-red-200 px-2 py-1 rounded">Futa</button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => { setSigType('head'); setShowSigModal(true); }} className="w-full h-24 border-2 border-dashed rounded flex items-center justify-center text-slate-400">Bonyeza kuchorea sahihi</button>
                    )}
                  </div>
                </div>
                {field('Shule imefungwa tarehe','school_closed_date','Mfano: Jumanne, Juni 30, 2026')}{field('Shule itafunguliwa tarehe','school_open_date','Mfano: Jumatatu, Julai 15, 2026')}
                <label className="block text-xs font-semibold text-slate-700">Atakaporudi aje na
                  <textarea value={info.return_items} onChange={e => setInfo(prev => ({ ...prev, return_items: e.target.value }))} placeholder="Mfano: I - Vitabu, II - Sare" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm font-normal min-h-[80px]" />
                </label>
                <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3">
                  <button onClick={() => void saveInfo()} disabled={loading} className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{loading ? 'Inahifadhi...' : 'Hifadhi taarifa za ripoti'}</button>
                  {infoSaved && <button onClick={() => setEditingInfo(false)} className="rounded-lg border px-4 py-2.5 text-sm font-semibold">Ghairi mabadiliko</button>}
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">Taarifa zimehifadhiwa. Hutahitaji kuzijaza tena kwa ripoti nyingine za kundi hili.</p>
                <button onClick={() => setEditingInfo(true)} className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-bold text-indigo-700">Badilisha taarifa</button>
              </div>
            )}
            {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
          </section>

          <article id="student-report" className="report-sheet mx-auto bg-white p-4 text-blue-950 shadow-lg sm:p-7">
            <header className="text-center font-bold">
              <p className="text-[11px] sm:text-sm tracking-tight">THE PRESIDENT'S OFFICE REGIONAL ADMINISTRATION AND LOCAL GOVERNMENT</p>
              <p className="text-base sm:text-lg mt-1 uppercase">{info.council_name || 'KOROGWE DISTRICT COUNCIL'}</p>
              <p className="mt-1 text-sm sm:text-base uppercase">{schoolInfo.school_name || 'MWISHO WA SHAMBA SECONDARY SCHOOL'}</p>
            </header>
            
            <div className="mt-2 flex justify-between items-start text-[10px] sm:text-xs font-bold">
              <div>
                <p>SIMU: {schoolInfo.phone || '+255 652 455 345'}</p>
                <p>Email: {schoolInfo.email || 'mwishowashambasec07@gmail.com'}</p>
              </div>
              <div className="text-right">
                <p>S.L.P: 91,</p>
                <p>MOMBO.</p>
                <p>{info.report_date?.replace(",", ", ") || 'Jumapili, Mei 31, 2026'}</p>
              </div>
            </div>

            <div className="mt-3 border-y-4 border-double border-blue-900 py-1 text-xs font-bold sm:text-sm">
              KWA MZAZI WA: {selected.student_name}
            </div>

            <table className={`mt-3 w-full border-collapse border border-blue-950 ${subjectRows.length > 9 ? 'text-[8px] sm:text-[10px]' : 'text-[9px] sm:text-xs'}`}>
              <thead>
                <tr className="bg-blue-100">
                  <th className="border border-blue-950 px-1 py-1" rowSpan={2}>NO</th>
                  <th className="border border-blue-950 px-1 py-1 text-left" rowSpan={2}>SOMO</th>
                  <th className="border border-blue-950 px-1 py-1" colSpan={3}>ALAMA ZA</th>
                  <th className="border border-blue-950 px-1 py-1" colSpan={3}>NAFASI ZA UPAIMAJI KATIKA KILA SOMO</th>
                  <th className="border border-blue-950 px-1 py-1" rowSpan={2}>MAONI</th>
                </tr>
                <tr className="bg-blue-100">
                  <th className="border border-blue-950 px-1 py-1">MANOJEEO</th>
                  <th className="border border-blue-950 px-1 py-1">MINJUA</th>
                  <th className="border border-blue-950 px-1 py-1">WASTANI</th>
                  <th className="border border-blue-950 px-1 py-1">KATIKA.</th>
                  <th className="border border-blue-950 px-1 py-1">KATI YA</th>
                  <th className="border border-blue-950 px-1 py-1">DARAJA</th>
                </tr>
              </thead>
              <tbody>
                {subjectRows.map((s: any, i: number) => (
                  <tr key={s.name}>
                    <td className="border border-blue-950 px-1 py-1 text-center font-bold">{i + 1}</td>
                    <td className="border border-blue-950 px-1 py-1 font-bold uppercase">{s.name}</td>
                    <td className="border border-blue-950 px-1 py-1 text-center">{s.march}</td>
                    <td className="border border-blue-950 px-1 py-1 text-center">{s.june}</td>
                    <td className="border border-blue-950 px-1 py-1 text-center font-bold">{s.wastani}</td>
                    <td className="border border-blue-950 px-1 py-1 text-center">{s.katika}</td>
                    <td className="border border-blue-950 px-1 py-1 text-center">{s.katiYa}</td>
                    <td className="border border-blue-950 px-1 py-1 text-center font-bold">{s.grade}</td>
                    <td className="border border-blue-950 px-1 py-1 text-center">{s.comment}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-[10px] sm:text-xs font-bold">
              <p>Tathmini ya Ufaulu</p>
              <p></p>
              <p>Jumla ya Alama zake:&nbsp;<span className="font-normal underline underline-offset-2">{selected.points || ""}</span></p>
              <p>Wastani wa Alama zake:&nbsp;<span className="font-normal underline underline-offset-2">{selected.gpa || ""}</span></p>
              <p>DIVISION:&nbsp;<span className="font-normal underline underline-offset-2">{selected.division || ""}</span></p>
              <p>Amekuwa nafasi <span className="font-normal underline underline-offset-2 px-1">{(selected as any).overallRank || ""}</span> kati ya wanafunzi <span className="font-normal underline underline-offset-2 px-1">{(selected as any).totalStudents || ""}</span></p>
              <p>POINTS:&nbsp;<span className="font-normal underline underline-offset-2">{selected.points || ""}</span></p>
            </div>

            <div className="mt-4 text-[10px] sm:text-xs font-bold space-y-1">
              <p>Jina la mwalimu wa Darasa: <span className={`font-extrabold text-blue-950 ${info.class_teacher_name ? 'underline underline-offset-2' : ''}`}>{info.class_teacher_name || ''}</span> &nbsp;&nbsp;&nbsp; Sahihi: {info.class_teacher_signature ? <img src={info.class_teacher_signature} alt="Sahihi" className="inline-block h-12" /> : <span className="inline-block w-32 border-b border-blue-950"></span>}</p>
              <p>Mwalimu mkuu ya mwalimu wa Darasa: <span className={`font-extrabold text-blue-950 ${info.class_teacher_comment ? 'underline underline-offset-2' : ''}`}>{info.class_teacher_comment || ''}</span></p>
            </div>

            <div className="mt-6 flex flex-col items-center">
              <div className="border-y border-blue-950 w-full">
                <table className="w-full text-[9px] sm:text-[10px] text-center border-collapse">
                  <thead>
                    <tr>
                      <th className="border border-blue-950 py-1">Alama.</th>
                      <th className="border border-blue-950 py-1">Daraja.</th>
                      <th className="border border-blue-950 py-1">Maoni.</th>
                      <th className="border border-blue-950 py-1"></th>
                      <th className="border border-blue-950 py-1" colSpan={2}>Viwango vya DIVISION</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td className="border border-blue-950 font-bold">75_100</td><td className="border border-blue-950 font-bold">A</td><td className="border border-blue-950">Vizuri sana</td><td className="border border-blue-950 font-bold">i</td><td className="border border-blue-950 font-bold">1_27</td><td className="border border-blue-950 font-bold">I</td></tr>
                    <tr><td className="border border-blue-950 font-bold">66_74</td><td className="border border-blue-950 font-bold">B</td><td className="border border-blue-950">Vizuri</td><td className="border border-blue-950 font-bold">ii</td><td className="border border-blue-950 font-bold">18_22</td><td className="border border-blue-950 font-bold">II</td></tr>
                    <tr><td className="border border-blue-950 font-bold">45_64</td><td className="border border-blue-950 font-bold">C</td><td className="border border-blue-950">Wastani</td><td className="border border-blue-950 font-bold">iii</td><td className="border border-blue-950 font-bold">23_25</td><td className="border border-blue-950 font-bold">III</td></tr>
                    <tr><td className="border border-blue-950 font-bold">30_44</td><td className="border border-blue-950 font-bold">D</td><td className="border border-blue-950">Dhaifu</td><td className="border border-blue-950 font-bold">iv</td><td className="border border-blue-950 font-bold">26_33</td><td className="border border-blue-950 font-bold">IV</td></tr>
                    <tr><td className="border border-blue-950 font-bold">0_29</td><td className="border border-blue-950 font-bold">F</td><td className="border border-blue-950">Mbaya</td><td className="border border-blue-950 font-bold">v</td><td className="border border-blue-950 font-bold">34_35</td><td className="border border-blue-950 font-bold">FAIL</td></tr>
                  </tbody>
                </table>
              </div>

              <div className="w-full text-center font-bold text-[10px] sm:text-xs my-2">MAAGIZO</div>
              
              <div className="w-full flex justify-between text-[11px] sm:text-sm font-bold">
                 <div>
                   <p>Shule imefungwa tarehe: <span className={`${info.school_closed_date ? 'font-extrabold text-blue-950 underline underline-offset-2' : 'font-normal'}`}>{info.school_closed_date || '..................................'}</span></p>
                   <div className="mt-2">
                     <p>Ataporudi Shuleni aje na:</p>
                     <p className="ml-4 font-normal">{info.return_items || ''}</p>
                   </div>
                 </div>
                 <div>
                   <p>Shule itafunguliwa tarehe: <span className={`${info.school_open_date ? 'font-extrabold text-blue-950 underline underline-offset-2' : 'font-normal'}`}>{info.school_open_date || '..................................'}</span></p>
                 </div>
              </div>

              <div className="mt-6 w-full flex justify-between text-[11px] sm:text-sm font-bold">
                 <div>
                   <p>Jina la Mkuu wa Shule: <span className={`${info.headteacher_name ? 'font-extrabold text-blue-950 underline underline-offset-2' : 'font-normal'}`}>{info.headteacher_name || '................................................'}</span></p>
                   <p>Maoni ya Mkuu wa Shule: <span className={`${info.headteacher_comment ? 'font-extrabold text-blue-950 underline underline-offset-2' : 'font-normal'}`}>{info.headteacher_comment || '........................................................................'}</span></p>
                 </div>
                 <div className="ml-4 whitespace-nowrap">
                    <p>Sahihi: {info.headteacher_signature ? <img src={info.headteacher_signature} alt="Sahihi" className="inline-block h-12" /> : <span className="inline-block w-24 border-b border-slate-400"></span>}</p>
                 </div>
              </div>
              
              <div className="mt-8 pt-2 border-t border-blue-900 w-full text-center text-[10px] sm:text-xs">
                <p className="font-bold italic">Unaweza kuangalia matokeo haya kwenye tovuti ya shule</p>
                <p className="font-bold">www.mwiseco.us.ci au mwiseco.us.ci</p>
              </div>
            </div>
          </article>
        </section>
      )}
    </div>
    <style>{`@page { size: A4 portrait; margin: 8mm; } @media print { body * { visibility: hidden !important; } #student-report, #student-report * { visibility: visible !important; } #student-report { position: absolute; left: 0; top: 0; width: 100%; margin: 0; padding: 0 !important; box-shadow: none !important; } .report-sheet { color: #101f70 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
  
      {/* MODAL YA KUCHOREA SAHIHI */}
      {showSigModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-4 w-full max-w-2xl">
            <h3 className="font-bold text-lg mb-2">Chorea Sahihi</h3>
            <p className="text-xs text-slate-500 mb-2">Tumia kidole au kalamu kuchorea sahihi. Unaweza kugeuza kioo kwa kubonyeza "Rotate".</p>
            <div className="border rounded-lg bg-slate-50 flex items-center justify-center" style={{ transform: 'rotate(0deg)' }}>
              <SignatureCanvas ref={sigType === 'class' ? classSigRef : headSigRef} penColor="black" canvasProps={{className: "w-full h-64 border rounded"}} />
            </div>
            <div className="flex justify-between mt-3">
              <div className="flex gap-2">
                <button onClick={() => { const ref = sigType === 'class' ? classSigRef : headSigRef; if (ref.current) ref.current.clear(); }} className="px-3 py-1.5 text-sm bg-red-100 text-red-700 rounded-lg">Futa</button>
                <button onClick={() => { const el = document.getElementById('sig-canvas-container'); if (el) el.style.transform = el.style.transform === 'rotate(90deg)' ? 'rotate(0deg)' : 'rotate(90deg)'; }} className="px-3 py-1.5 text-sm bg-slate-100 rounded-lg">Rotate</button>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setShowSigModal(false)} className="px-4 py-1.5 text-sm border rounded-lg">Ghairi</button>
                <button onClick={() => { const ref = sigType === 'class' ? classSigRef : headSigRef; if (ref.current) { const data = ref.current.getTrimmedCanvas().toDataURL('image/png'); setInfo(prev => ({ ...prev, [sigType === 'class' ? 'class_teacher_signature' : 'headteacher_signature']: data })); setShowSigModal(false); } }} className="px-4 py-1.5 text-sm bg-indigo-600 text-white rounded-lg">Hifadhi</button>
              </div>
            </div>
          </div>
        </div>
      )}

  </AppLayout>
}
