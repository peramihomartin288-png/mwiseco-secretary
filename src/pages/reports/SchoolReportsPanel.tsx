import { useState } from 'react'
import * as XLSX from 'xlsx'
import { supabase } from '../../lib/supabase'

type ExportRow = Record<string, string | number | boolean | null>
type ResultStudent = {
  student_number: string
  student_name: string
  form: string
  year: string
  sex: string
  points?: string
  division?: string
  gpa?: number
  subjects?: Record<string, unknown> | null
}

async function readAllRows<T>(
  loadPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = []
  const pageSize = 1000
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await loadPage(offset, offset + pageSize - 1)
    if (error) throw new Error(error.message)
    const page = data || []
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

function downloadWorkbook(rows: ExportRow[], sheetName: string, fileName: string) {
  const workbook = XLSX.utils.book_new()
  const worksheet = XLSX.utils.json_to_sheet(rows)
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName)
  const output = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' })
  const blob = new Blob([output], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function SchoolReportsPanel({ results, resultTitle }: { results: ResultStudent[]; resultTitle: string }) {
  const [loading, setLoading] = useState('')
  const [status, setStatus] = useState('')

  const runExport = async (kind: 'students' | 'teachers' | 'subjects' | 'results') => {
    setLoading(kind)
    setStatus('')
    try {
      if (kind === 'students') {
        const [students, formsResponse] = await Promise.all([
          readAllRows<{ student_number: string; full_name: string; form_id: string; academic_year: string; sex: string | null; is_active: boolean }>((from, to) => supabase.from('students')
            .select('student_number,full_name,form_id,academic_year,sex,is_active')
            .order('student_number', { ascending: true }).range(from, to)),
          supabase.from('forms').select('id,name'),
        ])
        if (formsResponse.error) throw new Error(formsResponse.error.message)
        const formNames = new Map<string, string>((formsResponse.data || []).map(form => [form.id, form.name] as [string, string]))
        const rows: ExportRow[] = students.map(student => ({
          'Namba ya mwanafunzi': student.student_number,
          'Jina kamili': student.full_name,
          'Kidato': formNames.get(student.form_id) || student.form_id,
          'Mwaka wa masomo': student.academic_year,
          'Jinsia': student.sex || '',
          'Hali': student.is_active ? 'Hai' : 'Hajashiriki',
        }))
        downloadWorkbook(rows, 'Wanafunzi', 'mwiseco-ripoti-wanafunzi.xlsx')
        setStatus('Ripoti ya wanafunzi imepakuliwa: rekodi ' + rows.length.toLocaleString() + '.')
      } else if (kind === 'teachers') {
        const teachers = await readAllRows<{ full_name: string; role: string | null; subject: string | null; forms: string[]; is_active: boolean; created_at: string }>((from, to) => supabase.from('profiles')
          .select('full_name,role,subject,forms,is_active,created_at')
          .in('role', ['Mwalimu', 'Head Academic Teacher', 'Mkuu wa shule '])
          .order('full_name', { ascending: true }).range(from, to))
        const rows: ExportRow[] = teachers.map(teacher => ({
          'Jina kamili': teacher.full_name,
          'Wadhifa': String(teacher.role || '').trim(),
          'Somo': teacher.subject || '',
          'Vidato': (teacher.forms || []).join(', '),
          'Hali': teacher.is_active ? 'Hai' : 'Amezimwa',
          'Tarehe ya kuundwa': teacher.created_at,
        }))
        downloadWorkbook(rows, 'Walimu', 'mwiseco-ripoti-walimu.xlsx')
        setStatus('Ripoti ya walimu imepakuliwa: rekodi ' + rows.length.toLocaleString() + '.')
      } else if (kind === 'subjects') {
        const subjects = await readAllRows<{ name: string; name_en: string | null }>((from, to) => supabase.from('subjects')
          .select('name,name_en').order('name', { ascending: true }).range(from, to))
        const rows: ExportRow[] = subjects.map(subject => ({
          'Somo': subject.name,
          'Subject (English)': subject.name_en || '',
        }))
        downloadWorkbook(rows, 'Masomo', 'mwiseco-ripoti-masomo.xlsx')
        setStatus('Ripoti ya masomo imepakuliwa: rekodi ' + rows.length.toLocaleString() + '.')
      } else {
        if (!results.length) throw new Error('Chagua mtihani na kidato kwanza ili kuandaa ripoti ya matokeo.')
        const subjectNames = Array.from(new Set(results.flatMap(student => Object.keys(student.subjects || {})))).sort()
        const rows: ExportRow[] = results.map(student => {
          const row: ExportRow = {
            'Namba ya mwanafunzi': student.student_number,
            'Jina kamili': student.student_name,
            'Kidato': student.form,
            'Mwaka': student.year,
            'Jinsia': student.sex || '',
            'Points': student.points || '',
            'Division': student.division || '',
            'GPA': student.gpa ?? '',
          }
          subjectNames.forEach(subject => {
            const value = student.subjects?.[subject]
            if (value && typeof value === 'object' && !Array.isArray(value)) {
              const record = value as Record<string, unknown>
              row[subject] = String(record.string ?? record.wastani ?? record.average ?? record.mark ?? '')
            } else {
              row[subject] = value == null ? '' : String(value)
            }
          })
          return row
        })
        downloadWorkbook(rows, 'Matokeo', 'mwiseco-ripoti-matokeo.xlsx')
        setStatus('Ripoti ya matokeo ya ' + resultTitle + ' imepakuliwa: rekodi ' + rows.length.toLocaleString() + '.')
      }
    } catch (error) {
      setStatus('Imeshindikana kutengeneza ripoti: ' + (error instanceof Error ? error.message : 'Hitilafu isiyojulikana.'))
    } finally {
      setLoading('')
    }
  }

  const buttons: { kind: 'students' | 'teachers' | 'subjects' | 'results'; title: string; description: string }[] = [
    { kind: 'students', title: 'Wanafunzi', description: 'Orodha ya wanafunzi kwa kidato na mwaka wa masomo.' },
    { kind: 'teachers', title: 'Walimu', description: 'Walimu, masomo na vidato walivyopangiwa.' },
    { kind: 'subjects', title: 'Masomo', description: 'Orodha ya masomo ya shule kwa Kiswahili na Kiingereza.' },
    { kind: 'results', title: 'Matokeo', description: resultTitle ? 'Matokeo ya ' + resultTitle + ' kwenye Excel.' : 'Chagua mtihani na kidato ili kupakua matokeo.' },
  ]

  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 print:hidden">
    <div><h2 className="font-bold text-slate-900">Ripoti za Shule · Excel</h2><p className="text-xs text-slate-500">Pakua orodha kamili; data inasomwa kwa kurasa ili kuepuka kikomo cha rekodi 1,000.</p></div>
    <div className="grid gap-3 sm:grid-cols-3">
      {buttons.map(item => <button key={item.kind} type="button" onClick={() => void runExport(item.kind)} disabled={Boolean(loading) || (item.kind === 'results' && !results.length)} className="rounded-xl border border-slate-200 p-4 text-left transition hover:border-indigo-400 hover:bg-indigo-50 disabled:cursor-wait disabled:opacity-60">
        <span className="block font-bold text-slate-800">{loading === item.kind ? 'Inaandaa…' : 'Pakua ' + item.title}</span>
        <span className="mt-1 block text-xs text-slate-500">{item.description}</span>
      </button>)}
    </div>
    {status && <p role="status" aria-live="polite" className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{status}</p>}
  </section>
}
