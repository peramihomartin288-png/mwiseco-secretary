/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'

import { translatePublicText } from '../../lib/translatePublicText'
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

export default function AnnouncementsList() {
  const [announcements, setAnnouncements] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  
  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('')
  const [filter, setFilter] = useState<'all' | 'recent' | 'old'>('all')

  // Hali za Fomu (Modal)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [titleEn, setTitleEn] = useState('')
  const [content, setContent] = useState('')
  const [contentEn, setContentEn] = useState('')
  const [announcementFile, setAnnouncementFile] = useState<File | null>(null)
  const [mediaUrl, setMediaUrl] = useState('')
  const announcementFileRef = useRef<HTMLInputElement>(null)
  const [isSaving, setIsSaving] = useState(false)

  // Delete state
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Toast Notification
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  // Kazi ya kuvuta matangazo
  const fetchAnnouncements = async () => {
    setLoading(true)
    const { data } = await supabase
      .from('announcements')
      .select('*')
      .order('created_at', { ascending: false })
    
    if (data) setAnnouncements(data)
    setLoading(false)
  }

  useEffect(() => {
    fetchAnnouncements()
  }, [])

  // Hifadhi Tangazo
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaving(true)

    let attachmentUrl: string | null = mediaUrl.trim() || null
    if (announcementFile) {
      const form = new FormData()
      form.append('action', 'upload')
      form.append('project', 'announcements')
      form.append('file', announcementFile)
      const { data, error: uploadError } = await supabase.functions.invoke('uploadcare-storage', { body: form })
      if (uploadError || !data?.url) {
        showToast('Kosa la kupakia faili: ' + (uploadError?.message || data?.error || 'Uploadcare error'), 'error')
        setIsSaving(false)
        return
      }
      attachmentUrl = data.url
    }
    const { error } = await supabase
      .from('announcements')
      .insert([{ title, title_en: titleEn.trim() || null, content, content_en: contentEn.trim() || null, attachment_url: attachmentUrl }])

    if (!error) {
      setIsModalOpen(false)
      setTitle('')
      setTitleEn('')
      setContent('')
      setContentEn('')
      setMediaUrl('')
      setAnnouncementFile(null)
      if (announcementFileRef.current) announcementFileRef.current.value = ''
      fetchAnnouncements()
      showToast('Tangazo limehifadhiwa kikamilifu!', 'success')
    } else {
      showToast('Kosa: ' + error.message, 'error')
    }
    
    setIsSaving(false)
  }


  // Futa Tangazo
  const handleDelete = async () => {
    if (!deleteId) return
    setIsDeleting(true)

    const { error } = await supabase
      .from('announcements')
      .delete()
      .eq('id', deleteId)

    if (!error) {
      setAnnouncements(announcements.filter(a => a.id !== deleteId))
      showToast('Tangazo limefutwa.', 'success')
    } else {
      showToast('Kosa: ' + error.message, 'error')
    }

    setIsDeleting(false)
    setDeleteId(null)
  }

  // Filter na Search
  const filteredAnnouncements = announcements.filter((item) => {
    const matchesSearch = 
      item.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.content?.toLowerCase().includes(searchTerm.toLowerCase())
    
    if (!matchesSearch) return false

    const daysDiff = (new Date().getTime() - new Date(item.created_at).getTime()) / (1000 * 60 * 60 * 24)
    if (filter === 'recent') return daysDiff <= 7
    if (filter === 'old') return daysDiff > 7
    return true
  })

  // Format tarehe
  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    const diffMs = new Date().getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return 'Sasa hivi'
    if (diffMins < 60) return `Dakika ${diffMins} zilizopita`
    if (diffHours < 24) return `Saa ${diffHours} zilizopita`
    if (diffDays < 7) return `Siku ${diffDays} zilizopita`
    
    return date.toLocaleDateString('sw-TZ', {
      day: 'numeric', month: 'long', year: 'numeric'
    })
  }

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
        
        {/* Toast Notification */}
        {toast && (
          <div className={`fixed top-4 right-4 z-[100] flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-2xl border backdrop-blur-xl animate-slide-down ${
            toast.type === 'success' 
              ? 'bg-emerald-50/95 border-emerald-200 text-emerald-800' 
              : 'bg-red-50/95 border-red-200 text-red-800'
          }`}>
            {toast.type === 'success' ? (
              <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            ) : (
              <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )}
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        )}

        {/* Header Banner */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-800 via-blue-700 to-indigo-800 p-6 sm:p-8 shadow-lg shadow-blue-900/20">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-cyan-400/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-10 w-56 h-56 bg-blue-400/20 rounded-full blur-3xl"></div>

          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/30 text-[10px] font-bold text-cyan-300 uppercase tracking-wider backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse"></span>
                  Matangazo
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Matangazo ya Shule
              </h1>
              <p className="text-blue-100/80 text-sm mt-1.5 font-medium">
                Taarifa muhimu zinazowasilishwa kwa wanafunzi, walimu na wazazi.
              </p>
            </div>

            <button 
              onClick={() => setIsModalOpen(true)}
              className="group relative inline-flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-blue-900 bg-white hover:bg-blue-50 transition-all duration-300 shadow-md hover:shadow-lg hover:-translate-y-0.5 self-start sm:self-auto"
            >
              <svg className="w-4 h-4 group-hover:rotate-90 transition-transform duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-sm">Tangazo Jipya</span>
            </button>
          </div>
        </div>

        {/* Search na Filter */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <svg className="w-5 h-5 text-slate-400 group-focus-within:text-blue-600 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Tafuta tangazo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-10 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all shadow-sm"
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
              { key: 'recent', label: 'Wiki Hii' },
              { key: 'old', label: 'Za Zamani' }
            ].map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key as any)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                  filter === f.key
                    ? 'bg-blue-900 text-white shadow-md'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Orodha */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-slate-100 animate-pulse"></div>
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-slate-100 rounded w-3/4 animate-pulse"></div>
                    <div className="h-3 bg-slate-100 rounded w-full animate-pulse"></div>
                    <div className="h-3 bg-slate-100 rounded w-5/6 animate-pulse"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredAnnouncements.length === 0 ? (
          <div className="relative bg-white p-12 rounded-2xl border border-slate-100 shadow-sm text-center overflow-hidden">
            <div className="absolute -top-20 -right-20 w-48 h-48 bg-blue-50 rounded-full blur-3xl"></div>
            <div className="relative">
              <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50 border border-blue-100 flex items-center justify-center">
                <svg className="w-10 h-10 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-slate-800 mb-1">
                {searchTerm ? 'Hakuna Matokeo' : 'Hakuna Matangazo Bado'}
              </h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto mb-5">
                {searchTerm 
                  ? `Hatukupata tangazo lolote linalolingana na "${searchTerm}"`
                  : 'Anza kuwasiliana na jamii ya shule kwa kuweka tangazo lako la kwanza.'}
              </p>
              {!searchTerm && (
                <button 
                  onClick={() => setIsModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-blue-700 to-cyan-600 hover:from-blue-600 hover:to-cyan-500 text-white rounded-xl text-sm font-semibold shadow-lg shadow-blue-900/20 hover:shadow-xl transition-all hover:-translate-y-0.5"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
                  </svg>
                  Tangazo Jipya
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-1">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest">
                Matangazo {filteredAnnouncements.length}
              </p>
              {searchTerm && <p className="text-xs text-slate-400">Matokeo ya utafutaji</p>}
            </div>

            <div className="space-y-4">
              {filteredAnnouncements.map((item, index) => {
                const isRecent = (new Date().getTime() - new Date(item.created_at).getTime()) < 3 * 24 * 60 * 60 * 1000
                return (
                  <div
                    key={item.id}
                    className="group relative bg-white p-5 sm:p-6 rounded-2xl border border-slate-100 shadow-sm hover:shadow-xl hover:shadow-slate-200/50 hover:border-slate-200 transition-all duration-300 overflow-hidden"
                    style={{ animationDelay: `${index * 50}ms` }}
                  >
                    <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-500 via-cyan-400 to-blue-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>

                    <div className="flex items-start gap-4">
                      <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-gradient-to-br from-blue-50 to-cyan-50 border border-blue-100 flex items-center justify-center text-blue-600 group-hover:scale-110 group-hover:rotate-3 transition-transform duration-300">
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
                        </svg>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <h2 className="text-base sm:text-lg font-bold text-slate-800 leading-tight group-hover:text-blue-900 transition-colors">
                            {item.title}
                          </h2>
                          {isRecent && (
                            <span className="flex-shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                              <span className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse"></span>
                              Mpya
                            </span>
                          )}
                        </div>

                        {item.attachment_url && <div className="my-3"><MediaPreview url={item.attachment_url} title={item.title} /></div>}
                        <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line line-clamp-4">
                          {item.content}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4 pt-3 border-t border-slate-100">
                          <div className="flex items-center gap-1.5 text-xs text-slate-500">
                            <svg className="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            {formatDate(item.created_at)}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-500">
                            <svg className="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                            Msimamizi
                          </div>
                          
                          {/* Kitufe cha Kufuta */}
                          <button 
                            onClick={() => setDeleteId(item.id)}
                            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-100 hover:border-red-200 rounded-lg transition-all"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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

      {/* MODAL YA KUWEKA TANGAZO */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-scale-in">
            {/* Modal Header */}
            <div className="relative bg-gradient-to-r from-blue-800 to-indigo-800 px-6 py-5 overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-cyan-400/20 rounded-full blur-2xl"></div>
              <div className="relative flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-white/10 border border-white/20">
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-white font-bold text-lg">Andika Tangazo Jipya</h3>
                    <p className="text-blue-200/80 text-xs">Taarifa itaonekana kwa wote</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsModalOpen(false)}
                  className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-white/10 transition"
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
                  Kichwa cha Habari
                </label>
                <input 
                  type="text" 
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  autoFocus
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                  placeholder="Mfano: Kufungwa kwa shule kwa likizo"
                />
              </div>
              <div>
                <button type="button" disabled={!title.trim()} onClick={async () => { try { setTitleEn(await translatePublicText(title, 'sw', 'en')); showToast('Kichwa kimetafsiriwa', 'success'); } catch (err) { showToast('Translation imeshindwa: ' + (err instanceof Error ? err.message : String(err)), 'error'); } }} className="mb-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold disabled:opacity-50">Tafsiri kichwa kwenda English</button>
                <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">English title (optional)</label>
                <input type="text" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" placeholder="Enter the announcement title in English" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">Picha au Faili (Hiari)</label>
                <input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} type="text" placeholder="Weka URL ya picha au video (YouTube, Vimeo, MP4...)" className="w-full mb-3 px-3 py-2 border rounded-lg text-sm" />
                <p className="text-xs text-slate-500 mb-2">Au pakia picha/PDF kutoka kwenye kifaa chako:</p>
                <input ref={announcementFileRef} type="file" accept="image/*,.pdf" onChange={(e) => setAnnouncementFile(e.target.files?.[0] || null)} className="w-full text-sm" />
                {announcementFile && <p className="text-xs text-blue-700 mt-1">{announcementFile.name}</p>}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                  Maudhui
                </label>
                <textarea 
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  required
                  rows={5}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 focus:bg-white outline-none resize-none text-sm text-slate-800 transition-all" 
                  placeholder="Andika ujumbe wote hapa..."
                ></textarea>
                <p className="text-[10px] text-slate-400 mt-1.5">{content.length} herufi</p>
                <button type="button" disabled={!content.trim()} onClick={async () => { try { setContentEn(await translatePublicText(content, 'sw', 'en')); showToast('Maudhui yametafsiriwa', 'success'); } catch (err) { showToast('Translation imeshindwa: ' + (err instanceof Error ? err.message : String(err)), 'error'); } }} className="mt-4 mb-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold disabled:opacity-50">Tafsiri maudhui kwenda English</button>
                <label className="block text-xs font-bold text-slate-700 mt-4 mb-2 uppercase tracking-widest">English content (optional)</label>
                <textarea value={contentEn} onChange={(e) => setContentEn(e.target.value)} rows={5} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 transition-all" placeholder="Write the announcement in English..."></textarea>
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
                  <div className="absolute inset-0 bg-gradient-to-r from-blue-700 to-cyan-600 group-hover:from-blue-600 group-hover:to-cyan-500 transition-all duration-300"></div>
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
                        Hifadhi Tangazo
                      </>
                    )}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL YA KUTHIBITISHA KUFUTA */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-scale-in">
            <div className="p-6 text-center">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-50 border border-red-100 flex items-center justify-center">
                <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-slate-800 mb-1">Futa Tangazo?</h3>
              <p className="text-sm text-slate-500 mb-6">
                Kitendo hiki hakiwezi kutenduliwa. Tangazo litaondolewa kabisa.
              </p>

              <div className="flex gap-2">
                <button
                  onClick={() => setDeleteId(null)}
                  className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
                >
                  Ghairi
                </button>
                <button
                  onClick={handleDelete}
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

      {/* Animations */}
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
        .line-clamp-4 {
          display: -webkit-box;
          -webkit-line-clamp: 4;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
      `}</style>
    </AppLayout>
  )
}
