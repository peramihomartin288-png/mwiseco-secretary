/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'

import { translatePublicText } from '../../lib/translatePublicText'
const FileTypeIcon = ({ type }: { type: string }) => {
  const t = type?.toUpperCase()
  const config = {
    PDF: { color: 'text-red-600', bg: 'bg-red-50 border-red-100', icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
      </svg>
    )},
    DOCX: { color: 'text-blue-600', bg: 'bg-blue-50 border-blue-100', icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    )},
    VIDEO: { color: 'text-pink-600', bg: 'bg-pink-50 border-pink-100', icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg>
    )}
  }
  const c = config[t as keyof typeof config] || config.PDF
  return (
    <div className={`w-12 h-12 rounded-xl border ${c.bg} ${c.color} flex items-center justify-center flex-shrink-0`}>
      {c.icon}
    </div>
  )
}

export default function LibraryList() {
  const [books, setBooks] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  
  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('')
  const [formFilter, setFormFilter] = useState<string>('all')

  // Hali za Fomu
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [titleEn, setTitleEn] = useState('')
  const [form, setForm] = useState('Form 1')
  const [subject, setSubject] = useState('')
  const [subjectEn, setSubjectEn] = useState('')
  const [fileType, setFileType] = useState('PDF')
  const [fileUrl, setFileUrl] = useState('')
  
  // Hali za Upakiaji
  const [uploadMethod, setUploadMethod] = useState<'url' | 'file'>('url')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  
  const [isSaving, setIsSaving] = useState(false)

  // Delete
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  const fetchBooks = async () => {
    setLoading(true)
    const { data } = await supabase
      .from('library')
      .select('*')
      .order('created_at', { ascending: false })
    
    if (data) setBooks(data)
    setLoading(false)
  }

  useEffect(() => {
    fetchBooks()
  }, [])

  // Reset modal
  const resetModal = () => {
    setTitle(''); setTitleEn(''); setSubject(''); setSubjectEn(''); setFileUrl('')
    setSelectedFile(null); setUploadMethod('url')
    setFileType('PDF'); setForm('Form 1')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // Auto-detect file type
  const detectFileType = (fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase()
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg'].includes(ext || '')) return 'IMAGE'
    if (ext === 'pdf') return 'PDF'
    if (['doc', 'docx'].includes(ext || '')) return 'DOCX'
    if (['mp4', 'mov', 'avi', 'webm', 'mkv'].includes(ext || '')) return 'VIDEO'
    return 'PDF'
  }

  // File selection
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    // Check size (max 5MB kama ulivyoweka)
    if (file.size > 5 * 1024 * 1024) {
      showToast('Faili ni kubwa mno. Kiwango cha juu ni 5MB.', 'error')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    setSelectedFile(file)
    setFileType(detectFileType(file.name))
    // Auto-fill title kama bado hujaandika
    if (!title) {
      setTitle(file.name.replace(/\.[^/.]+$/, ''))
    }
  }

  // Save
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaving(true)
    
    let finalFileUrl = fileUrl

    // Kama amechagua Kupandisha Faili
    if (uploadMethod === 'file') {
      if (!selectedFile) {
        showToast('Tafadhali chagua faili', 'error')
        setIsSaving(false)
        return
      }

      const { data: uploadData, error: uploadError } = await supabase.functions.invoke('uploadcare-storage', {
        body: (() => {
          const form = new FormData()
          form.append('action', 'upload')
          form.append('project', 'library')
          form.append('file', selectedFile)
          return form
        })()
      })

      if (uploadError || !uploadData?.url) {
        showToast('Kosa la kupandisha: ' + (uploadError?.message || uploadData?.error || 'Uploadcare haikurudisha link'), 'error')
        setIsSaving(false)
        return
      }

      finalFileUrl = uploadData.url
    }

    if (!finalFileUrl) {
      showToast('Tafadhali weka link au chagua faili.', 'error')
      setIsSaving(false)
      return
    }

    // Hifadhi kwenye table ya library
    const { error } = await supabase
      .from('library')
      .insert([{ 
        title, 
        title_en: titleEn.trim() || null,
        form, 
        subject,
        subject_en: subjectEn.trim() || null,
        file_type: fileType, 
        file_url: finalFileUrl 
      }])

    if (!error) {
      setIsModalOpen(false)
      resetModal()
      fetchBooks() 
      showToast('Faili limehifadhiwa kikamilifu!', 'success')
    } else {
      showToast('Kosa: ' + error.message, 'error')
    }
    setIsSaving(false)
  }

  // Delete
  const handleDelete = async () => {
    if (!deleteId) return
    setIsDeleting(true)

    // Tafuta faili kwanza ili kufuta kwenye storage pia
    const book = books.find(b => b.id === deleteId)
    
    // Futa kwenye database
    const { error } = await supabase.from('library').delete().eq('id', deleteId)

    if (!error) {
      // Jaribu kufuta kwenye storage (kama ni faili yetu)
      if (book?.file_url?.includes('9vbq81oa0c.ucarecd.net/')) {
        const fileUuid = book.file_url.match(/ucarecdn\.com\/([0-9a-f-]{36})/i)?.[1]
        if (fileUuid) {
          await supabase.functions.invoke('uploadcare-storage', {
            body: { action: 'delete', project: 'library', uuid: fileUuid }
          })
        }
      }
      setBooks(books.filter(b => b.id !== deleteId))
      showToast('Faili limefutwa.', 'success')
    } else {
      showToast('Kosa: ' + error.message, 'error')
    }

    setIsDeleting(false)
    setDeleteId(null)
  }

  const filteredBooks = books.filter((item) => {
    const matchesSearch = 
      item.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.subject?.toLowerCase().includes(searchTerm.toLowerCase())
    if (!matchesSearch) return false
    if (formFilter !== 'all' && item.form !== formFilter) return false
    return true
  })

  const forms = ['Form 1', 'Form 2', 'Form 3', 'Form 4']

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto space-y-6 animate-fade-in">
        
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

        {/* Header Banner */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-purple-900 via-purple-800 to-violet-900 p-6 sm:p-8 shadow-lg shadow-purple-900/20">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-fuchsia-400/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-10 w-56 h-56 bg-purple-400/20 rounded-full blur-3xl"></div>

          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/30 text-[10px] font-bold text-fuchsia-300 uppercase tracking-wider backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-400 animate-pulse"></span>
                  Maktaba
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Maktaba ya Shule
              </h1>
              <p className="text-purple-100/80 text-sm mt-1.5 font-medium">
                Vitabu, notes na mitihani kwa ajili ya wanafunzi.
              </p>

              <div className="flex items-center gap-4 mt-4">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="w-2 h-2 rounded-full bg-fuchsia-300"></span>
                  <span className="text-purple-100/90 font-semibold">{books.length} Faili Zote</span>
                </div>
              </div>
            </div>

            <button 
              onClick={() => setIsModalOpen(true)}
              className="group relative inline-flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-purple-900 bg-white hover:bg-purple-50 transition-all duration-300 shadow-md hover:shadow-lg hover:-translate-y-0.5 self-start sm:self-auto"
            >
              <svg className="w-4 h-4 group-hover:rotate-90 transition-transform duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-sm">Pandisha Faili</span>
            </button>
          </div>
        </div>

        {/* Search & Form Filter */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <svg className="w-5 h-5 text-slate-400 group-focus-within:text-purple-600 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Tafuta kitabu au somo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-10 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-400 transition-all shadow-sm"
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

          <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <button
              onClick={() => setFormFilter('all')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                formFilter === 'all' ? 'bg-purple-900 text-white shadow-md' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Zote
            </button>
            {forms.map((f) => (
              <button
                key={f}
                onClick={() => setFormFilter(f)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  formFilter === f ? 'bg-purple-900 text-white shadow-md' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Books Grid */}
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                <div className="space-y-3">
                  <div className="h-12 w-12 rounded-xl bg-slate-100 animate-pulse"></div>
                  <div className="h-4 bg-slate-100 rounded w-3/4 animate-pulse"></div>
                  <div className="h-3 bg-slate-100 rounded w-1/2 animate-pulse"></div>
                  <div className="h-9 bg-slate-100 rounded animate-pulse"></div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredBooks.length === 0 ? (
          <div className="relative bg-white p-12 rounded-2xl border border-slate-100 shadow-sm text-center overflow-hidden">
            <div className="absolute -top-20 -right-20 w-48 h-48 bg-purple-50 rounded-full blur-3xl"></div>
            <div className="relative">
              <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-purple-50 to-fuchsia-50 border border-purple-100 flex items-center justify-center">
                <svg className="w-10 h-10 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-slate-800 mb-1">
                {searchTerm || formFilter !== 'all' ? 'Hakuna Matokeo' : 'Maktaba ni Tupu'}
              </h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto mb-5">
                {searchTerm || formFilter !== 'all'
                  ? 'Hatukupata faili lolote linalolingana na vigezo vyako.'
                  : 'Anza kupandisha faili za kusaidia wanafunzi.'}
              </p>
              {!searchTerm && formFilter === 'all' && (
                <button 
                  onClick={() => setIsModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-purple-700 to-fuchsia-600 hover:from-purple-600 hover:to-fuchsia-500 text-white rounded-xl text-sm font-semibold shadow-lg shadow-purple-900/20 hover:shadow-xl transition-all hover:-translate-y-0.5"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
                  </svg>
                  Pandisha Faili
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-1">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest">
                Faili {filteredBooks.length}
              </p>
              {(searchTerm || formFilter !== 'all') && <p className="text-xs text-slate-400">Matokeo ya vichujio</p>}
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredBooks.map((item, index) => (
                <div
                  key={item.id}
                  className="group relative bg-white p-5 rounded-2xl border border-slate-100 shadow-sm hover:shadow-xl hover:shadow-slate-200/50 hover:border-slate-200 transition-all duration-300 overflow-hidden flex flex-col"
                  style={{ animationDelay: `${index * 50}ms` }}
                >
                  <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 via-fuchsia-400 to-purple-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>

                  <div className="flex items-start gap-3 mb-3">
                    <FileTypeIcon type={item.file_type} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                          {item.form}
                        </span>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-700 text-[10px] font-bold">
                          {item.file_type}
                        </span>
                      </div>
                      <h2 className="text-sm font-bold text-slate-800 leading-tight line-clamp-2 group-hover:text-purple-900 transition-colors">
                        {item.title}
                      </h2>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-4">
                    <svg className="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                    </svg>
                    Somo: <span className="font-semibold text-slate-700">{item.subject}</span>
                  </div>

                  <div className="mt-auto flex gap-2">
                    <a 
                      href={item.file_url} 
                      target="_blank" 
                      rel="noreferrer"
                      className="group/dl flex-1 inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-purple-700 to-fuchsia-600 hover:from-purple-600 hover:to-fuchsia-500 text-white font-semibold py-2 px-3 rounded-xl text-xs shadow-md shadow-purple-900/20 hover:shadow-lg transition-all"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      Pakua
                    </a>
                    <button
                      onClick={() => setDeleteId(item.id)}
                      className="flex items-center justify-center w-9 h-9 text-red-600 bg-red-50 hover:bg-red-100 border border-red-100 hover:border-red-200 rounded-xl transition-all"
                      title="Futa faili"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* MODAL YA KUPANDISHA */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-scale-in">
            <div className="relative bg-gradient-to-r from-purple-900 to-fuchsia-800 px-6 py-5 overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-fuchsia-400/20 rounded-full blur-2xl"></div>
              <div className="relative flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-white/10 border border-white/20">
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.755-7.956A5.5 5.5 0 0117.5 9c0 3.5-2.5 6-5.5 6H7z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 12v9m0 0l-3-3m3 3l3-3" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-white font-bold text-lg">Pandisha Kitabu / Faili</h3>
                    <p className="text-purple-200/80 text-xs">Itasaidia wanafunzi kusoma</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsModalOpen(false)}
                  className="p-1.5 rounded-lg text-purple-200 hover:text-white hover:bg-white/10 transition"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Upload mode tabs */}
            <div className="flex border-b border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setUploadMethod('url')}
                className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs font-bold uppercase tracking-wider transition-all ${
                  uploadMethod === 'url'
                    ? 'bg-white text-purple-900 border-b-2 border-purple-600'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                Weka Link
              </button>
              <button
                type="button"
                onClick={() => setUploadMethod('file')}
                className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs font-bold uppercase tracking-wider transition-all ${
                  uploadMethod === 'file'
                    ? 'bg-white text-purple-900 border-b-2 border-purple-600'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.755-7.956A5.5 5.5 0 0117.5 9c0 3.5-2.5 6-5.5 6H7z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 12v9m0 0l-3-3m3 3l3-3" />
                </svg>
                Chagua Kutoka Simu
              </button>
            </div>
            
            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                  Jina la Kitabu / Faili
                </label>
                <input 
                  type="text" 
                  value={title} 
                  onChange={(e) => setTitle(e.target.value)} 
                  required 
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500/20 focus:border-purple-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                  placeholder="Mfano: Notes za Hisabati" 
                />
                <button type="button" disabled={!title.trim()} onClick={async () => { try { setTitleEn(await translatePublicText(title, 'sw', 'en')); showToast('Kichwa kimetafsiriwa', 'success'); } catch (err) { showToast('Translation imeshindwa: ' + (err instanceof Error ? err.message : String(err)), 'error'); } }} className="mt-3 px-3 py-2 rounded-lg bg-purple-600 text-white text-xs font-semibold disabled:opacity-50">Tafsiri kichwa kwenda English</button>
                <label className="block text-xs font-bold text-slate-700 mt-3 mb-2 uppercase tracking-widest">Resource title (English)</label>
                <input type="text" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" placeholder="Enter resource title in English" />
              </div>
              
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">Form</label>
                  <select 
                    value={form} 
                    onChange={(e) => setForm(e.target.value)} 
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500/20 focus:border-purple-400 outline-none text-sm text-slate-800 transition-all"
                  >
                    <option>Form 1</option>
                    <option>Form 2</option>
                    <option>Form 3</option>
                    <option>Form 4</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">Somo</label>
                  <input 
                    type="text" 
                    value={subject} 
                    onChange={(e) => setSubject(e.target.value)} 
                    required 
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500/20 focus:border-purple-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                    placeholder="Mfano: Physics" 
                  />
                  <button type="button" disabled={!subject.trim()} onClick={async () => { try { setSubjectEn(await translatePublicText(subject, 'sw', 'en')); showToast('Somo limetafsiriwa', 'success'); } catch (err) { showToast('Translation imeshindwa: ' + (err instanceof Error ? err.message : String(err)), 'error'); } }} className="mt-3 px-3 py-2 rounded-lg bg-purple-600 text-white text-xs font-semibold disabled:opacity-50">Tafsiri somo kwenda English</button>
                  <label className="block text-xs font-bold text-slate-700 mt-3 mb-2 uppercase tracking-widest">Subject (English)</label>
                  <input type="text" value={subjectEn} onChange={(e) => setSubjectEn(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" placeholder="Enter subject in English" />
                </div>
              </div>

              {uploadMethod === 'url' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                    Link ya Faili (URL)
                  </label>
                  <input 
                    type="url" 
                    value={fileUrl} 
                    onChange={(e) => setFileUrl(e.target.value)} 
                    required
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500/20 focus:border-purple-400 focus:bg-white outline-none text-sm text-slate-800 transition-all" 
                    placeholder="https://drive.google.com/..." 
                  />
                  <p className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Weka link ya Google Drive, Dropbox au website yoyote.
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                    Chagua Faili
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileSelect}
                    accept=".pdf,.doc,.docx,.mp4,.mov,.avi,.webm,.mkv,.png,.jpg,.jpeg,.gif,.webp,.avif"
                    className="hidden"
                  />
                  
                  {!selectedFile ? (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full border-2 border-dashed border-purple-200 hover:border-purple-400 bg-purple-50/50 hover:bg-purple-50 rounded-xl p-6 flex flex-col items-center gap-2 transition-all group"
                    >
                      <div className="w-12 h-12 rounded-full bg-purple-100 group-hover:bg-purple-200 flex items-center justify-center transition-colors">
                        <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                        </svg>
                      </div>
                      <p className="text-sm font-semibold text-purple-900">Bonyeza kuchagua faili</p>
                      <p className="text-[10px] text-slate-500">PDF, DOCX au VIDEO · Kiwango cha juu 5MB</p>
                    </button>
                  ) : (
                    <div className="relative bg-purple-50 border border-purple-200 rounded-xl p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center flex-shrink-0">
                          <svg className="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-purple-900 truncate">{selectedFile.name}</p>
                          <p className="text-[10px] text-purple-600">{formatSize(selectedFile.size)} · {fileType}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFile(null)
                            if (fileInputRef.current) fileInputRef.current.value = ''
                          }}
                          className="p-1.5 text-red-600 hover:bg-red-100 rounded-lg transition"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-widest">
                  Aina ya Faili
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {['PDF', 'DOCX', 'VIDEO', 'IMAGE'].map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setFileType(type)}
                      className={`py-2.5 rounded-xl text-xs font-bold transition-all border-2 ${
                        fileType === type 
                          ? 'bg-purple-50 border-purple-500 text-purple-900 shadow-md' 
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>
              
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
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
                  <div className="absolute inset-0 bg-gradient-to-r from-purple-700 to-fuchsia-600 group-hover:from-purple-600 group-hover:to-fuchsia-500 transition-all duration-300"></div>
                  <span className="relative flex items-center gap-2 text-sm">
                    {isSaving ? (
                      <>
                        <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                        </svg>
                        {uploadMethod === 'file' ? 'Inapandisha...' : 'Inahifadhi...'}
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                        </svg>
                        Hifadhi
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
              <h3 className="text-lg font-bold text-slate-800 mb-1">Futa Faili?</h3>
              <p className="text-sm text-slate-500 mb-6">Faili litaondolewa kwenye maktaba kabisa.</p>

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
