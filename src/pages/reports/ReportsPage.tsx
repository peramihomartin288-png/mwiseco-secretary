import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'
import ReportInfoForm from './ReportInfoForm'
import ReportPreview from './ReportPreview'
import { studentIdentityKey } from '../../lib/studentSort'
import SchoolReportsPanel from './SchoolReportsPanel'

type Student = {
  student_number: string; student_name: string; form: string; year: string; sex: string;
  subjects?: Record<string, unknown> | null; points?: string; division?: string; rankPoints?: number; rankMarks?: number; gpa?: number;
}
type ExamGroup = { exam_type: string; form: string; count: number }
type ExamSourceRow = { exam_type: string; form: string; student_number: string | null }
type ResultSourceRow = Student & { exam_type: string; subjects: Record<string, unknown> | null }

const DIVISION_ORDER: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, '0': 5 }
const GRADE_POINTS: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, F: 5 }

function getSubjectMark(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const candidate = record.wastani ?? record.average ?? record.mark ?? record.score ?? record.marks
    if (candidate === null || candidate === undefined || String(candidate).trim() === '') return null
    const n = Number(candidate)
    return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null
  }
  const raw = String(value ?? '').trim().toUpperCase()
  if (!raw || ['ABS','ABSENT','INC','INCOMPLETE','-','--'].includes(raw)) return null
  const candidate = raw.includes('|') ? raw.split('|').pop()?.trim() : raw
  const n = Number(candidate)
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null
}

function getSubjectGrade(mark: number, explicit?: unknown): string {
  const grade = String(explicit ?? '').trim().toUpperCase()
  if (GRADE_POINTS[grade] !== undefined) return grade
  return mark >= 75 ? 'A' : mark >= 65 ? 'B' : mark >= 45 ? 'C' : mark >= 30 ? 'D' : 'F'
}

function calculateBestSeven(subjects: Record<string, unknown>) {
  const best = Object.values(subjects || {}).flatMap((value) => {
    const mark = getSubjectMark(value)
    if (mark === null) return []
    const explicitGrade = value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>).grade
      : undefined
    const grade = getSubjectGrade(mark, explicitGrade)
    return [{ mark, points: GRADE_POINTS[grade] }]
  }).sort((a, b) => a.points - b.points || b.mark - a.mark).slice(0, 7)
  const totalMarks = best.reduce((sum, item) => sum + item.mark, 0)
  if (best.length === 0) return { points: 0, totalMarks: 0, division: 'ABS', gpa: 0 }
  const points = best.reduce((sum, item) => sum + item.points, 0) + (7 - best.length) * GRADE_POINTS.F
  const division = points <= 17 ? 'I' : points <= 21 ? 'II' : points <= 25 ? 'III' : points <= 33 ? 'IV' : '0'
  return { points, totalMarks, division, gpa: points / 7 }
}

function compareReportStudents(a: Student, b: Student): number {
  const divisionDifference = (DIVISION_ORDER[a.division || '0'] ?? 5) - (DIVISION_ORDER[b.division || '0'] ?? 5)
  if (divisionDifference) return divisionDifference
  const pointsDifference = (a.rankPoints ?? 35) - (b.rankPoints ?? 35)
  if (pointsDifference) return pointsDifference
  const marksDifference = (b.rankMarks ?? 0) - (a.rankMarks ?? 0)
  if (marksDifference) return marksDifference
  return String(a.student_name || '').localeCompare(String(b.student_name || ''), 'en', { sensitivity: 'base' })
}

