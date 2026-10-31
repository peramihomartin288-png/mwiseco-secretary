/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'

export default function MessagesList() {
  const [messages, setMessages] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [selectedMsg, setSelectedMsg] = useState<any>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [filter, setFilter] = useState<'all' | 'unread' | 'read'>('all')

  // Mobile: onyesha orodha au ujumbe mmoja
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list')

  // Delete
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  const fetchMessages = async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .order('created_at', { ascending: false })
      .range(0, 49)

    if (error) {
      showToast('Imeshindikana kupakia ujumbe: ' + error.message, 'error')
    } else {
      setMessages(data || [])
      setHasMore((data?.length || 0) === 50)
    }
    setLoading(false)
  }

  const loadMoreMessages = async () => {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    const from = messages.length
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .order('created_at', { ascending: false })
      .range(from, from + 49)

    if (error) {
      showToast('Imeshindikana kupakia ujumbe zaidi: ' + error.message, 'error')
    } else {
      setMessages(current => [...current, ...(data || [])])
      setHasMore((data?.length || 0) === 50)
    }
    setLoadingMore(false)
  }

  useEffect(() => {
    fetchMessages()
  }, [])

  const markAsRead = async (id: string) => {
    const { error } = await supabase
      .from('messages')
      .update({ is_read: true })
      .eq('id', id)
    
    if (!error) {
      setMessages(current => current.map(m => m.id === id ? { ...m, is_read: true } : m))
    }
  }

  const handleSelect = (msg: any) => {
    setSelectedMsg(msg)
    setMobileView('detail')
    if (!msg.is_read) markAsRead(msg.id)
  }

  const handleDelete = async () => {
    if (!deleteId) return
    setIsDeleting(true)

    const { error } = await supabase
      .from('messages')
      .delete()
      .eq('id', deleteId)
    
    if (!error) {
      setMessages(current => current.filter(m => m.id !== deleteId))
      setSelectedMsg(null)
      setMobileView('list')
      showToast('Ujumbe umefutwa.', 'success')
    } else {
      showToast('Kosa: ' + error.message, 'error')
    }

    setIsDeleting(false)
    setDeleteId(null)
  }

  // Filter & Search
  const filteredMessages = messages.filter((msg) => {
    const matchesSearch = 
      msg.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      msg.message?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      msg.contact_info?.toLowerCase().includes(searchTerm.toLowerCase())
    
    if (!matchesSearch) return false

    if (filter === 'unread') return !msg.is_read
    if (filter === 'read') return msg.is_read
    return true
  })

  const unreadCount = messages.filter(m => !m.is_read).length

  // Date format
  const formatTime = (dateString: string) => {
    const date = new Date(dateString)
    const diffMs = new Date().getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return 'Sasa hivi'
    if (diffMins < 60) return `${diffMins}m`
    if (diffHours < 24) return `${diffHours}s`
    if (diffDays < 7) return `${diffDays}d`
    return date.toLocaleDateString('sw-TZ', { day: 'numeric', month: 'short' })
  }

  const formatFullDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('sw-TZ', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    })
  }

  // Initials for avatar
  const getInitials = (name: string) => {
    return name?.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase() || '?'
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

        {/* Header Banner - Orange Theme */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-orange-700 via-orange-600 to-amber-700 p-6 sm:p-8 shadow-lg shadow-orange-900/20">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-amber-400/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-10 w-56 h-56 bg-orange-400/20 rounded-full blur-3xl"></div>

          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-[10px] font-bold text-amber-200 uppercase tracking-wider backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse"></span>
                  Sanduku la Ujumbe
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Ujumbe Kutoka kwa Wageni
              </h1>
              <p className="text-orange-100/80 text-sm mt-1.5 font-medium">
                Simamia mawasiliano yanayotumwa kupitia website ya shule.
              </p>

              <div className="flex items-center gap-4 mt-4">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="w-2 h-2 rounded-full bg-amber-300 animate-pulse"></span>
                  <span className="text-orange-100/90 font-semibold">{unreadCount} Mpya</span>
                </div>
                <div className="w-px h-3 bg-orange-300/30"></div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="w-2 h-2 rounded-full bg-orange-300/50"></span>
                  <span className="text-orange-100/90 font-semibold">{messages.length} Jumla</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Search na Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <svg className="w-5 h-5 text-slate-400 group-focus-within:text-orange-600 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Tafuta jina, ujumbe au mawasiliano..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-10 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-400 transition-all shadow-sm"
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
            {[
              { key: 'all', label: 'Zote' },
              { key: 'unread', label: `Zisizosomwa (${unreadCount})` },
              { key: 'read', label: 'Zilizosomwa' }
            ].map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key as any)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  filter === f.key
                    ? 'bg-orange-700 text-white shadow-md'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Master-Detail Layout */}
        <div className="grid md:grid-cols-5 gap-4 md:gap-6">
          
          {/* Orodha ya Ujumbe (Kushoto) */}
          <div className={`md:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden flex flex-col ${
            mobileView === 'detail' ? 'hidden md:flex' : 'flex'
          }`}>
            <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <svg className="w-4 h-4 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                </svg>
                Sanduku la Ujumbe
              </h3>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                {filteredMessages.length}
              </span>
            </div>
            
            {loading ? (
              <div className="p-3 space-y-2">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="p-3 rounded-xl">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-slate-100 animate-pulse"></div>
                      <div className="flex-1 space-y-1.5">
                        <div className="h-3 bg-slate-100 rounded w-1/2 animate-pulse"></div>
                        <div className="h-2 bg-slate-100 rounded w-full animate-pulse"></div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredMessages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-16 h-16 rounded-2xl bg-orange-50 border border-orange-100 flex items-center justify-center mb-3">
                  <svg className="w-8 h-8 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                  </svg>
                </div>
                <p className="text-sm font-semibold text-slate-700 mb-1">
                  {searchTerm ? 'Hakuna Matokeo' : 'Hakuna Ujumbe'}
                </p>
                <p className="text-xs text-slate-500">
                  {searchTerm ? 'Jaribu neno lingine la utafutaji.' : 'Ujumbe mpya utaonekana hapa.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
                {filteredMessages.map((msg) => (
                  <div 
                    key={msg.id} 
                    onClick={() => handleSelect(msg)}
                    className={`relative p-4 cursor-pointer transition-all duration-200 ${
                      selectedMsg?.id === msg.id 
                        ? 'bg-orange-50/80 border-l-4 border-orange-500 pl-3' 
                        : msg.is_read 
                          ? 'hover:bg-slate-50 border-l-4 border-transparent' 
                          : 'hover:bg-orange-50/30 border-l-4 border-transparent bg-orange-50/20'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {/* Avatar */}
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                        msg.is_read 
                          ? 'bg-slate-100 text-slate-600' 
                          : 'bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-md shadow-orange-500/30'
                      }`}>
                        {getInitials(msg.name)}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className={`text-sm font-bold truncate ${
                            msg.is_read ? 'text-slate-700' : 'text-orange-900'
                          }`}>
                            {msg.name}
                          </span>
                          <span className="text-[10px] text-slate-400 font-medium flex-shrink-0">
                            {formatTime(msg.created_at)}
                          </span>
                        </div>
                        <p className={`text-xs truncate ${
                          msg.is_read ? 'text-slate-500' : 'text-slate-700 font-medium'
                        }`}>
                          {msg.message}
                        </p>
                        <div className="flex items-center gap-2 mt-1.5">
                          <p className="text-[10px] text-slate-400 truncate">
                            {msg.contact_info}
                          </p>
                          {!msg.is_read && (
                            <span className="flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-orange-100 border border-orange-200 text-[9px] font-bold text-orange-700 uppercase">
                              Mpya
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {!loading && hasMore && (
              <div className="border-t border-slate-100 p-3">
                <button
                  onClick={loadMoreMessages}
                  disabled={loadingMore}
                  className="w-full rounded-lg bg-orange-50 px-4 py-2.5 text-xs font-bold text-orange-700 hover:bg-orange-100 disabled:opacity-50"
                >
                  {loadingMore ? 'Inapakia...' : 'Pakia ujumbe 50 zaidi'}
                </button>
              </div>
            )}
          </div>

          {/* Sehemu ya Kusoma (Kulia) */}
          <div className={`md:col-span-3 bg-white rounded-2xl shadow-sm border border-slate-100 flex flex-col overflow-hidden ${
            mobileView === 'list' ? 'hidden md:flex' : 'flex'
          }`}>
            {selectedMsg ? (
              <>
                {/* Reading Header */}
                <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-orange-50/50 to-transparent">
                  <div className="flex items-start justify-between gap-4 mb-4">
                    <button 
                      onClick={() => setMobileView('list')}
                      className="md:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-lg transition"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
                      </svg>
                    </button>
                    <div className="flex-1 min-w-0">
                      <h2 className="text-lg font-bold text-slate-800 mb-1">
                        {selectedMsg.name}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        <div className="flex items-center gap-1.5">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                          </svg>
                          {selectedMsg.contact_info}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          {formatFullDate(selectedMsg.created_at)}
                        </div>
                      </div>
                    </div>
                    <button 
                      onClick={() => setDeleteId(selectedMsg.id)} 
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-100 hover:border-red-200 rounded-lg transition-all flex-shrink-0"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      Futa
                    </button>
                  </div>
                </div>

                {/* Message Body */}
                <div className="flex-1 p-6 overflow-y-auto">
                  <div className="relative bg-gradient-to-br from-slate-50 to-orange-50/30 border border-slate-100 rounded-xl p-5">
                    <div className="absolute top-3 left-3 text-4xl text-orange-200/50 leading-none select-none">"</div>
                    <p className="relative text-sm text-slate-700 leading-relaxed whitespace-pre-wrap pl-5">
                      {selectedMsg.message}
                    </p>
                  </div>

                  {/* Quick Reply (optional) */}
                  <div className="mt-5 pt-5 border-t border-slate-100">
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                      Jibu la Haraka
                    </p>
                    <a 
                      href={`mailto:${selectedMsg.contact_info}`}
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-orange-600 to-amber-500 hover:from-orange-500 hover:to-amber-400 text-white rounded-xl text-sm font-semibold shadow-md shadow-orange-900/20 hover:shadow-lg transition-all hover:-translate-y-0.5"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                      Jibu kwa Barua Pepe
                    </a>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div className="relative">
                  <div className="absolute inset-0 bg-orange-100 rounded-full blur-2xl opacity-60"></div>
                  <div className="relative w-20 h-20 rounded-2xl bg-gradient-to-br from-orange-50 to-amber-50 border border-orange-100 flex items-center justify-center mb-4">
                    <svg className="w-10 h-10 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                    </svg>
                  </div>
                </div>
                <h3 className="text-lg font-bold text-slate-800 mb-1">Chagua Ujumbe</h3>
                <p className="text-sm text-slate-500 max-w-xs">
                  Bonyeza ujumbe wowote kushoto ili kuusoma hapa.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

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
              <h3 className="text-lg font-bold text-slate-800 mb-1">Futa Ujumbe?</h3>
              <p className="text-sm text-slate-500 mb-6">
                Ujumbe huu utaondolewa kabisa kwenye mfumo.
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
