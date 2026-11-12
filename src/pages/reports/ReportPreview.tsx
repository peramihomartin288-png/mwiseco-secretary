import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'

const normalizeReportSubjectName = (subject: string): string => {
  const key = String(subject || '').trim().toUpperCase().replace(/\s+/g, ' ')
  if (['HISTORY (YA KAWAIDA)', 'HISTORIA YA KAWAIDA', 'HISTORIA', 'HISTORY'].includes(key)) return 'HISTORY'
  if (['HISTORY OF TANZANIA', 'HISTORIA YA TANZANIA', 'HISTORIA YA TANZANIA NA MAADILI', 'H. TANZANIA', 'H TANZANIA'].includes(key)) return 'HISTORIA YA TANZANIA NA MAADILI'
  if (['LT', 'LIT', 'LIT ENG', 'LIT IN ENGLISH', 'LITERATURE', 'LITERATURE IN ENGLISH'].includes(key)) return 'LITERATURE IN ENGLISH'
  return key
}

type SubjectRow = {
  name: string
  mark1: number
  mark2: number
  wastani: number
  grade: 'A' | 'B' | 'C' | 'D' | 'F'
  points: number
  hasMark1?: boolean
  hasMark2?: boolean
}

const GRADE_POINTS: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, F: 5 }

// Shared requests prevent a class export from issuing hundreds of identical Supabase queries.
const reportInfoRequests = new Map<string, Promise<any>>()

// Call after saving report information so the next preview reloads the latest signatures.
export function invalidateReportInfoCache(form: string, exam: string, year: string) {
  reportInfoRequests.delete(`${form}|${exam}|${year}`)
}
const reportResultsRequests = new Map<string, Promise<any[]>>()

type StudentReportRanks = {
  rank: { position: number; total: number } | null
  subjectRanks: Record<string, { position: number; total: number }>
}
const reportComputedRankings = new Map<string, Promise<Map<string, StudentReportRanks>>>()

const reportIdentityKey = (record: any) => String(record.student_number || record.student_name || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9]+/g, ' ').trim().replace(/\s+/g, ' ').toUpperCase()

