import { useEffect, useMemo, useState } from 'react'
import AppLayout from '../../components/layout/AppLayout'
import { supabase } from '../../lib/supabase'

type ReportRow = {
  id: string
  school_number: string
  year: string
  region: string | null
  total_passed: number | null
  centre_gpa: string | null
  div_1: number | null
  div_2: number | null
  div_3: number | null
  div_4: number | null
  div_0: number | null
  exam_type: string
}

const n = (v: number | null | undefined) => Number(v || 0)

export default function ReportsPage() {
  const [rows, setRows] = useState<ReportRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [year, setYear] = useState('ALL')
  const [exam, setExam] = useState('ALL')
  const [region, setRegion] = useState('ALL')

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      const { data, error } = await supabase.from('exam_centres').select('*').order('year', { ascending: false }).limit(2000)
      if (!active) return
      if (error) setError(error.message)
      else setRows((data || []) as ReportRow[])
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [])

  const years = useMemo(() => Array.from(new Set(rows.map(r => r.year).filter(Boolean))).sort((a,b) => b.localeCompare(a)), [rows])
  const exams = useMemo(() => Array.from(new Set(rows.map(r => r.exam_type).filter(Boolean))).sort(), [rows])
  const regions = useMemo(() => Array.from(new Set(rows.map(r => r.region || '').filter(Boolean))).sort(), [rows])
  const filtered = useMemo(() => rows.filter(r =>
    (year === 'ALL' || r.year === year) &&
    (exam === 'ALL' || r.exam_type === exam) &&
    (region === 'ALL' || r.region === region)
  ), [rows, year, exam, region])

  const totals = useMemo(() => filtered.reduce((a, r) => ({
    centres: a.centres + 1,
    passed: a.passed + n(r.total_passed),
    div1: a.div1 + n(r.div_1),
    div2: a.div2 + n(r.div_2),
    div3: a.div3 + n(r.div_3),
    div4: a.div4 + n(r.div_4),
    div0: a.div0 + n(r.div_0),
  }), { centres: 0, passed: 0, div1: 0, div2: 0, div3: 0, div4: 0, div0: 0 }), [filtered])

  const exportCsv = () => {
    const headers = ['Kituo','Mkoa','Mtihani','Mwaka','Waliofaulu','Division I','Division II','Division III','Division IV','Division 0','GPA']
    const lines = [headers, ...filtered.map(r => [r.school_number,r.region || '',r.exam_type,r.year,n(r.total_passed),n(r.div_1),n(r.div_2),n(r.div_3),n(r.div_4),n(r.div_0),r.centre_gpa || ''])]
    const csv = '\uFEFF' + lines.map(line => line.map(value => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a'); a.href = url; a.download = 'Ripoti_MWISECO.csv'; a.click(); URL.revokeObjectURL(url)
  }

  return <AppLayout>
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-900 to-blue-900 p-6 text-white shadow-lg">
        <p className="text-xs font-bold uppercase tracking-widest text-blue-200">MWISECO · Secretary</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Ripoti za Matokeo</h1>
        <p className="mt-2 max-w-2xl text-sm text-blue-100">Tengeneza ripoti za matokeo kwa mwaka, aina ya mtihani na mkoa. Unaweza kuchapisha au kupakua jedwali.</p>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Imeshindikana kupakia ripoti: {error}</div>}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-slate-800">Chuja ripoti</h2>
          <button onClick={() => { setYear('ALL'); setExam('ALL'); setRegion('ALL') }} className="text-sm font-semibold text-indigo-700 hover:underline">Ondoa vichujio</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-semibold text-slate-700">Mwaka<select value={year} onChange={e => setYear(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3"><option value="ALL">Miaka yote</option>{years.map(v => <option key={v}>{v}</option>)}</select></label>
          <label className="text-sm font-semibold text-slate-700">Aina ya mtihani<select value={exam} onChange={e => setExam(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3"><option value="ALL">Mitihani yote</option>{exams.map(v => <option key={v}>{v}</option>)}</select></label>
          <label className="text-sm font-semibold text-slate-700">Mkoa<select value={region} onChange={e => setRegion(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3"><option value="ALL">Mikoa yote</option>{regions.map(v => <option key={v}>{v}</option>)}</select></label>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[['Vituo', totals.centres],['Wanafunzi waliofaulu', totals.passed],['Division I', totals.div1],['Division II', totals.div2],['Division III', totals.div3],['Division IV', totals.div4],['Division 0', totals.div0]].map(([label,value]) => <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-900">{Number(value).toLocaleString()}</p></div>)}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div><h2 className="font-bold text-slate-800">Muhtasari wa vituo</h2><p className="text-xs text-slate-500">{filtered.length} kati ya {rows.length} rekodi</p></div>
          <div className="flex gap-2"><button onClick={exportCsv} disabled={!filtered.length} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Pakua CSV</button><button onClick={() => window.print()} disabled={!filtered.length} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Chapisha / PDF</button></div>
        </div>
        {loading ? <p className="p-10 text-center text-sm text-slate-500">Inapakia ripoti...</p> : filtered.length === 0 ? <p className="p-10 text-center text-sm text-slate-500">Hakuna taarifa zinazolingana na vichujio ulivyochagua.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{['Kituo','Mkoa','Mtihani','Mwaka','Waliofaulu','Div I','Div II','Div III','Div IV','Div 0','GPA'].map(h => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{filtered.map(r => <tr key={r.id} className="hover:bg-slate-50"><td className="px-4 py-3 font-semibold">{r.school_number}</td><td className="px-4 py-3">{r.region || '—'}</td><td className="px-4 py-3">{r.exam_type}</td><td className="px-4 py-3">{r.year}</td><td className="px-4 py-3">{n(r.total_passed)}</td><td className="px-4 py-3">{n(r.div_1)}</td><td className="px-4 py-3">{n(r.div_2)}</td><td className="px-4 py-3">{n(r.div_3)}</td><td className="px-4 py-3">{n(r.div_4)}</td><td className="px-4 py-3">{n(r.div_0)}</td><td className="px-4 py-3">{r.centre_gpa || '—'}</td></tr>)}</tbody></table></div>}
      </section>
      <style>{'@media print { body * { visibility: hidden; } main, main * { visibility: visible; } main { position: absolute; inset: 0; width: 100%; padding: 0 !important; } button { display: none !important; } }'}</style>
    </div>
  </AppLayout>
}