export default function ReportsPage() {
  const navigate = useNavigate()
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [examGroups, setExamGroups] = useState<ExamGroup[]>([])
  const [loadingGroups, setLoadingGroups] = useState(true)

  const [selectedExam, setSelectedExam] = useState<ExamGroup | null>(null)
  const [students, setStudents] = useState<Student[]>([])
  const [loadingStudents, setLoadingStudents] = useState(false)
  const [error, setError] = useState('')
  const [studentSearch, setStudentSearch] = useState('')
  const [divisionFilter, setDivisionFilter] = useState('ALL')
  const [gpaFilter, setGpaFilter] = useState('ALL')
  const [zipStartNumber, setZipStartNumber] = useState('')
  const [zipEndNumber, setZipEndNumber] = useState('')
  const [zipRangeError, setZipRangeError] = useState('')

  const [isInfoSaved, setIsInfoSaved] = useState(false)
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [step, setStep] = useState<'exams' | 'students' | 'info' | 'report'>('exams')
  useEffect(() => {
    const fetchExams = async () => {
      setLoadingGroups(true)
      const examRows: ExamSourceRow[] = []
      let examsError: { message: string } | null = null
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.from('results_school')
          .select('exam_type, form, student_number')
          .eq('year', year).order('id', { ascending: true }).range(offset, offset + 999)
        if (error) {
          examsError = error
          break
        }
        const page = (data || []) as ExamSourceRow[]
        examRows.push(...page)
        if (page.length < 1000) break
      }

      if (examsError) {
        setError(`Imeshindikana kupata orodha ya mitihani: ${examsError.message}`)
        setExamGroups([])
      } else {
        setError('')
        const groups = new Map<string, { exam_type: string, form: string, studentNumbers: Set<string> }>()
        examRows.forEach((d) => {
          let displayExam = d.exam_type
          if (d.exam_type === 'March' || d.exam_type === 'June') displayExam = 'Terminal'
          else if (d.exam_type === 'October' || d.exam_type === 'December' || d.exam_type === 'Midannual' || d.exam_type === 'Annual') displayExam = 'Annual'
          
          const key = `${displayExam}-${d.form}`
          if (!groups.has(key)) groups.set(key, { exam_type: displayExam, form: d.form, studentNumbers: new Set<string>() })
          if (d.student_number) groups.get(key)!.studentNumbers.add(String(d.student_number))
        })
        setExamGroups(Array.from(groups.values()).map(({ studentNumbers, ...group }) => ({ ...group, count: studentNumbers.size })).sort((a, b) => a.exam_type.localeCompare(b.exam_type)))
      }
      setLoadingGroups(false)
    }
    fetchExams()
  }, [year])

  const handleSelectExam = async (group: ExamGroup) => {
    setSelectedExam(group)
    setStep('students')
    setLoadingStudents(true)
    setError('')
    setStudents([])

    // Kagua kama Report Info ipo na onyesha kosa la database badala ya kuzima ZIP kimya.
    const { data: infoData, error: infoError } = await supabase.from('report_info')
      .select('id').eq('form', group.form).eq('exam_type', group.exam_type).eq('year', year).limit(1)
    setIsInfoSaved(!infoError && !!infoData && infoData.length > 0)
    if (infoError) setError(`Imeshindikana kuthibitisha taarifa za ripoti: ${infoError.message}`)

    let examTypes: string[] = []
    if (group.exam_type === 'Terminal') examTypes = ['March', 'June']
    else if (group.exam_type === 'Annual') examTypes = ['Midannual', 'Annual']
    else examTypes = [group.exam_type]

    const allResultRows: ResultSourceRow[] = []
    let resultError: { message: string } | null = null
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from('results_school')
        .select('student_number, student_name, form, year, sex, exam_type, subjects, points, division')
        .eq('form', group.form).eq('year', year).in('exam_type', examTypes)
        .order('id', { ascending: true }).range(offset, offset + 999)
      if (error) {
        resultError = error
        break
      }
      const page = (data || []) as ResultSourceRow[]
      allResultRows.push(...page)
      if (page.length < 1000) break
    }

    if (resultError) setError(resultError.message)
    else {
      const grouped = new Map<string, ResultSourceRow[]>()
      allResultRows.forEach((s) => {
        const key = studentIdentityKey(s)
        if (!grouped.has(key)) grouped.set(key, [])
        grouped.get(key)!.push(s)
      })

      const combinedStudents: Student[] = []
      grouped.forEach((records) => {
        const first = records[0]
        
        // Hesabu masomo saba bora kwa kila mwanafunzi; masomo yanayokosekana yanajazwa F.
        if (examTypes.length === 1) {
          const subjects = records[0].subjects || {}
          const best7 = calculateBestSeven(subjects)
          combinedStudents.push({
            ...first,
            subjects,
            points: String(best7.points),
            division: best7.division,
            rankPoints: best7.points,
            rankMarks: best7.totalMarks,
            gpa: best7.gpa,
          })
        } else {
          const combinedSubjects: Record<string, { m1: number; m2: number; hasM1: boolean; hasM2: boolean; wastani: number | null; grade: string; string: string }> = {}

          records.forEach((rec) => {
            Object.entries(rec.subjects || {}).forEach(([subj, val]) => {
              const num = getSubjectMark(val)
              if (num === null) return
              if (!combinedSubjects[subj]) combinedSubjects[subj] = { m1: 0, m2: 0, hasM1: false, hasM2: false, wastani: null, grade: '', string: 'ABS' }
              if (rec.exam_type === 'March' || rec.exam_type === 'October' || rec.exam_type === 'Midannual') {
                combinedSubjects[subj].m1 = num
                combinedSubjects[subj].hasM1 = true
              }
              if (rec.exam_type === 'June' || rec.exam_type === 'December' || rec.exam_type === 'Annual') {
                combinedSubjects[subj].m2 = num
                combinedSubjects[subj].hasM2 = true
              }
            })
          })

          Object.values(combinedSubjects).forEach((item) => {
            const periods = Number(item.hasM1) + Number(item.hasM2)
            if (!periods) {
              item.wastani = null
              item.grade = ''
              item.string = 'ABS'
              return
            }
            const total = (item.hasM1 ? item.m1 : 0) + (item.hasM2 ? item.m2 : 0)
            const avg = total / periods
            const grade = getSubjectGrade(avg)
            item.wastani = avg
            item.grade = grade
            item.string = `${grade} | ${avg.toFixed(0)}`
          })

          const best7 = calculateBestSeven(combinedSubjects)
          combinedStudents.push({
            ...first,
            subjects: combinedSubjects,
            points: String(best7.points),
            division: best7.division,
            rankPoints: best7.points,
            rankMarks: best7.totalMarks,
            gpa: best7.gpa,
          })
        }
      })
      setStudents(combinedStudents.sort(compareReportStudents))
    }
    setLoadingStudents(false)
  }

  const rankedStudents = useMemo(() => [...students].sort(compareReportStudents), [students])
  const visibleStudents = useMemo(() => {
    const query = studentSearch.trim().toLocaleLowerCase()
    return rankedStudents.filter(student => {
      const matchesSearch = !query ||
        String(student.student_name || '').toLocaleLowerCase().includes(query) ||
        String(student.student_number || '').toLocaleLowerCase().includes(query)
      const matchesDivision = divisionFilter === 'ALL' || (student.division || '0') === divisionFilter
      const gpa = Number(student.gpa ?? 0)
      const matchesGpa = gpaFilter === 'ALL' ||
        (gpaFilter === '1-2' && gpa >= 1 && gpa <= 2) ||
        (gpaFilter === '2-3' && gpa > 2 && gpa <= 3) ||
        (gpaFilter === '3-4' && gpa > 3 && gpa <= 4) ||
        (gpaFilter === '4-5' && gpa > 4 && gpa <= 5)
      return matchesSearch && matchesDivision && matchesGpa
    })
  }, [rankedStudents, studentSearch, divisionFilter, gpaFilter])

  const handleSelectStudent = (s: Student) => {
    setSelectedStudent(s)
    setStep('report')
  }

  const handleDownloadClassZip = () => {
    if (!rankedStudents.length || !isInfoSaved || loadingStudents) return
    const start = zipStartNumber.trim().toUpperCase()
    const end = zipEndNumber.trim().toUpperCase()
    const parseNumber = (value: string) => {
      const match = value.match(/^(.+\/)(\d+)$/)
      return match ? { prefix: match[1], sequence: Number(match[2]) } : null
    }
    const first = parseNumber(start)
    const last = parseNumber(end)
    if (!first || !last || first.prefix !== last.prefix) {
      setZipRangeError('Tumia muundo sahihi, mfano S3375/0001 hadi S3375/0050.')
      return
    }
    if (last.sequence < first.sequence) {
      setZipRangeError('Namba ya mwisho lazima iwe kubwa au sawa na namba ya mwanzo.')
      return
    }
    if (last.sequence - first.sequence + 1 > 100) {
      setZipRangeError('Kikomo ni wanafunzi 100 kwa ZIP moja. Chagua kiwango kisichozidi 100.')
      return
    }
    // Export the requested registration range in numeric order, not academic ranking order.
    const selected = rankedStudents.filter(student => {
      const number = String(student.student_number || '').trim().toUpperCase()
      const parsed = parseNumber(number)
      return parsed?.prefix === first.prefix && parsed.sequence >= first.sequence && parsed.sequence <= last.sequence
    }).sort((a, b) => {
      const aNumber = parseNumber(String(a.student_number || '').trim().toUpperCase())
      const bNumber = parseNumber(String(b.student_number || '').trim().toUpperCase())
      return (aNumber?.sequence ?? 0) - (bNumber?.sequence ?? 0)
    })
    if (!selected.length) {
      setZipRangeError('Hakuna wanafunzi waliopatikana ndani ya namba ulizochagua.')
      return
    }
    if (selected.length > 100) {
      setZipRangeError('ZIP moja haiwezi kuzidi wanafunzi 100.')
      return
    }
    setZipRangeError('')
    navigate('/dashboard/reports/export', {
      state: { students: selected, exam: selectedExam.exam_type, form: selectedExam.form, year, rangeStart: start, rangeEnd: end },
    })
  }

  const onInfoSaved = () => {
    setIsInfoSaved(true)
    setStep('students')
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5 p-4">
        <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-900 to-blue-900 p-6 text-white shadow-lg print:hidden">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-200">MWISECO · Secretary</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Tengeneza Ripoti</h1>
        </div>

        <SchoolReportsPanel results={step === 'students' ? rankedStudents : []} resultTitle={selectedExam ? selectedExam.exam_type + ' · ' + selectedExam.form + ' · ' + year : ''} />

        {step === 'exams' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-white p-4 rounded-2xl shadow-sm border">
              <span className="font-semibold text-slate-700">Mwaka:</span>
              <input value={year} onChange={e => setYear(e.target.value)} className="rounded-xl border p-2 text-sm w-32" />
            </div>
            {loadingGroups ? (
              <div className="p-8 text-center text-slate-500">Inatafuta mitihani...</div>
            ) : error ? (
              <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">{error}</div>
            ) : examGroups.length === 0 ? (
              <div className="p-8 text-center text-slate-500 bg-white rounded-2xl border">Hakuna matokeo yaliyowekwa kwa mwaka huu.</div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                {examGroups.map((g, i) => (
                  <button key={i} onClick={() => handleSelectExam(g)} className="bg-white rounded-2xl border border-slate-200 p-5 text-left hover:border-indigo-500 hover:shadow-md transition">
                    <h3 className="font-bold text-lg text-indigo-900">{g.exam_type}</h3>
                    <p className="text-sm text-slate-500 mt-1">{g.form}</p>
                    <p className="text-xs text-slate-400 mt-2">{g.count} wanafunzi</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 'students' && selectedExam && (
          <div className="space-y-4">
            <button onClick={() => { setStep('exams'); setSelectedExam(null); setStudents([]) }} className="text-sm font-bold text-indigo-700 hover:underline">
              ← Rudi kwenye mitihani
            </button>
            
            <div className={`rounded-2xl border p-4 flex items-center justify-between shadow-sm ${isInfoSaved ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
              <div>
                <h3 className={`font-bold ${isInfoSaved ? 'text-emerald-900' : 'text-amber-900'}`}>
                  {isInfoSaved ? 'Taarifa za Ripoti Zimejazwa' : 'Taarifa za Ripoti Hazijajazwa'}
                </h3>
                <p className={`text-xs ${isInfoSaved ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {isInfoSaved ? 'Unaweza kuanza kutengeneza ripoti za wanafunzi.' : 'Tafadhali jaza taarifa za ripoti kwanza kabla ya kuendelea.'}
                </p>
              </div>
              <button onClick={() => setStep('info')} className={`rounded-xl px-4 py-2 text-sm font-bold text-white ${isInfoSaved ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'}`}>
                {isInfoSaved ? 'Badilisha Taarifa' : 'Jaza Taarifa'}
              </button>
            </div>

            <div className="rounded-2xl border bg-white shadow-sm overflow-hidden">
              <div className="space-y-3 border-b bg-slate-50 p-4">
                <div>
                  <h2 className="font-bold text-slate-800">{selectedExam.exam_type} · {selectedExam.form} · {year}</h2>
                  <p className="text-xs text-slate-500">Wanafunzi {visibleStudents.length} kati ya {rankedStudents.length}</p>
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  <label className="block text-xs font-semibold text-slate-600">
                    Tafuta mwanafunzi
                    <div className="mt-1 flex items-center gap-2 rounded-xl border bg-white px-3 py-2.5">
                      <span aria-hidden="true">⌕</span>
                      <input value={studentSearch} onChange={e => setStudentSearch(e.target.value)} placeholder="Jina au namba ya mwanafunzi..." className="w-full bg-transparent text-sm outline-none" />
                    </div>
                  </label>
                  <label className="block text-xs font-semibold text-slate-600">
                    Chuja kwa Division
                    <select value={divisionFilter} onChange={e => setDivisionFilter(e.target.value)} className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm">
                      <option value="ALL">Division zote</option>
                      <option value="I">Division I</option>
                      <option value="II">Division II</option>
                      <option value="III">Division III</option>
                      <option value="IV">Division IV</option>
                      <option value="0">Division 0</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-600">
                    Chuja kwa GPA
                    <select value={gpaFilter} onChange={e => setGpaFilter(e.target.value)} className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm">
                      <option value="ALL">GPA zote</option>
                      <option value="1-2">1.00 – 2.00</option>
                      <option value="2-3">2.01 – 3.00</option>
                      <option value="3-4">3.01 – 4.00</option>
                      <option value="4-5">4.01 – 5.00</option>
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  
                  <p className="text-xs text-slate-500">Mpangilio: Division bora → Points chache → jumla kubwa ya alama saba bora → alfabeti A–Z.</p>
                  <button type="button" onClick={() => { setStudentSearch(''); setDivisionFilter('ALL'); setGpaFilter('ALL') }} className="rounded-lg border bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">Ondoa filter zote</button>
                  <div className="w-full rounded-xl border border-indigo-200 bg-indigo-50 p-3">
                    <p className="text-sm font-bold text-indigo-950">Pakua ripoti kwa namba za wanafunzi (ZIP)</p>
                    <p className="mt-1 text-xs text-indigo-800">Weka namba ya mwanzo na ya mwisho. Kila ZIP ina kiwango cha juu cha wanafunzi 100.</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <label className="text-xs font-semibold text-slate-700">Kuanzia namba
                        <input value={zipStartNumber} onChange={e => { setZipStartNumber(e.target.value.toUpperCase()); setZipRangeError('') }} placeholder="S3375/0001" className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal" />
                      </label>
                      <label className="text-xs font-semibold text-slate-700">Mpaka namba
                        <input value={zipEndNumber} onChange={e => { setZipEndNumber(e.target.value.toUpperCase()); setZipRangeError('') }} placeholder="S3375/0050" className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal" />
                      </label>
                    </div>
                    {zipRangeError && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{zipRangeError}</p>}
                    <button type="button" onClick={handleDownloadClassZip} disabled={!isInfoSaved || rankedStudents.length === 0 || loadingStudents || !zipStartNumber.trim() || !zipEndNumber.trim()} className="mt-3 w-full rounded-lg bg-indigo-700 px-3 py-3 text-sm font-bold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-40">Tengeneza ZIP ya namba hizi (kiwango cha juu 100)</button>
                  </div>
                </div>
              </div>
              {loadingStudents ? (
                <div className="p-8 text-center">Inatafuta wanafunzi...</div>
              ) : error ? (
                <div className="p-4 text-red-600 bg-red-50">{error}</div>
              ) : (
                <div className="divide-y max-h-[600px] overflow-y-auto">
                  {visibleStudents.map((s) => (
                    <div key={s.student_number} className="flex items-center justify-between p-4 hover:bg-slate-50">
                      <div>
                        <p className="text-xs text-slate-500">Nafasi ya {rankedStudents.findIndex(item => studentIdentityKey(item) === studentIdentityKey(s)) + 1} · {s.student_number}</p>
                        <p className="mt-1 text-xs text-slate-600">Division <strong>{s.division}</strong> · Points <strong>{s.rankPoints ?? s.points}</strong> · GPA <strong>{Number(s.gpa ?? 0).toFixed(2)}</strong></p>
                        <p className="font-semibold text-slate-800">{s.student_name}</p>
                      </div>
                      <button 
                        onClick={() => handleSelectStudent(s)} 
                        disabled={!isInfoSaved}
                        className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Tengeneza Ripoti
                      </button>
                    </div>
                  ))}
                  {visibleStudents.length === 0 && (
                    <div className="p-8 text-center text-sm text-slate-500">Hakuna mwanafunzi aliyepatikana kwa utafutaji au filter hizi.</div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {step === 'info' && selectedExam && (
          <div className="space-y-4">
            <button onClick={() => setStep('students')} className="text-sm text-indigo-700 font-bold hover:underline">← Rudi kwenye orodha</button>
            <ReportInfoForm 
              exam={selectedExam.exam_type} 
              form={selectedExam.form} 
              year={year} 
              onSaved={onInfoSaved} 
            />
          </div>
        )}

        {step === 'report' && selectedStudent && selectedExam && (
          <ReportPreview 
            student={selectedStudent} 
            exam={selectedExam.exam_type} 
            form={selectedExam.form} 
            year={year} 
            onBack={() => setStep('students')} 
          />
        )}
      </div>
    </AppLayout>
  )
}
