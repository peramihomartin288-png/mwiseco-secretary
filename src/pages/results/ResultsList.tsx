/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'
import { sortGirlsFirst } from '../../lib/studentSort'
import * as XLSX from 'xlsx'

export default function ResultsList() {
  const [groups, setGroups] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [deletingKey, setDeletingKey] = useState<string | null>(null)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [category, setCategory] = useState<'NECTA' | 'SHULE' | null>(null)
  const [selectedForm, setSelectedForm] = useState<string>('')
  const [selectedExam, setSelectedExam] = useState<string>('')

  const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char] || char))

  const downloadGroupResults = async (group: any, format: 'excel' | 'pdf') => {
    const printWindow = format === 'pdf' ? window.open('', '_blank') : null
    if (format === 'pdf' && !printWindow) {
      alert('Ruhusu pop-up kwenye browser ili kufungua ukurasa wa kuchapisha.')
      return
    }
    try {
      const { data, error } = await supabase.from('results_school').select('*')
        .eq('exam_type', group.exam_type).eq('form', group.form || '')
        .eq('year', String(group.year))
        .like('student_number', `${group.school_number}/%`)
        .order('student_name', { ascending: true })
      if (error) throw error
      const rows = sortGirlsFirst(data || []).map((row: any) => {
        const rawPoints = row.points
        const points = rawPoints == null || rawPoints === '' ? null : Number(rawPoints)
        // Keep ABS/INC or incomplete records as stored; classify valid seven-subject totals consistently.
        const division = points === null || !Number.isFinite(points) || points < 7
          ? (row.division || 'ABS')
          : points <= 17 ? 'I'
          : points <= 21 ? 'II'
          : points <= 25 ? 'III'
          : points <= 33 ? 'IV'
          : '0'
        return { ...row, division }
      })
      if (!rows.length) throw new Error('Hakuna matokeo ya kundi hili yaliyopatikana.')

      const divisions = ['I', 'II', 'III', 'IV', '0']
      const genders = ['F', 'M']
      const count = (sex: string, division: string) => rows.filter((r: any) =>
        String(r.sex || '').toUpperCase() === sex && String(r.division || '').toUpperCase() === division).length
      const total = (division: string) => rows.filter((r: any) =>
        String(r.division || '').toUpperCase() === division).length
      const pointsTotal = rows.reduce((sum: number, r: any) => sum + (Number(r.points) || 0), 0)
      const gpa = group.centre_gpa != null ? Number(group.centre_gpa).toFixed(2) :
        (rows.length ? (pointsTotal / rows.length / 7).toFixed(2) : '0.00')
      const subjectDisplayName = (subject: string) => {
        const normalized = subject.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
        if (normalized === 'history' || normalized === 'historia') return 'HISTORY'
        if (normalized === 'history of tanzania') return 'HISTORIA YA TANZANIA NA MAADILI'
        return subject.toUpperCase()
      }
      const subjects: string[] = Array.from(new Set<string>(rows.flatMap((r: any): string[] =>
        r.subjects && typeof r.subjects === 'object' && !Array.isArray(r.subjects) ? Object.keys(r.subjects) : []
      ))).sort()
      const gradePoint = (value: unknown) => {
        const grade = String(value ?? '').split('|')[0].trim().toUpperCase()
        return ({ A: 1, B: 2, C: 3, D: 4, F: 5 } as Record<string, number>)[grade] ?? null
      }
      const subjectPerformance = subjects.map(subject => {
        const grades = rows.map((row: any) => gradePoint(row.subjects?.[subject]))
          .filter((point: number | null): point is number => point !== null)
        const average = grades.length ? grades.reduce((sum: number, point: number) => sum + point, 0) / grades.length : null
        const pass = rows.filter((row: any) =>
          ['A', 'B', 'C', 'D'].includes(String(row.subjects?.[subject] ?? '').split('|')[0].trim().toUpperCase())
        ).length
        const competency = average === null ? '—'
          : average <= 1.5 ? 'Grade A (Excellent)'
          : average <= 2.5 ? 'Grade B (Very Good)'
          : average <= 3.5 ? 'Grade C (Good)'
          : average <= 4.5 ? 'Grade D (Satisfactory)' : 'Grade F (Fail)'
        return { name: subjectDisplayName(subject), registered: rows.filter((row: any) =>
          row.subjects && Object.prototype.hasOwnProperty.call(row.subjects, subject)).length,
          sat: grades.length, pass, gpa: average === null ? '—' : average.toFixed(4), competency }
      })
      const passedCandidates = total('I') + total('II') + total('III') + total('IV')
      const absentCandidates = rows.filter((row: any) =>
        !row.division || String(row.division).toUpperCase() === 'ABS'
      ).length
      const summaryRows = [
        ['MUHTASARI WA GPA NA DIVISION', '', '', '', '', '', '', ''],
        [`GPA ya Jumla: ${gpa}`, '', '', '', '', '', '', ''],
        ['JINSIA', 'DIV I', 'DIV II', 'DIV III', 'DIV IV', 'DIV 0', 'ABS', 'JUMLA'],
        ...genders.map(sex => [
          sex === 'M' ? 'ME (M)' : 'KE (F)', ...divisions.map(div => count(sex, div)),
          rows.filter((r: any) => String(r.sex || '').toUpperCase() === sex &&
            (!r.division || String(r.division).toUpperCase() === 'ABS')).length,
          rows.filter((r: any) => String(r.sex || '').toUpperCase() === sex).length
        ]),
        ['JUMLA', ...divisions.map(total),
          rows.filter((r: any) => !r.division || String(r.division).toUpperCase() === 'ABS').length, rows.length]
      ]
      const headers = ['NAMBA', 'JINA', 'JINSIA', 'DIVISION', 'POINTI', ...subjects.map(subjectDisplayName)]
      const studentRows = rows.map((r: any) => [
        r.student_number || '—', r.student_name || '—', r.sex || '—', r.division || 'ABS',
        r.points == null || r.points === '' ? '—' : String(r.points),
        ...subjects.map(s => r.subjects?.[s] == null ? '—' : String(r.subjects[s]))
      ])
      const fileBase = `Matokeo_${group.form}_${group.exam_type}_${group.year}`.replace(/[^a-zA-Z0-9_-]/g, '_')

      if (format === 'excel') {
        const sheet = XLSX.utils.aoa_to_sheet([
          ['MWISHO WA SHAMBA SECONDARY SCHOOL'],
          [`MATOKEO YA ${String(group.exam_type).toUpperCase()} — ${group.form} — ${group.year}`],
          [], ...summaryRows, [], ['ORODHA YA MATOKEO (WANAFUNZI)'], headers, ...studentRows
        ])
        sheet['!cols'] = headers.map((_, i) => ({ wch: i === 0 ? 30 : i === 1 ? 16 : i < 5 ? 12 : 14 }))
        const book = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(book, sheet, 'Matokeo')
        XLSX.writeFile(book, `${fileBase}.xlsx`)
      } else if (printWindow) {
        const subjectShortName = (subject: string) => {
          const key = subject.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
          const aliases: Record<string, string> = {
            'civics': 'CIV', 'history': 'HIST', 'historia': 'HIST',
            'geography': 'GEO', 'elimu ya dini ya kiislamu': 'ED/KIISLAMU',
            'kiswahili': 'KISW', 'english language': 'ENGL',
            'literature in english': 'LIT', 'literature': 'LIT', 'lit eng': 'LIT', 'lit': 'LIT', 'lt': 'LIT', 'physics': 'PHY',
            'chemistry': 'CHEM', 'biology': 'BIO',
            'basic mathematics': 'B/MATH', 'historia ya tanzania': 'H/TZ', 'historia ya tanzania na maadili': 'H/TZ'
          }
          return aliases[key] || subjectDisplayName(subject).slice(0, 8).toUpperCase()
        }
        const candidateRowsHtml = rows.map((r: any) => {
          const number = String(r.student_number || '—').replace(/^S(\d{4})/i, 'S.$1')
          const name = String(r.student_name || '—').toUpperCase()
          const sex = String(r.sex || '—').toUpperCase()
          const division = String(r.division || 'ABS').toUpperCase()
          const points = r.points == null || r.points === '' ? '—' : String(r.points)
          const gradeList = subjects.map(subject => {
            const grade = r.subjects?.[subject]
            return grade == null || grade === '' ? null : subjectShortName(subject) + ' - ' + String(grade).split('|')[0].trim().toUpperCase()
          }).filter(Boolean).join(', ')
          return '<tr><td class="cno"><strong>' + escapeHtml(number) + '</strong><span>' + escapeHtml(name) + '</span></td>' +
            '<td>' + escapeHtml(sex) + '</td><td>' + escapeHtml(points) + '</td>' +
            '<td>' + escapeHtml(division) + '</td><td class="detailed-subjects">' + escapeHtml(gradeList || '—') + '</td></tr>'
        }).join('')
        const overallHtml = [
          ['EXAMINATION CENTRE', group.school_number],
          ['TOTAL REGISTERED CANDIDATES', rows.length],
          ['TOTAL PASSED CANDIDATES', passedCandidates],
          ['EXAMINATION CENTRE GPA', gpa]
        ].map(row => `<tr><th>${escapeHtml(row[0])}</th><td>${escapeHtml(row[1])}</td></tr>`).join('')
        const divisionHtml = [
          ['REGIST', 'ABSENT', 'SAT', 'WITHHELD', 'NO-CA', 'CLEAN', 'DIV I', 'DIV II', 'DIV III', 'DIV IV', 'DIV 0'],
          [rows.length, absentCandidates, rows.length - absentCandidates, '—', '—', rows.length - absentCandidates,
            total('I'), total('II'), total('III'), total('IV'), total('0')]
        ].map((row, index) => `<tr>${row.map(cell => `<${index === 0 ? 'th' : 'td'}>${escapeHtml(cell)}</${index === 0 ? 'th' : 'td'}>`).join('')}</tr>`).join('')
        const subjectsHtml = subjectPerformance.map(subject =>
          `<tr><td>${escapeHtml(subject.name)}</td><td>${subject.registered}</td><td>${subject.sat}</td><td>—</td><td>—</td><td>${subject.sat}</td><td>${subject.pass}</td><td>${subject.gpa}</td><td>${escapeHtml(subject.competency)}</td></tr>`
        ).join('')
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
            <h1 class="exam-title">${escapeHtml(String(group.exam_type).toUpperCase())} ${escapeHtml(group.year)} EXAMINATION RESULTS</h1>
            <h2 class="school-name">${escapeHtml(group.school_number)} MWISHO WA SHAMBA SECONDARY SCHOOL</h2>
          </header>
          <h3>DIVISION PERFORMANCE SUMMARY</h3><table class="summary division-summary"><colgroup><col style="width:18%"><col style="width:16.4%"><col style="width:16.4%"><col style="width:16.4%"><col style="width:16.4%"><col style="width:16.4%"></colgroup><tbody>
            <tr><th>SEX</th><th>I</th><th>II</th><th>III</th><th>IV</th><th>0</th></tr>
            ${genders.map(sex => '<tr><td>' + sex + '</td>' + divisions.map(div => '<td>' + count(sex, div) + '</td>').join('') + '</tr>').join('')}
            <tr><td>T</td>${divisions.map(div => '<td>' + total(div) + '</td>').join('')}</tr>
          </tbody></table>
          <h3> </h3><table class="candidate-list"><thead><tr>${['CNO','SEX','AGCT','DIV','DETAILED SUBJECTS'].map(h => '<th>' + escapeHtml(h) + '</th>').join('')}</tr></thead><tbody>${candidateRowsHtml}</tbody></table>
          <h3>Examination Centre Overall Performance</h3><table class="summary"><tbody>${overallHtml}</tbody></table>
          <h3>Examination Centre Division Performance</h3><table class="summary division-performance"><colgroup>${Array.from({length:11}, () => '<col>').join('')}</colgroup><tbody>${divisionHtml}</tbody></table>
          <h3>Examination Centre Subjects Performance</h3><table class="summary"><thead><tr>${['SUBJECT NAME','REG','SAT','NO-CA','W/HD','CLEAN','PASS','GPA','COMPETENCY LEVEL'].map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${subjectsHtml}</tbody></table>

          <p class="meta print-help">Kwenye simu: chagua “Save as PDF / Hifadhi kama PDF” kwenye menyu ya kuchapisha.</p>
          <button class="print" onclick="window.focus();window.print()">CHAPISHA / HIFADHI KAMA PDF</button></body></html>`)
        printWindow.document.close()
        // Wait until the generated report is fully laid out before opening
        // Android/Chrome's print-to-PDF flow. Printing too early can produce a 0-byte PDF.
        const openPrintDialog = async () => {
          if (!printWindow || printWindow.closed) return
          try {
            await printWindow.document.fonts.ready
          } catch {
            // Font readiness is best-effort; continue with the system fonts.
          }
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
    } catch (error) {
      if (printWindow && !printWindow.closed) printWindow.close()
      alert(error instanceof Error ? error.message : 'Imeshindikana kuandaa faili la matokeo.')
    }
  }

  const deleteGroupResults = async (group: any) => {
    const label = `${group.exam_type} — ${group.form || 'NECTA'} — ${group.year} — ${group.school_number}`
    const confirmed = window.confirm(`Una uhakika unataka kufuta matokeo yote ya kundi hili?\n\n${label}\n\nHatua hii haiwezi kurudishwa.`)
    if (!confirmed) return

    const key = [group.school_number, group.exam_type, group.year, group.form || ''].join('|')
    setDeletingKey(key)
    try {
      const { data, error } = await supabase.functions.invoke('mwiseco-admin-api', {
        body: {
          action: 'delete_school_results',
          payload: {
            exam_type: group.exam_type,
            year: String(group.year),
            form: group.form,
            school_number: group.school_number,
          },
        },
      })
      if (error) throw error
      if (!data?.ok) throw new Error(data?.error || 'Imeshindikana kufuta matokeo.')

      setGroups(current => current.filter(item =>
        !(
          item.school_number === group.school_number &&
          item.exam_type === group.exam_type &&
          String(item.year) === String(group.year) &&
          (item.form || '') === (group.form || '')
        )
      ))
      alert('Matokeo ya kundi hili yamefutwa.')
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : (typeof error === 'object' && error !== null && 'message' in error
          ? String(error.message)
          : 'Imeshindikana kufuta matokeo. Hakikisha kikao cha Secretary kipo na ruhusa zinaruhusu kufuta.')
      alert(message)
    } finally {
      setDeletingKey(null)
    }
  }

  useEffect(() => {
    const fetchGroups = async () => {
      setLoading(true)
      const { data, error } = await supabase.from('exam_centres').select('*').order('year', { ascending: false })
      if (error) {
        alert('Imeshindikana kupakia makundi ya matokeo: ' + error.message)
        setGroups([])
      } else {
        setGroups(data || [])
      }
      setLoading(false)
    }
    fetchGroups()
  }, [])

  useEffect(() => {
    if (searchParams.get('pdf') !== '1') return
    const form = searchParams.get('form') || ''
    if (!form) return
    setCategory('SHULE')
    setSelectedForm(form)
  }, [searchParams])

  const pdfYear = searchParams.get('pdf') === '1' ? searchParams.get('year') : null
  const pdfExam = searchParams.get('pdf') === '1' ? searchParams.get('exam') : null
  const filteredGroups = groups.filter(g => {
    const matchesPdf = (!pdfYear || String(g.year) === pdfYear) &&
      (!pdfExam || String(g.exam_type || '').toLowerCase() === pdfExam.toLowerCase())
    if (!matchesPdf) return false
    if (category === 'NECTA') {
      return ['CSEE', 'FTNA'].includes(g.exam_type) && (!selectedExam || g.exam_type === selectedExam)
    } else if (category === 'SHULE') {
      return !['CSEE', 'FTNA'].includes(g.exam_type) && (!selectedForm || g.form === selectedForm)
    }
    return false
  })

  // Reset
  const handleReset = () => {
    setCategory(null)
    setSelectedForm('')
    setSelectedExam('')
  }

  // Progress
  const currentStep = !category ? 1 : (category === 'NECTA' ? (!selectedExam ? 2 : 3) : (!selectedForm ? 2 : 3))

  // GPA color
  const getPerfColor = (gpa: number) => {
    if (gpa >= 3.5) return { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', accent: 'from-emerald-500 to-teal-400' }
    if (gpa >= 2.5) return { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', accent: 'from-blue-500 to-indigo-400' }
    if (gpa >= 1.5) return { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', accent: 'from-amber-500 to-orange-400' }
    return { bg: 'bg-red-50', border: 'border-red-200', text: 'text-red-700', accent: 'from-red-500 to-pink-400' }
  }

  // Stats
  const totalPassed = groups.reduce((sum, g) => sum + Number(g.total_passed || 0), 0)

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto space-y-6 animate-fade-in">
        
        {/* Header Banner - Responsive */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-900 via-indigo-800 to-purple-900 p-6 sm:p-8 shadow-lg shadow-indigo-900/20">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-purple-400/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-10 w-56 h-56 bg-indigo-400/20 rounded-full blur-3xl"></div>

          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-400/30 text-[10px] font-bold text-purple-300 uppercase tracking-wider backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse"></span>
                  Matokeo
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Matokeo ya Wanafunzi
              </h1>
              <p className="text-indigo-100/80 text-sm mt-1.5 font-medium">
                Chagua aina ya matokeo unayotaka kuona au kuhariri.
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="w-2 h-2 rounded-full bg-purple-300 animate-pulse"></span>
                  <span className="text-indigo-100/90 font-semibold">{groups.length} Vikundi</span>
                </div>
                <div className="w-px h-3 bg-indigo-300/30"></div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-indigo-200/60">Waliofaulu:</span>
                  <span className="text-emerald-300 font-semibold">{totalPassed}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 self-start sm:self-auto">
              <button 
                onClick={() => navigate('/dashboard/results/upload')} 
                className="group relative inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 whitespace-nowrap"
              >
                <svg className="w-4 h-4 group-hover:translate-y-0.5 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M7 16a4 4 0 01-.755-7.956A5.5 5.5 0 0117.5 9c0 3.5-2.5 6-5.5 6H7z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 12v9m0 0l-3-3m3 3l3-3" />
                </svg>
                <span className="text-sm">Pakia Matokeo</span>
              </button>
            </div>
          </div>
        </div>

        {/* Progress Steps */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              {[
                { step: 1, label: 'Aina', icon: (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                  </svg>
                )},
                { step: 2, label: category === 'NECTA' ? 'Mtihani' : category === 'SHULE' ? 'Kidato' : 'Chagua', icon: (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                )},
                { step: 3, label: 'Matokeo', icon: (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                )}
              ].map((s, i) => {
                const isActive = s.step === currentStep
                const isDone = s.step < currentStep
                return (
                  <div key={s.step} className="flex items-center flex-1">
                    <div className="flex items-center gap-2 sm:gap-3">
                      <div className={`flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full font-bold text-xs transition-all ${
                        isDone ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30' :
                        isActive ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30 ring-4 ring-indigo-100' :
                        'bg-slate-100 text-slate-400'
                      }`}>
                        {isDone ? (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
                          </svg>
                        ) : s.icon}
                      </div>
                      <div className="hidden sm:block">
                        <p className={`text-[10px] font-bold uppercase tracking-widest ${isActive ? 'text-indigo-600' : 'text-slate-400'}`}>
                          Hatua {s.step}
                        </p>
                        <p className={`text-xs font-semibold ${isActive ? 'text-slate-800' : isDone ? 'text-emerald-600' : 'text-slate-400'}`}>
                          {s.label}
                        </p>
                      </div>
                    </div>
                    {i < 2 && (
                      <div className={`flex-1 h-0.5 mx-2 sm:mx-3 rounded-full transition-all ${
                        s.step < currentStep ? 'bg-emerald-400' : 'bg-slate-200'
                      }`}></div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-2xl border border-slate-100 p-6">
                <div className="h-5 bg-slate-100 rounded w-1/3 mb-4 animate-pulse"></div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="h-20 bg-slate-100 rounded-xl animate-pulse"></div>
                  <div className="h-20 bg-slate-100 rounded-xl animate-pulse"></div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-5">
            
            {/* HATUA 1: AINA YA MATOKEO */}
            <div className="relative bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-indigo-500 via-purple-400 to-indigo-500"></div>
              
              <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-700 font-bold text-xs">
                    1
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-800">Chagua Aina ya Matokeo</h2>
                    <p className="text-[10px] text-slate-500">NECTA au Shule</p>
                  </div>
                </div>
                {(category || selectedForm || selectedExam) && (
                  <button 
                    onClick={handleReset}
                    className="group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition"
                  >
                    <svg className="w-3 h-3 group-hover:-rotate-180 transition-transform duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    Anza Upya
                  </button>
                )}
              </div>

              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button 
                  onClick={() => { setCategory('NECTA'); setSelectedForm(''); setSelectedExam(''); }}
                  className={`group relative overflow-hidden rounded-xl border-2 p-4 text-left transition-all duration-300 ${
                    category === 'NECTA' 
                      ? 'border-indigo-600 bg-gradient-to-br from-indigo-50 to-purple-50 shadow-lg shadow-indigo-200/50' 
                      : 'border-slate-200 hover:border-indigo-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center transition-all ${
                      category === 'NECTA' 
                        ? 'bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-md shadow-indigo-500/30' 
                        : 'bg-slate-100 text-slate-500 group-hover:bg-indigo-100 group-hover:text-indigo-600'
                    }`}>
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    {category === 'NECTA' && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-bold uppercase">
                        ✓ Imechaguliwa
                      </span>
                    )}
                  </div>
                  <h3 className={`text-sm font-bold ${category === 'NECTA' ? 'text-indigo-900' : 'text-slate-800'}`}>
                    Matokeo ya NECTA
                  </h3>
                  <p className="text-[10px] text-slate-500 mt-0.5">CSEE, FTNA</p>
                </button>

                <button 
                  onClick={() => { setCategory('SHULE'); setSelectedForm(''); setSelectedExam(''); }}
                  className={`group relative overflow-hidden rounded-xl border-2 p-4 text-left transition-all duration-300 ${
                    category === 'SHULE' 
                      ? 'border-indigo-600 bg-gradient-to-br from-indigo-50 to-purple-50 shadow-lg shadow-indigo-200/50' 
                      : 'border-slate-200 hover:border-indigo-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center transition-all ${
                      category === 'SHULE' 
                        ? 'bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-md shadow-indigo-500/30' 
                        : 'bg-slate-100 text-slate-500 group-hover:bg-indigo-100 group-hover:text-indigo-600'
                    }`}>
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                      </svg>
                    </div>
                    {category === 'SHULE' && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-bold uppercase">
                        ✓ Imechaguliwa
                      </span>
                    )}
                  </div>
                  <h3 className={`text-sm font-bold ${category === 'SHULE' ? 'text-indigo-900' : 'text-slate-800'}`}>
                    Matokeo ya Shule
                  </h3>
                  <p className="text-[10px] text-slate-500 mt-0.5">Mitihani ya ndani</p>
                </button>
              </div>
            </div>

            {/* HATUA 2: NECTA */}
            {category === 'NECTA' && (
              <div className="relative bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden animate-fade-in">
                <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-indigo-500 via-purple-400 to-indigo-500"></div>
                
                <div className="p-5 border-b border-slate-100 bg-slate-50/50">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-700 font-bold text-xs">
                      2
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Chagua Aina ya Mtihani wa NECTA</h2>
                      <p className="text-[10px] text-slate-500">CSEE au FTNA</p>
                    </div>
                  </div>
                </div>

                <div className="p-5 flex flex-wrap gap-2">
                  {['CSEE', 'FTNA'].map(type => (
                    <button 
                      key={type}
                      onClick={() => setSelectedExam(type)}
                      className={`group relative flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold border-2 transition-all ${
                        selectedExam === type 
                          ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white border-transparent shadow-lg shadow-indigo-500/30' 
                          : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50'
                      }`}
                    >
                      <svg className={`w-4 h-4 ${selectedExam === type ? 'text-white' : 'text-indigo-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span className="text-sm">{type}</span>
                      {selectedExam === type && (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* HATUA 2: SHULE */}
            {category === 'SHULE' && (
              <div className="relative bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden animate-fade-in">
                <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-indigo-500 via-purple-400 to-indigo-500"></div>
                
                <div className="p-5 border-b border-slate-100 bg-slate-50/50">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-700 font-bold text-xs">
                      2
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Chagua Kidato</h2>
                      <p className="text-[10px] text-slate-500">Form 1 hadi Form 4</p>
                    </div>
                  </div>
                </div>

                <div className="p-5 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {['Form 1', 'Form 2', 'Form 3', 'Form 4'].map(form => (
                    <button 
                      key={form}
                      onClick={() => setSelectedForm(form)}
                      className={`group relative flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold border-2 transition-all ${
                        selectedForm === form 
                          ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white border-transparent shadow-lg shadow-indigo-500/30' 
                          : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50'
                      }`}
                    >
                      <svg className={`w-4 h-4 ${selectedForm === form ? 'text-white' : 'text-indigo-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                      </svg>
                      <span className="text-sm">{form}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* HATUA 3: MATOKEO */}
            {((category === 'NECTA' && selectedExam) || (category === 'SHULE' && selectedForm)) && (
              <div className="relative bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden animate-fade-in">
                <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500"></div>
                
                <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-emerald-100 border border-emerald-200 flex items-center justify-center text-emerald-700 font-bold text-xs">
                      3
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Matokeo Yaliyopatikana</h2>
                      <p className="text-[10px] text-slate-500">
                        {category === 'NECTA' ? `Mtihani: ${selectedExam}` : `Kidato: ${selectedForm}`}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                    {filteredGroups.length} vituo
                  </span>
                </div>

                <div className="p-5">
                  {filteredGroups.length === 0 ? (
                    <div className="text-center py-8">
                      <div className="w-16 h-16 mx-auto mb-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center">
                        <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <h3 className="text-sm font-bold text-slate-800 mb-1">Hakuna Matokeo</h3>
                      <p className="text-xs text-slate-500 max-w-xs mx-auto mb-4">
                        Hakuna matokeo yaliyowekwa kwenye kundi hili bado.
                      </p>
                      <button 
                        onClick={() => navigate('/dashboard/results/upload')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-indigo-700 to-purple-600 hover:from-indigo-600 hover:to-purple-500 text-white rounded-lg text-xs font-semibold shadow-md transition"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
                        </svg>
                        Pakia Matokeo
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredGroups.map((group, index) => {
                        const gpa = Number(group.centre_gpa) || 0
                        const perf = getPerfColor(gpa)
                        const div1 = Number(group.div_1) || 0
                        const div2 = Number(group.div_2) || 0
                        const div3 = Number(group.div_3) || 0
                        const div4 = Number(group.div_4) || 0
                        const div0 = Number(group.div_0) || 0
                        const totalDivs = div1 + div2 + div3 + div4 + div0
                        const passed = Number(group.total_passed) || 0
                        const passPercent = totalDivs > 0 ? ((passed / totalDivs) * 100).toFixed(0) : '0'

                        return (
                          <div 
                            key={index} 
                            onClick={() => navigate(`/dashboard/results/view/${group.school_number}/${group.exam_type}/${group.year}/${encodeURIComponent(group.form || '')}`)}
                            className="group relative bg-slate-50 hover:bg-white p-4 rounded-xl border border-slate-200 hover:border-indigo-300 hover:shadow-lg hover:shadow-indigo-200/30 cursor-pointer transition-all duration-300 overflow-hidden"
                            style={{ animationDelay: `${index * 50}ms` }}
                          >
                            <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${perf.accent} opacity-0 group-hover:opacity-100 transition-opacity`}></div>

                            <div className="flex items-start justify-between mb-2">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase">
                                  {group.exam_type}
                                </span>
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 text-[10px] font-bold">
                                  {group.year}
                                </span>
                              </div>
                              {gpa > 0 && (
                                <span className={`inline-flex items-center justify-center min-w-[40px] h-9 px-2 rounded-lg ${perf.bg} ${perf.border} border ${perf.text} text-[10px] font-black`}>
                                  {gpa.toFixed(1)}
                                </span>
                              )}
                            </div>

                            <h3 className="text-sm font-bold text-slate-800 group-hover:text-indigo-900 transition-colors mb-1">
                              {group.school_number}
                            </h3>
                            {group.region && (
                              <div className="flex items-center gap-1 text-[10px] text-slate-500 mb-2">
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                </svg>
                                {group.region}
                              </div>
                            )}

                            {totalDivs > 0 && (
                              <div className="mb-2">
                                <div className="flex gap-0.5 h-1.5 rounded-full overflow-hidden bg-slate-200">
                                  {div1 > 0 && <div className="bg-emerald-500" style={{ width: `${(div1 / totalDivs) * 100}%` }}></div>}
                                  {div2 > 0 && <div className="bg-blue-500" style={{ width: `${(div2 / totalDivs) * 100}%` }}></div>}
                                  {div3 > 0 && <div className="bg-amber-500" style={{ width: `${(div3 / totalDivs) * 100}%` }}></div>}
                                  {div4 > 0 && <div className="bg-orange-500" style={{ width: `${(div4 / totalDivs) * 100}%` }}></div>}
                                  {div0 > 0 && <div className="bg-red-500" style={{ width: `${(div0 / totalDivs) * 100}%` }}></div>}
                                </div>
                              </div>
                            )}

                            <div className="flex items-center justify-between pt-2 border-t border-slate-200/60">
                              <div className="flex items-center gap-1 text-[10px]">
                                <svg className="w-3 h-3 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                                <span className="font-bold text-slate-800">{passed}</span>
                                <span className="text-slate-400">/{totalDivs}</span>
                                <span className="text-emerald-600 font-bold ml-0.5">({passPercent}%)</span>
                              </div>
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 group-hover:text-indigo-800">
                                Fungua
                                <svg className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                                </svg>
                              </span>
                            </div>
                            {category === 'SHULE' && (
                              <div className="mt-3 flex flex-wrap gap-2" onClick={event => event.stopPropagation()}>
                                <button onClick={() => void downloadGroupResults(group, 'pdf')} className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50">⬇ PDF / Chapisha</button>
                                <button onClick={() => void downloadGroupResults(group, 'excel')} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50">⬇ Excel</button>
                                <button
                                  onClick={() => void deleteGroupResults(group)}
                                  disabled={deletingKey === [group.school_number, group.exam_type, group.year, group.form || ''].join('|')}
                                  className="rounded-lg border border-red-200 bg-white px-3 py-2 text-[11px] font-bold text-red-700 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {deletingKey === [group.school_number, group.exam_type, group.year, group.form || ''].join('|') ? 'Inafuta...' : '🗑 Futa Matokeo'}
                                </button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Hint */}
            {!category && (
              <div className="bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-100 rounded-2xl p-5 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-indigo-200 flex items-center justify-center flex-shrink-0">
                  <svg className="w-5 h-5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div>
                  <h4 className="text-sm font-bold text-indigo-900 mb-0.5">Anza Hapa</h4>
                  <p className="text-xs text-indigo-700/80">
                    Chagua <strong>Matokeo ya NECTA</strong> au <strong>Matokeo ya Shule</strong> hapo juu ili kuendelea.
                  </p>
                </div>
              </div>
            )}

          </div>
        )}
      </div>

      <style>{`
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in { animation: fade-in 0.5s cubic-bezier(0.16, 1, 0.3, 1); }
      `}</style>
    </AppLayout>
  )
}
