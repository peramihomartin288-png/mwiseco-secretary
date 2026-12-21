/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'

import { translatePublicText } from '../../lib/translatePublicText'
import DiagnosticAlert from '../../components/diagnostics/DiagnosticAlert'
import { createDiagnostic, type AppDiagnostic } from '../../lib/diagnostics'
export default function ProfilesList() {
  const [profiles, setProfiles] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingProfile, setEditingProfile] = useState<any | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState<string>('all')

  // Hali za Fomu
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState('Mwalimu')
  const [roleEn, setRoleEn] = useState('')
  const [subject, setSubject] = useState('')
  const [subjectEn, setSubjectEn] = useState('')
  const [bio, setBio] = useState('')
  const [bioEn, setBioEn] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [imageUrlInput, setImageUrlInput] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Delete
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const [diagnostic, setDiagnostic] = useState<AppDiagnostic | null>(null)
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  const fetchProfiles = async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase.from('profiles')
        .select('*')
        .eq('is_active', true)
        .order('full_name', { ascending: true })

      if (error) {
        setDiagnostic(createDiagnostic(error, {
          module: 'Walimu na Wasimamizi',
          action: 'Kupakia orodha ya walimu',
        }))
        setProfiles([])
        return
      }

      setDiagnostic(null)
      setProfiles(data || [])
    } catch (error) {
      setDiagnostic(createDiagnostic(error, {
        module: 'Walimu na Wasimamizi',
        action: 'Kupakia orodha ya walimu',
      }))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchProfiles() }, [])

  // File selection + preview
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setDiagnostic(createDiagnostic(new Error('Faili iliyochaguliwa si picha.'), {
        module: 'Picha ya mwalimu',
        action: 'Kuchagua faili la picha',
        severity: 'warning',
      }))
      e.target.value = ''
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setDiagnostic(createDiagnostic(new Error('Picha imezidi kiwango cha 2MB.'), {
        module: 'Picha ya mwalimu',
        action: 'Kukagua ukubwa wa picha',
        severity: 'warning',
      }))
      e.target.value = ''
      return
    }

    setDiagnostic(null)
    setSelectedFile(file)
    const reader = new FileReader()
    reader.onloadend = () => setPreviewUrl(reader.result as string)
    reader.onerror = () => {
      setDiagnostic(createDiagnostic(reader.error || new Error('Picha haikuweza kusomwa na kifaa.'), {
        module: 'Picha ya mwalimu',
        action: 'Kusoma picha iliyochaguliwa',
      }))
    }
    reader.readAsDataURL(file)
  }

  const resetForm = () => {
    setDiagnostic(null)
    setEditingProfile(null)
    setFullName(''); setRole('Mwalimu'); setRoleEn(''); setSubject(''); setSubjectEn(''); setBio(''); setBioEn('')
    setSelectedFile(null); setPreviewUrl(null); setImageUrlInput('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const openEdit = (profile: any) => {
    setDiagnostic(null)
    setEditingProfile(profile)
    setFullName(profile.full_name || '')
    setRole(profile.role || 'Mwalimu')
    setRoleEn(profile.role_en || '')
    setSubject(profile.subject || '')
    setSubjectEn(profile.subject_en || '')
    setBio(profile.bio || '')
    setBioEn(profile.bio_en || '')
    setImageUrlInput(profile.image_url || '')
    setSelectedFile(null)
    setPreviewUrl(profile.image_url || null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    setIsModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setDiagnostic(null)

    if (!fullName.trim()) {
      setDiagnostic(createDiagnostic(new Error('Jina kamili linahitajika.'), {
        module: 'Walimu na Wasimamizi',
        action: 'Kukagua fomu ya mwalimu',
        severity: 'warning',
      }))
      return
    }

    setIsSaving(true)
    let currentAction = editingProfile ? 'Kuhariri taarifa za mwalimu' : 'Kuongeza mwalimu'

    try {
      let imageUrl: string | null = editingProfile?.image_url || null

      // Upload the new image first, without changing the existing profile on failure.
      if (selectedFile) {
        currentAction = 'Kupakia picha ya mwalimu'
        const { data: uploadData, error: uploadError } = await supabase.functions.invoke('uploadcare-storage', {
          body: (() => {
            const form = new FormData()
            form.append('action', 'upload')
            form.append('project', 'profiles')
            form.append('file', selectedFile)
            return form
          })()
        })

        if (uploadError) throw uploadError
        if (!uploadData?.url) {
          throw new Error(String(uploadData?.error || 'Huduma ya picha haikurudisha anwani ya picha.'))
        }
        imageUrl = uploadData.url
      } else if (editingProfile && imageUrlInput.trim()) {
        imageUrl = imageUrlInput.trim()
      } else if (editingProfile && !imageUrlInput.trim()) {
        imageUrl = null
      } else if (!editingProfile && imageUrlInput.trim()) {
        imageUrl = imageUrlInput.trim()
      }

      currentAction = editingProfile ? 'Kuhifadhi mabadiliko ya mwalimu' : 'Kuhifadhi mwalimu mpya'
      const payload = {
        full_name: fullName.trim(),
        role: role.trim(),
        role_en: roleEn.trim() || null,
        subject: subject.trim(),
        subject_en: subjectEn.trim() || null,
        bio: bio.trim(),
        bio_en: bioEn.trim() || null,
        image_url: imageUrl,
      }

      const result = editingProfile
        ? await supabase.from('profiles').update(payload).eq('id', editingProfile.id)
        : await supabase.from('profiles').insert([{ id: crypto.randomUUID(), ...payload }])

      if (result.error) {
        setDiagnostic(createDiagnostic(result.error, {
          module: 'Walimu na Wasimamizi',
          action: currentAction,
        }))
        return
      }

      setIsModalOpen(false)
      resetForm()
      await fetchProfiles()
      showToast(editingProfile ? 'Taarifa za mwalimu zimeboreshwa.' : 'Mwalimu ameongezwa kikamilifu!', 'success')
    } catch (error) {
      setDiagnostic(createDiagnostic(error, {
        module: 'Walimu na Wasimamizi',
        action: currentAction,
      }))
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    setDiagnostic(null)
    setIsDeleting(true)

    try {
      const { data: response, error: requestError } = await supabase.functions.invoke('mwiseco-admin-api', {
        body: {
          action: 'deactivate_teacher_profile',
          payload: {
            teacher_id: deleteId,
            reason: 'Deactivated from Secretary staff management',
          },
        },
      })

      if (!requestError && response?.ok && !response?.error) {
        setProfiles(current => current.filter(profile => profile.id !== deleteId))
        showToast('Akaunti imezimwa. Historia ya mwalimu imehifadhiwa bila kufuta rekodi zake.', 'success')
      } else {
        setDiagnostic(createDiagnostic(
          response?.error || requestError || new Error('Imeshindikana kuzima akaunti ya mwalimu.'),
          {
            module: 'Walimu na Wasimamizi',
            action: 'Kuzima akaunti ya mwalimu',
          },
        ))
      }
    } catch (error) {
      setDiagnostic(createDiagnostic(error, {
        module: 'Walimu na Wasimamizi',
        action: 'Kuzima akaunti ya mwalimu',
      }))
    } finally {
      setIsDeleting(false)
      setDeleteId(null)
    }
  }

  // Filter
  const filteredProfiles = profiles.filter((p) => {
    const matchesSearch = 
      p.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.subject?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.role?.toLowerCase().includes(searchTerm.toLowerCase())
    if (!matchesSearch) return false
    if (roleFilter !== 'all' && p.role !== roleFilter) return false
    return true
  })

  const roles = Array.from(new Set(profiles.map(p => p.role).filter(Boolean)))

  const getInitials = (name: string) => name?.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase() || 'W'

  const getAvatarGradient = (name: string) => {
    const gradients = [
      'from-cyan-500 to-blue-600',
      'from-emerald-500 to-teal-600',
      'from-purple-500 to-fuchsia-600',
      'from-amber-500 to-orange-600',
      'from-rose-500 to-pink-600',
      'from-indigo-500 to-purple-600'
    ]
    return gradients[(name?.charCodeAt(0) || 0) % gradients.length]
  }

  const getRoleColor = (role: string) => {
    const r = role?.toLowerCase() || ''
    if (r.includes('mkuu')) return 'bg-amber-100 text-amber-700 border-amber-200'
    if (r.includes('mwalimu')) return 'bg-cyan-100 text-cyan-700 border-cyan-200'
    if (r.includes('second') || r.includes('secretary')) return 'bg-indigo-100 text-indigo-700 border-indigo-200'
    return 'bg-slate-100 text-slate-700 border-slate-200'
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

        {diagnostic && !isModalOpen && (
          <DiagnosticAlert diagnostic={diagnostic} onDismiss={() => setDiagnostic(null)} />
        )}

        {/* Header Banner - Cyan Theme */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-cyan-900 via-cyan-800 to-teal-900 p-6 sm:p-8 shadow-lg shadow-cyan-900/20">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-teal-400/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-10 w-56 h-56 bg-cyan-400/20 rounded-full blur-3xl"></div>

          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-500/20 border border-teal-400/30 text-[10px] font-bold text-teal-300 uppercase tracking-wider backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse"></span>
                  Walimu
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Walimu na Wasimamizi
              </h1>
              <p className="text-cyan-100/80 text-sm mt-1.5 font-medium">
                Orodha ya watumiaji waliosajiliwa kwenye mfumo.
              </p>

              <div className="flex items-center gap-4 mt-4">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="w-2 h-2 rounded-full bg-teal-300 animate-pulse"></span>
                  <span className="text-cyan-100/90 font-semibold">{profiles.length} Watumiaji</span>
                </div>
                <div className="w-px h-3 bg-cyan-300/30"></div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-cyan-200/60">Roles:</span>
                  <span className="text-cyan-100/90 font-semibold">{roles.length}</span>
                </div>
              </div>
            </div>

            <button 
              onClick={() => { resetForm(); setIsModalOpen(true) }} 
              className="group relative inline-flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-cyan-900 bg-white hover:bg-cyan-50 transition-all duration-300 shadow-md hover:shadow-lg hover:-translate-y-0.5 self-start sm:self-auto"
            >
              <svg className="w-4 h-4 group-hover:rotate-90 transition-transform duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-sm">Mwalimu Mpya</span>
            </button>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <svg className="w-5 h-5 text-slate-400 group-focus-within:text-cyan-600 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Tafuta jina, somo au wadhifa..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-10 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-400 transition-all shadow-sm"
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

          {roles.length > 0 && (
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
              <button
                onClick={() => setRoleFilter('all')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  roleFilter === 'all' ? 'bg-cyan-900 text-white shadow-md' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Wote
              </button>
              {roles.map((r) => (
                <button
                  key={r}
                  onClick={() => setRoleFilter(r)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    roleFilter === r ? 'bg-cyan-900 text-white shadow-md' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-xl bg-slate-100 animate-pulse"></div>
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-slate-100 rounded w-3/4 animate-pulse"></div>
                    <div className="h-3 bg-slate-100 rounded w-1/2 animate-pulse"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredProfiles.length === 0 ? (
          <div className="relative bg-white p-12 rounded-2xl border border-slate-100 shadow-sm text-center overflow-hidden">
            <div className="absolute -top-20 -right-20 w-48 h-48 bg-cyan-50 rounded-full blur-3xl"></div>
            <div className="relative">
              <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-cyan-50 to-teal-50 border border-cyan-100 flex items-center justify-center">
                <svg className="w-10 h-10 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-slate-800 mb-1">
                {searchTerm || roleFilter !== 'all' ? 'Hakuna Matokeo' : 'Hakuna Walimu Bado'}
              </h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto mb-5">
                {searchTerm || roleFilter !== 'all'
                  ? 'Hatukupata mwalimu anayelingana na vigezo vyako.'
                  : 'Anza kuongeza mwalimu wa kwanza kwenye mfumo.'}
              </p>
              {!searchTerm && roleFilter === 'all' && (
                <button 
                  onClick={() => setIsModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-cyan-700 to-teal-600 hover:from-cyan-600 hover:to-teal-500 text-white rounded-xl text-sm font-semibold shadow-lg shadow-cyan-900/20 hover:shadow-xl transition-all hover:-translate-y-0.5"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
                  </svg>
                  Mwalimu Mpya
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-1">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest">
                Walimu {filteredProfiles.length}
              </p>
              {(searchTerm || roleFilter !== 'all') && (
                <p className="text-xs text-slate-400">Matokeo ya vichujio</p>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredProfiles.map((item, index) => (
                <div
                  key={item.id}
                  className="group relative bg-white p-5 rounded-2xl border border-slate-100 shadow-sm hover:shadow-xl hover:shadow-slate-200/50 hover:border-slate-200 transition-all duration-300 overflow-hidden"
                  style={{ animationDelay: `${index * 50}ms` }}
                >
                  <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-cyan-500 via-teal-400 to-cyan-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>

                  <div className="flex items-start gap-4">
                    {/* Avatar */}
                    <div className={`relative w-14 h-14 rounded-xl overflow-hidden shadow-md flex-shrink-0 transition-transform duration-300 group-hover:scale-105 ${
                      !item.image_url ? `bg-gradient-to-br ${getAvatarGradient(item.full_name)}` : ''
                    }`}>
                      {item.image_url ? (
                        <img src={item.image_url} alt={item.full_name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-white font-bold text-lg">
                          {getInitials(item.full_name)}
                        </div>
                      )}
                      <span className="absolute bottom-0.5 right-0.5 w-3 h-3 rounded-full bg-emerald-400 ring-2 ring-white"></span>
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <h2 className="text-sm font-bold text-slate-800 leading-tight truncate group-hover:text-cyan-900 transition-colors">
                        {item.full_name || 'Bila Jina'}
                      </h2>
                      <div className="flex flex-wrap items-center gap-1 mt-1.5">
                        {item.role && (
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${getRoleColor(item.role)}`}>
                            {item.role}
                          </span>
                        )}
                        {item.subject && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                            {item.subject}
                          </span>
                        )}
                      </div>
                      {item.bio && (
                        <p className="text-xs text-slate-500 mt-1.5 line-clamp-2">{item.bio}</p>
                      )}
                    </div>
                  </div>

                  <div className="absolute top-3 right-3 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition">
                    <button
                      onClick={() => openEdit(item)}
                      className="p-1.5 text-cyan-700 bg-cyan-50 hover:bg-cyan-100 border border-cyan-100 rounded-lg transition"
                      title="Hariri taarifa za mwalimu"
                      aria-label="Hariri taarifa za mwalimu"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16.862 4.487l2.651 2.651M8 16l-1 4 4-1L20.5 9.5a2.121 2.121 0 00-3-3L8 16z" />
                      </svg>
                    </button>
                  </div>
                  {/* Delete button (hover) */}
                  <button 
                    onClick={() => setDeleteId(item.id)}
                    className="absolute top-3 right-12 p-1.5 text-red-500 bg-red-50 hover:bg-red-100 border border-red-100 rounded-lg transition opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                    title="Futa mwalimu"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* MODAL YA KUONGEZA MWALIMU */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-scale-in">
            <div className="relative bg-gradient-to-r from-cyan-900 to-teal-800 px-6 py-5 overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-teal-400/20 rounded-full blur-2xl"></div>
              <div className="relative flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-white/10 border border-white/20">
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-white font-bold text-lg">{editingProfile ? 'Hariri Taarifa za Mwalimu' : 'Ongeza Mwalimu Mpya'}</h3>
                    <p className="text-cyan-200/80 text-xs">Taarifa za mwalimu</p>
                  </div>
                </div>
                <button 
                  onClick={() => { setIsModalOpen(false); resetForm() }}
                  className="p-1.5 rounded-lg text-cyan-200 hover:text-white hover:bg-white/10 transition"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            
            {diagnostic && isModalOpen && (
              <div className="px-6 pt-4">
                <DiagnosticAlert diagnostic={diagnostic} onDismiss={() => setDiagnostic(null)} />
              </div>
            )}

            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              {/* Picha Preview */}
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-100 border-2 border-dashed border-slate-300 flex items-center justify-center flex-shrink-0">
                  {previewUrl ? (
                    <img src={previewUrl} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  )}
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">Link ya Picha ya CDN (hiari)</label>
                  <input type="url" value={imageUrlInput} onChange={(e) => { setImageUrlInput(e.target.value); setSelectedFile(null); setPreviewUrl(null); if (fileInputRef.current) fileInputRef.current.value = '' }} placeholder="https://ucarecdn.com/... au https://cdn.example.com/picha.jpg" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm mb-3" />
                  <p className="text-xs text-slate-500 mb-3">Unaweza kutumia link ya moja kwa moja ya picha kutoka Uploadcare, Cloudinary, ImageKit au CDN nyingine.</p>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">Au pakia picha kutoka simu</label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 transition"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.755-7.956A5.5 5.5 0 0117.5 9c0 3.5-2.5 6-5.5 6H7z" />
                    </svg>
                    {selectedFile ? 'Badilisha' : 'Chagua Picha'}
                  </button>
                  <p className="text-[10px] text-slate-400 mt-1">JPG, PNG · Max 2MB</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">
                  Jina Kamili <span className="text-red-500">*</span>
                </label>
                <input 
                  type="text" 
                  value={fullName} 
                  onChange={(e) => setFullName(e.target.value)} 
                  required 
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-400 focus:bg-white outline-none text-sm transition-all" 
                  placeholder="Juma Bakari" 
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">Cheo</label>
                  <input type="text" value={role} onChange={(e) => setRole(e.target.value)} required className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-400 focus:bg-white outline-none text-sm transition-all" placeholder="Mfano: Mwalimu, Mkuu..." />
                  <label className="block text-xs font-bold text-slate-700 mt-3 mb-1.5 uppercase tracking-widest">Role (English)</label>
                  <input type="text" value={roleEn} onChange={(e) => setRoleEn(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" placeholder="Teacher, Headteacher..." />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">Somo (Hiari)</label>
                  <input 
                    type="text" 
                    value={subject} 
                    onChange={(e) => setSubject(e.target.value)} 
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-400 focus:bg-white outline-none text-sm transition-all" 
                    placeholder="Physics" 
                  />
                  <button type="button" disabled={!subject.trim()} onClick={async () => { try { setSubjectEn(await translatePublicText(subject, 'sw', 'en')); showToast('Somo limetafsiriwa', 'success'); } catch (err) { setDiagnostic(createDiagnostic(err, { module: 'Tafsiri ya somo', action: 'Kutafsiri jina la somo' })); } }} className="mt-3 px-3 py-2 rounded-lg bg-cyan-600 text-white text-xs font-semibold disabled:opacity-50">Tafsiri somo kwenda English</button>
                  <label className="block text-xs font-bold text-slate-700 mt-3 mb-1.5 uppercase tracking-widest">Subject (English)</label>
                  <input type="text" value={subjectEn} onChange={(e) => setSubjectEn(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" placeholder="Subject in English" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">Maelezo Mafupi</label>
                <textarea 
                  value={bio} 
                  onChange={(e) => setBio(e.target.value)} 
                  rows={3} 
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-400 focus:bg-white outline-none resize-none text-sm transition-all" 
                  placeholder="Maelezo mafupi kuhusu mwalimu..."
                ></textarea>
                <p className="text-[10px] text-slate-400 mt-1.5">{bio.length} herufi</p>
                <button type="button" disabled={!bio.trim()} onClick={async () => { try { setBioEn(await translatePublicText(bio, 'sw', 'en')); showToast('Wasifu umetafsiriwa', 'success'); } catch (err) { setDiagnostic(createDiagnostic(err, { module: 'Tafsiri ya wasifu', action: 'Kutafsiri wasifu wa mwalimu' })); } }} className="mt-4 mb-2 px-3 py-2 rounded-lg bg-cyan-600 text-white text-xs font-semibold disabled:opacity-50">Tafsiri wasifu kwenda English</button>
                <label className="block text-xs font-bold text-slate-700 mt-4 mb-1.5 uppercase tracking-widest">Biography (English)</label>
                <textarea value={bioEn} onChange={(e) => setBioEn(e.target.value)} rows={3} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" placeholder="Write the teacher biography in English..."></textarea>
              </div>
              
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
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
                  <div className="absolute inset-0 bg-gradient-to-r from-cyan-700 to-teal-600 group-hover:from-cyan-600 group-hover:to-teal-500 transition-all duration-300"></div>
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
                        {editingProfile ? 'Hifadhi Mabadiliko' : 'Hifadhi Mwalimu'}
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
              <h3 className="text-lg font-bold text-slate-800 mb-1">Zima Akaunti ya Mwalimu?</h3>
              <p className="text-sm text-slate-500 mb-6">Akaunti yake ya kuingia itazimwa. Taarifa za kitaaluma na historia yake vitabaki vimehifadhiwa.</p>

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
                    'Ndio, Zima Akaunti'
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
