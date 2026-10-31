/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'

export default function ExamCentresList() {
  const [centres, setCentres] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [examFilter, setExamFilter] = useState<string>('all')

  const [formData, setFormData] = useState<any>({
    school_number: '', exam_type: 'CSEE', year: new Date().getFullYear().toString(), region: '', total_passed: '', centre_gpa: '', div_1: '', div_2: '', div_3: '', div_4: '', div_0: ''
  })

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  const fetchCentres = async () => {
    setLoading(true)
    const { data } = await supabase.from('exam_centres').select('*').order('year', { ascending: false })
    if (data) setCentres(data)
    setLoading(false)
  }

  useEffect(() => { fetchCentres() }, [])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaving(true)
    const { error } = await supabase.from('exam_centres').insert([formData])
    if (!error) {
      setIsModalOpen(false)
      setFormData({ school_number: '', exam_type: 'CSEE', year: new Date().getFullYear().toString(), region: '', total_passed: '', centre_gpa: '', div_1: '', div_2: '', div_3: '', div_4: '', div_0: '' })
      fetchCentres()
      showToast('Kituo kimehifadhiwa kikamilifu!', 'success')
    } else {
      showToast('Kosa: ' + error.message, 'error')
    }
    setIsSaving(false)
  }

  // Filter & Search
  const filteredCentres = centres.filter((c) => {
    const matchesSearch = 
      c.school_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.region?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.year?.toString().includes(searchTerm)
    
    if (!matchesSearch) return false
    if (examFilter !== 'all' && c.exam_type !== examFilter) return false
    return true
  })

  // Unique exam types
  const examTypes = Array.from(new Set(centres.map(c => c.exam_type).filter(Boolean)))

  // Stats
  const totalPassed = centres.reduce((sum, c) => sum + Number(c.total_passed || 0), 0)
  const regions = Array.from(new Set(centres.map(c => c.region).filter(Boolean)))

  // GPA color
  const getGpaColor = (gpaStr: string) => {
    const gpa = parseFloat(gpaStr) || 0
    if (gpa >= 3.5) return { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', accent: 'from-emerald-500 to-teal-400' }
    if (gpa >= 2.5) return { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', accent: 'from-blue-500 to-indigo-400' }
    if (gpa >= 1.5) return { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', accent: 'from-amber-500 to-orange-400' }
    if (gpa > 0) return { bg: 'bg-red-50', border: 'border-red-200', text: 'text-red-700', accent: 'from-red-500 to-pink-400' }
    return { bg: 'bg-slate-50', border: 'border-slate-200', text: 'text-slate-600', accent: 'from-slate-400 to-slate-500' }
  }

  // Exam type color
  const getExamColor = (type: string) => {
    if (type === 'CSEE') return 'bg-teal-100 text-teal-800'
    if (type === 'FTNA') return 'bg-cyan-100 text-cyan-800'
    if (type === 'MOCK') return 'bg-amber-100 text-amber-800'
    if (type === 'MIDTERM') return 'bg-purple-100 text-purple-800'
    return 'bg-slate-100 text-slate-700'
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

        {/* Header Banner - Teal Theme */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-teal-900 via-teal-800 to-emerald-900 p-6 sm:p-8 shadow-lg shadow-teal-900/20">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-emerald-400/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-10 w-56 h-56 bg-teal-400/20 rounded-full blur-3xl"></div>

          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-[10px] font-bold text-emerald-300 uppercase tracking-wider backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Vituo
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Vituo vya Mitihani
              </h1>
              <p className="text-teal-100/80 text-sm mt-1.5 font-medium">
                Simamia vituo vya mitihani na takwimu zake.
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse"></span>
                  <span className="text-teal-100/90 font-semibold">{centres.length} Vituo</span>
                </div>
                <div className="w-px h-3 bg-teal-300/30"></div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-teal-200/60">Waliofaulu:</span>
                  <span className="text-emerald-300 font-semibold">{totalPassed}</span>
                </div>
                <div className="w-px h-3 bg-teal-300/30"></div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-teal-200/60">Mikoa:</span>
                  <span className="text-teal-100/90 font-semibold">{regions.length}</span>
                </div>
              </div>
            </div>

            <button 
              onClick={() => setIsModalOpen(true)} 
              className="group relative inline-flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-teal-900 bg-white hover:bg-teal-50 transition-all duration-300 shadow-md hover:shadow-lg hover:-translate-y-0.5 self-start sm:self-auto"
            >
              <svg className="w-4 h-4 group-hover:rotate-90 transition-transform duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-sm">Kituo Kipya</span>
            </button>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <svg className="w-5 h-5 text-slate-400 group-focus-within:text-teal-600 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Tafuta kituo, mkoa au mwaka..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-10 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-400 transition-all shadow-sm"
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

          {examTypes.length > 0 && (
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
              <button
                onClick={() => setExamFilter('all')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  examFilter === 'all' ? 'bg-teal-900 text-white shadow-md' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Zote
              </button>
              {examTypes.map((type) => (
                <button
                  key={type}
                  onClick={() => setExamFilter(type)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    examFilter === type ? 'bg-teal-900 text-white shadow-md' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Centres Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <div className="h-5 w-16 bg-slate-100 rounded animate-pulse"></div>
                    <div className="h-5 w-20 bg-slate-100 rounded animate-pulse"></div>
                  </div>
                  <div className="h-5 bg-slate-100 rounded w-3/4 animate-pulse"></div>
                  <div className="h-3 bg-slate-100 rounded w-1/2 animate-pulse"></div>
                  <div className="h-10 bg-slate-100 rounded animate-pulse"></div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredCentres.length === 0 ? (
          <div className="relative bg-white p-12 rounded-2xl border border-slate-100 shadow-sm text-center overflow-hidden">
            <div className="absolute -top-20 -right-20 w-48 h-48 bg-teal-50 rounded-full blur-3xl"></div>
            <div className="relative">
              <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-teal-50 to-emerald-50 border border-teal-100 flex items-center justify-center">
                <svg className="w-10 h-10 text-teal-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-slate-800 mb-1">
                {searchTerm || examFilter !== 'all' ? 'Hakuna Matokeo' : 'Hakuna Vituo Bado'}
              </h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto mb-5">
                {searchTerm || examFilter !== 'all'
                  ? 'Hatukupata kituo kinacholingana na vigezo vyako.'
                  : 'Anza kuongeza vituo vya mitihani ili kuanza.'}
              </p>
              {!searchTerm && examFilter === 'all' && (
                <button 
                  onClick={() => setIsModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-teal-700 to-emerald-600 hover:from-teal-600 hover:to-emerald-500 text-white rounded-xl text-sm font-semibold shadow-lg shadow-teal-900/20 hover:shadow-xl transition-all hover:-translate-y-0.5"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
                  </svg>
                  Kituo Kipya
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-1">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest">
                Vituo {filteredCentres.length}
              </p>
              {(searchTerm || examFilter !== 'all') && (
                <p className="text-xs text-slate-400">Matokeo ya vichujio</p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCentres.map((centre, index) => {
                const perf = getGpaColor(centre.centre_gpa)
                const div1 = Number(centre.div_1) || 0
                const div2 = Number(centre.div_2) || 0
                const div3 = Number(centre.div_3) || 0
                const div4 = Number(centre.div_4) || 0
                const div0 = Number(centre.div_0) || 0
                const totalDivs = div1 + div2 + div3 + div4 + div0
                const passed = Number(centre.total_passed) || 0
                const passPercent = totalDivs > 0 ? ((passed / totalDivs) * 100).toFixed(0) : '0'

                return (
                  <div
                    key={index}
                    className="group relative bg-white p-5 rounded-2xl border border-slate-100 shadow-sm hover:shadow-xl hover:shadow-slate-200/50 hover:border-slate-200 transition-all duration-300 overflow-hidden"
                    style={{ animationDelay: `${index * 50}ms` }}
                  >
                    <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${perf.accent} opacity-0 group-hover:opacity-100 transition-opacity`}></div>

                    {/* Header */}
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md ${getExamColor(centre.exam_type)} text-[10px] font-bold uppercase`}>
                          {centre.exam_type}
                        </span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                          {centre.year}
                        </span>
                      </div>
                      {centre.centre_gpa && (
                        <span className={`inline-flex items-center justify-center min-w-[40px] h-9 px-2 rounded-lg ${perf.bg} ${perf.border} border ${perf.text} text-[10px] font-black`}>
                          {parseFloat(centre.centre_gpa) || '?'}
                        </span>
                      )}
                    </div>

                    {/* Centre Info */}
                    <div className="mb-3">
                      <h2 className="text-base font-bold text-slate-800 leading-tight group-hover:text-teal-900 transition-colors">
                        {centre.school_number}
                      </h2>
                      {centre.region && (
                        <div className="flex items-center gap-1 mt-1 text-xs text-slate-500">
                          <svg className="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                          {centre.region}
                        </div>
                      )}
                    </div>

                    {/* Division mini bar */}
                    {totalDivs > 0 && (
                      <div className="mb-3">
                        <div className="flex items-center justify-between text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                          <span>Division</span>
                          <span>{totalDivs} wanafunzi</span>
                        </div>
                        <div className="flex gap-0.5 h-1.5 rounded-full overflow-hidden bg-slate-100">
                          {div1 > 0 && <div className="bg-emerald-500" style={{ width: `${(div1 / totalDivs) * 100}%` }} title={`Div I: ${div1}`}></div>}
                          {div2 > 0 && <div className="bg-blue-500" style={{ width: `${(div2 / totalDivs) * 100}%` }} title={`Div II: ${div2}`}></div>}
                          {div3 > 0 && <div className="bg-amber-500" style={{ width: `${(div3 / totalDivs) * 100}%` }} title={`Div III: ${div3}`}></div>}
                          {div4 > 0 && <div className="bg-orange-500" style={{ width: `${(div4 / totalDivs) * 100}%` }} title={`Div IV: ${div4}`}></div>}
                          {div0 > 0 && <div className="bg-red-500" style={{ width: `${(div0 / totalDivs) * 100}%` }} title={`Div 0: ${div0}`}></div>}
                        </div>
                      </div>
                    )}

                    {/* Footer */}
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs">
                        <svg className="w-3.5 h-3.5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span className="text-slate-600">
                          <span className="font-bold text-slate-800">{passed}</span>
                          <span className="text-slate-400">/{totalDivs}</span>
                        </span>
                        <span className="text-emerald-600 font-bold">({passPercent}%)</span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

      {/* MODAL YA KUONGEZA KITUO */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-scale-in">
            <div className="relative bg-gradient-to-r from-teal-900 to-emerald-800 px-6 py-5 overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-emerald-400/20 rounded-full blur-2xl"></div>
              <div className="relative flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-white/10 border border-white/20">
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-white font-bold text-lg">Ongeza Kituo Kipya</h3>
                    <p className="text-teal-200/80 text-xs">Taarifa za kituo cha mtihani</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsModalOpen(false)}
                  className="p-1.5 rounded-lg text-teal-200 hover:text-white hover:bg-white/10 transition"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            
            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              {/* Section 1: Identity */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-1 h-4 bg-gradient-to-b from-teal-500 to-emerald-500 rounded-full"></div>
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-widest">Taarifa za Kituo</h4>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">
                      Namba ya Kituo <span className="text-red-500">*</span>
                    </label>
                    <input 
                      type="text" 
                      name="school_number" 
                      value={formData.school_number} 
                      onChange={handleChange} 
                      required 
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/20 focus:border-teal-400 focus:bg-white outline-none text-sm transition-all" 
                      placeholder="S3375" 
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">
                      Aina ya Mtihani
                    </label>
                    <select 
                      name="exam_type" 
                      value={formData.exam_type} 
                      onChange={handleChange} 
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/20 focus:border-teal-400 outline-none text-sm transition-all"
                    >
                      <option value="CSEE">CSEE (Form 4)</option>
                      <option value="FTNA">FTNA (Form 2)</option>
                      <option value="MOCK">MOCK</option>
                      <option value="MIDTERM">MIDTERM</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">
                      Mwaka <span className="text-red-500">*</span>
                    </label>
                    <input 
                      type="text" 
                      name="year" 
                      value={formData.year} 
                      onChange={handleChange} 
                      required 
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/20 focus:border-teal-400 focus:bg-white outline-none text-sm transition-all" 
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">
                      Mkoa
                    </label>
                    <input 
                      type="text" 
                      name="region" 
                      value={formData.region} 
                      onChange={handleChange} 
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/20 focus:border-teal-400 focus:bg-white outline-none text-sm transition-all" 
                      placeholder="Tanga"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Performance */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-1 h-4 bg-gradient-to-b from-emerald-500 to-teal-500 rounded-full"></div>
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-widest">Utendaji</h4>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">
                      Jumla Waliofaulu
                    </label>
                    <input 
                      type="number" 
                      name="total_passed" 
                      value={formData.total_passed} 
                      onChange={handleChange} 
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/20 focus:border-teal-400 focus:bg-white outline-none text-sm transition-all" 
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">
                      GPA ya Shule
                    </label>
                    <input 
                      type="text" 
                      name="centre_gpa" 
                      value={formData.centre_gpa} 
                      onChange={handleChange} 
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/20 focus:border-teal-400 focus:bg-white outline-none text-sm transition-all" 
                      placeholder="3.2 GRADE C" 
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Divisions */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-1 h-4 bg-gradient-to-b from-purple-500 to-fuchsia-500 rounded-full"></div>
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-widest">Mgawanyo wa Division</h4>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {[
                    { key: 'div_1', label: 'I', color: 'emerald' },
                    { key: 'div_2', label: 'II', color: 'blue' },
                    { key: 'div_3', label: 'III', color: 'amber' },
                    { key: 'div_4', label: 'IV', color: 'orange' },
                    { key: 'div_0', label: '0', color: 'red' }
                  ].map(div => (
                    <div key={div.key}>
                      <label className={`block text-[10px] text-center font-bold uppercase mb-1 text-${div.color}-600`}>
                        Div {div.label}
                      </label>
                      <input 
                        type="number" 
                        name={div.key} 
                        value={formData[div.key]} 
                        onChange={handleChange} 
                        className="w-full px-2 py-2 bg-slate-50 border border-slate-200 rounded-lg text-center text-sm font-semibold focus:ring-2 focus:ring-teal-500/20 focus:border-teal-400 focus:bg-white outline-none transition-all" 
                        placeholder="0"
                      />
                    </div>
                  ))}
                </div>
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
                  <div className="absolute inset-0 bg-gradient-to-r from-teal-700 to-emerald-600 group-hover:from-teal-600 group-hover:to-emerald-500 transition-all duration-300"></div>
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
                        Hifadhi Kituo
                      </>
                    )}
                  </span>
                </button>
              </div>
            </form>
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
      `}</style>
    </AppLayout>
  )
}
