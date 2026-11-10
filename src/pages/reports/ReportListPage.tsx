import { useEffect, useMemo, useState } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'
import ReportPreview from './ReportPreview'
import { studentIdentityKey } from '../../lib/studentSort'

type Student = {
  student_number: string
  student_name: string
  form: string
  year: string
  sex: string
  subjects?: any
  points?: string
  division?: string
  gpa?: number | string
  totalMarks?: number
}

const DIVISION_ORDER: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, '0': 5, FAIL: 5 }
const GRADE_POINTS: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, F: 5 }

function readMark(value: any): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (value && typeof value === 'object') {
    const candidate = value.wastani ?? value.average ?? value.mark ?? value.marks ?? value.score ?? value.total ?? value.m1
    const parsed = Number(candidate)
    return Number.isFinite(parsed) ? parsed : 0
  }
  const raw = String(value ?? '').trim()
  if (!raw) return 0
  const firstPart = raw.includes('|') ? raw.split('|').pop()?.trim() || '' : raw
  const parsed = Number(firstPart)
  return Number.isFinite(parsed) ? parsed : 0
}

function getGrade(mark: number): string {
  return mark >= 75 ? 'A' : mark >= 65 ? 'B' : mark >= 45 ? 'C' : mark >= 30 ? 'D' : 'F'
}

function getDivision(points: number): string {
  return points <= 17 ? 'I' : points <= 21 ? 'II' : points <= 25 ? 'III' : points <= 33 ? 'IV' : '0'
}

function getBestSeven(subjects: Record<string, any>) {
  const entries = Object.entries(subjects || {}).map(([name, value]) => {
    const mark = readMark(value)
    const grade = value && typeof value === 'object' && value.grade ? String(value.grade).toUpperCase() : getGrade(mark)
    return { name, mark, points: GRADE_POINTS[grade] ?? GRADE_POINTS[getGrade(mark)] }
  }).sort((a, b) => a.points - b.points || b.mark - a.mark)
  const best = entries.slice(0, 7)
  const totalMarks = best.reduce((sum, item) => sum + item.mark, 0)
  if (best.length === 0) return { points: 0, totalMarks: 0, division: 'ABS' }
  const points = best.reduce((sum, item) => sum + item.points, 0) + (7 - best.length) * GRADE_POINTS.F
  const division = getDivision(points)
  return { points, totalMarks, division }
}

function getGpa(student: Student): number {
  const value = Number(student.gpa)
  if (Number.isFinite(value) && value > 0) return value
  const points = Number(student.points)
  return Number.isFinite(points) ? points / 7 : 0
}

function compareStudents(a: Student, b: Student): number {
  const divisionDifference = (DIVISION_ORDER[a.division || '0'] ?? 5) - (DIVISION_ORDER[b.division || '0'] ?? 5)
  if (divisionDifference !== 0) return divisionDifference
  const pointDifference = Number(a.points ?? 35) - Number(b.points ?? 35)
  if (pointDifference !== 0) return pointDifference
  const markDifference = Number(b.totalMarks ?? 0) - Number(a.totalMarks ?? 0)
  if (markDifference !== 0) return markDifference
  return a.student_name.localeCompare(b.student_name, 'en', { sensitivity: 'base' })
}

