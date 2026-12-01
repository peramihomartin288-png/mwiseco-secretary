import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'

import { translatePublicText } from '../../lib/translatePublicText'
export default function SettingsForm() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [settingsId, setSettingsId] = useState<string | null>(null)

  // Hali za Fomu
  const [formData, setFormData] = useState({
    school_name: '',
    motto: '',
    motto_en: '',
    about_short: '',
    about_short_en: '',
    contact_phone: '',
    contact_email: '',
    contact_address: '',
    headmaster_name: '',
    headmaster_message: '',
    headmaster_message_en: ''
  })

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  useEffect(() => {
    const fetchSettings = async () => {
      const { data } = await supabase.from('settings').select('*').limit(1).maybeSingle()
      
      if (data) {
        setSettingsId(data.id)
        setFormData({
          school_name: data.school_name || '',
          motto: data.motto || '',
          motto_en: data.motto_en || '',
          about_short: data.about_short || '',
          about_short_en: data.about_short_en || '',
          contact_phone: data.contact_phone || '',
          contact_email: data.contact_email || '',
          contact_address: data.contact_address || '',
          headmaster_name: data.headmaster_name || '',
          headmaster_message: data.headmaster_message || '',
          headmaster_message_en: data.headmaster_message_en || ''
        })
      }
      setLoading(false)
    }
    fetchSettings()
  }, [])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)

    if (settingsId) {
      const { error } = await supabase.from('settings').update(formData).eq('id', settingsId)
      if (error) showToast('Kosa: ' + error.message, 'error')
      else showToast('Mipangilio imehifadhiwa kikamilifu!', 'success')
    } else {
      const { error } = await supabase.from('settings').insert([formData])
      if (error) showToast('Kosa: ' + error.message, 'error')
      else showToast('Mipangilio imeundwa na kuhifadhiwa!', 'success')
    }
    
    setSaving(false)
  }

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
        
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

        {/* Header Banner - Slate Theme */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-6 sm:p-8 shadow-lg shadow-slate-900/20">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-blue-400/10 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-10 w-56 h-56 bg-slate-400/10 rounded-full blur-3xl"></div>
          
          {/* Grid pattern overlay */}
          <div 
            className="absolute inset-0 opacity-[0.05]"
            style={{
              backgroundImage: 'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)',
              backgroundSize: '30px 30px'
            }}
          ></div>

          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-[10px] font-bold text-blue-300 uppercase tracking-wider backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
                  Mipangilio
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Mipangilio ya Shule
              </h1>
              <p className="text-slate-300/80 text-sm mt-1.5 font-medium">
                Badilisha taarifa za msingi zinazoonekana kwenye website.
              </p>
            </div>

            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10 backdrop-blur-sm self-start sm:self-auto">
              <svg className="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="text-xs text-white/90 font-semibold">
                {settingsId ? 'Imewekwa' : 'Mpya'}
              </span>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-2xl border border-slate-100 p-6">
                <div className="h-5 bg-slate-100 rounded w-1/4 mb-4 animate-pulse"></div>
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="h-10 bg-slate-100 rounded animate-pulse"></div>
                  <div className="h-10 bg-slate-100 rounded animate-pulse"></div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-5">
            
            {/* Sehemu 1: Taarifa za Msingi */}
            <div className="relative bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-500 via-cyan-400 to-blue-500"></div>
              
              <div className="p-5 border-b border-slate-100 bg-slate-50/50">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-blue-50 border border-blue-100">
                    <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                    </svg>
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-800">Taarifa za Msingi</h2>
                    <p className="text-xs text-slate-500">Jina la shule na kaulimbiu</p>
                  </div>
                </div>
              </div>

              <div className="p-5 grid md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                    Jina la Shule <span className="text-red-500">*</span>
                  </label>
                  <input 
                    type="text" 
                    name="school_name" 
                    value={formData.school_name} 
                    onChange={handleChange} 
                    required 
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                    placeholder="Mwisho wa Shamba Secondary School"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                    Motto (Kaulimbiu)
                  </label>
                  <input 
                    type="text" 
                    name="motto" 
                    value={formData.motto} 
                    onChange={handleChange} 
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                    placeholder="Elimu kwa Maendeleo"
                  />
                  <button type="button" disabled={!formData.motto.trim()} onClick={async () => { try { const translated = await translatePublicText(formData.motto, 'sw', 'en'); setFormData(prev => ({ ...prev, motto_en: translated })); showToast('Maandishi yametafsiriwa', 'success'); } catch (err) { showToast('Translation imeshindwa: ' + (err instanceof Error ? err.message : String(err)), 'error'); } }} className="mb-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold disabled:opacity-50">Tafsiri kaulimbiu kwenda English</button>
<label className="block text-xs font-bold text-slate-700 mt-4 mb-2 uppercase tracking-widest">Motto in English (optional)</label>
                  <input type="text" name="motto_en" value={formData.motto_en} onChange={handleChange} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" placeholder="Knowledge for Development" />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
              <h2 className="text-base font-bold text-slate-800">School introduction / Utambulisho wa shule</h2>
              <div><label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">Maelezo mafupi (Kiswahili)</label><textarea name="about_short" value={formData.about_short} onChange={handleChange} rows={3} className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" placeholder="Maelezo mafupi kuhusu shule..." /></div>
              <div><button type="button" disabled={!formData.about_short.trim()} onClick={async () => { try { const translated = await translatePublicText(formData.about_short, 'sw', 'en'); setFormData(prev => ({ ...prev, about_short_en: translated })); showToast('Maandishi yametafsiriwa', 'success'); } catch (err) { showToast('Translation imeshindwa: ' + (err instanceof Error ? err.message : String(err)), 'error'); } }} className="mb-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold disabled:opacity-50">Tafsiri utambulisho kwenda English</button>
<label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">School introduction (English)</label><textarea name="about_short_en" value={formData.about_short_en} onChange={handleChange} rows={3} className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" placeholder="A short introduction to the school..." /></div>
            </div>

            {/* Sehemu 2: Mawasiliano */}
            <div className="relative bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500"></div>
              
              <div className="p-5 border-b border-slate-100 bg-slate-50/50">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-100">
                    <svg className="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-800">Mawasiliano</h2>
                    <p className="text-xs text-slate-500">Namba, barua pepe na anwani</p>
                  </div>
                </div>
              </div>

              <div className="p-5 grid md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                    Namba ya Simu
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                      </svg>
                    </div>
                    <input 
                      type="text" 
                      name="contact_phone" 
                      value={formData.contact_phone} 
                      onChange={handleChange} 
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                      placeholder="+255 700 000 000" 
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                    Barua Pepe
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <input 
                      type="email" 
                      name="contact_email" 
                      value={formData.contact_email} 
                      onChange={handleChange} 
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                      placeholder="shule@example.com"
                    />
                  </div>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                    Anwani (Address)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    </div>
                    <input 
                      type="text" 
                      name="contact_address" 
                      value={formData.contact_address} 
                      onChange={handleChange} 
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                      placeholder="S.L.P 123, Mombo, Tanga" 
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Sehemu 3: Mkuu wa Shule */}
            <div className="relative bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500"></div>
              
              <div className="p-5 border-b border-slate-100 bg-slate-50/50">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-amber-50 border border-amber-100">
                    <svg className="w-5 h-5 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-800">Taarifa za Mkuu wa Shule</h2>
                    <p className="text-xs text-slate-500">Jina na ujumbe kwa wageni</p>
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                    Jina la Mkuu wa Shule
                  </label>
                  <input 
                    type="text" 
                    name="headmaster_name" 
                    value={formData.headmaster_name} 
                    onChange={handleChange} 
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500/20 focus:border-amber-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                    placeholder="Mfano: Bw. John Doe"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-widest">
                      Ujumbe wa Mkuu wa Shule
                    </label>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {formData.headmaster_message.length} herufi
                    </span>
                  </div>
                  <textarea 
                    name="headmaster_message" 
                    value={formData.headmaster_message} 
                    onChange={handleChange} 
                    rows={5} 
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500/20 focus:border-amber-400 focus:bg-white outline-none resize-none text-sm text-slate-800 transition-all" 
                    placeholder="Karibu katika shule yetu..."
                  ></textarea>
                  <button type="button" disabled={!formData.headmaster_message.trim()} onClick={async () => { try { const translated = await translatePublicText(formData.headmaster_message, 'sw', 'en'); setFormData(prev => ({ ...prev, headmaster_message_en: translated })); showToast('Maandishi yametafsiriwa', 'success'); } catch (err) { showToast('Translation imeshindwa: ' + (err instanceof Error ? err.message : String(err)), 'error'); } }} className="mb-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold disabled:opacity-50">Tafsiri ujumbe kwenda English</button>
