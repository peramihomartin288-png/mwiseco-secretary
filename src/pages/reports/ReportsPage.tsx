import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'
import ReportInfoForm from './ReportInfoForm'
import ReportPreview from './ReportPreview'
import { studentIdentityKey } from '../../lib/studentSort'

type Student = {
  student_number: string; student_name: string; form: string; year: string; sex: string;
  subjects?: any; points?: string; division?: string; rankPoints?: number; rankMarks?: number; gpa?: number;
}

const DIVISION_ORDER: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, '0': 5 }
const GRADE_POINTS: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, F: 5 }

function getSubjectMark(value: any): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (value && typeof value === 'object') {
    const n = Number(value.wastani ?? value.average ?? value.mark ?? value.score ?? value.marks ?? 0)
    return Number.isFinite(n) ? n : 0
  }
  const raw = String(value ?? '').trim()
  if (!raw) return 0
  const n = Number(raw.includes('|') ? raw.split('|').pop()?.trim() : raw)
  return Number.isFinite(n) ? n : 0
}

function getSubjectGrade(mark: number, explicit?: any): string {
  const grade = String(explicit ?? '').trim().toUpperCase()
  if (GRADE_POINTS[grade] !== undefined) return grade
  return mark >= 75 ? 'A' : mark >= 65 ? 'B' : mark >= 45 ? 'C' : mark >= 30 ? 'D' : 'F'
}

