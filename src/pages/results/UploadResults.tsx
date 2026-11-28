import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'
import { sortGirlsFirst } from '../../lib/studentSort'
import { downloadExcelTemplate, readExcelRows, parseResultsWorkbook } from '../../lib/excel'

type Category = 'NECTA' | 'SHULE'
type StudentRow = {
  key: string
  student_number: string
  student_name: string
  sex: string
  points: string
  division: string
  subjects: Record<string, string>
}

const SCHOOL_EXAMS = ['Midterm', 'Terminal', 'Midannual', 'Annual', 'Mock', 'Other']
const FORMS = ['Form 1', 'Form 2', 'Form 3', 'Form 4']

export default function UploadResults() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState(1)
  const [category, setCategory] = useState<Category | null>(null)
  const [examType, setExamType] = useState('')
  const [form, setForm] = useState('')
  const [schoolNumber, setSchoolNumber] = useState('')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [file, setFile] = useState<File | null>(null)
  const [students, setStudents] = useState<StudentRow[]>([])
  const [isReading, setIsReading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const titleExam = category === 'SHULE' ? `${form} - ${examType === 'Mock' ? 'MOCK' : examType}` : examType
  const headers = useMemo(() => category === 'NECTA'
    ? ['exam_number', 'sex', 'division', 'points', 'subject', 'grade']
    : ['student_number', 'student_name', 'sex', 'division', 'points', 'subject', 'grade', 'marks'], [category])

  const downloadTemplate = () => {
    if (!category) return
    const sample = category === 'NECTA'
      ? ['S3375/0001', 'F', 'IV', '29', 'CIVICS', 'F']
      : ['S3375/0001', 'Juma Bakari', 'M', 'III', '25', 'HISABATI', 'B', '78']
    downloadExcelTemplate(headers, sample, `Template_${category}_Matokeo.xlsx`)
  }

  const selectFile = async (selected: File | undefined) => {
    if (!selected) return
    setError('')
    setNotice('')
    if (!selected.name.toLowerCase().endsWith('.xlsx')) {
      setFile(null); setStudents([])
      setError('Chagua faili la Excel lenye mwisho wa .xlsx pekee.')
      return
    }
    if (selected.size > 10 * 1024 * 1024) {
      setFile(null); setStudents([])
      setError('Faili limezidi kiwango cha 10MB.')
      return
    }
    setIsReading(true)
    try {
      const rows = await readExcelRows(selected)
      const parsed = parseResultsWorkbook(rows)

      if (!parsed.length) throw new Error('Hakuna matokeo yaliyopatikana kwenye Excel.')

      setFile(selected)
      setStudents(sortGirlsFirst(parsed.map(p => ({
        key: p.key,
        student_number: p.student_number,
        student_name: p.student_name,
        sex: p.sex,
        points: p.points,
        division: p.division,
        subjects: p.subjects,
      }))))
      setNotice(`Excel imesomwa vizuri: wanafunzi ${parsed.length}.`)
      setStep(4)
    } catch (e) {
      setFile(null); setStudents([])
      setError(e instanceof Error ? e.message : 'Imeshindikana kusoma Excel.')
    } finally {
      setIsReading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const uploadResults = async () => {
    if (!category || !file || !students.length) return
    setIsSaving(true); setError('')
    try {
      const table = category === 'NECTA' ? 'results_necta' : 'results_school'
      const storedExamType = examType || 'Mock'
      
      const targetSchoolNumber = category === 'SHULE' ? 'S3375' : schoolNumber
      let existingQuery = supabase.from(table).select('id', { count: 'exact', head: true })
        .eq('exam_type', storedExamType).eq('year', year)
      if (category === 'NECTA') existingQuery = existingQuery.eq('school_number', schoolNumber)
      else existingQuery = existingQuery.eq('form', form).like('student_number', `${targetSchoolNumber}/%`)
      const { count, error: countError } = await existingQuery
      if (countError) throw countError

      let replaceExisting = false
      if ((count || 0) > 0) {
        const confirmed = window.confirm(`Tayari kuna rekodi ${count} za ${storedExamType}, mwaka ${year}` +
          (category === 'NECTA' ? `, kituo ${schoolNumber}` : `, ${form}`) +
          '. Unataka kubadilisha rekodi za kundi hili pekee? Rekodi za mitihani mingine hazitaguswa.')
        if (!confirmed) { setIsSaving(false); return }
        replaceExisting = true
      }

      const allRows = students.map((student) => category === 'NECTA' ? ({
        exam_number: student.student_number, exam_type: storedExamType, year, school_number: schoolNumber,
        sex: student.sex, points: student.points, division: student.division, subjects: student.subjects
      }) : ({
        student_number: student.student_number || null,
        student_name: student.student_name || null,
        exam_type: storedExamType,
        form, year,
        sex: student.sex || 'U',
        points: student.points || null,
        division: student.division || null,
        subjects: student.subjects && typeof student.subjects === 'object' && !Array.isArray(student.subjects) ? student.subjects : {}
      }))

      // SHULE import uses a narrowly scoped RPC that verifies the Secretary session
      // and safely accepts incomplete student fields without exposing table INSERT.
      if (category === 'SHULE') {
        const token = localStorage.getItem('mwiseco_admin_session')
        if (!token) throw new Error('Kikao cha Katibu kimeisha. Ingia tena kabla ya kuhifadhi.')
        const { data: importResult, error: importError } = await supabase.functions.invoke('mwiseco-admin-api', {
          body: {
            action: 'import_school_results',
            payload: {
              exam_type: storedExamType,
              form,
              year,
              school_number: targetSchoolNumber,
              rows: allRows,
              replace_existing: replaceExisting,
            },
          },
        })
        if (importError) throw new Error(importError.message || 'Imeshindikana kuhifadhi wanafunzi.')
        if (!importResult?.ok) throw new Error(importResult?.error || 'Imeshindikana kuhifadhi wanafunzi.')
        const inserted = Number(importResult?.data?.inserted ?? 0)
        if (inserted !== allRows.length) {
          throw new Error(`Seva imeripoti wanafunzi ${inserted} tu kati ya ${allRows.length}.`)
        }
        // Keep the results group visible in the Secretary results dashboard.
        const divisionCounts = { I: 0, II: 0, III: 0, IV: 0, '0': 0, REFERRED: 0 }
        let totalPoints = 0
        let passed = 0
        students.forEach(student => {
          const division = String(student.division || '').toUpperCase() as keyof typeof divisionCounts
          if (division in divisionCounts) divisionCounts[division]++
          if (division !== '0' && division !== 'REFERRED') passed++ // ABS remains included, matching the existing school summary
          totalPoints += Number(student.points) || 0
        })
        const centre = {
          school_number: 'S3375',
          exam_type: storedExamType,
          form,
          year,
          total_passed: passed,
          centre_gpa: students.length ? Number((totalPoints / students.length / 7).toFixed(4)) : 0,
          div_1: divisionCounts.I,
          div_2: divisionCounts.II,
          div_3: divisionCounts.III,
          div_4: divisionCounts.IV,
          div_0: divisionCounts['0'] + divisionCounts.REFERRED
        }
        const { data: summaryResult, error: centreError } = await supabase.functions.invoke('mwiseco-admin-api', {
          body: {
            action: 'save_exam_centre_summary',
            token: localStorage.getItem('mwiseco_admin_session') || '',
            payload: centre,
          },
        })
        if (centreError) throw new Error(`Matokeo yamehifadhiwa, lakini kundi halikuongezwa kwenye orodha: ${centreError.message}`)
        if (!summaryResult?.ok) throw new Error(`Matokeo yamehifadhiwa, lakini kundi halikuongezwa kwenye orodha: ${summaryResult?.error || 'Kosa lisilojulikana'}`)

        setNotice(`Imefanikiwa kuhifadhi wanafunzi wote ${inserted}.`)
        window.setTimeout(() => navigate('/dashboard/results'), 1200)
        return
      }

      // NECTA retains the existing upload path.
      if (replaceExisting) {
        const { error: deleteError } = await supabase.from(table).delete()
          .eq('exam_type', storedExamType).eq('year', year).eq('school_number', schoolNumber)
        if (deleteError) throw deleteError
      }
      const chunkSize = 50
      for (let i = 0; i < allRows.length; i += chunkSize) {
        const chunk = allRows.slice(i, i + chunkSize)
        const { error: insertError } = await supabase.from(table).insert(chunk)
        if (insertError) {
          throw new Error(`Kosa la Supabase (Wanafunzi ${i + 1} hadi ${i + chunk.length}): ${insertError.message} - ${insertError.details || ''}`)
        }
      }

      const divisionCounts = { I: 0, II: 0, III: 0, IV: 0, '0': 0, REFERRED: 0 }
      let totalPoints = 0, passed = 0
      students.forEach(student => {
        const div = student.division as keyof typeof divisionCounts
        if (div in divisionCounts) divisionCounts[div]++
        if (div !== '0' && div !== 'REFERRED') passed++
        totalPoints += Number(student.points) || 0
      })
      const centre = {
        school_number: schoolNumber || 'S3375', exam_type: storedExamType, year,
        total_passed: passed,
        centre_gpa: students.length ? Number((totalPoints / students.length / 7).toFixed(4)) : 0,
        div_1: divisionCounts.I, div_2: divisionCounts.II, div_3: divisionCounts.III,
        div_4: divisionCounts.IV, div_0: divisionCounts['0'] + divisionCounts.REFERRED
      }
      const { error: centreError } = await supabase.from('exam_centres').upsert(centre, { onConflict: 'school_number,exam_type,year,form' })
      if (centreError) throw new Error(`Kosa la exam_centres: ${centreError.message}`)
      
      setNotice(`Imefanikiwa kuhifadhi wanafunzi ${students.length}.`)
      window.setTimeout(() => navigate('/dashboard/results'), 1200)
    } catch (e) {
      const msg = e instanceof Error ? e.message : (typeof e === 'object' ? JSON.stringify(e) : 'Imeshindikana kuhifadhi matokeo.')
      setError(msg)
      alert(`KOSA: ${msg}`)
    } finally {
      setIsSaving(false)
    }
  }

  const reset = () => {
    setStep(1); setCategory(null); setExamType(''); setForm(''); setSchoolNumber('')
    setYear(String(new Date().getFullYear())); setFile(null); setStudents([]); setError(''); setNotice('')
  }

  const stepLabels = ['Aina ya matokeo', 'Mtihani / Kidato', 'Taarifa na Excel', 'Kagua na hifadhi']

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="rounded-2xl bg-gradient-to-br from-indigo-900 via-indigo-800 to-purple-900 p-6 sm:p-8 text-white shadow-lg">
          <button onClick={() => navigate('/dashboard/results')} className="mb-4 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-sm">‹ Rudi kwenye Matokeo</button>
          <div className="text-xs font-bold uppercase tracking-widest text-indigo-200">Pakia Matokeo</div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold">Pakia Matokeo kwa Excel</h1>
          <p className="mt-2 text-sm text-indigo-100">Pakua template, jaza somo na matokeo ya kila mwanafunzi, kisha kagua kabla ya kuhifadhi.</p>
        </div>

        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
          <div className="grid grid-cols-4 gap-2">
            {stepLabels.map((label, index) => {
              const number = index + 1, done = step > number, active = step === number
              return <div key={label} className="text-center">
                <div className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-emerald-500 text-white' : active ? 'bg-indigo-600 text-white ring-4 ring-indigo-100' : 'bg-slate-100 text-slate-400'}`}>{done ? '✓' : number}</div>
                <p className={`mt-2 hidden text-[10px] font-semibold sm:block ${active ? 'text-indigo-700' : 'text-slate-400'}`}>{label}</p>
              </div>
            })}
          </div>
        </div>

        {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">{error}</div>}
        {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">{notice}</div>}

        <div className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-6 shadow-sm">
          {step === 1 && <>
            <h2 className="text-lg font-bold text-slate-800">Hatua 1: Chagua aina ya matokeo</h2>
            <p className="mt-1 text-sm text-slate-500">Unataka kupakia matokeo ya NECTA au mitihani ya shule?</p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(['NECTA', 'SHULE'] as Category[]).map(item => <button key={item} onClick={() => { setCategory(item); setStep(2); setError('') }} className="rounded-xl border-2 border-slate-200 p-5 text-left hover:border-indigo-500 hover:bg-indigo-50">
                <span className="text-base font-bold text-slate-800">{item === 'NECTA' ? 'Matokeo ya NECTA' : 'Matokeo ya Shule'}</span>
                <span className="mt-1 block text-sm text-slate-500">{item === 'NECTA' ? 'CSEE au FTNA' : 'Mitihani ya ndani ya shule'}</span>
              </button>)}
            </div>
          </>}

          {step === 2 && <>
            <h2 className="text-lg font-bold text-slate-800">Hatua 2: Chagua mtihani</h2>
            {category === 'NECTA' ? <>
              <p className="mt-1 text-sm text-slate-500">Chagua aina ya mtihani wa NECTA.</p>
              <div className="mt-4 flex flex-wrap gap-3">{['CSEE', 'FTNA'].map(item => <button key={item} onClick={() => setExamType(item)} className={`rounded-xl border-2 px-6 py-3 font-bold ${examType === item ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>{item}</button>)}</div>
            </> : <>
              <label className="mt-4 block text-sm font-semibold text-slate-700">Aina ya mtihani</label>
              <select value={examType} onChange={e => setExamType(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm">
                <option value="">Chagua aina ya mtihani</option>{SCHOOL_EXAMS.map(item => <option key={item}>{item}</option>)}
              </select>
              <label className="mt-4 block text-sm font-semibold text-slate-700">Kidato</label>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{FORMS.map(item => <button key={item} onClick={() => setForm(item)} className={`rounded-xl border-2 p-3 text-sm font-bold ${form === item ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>{item}</button>)}</div>
            </>}
            <label className="mt-5 block text-sm font-semibold text-slate-700">Andika mwaka wa matokeo *</label>
            <input
              type="text"
              inputMode="numeric"
              value={year}
              onChange={e => setYear(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
              placeholder="Mfano: 2026"
              maxLength={4}
              required
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm"
            />
            <p className="mt-2 text-xs text-slate-500">Andika mwaka kwa mkono, mfano 2026. Matokeo yatatenganishwa kwa mwaka ulioandika.</p>
            <div className="mt-6 flex justify-between"><button onClick={() => setStep(1)} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">← Rudi</button><button disabled={!examType || !year || (category === 'SHULE' && !form)} onClick={() => setStep(3)} className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white disabled:opacity-40">Endelea →</button></div>
          </>}

          {step === 3 && <>
            <h2 className="text-lg font-bold text-slate-800">Hatua 3: Jaza taarifa na pakia Excel</h2>
            <p className="mt-1 text-sm text-slate-500">Mtihani: <b>{titleExam}</b>{category === 'SHULE' ? ` · ${form}` : ''}</p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {category === 'NECTA' && <div><label className="text-sm font-semibold text-slate-700">Namba ya kituo *</label><input value={schoolNumber} onChange={e => setSchoolNumber(e.target.value)} placeholder="Mfano S3375" className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" /></div>}
              <div><label className="text-sm font-semibold text-slate-700">Mwaka uliochaguliwa</label><div className="mt-1 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-sm font-bold text-indigo-800">{year}</div></div>
            </div>
            <div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
              <h3 className="font-bold text-indigo-900">1. Pakua template ya Excel</h3>
              <p className="mt-1 text-sm text-indigo-800">{category === 'NECTA' ? 'Jaza namba ya mtihani, jinsia, division, points, somo na daraja. NECTA haina safu ya alama za somo.' : 'Jaza namba na jina la mwanafunzi, jinsia, division, points, somo, daraja na alama za somo.'}</p>
              <button onClick={downloadTemplate} className="mt-3 rounded-lg border border-indigo-200 bg-white px-4 py-2 text-sm font-bold text-indigo-700">⬇ Pakua Template ya Excel (.xlsx)</button>
            </div>
            <div className="mt-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <h3 className="font-bold text-slate-800">2. Chagua faili la Excel</h3>
              <p className="mt-1 text-xs text-slate-500">Faili la .xlsx pekee · Kiwango cha juu 10MB</p>
              <input ref={fileInputRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={e => void selectFile(e.target.files?.[0])} className="mt-4 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-4 file:py-2 file:font-semibold file:text-white" />
              {isReading && <p className="mt-3 text-sm font-semibold text-indigo-700">Inasoma Excel...</p>}
            </div>
            <div className="mt-6 flex justify-between"><button onClick={() => setStep(2)} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">← Rudi</button><button disabled={!schoolNumber.trim() && category === 'NECTA' || !year.trim()} onClick={() => { setError(''); if (file && students.length) setStep(4) }} className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white disabled:opacity-40">Endelea →</button></div>
          </>}

          {step === 4 && <>
            <h2 className="text-lg font-bold text-slate-800">Hatua 4: Kagua matokeo kabla ya kuhifadhi</h2>
            <div className="mt-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
              <p><b>Aina:</b> {category}</p><p><b>Mtihani:</b> {titleExam}</p>{category === 'SHULE' ? <p><b>Kidato:</b> {form}</p> : <p><b>Kituo:</b> {schoolNumber}</p>}<p><b>Mwaka:</b> {year}</p><p><b>Faili:</b> {file?.name}</p><p><b>Wanafunzi:</b> {students.length}</p><p><b>Wasio na namba rasmi:</b> {students.filter(s => !s.student_number).length}</p><p><b>Masomo yote:</b> {students.reduce((n, s) => n + Object.keys(s.subjects).length, 0)}</p>
            </div>
            <div className="mt-4 max-h-72 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs"><thead className="sticky top-0 bg-slate-100"><tr><th className="p-3">#</th><th className="p-3">Namba / Jina</th><th className="p-3">Division</th><th className="p-3">Masomo</th></tr></thead><tbody>{students.slice(0, 100).map((student, i) => <tr key={student.key} className="border-t border-slate-100"><td className="p-3">{i + 1}</td><td className="p-3">{student.student_number}<br />{student.student_name}</td><td className="p-3">{student.division}</td><td className="p-3">{Object.keys(student.subjects).length}</td></tr>)}</tbody></table>
              {students.length > 100 && <p className="p-3 text-center text-slate-500">Inaonyesha wanafunzi 100 wa kwanza kati ya {students.length}.</p>}
            </div>
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Ukithibitisha, mfumo utahifadhi matokeo ya kundi hili. Ikiwa kundi hilo tayari lipo, utaulizwa kabla ya kubadilisha rekodi zake.</div>
            <div className="mt-6 flex flex-wrap justify-between gap-2"><button onClick={() => setStep(3)} disabled={isSaving} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">← Rudi kurekebisha</button><button onClick={uploadResults} disabled={isSaving} className="rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white disabled:opacity-50">{isSaving ? 'Inahifadhi...' : 'Thibitisha na Hifadhi Matokeo'}</button></div>
          </>}
        </div>
        <button onClick={reset} className="text-sm font-semibold text-slate-500 underline">Anza upya</button>
      </div>
    </AppLayout>
  )
}