function buildReportRankings(data: any[], examTypes: string[]): Map<string, StudentReportRanks> {
  const result = new Map<string, StudentReportRanks>()
  const parseMark = (value: any): number => {
    if (typeof value === 'number') return value
    if (value && typeof value === 'object') return Number(value.wastani ?? value.mark ?? 0) || 0
    const raw = String(value ?? '')
    return Number(raw.includes('|') ? raw.split('|').pop()?.trim() : raw) || 0
  }
  const byStudent = new Map<string, any[]>()
  data.forEach(record => {
    const key = reportIdentityKey(record)
    if (!byStudent.has(key)) byStudent.set(key, [])
    byStudent.get(key)!.push(record)
  })
  const totals: { student_key: string; student_name: string; division: string; points: number; best7TotalMarks: number; hasResults: boolean }[] = []
  const subjectMarks: Record<string, { student_key: string; mark: number }[]> = {}
  byStudent.forEach((records, studentKey) => {
    const perSubject: Record<string, { first?: number; second?: number; single?: number }> = {}
    records.forEach(record => Object.entries(record.subjects || {}).forEach(([rawSubject, value]: [string, any]) => {
      const subject = normalizeReportSubjectName(rawSubject)
      if (!perSubject[subject]) perSubject[subject] = {}
      const mark = parseMark(value)
      if (examTypes.length === 1) perSubject[subject].single = mark
      else if (record.exam_type === examTypes[0]) perSubject[subject].first = mark
      else if (record.exam_type === examTypes[1]) perSubject[subject].second = mark
    }))
    const subjectScores: { mark: number; points: number }[] = []
    Object.entries(perSubject).forEach(([subject, marks]) => {
      const mark = examTypes.length === 1 ? (marks.single ?? 0) : ((marks.first ?? 0) + (marks.second ?? 0)) / 2
      if (examTypes.length === 1 && marks.single === undefined) return
      subjectScores.push({ mark, points: GRADE_POINTS[getGrade(mark)] })
      if (!subjectMarks[subject]) subjectMarks[subject] = []
      subjectMarks[subject].push({ student_key: studentKey, mark })
    })
    const best7 = subjectScores.sort((a, b) => a.points - b.points || b.mark - a.mark).slice(0, 7)
    const hasResults = best7.length > 0
    const best7TotalMarks = best7.reduce((sum, item) => sum + item.mark, 0)
    while (best7.length > 0 && best7.length < 7) best7.push({ mark: 0, points: GRADE_POINTS.F })
    const best7Points = best7.reduce((sum, item) => sum + item.points, 0)
    totals.push({
      student_key: studentKey,
      student_name: String(records[0]?.student_name || records[0]?.student_number || ''),
      division: !hasResults ? 'ABS' : getDivision(best7Points),
      points: best7Points,
      best7TotalMarks,
      hasResults: subjectScores.length > 0,
    })
  })
  const divisionOrder: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, '0': 5 }
  const rankedTotals = totals.slice().sort((a, b) => {
    if (a.hasResults !== b.hasResults) return a.hasResults ? -1 : 1
    if (!a.hasResults) return a.student_name.localeCompare(b.student_name, 'en', { sensitivity: 'base' })
    const divisionDifference = (divisionOrder[a.division] ?? 5) - (divisionOrder[b.division] ?? 5)
    if (divisionDifference) return divisionDifference
    if (a.points !== b.points) return a.points - b.points
    if (a.best7TotalMarks !== b.best7TotalMarks) return b.best7TotalMarks - a.best7TotalMarks
    return a.student_name.localeCompare(b.student_name, 'en', { sensitivity: 'base' })
  })
  const overallPosition = new Map<string, number>()
  rankedTotals.forEach((item, index) => {
    if (item.hasResults) overallPosition.set(item.student_key, index + 1)
  })

  const subjectPositions: Record<string, Map<string, number>> = {}
  Object.entries(subjectMarks).forEach(([subject, entries]) => {
    const sorted = entries.slice().sort((a, b) => b.mark - a.mark)
    const positions = new Map<string, number>()
    let previousMark: number | undefined
    let currentPosition = 0
    sorted.forEach((entry, index) => {
      if (previousMark === undefined || entry.mark !== previousMark) currentPosition = index + 1
      previousMark = entry.mark
      positions.set(entry.student_key, currentPosition)
    })
    subjectPositions[subject] = positions
  })

  totals.forEach(own => {
    const position = overallPosition.get(own.student_key)
    const rank = position === undefined ? null : { position, total: totals.length }
    const subjectRanks: StudentReportRanks['subjectRanks'] = {}
    Object.entries(subjectPositions).forEach(([subject, positions]) => {
      const subjectPosition = positions.get(own.student_key)
      if (subjectPosition !== undefined) {
        subjectRanks[subject] = {
          position: subjectPosition,
          total: subjectMarks[subject]?.length ?? 0,
        }
      }
    })
    result.set(own.student_key, { rank, subjectRanks })
  })
  return result
}

export async function preloadReportExportData(form: string, exam: string, year: string): Promise<{ info: any; rankings: Map<string, StudentReportRanks> }> {
  const cacheKey = `${form}|${exam}|${year}`
  const examTypes = exam === 'Terminal' ? ['March', 'June']
    : exam === 'Annual' ? ['Midannual', 'Annual']
    : [exam]

  let infoRequest = reportInfoRequests.get(cacheKey)
  if (!infoRequest) {
    infoRequest = (async () => {
      const { data, error } = await supabase.from('report_info').select('*')
        .eq('form', form).eq('exam_type', exam).eq('year', year).limit(1)
      if (error) throw error
      return data?.[0] || null
    })()
    reportInfoRequests.set(cacheKey, infoRequest)
    infoRequest.catch(() => reportInfoRequests.delete(cacheKey))
  }

  let resultsRequest = reportResultsRequests.get(cacheKey)
  if (!resultsRequest) {
    resultsRequest = (async () => {
      const { data, error } = await supabase.from('results_school')
        .select('student_number, student_name, subjects, exam_type')
        .eq('form', form).eq('year', year).in('exam_type', examTypes).limit(10000)
      if (error) throw error
      return data || []
    })()
    reportResultsRequests.set(cacheKey, resultsRequest)
    resultsRequest.catch(() => reportResultsRequests.delete(cacheKey))
  }

  const [, results] = await Promise.all([infoRequest, resultsRequest])
  if (!reportComputedRankings.has(cacheKey)) {
    const computed = Promise.resolve().then(() => buildReportRankings(results, examTypes))
    reportComputedRankings.set(cacheKey, computed)
    computed.catch(() => reportComputedRankings.delete(cacheKey))
  }
  const rankings = await reportComputedRankings.get(cacheKey)!
  return { info: await infoRequest, rankings }
}


