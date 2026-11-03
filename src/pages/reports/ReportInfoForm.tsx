import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import SignatureCanvas from 'react-signature-canvas'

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

export default function ReportInfoForm({ 
  exam, form, year, onSaved 
}: { 
  exam: string; form: string; year: string; onSaved: () => void 
}) {
  const [info, setInfo] = useState<ReportInfo>(defaultInfo)
  const [hiddenFields, setHiddenFields] = useState<(keyof ReportInfo)[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  
  // Refs za kuchorea sahihi
  const classSigRef = useRef<SignatureCanvas>(null)
  const headSigRef = useRef<SignatureCanvas>(null)

  useEffect(() => {
    const fetchInfo = async () => {
      setLoading(true); setError('')
      const { data, error } = await supabase.from('report_info')
        .select('*').eq('form', form).eq('exam_type', exam).eq('year', year).limit(1)
      
      if (error) setError(error.message)
      else if (data && data.length > 0) {
        const saved = data[0]
        setInfo({ ...defaultInfo, ...saved })
        const emptyFields = ALL_FIELDS.filter(f => !saved[f.key]).map(f => f.key)
        setHiddenFields(emptyFields)
      } else {
        setInfo(defaultInfo)
        setHiddenFields([])
      }
      setLoading(false)
    }
    fetchInfo()
  }, [exam, form, year])

  const removeField = (key: keyof ReportInfo) => setHiddenFields(prev => [...prev, key])
  const restoreField = (key: keyof ReportInfo) => setHiddenFields(prev => prev.filter(k => k !== key))

  const handleSave = async () => {
    setLoading(true); setError('')
    
    // Chukua sahihi kutoka kwenye Canvas kama zipo
    let finalClassSig = info.class_teacher_signature
    let finalHeadSig = info.headteacher_signature

    if (classSigRef.current && !classSigRef.current.isEmpty()) {
      finalClassSig = classSigRef.current.getTrimmedCanvas().toDataURL('image/png')
    }
    if (headSigRef.current && !headSigRef.current.isEmpty()) {
      finalHeadSig = headSigRef.current.getTrimmedCanvas().toDataURL('image/png')
    }

    const payload = { 
      form, exam_type: exam, year, ...info, 
      class_teacher_signature: finalClassSig,
      headteacher_signature: finalHeadSig,
      updated_at: new Date().toISOString() 
    }

    await supabase.from('report_info').delete().eq('form', form).eq('exam_type', exam).eq('year', year)
    const { error } = await supabase.from('report_info').insert([payload])
    
    if (error) setError(error.message)
    else { 
      setInfo(prev => ({...prev, class_teacher_signature: finalClassSig, headteacher_signature: finalHeadSig}))
      onSaved(); 
      setLoading(false); 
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
          const isHidden = hiddenFields.includes(f.key)
          if (isHidden) {
            return (
              <div key={f.key} className="flex items-center justify-between border border-dashed border-slate-300 rounded-lg p-2 bg-slate-50 text-slate-400">
                <span className="text-xs italic">"{f.label}" imeondolewa</span>
                <button onClick={() => restoreField(f.key)} className="text-xs font-bold text-indigo-600 hover:underline">Rudisha</button>
              </div>
            )
          }
          
          return (
            <div key={f.key} className="relative group">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {f.label}
              </label>
              <div className="flex gap-1">
                <input 
                  value={info[f.key]} 
                  onChange={e => setInfo(prev => ({ ...prev, [f.key]: e.target.value }))} 
                  placeholder={f.placeholder}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm focus:border-indigo-500 focus:outline-none" 
                />
                <button 
                  onClick={() => removeField(f.key)} 
                  title="Ondoa sehemu hii"
                  className="shrink-0 flex items-center justify-center w-8 h-9 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* SEHEMU YA SAHIHI */}
      <div className="border-t pt-4 mt-2">
        <h3 className="text-sm font-bold text-slate-800 mb-3">Sahihi</h3>
        <div className="grid sm:grid-cols-2 gap-4">
          
          {/* Sahihi ya Mwalimu */}
          <div className="border rounded-lg p-3 bg-slate-50">
            <div className="flex justify-between items-center mb-2">
              <p className="text-xs font-semibold text-slate-700">Sahihi ya Mwalimu wa Darasa</p>
              <button onClick={() => removeField('class_teacher_signature')} className="text-xs text-red-500 hover:underline">Ondoa</button>
            </div>
            {!hiddenFields.includes('class_teacher_signature') && (
              info.class_teacher_signature ? (
                <div className="flex items-center justify-between">
                  <img src={info.class_teacher_signature} alt="Sahihi" className="h-16 w-auto border rounded bg-white object-contain" />
                  <button onClick={() => { setInfo(prev => ({ ...prev, class_teacher_signature: "" })); if(classSigRef.current) classSigRef.current.clear(); }} className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded">Futa</button>
                </div>
              ) : (
                <SignatureCanvas 
                  ref={classSigRef}
                  penColor="black"
                  canvasProps={{ className: "w-full h-16 bg-white border border-slate-300 rounded" }}
                />
              )
            )}
          </div>

          {/* Sahihi ya Mkuu */}
          <div className="border rounded-lg p-3 bg-slate-50">
            <div className="flex justify-between items-center mb-2">
              <p className="text-xs font-semibold text-slate-700">Sahihi ya Mkuu wa Shule</p>
              <button onClick={() => removeField('headteacher_signature')} className="text-xs text-red-500 hover:underline">Ondoa</button>
            </div>
            {!hiddenFields.includes('headteacher_signature') && (
              info.headteacher_signature ? (
                <div className="flex items-center justify-between">
                  <img src={info.headteacher_signature} alt="Sahihi" className="h-16 w-auto border rounded bg-white object-contain" />
                  <button onClick={() => { setInfo(prev => ({ ...prev, headteacher_signature: "" })); if(headSigRef.current) headSigRef.current.clear(); }} className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded">Futa</button>
                </div>
              ) : (
                <SignatureCanvas 
                  ref={headSigRef}
                  penColor="black"
                  canvasProps={{ className: "w-full h-16 bg-white border border-slate-300 rounded" }}
                />
              )
            )}
          </div>

        </div>
      </div>
    </div>
  )
}
