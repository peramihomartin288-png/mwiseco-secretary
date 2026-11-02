/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'

const getVideoEmbedUrl = (url = '') => {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) return 'https://www.youtube.com/embed/' + parsed.pathname.slice(1);
    if (parsed.hostname.includes('youtube.com')) {
      const id = parsed.searchParams.get('v') || parsed.pathname.match(/\/(?:embed|shorts)\/([^/?]+)/)?.[1];
      return id ? 'https://www.youtube.com/embed/' + id : null;
    }
    if (parsed.hostname.includes('vimeo.com')) {
      const id = parsed.pathname.split('/').filter(Boolean).pop();
      return id ? 'https://player.vimeo.com/video/' + id : null;
    }
  } catch { return null; }
  return null;
};
const isVideoUrl = (url = '') => /\.(mp4|webm|ogg|mov)(\?|#|$)/i.test(url) || !!getVideoEmbedUrl(url);
const isImageUrl = (url = '') => {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    return /\.(png|jpe?g|gif|webp|avif|svg|bmp|tiff?)$/i.test(path)
      || /(^|\.)(images?|img|cdn|media|assets|ucarecdn|cloudinary|imgix|imagekit)(\.|$)/i.test(host)
      || /\/(images?|image|uploads?)(\/|$)/i.test(path)
      || ['format','fm','fit','w','width','h','height'].some(key => parsed.searchParams.has(key));
  } catch { return false; }
};
const MediaPreview = ({ url, title = 'Media' }: { url: string; title?: string }) => {
  if (!url) return null;
  const embedUrl = getVideoEmbedUrl(url);
  if (embedUrl) return <div className="media-frame" style={{ width: "100%", aspectRatio: "16 / 9", marginTop: "12px" }}><iframe style={{ width: "100%", height: "100%", border: 0, borderRadius: "12px" }} src={embedUrl} title={title} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></div>;
  if (isVideoUrl(url)) return <div className="media-frame" style={{ width: "100%", aspectRatio: "16 / 9", marginTop: "12px" }}><video style={{ width: "100%", maxHeight: "420px", borderRadius: "12px", background: "#000" }} src={url} controls playsInline preload="metadata">Browser yako haiwezi kucheza video hii.</video></div>;
  if (isImageUrl(url)) return <a href={url} target="_blank" rel="noreferrer"><img className="media-image" style={{ width: "100%", maxHeight: "420px", objectFit: "cover", borderRadius: "12px" }} src={url} alt={title} loading="lazy" /></a>;
  return <a href={url} target="_blank" rel="noreferrer">Fungua kiambatisho</a>;
};