<label className="block text-xs font-bold text-slate-700 mt-4 mb-2 uppercase tracking-widest">Headteacher message (English)</label>
                  <textarea name="headmaster_message_en" value={formData.headmaster_message_en} onChange={handleChange} rows={5} className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" placeholder="Welcome to our school..." />
                  <p className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Ujumbe huu utaonekana kwenye ukurasa wa mwanzo wa website.
                  </p>
                </div>
              </div>
            </div>

            {/* Save Button */}
            <div className="sticky bottom-4 z-10">
              <div className="bg-white/90 backdrop-blur-xl border border-slate-200 rounded-2xl shadow-lg p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span className="hidden sm:inline">Mabadiliko yataonekana mara moja kwenye website.</span>
                  <span className="sm:hidden">Yataonekana papo hapo.</span>
                </div>
                <button 
                  type="submit" 
                  disabled={saving} 
                  className="group relative inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-white overflow-hidden shadow-md hover:shadow-lg transition-all disabled:opacity-60"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-slate-800 to-slate-900 group-hover:from-slate-700 group-hover:to-slate-800 transition-all duration-300"></div>
                  <span className="relative flex items-center gap-2 text-sm">
                    {saving ? (
                      <>
                        <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                        </svg>
                        Inahifadhi...
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                        </svg>
                        Hifadhi Mabadiliko
                      </>
                    )}
                  </span>
                </button>
              </div>
            </div>

          </form>
        )}
      </div>

      <style>{`
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes slide-down {
          from { opacity: 0; transform: translateY(-20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in { animation: fade-in 0.6s cubic-bezier(0.16, 1, 0.3, 1); }
        .animate-slide-down { animation: slide-down 0.4s cubic-bezier(0.16, 1, 0.3, 1); }
      `}</style>
    </AppLayout>
  )
}
