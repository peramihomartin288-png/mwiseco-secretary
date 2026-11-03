import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'

type SubjectRow = {
  name: string
  mark1: number
  mark2: number
  wastani: number
  grade: 'A' | 'B' | 'C' | 'D' | 'F'
  points: number
}

const GRADE_POINTS: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, F: 5 }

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

export default function ReportPreview({ student, exam, form, year, onBack }: any) {
  const [info, setInfo] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [rank, setRank] = useState<{ position: number; total: number } | null>(null)

  const isTwoColumns = exam === 'Terminal' || exam === 'Annual'

  useEffect(() => {
    const fetchInfo = async () => {
      const { data } = await supabase
        .from('report_info')
        .select('*')
        .eq('form', form)
        .eq('exam_type', exam)
        .eq('year', year)
        .limit(1)
      if (data && data.length > 0) setInfo(data[0])
      setLoading(false)
    }
    fetchInfo()
  }, [form, exam, year])

  useEffect(() => {
    const computeRank = async () => {
      const examTypes = exam === 'Terminal' ? ['March', 'June']
        : exam === 'Annual' ? ['October', 'December']
        : [exam]

      const { data } = await supabase
        .from('results_school')
        .select('student_number, student_name, subjects, exam_type')
        .eq('form', form)
        .eq('year', year)
        .in('exam_type', examTypes)
        .limit(10000)

      if (!data) return

      const byStudent = new Map<string, any[]>()
      data.forEach((r: any) => {
        if (!byStudent.has(r.student_number)) byStudent.set(r.student_number, [])
        byStudent.get(r.student_number)!.push(r)
      })

      const scores: { student_number: string; total: number }[] = []
      byStudent.forEach((records, sn) => {
        let total = 0
        if (examTypes.length === 1) {
          const subj = records[0].subjects || {}
          Object.values(subj).forEach((v: any) => {
            let num = 0
            if (typeof v === 'number') num = v
            else if (String(v).includes('|')) num = Number(String(v).split('|')[1].trim()) || 0
            else num = Number(v) || 0
            total += num
          })
        } else {
          const combined: Record<string, { m1: number; m2: number }> = {}
          records.forEach((rec: any) => {
            Object.entries(rec.subjects || {}).forEach(([subj, val]: [string, any]) => {
              let num = 0
              if (typeof val === 'number') num = val
              else if (String(val).includes('|')) num = Number(String(val).split('|')[1].trim()) || 0
              else num = Number(val) || 0
              if (!combined[subj]) combined[subj] = { m1: 0, m2: 0 }
              if (rec.exam_type === 'March' || rec.exam_type === 'October') combined[subj].m1 = num
              if (rec.exam_type === 'June' || rec.exam_type === 'December') combined[subj].m2 = num
            })
          })
          Object.values(combined).forEach(d => { total += (d.m1 + d.m2) / 2 })
        }
        scores.push({ student_number: sn, total })
      })

      scores.sort((a, b) => b.total - a.total)
      const idx = scores.findIndex(s => s.student_number === student.student_number)
      if (idx >= 0) setRank({ position: idx + 1, total: scores.length })
    }
    computeRank()
  }, [exam, form, year, student.student_number])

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

      const grade = getGrade(wastani)
      rows.push({ name, mark1, mark2, wastani, grade, points: GRADE_POINTS[grade] })
    })

    return rows.sort((a, b) => a.name.localeCompare(b.name))
  }, [student.subjects, isTwoColumns])

  const best7Points = subjectRows.map(r => r.points).sort((a, b) => a - b).slice(0, 7)
  const totalPoints = best7Points.reduce((a, b) => a + b, 0)
  const division = getDivision(totalPoints)
  const overallAverage = subjectRows.length > 0
    ? subjectRows.reduce((sum, r) => sum + r.wastani, 0) / subjectRows.length
    : 0
  const totalMarks = subjectRows.reduce((sum, r) => sum + r.wastani, 0)

  const returnItems = info?.return_items ? info.return_items.split('\n') : []

  if (loading) return <div className="p-8 text-center print:hidden">Inatafuta taarifa za ripoti...</div>

  return (
    <div className="bg-slate-100 min-h-screen text-black p-2 sm:p-4 print:p-0 print:m-0 print:bg-white font-serif flex justify-center">
      
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 5mm; }
          body { background: white !important; margin: 0 !important; padding: 0 !important; }
          nav, header, aside, footer, button, .print\\:hidden { display: none !important; }
          .report-container {
            margin: 0 !important; padding: 0 !important;
            border: none !important; box-shadow: none !important;
            max-width: 100% !important; width: 100% !important;
            page-break-after: avoid; page-break-inside: avoid;
          }
          .report-container table { font-size: 8.5px !important; }
        }
        .report-container h2, .report-container h3, .report-container h4 { color: black !important; }
      `}</style>

      <div className="report-container w-full max-w-full sm:max-w-[210mm] bg-white border border-slate-300 p-4 sm:p-6 shadow-lg print:shadow-none print:border-0 overflow-hidden">
        
        <div className="flex justify-between mb-4 print:hidden">
          <button onClick={onBack} className="px-4 py-2 border rounded-lg text-sm font-bold bg-white hover:bg-slate-50">← Rudi kwenye Orodha</button>
          <button onClick={() => window.print()} className="px-4 py-2 bg-indigo-700 text-white rounded-lg text-sm font-bold hover:bg-indigo-800">Chapisha / Pakua PDF</button>
        </div>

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

        <div className="w-full overflow-x-auto">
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
                    <th className="border border-black p-0.5 text-center w-[10%]">MANOJEEO</th>
                    <th className="border border-black p-0.5 text-center w-[10%]">MINJUA</th>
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
                      <td className="border border-black p-0.5 text-center">{s.mark1 || '-'}</td>
                      <td className="border border-black p-0.5 text-center">{s.mark2 || '-'}</td>
                      <td className="border border-black p-0.5 text-center font-bold">{s.wastani.toFixed(0)}</td>
                    </>
                  ) : (
                    <td className="border border-black p-0.5 text-center font-bold">{s.wastani.toFixed(0)}</td>
                  )}
                  <td className="border border-black p-0.5 text-center">-</td>
                  <td className="border border-black p-0.5 text-center">-</td>
                  <td className="border border-black p-0.5 text-center font-bold">{s.grade}</td>
                  <td className="border border-black p-0.5 text-center"></td>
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
            <p>Amekuwa wa <span className="underline decoration-dotted px-2">{rank?.position ?? '...'}</span> Kati ya wanafunzi <span className="underline decoration-dotted px-2">{rank?.total ?? '...'}</span></p>
          </div>
          <div className="flex flex-col mt-1">
            <p>DIVISION: <span className="underline decoration-dotted px-2">{division}</span></p>
            <p>POINTS: <span className="underline decoration-dotted px-2">{totalPoints}</span></p>
          </div>
        </div>

        {/* SAHIHI ZA WALIMU */}
        <div className="mt-3 text-[10px] sm:text-[11px] font-bold space-y-1">
          <div className="flex justify-between items-end">
            <p className="flex-1">Jina la mwalimu wa Darasa: <span className="border-b border-black inline-block w-48 font-normal">{info?.class_teacher_name || ' '}</span></p>
            <p className="w-1/3 text-right">Sahihi:
              {info?.class_teacher_signature ? (
                <img src={info.class_teacher_signature} alt="Sahihi" className="h-8 inline-block ml-1 object-contain" />
              ) : (
                <span className="underline decoration-dotted inline-block w-20"></span>
              )}
            </p>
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
            <tr><td className="border border-black font-bold">i</td><td className="border border-black font-bold">75_100</td><td className="border border-black font-bold">A</td><td className="border border-black text-left pl-2">Vizuri sana</td><td className="border border-black font-bold">i</td><td className="border border-black font-bold">1_27</td><td className="border border-black font-bold">I</td></tr>
            <tr><td className="border border-black font-bold">ii</td><td className="border border-black font-bold">66_74</td><td className="border border-black font-bold">B</td><td className="border border-black text-left pl-2">Vizuri</td><td className="border border-black font-bold">ii</td><td className="border border-black font-bold">18_22</td><td className="border border-black font-bold">II</td></tr>
            <tr><td className="border border-black font-bold">iii</td><td className="border border-black font-bold">45_64</td><td className="border border-black font-bold">C</td><td className="border border-black text-left pl-2">Wastani</td><td className="border border-black font-bold">iii</td><td className="border border-black font-bold">23_25</td><td className="border border-black font-bold">III</td></tr>
            <tr><td className="border border-black font-bold">iv</td><td className="border border-black font-bold">30_44</td><td className="border border-black font-bold">D</td><td className="border border-black text-left pl-2">Dhaifu</td><td className="border border-black font-bold">iv</td><td className="border border-black font-bold">26_33</td><td className="border border-black font-bold">IV</td></tr>
            <tr><td className="border border-black font-bold">v</td><td className="border border-black font-bold">0_29</td><td className="border border-black font-bold">F</td><td className="border border-black text-left pl-2">Mbaya</td><td className="border border-black font-bold">v</td><td className="border border-black font-bold">34_35</td><td className="border border-black font-bold">FAIL</td></tr>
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
          <div className="flex justify-between items-end">
            <p className="flex-1">Jina la Mkuu wa Shule <span className="border-b border-black inline-block w-48 font-normal">{info?.headteacher_name || ' '}</span></p>
            <p className="w-1/3 text-right">Sahihi:
              {info?.headteacher_signature ? (
                <img src={info.headteacher_signature} alt="Sahihi" className="h-8 inline-block ml-1 object-contain" />
              ) : (
                <span className="underline decoration-dotted inline-block w-20"></span>
              )}
            </p>
          </div>
          <p>Maoni ya Mkuu wa Shule <span className="border-b border-black inline-block w-full font-normal">{info?.headteacher_comment || ' '}</span></p>
        </div>

        <div className="border-t-[2px] border-black mb-0.5 mt-4"></div>
        <div className="border-t border-black mb-2"></div>

        <div className="text-center text-[8px] sm:text-[9px] font-bold italic">
          <p>Unaweza kuangalia matokeo haya kwenye tovuti ya shule</p>
          <p className="not-italic mt-0.5">www.mwiseco.us.ci &nbsp;&nbsp;&nbsp; au &nbsp;&nbsp;&nbsp; mwiseco.us.ci</p>
        </div>

      </div>
    </div>
  )
}
