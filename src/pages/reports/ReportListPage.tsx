import { useEffect, useState } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'
import ReportPreview from './ReportPreview'

type Student = {
  student_number: string; student_name: string; form: string; year: string; sex: string;
  subjects?: any; points?: string; division?: string; gpa?: number | string;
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

  useEffect(() => {
    const fetchStudents = async () => {
      if (!form || !exam || !year) return
      setLoading(true); setError('')

      let examTypes: string[] = []
      if (exam === 'Terminal') examTypes = ['March', 'June']
      else if (exam === 'Annual') examTypes = ['Midannual', 'Annual']
      else examTypes = [exam]

      const { data, error } = await supabase.from('results_school')
        .select('student_number, student_name, form, year, sex, exam_type, subjects, points, division, gpa')
        .eq('form', form).eq('year', year).in('exam_type', examTypes).order('student_number', { ascending: true }).limit(10000)

      if (error) setError(error.message)
      else if (data) {
        const grouped = new Map<string, any[]>()
        data.forEach((s: any) => {
          if (!grouped.has(s.student_number)) grouped.set(s.student_number, [])
          grouped.get(s.student_number)!.push(s)
        })

        const combinedStudents: Student[] = []
        grouped.forEach((records) => {
          const first = records[0]
          if (examTypes.length === 1) {
            combinedStudents.push({ ...first })
          } else {
            const combinedSubjects: Record<string, { m1: number; m2: number; hasM1: boolean; hasM2: boolean; wastani: number; grade: string }> = {}
            records.forEach((rec: any) => {
              Object.entries(rec.subjects || {}).forEach(([subj, val]: [string, any]) => {
                const raw = String(val ?? '')
                const mark = typeof val === 'number' ? val : (Number(raw.includes('|') ? raw.split('|').pop()?.trim() : raw) || 0)
                if (!combinedSubjects[subj]) combinedSubjects[subj] = { m1: 0, m2: 0, hasM1: false, hasM2: false, wastani: 0, grade: 'F' }
                if (rec.exam_type === examTypes[0]) { combinedSubjects[subj].m1 = mark; combinedSubjects[subj].hasM1 = true }
                if (rec.exam_type === examTypes[1]) { combinedSubjects[subj].m2 = mark; combinedSubjects[subj].hasM2 = true }
              })
            })
            const finalSubjects: Record<string, any> = {}
            Object.entries(combinedSubjects).forEach(([subj, item]) => {
              const available = [item.hasM1 ? item.m1 : null, item.hasM2 ? item.m2 : null].filter((v): v is number => v !== null)
              const avg = available.length ? available.reduce((sum, mark) => sum + mark, 0) / available.length : 0
              const grade = avg >= 75 ? 'A' : avg >= 65 ? 'B' : avg >= 45 ? 'C' : avg >= 30 ? 'D' : 'F'
              finalSubjects[subj] = { ...item, wastani: avg, grade }
            })
            const gradePoints = Object.values(finalSubjects).map((item: any) => ({ A: 1, B: 2, C: 3, D: 4, F: 5 }[item.grade] || 5)).sort((a, b) => a - b)
            const best7 = gradePoints.slice(0, 7)
            const points = best7.reduce((sum, value) => sum + value, 0)
            const division = points <= 17 ? 'I' : points <= 21 ? 'II' : points <= 25 ? 'III' : points <= 33 ? 'IV' : '0'
            combinedStudents.push({ ...first, subjects: finalSubjects, points: String(points), division, gpa: best7.length ? points / best7.length : 0 })
          }
        })

        const getAdmissionSequence = (value: string) => {
          const normalized = String(value || '').normalize('NFKC').replace(/\s+/g, '').toUpperCase()
          const suffix = normalized.split('/').pop() || ''
          const digits = suffix.match(/\d+/)?.[0]
          return digits ? Number(digits) : Number.MAX_SAFE_INTEGER
        }

        // Sort by the numeric admission sequence (e.g. /0001, /0002 ... /0142),
        // never by the student's name or by the text representation of the number.
        const orderedStudents = [...combinedStudents].sort((a, b) => {
          const difference = getAdmissionSequence(a.student_number) - getAdmissionSequence(b.student_number)
          return difference || String(a.student_number || '').localeCompare(String(b.student_number || ''), undefined, { numeric: true, sensitivity: 'base' })
        })
        setStudents(orderedStudents)
      }
      setLoading(false)
    }
    fetchStudents()
  }, [form, exam, year])

  if (selectedStudent) {
    return <ReportPreview student={selectedStudent} exam={exam} form={form} year={year} onBack={() => setSelectedStudent(null)} />
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5 p-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Orodha ya Wanafunzi</h1>
            <p className="text-sm text-slate-500">{form} · {exam} · {year}</p>
          </div>
          <button onClick={() => navigate(-1)} className="rounded-lg border px-4 py-2 text-sm font-semibold">← Rudi</button>
        </div>

        {loading ? (
          <div className="p-8 text-center">Inatafuta wanafunzi...</div>
        ) : error ? (
          <div className="p-4 bg-red-50 text-red-700 rounded-xl">{error}</div>
        ) : (
          <div className="rounded-2xl border bg-white shadow-sm overflow-hidden">
            <div className="divide-y max-h-[700px] overflow-y-auto">
              {students.map((s, i) => (
                <div key={s.student_number} className="flex items-center justify-between p-4 hover:bg-slate-50">
                  <div>
                    <p className="text-xs text-slate-500">{i + 1}. {s.student_number}</p>
                    <p className="font-semibold text-slate-800">{s.student_name}</p>
                  </div>
                  <button onClick={() => setSelectedStudent(s)} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700">
                    Generate Report
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  )
}