export default function EventsList() {
  const [events, setEvents] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  
  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('')
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'past'>('all')

  // Hali za Fomu (Modal)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [eventFile, setEventFile] = useState<File | null>(null)
  const [mediaUrl, setMediaUrl] = useState('')
  const eventFileRef = useRef<HTMLInputElement>(null)
  const [isSaving, setIsSaving] = useState(false)

  // Delete state
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  const fetchEvents = async () => {
    setLoading(true)
    const { data } = await supabase
      .from('events')
      .select('*')
      .order('event_date', { ascending: true })
    
    if (data) setEvents(data)
    setLoading(false)
  }

  useEffect(() => {
    fetchEvents()
  }, [])

  // Hifadhi Tukio
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaving(true)

    let imageUrl: string | null = mediaUrl.trim() || null
    if (eventFile) {
      const form = new FormData()
      form.append('action', 'upload')
      form.append('project', 'events')
      form.append('file', eventFile)
      const { data, error: uploadError } = await supabase.functions.invoke('uploadcare-storage', { body: form })
      if (uploadError || !data?.url) {
        showToast('Kosa la kupakia faili: ' + (uploadError?.message || data?.error || 'Uploadcare error'), 'error')
        setIsSaving(false)
        return
      }
      imageUrl = data.url
    }
    const { error } = await supabase
      .from('events')
      .insert([{ title, description, event_date: eventDate, image_url: imageUrl }])

    if (!error) {
      setIsModalOpen(false)
      setTitle('')
      setDescription('')
      setEventDate('')
      setMediaUrl('')
      setEventFile(null)
      if (eventFileRef.current) eventFileRef.current.value = ''
      fetchEvents()
      showToast('Tukio limehifadhiwa kikamilifu!', 'success')
    } else {
      showToast('Kosa: ' + error.message, 'error')
    }
    
    setIsSaving(false)
  }

  const handleDelete = async (id: string) => {
    setIsDeleting(true)
    const { error } = await supabase.from("events").delete().eq("id", id)
    if (!error) {
      setEvents(current => current.filter(event => event.id !== id))
      setDeleteId(null)
    } else {
      alert("Kosa: " + error.message)
    }
    setIsDeleting(false)
  }


  // Futa Tukio

  // Filter na Search
  const filteredEvents = events.filter((item) => {
    const matchesSearch = 
      item.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.description?.toLowerCase().includes(searchTerm.toLowerCase())
    
    if (!matchesSearch) return false

    const isUpcoming = new Date(item.event_date) >= new Date(new Date().toDateString())
    if (filter === 'upcoming') return isUpcoming
    if (filter === 'past') return !isUpcoming
    return true
  })

  // Hesabu ya siku hadi tukio
  const getDaysUntil = (dateString: string) => {
    const eventDate = new Date(dateString)
    const today = new Date(new Date().toDateString())
    const diffMs = eventDate.getTime() - today.getTime()
    return Math.floor(diffMs / (1000 * 60 * 60 * 24))
  }

  const isUpcoming = (dateString: string) => new Date(dateString) >= new Date(new Date().toDateString())
  const upcomingCount = events.filter(e => isUpcoming(e.event_date)).length
  const pastCount = events.filter(e => !isUpcoming(e.event_date)).length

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
              {toast.type === 'success' ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              )}
            </svg>
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        )}

        {/* Header Banner - Emerald Theme */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-800 p-6 sm:p-8 shadow-lg shadow-emerald-900/20">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-teal-400/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-10 w-56 h-56 bg-emerald-400/20 rounded-full blur-3xl"></div>

          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-500/20 border border-teal-400/30 text-[10px] font-bold text-teal-300 uppercase tracking-wider backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse"></span>
                  Kalenda ya Matukio
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Matukio ya Shule
              </h1>
              <p className="text-emerald-100/80 text-sm mt-1.5 font-medium">
                Simamia kalenda ya matukio, mikutano na mashindano ya shule.
              </p>

              {/* Mini Stats */}
              <div className="flex items-center gap-4 mt-4">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="w-2 h-2 rounded-full bg-teal-300 animate-pulse"></span>
                  <span className="text-emerald-100/90 font-semibold">{upcomingCount} Yajayo</span>
                </div>
                <div className="w-px h-3 bg-emerald-300/30"></div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-300/50"></span>
                  <span className="text-emerald-100/90 font-semibold">{pastCount} Yaliyopita</span>
                </div>
              </div>
            </div>

            <button 
              onClick={() => setIsModalOpen(true)}
              className="group relative inline-flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-emerald-900 bg-white hover:bg-emerald-50 transition-all duration-300 shadow-md hover:shadow-lg hover:-translate-y-0.5 self-start sm:self-auto"
            >
              <svg className="w-4 h-4 group-hover:rotate-90 transition-transform duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-sm">Tukio Jipya</span>
            </button>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <svg className="w-5 h-5 text-slate-400 group-focus-within:text-emerald-600 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Tafuta tukio..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-10 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 transition-all shadow-sm"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-400 hover:text-slate-600 transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-sm">
            {[
              { key: 'all', label: 'Zote' },
              { key: 'upcoming', label: 'Yajayo' },
              { key: 'past', label: 'Yaliyopita' }
            ].map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key as any)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                  filter === f.key
                    ? 'bg-emerald-800 text-white shadow-md'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Events Grid */}
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                <div className="flex gap-4">
                  <div className="w-16 h-20 rounded-xl bg-slate-100 animate-pulse"></div>
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-slate-100 rounded w-3/4 animate-pulse"></div>
                    <div className="h-3 bg-slate-100 rounded w-full animate-pulse"></div>
                    <div className="h-3 bg-slate-100 rounded w-2/3 animate-pulse"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="relative bg-white p-12 rounded-2xl border border-slate-100 shadow-sm text-center overflow-hidden">
            <div className="absolute -top-20 -right-20 w-48 h-48 bg-emerald-50 rounded-full blur-3xl"></div>
            <div className="relative">
              <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-100 flex items-center justify-center">
                <svg className="w-10 h-10 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-slate-800 mb-1">
                {searchTerm ? 'Hakuna Matokeo' : 'Hakuna Matukio Bado'}
              </h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto mb-5">
                {searchTerm 
                  ? `Hatukupata tukio lolote linalolingana na "${searchTerm}"`
                  : 'Weka tukio lijalo ili wazazi na wanafunzi wafahamu.'}
              </p>
              {!searchTerm && (
                <button 
                  onClick={() => setIsModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-emerald-700 to-teal-600 hover:from-emerald-600 hover:to-teal-500 text-white rounded-xl text-sm font-semibold shadow-lg shadow-emerald-900/20 hover:shadow-xl transition-all hover:-translate-y-0.5"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
                  </svg>
                  Tukio Jipya
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-1">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest">
                Matukio {filteredEvents.length}
              </p>
              {searchTerm && <p className="text-xs text-slate-400">Matokeo ya utafutaji</p>}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {filteredEvents.map((item, index) => {
                const days = getDaysUntil(item.event_date)
                const upcoming = isUpcoming(item.event_date)
                const isSoon = upcoming && days <= 3

                return (
                  <div
                    key={item.id}
                    className="group relative bg-white p-5 rounded-2xl border border-slate-100 shadow-sm hover:shadow-xl hover:shadow-slate-200/50 hover:border-slate-200 transition-all duration-300 overflow-hidden"
                    style={{ animationDelay: `${index * 50}ms` }}
                  >
                    <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>

                    <div className="flex gap-4">
                      {/* Tarehe Card */}
                      <div className={`flex-shrink-0 w-16 h-20 rounded-xl border flex flex-col items-center justify-center transition-transform duration-300 group-hover:scale-105 ${
                        upcoming 
                          ? 'bg-gradient-to-br from-emerald-50 to-teal-50 border-emerald-200' 
                          : 'bg-slate-50 border-slate-200'
                      }`}>
                        <p className={`text-[10px] font-bold uppercase tracking-wider ${
                          upcoming ? 'text-emerald-600' : 'text-slate-500'
                        }`}>
                          {new Date(item.event_date).toLocaleDateString('sw-TZ', { month: 'short' })}
                        </p>
                        <p className={`text-2xl font-black leading-none mt-0.5 ${
                          upcoming ? 'text-emerald-900' : 'text-slate-700'
                        }`}>
                          {new Date(item.event_date).getDate()}
                        </p>
                        <p className={`text-[9px] font-semibold uppercase mt-0.5 ${
                          upcoming ? 'text-emerald-500' : 'text-slate-400'
                        }`}>
                          {new Date(item.event_date).toLocaleDateString('en-US', { weekday: 'short' })}
                        </p>
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <h2 className={`text-base font-bold leading-tight group-hover:text-emerald-900 transition-colors ${
                            upcoming ? 'text-slate-800' : 'text-slate-600'
                          }`}>
                            {item.title}
                          </h2>
                          {isSoon && (
                            <span className="flex-shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[9px] font-bold text-amber-700 uppercase tracking-wider">
                              <span className="w-1 h-1 rounded-full bg-amber-500 animate-pulse"></span>
                              {days === 0 ? 'Leo' : days === 1 ? 'Kesho' : `${days} siku`}
                            </span>
                          )}
                          {!upcoming && (
                            <span className="flex-shrink-0 px-2 py-0.5 rounded-full bg-slate-100 text-[9px] font-bold text-slate-500 uppercase tracking-wider">
                              Imepita
                            </span>
                          )}
                        </div>

                        {item.image_url && <div className="mt-3"><img src={item.image_url} alt={item.title} className="w-full max-h-[420px] object-contain rounded-xl" loading="lazy" /></div>}
                        {item.description && (
                          <p className="text-xs text-slate-500 leading-relaxed line-clamp-2 mt-1">
                            {item.description}
                          </p>
                        )}

                        <button onClick={() => handleDelete(item.id)} className="text-red-500 text-xs font-bold hover:underline mt-2 block">Futa Tukio</button>
                        <button onClick={() => handleDelete(item.id)} className="text-red-500 text-[11px] font-bold hover:underline mt-2 block">Futa Tukio</button>
                        <div className="flex items-center gap-1.5 mt-2 text-[11px] text-emerald-700">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                          <span className="font-medium truncate">
                            {new Date(item.event_date).toLocaleDateString('sw-TZ', { weekday: 'short', day: 'numeric', month: 'short' })}
                          </span>
                        </div>

                        {/* Delete */}
                        <div className="flex justify-end mt-2">
                          <button 
                            onClick={() => setDeleteId(item.id)}
                            className="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-100 hover:border-red-200 rounded-md transition-all"
                          >
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                            Futa
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

      {/* MODAL YA KUWEKA TUKIO */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-scale-in">
            <div className="relative bg-gradient-to-r from-emerald-800 to-teal-800 px-6 py-5 overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-teal-400/20 rounded-full blur-2xl"></div>
              <div className="relative flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-white/10 border border-white/20">
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-white font-bold text-lg">Weka Tukio Jipya</h3>
                    <p className="text-emerald-200/80 text-xs">Litaonekana kwenye kalenda</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsModalOpen(false)}
                  className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-white/10 transition"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            
            <form onSubmit={handleSave} className="p-6 space-y-5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                  Jina la Tukio
                </label>
                <input 
                  type="text" 
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  autoFocus
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                  placeholder="Mfano: Mkutano wa Wazazi"
                />
              </div>
              
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                  Tarehe ya Tukio
                </label>
                <input 
                  type="date" 
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  required
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">Picha au Faili ya Tukio (Hiari)</label>
                <input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} type="text" placeholder="Weka URL ya picha au video (YouTube, Vimeo, MP4...)" className="w-full mb-3 px-3 py-2 border rounded-lg text-sm" />
                <p className="text-xs text-slate-500 mb-2">Au pakia picha kutoka kwenye kifaa chako:</p>
                <input ref={eventFileRef} type="file" accept="image/*" onChange={(e) => setEventFile(e.target.files?.[0] || null)} className="w-full text-sm" />
                {eventFile && <p className="text-xs text-emerald-700 mt-1">{eventFile.name}</p>}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                  Maelezo <span className="text-slate-400 font-normal normal-case">(Hiari)</span>
                </label>
                <textarea 
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 focus:bg-white outline-none resize-none text-sm text-slate-800 transition-all" 
                  placeholder="Maelezo zaidi kuhusu tukio hili..."
                ></textarea>
              </div>
              
              <div className="flex justify-end gap-2 pt-2">
                <button 
                  type="button" 
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Ghairi
                </button>
                <button 
                  type="submit" 
                  disabled={isSaving}
                  className="group relative px-6 py-2.5 rounded-xl font-semibold text-white overflow-hidden shadow-md hover:shadow-lg transition-all disabled:opacity-60"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-emerald-700 to-teal-600 group-hover:from-emerald-600 group-hover:to-teal-500 transition-all duration-300"></div>
                  <span className="relative flex items-center gap-2 text-sm">
                    {isSaving ? (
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
                        Hifadhi Tukio
                      </>
                    )}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-scale-in">
            <div className="p-6 text-center">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-50 border border-red-100 flex items-center justify-center">
                <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-slate-800 mb-1">Futa Tukio?</h3>
              <p className="text-sm text-slate-500 mb-6">
                Kitendo hiki hakiwezi kutenduliwa. Tukio litaondolewa kabisa.
              </p>

              <div className="flex gap-2">
                <button
                  onClick={() => setDeleteId(null)}
                  className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
                >
                  Ghairi
                </button>
                <button
                  onClick={() => deleteId && handleDelete(deleteId)}
                  disabled={isDeleting}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 rounded-xl shadow-md hover:shadow-lg transition-all disabled:opacity-60"
                >
                  {isDeleting ? (
                    <>
                      <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                      </svg>
                      Inafuta...
                    </>
                  ) : (
                    'Ndio, Futa'
                  )}
                </button>
              </div>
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
        .line-clamp-2 {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
      `}</style>
    </AppLayout>
  )
}