function calculateBestSeven(subjects: Record<string, any>) {
  const best = Object.values(subjects || {}).map((value: any) => {
    const mark = getSubjectMark(value)
    const grade = getSubjectGrade(mark, value?.grade)
    return { mark, points: GRADE_POINTS[grade] }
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
  return a.student_name.localeCompare(b.student_name, 'en', { sensitivity: 'base' })
}

export default function ReportsPage() {
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [examGroups, setExamGroups] = useState<any[]>([])
  const [loadingGroups, setLoadingGroups] = useState(true)

  const [selectedExam, setSelectedExam] = useState<any | null>(null)
  const [students, setStudents] = useState<Student[]>([])
  const [loadingStudents, setLoadingStudents] = useState(false)
  const [error, setError] = useState('')
  const [studentSearch, setStudentSearch] = useState('')
  const [divisionFilter, setDivisionFilter] = useState('ALL')
  const [gpaFilter, setGpaFilter] = useState('ALL')

  const [isInfoSaved, setIsInfoSaved] = useState(false)
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [step, setStep] = useState<'exams' | 'students' | 'info' | 'report'>('exams')
  const [bulkPrintMode, setBulkPrintMode] = useState(false)
  const [bulkExportBusy, setBulkExportBusy] = useState(false)
  const [bulkExportProgress, setBulkExportProgress] = useState('')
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
          const combinedSubjects: Record<string, { m1: number; m2: number; hasM1: boolean; hasM2: boolean; wastani: number; grade: string; string: string }> = {}

          records.forEach((rec: any) => {
            Object.entries(rec.subjects || {}).forEach(([subj, val]: [string, any]) => {
              const num = getSubjectMark(val)
              if (!combinedSubjects[subj]) combinedSubjects[subj] = { m1: 0, m2: 0, hasM1: false, hasM2: false, wastani: 0, grade: 'F', string: '' }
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
            const avg = ((item.hasM1 ? item.m1 : 0) + (item.hasM2 ? item.m2 : 0)) / 2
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
        student.student_name.toLocaleLowerCase().includes(query) ||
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
    setBulkPrintMode(false)
    setStep('report')
  }

  const loadExternalScript = (src: string) => new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null
    if (existing?.dataset.loaded === 'true') return resolve()
    if (existing) { existing.addEventListener('load', () => resolve(), { once: true }); existing.addEventListener('error', () => reject(new Error('Imeshindikana kupakia maktaba ya PDF.')), { once: true }); return }
    const script = document.createElement('script'); script.src = src; script.async = true
    script.onload = () => { script.dataset.loaded = 'true'; resolve() }
    script.onerror = () => reject(new Error('Imeshindikana kupakia maktaba ya PDF.'))
    document.head.appendChild(script)
  })

  const safeFilePart = (value: unknown) => String(value ?? '').normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Mwanafunzi'

  const handleDownloadClassZip = async () => {
    if (!rankedStudents.length || !isInfoSaved || bulkExportBusy) return
    setBulkExportBusy(true)
    setBulkExportProgress('Inaandaa ripoti za wanafunzi...')
    setBulkPrintMode(true)
    try {
      await new Promise(resolve => window.setTimeout(resolve, 1200))
      await loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js')
      await loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js')
      await loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js')
      const html2canvas = (window as any).html2canvas
      const JsPDF = (window as any).jspdf?.jsPDF
      const JSZip = (window as any).JSZip
      if (!html2canvas || !JsPDF || !JSZip) throw new Error('Maktaba za PDF/ZIP hazijapatikana.')
      const items = Array.from(document.querySelectorAll<HTMLElement>('.bulk-report-item'))
      const waitUntilReady = async () => {
        const deadline = Date.now() + 120000
        while (Date.now() < deadline) {
          const ready = document.querySelectorAll('.bulk-report-item [data-report-ready="true"]').length
          if (ready >= rankedStudents.length) return
          setBulkExportProgress(`Inapakia taarifa za ripoti: ${ready}/${rankedStudents.length}`)
          await new Promise(resolve => window.setTimeout(resolve, 350))
        }
        throw new Error('Baadhi ya ripoti hazikupata taarifa kwa wakati. Jaribu tena.')
      }
      await waitUntilReady()
      const zip = new JSZip()
      const combined = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
      for (let i = 0; i < items.length; i++) {
        const element = items[i].querySelector<HTMLElement>('.report-container')
        if (!element) continue
        setBulkExportProgress(`Inatengeneza PDF ${i + 1} kati ya ${items.length}...`)
        const canvas = await html2canvas(element, { scale: 1.35, useCORS: true, backgroundColor: '#ffffff', logging: false, windowWidth: 1000 })
        const image = canvas.toDataURL('image/jpeg', 0.88)
        const pdf = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
        pdf.addImage(image, 'JPEG', 0, 0, 210, 297, undefined, 'FAST')
        const student = rankedStudents[i]
        const filename = `${String(i + 1).padStart(3, '0')}_${safeFilePart(student.student_name)}_${safeFilePart(student.student_number)}.pdf`
        zip.file(filename, pdf.output('blob'))
        if (i > 0) combined.addPage()
        combined.addImage(image, 'JPEG', 0, 0, 210, 297, undefined, 'FAST')
        canvas.width = 1; canvas.height = 1
      }
      setBulkExportProgress('Inakusanya PDF zote kwenye ZIP...')
      const combinedName = `Ripoti_Darasa_${safeFilePart(selectedExam?.form)}_${year}.pdf`
      zip.file(combinedName, combined.output('blob'))
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 5 } }, (meta: any) => setBulkExportProgress(`Inakamilisha ZIP: ${Math.round(meta.percent)}%`))
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a'); link.href = url
      link.download = `Ripoti_Darasa_${safeFilePart(selectedExam?.form)}_${year}.zip`
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url)
      setBulkExportProgress(`Imekamilika: PDF ${items.length} za wanafunzi pamoja na PDF moja ya darasa zima.`)
    } catch (err: any) {
      setBulkExportProgress(err?.message || 'Imeshindikana kutengeneza ZIP.')
    } finally { setBulkExportBusy(false) }
  }

  const handlePrintClassReports = () => {
    if (!rankedStudents.length || !isInfoSaved) return
    setBulkPrintMode(true)
    window.setTimeout(() => window.print(), 1200)
  }

  const onInfoSaved = () => {
    setIsInfoSaved(true)
    setStep('students')
  }

  return (
    <AppLayout>
      <div className={`mx-auto max-w-6xl space-y-5 p-4 ${bulkPrintMode ? 'bulk-class-print' : ''}`}>
        <style>{`@media print { .bulk-class-print > :not(.bulk-class-print-pages) { display: none !important; } .bulk-class-print .bulk-report-item { break-before: page !important; page-break-before: always !important; } .bulk-class-print .bulk-report-item:first-of-type { break-before: auto !important; page-break-before: auto !important; } .bulk-class-print .bulk-print-controls { display: none !important; } }`}</style>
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
                  <button type="button" onClick={handlePrintClassReports} disabled={!isInfoSaved || rankedStudents.length === 0 || loadingStudents} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40">Chapisha / PDF ya darasa zima ({rankedStudents.length})</button>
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

        {bulkPrintMode && step === 'students' && selectedExam && (
          <div className="bulk-print-controls flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 print:hidden">
            <div><p className="font-bold text-emerald-900">Ripoti za darasa zima ziko tayari kuchapishwa</p><p className="text-xs text-emerald-700">Wanafunzi {rankedStudents.length} · Mpangilio uleule wa orodha ya ripoti.</p>{bulkExportProgress && <p className="mt-2 text-xs font-semibold text-emerald-800">{bulkExportProgress}</p>}</div>
            <div className="flex flex-wrap gap-2"><button disabled={bulkExportBusy} onClick={handleDownloadClassZip} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{bulkExportBusy ? 'Inaandaa ZIP...' : 'Pakua PDF zote (ZIP)'}</button><button onClick={() => window.print()} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white">PDF moja / Chapisha</button><button disabled={bulkExportBusy} onClick={() => { setBulkPrintMode(false); setBulkExportProgress('') }} className="rounded-lg border bg-white px-3 py-2 text-sm font-bold disabled:opacity-50">Funga</button></div>
          </div>
        )}
        {bulkPrintMode && step === 'students' && selectedExam && (
          <div className="bulk-class-print-pages">
            {rankedStudents.map((student, index) => (
              <div className="bulk-report-item" key={student.student_number || index}>
                <ReportPreview student={student} exam={selectedExam.exam_type} form={selectedExam.form} year={year} onBack={() => setBulkPrintMode(false)} batchMode />
              </div>
            ))}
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
