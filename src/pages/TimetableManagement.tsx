import { Fragment, useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'
import {
  PERIODS,
  SCHOOL_DAYS,
  expandAllocationStreams,
  generateTimetable,
  expectedPeriodsByStream,
  streamLabels,
  validateTimetable,
  type TeachingAllocation,
  type TimetableSlot,
} from '../lib/timetable'

type FormRow = { id: string; name: string }
type TimetableRow = {
  id: string
  form_id: string
  academic_year: string
  stream_count: number
  streams: string[]
  status: 'draft' | 'published' | 'archived'
  created_at: string
  published_at: string | null
}

const yearDefault = '2027'
const cellKey = (stream: string, day: number, period: number) => `${stream}::${day}::${period}`

function TemplateBreak({ label, time }: { label: string; time: string }) {
  return (
    <tr className="bg-slate-100">
      <td colSpan={7} className="border-y border-slate-200 px-3 py-2 text-center text-[11px] font-bold tracking-wide text-slate-600">
        {label} <span className="font-medium text-slate-500">· {time}</span>
      </td>
    </tr>
  )
}

export default function TimetableManagement() {
  const [forms, setForms] = useState<FormRow[]>([])
  const [history, setHistory] = useState<TimetableRow[]>([])
  const [formId, setFormId] = useState('')
  const [academicYear, setAcademicYear] = useState(yearDefault)
  const [streamCount, setStreamCount] = useState('4')
  const [selectedStream, setSelectedStream] = useState('A')
  const [allocations, setAllocations] = useState<TeachingAllocation[]>([])
  const [slots, setSlots] = useState<TimetableSlot[]>([])
  const [otherPublishedSlots, setOtherPublishedSlots] = useState<TimetableSlot[]>([])
  const [savedId, setSavedId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [generatorWarnings, setGeneratorWarnings] = useState<string[]>([])

  const streams = useMemo(() => streamLabels(Number(streamCount)), [streamCount])
  const selectedForm = forms.find(form => form.id === formId)
  const validationIssues = useMemo(
    () => allocations.length ? validateTimetable(allocations, streams, slots, otherPublishedSlots) : [],
    [allocations, streams, slots, otherPublishedSlots],
  )
  const unlinkedTeachers = useMemo(
    () => [...new Set(allocations.filter(item => !item.teacher_profile_id).map(item => item.teacher_name))],
    [allocations],
  )
  const slotsByCell = useMemo(() => {
    const map = new Map<string, TimetableSlot>()
    for (const slot of slots) map.set(cellKey(slot.stream, slot.day_of_week, slot.period_no), slot)
    return map
  }, [slots])

  async function loadHistory() {
    const { data, error: loadError } = await supabase
      .from('timetables')
      .select('id,form_id,academic_year,stream_count,streams,status,created_at,published_at')
      .order('created_at', { ascending: false })
      .limit(30)
    if (loadError) throw loadError
    setHistory((data || []) as TimetableRow[])
  }

  useEffect(() => {
    let active = true
    async function init() {
      setLoading(true)
      setError('')
      try {
        const { data, error: formsError } = await supabase.from('forms').select('id,name').order('name')
        if (formsError) throw formsError
        if (!active) return
        setForms((data || []) as FormRow[])
        await loadHistory()
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Imeshindikana kupakia taarifa za ratiba.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void init()
    return () => { active = false }
  }, [])

  function resetEditor() {
    setFormId('')
    setStreamCount('4')
    setSelectedStream('A')
    setAllocations([])
    setSlots([])
    setOtherPublishedSlots([])
    setSavedId(null)
    setEditingId(null)
    setGeneratorWarnings([])
    setNotice('')
    setError('')
  }

  async function loadAllocations(targetFormId: string, targetYear: string) {
    const { data, error: allocationError } = await supabase
      .from('teaching_allocations_2027')
      .select('id,form_id,teacher_profile_id,teacher_name,subject_id,subject_name,periods_per_week,streams,academic_year')
      .eq('form_id', targetFormId)
      .eq('academic_year', targetYear)
      .order('subject_name')
    if (allocationError) throw allocationError
    return (data || []) as TeachingAllocation[]
  }

  async function loadOtherPublishedSlots(targetFormId: string, targetYear: string) {
    const { data: published, error: parentError } = await supabase
      .from('timetables')
      .select('id,form_id')
      .eq('academic_year', targetYear)
      .eq('status', 'published')
    if (parentError) throw parentError
    const ids = (published || [])
      .filter(item => item.form_id !== targetFormId)
      .map(item => item.id as string)
    if (!ids.length) return [] as TimetableSlot[]
    const { data, error: slotsError } = await supabase
      .from('timetable_slots')
      .select('timetable_id,allocation_id,stream,day_of_week,period_no,start_time,end_time,subject_id,subject_name,teacher_profile_id,teacher_name')
      .in('timetable_id', ids)
    if (slotsError) throw slotsError
    return (data || []) as TimetableSlot[]
  }

  async function generate() {
    if (!formId) {
      setError('Tafadhali chagua kidato kwanza.')
      return
    }
    setGenerating(true)
    setNotice('')
    setError('')
    try {
      const [source, existing] = await Promise.all([
        loadAllocations(formId, academicYear),
        loadOtherPublishedSlots(formId, academicYear),
      ])
      if (!source.length) throw new Error(`Hakuna Teacher Allocation ya ${selectedForm?.name || 'kidato hiki'} kwa mwaka ${academicYear}.`)
      const streamSet = streamLabels(Number(streamCount))
      const generated = generateTimetable(source, streamSet, existing)
      setAllocations(source)
      setOtherPublishedSlots(existing)
      setSlots(generated.slots)
      setGeneratorWarnings(generated.warnings)
      setSelectedStream(streamSet[0] || 'A')
      setSavedId(null)
      setEditingId(null)
      setNotice(`Ratiba ya ${selectedForm?.name || 'kidato'} imetengenezwa. Kagua vipindi na taarifa za tahadhari kabla ya kuhifadhi.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kutengeneza ratiba.')
    } finally {
      setGenerating(false)
    }
  }

  async function editDraft(row: TimetableRow) {
    setLoading(true)
    setError('')
    setNotice('')
    try {
      const [source, other] = await Promise.all([
        loadAllocations(row.form_id, row.academic_year),
        loadOtherPublishedSlots(row.form_id, row.academic_year),
      ])
      const { data, error: slotError } = await supabase
        .from('timetable_slots')
        .select('id,timetable_id,allocation_id,stream,day_of_week,period_no,start_time,end_time,subject_id,subject_name,teacher_profile_id,teacher_name')
        .eq('timetable_id', row.id)
        .order('day_of_week')
        .order('period_no')
      if (slotError) throw slotError
      setFormId(row.form_id)
      setAcademicYear(row.academic_year)
      setStreamCount(String(row.stream_count))
      setSelectedStream(row.streams?.[0] || 'A')
      setAllocations(source)
      setOtherPublishedSlots(other)
      setSlots((data || []) as TimetableSlot[])
      setSavedId(row.id)
      setEditingId(row.id)
      setGeneratorWarnings(expectedPeriodsByStream(source, row.streams || streamLabels(row.stream_count)).warnings)
      setNotice('Rasimu imefunguliwa. Badilisha vipindi kisha hifadhi tena.')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kufungua rasimu.')
    } finally {
      setLoading(false)
    }
  }

  function changeCell(stream: string, day: number, periodNumber: number, allocationId: string) {
    const period = PERIODS.find(item => item.number === periodNumber)
    if (!period) return
    if (!allocationId) {
      setSlots(current => current.filter(slot => cellKey(slot.stream, slot.day_of_week, slot.period_no) !== cellKey(stream, day, periodNumber)))
      setSavedId(null)
      return
    }
    const allocation = allocations.find(item => item.id === allocationId)
    if (!allocation) return
    const eligible = expandAllocationStreams(allocation.streams)
    if (!eligible.includes(stream)) {
      setError(`${allocation.subject_name} haijaidhinishwa kwa mkondo ${stream} kwenye Teacher Allocation.`)
      return
    }
    const next: TimetableSlot = {
      allocation_id: allocation.id,
      stream,
      day_of_week: day,
      period_no: periodNumber,
      start_time: period.start,
      end_time: period.end,
      subject_id: allocation.subject_id,
      subject_name: allocation.subject_name,
      teacher_profile_id: allocation.teacher_profile_id,
      teacher_name: allocation.teacher_name,
    }
    setSlots(current => [
      ...current.filter(slot => cellKey(slot.stream, slot.day_of_week, slot.period_no) !== cellKey(stream, day, periodNumber)),
      next,
    ].sort((a, b) => a.stream.localeCompare(b.stream) || a.day_of_week - b.day_of_week || a.period_no - b.period_no))
    setSavedId(null)
    setError('')
  }

  async function saveDraft() {
    if (!formId || !allocations.length || !slots.length) {
      setError('Tengeneza ratiba na uhakikishe kuna vipindi vilivyopangwa kabla ya kuhifadhi.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    let createdId: string | null = null
    try {
      const { data: parent, error: parentError } = await supabase
        .from('timetables')
        .insert({
          form_id: formId,
          academic_year: academicYear,
          stream_count: Number(streamCount),
          streams,
          status: 'draft',
          created_by_email: window.localStorage.getItem('mwiseco_email') || null,
        })
        .select('id')
        .single()
      if (parentError || !parent?.id) throw parentError || new Error('Imeshindikana kuunda rasimu.')
      createdId = parent.id as string

      const records = slots.map(slot => ({
        timetable_id: createdId,
        allocation_id: slot.allocation_id,
        stream: slot.stream,
        day_of_week: slot.day_of_week,
        period_no: slot.period_no,
        start_time: slot.start_time,
        end_time: slot.end_time,
        subject_id: slot.subject_id,
        subject_name: slot.subject_name,
        teacher_profile_id: slot.teacher_profile_id,
        teacher_name: slot.teacher_name,
      }))
      const { error: slotError } = await supabase.from('timetable_slots').insert(records)
      if (slotError) throw slotError

      if (editingId) {
        const { error: deleteError } = await supabase.from('timetables').delete().eq('id', editingId).eq('status', 'draft')
        if (deleteError) throw deleteError
      }
      setSavedId(createdId)
      setEditingId(createdId)
      await loadHistory()
      setNotice('Rasimu imehifadhiwa salama. Unaweza kuendelea kuhariri au kufanya ukaguzi kabla ya kuchapisha.')
    } catch (err) {
      if (createdId) await supabase.from('timetables').delete().eq('id', createdId)
      setError(err instanceof Error ? err.message : 'Imeshindikana kuhifadhi rasimu.')
    } finally {
      setSaving(false)
    }
  }

  async function publish() {
    if (!savedId) {
      setError('Hifadhi ratiba kama Draft kwanza.')
      return
    }
    if (validationIssues.length) {
      setError('Ratiba bado ina makosa yanayozuia uchapishaji. Rekebisha yote kabla ya kuchapisha.')
      return
    }
    setPublishing(true)
    setError('')
    setNotice('')
    const archivedIds: string[] = []
    let didPublish = false
    try {
      // Re-read other published forms immediately before publishing to catch late clashes.
      const latestOtherSlots = await loadOtherPublishedSlots(formId, academicYear)
      const latestIssues = validateTimetable(allocations, streams, slots, latestOtherSlots)
      setOtherPublishedSlots(latestOtherSlots)
      if (latestIssues.length) {
        setError(`Ratiba imepata ${latestIssues.length} suala jipya la ukaguzi. Rekebisha kabla ya kuchapisha.`)
        return
      }

      const oldPublished = history.filter(item =>
        item.form_id === formId &&
        item.academic_year === academicYear &&
        item.status === 'published' &&
        item.id !== savedId,
      )

      // Archive the previous version first; restore it if the new publish fails.
      for (const old of oldPublished) {
        const { error: archiveError } = await supabase
          .from('timetables')
          .update({ status: 'archived', updated_at: new Date().toISOString() })
          .eq('id', old.id)
          .eq('status', 'published')
        if (archiveError) throw archiveError
        archivedIds.push(old.id)
      }

      const { error: publishError } = await supabase
        .from('timetables')
        .update({ status: 'published', published_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', savedId)
        .eq('status', 'draft')
      if (publishError) throw publishError
      didPublish = true

      await loadHistory()
      setNotice('Ratiba imechapishwa rasmi. Ratiba ya zamani ya kidato hiki imehifadhiwa kwenye kumbukumbu.')
    } catch (err) {
      if (!didPublish) {
        for (const id of archivedIds) {
          await supabase.from('timetables').update({ status: 'published', updated_at: new Date().toISOString() }).eq('id', id)
        }
      }
      setError(err instanceof Error ? err.message : 'Imeshindikana kuchapisha ratiba.')
    } finally {
      setPublishing(false)
    }
  }

  function exportPdf() {
    window.print()
  }

  function exportExcel() {
    const rows: Array<Array<string | number>> = [
      ['MWISHO WA SHAMBA SECONDARY SCHOOL'],
      [`TIMETABLE ${selectedForm?.name || ''} ${academicYear}`],
      ['Kipindi', 'Muda', ...SCHOOL_DAYS.map(day => day.label)],
    ]
    for (const period of PERIODS) {
      rows.push([
        period.number,
        period.label,
        ...SCHOOL_DAYS.map(day => {
          const slot = slotsByCell.get(cellKey(selectedStream, day.id, period.number))
          return slot ? `${slot.subject_name}\n${slot.teacher_name}` : ''
        }),
      ])
      if (period.number === 4) rows.push(['', '10:20–10:50', 'BREAK', 'BREAK', 'BREAK', 'BREAK', 'BREAK'])
      if (period.number === 8) rows.push(['', '13:30–14:10', 'LUNCH', 'LUNCH', 'LUNCH', 'LUNCH', 'LUNCH'])
    }
    const workbook = XLSX.utils.book_new()
    const sheet = XLSX.utils.aoa_to_sheet(rows)
    sheet['!cols'] = [{ wch: 10 }, { wch: 18 }, ...SCHOOL_DAYS.map(() => ({ wch: 25 }))]
    XLSX.utils.book_append_sheet(workbook, sheet, `Form ${selectedForm?.name || 'Ratiba'} ${selectedStream}`.slice(0, 31))
    XLSX.writeFile(workbook, `MWISECO_TIMETABLE_${academicYear}_${(selectedForm?.name || 'FORM').replace(/\s+/g, '_')}_${selectedStream}.xlsx`)
  }

  const visibleAllocations = useMemo(() => allocations.filter(item => {
    const eligible = expandAllocationStreams(item.streams)
    return eligible.includes(selectedStream)
  }), [allocations, selectedStream])

  const statusClass = (status: TimetableRow['status']) => ({
    draft: 'bg-amber-50 text-amber-800',
    published: 'bg-emerald-50 text-emerald-800',
    archived: 'bg-slate-100 text-slate-600',
  }[status])

  return (
    <AppLayout>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #timetable-print-view, #timetable-print-view * { visibility: visible !important; }
          #timetable-print-view { display: block !important; position: absolute; inset: 0; width: 100%; padding: 12mm; background: #fff; color: #111827; }
          #timetable-print-view table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10px; }
          #timetable-print-view th, #timetable-print-view td { border: 1px solid #9ca3af; padding: 7px 5px; text-align: left; vertical-align: top; }
          #timetable-print-view th { background: #e5e7eb !important; print-color-adjust: exact; }
          #timetable-print-view .print-break { background: #f3f4f6 !important; text-align: center; font-weight: 700; print-color-adjust: exact; }
          @page { size: landscape; margin: 10mm; }
        }
      `}</style>
      <div id="timetable-print-view" className="hidden">
        <h1 className="mb-1 text-center text-xl font-bold">MWISHO WA SHAMBA SECONDARY SCHOOL</h1>
        <p className="mb-1 text-center text-sm font-semibold">TIMETABLE · {selectedForm?.name || ''} · {academicYear}</p>
        <p className="mb-4 text-center text-sm">Mkondo {selectedStream}</p>
        <table>
          <thead>
            <tr>
              <th style={{ width: '7%' }}>Kipindi</th>
              <th style={{ width: '14%' }}>Muda</th>
              {SCHOOL_DAYS.map(day => <th key={day.id}>{day.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {PERIODS.map(period => (
              <Fragment key={`print-period-${period.number}`}>
                <tr>
                  <td>{period.number}</td>
                  <td>{period.label}</td>
                  {SCHOOL_DAYS.map(day => {
                    const slot = slotsByCell.get(cellKey(selectedStream, day.id, period.number))
                    return <td key={day.id}>{slot ? <><strong>{slot.subject_name}</strong><br />{slot.teacher_name}</> : ''}</td>
                  })}
                </tr>
                {period.number === 4 && <tr><td colSpan={7} className="print-break">BREAK · 10:20–10:50</td></tr>}
                {period.number === 8 && <tr><td colSpan={7} className="print-break">LUNCH · 13:30–14:10</td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
        <p className="mt-5 text-xs">Mwisho wa Shamba Secondary School · Timetable {academicYear}</p>
      </div>
      <div className="mx-auto max-w-7xl space-y-6 pb-10 print:hidden">
        <header className="overflow-hidden rounded-3xl bg-slate-950 px-6 py-7 text-white shadow-xl sm:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-300">Academic Management · 2027</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight">Timetable Generator</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">Tengeneza ratiba kwa kutumia Teacher Allocation. Mfumo unagawa masomo, walimu, mikondo na muda wa vipindi moja kwa moja.</p>
            </div>
            <button onClick={resetEditor} className="rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/15">Anza ratiba mpya</button>
          </div>
        </header>

        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">1. Tengeneza ratiba</h2>
              <p className="mt-1 text-sm text-slate-500">Chagua kidato na idadi ya mikondo; mfumo utafanya mengine.</p>
            </div>
            <span className="hidden rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 sm:inline-flex">Automatic setup</span>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="block text-sm font-semibold text-slate-700">
              Kidato
              <select value={formId} onChange={event => { setFormId(event.target.value); setSavedId(null); setEditingId(null); setSelectedStream('A'); setSlots([]); setAllocations([]); setOtherPublishedSlots([]); setGeneratorWarnings([]) }} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                <option value="">Chagua kidato</option>
                {forms.map(form => <option key={form.id} value={form.id}>{form.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Idadi ya mikondo
              <select value={streamCount} onChange={event => { setStreamCount(event.target.value); setSelectedStream('A'); setSavedId(null); setEditingId(null); setSlots([]); setAllocations([]); setOtherPublishedSlots([]); setGeneratorWarnings([]) }} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                {[1, 2, 3, 4, 5, 6].map(count => <option key={count} value={count}>{count} {count === 1 ? 'mkondo' : 'mikondo'}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Mwaka wa masomo
              <input value={academicYear} onChange={event => { setAcademicYear(event.target.value); setSavedId(null); setEditingId(null); setSlots([]); setAllocations([]); setOtherPublishedSlots([]); setGeneratorWarnings([]) }} inputMode="numeric" maxLength={4} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {streams.map(stream => <span key={stream} className="rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-700">Mkondo {stream}</span>)}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button disabled={generating || loading || !formId || !/^20\d{2}$/.test(academicYear)} onClick={() => void generate()} className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">{generating ? 'Inatengeneza ratiba…' : 'Generate Timetable'}</button>
            {loading && <span className="text-sm text-slate-500">Inapakia taarifa…</span>}
            {allocations.length > 0 && <span className="text-sm text-slate-500">{allocations.length} Teacher Allocation records zimepatikana.</span>}
          </div>
        </section>

        {allocations.length > 0 && (
          <>
            <section className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Vipindi vilivyopangwa</p><p className="mt-1 text-2xl font-bold text-slate-900">{slots.length}</p></div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Walimu ambao bado hawajaunganishwa na akaunti</p><p className="mt-1 text-2xl font-bold text-amber-700">{unlinkedTeachers.length}</p></div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Tahadhari za ratiba</p><p className={`mt-1 text-2xl font-bold ${validationIssues.length ? 'text-red-700' : 'text-emerald-700'}`}>{validationIssues.length}</p></div>
            </section>

            {generatorWarnings.length > 0 && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <h3 className="font-bold text-amber-900">Tahadhari kutoka Teacher Allocation</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">{generatorWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
              </section>
            )}

            {unlinkedTeachers.length > 0 && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-bold">Walimu bado hawajaunganishwa na Teacher App</p>
                <p className="mt-1">Ratiba inahifadhi majina haya kutoka Teacher Allocation. Kwa sasa rekodi zote za Teacher Allocation 2027 hazina Teacher Profile ID. Ratiba itahifadhi majina ya walimu; kuonyesha ratiba binafsi kwenye Teacher App kutahitaji kuoanisha kila jina na akaunti yake.</p>
                <p className="mt-2 text-xs">Walimu wasio na profile link: {unlinkedTeachers.slice(0, 8).join(' · ')}{unlinkedTeachers.length > 8 ? ' …' : ''}</p>
              </section>
            )}

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">2. Kagua na hariri vipindi</h2>
                  <p className="mt-1 text-sm text-slate-500">Bonyeza kisanduku cha kipindi uchague somo jingine. Muda wa kipindi hautabadilika.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {streams.map(stream => <button key={stream} onClick={() => setSelectedStream(stream)} className={`rounded-lg px-4 py-2 text-sm font-bold ${selectedStream === stream ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>Mkondo {stream}</button>)}
                </div>
              </div>
              <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-[860px] w-full border-collapse text-sm">
                  <thead className="bg-slate-900 text-white">
                    <tr>
                      <th className="w-28 px-3 py-3 text-left">Kipindi</th>
                      <th className="w-32 px-3 py-3 text-left">Muda</th>
                      {SCHOOL_DAYS.map(day => <th key={day.id} className="px-3 py-3 text-left">{day.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {PERIODS.map(period => (
                      <Fragment key={`period-group-${period.number}`}>
                        <tr key={`period-${period.number}`} className="border-b border-slate-100">
                          <td className="bg-slate-50 px-3 py-2.5 font-bold text-slate-700">{period.number}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-xs font-semibold text-slate-500">{period.label}</td>
                          {SCHOOL_DAYS.map(day => {
                            const slot = slotsByCell.get(cellKey(selectedStream, day.id, period.number))
                            return (
                              <td key={day.id} className="min-w-[150px] border-l border-slate-100 p-1.5 align-top">
                                <select
                                  aria-label={`${day.label}, kipindi ${period.number}, mkondo ${selectedStream}`}
                                  value={slot?.allocation_id || ''}
                                  onChange={event => changeCell(selectedStream, day.id, period.number, event.target.value)}
                                  className={`w-full rounded-lg border px-2 py-2 text-xs outline-none focus:border-blue-500 ${slot ? 'border-blue-200 bg-blue-50 text-blue-900' : 'border-dashed border-slate-200 bg-white text-slate-400'}`}
                                >
                                  <option value="">— Kipindi wazi —</option>
                                  {visibleAllocations.map(allocation => <option key={allocation.id} value={allocation.id}>{allocation.subject_name} · {allocation.teacher_name}</option>)}
                                </select>
                                {slot && <p className="mt-1 line-clamp-1 px-1 text-[10px] text-slate-500">{slot.teacher_name}</p>}
                              </td>
                            )
                          })}
                        </tr>
                        {period.number === 4 && <TemplateBreak key="break" label="BREAK" time="10:20–10:50" />}
                        {period.number === 8 && <TemplateBreak key="lunch" label="LUNCH" time="13:30–14:10" />}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
                <span className="rounded-lg bg-slate-100 px-2.5 py-1">Break: 10:20–10:50</span>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1">Lunch: 13:30–14:10</span>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1">Vipindi 10 kwa siku</span>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">3. Ukaguzi na uchapishaji</h2>
                  <p className="mt-1 text-sm text-slate-500">Ratiba inaweza kuchapishwa baada ya hesabu zote na migongano kukaguliwa.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={exportExcel} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Pakua Excel</button>
                  <button onClick={exportPdf} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Print / Save PDF</button>
                  <button disabled={saving || !slots.length} onClick={() => void saveDraft()} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">{saving ? 'Inahifadhi…' : 'Hifadhi Draft'}</button>
                  <button disabled={publishing || !savedId || validationIssues.length > 0} onClick={() => void publish()} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40">{publishing ? 'Inachapisha…' : 'Publish Timetable'}</button>
                </div>
              </div>
              {validationIssues.length > 0 ? (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
                  <h3 className="font-bold text-red-900">Ratiba haiwezi kuchapishwa bado ({validationIssues.length})</h3>
                  <ul className="mt-2 max-h-64 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-red-800">{validationIssues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">Ukaguzi wa hesabu za vipindi na migongano umefaulu. Hifadhi Draft kisha unaweza kuchapisha.</div>
              )}
              {savedId && <p className="mt-3 text-xs text-slate-500">Draft ID: {savedId}</p>}
            </section>
          </>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div><h2 className="text-lg font-bold text-slate-900">Ratiba zilizohifadhiwa</h2><p className="mt-1 text-sm text-slate-500">Fungua Draft ili kuendelea kuhariri.</p></div>
            <button onClick={() => void loadHistory().catch(err => setError(err.message))} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600">Refresh</button>
          </div>
          {history.length ? (
            <div className="space-y-2">
              {history.map(row => {
                const form = forms.find(item => item.id === row.form_id)
                return (
                  <div key={row.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-slate-900">{form?.name || 'Kidato'} · {row.academic_year} · Mikondo {row.streams.join(', ')}</p>
                      <p className="mt-1 text-xs text-slate-500">{new Date(row.created_at).toLocaleString('sw-TZ')}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusClass(row.status)}`}>{row.status === 'draft' ? 'Draft' : row.status === 'published' ? 'Published' : 'Archived'}</span>
                      {row.status === 'draft' && <button onClick={() => void editDraft(row)} className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100">Hariri</button>}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : <p className="rounded-xl bg-slate-50 py-8 text-center text-sm text-slate-500">Hakuna ratiba zilizohifadhiwa bado.</p>}
        </section>

        <p className="text-xs leading-5 text-slate-500">Kiolezo cha muda kinatumia vipindi vya dakika 40, Break na Lunch kama ilivyo kwenye Excel ya 2027. Kwenye Form IV, muda wa kipindi cha 7 umewekwa 12:10–12:50 ili kuondoa mwingiliano uliopo kwenye faili; hakiki tofauti hiyo kabla ya kutangaza ratiba rasmi.</p>
      </div>
    </AppLayout>
  )
}
