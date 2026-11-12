import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import SignatureCanvas from 'react-signature-canvas'
import { invalidateReportInfoCache } from './ReportPreview'

export type ReportInfo = {
  school_name: string; council_name: string; phone: string; email: string
  postal_address: string; report_date: string; school_closed_date: string; school_open_date: string; return_items: string; class_teacher_name: string
  class_teacher_comment: string; class_teacher_signature: string; headteacher_name: string; headteacher_comment: string; headteacher_signature: string
}

const defaultInfo: ReportInfo = {
  school_name: 'MWISHO WA SHAMBA SECONDARY SCHOOL', council_name: 'KOROGWE DISTRICT COUNCIL',
  phone: '', email: '', postal_address: '', report_date: '',
  class_teacher_comment: "", class_teacher_signature: "", headteacher_name: "", headteacher_comment: "", headteacher_signature: "",
  school_closed_date: "", school_open_date: "", return_items: "", class_teacher_name: ""
}

const ALL_FIELDS: { key: keyof ReportInfo; label: string; placeholder?: string }[] = [
  { key: 'school_name', label: 'Jina la Shule' },
  { key: 'council_name', label: 'Halmashauri / Wilaya' },
  { key: 'phone', label: 'Simu' },
  { key: 'email', label: 'Barua Pepe' },
  { key: 'postal_address', label: 'S.L.P' },
  { key: 'report_date', label: 'Tarehe ya Ripoti', placeholder: 'Mfano: Jumanne, Mei 31, 2026' },
  { key: 'class_teacher_name', label: 'Jina la Mwalimu wa Darasa' },
  { key: 'class_teacher_comment', label: 'Maoni ya Mwalimu wa Darasa' },
  { key: 'headteacher_name', label: 'Jina la Mkuu wa Shule' },
  { key: 'headteacher_comment', label: 'Maoni ya Mkuu wa Shule' },
  { key: 'school_closed_date', label: 'Shule imefungwa tarehe', placeholder: 'Mfano: Jumanne, Juni 30, 2026' },
  { key: 'school_open_date', label: 'Shule itafunguliwa tarehe', placeholder: 'Mfano: Jumatatu, Julai 15, 2026' },
  { key: 'return_items', label: 'Atakaporudi aje na' },
]

function SignatureModal({
  title,  onClose, onSave,
}: {
  title: string;  onClose: () => void; onSave: (dataUrl: string) => void
}) {
  const sigRef = useRef<SignatureCanvas>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [canvasSize, setCanvasSize] = useState({ width: 300, height: 400 })

  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        setCanvasSize({
          width: containerRef.current.offsetWidth,
          height: containerRef.current.offsetHeight,
        })
      }
    }
    setTimeout(updateSize, 100)
    window.addEventListener('resize', updateSize)
    return () => window.removeEventListener('resize', updateSize)
  }, [])

  const handleSave = () => {
    try {
      if (!sigRef.current || sigRef.current.isEmpty()) {
        alert("Tafadhali chora sahihi kwanza!")
        return
      }

      // Use the underlying canvas API only (getCanvas is supported by
      // react-signature-canvas). Find the ink bounds from pixel alpha so this
      // works across package versions without getTrimmedCanvas().
      const source = sigRef.current.getCanvas()
      const sourceCtx = source.getContext("2d", { willReadFrequently: true })
      if (!sourceCtx) throw new Error("Imeshindikana kusoma sahihi")

      const image = sourceCtx.getImageData(0, 0, source.width, source.height)
      const pixels = image.data
      let minX = source.width
      let minY = source.height
      let maxX = -1
      let maxY = -1

      for (let y = 0; y < source.height; y++) {
        for (let x = 0; x < source.width; x++) {
          const index = (y * source.width + x) * 4
          // Count visible, non-white strokes; ignore transparent/background pixels.
          const alpha = pixels[index + 3]
          const isInk = alpha > 24 && (pixels[index] < 245 || pixels[index + 1] < 245 || pixels[index + 2] < 245)
          if (isInk) {
            if (x < minX) minX = x
            if (y < minY) minY = y
            if (x > maxX) maxX = x
            if (y > maxY) maxY = y
          }
        }
      }

      if (maxX < minX || maxY < minY) {
        alert("Sahihi haijaonekana. Tafadhali chora tena.")
        return
      }

      const padding = 24
      minX = Math.max(0, minX - padding)
      minY = Math.max(0, minY - padding)
      maxX = Math.min(source.width - 1, maxX + padding)
      maxY = Math.min(source.height - 1, maxY + padding)
      const cropWidth = maxX - minX + 1
      const cropHeight = maxY - minY + 1

      const output = document.createElement("canvas")
      output.width = 900
      output.height = 280
      const ctx = output.getContext("2d")
      if (!ctx) throw new Error("Imeshindikana kuandaa picha ya sahihi")

      ctx.fillStyle = "#ffffff"
      ctx.fillRect(0, 0, output.width, output.height)
      const inset = 24
      const scale = Math.min((output.width - inset * 2) / cropWidth, (output.height - inset * 2) / cropHeight)
      const drawWidth = cropWidth * scale
      const drawHeight = cropHeight * scale
      ctx.drawImage(source, minX, minY, cropWidth, cropHeight,
        (output.width - drawWidth) / 2, (output.height - drawHeight) / 2, drawWidth, drawHeight)

      onSave(output.toDataURL("image/png"))
    } catch (err: any) {
      alert("Kosa: " + (err.message || err.toString()))
    }
  }

  return (
    <div className="fixed inset-0 z-[100] bg-white flex flex-col print:hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b bg-slate-50 shrink-0">
        <h3 className="font-bold text-slate-800 text-sm">{title}</h3>
        <button onClick={onClose} className="px-3 py-1.5 text-sm font-bold text-slate-600 bg-slate-200 rounded-lg hover:bg-slate-300">✕ Funga</button>
      </div>
      <div className="flex-1 flex items-center justify-center bg-slate-100 px-4 py-6">
        <div className="w-full max-w-[520px]">
          <p className="text-xs text-slate-600 mb-2 text-center">Andika sahihi ndani ya kisanduku hapa chini</p>
          <div ref={containerRef} className="relative w-full h-[190px] sm:h-[210px] bg-white border-2 border-dashed border-slate-400 rounded-xl overflow-hidden shadow-inner">
            <SignatureCanvas
              ref={sigRef}
              penColor="black"
              canvasProps={{
                width: canvasSize.width,
                height: canvasSize.height,
                className: "absolute inset-0 touch-none",
                style: { touchAction: 'none', cursor: 'crosshair' },
              }}
            />
          </div>
        </div>
      </div>
      <div className="flex gap-2 px-4 py-3 border-t bg-slate-50 shrink-0">
        <button onClick={() => sigRef.current?.clear()} className="flex-1 py-3 rounded-xl bg-slate-200 text-slate-700 font-bold text-sm hover:bg-slate-300">Futa</button>
        <button onClick={handleSave} className="flex-[2] py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm hover:bg-emerald-800">Hifadhi Sahihi</button>
      </div>
    </div>
  )
}

