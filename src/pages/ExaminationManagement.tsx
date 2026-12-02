import { useEffect, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

type Exam = {
  id: string
  title: string
  exam_type: string
  form: string
  year: string
  due_at: string | null
  status: string
  workflow_status?: string
  created_at: string
  published_at?: string | null
  max_marks?: number
  grading_scale?: GradeBand[] | null
}
type LinkRow = { id: string; request_id: string; subject_name: string; assigned_profile_id: string | null }
type Progress = {
  request_subject_id: string
  profile_id: string | null
  students_total: number
  students_entered: number
  status: string
}
type Profile = { id: string; full_name: string }
type GradeBand = { grade: string; min: number; max: number }
type RosterRow = {
  id: string
  request_subject_id: string
  student_id: string | null
  student_number: string
  student_name: string
  assigned_profile_id: string | null
}
type EntryRow = {
  request_subject_id: string
  profile_id: string | null
  student_id: string | null
  student_number: string
  marks: number | string
  is_abs?: boolean
  updated_at?: string
}
type SubjectStat = {
  id: string
  name: string
  registered: number
  entered: number
  grades: Record<string, number>
  passed: number
  passRate: number | null
  gpa: string
  competency: string
}
type Analysis = {
  totalStudents: number
  completeStudents: number
  divisions: Record<string, number>
  subjects: SubjectStat[]
}

const stages = ['open', 'submitted', 'reviewed', 'approved', 'published']
const labels: Record<string, string> = {
  draft: 'Rasimu', open: 'Inaendelea', submitted: 'Imewasilishwa',
  reviewed: 'Imekaguliwa', approved: 'Imeidhinishwa',
  published: 'Imechapishwa', closed: 'Imefungwa'
}
const defaultScale: GradeBand[] = [
  { grade: 'A', min: 75, max: 100 }, { grade: 'B', min: 65, max: 74.99 },
  { grade: 'C', min: 45, max: 64.99 }, { grade: 'D', min: 30, max: 44.99 },
  { grade: 'F', min: 0, max: 29.99 }
]
const gradePoints: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, F: 5 }
const divisionNames = ['I', 'II', 'III', 'IV', '0']

function percent(value: number, total: number) {
  return total > 0 ? Math.min(100, Math.max(0, Math.round((value / total) * 100))) : 0
}
function ProgressBar({ value }: { value: number }) {
  return <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
    <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: value + '%' }} />
  </div>
}
function divisionForPoints(points: number) {
  if (points <= 17) return 'I'
  if (points <= 21) return 'II'
  if (points <= 25) return 'III'
  if (points <= 33) return 'IV'
  return '0'
}
function competencyForGpa(gpa: number | null) {
  if (gpa === null) return '—'
  if (gpa <= 1.5) return 'Grade A (Excellent)'
  if (gpa <= 2.5) return 'Grade B (Very Good)'
  if (gpa <= 3.5) return 'Grade C (Good)'
  if (gpa <= 4.5) return 'Grade D (Satisfactory)'
  return 'Grade F (Fail)'
}
function displaySubjectName(value: string) {
  const normalized = value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
  if (normalized === 'history' || normalized === 'historia') return 'HISTORY'
  if (normalized === 'history of tanzania') return 'HISTORIA YA TANZANIA NA MAADILI'
  return value.toUpperCase()
}

