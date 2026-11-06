import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import ReportInfoForm from './ReportInfoForm'
import ReportPreview from './ReportPreview'

type Student = {
  student_number: string; student_name: string; form: string; year: string; sex: string;
  subjects?: any; points?: string; division?: string; gpa?: number | string;
}

export default function ReportResults() {
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [form, setForm] = useState('')
  const [exam, setExam] = useState('')
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [showInfoForm, setShowInfoForm] = useState(false)
  const [infoReady, setInfoReady] = useState(false)
  const [showReport, setShowReport] = useState(false)

  const [availableExams, setAvailableExams] = useState<string[]>([])
  const [availableForms, setAvailableForms] = useState<string[]>([])

  // Pakia mitihani na kidato kilichopo kwenye results_school
  useEffect(() => {
    const loadAvailable = async () => {
      const { data: sch } = await supabase.from('results_school').select('exam_type, form')
      if (sch) {
        const exams = new Set<string>()
        const forms = new Set<string>()
        
        sch.forEach((s: any) => {
          if (s.form) forms.add(s.form)
          if (s.exam_type) {
            // Tunabadilisha March/June kuwa Terminal, October/December kuwa Annual
            if (s.exam_type === 'March' || s.exam_type === 'June') exams.add('Terminal')
            else if (s.exam_type === 'October' || s.exam_type === 'December' || s.exam_type === 'Midannual' || s.exam_type === 'Annual') exams.add('Annual')
            else exams.add(s.exam_type)
          }
        })
        
        setAvailableExams(Array.from(exams).sort())
        setAvailableForms(Array.from(forms).sort())
      }
    }
    loadAvailable()
  }, [])

  const fetchStudents = async () => {
    if (!exam || !form) return
    setLoading(true); setError(''); setStudents([]); setSelectedStudent(null); setShowInfoForm(false); setShowReport(false)

    let examTypes: string[] = []
    if (exam === 'Terminal') examTypes = ['March', 'June']
    else if (exam === 'Annual') examTypes = ['Midannual', 'Annual']
    else examTypes = [exam]

    const { data, error } = await supabase.from('results_school')
      .select('student_number, student_name, form, year, sex, exam_type, subjects, points, division, gpa')
      .eq('form', form).eq('year', year).in('exam_type', examTypes).limit(10000)

    if (error) {
      setError(error.message)
    } else if (data) {
      // Mchakato wa kuunganisha (Combining)
      const grouped = new Map<string, any[]>()
      data.forEach((s: any) => {
        if (!grouped.has(s.student_number)) grouped.set(s.student_number, [])
        grouped.get(s.student_number)!.push(s)
      })

      const combinedStudents: Student[] = []
      grouped.forEach((records, _studentNumber) => {
        const first = records[0]
        
        // Kama ni mtihani mmoja tu
        if (examTypes.length === 1) {
          combinedStudents.push({ ...first })
        } 
        // Kama ni Terminal/Annual (kuunganisha alama)
        else {
          const combinedSubjects: Record<string, any> = {}
          
          records.forEach(rec => {
            if (rec.subjects) {
              Object.entries(rec.subjects).forEach(([subj, val]: [string, any]) => {
                const strVal = String(val)
                let mark = 0
                if (strVal.includes('|')) {
                  mark = Number(strVal.split('|')[1].trim())
                } else {
                  mark = Number(strVal) || 0
                }
                
                if (!combinedSubjects[subj]) combinedSubjects[subj] = []
                combinedSubjects[subj].push(mark)
              })
            }
          })

          // Hesabu wastani kwa kila somo
          const finalSubjects: Record<string, string> = {}
          let totalMarks = 0; let subjCount = 0;
          
          Object.entries(combinedSubjects).forEach(([subj, marks]: [string, number[]]) => {
            const avg = marks.reduce((a,b) => a + b, 0) / marks.length
            let grade = "F"
            if (avg >= 75) grade = "A";
            else if (avg >= 65) grade = "B";
            else if (avg >= 45) grade = "C";
            else if (avg >= 30) grade = "D";
            
            finalSubjects[subj] = `${grade} | ${avg.toFixed(0)}`
            totalMarks += avg; subjCount++
          })

          // Kokotoa Points na Division (kwa urahisi hapa)
          const pointsArr = Object.values(finalSubjects).map(v => {
            const g = v.split('|')[0].trim();
            return { A:1, B:2, C:3, D:4, F:5 }[g] || 5;
          }).sort((a,b) => a-b)
          
          const best7 = pointsArr.slice(0,7)
          const points = best7.reduce((a,b)=>a+b,0)
          const division = points <= 17 ? 'I' : points <= 21 ? 'II' : points <= 25 ? 'III' : points <= 33 ? 'IV' : '0'

          combinedStudents.push({
            ...first,
            subjects: finalSubjects,
            points: String(points),
            division,
            gpa: subjCount ? totalMarks / subjCount : 0
          })
        }
      })

      const getAdmissionSequence = (value: string) => {
        const normalized = String(value || '').normalize('NFKC').replace(/\\s+/g, '').toUpperCase()
        const suffix = normalized.split('/').pop() || ''
        const digits = suffix.match(/\\d+/)?.[0]
        return digits ? Number(digits) : Number.MAX_SAFE_INTEGER
      }
      // Panga orodha kwa namba ya usajili (sehemu ya mwisho baada ya /),
      // si kwa jina; tumia namba kama namba ili 2 itangulie 10.
      const orderedStudents = [...combinedStudents].sort((a, b) => {
        const difference = getAdmissionSequence(a.student_number) - getAdmissionSequence(b.student_number)
        return difference || String(a.student_number || '').localeCompare(String(b.student_number || ''), undefined, { numeric: true, sensitivity: 'base' })
      })
      setStudents(orderedStudents)
    }
    setLoading(false)
  }

  const handleSelectStudent = (student: Student) => {
    setSelectedStudent(student)
    setShowInfoForm(true)
    setShowReport(false)
    setInfoReady(false)
  }

  const handleProceedToReport = () => {
    setShowReport(true)
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto p-4">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-900 to-blue-900 p-6 text-white shadow-lg print:hidden">
        <p className="text-xs font-bold uppercase tracking-widest text-blue-200">MWISECO · Secretary</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Tengeneza Ripoti</h1>
        <p className="text-sm text-indigo-100/80 mt-1">Chagua mwaka, kidato, na aina ya mtihani ili kuona wanafunzi.</p>
      </div>

      {!showReport && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-semibold text-slate-700">Mwaka
              <input value={year} onChange={e => setYear(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3" />
            </label>
            <label className="text-sm font-semibold text-slate-700">Kidato
              <select value={form} onChange={e => setForm(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3">
                <option value="">Chagua Kidato</option>
                {availableForms.map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">Aina ya Mtihani
              <select value={exam} onChange={e => setExam(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3">
                <option value="">Chagua Mtihani</option>
                {availableExams.map(ex => <option key={ex} value={ex}>{ex}</option>)}
              </select>
            </label>
          </div>
          <button onClick={fetchStudents} disabled={!exam || !form || loading} className="mt-4 rounded-xl bg-indigo-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">
            {loading ? 'Inatafuta...' : 'Tafuta Wanafunzi'}
          </button>
          {error && <p className="mt-2 text-red-600 text-sm">{error}</p>}
        </div>
      )}

      {students.length > 0 && !showInfoForm && !showReport && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden print:hidden">
          <div className="p-4 border-b bg-slate-50">
            <h2 className="font-bold text-slate-800">Orodha ya Wanafunzi ({students.length})</h2>
            <p className="text-xs text-slate-500">{form} · {exam} · {year}</p>
          </div>
          <div className="divide-y max-h-[600px] overflow-y-auto">
            {students.map((s, i) => (
              <div key={s.student_number} className="flex items-center justify-between p-3 hover:bg-slate-50">
                <div>
                  <p className="text-xs text-slate-500">{i + 1}. {s.student_number}</p>
                  <p className="font-semibold text-slate-800">{s.student_name}</p>
                </div>
                <button onClick={() => handleSelectStudent(s)} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700">
                  Tengeneza Ripoti
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {showInfoForm && selectedStudent && !showReport && (
        <div className="space-y-4">
          <button onClick={() => setShowInfoForm(false)} className="text-sm text-indigo-700 font-bold hover:underline print:hidden">
            ← Rudi kwenye orodha ya wanafunzi
          </button>
          
          <ReportInfoForm 
            exam={exam} 
            form={form} 
            year={year} 
            onSaved={() => setInfoReady(true)} 
          />

          <div className="flex justify-end print:hidden">
            <button 
              disabled={!infoReady} 
              onClick={handleProceedToReport}
              className="rounded-xl bg-indigo-700 px-6 py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              Endelea Kuona Ripoti →
            </button>
          </div>
        </div>
      )}

      {showReport && selectedStudent && (
        <ReportPreview
          student={selectedStudent}
          exam={exam}
          form={form}
          year={year}
          onBack={() => setShowReport(false)}
        />
      )}
    </div>
  )
}