export default function ReportInfoForm({ exam, form, year, onSaved }: { exam: string; form: string; year: string; onSaved: () => void }) {
  const [info, setInfo] = useState<ReportInfo>(defaultInfo)
  const [hiddenFields, setHiddenFields] = useState<(keyof ReportInfo)[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sigModal, setSigModal] = useState<'class' | 'head' | null>(null)

  useEffect(() => {
    const fetchInfo = async () => {
      setLoading(true); setError('')
      const { data, error } = await supabase.from('report_info').select('*').eq('form', form).eq('exam_type', exam).eq('year', year).limit(1)
      if (error) setError(error.message)
      else if (data && data.length > 0) {
        const saved = data[0]
        // Only hydrate editable report fields. Never carry database-managed
        // id/created_at values into a later upsert payload.
        const savedInfo = Object.fromEntries(
          (Object.keys(defaultInfo) as (keyof ReportInfo)[]).map(key => [
            key,
            saved[key] ?? defaultInfo[key],
          ]),
        ) as ReportInfo
        setInfo(savedInfo)
        setHiddenFields([])
      } else {
        setInfo(defaultInfo); setHiddenFields([])
      }
      setLoading(false)
    }
    fetchInfo()
  }, [exam, form, year])

  const handleSave = async () => {
    setLoading(true)
    setError('')
    try {
      // Send only editable fields. The database owns id and created_at;
      // including stale values from a previous row can break an upsert.
      const payload = {
        form,
        exam_type: exam,
        year,
        ...info,
        updated_at: new Date().toISOString(),
      }
      const { data: saveData, error: saveError } = await supabase.functions.invoke('mwiseco-admin-api', {
        body: { action: 'save_report_info', payload },
      })

      if (saveError || saveData?.error) {
        setError(`Imeshindikana kuhifadhi taarifa: ${saveError?.message || saveData?.error || 'Kosa lisilojulikana'}`)
        return
      }
      invalidateReportInfoCache(form, exam, year)
      onSaved()
    } catch (err: any) {
      setError(`Hitilafu wakati wa kuhifadhi: ${err?.message || String(err)}`)
    } finally {
      setLoading(false)
    }
  }

  if (loading) return <div className="p-4 text-center text-sm text-slate-500">Inatafuta taarifa za {exam}...</div>

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b pb-3">
        <div>
          <h2 className="font-bold text-slate-800">Taarifa za Ripoti ({exam})</h2>
          <p className="text-xs text-slate-500">Kidato: {form} · Mwaka: {year}</p>
        </div>
        <button onClick={handleSave} disabled={loading} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
          {loading ? 'Inahifadhi...' : 'Hifadhi'}
        </button>
      </div>

      {error && <p className="text-sm text-red-600 bg-red-50 p-2 rounded">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        {ALL_FIELDS.map(f => {
          if (hiddenFields.includes(f.key)) {
            return (
              <div key={f.key} className="flex items-center justify-between border border-dashed border-slate-300 rounded-lg p-2 bg-slate-50 text-slate-400">
                <span className="text-xs italic">"{f.label}" imeondolewa</span>
                <button onClick={() => setHiddenFields(prev => prev.filter(k => k !== f.key))} className="text-xs font-bold text-indigo-600 hover:underline">Rudisha</button>
              </div>
            )
          }
          return (
            <div key={f.key}>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{f.label}</label>
              <div className="flex gap-1">
                <input value={info[f.key]} onChange={e => setInfo(prev => ({ ...prev, [f.key]: e.target.value }))} placeholder={f.placeholder} className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm focus:border-indigo-500 focus:outline-none" />
                <button onClick={() => { setHiddenFields(prev => [...prev, f.key]); setInfo(prev => ({ ...prev, [f.key]: '' })) }} className="shrink-0 flex items-center justify-center w-8 h-9 rounded-lg bg-red-50 text-red-500 hover:bg-red-100"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg></button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="border-t pt-4 mt-2">
        <h3 className="text-sm font-bold text-slate-800 mb-3">Sahihi</h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="border rounded-lg p-3 bg-slate-50">
            <div className="flex justify-between items-center mb-2">
              <p className="text-xs font-semibold text-slate-700">Sahihi ya Mwalimu wa Darasa</p>
              <button onClick={() => { setHiddenFields(prev => [...prev, 'class_teacher_signature']); setInfo(prev => ({ ...prev, class_teacher_signature: '' })) }} className="text-xs text-red-500 hover:underline">Ondoa</button>
            </div>
            {!hiddenFields.includes('class_teacher_signature') && (
              info.class_teacher_signature ? (
                <div className="flex items-center justify-between">
                  <img src={info.class_teacher_signature} alt="Sahihi" className="h-20 w-auto border rounded bg-white object-contain" />
                  <div className="flex flex-col gap-1">
                    <button onClick={() => setSigModal('class')} className="text-xs bg-indigo-100 text-indigo-700 px-2 py-1 rounded">Badilisha</button>
                    <button onClick={() => setInfo(prev => ({ ...prev, class_teacher_signature: "" }))} className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded">Futa</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setSigModal('class')} className="w-full h-20 flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-lg text-slate-500 hover:border-indigo-400 hover:text-indigo-600 transition-colors">
                  <svg className="w-6 h-6 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                  <span className="text-xs font-bold">Bonyeza Kuweka Sahihi</span>
                </button>
              )
            )}
          </div>

          <div className="border rounded-lg p-3 bg-slate-50">
            <div className="flex justify-between items-center mb-2">
              <p className="text-xs font-semibold text-slate-700">Sahihi ya Mkuu wa Shule</p>
              <button onClick={() => { setHiddenFields(prev => [...prev, 'headteacher_signature']); setInfo(prev => ({ ...prev, headteacher_signature: '' })) }} className="text-xs text-red-500 hover:underline">Ondoa</button>
            </div>
            {!hiddenFields.includes('headteacher_signature') && (
              info.headteacher_signature ? (
                <div className="flex items-center justify-between">
                  <img src={info.headteacher_signature} alt="Sahihi" className="h-20 w-auto border rounded bg-white object-contain" />
                  <div className="flex flex-col gap-1">
                    <button onClick={() => setSigModal('head')} className="text-xs bg-indigo-100 text-indigo-700 px-2 py-1 rounded">Badilisha</button>
                    <button onClick={() => setInfo(prev => ({ ...prev, headteacher_signature: "" }))} className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded">Futa</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setSigModal('head')} className="w-full h-20 flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-lg text-slate-500 hover:border-indigo-400 hover:text-indigo-600 transition-colors">
                  <svg className="w-6 h-6 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                  <span className="text-xs font-bold">Bonyeza Kuweka Sahihi</span>
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {sigModal && (
        <SignatureModal
          title={sigModal === 'class' ? 'Sahihi ya Mwalimu wa Darasa' : 'Sahihi ya Mkuu wa Shule'}
          
          onClose={() => setSigModal(null)}
          onSave={(dataUrl) => {
            setInfo(prev => ({
              ...prev,
              [sigModal === 'class' ? 'class_teacher_signature' : 'headteacher_signature']: dataUrl,
            }))
            setSigModal(null)
          }}
        />
      )}
    </div>
  )
}