export default function ExaminationManagement() {
  const [items, setItems] = useState<Exam[]>([])
  const [links, setLinks] = useState<LinkRow[]>([])
  const [progress, setProgress] = useState<Progress[]>([])
  const [savedEntryCounts, setSavedEntryCounts] = useState<Record<string, number> | null>(null)
  const [rosterCounts, setRosterCounts] = useState<Record<string, number>>({})
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [expandedId, setExpandedId] = useState('')
  const [analysisByRequest, setAnalysisByRequest] = useState<Record<string, Analysis>>({})
  const [analysisLoading, setAnalysisLoading] = useState('')
  const [analysisErrors, setAnalysisErrors] = useState<Record<string, string>>({})

  const profileNames = new Map(profiles.map(profile => [profile.id, profile.full_name]))

  async function load() {
    setLoading(true)
    setError('')
    setSavedEntryCounts(null)
    setRosterCounts({})
    const [e, l, p, t] = await Promise.all([
      supabase.from('result_requests')
        .select('id,title,exam_type,form,year,due_at,status,workflow_status,created_at,published_at,max_marks,grading_scale')
        .order('created_at', { ascending: false }).limit(300),
      supabase.from('result_request_subjects')
        .select('id,request_id,subject_name,assigned_profile_id').limit(3000),
      supabase.from('teacher_result_progress')
        .select('request_subject_id,profile_id,students_total,students_entered,status').limit(10000),
      supabase.from('profiles').select('id,full_name').limit(2000)
    ])
    if (e.error || l.error || p.error || t.error) {
      setError(e.error?.message || l.error?.message || p.error?.message || t.error?.message || 'Imeshindikana kupakia taarifa za mitihani.')
      setSavedEntryCounts(null)
    } else {
      const loadedLinks = (l.data || []) as LinkRow[]
      setItems((e.data || []) as Exam[])
      setLinks(loadedLinks)
      setProgress((p.data || []) as Progress[])
      setProfiles((t.data || []) as Profile[])

      // Hesabu wanafunzi waliopo kwenye orodha kwa kila somo.
      const subjectIds = loadedLinks.map(link => link.id)
      const rosterBySubject: Record<string, Set<string>> = {}
      try {
        for (let offset = 0; subjectIds.length; offset += 1000) {
          const { data, error: rosterError } = await supabase.from('result_request_students')
            .select('request_subject_id,student_id,student_number')
            .in('request_subject_id', subjectIds).range(offset, offset + 999)
          if (rosterError) throw rosterError
          const page = data || []
          page.forEach((row: { request_subject_id: string; student_id: string | null; student_number: string }) => {
            if (!rosterBySubject[row.request_subject_id]) rosterBySubject[row.request_subject_id] = new Set<string>()
            rosterBySubject[row.request_subject_id].add(row.student_id || row.student_number)
          })
          if (page.length < 1000) break
        }
        const rosterTotals: Record<string, number> = {}
        Object.entries(rosterBySubject).forEach(([id, students]) => { rosterTotals[id] = students.size })
        setRosterCounts(rosterTotals)

        // Hesabu alama halisi zilizohifadhiwa, si progress cache ya mwalimu pekee.
        const counts: Record<string, number> = {}
        const uniqueEntries = new Set<string>()
        for (let offset = 0; subjectIds.length; offset += 1000) {
          const { data, error: entriesError } = await supabase.from('teacher_result_entries')
            .select('request_subject_id,student_id,student_number')
            .in('request_subject_id', subjectIds).range(offset, offset + 999)
          if (entriesError) throw entriesError
          const page = data || []
          page.forEach((entry: { request_subject_id: string; student_id: string | null; student_number: string }) => {
            uniqueEntries.add(entry.request_subject_id + ':' + (entry.student_id || entry.student_number))
          })
          if (page.length < 1000) break
        }
        uniqueEntries.forEach(key => {
          const subjectId = key.split(':')[0]
          counts[subjectId] = (counts[subjectId] || 0) + 1
        })
        setSavedEntryCounts(counts)
      } catch (entriesError) {
        setSavedEntryCounts(null)
        setRosterCounts({})
        setError(entriesError instanceof Error
          ? 'Imeshindikana kuthibitisha alama zilizohifadhiwa: ' + entriesError.message
          : 'Imeshindikana kuthibitisha alama zilizohifadhiwa.')
      }
    }
    setLoading(false)
  }

  useEffect(() => { void load() }, [])

  function gradeForMarks(marksValue: number | string, maxMarks: number, scale: GradeBand[]) {
    const marks = Number(marksValue)
    if (!Number.isFinite(marks) || maxMarks <= 0) return 'F'
    const score = (marks / maxMarks) * 100
    const band = scale.find(item => score >= Number(item.min) && score <= Number(item.max))
    return String(band?.grade || 'F').toUpperCase()
  }

  async function fetchAnalysis(item: Exam): Promise<Analysis> {
    const subjectLinks = links.filter(link => link.request_id === item.id)
    const subjectIds = subjectLinks.map(link => link.id)
    if (!subjectIds.length) {
      return { totalStudents: 0, completeStudents: 0, divisions: { I: 0, II: 0, III: 0, IV: 0, '0': 0 }, subjects: [] }
    }

    const roster: RosterRow[] = []
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from('result_request_students')
        .select('id,request_subject_id,student_id,student_number,student_name,assigned_profile_id')
        .in('request_subject_id', subjectIds).range(offset, offset + 999)
      if (error) throw error
      const page = (data || []) as RosterRow[]
      roster.push(...page)
      if (page.length < 1000) break
    }

    const entries: EntryRow[] = []
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from('teacher_result_entries')
        .select('request_subject_id,profile_id,student_id,student_number,marks,is_abs,updated_at')
        .in('request_subject_id', subjectIds).range(offset, offset + 999)
      if (error) throw error
      const page = (data || []) as EntryRow[]
      entries.push(...page)
      if (page.length < 1000) break
    }

    const scale = item.grading_scale?.length ? item.grading_scale : defaultScale
    const maxMarks = Number(item.max_marks || 100)
    const entryMap = new Map<string, EntryRow>()
    entries.forEach(entry => {
      const key = entry.student_id
        ? entry.request_subject_id + ':' + entry.student_id
        : entry.request_subject_id + ':' + entry.student_number
      const existing = entryMap.get(key)
      if (!existing || String(entry.updated_at || '') >= String(existing.updated_at || '')) entryMap.set(key, entry)
    })

    type StudentRecord = { expected: number; grades: string[] }
    const students = new Map<string, StudentRecord>()
    const subjectRoster = new Map<string, RosterRow[]>()
    const subjectEntries = new Map<string, string[]>()

    roster.forEach(row => {
      const studentKey = row.student_id || row.student_number
      const student = students.get(studentKey) || { expected: 0, grades: [] }
      const key = row.request_subject_id + ':' + (row.student_id || row.student_number)
      const entry = entryMap.get(key)
      student.expected += 1
      if (entry) student.grades.push(entry.is_abs ? 'ABS' : gradeForMarks(entry.marks, maxMarks, scale))
      students.set(studentKey, student)
      const rows = subjectRoster.get(row.request_subject_id) || []
      rows.push(row)
      subjectRoster.set(row.request_subject_id, rows)
      if (entry) {
        const grades = subjectEntries.get(row.request_subject_id) || []
        grades.push(entry.is_abs ? 'ABS' : gradeForMarks(entry.marks, maxMarks, scale))
        subjectEntries.set(row.request_subject_id, grades)
      }
    })

    const divisions: Record<string, number> = { I: 0, II: 0, III: 0, IV: 0, '0': 0 }
    let completeStudents = 0
    students.forEach(student => {
      if (student.expected === 0 || student.grades.length !== student.expected) return
      completeStudents += 1
      const points = student.grades.filter(grade => grade !== 'ABS').map(grade => gradePoints[grade] ?? 5).sort((a, b) => a - b)
      const bestSeven = points.slice(0, 7)
      const totalPoints = bestSeven.reduce((sum, value) => sum + value, 0) + Math.max(0, 7 - bestSeven.length) * 5
      divisions[divisionForPoints(totalPoints)] += 1
    })

    const subjects: SubjectStat[] = subjectLinks.map(link => {
      const registeredRows = subjectRoster.get(link.id) || []
      const grades = subjectEntries.get(link.id) || []
      const counts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, F: 0, ABS: 0 }
      grades.forEach(grade => { counts[grade] = (counts[grade] || 0) + 1 })
      const entered = grades.length
      const scoredGrades = grades.filter(grade => grade !== 'ABS')
      const passed = scoredGrades.filter(grade => grade !== 'F').length
      const gradePointValues = scoredGrades.map(grade => gradePoints[grade] ?? 5)
      const gpa = gradePointValues.length
        ? gradePointValues.reduce((sum, value) => sum + value, 0) / gradePointValues.length
        : null
      const registered = new Set(registeredRows.map(row => row.student_id || row.student_number)).size
      return {
        id: link.id,
        name: displaySubjectName(link.subject_name),
        registered,
        entered,
        grades: counts,
        passed,
        passRate: scoredGrades.length ? (passed / scoredGrades.length) * 100 : null,
        gpa: gpa === null ? '—' : gpa.toFixed(4),
        competency: competencyForGpa(gpa)
      }
    }).sort((a, b) => a.name.localeCompare(b.name))

    return { totalStudents: students.size, completeStudents, divisions, subjects }
  }

  async function toggleAnalysis(item: Exam) {
    if (expandedId === item.id) {
      setExpandedId('')
      return
    }
    setExpandedId(item.id)
    if (analysisByRequest[item.id]) return
    setAnalysisLoading(item.id)
    setAnalysisErrors(current => ({ ...current, [item.id]: '' }))
    try {
      const result = await fetchAnalysis(item)
      setAnalysisByRequest(current => ({ ...current, [item.id]: result }))
    } catch (e) {
      setAnalysisErrors(current => ({
        ...current,
        [item.id]: e instanceof Error ? e.message : 'Imeshindikana kuandaa uchambuzi wa matokeo.'
      }))
    } finally {
      setAnalysisLoading('')
    }
  }


  async function pushResults(item: Exam) {
    const itemSubjectIds = links.filter(link => link.request_id === item.id).map(link => link.id)
    const savedCount = itemSubjectIds.reduce((sum, id) => sum + Number(savedEntryCounts?.[id] || 0), 0)
    if (savedEntryCounts === null) {
      setError('Imeshindikana kuthibitisha alama zilizohifadhiwa. Sasisha ukurasa kisha ujaribu tena.')
      return
    }
    if (savedCount === 0) {
      setError('Hakuna alama zilizohifadhiwa na walimu bado. Huwezi kuhamisha matokeo mpaka angalau alama moja ihifadhiwe.')
      return
    }
    setBusy(item.id + ':push')
    setError('')
    try {
      const { data, error } = await supabase.functions.invoke('mwiseco-admin-api', {
        body: { action: 'publish_exam_results', requestId: item.id }
      })
      if (error) throw error
      if (!data?.ok) throw new Error(data?.error || 'Imeshindikana kusukuma matokeo.')
      await load()
      setAnalysisByRequest(current => {
        const next = { ...current }
        delete next[item.id]
        return next
      })
      setExpandedId('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Imeshindikana kusukuma matokeo.')
    } finally {
      setBusy('')
    }
  }

  async function deleteRequest(item: Exam) {
    const pushed = Boolean(item.published_at)
    const warning = pushed
      ? 'Una uhakika unataka kufuta ombi hili? Orodha ya ombi, mgawanyo wa walimu na alama za uingizaji zitafutwa. Matokeo yaliyokwisha sukumwa kwenye Matokeo yatabaki.'
      : 'Una uhakika unataka kufuta ombi hili? Orodha ya wanafunzi, mgawanyo wa walimu na alama zake zitafutwa kabisa.'
    if (!window.confirm(warning)) return
    setBusy(item.id + ':delete')
    setError('')
    try {
      const { data, error } = await supabase.functions.invoke('mwiseco-admin-api', {
        body: { action: 'delete_result_request', requestId: item.id }
      })
      if (error) throw error
      if (!data?.ok) throw new Error(data?.error || 'Imeshindikana kufuta ombi.')
      setExpandedId('')
      setAnalysisByRequest(current => {
        const next = { ...current }
        delete next[item.id]
        return next
      })
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Imeshindikana kufuta ombi.')
    } finally {
      setBusy('')
    }
  }

  async function move(item: Exam, next: string) {
    if (!stages.includes(next)) return
    if (next === 'published') {
      const subjectIds = links.filter(link => link.request_id === item.id).map(link => link.id)
      const savedCount = subjectIds.reduce((sum, id) => sum + Number(savedEntryCounts?.[id] || 0), 0)
      if (savedEntryCounts === null || savedCount === 0) {
        setError(savedEntryCounts === null
          ? 'Imeshindikana kuthibitisha alama zilizohifadhiwa. Sasisha ukurasa kisha ujaribu tena.'
          : 'Hakuna alama zilizohifadhiwa na walimu bado. Huwezi kuchapisha matokeo mpaka angalau alama moja ihifadhiwe.')
        return
      }
    }
    const order = ['open', 'submitted', 'reviewed', 'approved', 'published']
    const current = item.workflow_status || 'open'
    if (order.indexOf(next) !== order.indexOf(current) + 1) {
      setError('Hatua lazima zifuatane: Inaendelea → Imewasilishwa → Imekaguliwa → Imeidhinishwa → Imechapishwa.')
      return
    }
    setBusy(item.id)
    setError('')
    try {
      if (next === 'published') {
        const { data, error } = await supabase.functions.invoke('mwiseco-admin-api', {
          body: { action: 'publish_exam_results', requestId: item.id }
        })
        if (error) throw error
        if (!data?.ok) throw new Error(data?.error || 'Imeshindikana kuchapisha matokeo.')
        const { error: stageError } = await supabase.from('result_requests')
          .update({ workflow_status: 'published' }).eq('id', item.id)
        if (stageError) throw stageError
      } else {
        const now = new Date().toISOString()
        const patch: Record<string, unknown> = { workflow_status: next }
        if (next === 'submitted') patch.submitted_at = now
        if (next === 'reviewed') patch.reviewed_at = now
        if (next === 'approved') patch.approved_at = now
        const { error } = await supabase.from('result_requests').update(patch).eq('id', item.id)
        if (error) throw error
      }
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Imeshindikana kusasisha hatua ya mtihani.')
    } finally {
      setBusy('')
    }
  }

  return <AppLayout>
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="rounded-2xl bg-gradient-to-r from-indigo-950 to-blue-900 p-6 text-white">
        <p className="text-xs uppercase tracking-widest text-blue-200">Examination Upload Progress</p>
        <h1 className="mt-2 text-2xl font-bold">Maendeleo ya Upakiaji wa Matokeo</h1>
        <p className="mt-1 text-sm text-blue-100">Fuatilia maendeleo ya kila mtihani, somo na mwalimu; angalia pia muhtasari wa matokeo ya muda kabla ya upakiaji kukamilika.</p>
      </header>

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading ? <p className="rounded-xl border bg-white p-6">Inapakia mitihani…</p>
        : items.length === 0 ? <div className="rounded-2xl border bg-white p-8 text-center text-slate-500">Hakuna mtihani ulioundwa. Tumia “Tuma Maombi ya Matokeo” kuanzisha mtihani.</div>
        : <div className="space-y-4">
          {items.map(item => {
            const subjectLinks = links.filter(link => link.request_id === item.id)
            const requestProgress = subjectLinks.flatMap(link => progress.filter(p => p.request_subject_id === link.id))
            const total = subjectLinks.reduce((sum, link) => sum + Number(rosterCounts[link.id] || 0), 0)
            const entered = requestProgress.reduce((sum, row) => sum + Number(row.students_entered || 0), 0)
            const overallPercent = percent(entered, total)
            const stage = item.workflow_status || 'open'
            const stageIndex = stages.indexOf(stage)
            const next = stageIndex >= 0 ? stages[stageIndex + 1] : undefined
            const hasProgressForEverySubject = subjectLinks.length > 0 && subjectLinks.every(link =>
              requestProgress.some(row => row.request_subject_id === link.id)
            )
            const readyToSubmit = hasProgressForEverySubject && requestProgress.length > 0 &&
              requestProgress.every(row => row.status === 'completed' &&
                Number(row.students_total) > 0 && Number(row.students_entered) === Number(row.students_total))
            const analysis = analysisByRequest[item.id]
            const analysisOpen = expandedId === item.id

            return <article key={item.id} className="overflow-hidden rounded-2xl border bg-white shadow-sm">
              <div className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap gap-2">
                      <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">{item.exam_type}</span>
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs">{item.year}</span>
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">{labels[stage] || stage}</span>
                    </div>
                    <h2 className="mt-2 text-lg font-bold text-slate-900">{item.title}</h2>
                    <p className="text-sm text-slate-500">{item.form} · Kikomo {item.max_marks || 100} · {item.due_at ? 'Mwisho: ' + new Date(item.due_at).toLocaleString('sw-TZ') : 'Hakuna tarehe ya mwisho'}</p>
                  </div>
                  <div className="min-w-24 text-right">
                    <p className="text-2xl font-bold tabular-nums text-indigo-950">{overallPercent}%</p>
                    <p className="text-xs text-slate-500">{entered} / {total} alama</p>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between text-xs text-slate-600">
                    <span>Maendeleo ya upakiaji wa mtihani</span>
                    <strong>{overallPercent}%</strong>
                  </div>
                  <ProgressBar value={overallPercent} />
                </div>

                <div className="mt-4 space-y-3">
                  {subjectLinks.length === 0 ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Mtihani huu bado hauna masomo yaliyopangiwa walimu.</p>
                    : subjectLinks.map(link => {
                      const teachers = progress.filter(row => row.request_subject_id === link.id)
                      const subjectTotal = Number(rosterCounts[link.id] || 0)
                      const subjectEntered = Number(savedEntryCounts?.[link.id] || 0)
                      const subjectPercent = percent(subjectEntered, subjectTotal)
                      return <div key={link.id} className="rounded-xl border border-slate-200 p-3">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-slate-800">{displaySubjectName(link.subject_name)}</div>
                          <div className="text-sm font-semibold tabular-nums text-slate-700">{subjectPercent}% · {subjectEntered}/{subjectTotal}</div>
                        </div>
                        <ProgressBar value={subjectPercent} />
                        {teachers.length === 0
                          ? <p className="mt-2 text-xs text-amber-700">Bado hakuna maendeleo ya mwalimu yaliyoandikwa kwa somo hili.</p>
                          : <div className="mt-3 space-y-3">
                            {teachers.map((teacher, index) => {
                              const teacherPercent = percent(Number(teacher.students_entered || 0), Number(teacher.students_total || 0))
                              return <div key={teacher.profile_id || link.id + '-' + index} className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-medium text-slate-700">{teacher.profile_id ? profileNames.get(teacher.profile_id) || 'Mwalimu' : 'Mwalimu hajapangiwa'}</span>
                                  <span className="tabular-nums text-slate-600">{teacherPercent}% · {teacher.students_entered}/{teacher.students_total} wanafunzi</span>
                                </div>
                                <ProgressBar value={teacherPercent} />
                              </div>
                            })}
                          </div>}
                      </div>
                    })}
                </div>

                {savedEntryCounts !== null && subjectLinks.reduce((sum, link) => sum + Number(savedEntryCounts[link.id] || 0), 0) === 0 && <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Hakuna alama zilizohifadhiwa na walimu bado (0%). Kitufe cha kuhamisha matokeo kitawezeshwa baada ya angalau alama moja kuhifadhiwa.</p>}
                {savedEntryCounts === null && !loading && <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Hatuwezi kuthibitisha alama zilizohifadhiwa kwa sasa; kitufe cha kuhamisha matokeo kimezimwa kwa usalama.</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button onClick={() => void toggleAnalysis(item)} disabled={analysisLoading === item.id}
                    className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-800 disabled:opacity-50">
                    {analysisLoading === item.id ? 'Inaandaa uchambuzi…' : analysisOpen ? 'Ficha matokeo ya muda' : 'Tazama matokeo ya muda'}
                  </button>
                  <button disabled={busy !== '' || savedEntryCounts === null || subjectLinks.reduce((sum, link) => sum + Number(savedEntryCounts?.[link.id] || 0), 0) === 0} onClick={() => void pushResults(item)}
                    className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
                    {busy === item.id + ':push' ? 'Inasukuma matokeo…' : item.published_at ? 'Push matokeo mapya' : 'Badili kuwa matokeo'}
                  </button>
                  <button disabled={busy !== ''} onClick={() => void deleteRequest(item)}
                    className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 disabled:opacity-40">
                    {busy === item.id + ':delete' ? 'Inafuta ombi…' : 'Futa ombi la kupakia matokeo'}
                  </button>
                  {next && <button disabled={busy !== '' || (next === 'submitted' && !readyToSubmit)}
                    onClick={() => void move(item, next)}
                    className="rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
                    {busy === item.id ? 'Inahifadhi…' : ({ submitted: 'Thibitisha kupokea', reviewed: 'Weka kuwa imekaguliwa', approved: 'Idhinisha matokeo', published: 'Chapisha matokeo rasmi' } as Record<string, string>)[next]}
                  </button>}
                </div>
              </div>

              {analysisOpen && <div className="border-t bg-slate-50/70 p-5">
                <div className="mb-4">
                  <h3 className="text-lg font-bold text-slate-900">Muhtasari wa matokeo ya muda</h3>
                  <p className="mt-1 text-xs leading-5 text-slate-600">Division zinahesabiwa kwa wanafunzi ambao tayari wana alama za masomo yote waliyosajiliwa kwenye mtihani huu. Wengine wanaonyeshwa kama bado; alama ambazo hazijaingizwa hazichukuliwi kuwa sifuri.</p>
                </div>
                {analysisLoading === item.id ? <p className="rounded-xl bg-white p-5 text-sm text-slate-500">Inakusanya alama zilizowekwa…</p>
                  : analysisErrors[item.id] ? <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{analysisErrors[item.id]}</p>
                  : !analysis || analysis.totalStudents === 0 ? <p className="rounded-xl bg-white p-5 text-sm text-slate-500">Bado hakuna orodha ya wanafunzi iliyohifadhiwa kwenye ombi hili.</p>
                  : <>
                    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      <div className="rounded-xl border bg-white p-3"><p className="text-xs text-slate-500">Wanafunzi wote</p><p className="mt-1 text-2xl font-bold">{analysis.totalStudents}</p></div>
                      <div className="rounded-xl border bg-white p-3"><p className="text-xs text-slate-500">Wamekamilisha masomo yote</p><p className="mt-1 text-2xl font-bold text-emerald-700">{analysis.completeStudents}</p></div>
                      <div className="rounded-xl border bg-white p-3"><p className="text-xs text-slate-500">Bado hawajakamilika</p><p className="mt-1 text-2xl font-bold text-amber-700">{Math.max(0, analysis.totalStudents - analysis.completeStudents)}</p></div>
                      <div className="rounded-xl border bg-white p-3"><p className="text-xs text-slate-500">Ukomavu wa matokeo</p><p className="mt-1 text-2xl font-bold">{percent(analysis.completeStudents, analysis.totalStudents)}%</p></div>
                    </div>

                    <section className="mb-5 overflow-hidden rounded-xl border bg-white">
                      <div className="border-b px-4 py-3"><h4 className="font-bold">Division za muda</h4><p className="text-xs text-slate-500">Wanafunzi waliokamilisha alama za masomo yote tu</p></div>
                      <div className="overflow-x-auto">
                        <table className="min-w-full text-sm">
                          <thead className="bg-slate-100 text-slate-600"><tr>
                            {['Division I', 'Division II', 'Division III', 'Division IV', 'Division 0', 'Bado'].map(label => <th key={label} className="whitespace-nowrap px-4 py-3 text-center font-semibold">{label}</th>)}
                          </tr></thead>
                          <tbody><tr>
                            {divisionNames.map(division => <td key={division} className="px-4 py-4 text-center text-lg font-bold tabular-nums">{analysis.divisions[division] || 0}</td>)}
                            <td className="px-4 py-4 text-center text-lg font-bold tabular-nums text-amber-700">{Math.max(0, analysis.totalStudents - analysis.completeStudents)}</td>
                          </tr></tbody>
                        </table>
                      </div>
                    </section>

                    <section className="overflow-hidden rounded-xl border bg-white">
                      <div className="border-b px-4 py-3"><h4 className="font-bold">Ufaulu wa kila somo</h4><p className="text-xs text-slate-500">Hesabu zinatumia alama ambazo walimu wameingiza hadi sasa</p></div>
                      <div className="overflow-x-auto">
                        <table className="min-w-[980px] w-full text-xs">
                          <thead className="bg-slate-100 text-slate-600"><tr>
                            {['SOMO', 'WALIOSAJILIWA', 'ALAMA ZILIZOINGIZWA', 'A', 'B', 'C', 'D', 'F', 'WALIOFAULU', 'UFAULU %', 'GPA', 'KUNDI'].map(label => <th key={label} className="whitespace-nowrap px-3 py-3 text-left font-semibold">{label}</th>)}
                          </tr></thead>
                          <tbody>
                            {analysis.subjects.map(subject => <tr key={subject.id} className="border-t">
                              <td className="px-3 py-3 font-semibold text-slate-800">{subject.name}</td>
                              <td className="px-3 py-3 tabular-nums">{subject.registered}</td>
                              <td className="px-3 py-3 tabular-nums">{subject.entered}</td>
                              {['A', 'B', 'C', 'D', 'F', 'ABS'].map(grade => <td key={grade} className="px-3 py-3 tabular-nums">{subject.grades[grade] || 0}</td>)}
                              <td className="px-3 py-3 font-semibold tabular-nums">{subject.passed}</td>
                              <td className="px-3 py-3 tabular-nums">{subject.passRate === null ? '—' : subject.passRate.toFixed(1) + '%'}</td>
                              <td className="px-3 py-3 tabular-nums">{subject.gpa}</td>
                              <td className="px-3 py-3 whitespace-nowrap">{subject.competency}</td>
                            </tr>)}
                          </tbody>
                        </table>
                      </div>
                    </section>
                    <p className="mt-3 text-xs text-slate-500">Huu ni muhtasari wa muda wa maandalizi; haujaandikwa kwenye matokeo rasmi ya shule. Matokeo rasmi yataendelea kutengenezwa baada ya hatua za uhakiki na idhini.</p>
                  </>}
              </div>}
            </article>
          })}
        </div>}
    </div>
  </AppLayout>
}
