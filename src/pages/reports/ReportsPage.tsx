import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'
import ReportInfoForm from './ReportInfoForm'
import ReportPreview from './ReportPreview'

type Student = {
  student_number: string; student_name: string; form: string; year: string; sex: string;
  subjects?: any; points?: string; division?: string;
}

export default function ReportsPage() {
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [examGroups, setExamGroups] = useState<any[]>([])
  const [loadingGroups, setLoadingGroups] = useState(true)

  const [selectedExam, setSelectedExam] = useState<any | null>(null)
  const [students, setStudents] = useState<Student[]>([])
  const [loadingStudents, setLoadingStudents] = useState(false)
  const [error, setError] = useState('')

  const [isInfoSaved, setIsInfoSaved] = useState(false)
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [step, setStep] = useState<'exams' | 'students' | 'info' | 'report'>('exams')
  const [bulkPrint, setBulkPrint] = useState(false)

  useEffect(() => {
    if (!bulkPrint) return
    const timer = window.setTimeout(() => window.print(), 1000)
    const finish = () => setBulkPrint(false)
    window.addEventListener('afterprint', finish)
    return () => { window.clearTimeout(timer); window.removeEventListener('afterprint', finish) }
  }, [bulkPrint])

  useEffect(() => {
    const fetchExams = async () => {
      setLoadingGroups(true)
      const { data } = await supabase.from('results_school').select('exam_type, form, student_number').eq('year', year)
      
      if (data) {
        const groups = new Map<string, { exam_type: string, form: string, studentNumbers: Set<string> }>()
        data.forEach((d: any) => {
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

  const handleSelectExam = async (group: any) => {
    setSelectedExam(group)
    setStep('students')
    setLoadingStudents(true)
    setError('')
    setStudents([])

    // Kagua kama Report Info ipo
    const { data: infoData } = await supabase.from('report_info')
      .select('id').eq('form', group.form).eq('exam_type', group.exam_type).eq('year', year).limit(1)
    setIsInfoSaved(!!infoData && infoData.length > 0)

    let examTypes: string[] = []
    if (group.exam_type === 'Terminal') examTypes = ['March', 'June']
    else if (group.exam_type === 'Annual') examTypes = ['Midannual', 'Annual']
    else examTypes = [group.exam_type]

    const { data, error } = await supabase.from('results_school')
      .select('student_number, student_name, form, year, sex, exam_type, subjects, points, division')
      .eq('form', group.form).eq('year', year).in('exam_type', examTypes).limit(10000)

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
        
        // Kama ni mtihani mmoja tu (Mock)
        if (examTypes.length === 1) {
          const subj = records[0].subjects || {}
          let totalMarks = 0, count = 0
          Object.values(subj).forEach((v: any) => {
            let num = 0
            if (typeof v === 'number') num = v
            else if (String(v).includes('|')) num = Number(String(v).split('|')[1].trim()) || 0
            else num = Number(v) || 0
            totalMarks += num; count++
          })
          
          let gradeArr: number[] = []
          Object.values(subj).forEach((v: any) => {
            let num = 0
            if (typeof v === 'number') num = v
            else if (String(v).includes('|')) num = Number(String(v).split('|')[1].trim()) || 0
            else num = Number(v) || 0
            
            let g = 5
            if (num >= 75) g = 1; else if (num >= 65) g = 2; else if (num >= 45) g = 3; else if (num >= 30) g = 4;
            gradeArr.push(g)
          })
          gradeArr.sort((a,b) => a-b)
          const best7 = gradeArr.slice(0,7)
          const divPoints = best7.reduce((a,b)=>a+b,0)
          const division = divPoints <= 17 ? 'I' : divPoints <= 21 ? 'II' : divPoints <= 25 ? 'III' : divPoints <= 33 ? 'IV' : '0'

          combinedStudents.push({ ...first, points: String(count > 0 ? (totalMarks / count).toFixed(0) : 0), division })
        } 
        // Kama ni Terminal/Annual (kuunganisha alama mbili)
        else {
          const combinedSubjects: Record<string, { m1: number, m2: number, hasM1: boolean, hasM2: boolean, wastani: number, grade: string, string: string }> = {}
          
          records.forEach((rec: any) => {
            if (rec.subjects) {
              Object.entries(rec.subjects).forEach(([subj, val]: [string, any]) => {
                let num = 0
                if (typeof val === 'number') num = val
                else if (String(val).includes('|')) num = Number(String(val).split('|')[1].trim()) || 0
                else num = Number(val) || 0

                if (!combinedSubjects[subj]) combinedSubjects[subj] = { m1: 0, m2: 0, hasM1: false, hasM2: false, wastani: 0, grade: '', string: '' }
                
                if (rec.exam_type === 'March' || rec.exam_type === 'October' || rec.exam_type === 'Midannual') { combinedSubjects[subj].m1 = num; combinedSubjects[subj].hasM1 = true }
                if (rec.exam_type === 'June' || rec.exam_type === 'December' || rec.exam_type === 'Annual') { combinedSubjects[subj].m2 = num; combinedSubjects[subj].hasM2 = true }
              })
            }
          })

          let totalAvgMarks = 0
          let subjCount = 0

          Object.entries(combinedSubjects).forEach(([subj, data]: [string, any]) => {
            // Wastani wa Annual/Terminal hugawanywa kwa 2 kila wakati.
            // Mtihani ambao mwanafunzi hakufanya huhesabiwa kama 0.
            const avg = ((data.hasM1 ? data.m1 : 0) + (data.hasM2 ? data.m2 : 0)) / 2
            let grade = "F"
            if (avg >= 75) grade = "A"; else if (avg >= 65) grade = "B"; else if (avg >= 45) grade = "C"; else if (avg >= 30) grade = "D";
            
            combinedSubjects[subj].wastani = avg
            combinedSubjects[subj].grade = grade
            combinedSubjects[subj].string = `${grade} | ${avg.toFixed(0)}`
            
            totalAvgMarks += avg
            subjCount++
          })

          // Kokotoa Division kwa kutumia madaraja
          const pointsArr = Object.values(combinedSubjects).map((v: any) => {
            return { A:1, B:2, C:3, D:4, F:5 }[v.grade] || 5;
          }).sort((a,b) => a-b)
          const best7 = pointsArr.slice(0,7)
          const divisionPoints = best7.reduce((a,b)=>a+b,0)
          const division = divisionPoints <= 17 ? 'I' : divisionPoints <= 21 ? 'II' : divisionPoints <= 25 ? 'III' : divisionPoints <= 33 ? 'IV' : '0'

          // Wastani wa jumla ni totalAvgMarks / subjCount
          const finalDisplayPoints = subjCount > 0 ? (totalAvgMarks / subjCount).toFixed(0) : '0'

          combinedStudents.push({ ...first, subjects: combinedSubjects, points: finalDisplayPoints, division })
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
    setLoadingStudents(false)
  }

  const handleSelectStudent = (s: Student) => {
    setSelectedStudent(s)
    setStep('report')
  }

  const onInfoSaved = () => {
    setIsInfoSaved(true)
    setStep('students')
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5 p-4">
        <style>{`@media screen { .bulk-print-document { display: none; } } @media print { body * { visibility: hidden !important; } .bulk-print-document, .bulk-print-document * { visibility: visible !important; } .bulk-print-document { display: block !important; position: absolute; left: 0; top: 0; width: 100%; } .bulk-print-document .bulk-report-item { display: block !important; } }`}</style>
        <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-900 to-blue-900 p-6 text-white shadow-lg print:hidden">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-200">MWISECO · Secretary</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Tengeneza Ripoti</h1>
        </div>

        {step === 'exams' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-white p-4 rounded-2xl shadow-sm border">
              <span className="font-semibold text-slate-700">Mwaka:</span>
              <input value={year} onChange={e => setYear(e.target.value)} className="rounded-xl border p-2 text-sm w-32" />
            </div>
            {loadingGroups ? (
              <div className="p-8 text-center text-slate-500">Inatafuta mitihani...</div>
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

            <div className="flex justify-end print:hidden">
              <button onClick={() => setBulkPrint(true)} disabled={!isInfoSaved || loadingStudents || students.length === 0} className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed">
                Download Report Zote kwa PDF ({students.length})
              </button>
            </div>
            {bulkPrint && <div className="bulk-print-document" aria-hidden="true">{students.map(s => <ReportPreview key={s.student_number} student={s} exam={selectedExam.exam_type} form={selectedExam.form} year={year} onBack={() => undefined} bulkMode />)}</div>}
            <div className="rounded-2xl border bg-white shadow-sm overflow-hidden">
              <div className="p-4 border-b bg-slate-50">
                <h2 className="font-bold text-slate-800">{selectedExam.exam_type} · {selectedExam.form} · {year}</h2>
                <p className="text-xs text-slate-500">Wanafunzi ({students.length})</p>
              </div>
              {loadingStudents ? (
                <div className="p-8 text-center">Inatafuta wanafunzi...</div>
              ) : error ? (
                <div className="p-4 text-red-600 bg-red-50">{error}</div>
              ) : (
                <div className="divide-y max-h-[600px] overflow-y-auto">
                  {students.map((s, i) => (
                    <div key={s.student_number} className="flex items-center justify-between p-4 hover:bg-slate-50">
                      <div>
                        <p className="text-xs text-slate-500">{i + 1}. {s.student_number}</p>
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