export default function ReportListPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const form = searchParams.get('form') || ''
  const exam = searchParams.get('exam') || ''
  const year = searchParams.get('year') || ''

  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [search, setSearch] = useState('')
  const [divisionFilter, setDivisionFilter] = useState('ALL')
  const [gpaFilter, setGpaFilter] = useState('ALL')

  useEffect(() => {
    const fetchStudents = async () => {
      if (!form || !exam || !year) {
        setLoading(false)
        return
      }
      setLoading(true)
      setError('')

      let examTypes: string[] = []
      if (exam === 'Terminal') examTypes = ['March', 'June']
      else if (exam === 'Annual') examTypes = ['Midannual', 'Annual']
      else examTypes = [exam]

      const { data, error } = await supabase.from('results_school')
        .select('student_number, student_name, form, year, sex, exam_type, subjects, points, division, gpa')
        .eq('form', form).eq('year', year).in('exam_type', examTypes)
        .order('student_number', { ascending: true }).limit(10000)

      if (error) {
        setError(error.message)
      } else if (data) {
        const grouped = new Map<string, any[]>()
        data.forEach((s: any) => {
          const key = studentIdentityKey(s)
          if (!grouped.has(key)) grouped.set(key, [])
          grouped.get(key)!.push(s)
        })

        const combinedStudents: Student[] = []
        grouped.forEach((records) => {
          const first = records[0]
          let finalSubjects: Record<string, any> = {}

          if (examTypes.length === 1) {
            finalSubjects = first.subjects || {}
          } else {
            const combinedSubjects: Record<string, { m1: number; m2: number; hasM1: boolean; hasM2: boolean; wastani: number; grade: string }> = {}
            records.forEach((rec: any) => {
              Object.entries(rec.subjects || {}).forEach(([subj, val]: [string, any]) => {
                const mark = readMark(val)
                if (!combinedSubjects[subj]) combinedSubjects[subj] = { m1: 0, m2: 0, hasM1: false, hasM2: false, wastani: 0, grade: 'F' }
                if (rec.exam_type === examTypes[0]) { combinedSubjects[subj].m1 = mark; combinedSubjects[subj].hasM1 = true }
                if (rec.exam_type === examTypes[1]) { combinedSubjects[subj].m2 = mark; combinedSubjects[subj].hasM2 = true }
              })
            })
            Object.entries(combinedSubjects).forEach(([subj, item]) => {
              const avg = ((item.hasM1 ? item.m1 : 0) + (item.hasM2 ? item.m2 : 0)) / 2
              const grade = getGrade(avg)
              finalSubjects[subj] = { ...item, wastani: avg, grade }
            })
          }

          const best7 = getBestSeven(finalSubjects)
          const division = best7.division
          combinedStudents.push({
            ...first,
            subjects: finalSubjects,
            points: String(best7.points),
            division,
            gpa: best7.points / 7,
            totalMarks: best7.totalMarks,
          })
        })

        setStudents(combinedStudents.sort(compareStudents))
      }
      setLoading(false)
    }
    fetchStudents()
  }, [form, exam, year])

  const rankedStudents = useMemo(() => [...students].sort(compareStudents), [students])
  const rankByStudent = useMemo(() => {
    const ranks = new Map<string, number>()
    rankedStudents.forEach((student, index) => ranks.set(studentIdentityKey(student), index + 1))
    return ranks
  }, [rankedStudents])

  const visibleStudents = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return rankedStudents.filter(student => {
      const matchesSearch = !query ||
        student.student_name.toLocaleLowerCase().includes(query) ||
        student.student_number.toLocaleLowerCase().includes(query)
      const matchesDivision = divisionFilter === 'ALL' || (student.division || '0') === divisionFilter
      const gpa = getGpa(student)
      const matchesGpa = gpaFilter === 'ALL' ||
        (gpaFilter === '1-1.5' && gpa >= 1 && gpa <= 1.5) ||
        (gpaFilter === '1.51-2' && gpa > 1.5 && gpa <= 2) ||
        (gpaFilter === '2.01-2.5' && gpa > 2 && gpa <= 2.5) ||
        (gpaFilter === '2.51-3' && gpa > 2.5 && gpa <= 3) ||
        (gpaFilter === '3.01-3.5' && gpa > 3 && gpa <= 3.5) ||
        (gpaFilter === '3.51-5' && gpa > 3.5 && gpa <= 5)
      return matchesSearch && matchesDivision && matchesGpa
    })
  }, [rankedStudents, search, divisionFilter, gpaFilter])

  if (selectedStudent) {
    return <ReportPreview student={selectedStudent} exam={exam} form={form} year={year} onBack={() => setSelectedStudent(null)} />
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Orodha ya Wanafunzi</h1>
            <p className="text-sm text-slate-500">{form} · {exam} · {year}</p>
          </div>
          <button onClick={() => navigate(-1)} className="rounded-lg border px-4 py-2 text-sm font-semibold">← Rudi</button>
        </div>

        {loading ? (
          <div className="p-8 text-center">Inatafuta wanafunzi...</div>
        ) : error ? (
          <div className="rounded-xl bg-red-50 p-4 text-red-700">{error}</div>
        ) : (
          <>
            <section className="space-y-4 rounded-2xl border bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-3 md:flex-row">
                <div className="relative min-w-0 flex-1">
                  <label htmlFor="report-student-search" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Tafuta mwanafunzi</label>
                  <div className="flex items-center gap-2 rounded-xl border px-3 py-2.5 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-100">
                    <span aria-hidden="true" className="text-slate-400">⌕</span>
                    <input
                      id="report-student-search"
                      type="search"
                      value={search}
                      onChange={event => setSearch(event.target.value)}
                      placeholder="Andika jina au namba ya mwanafunzi..."
                      className="w-full bg-transparent text-sm outline-none"
                    />
                  </div>
                </div>
                <div className="w-full md:w-52">
                  <label htmlFor="report-division-filter" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Chuja kwa Division</label>
                  <select id="report-division-filter" value={divisionFilter} onChange={event => setDivisionFilter(event.target.value)} className="w-full rounded-xl border bg-white px-3 py-3 text-sm">
                    <option value="ALL">Division zote</option>
                    <option value="I">Division I</option>
                    <option value="II">Division II</option>
                    <option value="III">Division III</option>
                    <option value="IV">Division IV</option>
                    <option value="0">Division 0</option>
                  </select>
                </div>
                <div className="w-full md:w-52">
                  <label htmlFor="report-gpa-filter" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Chuja kwa GPA</label>
                  <select id="report-gpa-filter" value={gpaFilter} onChange={event => setGpaFilter(event.target.value)} className="w-full rounded-xl border bg-white px-3 py-3 text-sm">
                    <option value="ALL">GPA zote</option>
                    <option value="1-1.5">1.00 – 1.50</option>
                    <option value="1.51-2">1.51 – 2.00</option>
                    <option value="2.01-2.5">2.01 – 2.50</option>
                    <option value="2.51-3">2.51 – 3.00</option>
                    <option value="3.01-3.5">3.01 – 3.50</option>
                    <option value="3.51-5">3.51 – 5.00</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <p className="text-sm text-slate-600">
                  Inaonyesha <strong className="text-slate-900">{visibleStudents.length}</strong> kati ya <strong className="text-slate-900">{rankedStudents.length}</strong> wanafunzi
                </p>
                <button
                  type="button"
                  onClick={() => { setSearch(''); setDivisionFilter('ALL'); setGpaFilter('ALL') }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  ↺ Ondoa filter zote
                </button>
              </div>
              <p className="text-xs text-slate-500">Mpangilio: Division bora, Points chache, jumla kubwa ya alama saba bora, kisha alfabeti (A–Z).</p>
            </section>

            <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
              {visibleStudents.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="font-semibold text-slate-700">Hakuna mwanafunzi aliyepatikana</p>
                  <p className="mt-1 text-sm text-slate-500">Badilisha maneno ya utafutaji au filter ulizochagua.</p>
                </div>
              ) : (
                <div className="max-h-[700px] divide-y overflow-y-auto">
                  {visibleStudents.map(student => (
                    <div key={studentIdentityKey(student)} className="flex flex-col gap-3 p-4 hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">Nafasi ya {rankByStudent.get(studentIdentityKey(student)) ?? '—'} · {student.student_number}</p>
                        <p className="truncate font-semibold text-slate-800">{student.student_name}</p>
                        <p className="mt-1 text-xs text-slate-600">
                          Division <strong>{student.division || '0'}</strong>
                          <span className="mx-2">·</span>
                          Points <strong>{student.points ?? '—'}</strong>
                          <span className="mx-2">·</span>
                          GPA <strong>{getGpa(student).toFixed(2)}</strong>
                        </p>
                      </div>
                      <button onClick={() => setSelectedStudent(student)} className="shrink-0 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700">
                        Generate Report
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppLayout>
  )
}