const getGrade = (mark: number): SubjectRow['grade'] => {
  if (mark >= 75) return 'A'
  if (mark >= 65) return 'B'
  if (mark >= 45) return 'C'
  if (mark >= 30) return 'D'
  return 'F'
}

const getDivision = (points: number) => {
  if (points <= 17) return 'I'
  if (points <= 21) return 'II'
  if (points <= 25) return 'III'
  if (points <= 33) return 'IV'
  return '0'
}

export default function ReportPreview({ student, exam, form, year, onBack, batchMode = false, preloadedData }: any) {
  const [info, setInfo] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [rank, setRank] = useState<{ position: number; total: number } | null>(null)
  const [subjectRanks, setSubjectRanks] = useState<Record<string, { position: number; total: number }>>({})
  const [rankReady, setRankReady] = useState(false)

  const isTwoColumns = exam === 'Terminal' || exam === 'Annual'

  const makeSafeFilenamePart = (value: unknown, fallback: string) =>
    String(value ?? '').trim() || fallback

  const handlePrintReport = () => {
    const clean = (value: unknown, fallback: string) =>
      makeSafeFilenamePart(value, fallback)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9 _()/-]/g, '')
        .trim()
        .replace(/\s+/g, '_')
    const studentName = clean(student?.student_name ?? student?.name ?? student?.candidate_name, 'Mwanafunzi')
    const studentNumber = clean(student?.student_number ?? student?.exam_number, 'Bila_Namba')
    const className = clean(form ?? student?.form, 'Kidato')
    document.title = `Repoti_${studentName}_${studentNumber}_${className}`
    window.setTimeout(() => window.print(), 100)
  }


  useEffect(() => {
    if (preloadedData) {
      setInfo(preloadedData.info)
      setLoading(false)
      return
    }
    const fetchInfo = async () => {
      const cacheKey = `${form}|${exam}|${year}`
      let request = reportInfoRequests.get(cacheKey)
      if (!request) {
        request = (async () => {
          const { data, error } = await supabase.from('report_info').select('*')
            .eq('form', form).eq('exam_type', exam).eq('year', year).limit(1)
          if (error) throw error
          return data?.[0] || null
        })()
        reportInfoRequests.set(cacheKey, request)
      }
      try { setInfo(await request) } catch (error) { reportInfoRequests.delete(cacheKey); console.error('Report info fetch failed:', error) }
      setLoading(false)
    }
    fetchInfo()
  }, [form, exam, year, preloadedData])

  useEffect(() => {
    if (preloadedData?.rankings) {
      const own = preloadedData.rankings.get(reportIdentityKey(student))
      setRank(own?.rank ?? null)
      setSubjectRanks(own?.subjectRanks ?? {})
      setRankReady(true)
      return
    }
    let cancelled = false
    const computeRank = async () => {
      const examTypes = exam === 'Terminal' ? ['March', 'June']
        : exam === 'Annual' ? ['Midannual', 'Annual']
        : [exam]
      const cacheKey = `${form}|${exam}|${year}`
      let request = reportResultsRequests.get(cacheKey)
      if (!request) {
        request = (async () => {
          const { data, error } = await supabase.from('results_school')
            .select('student_number, student_name, subjects, exam_type')
            .eq('form', form).eq('year', year).in('exam_type', examTypes).limit(10000)
          if (error) throw error
          return data || []
        })()
        reportResultsRequests.set(cacheKey, request)
      }
      let data: any[]
      try { data = await request } catch (error) { reportResultsRequests.delete(cacheKey); console.error('Report ranking fetch failed:', error); setRankReady(true); return }
      if (cancelled) return

      let computed = reportComputedRankings.get(cacheKey)
      if (!computed) {
        computed = Promise.resolve().then(() => buildReportRankings(data, examTypes))
        reportComputedRankings.set(cacheKey, computed)
        computed.catch(() => reportComputedRankings.delete(cacheKey))
      }
      try {
        const rankings = await computed
        if (cancelled) return
        const own = rankings.get(reportIdentityKey(student))
        setRank(own?.rank ?? null)
        setSubjectRanks(own?.subjectRanks ?? {})
        setRankReady(true)
      } catch (error) {
        console.error('Report ranking calculation failed:', error)
        if (!cancelled) setRankReady(true)
      }
    }
    computeRank()
    return () => { cancelled = true }
  }, [exam, form, year, student.student_number, preloadedData])

  const subjectRows = useMemo<SubjectRow[]>(() => {
    const subjects = student.subjects || {}
    const rows: SubjectRow[] = []

    Object.entries(subjects).forEach(([name, val]: [string, any]) => {
      let mark1 = 0
      let mark2 = 0
      let wastani = 0

      if (isTwoColumns && typeof val === 'object' && val !== null) {
        mark1 = Number(val.m1) || 0
        mark2 = Number(val.m2) || 0
        wastani = Number(val.wastani) || (mark1 + mark2) / 2
      } else if (typeof val === 'string' && val.includes('|')) {
        mark1 = Number(val.split('|')[1].trim()) || 0
        wastani = mark1
      } else if (typeof val === 'object' && val !== null) {
        mark1 = Number(val.wastani ?? val.mark ?? 0)
        wastani = mark1
      } else {
        mark1 = Number(val) || 0
        wastani = mark1
      }

      const normalizedName = normalizeReportSubjectName(name)
      const displayName = normalizedName === 'HISTORY' ? 'HISTORY' : normalizedName === 'HISTORIA YA TANZANIA NA MAADILI' ? 'HISTORIA YA TANZANIA NA MAADILI' : name
      const grade = getGrade(wastani)
      rows.push({ name: displayName, mark1, mark2, wastani, grade, points: GRADE_POINTS[grade], hasMark1: typeof val?.hasM1 === 'boolean' ? val.hasM1 : true, hasMark2: typeof val?.hasM2 === 'boolean' ? val.hasM2 : true })
    })

    return rows.sort((a, b) => a.name.localeCompare(b.name))
  }, [student.subjects, isTwoColumns])

  const best7Rows = subjectRows
    .slice()
    .sort((a, b) => a.points - b.points || b.wastani - a.wastani)
    .slice(0, 7)
  const validBest7Count = best7Rows.length
  const totalMarks = best7Rows.reduce((sum, row) => sum + row.wastani, 0)
  const hasResults = validBest7Count > 0
  while (best7Rows.length > 0 && best7Rows.length < 7) {
    best7Rows.push({ name: 'SOMO LILILOKOSEKANA', mark1: 0, mark2: 0, wastani: 0, grade: 'F', points: GRADE_POINTS.F, hasMark1: false, hasMark2: false })
  }
  const totalPoints = best7Rows.reduce((sum, row) => sum + row.points, 0)
  const division = !hasResults ? 'ABS' : getDivision(totalPoints)
  const overallAverage = hasResults ? totalMarks / 7 : 0
  const gpa = hasResults ? totalPoints / 7 : 0
  const returnItems = info?.return_items ? info.return_items.split('\n') : []

  if (loading) return <div className="p-8 text-center print:hidden">Inatafuta taarifa za ripoti...</div>

  return (
    <div className="report-print-root bg-slate-100 min-h-screen text-black p-2 sm:p-4 print:p-0 print:m-0 print:bg-white font-serif flex justify-center">
      
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 0; }
          html, body, #root { width: 210mm !important; min-width: 0 !important; height: auto !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
          body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          nav, header, aside, footer, button, .print\\:hidden { display: none !important; }
          .report-print-root { display: block !important; width: 210mm !important; min-height: 0 !important; height: auto !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
          .report-container {
            box-sizing: border-box !important;
            width: 210mm !important;
            max-width: 210mm !important;
            min-height: 297mm !important;
            height: 297mm !important;
            margin: 0 !important;
            padding: 9mm 10mm !important;
            border: 0 !important;
            box-shadow: none !important;
            overflow: visible !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: flex-start !important;
            page-break-before: avoid !important;
            page-break-after: avoid !important;
            page-break-inside: avoid !important;
            break-before: avoid-page !important;
            break-after: avoid-page !important;
            break-inside: avoid-page !important;
          }
          .report-container > * { flex-shrink: 0 !important; }
          .report-container { font-size: 11px !important; }
          .report-container table { width: 100% !important; font-size: 10.5px !important; }
          .report-container td, .report-container th { padding: 2px 3px !important; line-height: 1.22 !important; overflow-wrap: anywhere !important; word-break: normal !important; text-align: center !important; vertical-align: middle !important; }
          .report-container p { font-size: 10.5px !important; line-height: 1.28 !important; margin-top: 2px !important; margin-bottom: 2px !important; }
          .report-container .mt-3 { margin-top: 8px !important; }
          .report-container .mb-3 { margin-bottom: 7px !important; }
          .report-container img { max-height: 32px !important; width: auto !important; }
          .report-container table, .report-container tr { break-inside: avoid !important; page-break-inside: avoid !important; }
          .report-back-page {
            display: block !important;
            box-sizing: border-box !important;
            width: 210mm !important;
            height: 297mm !important;
            min-height: 297mm !important;
            margin: 0 !important;
            padding: 18mm 15mm !important;
            background: #fff !important;
            page-break-before: always !important;
            break-before: page !important;
            page-break-after: avoid !important;
            break-after: avoid-page !important;
          }
        }
        /* Fixed signature column and image size on screen AND in print.
           Prevents the image's original dimensions from squeezing the teacher-name text. */
        .report-container .signature-block {
          box-sizing: border-box !important;
          flex: 0 0 38mm !important;
          width: 38mm !important;
          min-width: 38mm !important;
          max-width: 38mm !important;
          min-height: 0 !important;
          height: auto !important;
          overflow: hidden !important;
          text-align: center !important;
        }
        .report-container .signature-image {
          display: block !important;
          box-sizing: border-box !important;
          width: 38mm !important;
          min-width: 38mm !important;
          max-width: 38mm !important;
          height: 14mm !important;
          min-height: 14mm !important;
          max-height: 14mm !important;
          /* Legacy signatures were saved from a full-screen pad. Crop the
             empty canvas instead of shrinking the ink to a tiny mark. */
          object-fit: cover !important;
          object-position: center center !important;
          margin: 1mm auto 0 !important;
        }
        .report-container td, .report-container th { box-sizing: border-box !important; text-align: center !important; vertical-align: middle !important; padding-top: 4px !important; padding-bottom: 4px !important; }\n        .report-container td:nth-child(2) { text-align: left !important; }\n        .report-container h2, .report-container h3, .report-container h4 { color: black !important; }
      `}</style>

      <div data-report-ready={!loading && rankReady ? 'true' : 'false'} data-report-student={String(student?.student_number || student?.student_name || '')} className="report-container box-border w-full max-w-full sm:max-w-[210mm] bg-white border border-slate-300 p-4 sm:p-6 shadow-lg print:shadow-none print:border-0">
        
        {!batchMode && <div className="flex justify-between mb-4 print:hidden">
          <button onClick={onBack} className="px-4 py-2 border rounded-lg text-sm font-bold bg-white hover:bg-slate-50">← Rudi kwenye Orodha</button>
          <button onClick={handlePrintReport} className="px-4 py-2 bg-indigo-700 text-white rounded-lg text-sm font-bold hover:bg-indigo-800">Chapisha / Pakua PDF</button>
        </div>}

        <div className="text-center mb-2">
          <h4 className="font-bold text-[9px] sm:text-[10px] uppercase tracking-wide">THE PRESIDENT'S OFFICE REGIONAL ADMINISTRATION AND LOCAL GOVERNMENT</h4>
          <h3 className="font-bold text-[10px] sm:text-[12px] uppercase mt-0.5">{info?.council_name || 'KOROGWE DISTRICT COUNCIL'}</h3>
          <h2 className="font-bold text-[13px] sm:text-[16px] uppercase my-1">{info?.school_name || 'MWISHO WA SHAMBA SECONDARY SCHOOL'}</h2>

          <div className="flex justify-between text-[9px] sm:text-[10px] mt-1 text-left font-bold">
            <div>
              <p>SIMU: {info?.phone || '+255 652 455 345'}</p>
              <p>Email: {info?.email || 'mwishowashambasec07@gmail.com'}</p>
            </div>
            <div className="text-right">
              <p>S.L.P: {info?.postal_address || '91,'}</p>
              <p>MOMBO.</p>
              <p>{info?.report_date || 'Jumapili, Mei 31, 2020'}</p>
            </div>
          </div>
        </div>

        <div className="border-t-[2px] border-black mb-0.5"></div>
        <div className="border-t border-black mb-0.5"></div>
        <div className="border-t-[2px] border-black mb-3"></div>

        <div className="text-[10px] sm:text-[11px] font-bold mb-2 uppercase flex gap-2">
          <span className="text-black">KWA MZAZI WA:</span>
          <span className="underline decoration-dotted flex-1">{student.student_name}</span>
        </div>

        <div className="text-[10px] sm:text-[11px] font-bold flex flex-wrap justify-between gap-x-5 gap-y-1 mb-2 border-b border-black pb-1">
          <span>NAME: <span className="font-normal">{student.student_name}</span></span>
          <span>FORM: <span className="font-normal">{student.form || form}</span></span>
          <span>TERM: <span className="font-normal">{exam.toUpperCase()}</span></span>
        </div>

        <div className="w-full">
          <table className="w-full border-collapse border border-black text-[9px] sm:text-[10px] table-fixed">
            <thead>
              <tr className="bg-[#e6f0fa] text-black">
                <th className="border border-black p-0.5 w-[5%] text-center" rowSpan={2}>NO</th>
                <th className="border border-black p-0.5 text-left pl-1 w-[22%]" rowSpan={2}>SOMO</th>
                <th className="border border-black p-0.5 text-center" colSpan={isTwoColumns ? 3 : 1}>ALAMA ZA</th>
                <th className="border border-black p-0.5 text-center w-[28%]" colSpan={3}>NAFASI ZA UPAIMAJI KATIKA KILA SOMO</th>
                <th className="border border-black p-0.5 text-center w-[10%]" rowSpan={2}>MAONI</th>
              </tr>
              <tr className="bg-[#e6f0fa] text-black">
                {isTwoColumns ? (
                  <>
                    <th className="border border-black p-0.5 text-center w-[10%]">MAZOEZI</th>
                    <th className="border border-black p-0.5 text-center w-[10%]">{exam === 'Annual' ? 'ANNUAL' : 'TERMINAL'}</th>
                    <th className="border border-black p-0.5 text-center w-[10%]">WASTANI</th>
                  </>
                ) : (
                  <th className="border border-black p-0.5 text-center w-[20%]">ALAMA</th>
                )}
                <th className="border border-black p-0.5 text-center w-[10%]">KATIKA.</th>
                <th className="border border-black p-0.5 text-center w-[10%]">KATI YA</th>
                <th className="border border-black p-0.5 text-center w-[10%]">DARAJA</th>
              </tr>
            </thead>
            <tbody>
              {subjectRows.map((s, i) => (
                <tr key={s.name}>
                  <td className="border border-black p-0.5 text-center">{i + 1}</td>
                  <td className="border border-black p-0.5 font-bold uppercase pl-1 break-words">{s.name}</td>
                  {isTwoColumns ? (
                    <>
                      <td className="border border-black p-0.5 text-center">{s.hasMark1 === false ? '—' : s.mark1}</td>
                      <td className="border border-black p-0.5 text-center">{s.hasMark2 === false ? '—' : s.mark2}</td>
                      <td className="border border-black p-0.5 text-center font-bold">{s.wastani.toFixed(0)}</td>
                    </>
                  ) : (
                    <td className="border border-black p-0.5 text-center font-bold">{s.wastani.toFixed(0)}</td>
                  )}
                  <td className="border border-black p-0.5 text-center">{subjectRanks[normalizeReportSubjectName(s.name)]?.position ?? '—'}</td>
                  <td className="border border-black p-0.5 text-center">{subjectRanks[normalizeReportSubjectName(s.name)]?.total ?? '—'}</td>
                  <td className="border border-black p-0.5 text-center font-bold">{s.grade}</td>
                  <td className="border border-black p-0.5 text-center">{({ A: 'Vizuri sana', B: 'Vizuri', C: 'Wastani', D: 'Dhaifu', F: 'Mbaya' } as Record<string, string>)[s.grade]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* TATHMINI YA UFAULU */}
        <div className="mt-3 text-[10px] sm:text-[11px] font-bold">
          <p className="mb-1">Tathmini ya Ufaulu</p>
          <div className="flex justify-between">
            <p>Jumla ya Alama zake <span className="underline decoration-dotted px-4">{totalMarks.toFixed(0)}</span></p>
            <p>Wastani wa Alama zake <span className="underline decoration-dotted px-4">{overallAverage.toFixed(2)}</span></p>
          </div>
          <div className="mt-1">
            <p>GPA: <span className="underline decoration-dotted px-2">{gpa.toFixed(2)}</span></p>
            <p>Amekuwa wa <span className="underline decoration-dotted px-2">{rank?.position ?? '...'}</span> kati ya wanafunzi <span className="underline decoration-dotted px-2">{rank?.total ?? '...'}</span></p>
          </div>
          <div className="flex flex-col mt-1">
            <p>DIVISION: <span className="underline decoration-dotted px-2">{division}</span></p>
            <p>POINTS: <span className="underline decoration-dotted px-2">{totalPoints}</span></p>
          </div>
        </div>

        {/* SAHIHI ZA WALIMU */}
        <div className="mt-3 text-[10px] sm:text-[11px] font-bold space-y-1">
          <div className="flex justify-between items-end gap-3">
            <p className="flex-1 min-w-0">Jina la mwalimu wa Darasa: <span className="border-b border-black inline-block min-w-[42mm] font-normal">{info?.class_teacher_name || ' '}</span></p>
            <div className="signature-block shrink-0 text-center flex flex-col items-center">
              <span className="font-bold text-[9px] leading-tight">SAHIHI YA MWALIMU WA DARASA</span>
              {info?.class_teacher_signature ? (
                <img src={info.class_teacher_signature} alt="Sahihi ya mwalimu wa darasa" className="signature-image object-contain" />
              ) : (
                <span className="signature-image border-b border-dotted border-black"></span>
              )}
            </div>
          </div>
          <p>Maoni ya mwalimu wa Darasa: <span className="border-b border-black inline-block w-full font-normal">{info?.class_teacher_comment || ' '}</span></p>
        </div>

        {/* JEDWALI LA VIWANGO */}
        <table className="w-full text-[8px] sm:text-[9px] text-center border-collapse mt-3 border border-black">
          <thead>
            <tr className="bg-[#e6f0fa] text-black">
              <th className="border border-black py-0.5 w-6"></th>
              <th className="border border-black py-0.5">Alama.</th>
              <th className="border border-black py-0.5">Daraja.</th>
              <th className="border border-black py-0.5">Maoni.</th>
              <th className="border border-black py-0.5 w-6"></th>
              <th className="border border-black py-0.5" colSpan={2}>Viwango vya DIVISION</th>
            </tr>
          </thead>
          <tbody>
            <tr><td className="border border-black font-bold">i</td><td className="border border-black font-bold">75_100</td><td className="border border-black font-bold">A</td><td className="border border-black text-left pl-2">Vizuri sana</td><td className="border border-black font-bold">i</td><td className="border border-black font-bold">7_17</td><td className="border border-black font-bold">I</td></tr>
            <tr><td className="border border-black font-bold">ii</td><td className="border border-black font-bold">65_74</td><td className="border border-black font-bold">B</td><td className="border border-black text-left pl-2">Vizuri</td><td className="border border-black font-bold">ii</td><td className="border border-black font-bold">18_21</td><td className="border border-black font-bold">II</td></tr>
            <tr><td className="border border-black font-bold">iii</td><td className="border border-black font-bold">45_64</td><td className="border border-black font-bold">C</td><td className="border border-black text-left pl-2">Wastani</td><td className="border border-black font-bold">iii</td><td className="border border-black font-bold">22_25</td><td className="border border-black font-bold">III</td></tr>
            <tr><td className="border border-black font-bold">iv</td><td className="border border-black font-bold">30_44</td><td className="border border-black font-bold">D</td><td className="border border-black text-left pl-2">Dhaifu</td><td className="border border-black font-bold">iv</td><td className="border border-black font-bold">26_33</td><td className="border border-black font-bold">IV</td></tr>
            <tr><td className="border border-black font-bold">v</td><td className="border border-black font-bold">0_29</td><td className="border border-black font-bold">F</td><td className="border border-black text-left pl-2">Mbaya</td><td className="border border-black font-bold">v</td><td className="border border-black font-bold">34+</td><td className="border border-black font-bold">0</td></tr>
          </tbody>
        </table>

        {/* MAAGIZO */}
        <div className="mt-3 text-[10px] sm:text-[11px] font-bold">
          <p className="text-center mb-1">MAAGIZO</p>
          <div className="flex justify-between">
            <p>Shule imefungwa tarehe <span className="underline decoration-dotted px-2">{info?.school_closed_date || '...........................................'}</span></p>
            <p>Shule itafunguliwa tarehe: <span className="underline decoration-dotted px-2">{info?.school_open_date || '...........................................'}</span></p>
          </div>
          <div className="mt-1">
            <p>Ataporudi Shuleni aje na:</p>
            <div className="mt-1 flex flex-col gap-0.5">
              <div className="flex"><span className="w-6 font-bold">I</span><span className="border-b border-dotted border-black flex-1 inline-block h-4">{returnItems[0] || ""}</span></div>
              <div className="flex"><span className="w-6 font-bold">II</span><span className="border-b border-dotted border-black flex-1 inline-block h-4">{returnItems[1] || ""}</span></div>
              <div className="flex"><span className="w-6 font-bold">III</span><span className="border-b border-dotted border-black flex-1 inline-block h-4">{returnItems[2] || ""}</span></div>
            </div>
          </div>
        </div>

        {/* SAHIHI ZA MKUU WA SHULE */}
        <div className="mt-3 text-[10px] sm:text-[11px] font-bold space-y-1">
          <div className="flex justify-between items-end gap-3">
            <p className="flex-1 min-w-0">Jina la Mkuu wa Shule <span className="border-b border-black inline-block min-w-[42mm] font-normal">{info?.headteacher_name || ' '}</span></p>
            <div className="signature-block w-[48mm] shrink-0 text-center flex flex-col items-center justify-end">
              <span className="font-bold text-[9px] leading-tight">SAHIHI YA MKUU WA SHULE</span>
              {info?.headteacher_signature ? (
                <img src={info.headteacher_signature} alt="Sahihi ya mkuu wa shule" className="signature-image object-contain" />
              ) : (
                <span className="signature-image border-b border-dotted border-black"></span>
              )}
            </div>
          </div>
          <p>Maoni ya Mkuu wa Shule <span className="border-b border-black inline-block w-full font-normal">{info?.headteacher_comment || ' '}</span></p>
        </div>

        <div className="border-t-[2px] border-black mb-0.5 mt-4"></div>
        <div className="border-t border-black mb-2"></div>

        <div className="text-center text-[8px] sm:text-[9px] font-bold italic">
          <p>
            Unaweza kuangalia matokeo haya kwenye tovuti ya shule:{' '}
            <a
              href="https://www.mwiseco.us.ci"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-extrabold not-italic"
            >
              www.mwiseco.us.ci
            </a>
          </p>
        </div>

      </div>

      {/* UPANDE WA NYUMA WA KARATASI: hutumika kwa uchapishaji wa pande mbili */}
      {!batchMode && <div className="report-back-page hidden print:block bg-white text-black font-serif">
        <div className="text-center font-bold text-[16px] uppercase tracking-wide">
          MZAZI/MALEZI WA {student.student_name}
        </div>
      </div>}
    </div>
  )
}
