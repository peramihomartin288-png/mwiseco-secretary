/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'
import { sortGirlsFirst } from '../../lib/studentSort'

export default function ViewResultDetails() {
  const { schoolNumber, examType, year, form } = useParams()
  const navigate = useNavigate()
  
  const [students, setStudents] = useState<any[]>([])
  const [centreData, setCentreData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const isNecta = ['CSEE', 'FTNA', 'PSLE'].includes(examType || '')
  const tableName = isNecta ? 'results_necta' : 'results_school'

  const [isEditing, setIsEditing] = useState(false)
  const [editCentre, setEditCentre] = useState<any>({})
  const [isSaving, setIsSaving] = useState(false)
  
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null)
  const [studentForm, setStudentForm] = useState<any>({})
  const [subjectsString, setSubjectsString] = useState('')

  // Search & Sort
  const [searchTerm, setSearchTerm] = useState('')
  const [sortBy, setSortBy] = useState<'number' | 'points' | 'division'>('number')

  // Student detail modal
  const [selectedStudent, setSelectedStudent] = useState<any>(null)

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  const fetchData = async () => {
    setLoading(true)
    try {
      let centreQuery = supabase.from('exam_centres').select('*')
        .eq('school_number', schoolNumber).eq('exam_type', examType).eq('year', year)
      if (!isNecta && form) centreQuery = centreQuery.eq('form', form)
      const { data: centre, error: centreError } = await centreQuery.maybeSingle()
      if (centreError) {
        console.error('Results centre summary query failed:', centreError)
        showToast('Imeshindikana kusoma muhtasari: ' + centreError.message, 'error')
      }
      setCentreData(centre || null)
      setEditCentre(centre || {})

      let resultsQuery = supabase.from(tableName).select('*').eq('exam_type', examType).eq('year', year)
      if (!isNecta) {
        if (form) resultsQuery = resultsQuery.eq('form', form)
        resultsQuery = resultsQuery.like('student_number', `${schoolNumber}/%`)
      }
      const { data: results, error: resultsError } = await resultsQuery
        .order(isNecta ? 'exam_number' : 'student_name', { ascending: true })
      if (resultsError) {
        console.error('Results candidates query failed:', resultsError)
        showToast('Imeshindikana kupakia orodha ya wanafunzi: ' + resultsError.message, 'error')
        setStudents([])
        return
      }
      let enrichedResults = results || []

      // FTNA 2026 candidate names must come from the Form Two Mock 2026
      // results, not the current student registry (which may contain promoted
      // Form Three records or later cohort names).
      if (isNecta && examType === 'FTNA' && year === '2026' && enrichedResults.length > 0) {
        const candidateNumbers = enrichedResults
          .map((row: any) => String(row.exam_number || row.student_number || '').trim())
          .filter(Boolean)
        const mockNameByNumber = new Map<string, string>()

        for (let offset = 0; offset < candidateNumbers.length; offset += 100) {
          const numberChunk = candidateNumbers.slice(offset, offset + 100)
          const { data: mockRows, error: mockError } = await supabase
            .from('results_school')
            .select('student_number,student_name')
            .eq('exam_type', 'Mock')
            .eq('form', 'Form 2')
            .eq('year', '2026')
            .in('student_number', numberChunk)

          if (mockError) {
            console.error('FTNA 2026 Form Two Mock name lookup failed:', mockError)
            showToast('Majina ya Mock Form Two 2026 hayakuweza kusomwa: ' + mockError.message, 'error')
            break
          }

          for (const row of mockRows || []) {
            const number = String(row.student_number || '').trim()
            const name = String(row.student_name || '').trim()
            if (number && name) mockNameByNumber.set(number, name)
          }
        }

        enrichedResults = enrichedResults.map((row: any) => {
          const number = String(row.exam_number || row.student_number || '').trim()
          const mockName = mockNameByNumber.get(number) || ''
          return {
            ...row,
            // Prefer the verified Mock 2026 name over any stale name in FTNA.
            student_name: mockName,
          }
        })
      }

      setStudents(sortGirlsFirst(enrichedResults))
    } catch (error) {
      console.error('Unexpected error while loading results:', error)
      showToast('Hitilafu imetokea wakati wa kupakia matokeo. Tafadhali jaribu tena.', 'error')
      setStudents([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchData() }, [schoolNumber, examType, year, form])

  const handleSaveCentre = async () => {
    setIsSaving(true)
    let centreUpdate = supabase.from('exam_centres').update({
      total_passed: editCentre.total_passed,
      centre_gpa: editCentre.centre_gpa,
      div_1: editCentre.div_1, div_2: editCentre.div_2, div_3: editCentre.div_3, div_4: editCentre.div_4, div_0: editCentre.div_0
    }).eq('school_number', schoolNumber).eq('exam_type', examType).eq('year', year)
    if (!isNecta && form) centreUpdate = centreUpdate.eq('form', form)
    const { error } = await centreUpdate
    if (error) showToast('Kosa: ' + error.message, 'error')
    else { setIsEditing(false); fetchData(); showToast('Taarifa za kituo zimehifadhiwa!', 'success') }
    setIsSaving(false)
  }

  const handleEditClick = (student: any) => {
    setEditingStudentId(student.id)
    setStudentForm(student)
    
    if (student.subjects && Object.keys(student.subjects).length > 0) {
      const str = Object.entries(student.subjects).map(([k, v]) => `${k}: ${v}`).join(', ')
      setSubjectsString(str)
    } else {
      setSubjectsString('')
    }
  }

  const handleSaveStudent = async (id: string) => {
    setIsSaving(true)
    
    let subjectsObj = {}
    if (subjectsString.trim() !== '') {
      subjectsString.split(',').forEach(item => {
        const [sub, grade] = item.split(':')
        if (sub && grade) subjectsObj[sub.trim().toUpperCase()] = grade.trim().toUpperCase()
      })
    }

    const updateData: any = {
      sex: studentForm.sex,
      points: studentForm.points,
      division: studentForm.division,
      subjects: subjectsObj
    }

    if (!isNecta) {
      updateData.student_name = studentForm.student_name
    }

    const { error } = await supabase.from(tableName).update(updateData).eq('id', id)
    
    if (error) showToast('Kosa: ' + error.message, 'error')
    else { setEditingStudentId(null); fetchData(); showToast('Matokeo yamehifadhiwa!', 'success') }
    setIsSaving(false)
  }

  // Filter & sort
  const filteredStudents = sortGirlsFirst(students.filter(s => !searchTerm ||
    (isNecta ? s.exam_number : s.student_name)?.toLowerCase().includes(searchTerm.toLowerCase())
  ))

  const divisionCounts = {
    I: centreData?.div_1 || 0,
    II: centreData?.div_2 || 0,
    III: centreData?.div_3 || 0,
    IV: centreData?.div_4 || 0,
    '0': centreData?.div_0 || 0,
  }
  const totalDivisions = Object.values(divisionCounts).reduce((a, b) => a + b, 0)

  // Derive NECTA centre totals directly from the stored candidate results.
  const nectaDivisions = {
    I: students.filter(s => String(s.division || '').toUpperCase() === 'I').length,
    II: students.filter(s => String(s.division || '').toUpperCase() === 'II').length,
    III: students.filter(s => String(s.division || '').toUpperCase() === 'III').length,
    IV: students.filter(s => String(s.division || '').toUpperCase() === 'IV').length,
    '0': students.filter(s => String(s.division || '').toUpperCase() === '0').length,
  }
  const nectaPassed = nectaDivisions.I + nectaDivisions.II + nectaDivisions.III + nectaDivisions.IV
  const nectaGpa = students.length
    ? (students.reduce((sum, student) => sum + (Number(student.points) || 0), 0) / students.length / 7).toFixed(4)
    : '0.0000'
  const gradePoints = (value: unknown) => {
    const grade = String(value ?? '').split('|')[0].trim().toUpperCase()
    return ({ A: 1, B: 2, C: 3, D: 4, F: 5 } as Record<string, number>)[grade] ?? null
  }

  // Define this before building nectaSubjects: the mapping executes immediately.
  const displaySubjectName = (subject: string) => subject.trim().toUpperCase() === 'HISTORIA' ? 'HISTORY' : subject.toUpperCase()
  const nectaSubjects = Array.from(new Set<string>(students.flatMap(student =>
    student.subjects && typeof student.subjects === 'object' && !Array.isArray(student.subjects)
      ? Object.keys(student.subjects) : []
  ))).sort().map(subject => {
    const grades = students.map(student => gradePoints(student.subjects?.[subject]))
      .filter((point): point is number => point !== null)
    const average = grades.length ? grades.reduce((sum, point) => sum + point, 0) / grades.length : null
    const competency = average === null ? '—'
      : average <= 1.5 ? 'Grade A (Excellent)'
      : average <= 2.5 ? 'Grade B (Very Good)'
      : average <= 3.5 ? 'Grade C (Good)'
      : average <= 4.5 ? 'Grade D (Satisfactory)' : 'Grade F (Fail)'
    return {
      name: displaySubjectName(subject),
      registered: students.filter(student => student.subjects && Object.prototype.hasOwnProperty.call(student.subjects, subject)).length,
      sat: grades.length,
      pass: students.filter(student => ['A', 'B', 'C', 'D'].includes(String(student.subjects?.[subject] ?? '').split('|')[0].trim().toUpperCase())).length,
      gpa: average === null ? '—' : average.toFixed(4),
      competency,
    }
  })

  const divisionConfig: any = {
    I: { bg: 'bg-emerald-500', light: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
    II: { bg: 'bg-blue-500', light: 'bg-blue-100 text-blue-700 border-blue-200' },
    III: { bg: 'bg-amber-500', light: 'bg-amber-100 text-amber-700 border-amber-200' },
    IV: { bg: 'bg-orange-500', light: 'bg-orange-100 text-orange-700 border-orange-200' },
    '0': { bg: 'bg-red-500', light: 'bg-red-100 text-red-700 border-red-200' },
  }
  const getDivConfig = (div: string) => divisionConfig[div] || { light: 'bg-slate-100 text-slate-700 border-slate-200', bg: 'bg-slate-400' }

  const parseSubjects = (subjects: any) => {
    if (!subjects) return []
    if (typeof subjects === 'string') {
      try { subjects = JSON.parse(subjects) } catch { return [] }
    }
    if (typeof subjects !== 'object') return []
    return Object.entries(subjects).map(([key, val]) => ({ subject: key, grade: val as string }))
  }

  // Print the complete NECTA candidate list. Include a name column only when
  // at least one imported candidate record actually contains a name.
  const handleDownloadNectaPdf = () => {
    if (!isNecta || students.length === 0) {
      showToast('Hakuna matokeo ya NECTA ya kupakua.', 'error')
      return
    }

    const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char] || char))
    const divisions = ['I', 'II', 'III', 'IV', '0']
    const genders = ['F', 'M']
    const count = (sex: string, division: string) => students.filter(student =>
      String(student.sex || '').toUpperCase() === sex &&
      String(student.division || '').toUpperCase() === division).length
    const total = (division: string) => students.filter(student =>
      String(student.division || '').toUpperCase() === division).length
    const absentCandidates = students.filter(student =>
      !student.division || ['ABS', 'ABSENT'].includes(String(student.division).toUpperCase())).length
    const hasCandidateNames = students.some(student =>
      String(student.student_name || student.full_name || student.name || '').trim() !== ''
    )

    const subjectShortName = (subject: string) => {
      const key = subject.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
      const aliases: Record<string, string> = {
        'civics': 'CIV', 'history': 'HIST', 'historia': 'HIST',
        'geography': 'GEO', 'elimu ya dini ya kiislamu': 'EDK',
        'kiswahili': 'KISW', 'english': 'ENGLISH', 'english language': 'ENGLISH',
        'literature in english': 'LIT', 'physics': 'PHY', 'chemistry': 'CHEM',
        'biology': 'BIO', 'basic mathematics': 'B/MATH',
        'business studies': 'B/STUDIES', 'business study': 'B/STUDIES',
        'historia ya tanzania na maadili': 'HISTORIA'
      }
      return aliases[key] || displaySubjectName(subject).slice(0, 10).toUpperCase()
    }
    const candidateRowsHtml = students.map(student => {
      const number = String(student.exam_number || student.student_number || '—')
      const name = String(student.student_name || student.full_name || student.name || '').trim()
      const sex = String(student.sex || '—').toUpperCase()
      const division = String(student.division || 'ABS').toUpperCase()
      const points = student.points == null || student.points === '' ? '—' : String(student.points)
      const gradeList = parseSubjects(student.subjects).map((item: any) => {
        const grade = String(item.grade ?? '').split('|')[0].trim().toUpperCase()
        return grade ? subjectShortName(item.subject) + ' - ' + grade : null
      }).filter(Boolean).join(', ')
      const candidateCell = '<strong>' + escapeHtml(number) + '</strong>' +
        (hasCandidateNames && name ? '<span>' + escapeHtml(name.toUpperCase()) + '</span>' : '')
      return '<tr><td class="cno">' + candidateCell + '</td>' +
        '<td>' + escapeHtml(sex) + '</td><td>' + escapeHtml(points) + '</td>' +
        '<td>' + escapeHtml(division) + '</td><td class="detailed-subjects">' +
        escapeHtml(gradeList || '—') + '</td></tr>'
    }).join('')

    const overallHtml = [
      ['EXAMINATION CENTRE', schoolNumber || '—'],
      ['TOTAL REGISTERED CANDIDATES', students.length],
      ['TOTAL PASSED CANDIDATES', nectaPassed],
      ['EXAMINATION CENTRE GPA', nectaGpa]
    ].map(row => '<tr><th>' + escapeHtml(row[0]) + '</th><td>' + escapeHtml(row[1]) + '</td></tr>').join('')
    const divisionHtml = [
      ['REGIST', 'ABSENT', 'SAT', 'WITHHELD', 'NO-CA', 'CLEAN', 'DIV I', 'DIV II', 'DIV III', 'DIV IV', 'DIV 0'],
      [students.length, absentCandidates, students.length - absentCandidates, '—', '—',
        students.length - absentCandidates, total('I'), total('II'), total('III'), total('IV'), total('0')]
    ].map((row, index) => '<tr>' + row.map(cell =>
      '<' + (index === 0 ? 'th' : 'td') + '>' + escapeHtml(cell) + '</' + (index === 0 ? 'th' : 'td') + '>'
    ).join('') + '</tr>').join('')
    const subjectsHtml = nectaSubjects.map(subject =>
      '<tr><td>' + escapeHtml(subject.name) + '</td><td>' + subject.registered +
      '</td><td>' + subject.sat + '</td><td>—</td><td>—</td><td>' + subject.sat +
      '</td><td>' + subject.pass + '</td><td>' + subject.gpa +
      '</td><td>' + escapeHtml(subject.competency) + '</td></tr>'
    ).join('')
    const fileBase = `${schoolNumber || 'NECTA'}_${examType || 'RESULTS'}_${year || ''}`

    const printWindow = window.open('', '_blank')
    if (!printWindow) {
      showToast('Ruhusu pop-up kwenye browser ili kufungua ukurasa wa PDF.', 'error')
      return
    }

    printWindow.document.open()
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(fileBase)}</title>
      <style>
            @page{size:A4 portrait;margin:8mm 7mm}
            *{box-sizing:border-box}
            body{margin:0;padding:8px;font-family:'Times New Roman',Times,serif;color:#321044;font-size:10px;line-height:1.2;background:#add8e6}
            .report-head{padding:8px 0 12px;margin-bottom:22px;text-align:left}
            .school-name{font-size:18px;font-weight:700;color:#6b087b;margin:0 0 18px}
            .school-subtitle{display:none}
            .exam-title{display:block;background:transparent;color:#6b087b;padding:0;font-family:'Times New Roman',Times,serif;font-size:24px;font-weight:700;letter-spacing:0;margin:0 0 20px}
            .meta-strip{display:none}
            h3{font-size:12px;font-weight:400;text-transform:uppercase;margin:15px 0 4px;color:#6b087b;border:0;padding:0}
            table{width:100%;border-collapse:collapse;table-layout:auto}
            .summary{margin:0 0 34px}
            .division-performance{width:100%;table-layout:fixed}
            .division-summary{width:100%;table-layout:fixed}
            .division-summary th,.division-summary td{width:auto;padding:4px 2px;text-align:center;vertical-align:middle;white-space:nowrap;font-size:9px;font-variant-numeric:tabular-nums}
            .division-summary th:first-child,.division-summary td:first-child{font-weight:700;text-align:center}
            .summary.division-summary th,.summary.division-summary td{text-align:center!important}
            .division-performance th,.division-performance td{width:9.09%;padding:3px 1px;font-size:8px;line-height:1.15;text-align:center;white-space:normal;overflow-wrap:anywhere}
            .division-performance th{font-weight:700}
            .division-performance td{font-weight:400;font-variant-numeric:tabular-nums}
            th,td{border:1px solid #57527d;padding:3px 2px;text-align:center;vertical-align:middle;font-weight:400}
            th{background:#f7f5df;color:#241b38}
            .summary th,.summary td{padding:3px 4px}
            .summary tr:first-child th{background:#f7f5df;color:#241b38;text-align:left;font-size:10px}
            .summary tr:nth-child(2) td{background:#f7f5df;color:#241b38;font-weight:400;text-align:left}
            .summary tr:nth-child(3) th{background:#f7f5df;color:#241b38}
            .summary tr:last-child td{background:#f7f5df;font-weight:400;color:#241b38}
            .candidate-list{width:100%;table-layout:fixed}
            .candidate-list th{background:#f7f5df;color:#241b38;font-size:10px;font-weight:400}
            .candidate-list td{background:#fffde8;color:#241b38;font-size:9px;padding:2px 3px}
            .candidate-list tr:nth-child(even) td{background:#f8f5dc}
            .candidate-list .cno{width:15%;text-align:left;white-space:normal;overflow-wrap:anywhere}
            .candidate-list .cno strong,.candidate-list .cno span{display:block;font-weight:400}
            .candidate-list .cno span{font-size:8px;text-transform:uppercase}
            .candidate-list th:nth-child(2),.candidate-list td:nth-child(2){width:5%}
            .candidate-list th:nth-child(3),.candidate-list td:nth-child(3){width:6%}
            .candidate-list th:nth-child(4),.candidate-list td:nth-child(4){width:6%}
            .candidate-list th:nth-child(5),.candidate-list td:nth-child(5){width:68%}.candidate-list .detailed-subjects{text-align:left;font-size:8.5px;overflow-wrap:anywhere}
            .meta{text-align:center;margin:8px 0 12px;color:#321044;font-size:8px}
            .print{margin:14px auto;display:block;padding:11px 22px;background:#6b087b;color:#fff;border:0;border-radius:0;font-weight:700;font-size:12px}
            @media screen{body{padding:8px 10px;background:#add8e6}.report-head,.summary,.candidate-list{background:#add8e6}}
            @media print{.print,.print-help{display:none!important}body{background:#add8e6;-webkit-print-color-adjust:exact;print-color-adjust:exact}}

            /* High-contrast monochrome print for notice-board display */
            html,body{background:#fff!important;color:#000!important}
            body{font-weight:600}
            .report-head,.summary,.candidate-list{background:#fff!important}
            .school-name,.exam-title,h3,.meta{color:#000!important;font-weight:700}
            th,td{color:#000!important;background:#fff!important;border:1.5px solid #000!important}
            .summary th,.summary td,.candidate-list th,.candidate-list td{color:#000!important;background:#fff!important}
            .summary tr:first-child th,.summary tr:nth-child(2) td,.summary tr:nth-child(3) th,.summary tr:last-child td{color:#000!important;background:#fff!important}
            .candidate-list tr:nth-child(even) td{background:#fff!important}
            .candidate-list th,.division-summary th,.division-performance th{font-weight:900!important}
            .candidate-list td,.division-summary td,.division-performance td{font-weight:700!important}
            .candidate-list .cno strong,.candidate-list .cno span{font-weight:700!important}
            .print{background:#000!important;color:#fff!important}
            @media screen{body{background:#fff!important}.report-head,.summary,.candidate-list{background:#fff!important}}
            @media print{html,body{background:#fff!important;color:#000!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}*{box-shadow:none!important}}
          </style></head><body>
      <header class="report-head">
        <h1 class="exam-title">${escapeHtml(String(examType || '').toUpperCase())} ${escapeHtml(year || '')} EXAMINATION RESULTS</h1>
        <h2 class="school-name">${escapeHtml(schoolNumber || '')} MWISHO WA SHAMBA SECONDARY SCHOOL</h2>
      </header>
      <h3>DIVISION PERFORMANCE SUMMARY</h3>
      <table class="summary division-summary"><colgroup><col style="width:18%"><col style="width:16.4%"><col style="width:16.4%"><col style="width:16.4%"><col style="width:16.4%"><col style="width:16.4%"></colgroup><tbody>
        <tr><th>SEX</th><th>I</th><th>II</th><th>III</th><th>IV</th><th>0</th></tr>
        ${genders.map(sex => '<tr><td>' + sex + '</td>' + divisions.map(div => '<td>' + count(sex, div) + '</td>').join('') + '</tr>').join('')}
        <tr><td>T</td>${divisions.map(div => '<td>' + total(div) + '</td>').join('')}</tr>
      </tbody></table>
      <h3> </h3>
      <table class="candidate-list"><colgroup><col style="width:15%"><col style="width:5%"><col style="width:6%"><col style="width:6%"><col style="width:68%"></colgroup><thead><tr>${['CNO','SEX','AGGT','DIV','DETAILED SUBJECTS'].map(header => '<th>' + header + '</th>').join('')}</tr></thead><tbody>${candidateRowsHtml}</tbody></table>
      <h3>Examination Centre Overall Performance</h3><table class="summary"><tbody>${overallHtml}</tbody></table>
      <h3>Examination Centre Division Performance</h3><table class="summary division-performance"><colgroup>${Array.from({length:11}, () => '<col>').join('')}</colgroup><tbody>${divisionHtml}</tbody></table>
      <h3>Examination Centre Subjects Performance</h3><table class="summary"><thead><tr>${['SUBJECT NAME','REG','SAT','NO-CA','W/HD','CLEAN','PASS','GPA','COMPETENCY LEVEL'].map(header => '<th>' + header + '</th>').join('')}</tr></thead><tbody>${subjectsHtml}</tbody></table>
      <p class="meta print-help">Kwenye simu: chagua “Save as PDF / Hifadhi kama PDF” kwenye menyu ya kuchapisha.</p>
      <button class="print" onclick="window.focus();window.print()">CHAPISHA / HIFADHI KAMA PDF</button>
      </body></html>`)
    printWindow.document.close()

    // Match the school-results PDF flow: wait for layout before opening Android print.
    const openPrintDialog = async () => {
      if (printWindow.closed) return
      try { await printWindow.document.fonts.ready } catch { /* use system fonts */ }
      await new Promise<void>(resolve => {
        printWindow.requestAnimationFrame(() => {
          printWindow.requestAnimationFrame(() => resolve())
        })
      })
      window.setTimeout(() => {
        if (!printWindow.closed) {
          printWindow.focus()
          printWindow.print()
        }
      }, 500)
    }
    void openPrintDialog()
  }

  const getGradeColor = (grade: string) => {
    const g = grade?.split('|')[0].trim().toUpperCase()
    if (g === 'A') return 'bg-emerald-100 text-emerald-700 border-emerald-200'
    if (g === 'B') return 'bg-blue-100 text-blue-700 border-blue-200'
    if (g === 'C') return 'bg-amber-100 text-amber-700 border-amber-200'
    if (g === 'D') return 'bg-orange-100 text-orange-700 border-orange-200'
    if (g === 'F') return 'bg-red-100 text-red-700 border-red-200'
    return 'bg-slate-100 text-slate-700 border-slate-200'
  }

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto space-y-6 animate-fade-in">
        
        {/* Toast */}
        {toast && (
          <div className={`fixed top-4 right-4 z-[100] flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-2xl border backdrop-blur-xl animate-slide-down ${
            toast.type === 'success' 
              ? 'bg-emerald-50/95 border-emerald-200 text-emerald-800' 
              : 'bg-red-50/95 border-red-200 text-red-800'
          }`}>
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d={toast.type === 'success' ? "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" : "M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"} />
            </svg>
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        )}

        {/* Header Banner */}
        <div className="relative overflow-hidden rounded-2xl bg-black p-6 sm:p-8 shadow-xl shadow-blue-950/40">

          <div className="relative">
            <div className="flex items-center justify-between mb-4">
              <button 
                onClick={() => navigate('/dashboard/results')} 
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-300 bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg backdrop-blur transition"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
                </svg>
                Rudi
              </button>

              <button 
                onClick={() => setIsEditing(!isEditing)} 
                className={`group inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-xs transition-all ${
                  isEditing 
                    ? 'bg-red-500 hover:bg-red-600 text-white shadow-md shadow-red-900/30' 
                    : 'bg-white hover:bg-indigo-50 text-indigo-900 shadow-md'
                }`}
              >
                {isEditing ? (
                  <>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Ghairi Kuedit
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                    Hariri
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-2.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/30 text-[10px] font-bold text-white uppercase tracking-wider backdrop-blur-sm">
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse"></span>
                    {isEditing ? 'Hali ya Kuedit' : isNecta ? 'Matokeo ya NECTA' : 'Matokeo ya Shule'}
                  </span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {isNecta ? `${examType} ${year} EXAMINATION RESULTS` : `Matokeo ya ${year}`}
                </h1>
                <p className="text-neutral-300 text-sm mt-1.5 font-medium flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    {examType}
                  </span>
                  <span className="text-neutral-500">·</span>
                  <span className="inline-flex items-center gap-1">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                    </svg>
                    Kituo: {schoolNumber}
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-3 bg-white/10 backdrop-blur border border-white/20 rounded-xl p-3 self-start sm:self-auto">
                <div className="text-center px-3 border-r border-white/20">
                  <p className="text-2xl font-bold text-white">{students.length}</p>
                  <p className="text-[10px] text-indigo-200 uppercase tracking-wider font-semibold">Wanafunzi</p>
                </div>
                <div className="text-center px-3">
                  <p className="text-2xl font-bold text-white">{isNecta ? nectaPassed : (centreData?.total_passed || 0)}</p>
                  <p className="text-[10px] text-indigo-200 uppercase tracking-wider font-semibold">Waliofaulu</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-2xl border border-slate-100 p-6">
                <div className="h-5 bg-slate-100 rounded w-1/3 mb-4 animate-pulse"></div>
                <div className="space-y-2">
                  <div className="h-4 bg-slate-100 rounded w-full animate-pulse"></div>
                  <div className="h-4 bg-slate-100 rounded w-5/6 animate-pulse"></div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {!isNecta && <>
            {/* 1. OVERVIEW CARDS */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="relative bg-white rounded-2xl p-4 border border-slate-100 shadow-sm overflow-hidden">
                <div className="absolute -top-8 -right-8 w-20 h-20 bg-emerald-50 rounded-full blur-xl"></div>
                <div className="relative">
                  <div className="flex items-center gap-2 mb-1">
                    <svg className="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Waliofaulu</span>
                  </div>
                  {isEditing ? (
                    <input 
                      type="number" 
                      value={editCentre.total_passed || ''} 
                      onChange={e => setEditCentre({...editCentre, total_passed: e.target.value})} 
                      className="w-full text-xl font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 outline-none transition"
                    />
                  ) : (
                    <p className="text-2xl font-bold text-slate-800">{centreData?.total_passed || '—'}</p>
                  )}
                </div>
              </div>

              <div className="relative bg-white rounded-2xl p-4 border border-slate-100 shadow-sm overflow-hidden">
                <div className="absolute -top-8 -right-8 w-20 h-20 bg-indigo-50 rounded-full blur-xl"></div>
                <div className="relative">
                  <div className="flex items-center gap-2 mb-1">
                    <svg className="w-4 h-4 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                    </svg>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">GPA</span>
                  </div>
                  {isEditing ? (
                    <input 
                      type="text" 
                      value={editCentre.centre_gpa || ''} 
                      onChange={e => setEditCentre({...editCentre, centre_gpa: e.target.value})} 
                      className="w-full text-xl font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 outline-none transition"
                    />
                  ) : (
                    <p className="text-2xl font-bold text-slate-800">{centreData?.centre_gpa || '—'}</p>
                  )}
                </div>
              </div>

              <div className="relative bg-white rounded-2xl p-4 border border-slate-100 shadow-sm overflow-hidden">
                <div className="absolute -top-8 -right-8 w-20 h-20 bg-amber-50 rounded-full blur-xl"></div>
                <div className="relative">
                  <div className="flex items-center gap-2 mb-1">
                    <svg className="w-4 h-4 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v13m0-13V6a2 2 0 112 2h-2zm0 0V5.5A2.5 2.5 0 109.5 8H12zm-7 4h14M5 12a2 2 0 110-4h14a2 2 0 110 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
                    </svg>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Div I</span>
                  </div>
                  {isEditing ? (
                    <input 
                      type="number" 
                      value={editCentre.div_1 || ''} 
                      onChange={e => setEditCentre({...editCentre, div_1: e.target.value})} 
                      className="w-full text-xl font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 outline-none transition"
                    />
                  ) : (
                    <p className="text-2xl font-bold text-slate-800">{divisionCounts.I}</p>
                  )}
                </div>
              </div>

              <div className="relative bg-white rounded-2xl p-4 border border-slate-100 shadow-sm overflow-hidden">
                <div className="absolute -top-8 -right-8 w-20 h-20 bg-blue-50 rounded-full blur-xl"></div>
                <div className="relative">
                  <div className="flex items-center gap-2 mb-1">
                    <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                    </svg>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Jumla</span>
                  </div>
                  <p className="text-2xl font-bold text-slate-800">{totalDivisions}</p>
                </div>
              </div>
            </div>
            </>}

            {/* Save Button wakati wa kuedit */}
            {isEditing && (
              <div className="sticky top-4 z-20 bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-2 text-xs">
                  <svg className="w-4 h-4 text-amber-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <span className="text-amber-800 font-semibold">Unarekebisha taarifa za kituo</span>
                </div>
                <button 
                  onClick={handleSaveCentre} 
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-lg font-semibold text-xs shadow-md hover:shadow-lg transition disabled:opacity-60"
                >
                  {isSaving ? (
                    <>
                      <svg className="animate-spin w-3.5 h-3.5" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                      </svg>
                      Inahifadhi...
                    </>
                  ) : (
                    <>
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                      </svg>
                      Hifadhi Kituo
                    </>
                  )}
                </button>
              </div>
            )}

            {/* 2. DIVISION DISTRIBUTION */}
            {!isNecta && <>
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                  <h2 className="text-sm font-bold text-slate-800">Mgawanyo wa Division</h2>
                </div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  {isEditing ? 'Inarekebishwa' : `${totalDivisions} wanafunzi`}
                </span>
              </div>

              <div className="p-5 space-y-3">
                {(['I', 'II', 'III', 'IV', '0'] as const).map((div) => {
                  const key = div === '0' ? 'div_0' : `div_${['I','II','III','IV'].indexOf(div) + 1}`
                  const count = divisionCounts[div]
                  const percent = totalDivisions > 0 ? (count / totalDivisions) * 100 : 0
                  const config = getDivConfig(div)
                  return (
                    <div key={div}>
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-bold border ${config.light}`}>
                            {div}
                          </span>
                          <span className="text-xs font-semibold text-slate-700">Division {div}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {isEditing ? (
                            <input 
                              type="number" 
                              value={editCentre[key] || ''} 
                              onChange={e => setEditCentre({...editCentre, [key]: e.target.value})} 
                              className="w-16 text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-center focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 outline-none transition"
                            />
                          ) : (
                            <>
                              <span className="text-xs font-bold text-slate-800">{count}</span>
                              <span className="text-[10px] text-slate-400">({percent.toFixed(0)}%)</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div 
                          className={`h-full ${config.bg} rounded-full transition-all duration-700`}
                          style={{ width: `${percent}%` }}
                        ></div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
            </>}

            {isNecta && (
              <section className="overflow-x-auto border-2 border-black bg-white text-black">
                <h2 className="bg-black px-2 py-1 text-sm font-bold uppercase text-white">Division Performance Summary</h2>
                <table className="w-full border-collapse text-center text-xs">
                  <thead><tr className="bg-neutral-200">
                    <th className="border border-black px-2 py-1">SEX</th>
                    {(['I', 'II', 'III', 'IV', '0'] as const).map(div => <th key={div} className="border border-black px-2 py-1">{div}</th>)}
                  </tr></thead>
                  <tbody>
                    {(['F', 'M'] as const).map(sex => <tr key={sex}>
                      <th className="border border-black px-2 py-1">{sex}</th>
                      {(['I', 'II', 'III', 'IV', '0'] as const).map(div => <td key={div} className="border border-black px-2 py-1">{students.filter(s => String(s.sex || '').toUpperCase() === sex && String(s.division || '').toUpperCase() === div).length}</td>)}
                    </tr>)}
                    <tr className="bg-neutral-200 font-bold"><th className="border border-black px-2 py-1">T</th>
                      {(['I', 'II', 'III', 'IV', '0'] as const).map(div => <td key={div} className="border border-black px-2 py-1">{nectaDivisions[div]}</td>)}
                    </tr>
                  </tbody>
                </table>
              </section>
            )}

            {/* 3. ORODHA YA WANAFUNZI */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-100 bg-slate-50/50">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <svg className="w-4 h-4 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                    </svg>
                    <h2 className="text-sm font-bold text-slate-800">Orodha ya Wanafunzi</h2>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                      {filteredStudents.length}
                    </span>
                  </div>
                  {isNecta && (
                    <button
                      type="button"
                      onClick={handleDownloadNectaPdf}
                      disabled={students.length === 0}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      ⬇ Pakua Matokeo PDF
                    </button>
                  )}
                </div>

                {!isEditing && (
                  <div className="flex flex-col sm:flex-row gap-2 mt-3">
                    <div className="relative flex-1 group">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                        <svg className="w-4 h-4 text-slate-400 group-focus-within:text-indigo-600 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                      </div>
                      <input
                        type="text"
                        placeholder={isNecta ? "Tafuta namba ya mtihani..." : "Tafuta jina la mwanafunzi..."}
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-10 pr-10 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-all"
                      />
                      {searchTerm && (
                        <button
                          onClick={() => setSearchTerm('')}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200">
                      <span className="px-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Panga:</span>
                      {[
                        { key: 'number', label: isNecta ? 'Namba' : 'Jina' },
                        { key: 'points', label: 'Points' },
                        { key: 'division', label: 'Division' }
                      ].map((s) => (
                        <button
                          key={s.key}
                          onClick={() => setSortBy(s.key as any)}
                          className={`px-2.5 py-1 rounded text-[10px] font-semibold transition-all ${
                            sortBy === s.key ? 'bg-indigo-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {filteredStudents.length === 0 ? (
                <div className="p-12 text-center">
                  <div className="w-16 h-16 mx-auto mb-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center">
                    <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </div>
                  <h3 className="text-sm font-bold text-slate-800 mb-1">Hakuna Mwanafunzi</h3>
                  <p className="text-xs text-slate-500">
                    {searchTerm ? `Hatukupata mwanafunzi mwenye "${searchTerm}"` : 'Hakuna wanafunzi kwenye kituo hiki.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-black border-b-2 border-black">
                      <tr>
                        <th className="px-4 py-3 text-[10px] font-black text-white uppercase tracking-widest text-left">#</th>
                        <th className="px-4 py-3 text-[10px] font-black text-white uppercase tracking-widest text-left">
                          {isNecta ? 'Namba ya Mtihani' : 'Namba'}
                        </th>
                        {!isNecta && <th className="px-4 py-3 text-[10px] font-black text-white uppercase tracking-widest text-left">Jina la Mwanafunzi</th>}
                        <th className="px-4 py-3 text-[10px] font-black text-white uppercase tracking-widest">Jinsia</th>
                        <th className="px-4 py-3 text-[10px] font-black text-white uppercase tracking-widest">Points</th>
                        <th className="px-4 py-3 text-[10px] font-black text-white uppercase tracking-widest">Division</th>
                        <th className="px-4 py-3 text-[10px] font-black text-white uppercase tracking-widest text-right">
                          {isEditing ? 'Vitendo' : 'Masomo'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-blue-200 bg-white">
                      {filteredStudents.map((s, idx) => {
                        const isRowEditing = editingStudentId === s.id
                        return (
                          <tr 
                            key={s.id} 
                            className={`transition-colors ${
                              isRowEditing 
                                ? 'bg-amber-50/60' 
                                : 'odd:bg-white even:bg-neutral-100 hover:bg-neutral-200 group cursor-pointer'
                            }`}
                            onClick={() => !isEditing && !isRowEditing && setSelectedStudent(s)}
                          >
                            <td className="px-4 py-3 text-xs font-mono text-slate-400">{idx + 1}</td>
                            <td className="px-4 py-3 font-mono font-bold text-black text-xs whitespace-nowrap">
                              {isNecta ? (s.exam_number || s.student_number || '—') : (s.student_number || '—')}
                            </td>
                            {!isNecta && <td className="px-4 py-3 font-semibold text-slate-800 text-xs">
                              {isRowEditing ? (
                                <input 
                                  type="text" 
                                  value={studentForm.student_name} 
                                  onChange={e => setStudentForm({...studentForm, student_name: e.target.value})} 
                                  className="w-full text-xs bg-white border border-slate-200 rounded-md px-2 py-1 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 outline-none"
                                />
                              ) : (
                                s.student_name || '—'
                              )}
                            </td>}
                            <td className="px-4 py-3">
                              {isRowEditing ? (
                                <select 
                                  value={studentForm.sex} 
                                  onChange={e => setStudentForm({...studentForm, sex: e.target.value})} 
                                  className="w-16 text-xs bg-white border border-slate-200 rounded-md px-1.5 py-1 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 outline-none"
                                >
                                  <option value="M">M</option>
                                  <option value="F">F</option>
                                </select>
                              ) : (
                                <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[10px] font-bold ${
                                  isNecta ? 'bg-white text-black border border-black' : (s.sex === 'M' ? 'bg-blue-100 text-blue-700' : 'bg-pink-100 text-pink-700')
                                }`}>
                                  {s.sex}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {isRowEditing ? (
                                <input 
                                  type="number" 
                                  value={studentForm.points} 
                                  onChange={e => setStudentForm({...studentForm, points: e.target.value})} 
                                  className="w-16 text-xs font-mono bg-white border border-slate-200 rounded-md px-1.5 py-1 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 outline-none"
                                />
                              ) : (
                                <span className="font-mono font-semibold text-slate-700 text-xs">{s.points}</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {isRowEditing ? (
                                <select 
                                  value={studentForm.division} 
                                  onChange={e => setStudentForm({...studentForm, division: e.target.value})} 
                                  className="w-16 text-xs bg-white border border-slate-200 rounded-md px-1.5 py-1 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 outline-none"
                                >
                                  <option value="I">I</option>
                                  <option value="II">II</option>
                                  <option value="III">III</option>
                                  <option value="IV">IV</option>
                                  <option value="0">0</option>
                                </select>
                              ) : (
                                <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] font-bold border ${isNecta ? 'border-black bg-white text-black' : getDivConfig(s.division).light}`}>
                                  Div {s.division}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {isEditing ? (
                                isRowEditing ? (
                                  <div className="flex items-center justify-end gap-1">
                                    <button 
                                      onClick={() => setEditingStudentId(null)} 
                                      className="px-2 py-1 text-[10px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition"
                                    >
                                      Ghairi
                                    </button>
                                    <button 
                                      onClick={() => handleSaveStudent(s.id)} 
                                      disabled={isSaving} 
                                      className="px-2.5 py-1 text-[10px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition disabled:opacity-60"
                                    >
                                      Hifadhi
                                    </button>
                                  </div>
                                ) : (
                                  <button 
                                    onClick={() => handleEditClick(s)} 
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 rounded-md transition"
                                  >
                                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                    </svg>
                                    Edit
                                  </button>
                                )
                              ) : (
                                <button className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 rounded-md transition opacity-0 group-hover:opacity-100">
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                  </svg>
                                  Ona
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

            {isNecta && (
              <section className="mt-5 overflow-x-auto border-2 border-black bg-white text-black">
                <h2 className="bg-black px-2 py-1 text-sm font-bold uppercase text-white">Examination Centre Overall Performance</h2>
                <table className="w-full border-collapse text-xs"><tbody>
                  <tr><td className="border border-black px-2 py-1 font-semibold">EXAMINATION CENTRE</td><td className="border border-black px-2 py-1">{schoolNumber}</td></tr>
                  <tr><td className="border border-black px-2 py-1 font-semibold">TOTAL REGISTERED CANDIDATES</td><td className="border border-black px-2 py-1">{students.length}</td></tr>
                  <tr><td className="border border-black px-2 py-1 font-semibold">TOTAL PASSED CANDIDATES</td><td className="border border-black px-2 py-1">{nectaPassed}</td></tr>
                  <tr><td className="border border-black px-2 py-1 font-semibold">EXAMINATION CENTRE GPA</td><td className="border border-black px-2 py-1">{nectaGpa}</td></tr>
                </tbody></table>
                <h3 className="mt-1 bg-black px-2 py-1 font-bold text-white">Examination Centre Division Performance</h3>
                <table className="w-full border-collapse text-center text-xs">
                  <thead><tr className="bg-neutral-200">{['REGIST', 'ABSENT', 'SAT', 'WITHHELD', 'NO-CA', 'CLEAN', 'DIV I', 'DIV II', 'DIV III', 'DIV IV', 'DIV 0'].map(label => <th key={label} className="border border-black px-1 py-1">{label}</th>)}</tr></thead>
                  <tbody><tr>{[students.length, '—', students.length, '—', '—', students.length, nectaDivisions.I, nectaDivisions.II, nectaDivisions.III, nectaDivisions.IV, nectaDivisions['0']].map((value, index) => <td key={index} className="border border-black px-1 py-1">{value}</td>)}</tr></tbody>
                </table>
                <h3 className="mt-1 bg-black px-2 py-1 font-bold text-white">Examination Centre Subjects Performance</h3>
                <table className="w-full border-collapse text-xs">
                  <thead><tr className="bg-neutral-200">{['SUBJECT NAME', 'REG', 'SAT', 'NO-CA', 'W/HD', 'CLEAN', 'PASS', 'GPA', 'COMPETENCY LEVEL'].map(label => <th key={label} className="border border-black px-1 py-1">{label}</th>)}</tr></thead>
                  <tbody>{nectaSubjects.map(subject => <tr key={subject.name} className="odd:bg-white even:bg-neutral-100">
                    <td className="border border-black px-1 py-1 font-semibold">{subject.name}</td>
                    <td className="border border-black px-1 py-1 text-center">{subject.registered}</td>
                    <td className="border border-black px-1 py-1 text-center">{subject.sat}</td>
                    <td className="border border-black px-1 py-1 text-center">—</td>
                    <td className="border border-black px-1 py-1 text-center">—</td>
                    <td className="border border-black px-1 py-1 text-center">{subject.sat}</td>
                    <td className="border border-black px-1 py-1 text-center">{subject.pass}</td>
                    <td className="border border-black px-1 py-1 text-center">{subject.gpa}</td>
                    <td className="border border-black px-1 py-1">{subject.competency}</td>
                  </tr>)}</tbody>
                </table>
                <p className="px-2 py-1 text-[10px]">NO-CA na WITHHELD huonyeshwa kama — kwa kuwa hali hizo hazipo kwenye data iliyohifadhiwa.</p>
                <p className="px-2 py-1 text-[10px]">Takwimu zimehesabiwa na MWISECO Secretary; huu si ukurasa rasmi wa NECTA.</p>
              </section>
            )}

              {/* EDIT MODE: Masomo textarea kwa row inayorekebishwa */}
              {editingStudentId && (
                <div className="border-t border-amber-200 bg-amber-50 p-5">
                  <label className="block text-xs font-bold text-amber-900 uppercase tracking-widest mb-2">
                    Masomo (Format: SOMO: GRADE, SOMO: GRADE)
                  </label>
                  <textarea 
                    value={subjectsString} 
                    onChange={e => setSubjectsString(e.target.value)} 
                    className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-sm text-slate-800 focus:ring-2 focus:ring-amber-500/20 focus:border-amber-400 outline-none resize-none font-mono"
                    placeholder="Mfano: PHY: A, CHEM: B, BIO: C"
                    rows={3}
                  />
                  <p className="text-[10px] text-amber-700 mt-1.5 flex items-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Tumia koma (,) kutenganisha masomo na alama ya koloni (:) kwa grade
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* STUDENT DETAILS MODAL */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-scale-in">
            <div className="relative bg-gradient-to-r from-indigo-900 to-purple-800 px-6 py-5 overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-purple-400/20 rounded-full blur-2xl"></div>
              <div className="relative flex justify-between items-start">
                <div>
                  <p className="text-indigo-200/80 text-[10px] font-bold uppercase tracking-widest mb-1">
                    {isNecta ? 'Mwanafunzi' : 'Jina la Mwanafunzi'}
                  </p>
                  <h3 className="text-white font-bold text-lg">
                    {isNecta ? selectedStudent.exam_number : selectedStudent.student_name}
                  </h3>
                  <div className="flex items-center gap-3 mt-2 flex-wrap">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      selectedStudent.sex === 'M' ? 'bg-blue-400/20 text-blue-200 border border-blue-400/30' : 'bg-pink-400/20 text-pink-200 border border-pink-400/30'
                    }`}>
                      {selectedStudent.sex === 'M' ? '👨 Me' : '👩 Ke'}
                    </span>
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] font-bold border bg-white/10 text-white border-white/20`}>
                      Div {selectedStudent.division}
                    </span>
                    <span className="text-white/90 text-xs font-mono">
                      Points: <span className="font-bold">{selectedStudent.points}</span>
                    </span>
                  </div>
                </div>
                <button 
                  onClick={() => setSelectedStudent(null)}
                  className="p-1.5 rounded-lg text-indigo-200 hover:text-white hover:bg-white/10 transition"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="p-6 max-h-[60vh] overflow-y-auto">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-widest mb-3">Alama za Masomo</h4>
              {parseSubjects(selectedStudent.subjects).length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-4">Hakuna masomo yaliyorekodiwa.</p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {parseSubjects(selectedStudent.subjects).map((s, i) => (
                    <div key={i} className="flex items-center justify-between p-3 bg-slate-50 border border-slate-100 rounded-xl">
                      <span className="text-xs font-semibold text-slate-700 uppercase">{displaySubjectName(s.subject)}</span>
                      <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-bold border ${getGradeColor(s.grade)}`}>
                        {s.grade}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end">
              <button 
                onClick={() => setSelectedStudent(null)}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-white rounded-lg transition"
              >
                Funga
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes scale-in {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes slide-down {
          from { opacity: 0; transform: translateY(-20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in { animation: fade-in 0.6s cubic-bezier(0.16, 1, 0.3, 1); }
        .animate-scale-in { animation: scale-in 0.3s cubic-bezier(0.16, 1, 0.3, 1); }
        .animate-slide-down { animation: slide-down 0.4s cubic-bezier(0.16, 1, 0.3, 1); }
      `}</style>
    </AppLayout>
  )
}
