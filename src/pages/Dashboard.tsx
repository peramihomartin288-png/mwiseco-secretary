/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function DownloadAppButton() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [isInstalled, setIsInstalled] = useState(false)
  const [showGuide, setShowGuide] = useState(false)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    const previouslyInstalled = localStorage.getItem('mwiseco-pwa-installed') === '1'
    setIsInstalled(standalone || previouslyInstalled)

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }

    const handleInstalled = () => {
      localStorage.setItem('mwiseco-pwa-installed', '1')
      setIsInstalled(true)
      setInstallPrompt(null)
      setShowGuide(false)
    }

    const displayMode = window.matchMedia('(display-mode: standalone)')
    const handleDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) setIsInstalled(true)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)
    displayMode.addEventListener?.('change', handleDisplayModeChange)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
      displayMode.removeEventListener?.('change', handleDisplayModeChange)
    }
  }, [])

  const handleInstall = async () => {
    if (!installPrompt) {
      setShowGuide((visible) => !visible)
      return
    }

    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') {
      localStorage.setItem('mwiseco-pwa-installed', '1')
      setIsInstalled(true)
    }
    setInstallPrompt(null)
  }

  if (isInstalled) return null

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleInstall}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-emerald-900/20 transition-all hover:-translate-y-0.5 hover:from-emerald-600 hover:to-teal-600 focus:outline-none focus:ring-4 focus:ring-emerald-300"
        aria-label="Download App"
      >
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 3v12m0 0l-4-4m4 4l4-4M5 17v2a2 2 0 002 2h10a2 2 0 002-2v-2" />
        </svg>
        Download App
      </button>
      {showGuide && (
        <div className="max-w-sm rounded-xl border border-white/20 bg-slate-950/40 p-3 text-xs leading-relaxed text-white">
          <p className="font-bold">Jinsi ya kusakinisha MWISECO Secretary</p>
          <p className="mt-1">Fungua menyu ya kivinjari (⋮ au Share), kisha chagua “Install app” au “Add to Home Screen”. Baada ya kusakinisha, fungua app kupitia alama yake kwenye simu.</p>
          <button type="button" onClick={() => setShowGuide(false)} className="mt-2 font-bold text-emerald-200 underline">Funga maelekezo</button>
        </div>
      )}
    </div>
  )
}

const StatCard = ({
  to,
  label,
  value,
  loading,
  accent,
  icon,
}: {
  to: string
  label: string
  value: number
  loading: boolean
  accent: 'blue' | 'red' | 'indigo' | 'emerald'
  icon: React.ReactNode
}) => {
  const accents = {
    blue: {
      ring: 'hover:ring-blue-200',
      iconBg: 'bg-blue-50 text-blue-600 border-blue-100',
      glow: 'from-blue-100/50 to-cyan-100/30',
      value: 'text-blue-900',
      bar: 'from-blue-500 to-cyan-500',
      text: 'text-blue-600'
    },
    red: {
      ring: 'hover:ring-red-200',
      iconBg: 'bg-red-50 text-red-600 border-red-100',
      glow: 'from-red-100/50 to-orange-100/30',
      value: 'text-red-600',
      bar: 'from-red-500 to-orange-500',
      text: 'text-red-600'
    },
    indigo: {
      ring: 'hover:ring-indigo-200',
      iconBg: 'bg-indigo-50 text-indigo-600 border-indigo-100',
      glow: 'from-indigo-100/50 to-purple-100/30',
      value: 'text-indigo-900',
      bar: 'from-indigo-500 to-purple-500',
      text: 'text-indigo-600'
    },
    emerald: {
      ring: 'hover:ring-emerald-200',
      iconBg: 'bg-emerald-50 text-emerald-600 border-emerald-100',
      glow: 'from-emerald-100/50 to-teal-100/30',
      value: 'text-emerald-900',
      bar: 'from-emerald-500 to-teal-500',
      text: 'text-emerald-600'
    }
  }
  const a = accents[accent]

  return (
    <Link
      to={to}
      className={`group relative bg-white rounded-2xl p-5 border border-gray-100 ring-1 ring-transparent ${a.ring} hover:shadow-xl hover:shadow-gray-200/50 transition-all duration-300 hover:-translate-y-1 overflow-hidden`}
    >
      <div className={`absolute -top-16 -right-16 w-40 h-40 bg-gradient-to-br ${a.glow} rounded-full blur-2xl opacity-60 group-hover:opacity-100 transition-opacity`}></div>
      <div className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${a.bar} opacity-80 group-hover:opacity-100`}></div>

      <div className="relative flex justify-between items-start">
        <div className="flex-1">
          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5">{label}</p>
          <div className="flex items-baseline gap-1.5">
            <h2 className={`text-3xl font-extrabold ${a.value} tracking-tight`}>
              {loading ? <span className="inline-block w-10 h-8 bg-gray-200 rounded animate-pulse"></span> : value}
            </h2>
          </div>
        </div>
        <div className={`p-2.5 rounded-xl border ${a.iconBg} transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3`}>
          {icon}
        </div>
      </div>

      <div className={`relative mt-4 flex items-center gap-1 text-[10px] font-semibold text-gray-400 group-hover:${a.text} transition-colors`}>
        <span>Fungua ukurasa</span>
        <svg className="w-3 h-3 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 7l5 5m0 0l-5 5m5-5H6" />
        </svg>
      </div>
    </Link>
  )
}

export default function Dashboard() {
  const [stats, setStats] = useState({ announcements: 0, messages: 0, results: 0, events: 0 })
  const [recentAnnouncements, setRecentAnnouncements] = useState<any[]>([])
  const [upcomingEvents, setUpcomingEvents] = useState<any[]>([])
  const [latestCentre, setLatestCentre] = useState<any>(null)

  const [loading, setLoading] = useState(true)
  const [greeting, setGreeting] = useState('Habari')

  useEffect(() => {
    // 1. Set Greeting
    const hour = new Date().getHours()
    if (hour < 12) setGreeting('Habari za Asubuhi')
    else if (hour < 16) setGreeting('Habari za Mchana')
    else if (hour < 19) setGreeting('Habari za Jioni')
    else setGreeting('Habari za Usiku')

    // 2. Fetch Dashboard Data
    const fetchDashboardData = async () => {
      try {
        const today = new Date().toISOString().split('T')[0]

        const [
          annRes,
          msgRes,
          resRes,
          evtRes,
          recentAnnRes,
          upcomingEvtRes,
          centreRes
        ] = await Promise.all([
          supabase.from('announcements').select('*', { count: 'exact', head: true }),
          supabase.from('messages').select('*', { count: 'exact', head: true }).eq('is_read', false),
          supabase.from('results_necta').select('*', { count: 'exact', head: true }),
          supabase.from('events').select('*', { count: 'exact', head: true }),
          supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(2),
          supabase.from('events').select('*').gte('event_date', today).order('event_date', { ascending: true }).limit(3),
          supabase.from('exam_centres').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle()
        ])

        setStats({
          announcements: annRes.count || 0,
          messages: msgRes.count || 0,
          results: resRes.count || 0,
          events: evtRes.count || 0
        })

        if (recentAnnRes.data) setRecentAnnouncements(recentAnnRes.data)
        if (upcomingEvtRes.data) setUpcomingEvents(upcomingEvtRes.data)
        if (centreRes.data) setLatestCentre(centreRes.data)

      } catch (error) {
        console.error("Kosa la kuvuta takwimu:", error)
      } finally {
        setLoading(false)
      }
    }

    fetchDashboardData()
  }, [])

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto space-y-6 animate-fade-in p-4 sm:p-0">

        {/* Header Banner */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-800 via-blue-700 to-indigo-800 p-6 sm:p-8 shadow-lg shadow-blue-900/20">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-cyan-400/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-10 w-56 h-56 bg-blue-400/20 rounded-full blur-3xl"></div>

          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-[10px] font-bold text-emerald-300 uppercase tracking-wider backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Mfumo Hai
                </span>
              </div>

              <div className="mb-4">
                <Link to="/dashboard/reports" className="inline-flex items-center gap-2 px-5 py-2.5 bg-white text-blue-900 font-bold text-sm rounded-xl shadow-md hover:bg-blue-50 transition">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
                  Tengeneza Ripoti
                </Link>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {greeting}, Secretary 👋
              </h1>
              <p className="text-blue-100/80 text-sm mt-1.5 font-medium">
                Muhtasari wa taarifa zilizopo kwenye mfumo wa shule.
              </p>
            </div>

            <div className="flex flex-col items-start gap-3 self-start sm:items-end sm:self-auto">
              <DownloadAppButton />
              <Link
                to="/dashboard/announcements"
                className="group relative inline-flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-blue-900 bg-white hover:bg-blue-50 transition-all duration-300 shadow-md hover:shadow-lg hover:-translate-y-0.5"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
                </svg>
                <span className="text-sm">Tangazo Jipya</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Takwimu za Mfumo */}
        <div>
          <div className="flex items-center justify-between mb-4 px-1">
            <h2 className="text-xs font-bold text-gray-500 uppercase tracking-widest">
              Takwimu za Mfumo
            </h2>
            <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-widest flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span>
              {loading ? 'Inapakia...' : 'Imesasishwa sasa hivi'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              to="/dashboard/announcements"
              label="Matangazo"
              value={stats.announcements}
              loading={loading}
              accent="blue"
              icon={
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683  a4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
                </svg>
              }
            />
            <StatCard
              to="/dashboard/messages"
              label="Ujumbe Mpya"
              value={stats.messages}
              loading={loading}
              accent="red"
              icon={
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                </svg>
              }
            />
            <StatCard
              to="/dashboard/results"
              label="Rekodi za Matokeo"
              value={stats.results}
              loading={loading}
              accent="indigo"
              icon={
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 14l9-5-9-5-9 5 9 5z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" />
                </svg>
              }
            />
            <StatCard
              to="/dashboard/events"
              label="Matukio"
              value={stats.events}
              loading={loading}
              accent="emerald"
              icon={
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              }
            />
          </div>
        </div>

        {/* SEHEMU MPYA: Recent Announcements, Upcoming Events & Latest Results */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

          {/* Matangazo ya Hivi Punde */}
          <div className="relative bg-white rounded-2xl border border-slate-100 shadow-sm p-5 overflow-hidden flex flex-col">
            <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-500 to-cyan-400"></div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683a4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" /></svg>
                </div>
                Matangazo ya Hivi Punde
              </h3>
              <Link to="/dashboard/announcements" className="text-[10px] font-semibold text-blue-600 hover:text-blue-800">Ona Zote →</Link>
            </div>

            <div className="flex-1 space-y-3">
              {loading ? (
                [1, 2].map(i => <div key={i} className="h-16 bg-slate-50 rounded-xl animate-pulse"></div>)
              ) : recentAnnouncements.length > 0 ? (
                recentAnnouncements.map((a) => (
                  <div key={a.id} className="p-3.5 bg-slate-50 hover:bg-blue-50/50 rounded-xl border border-slate-100 hover:border-blue-200 transition-colors group cursor-pointer">
                    <p className="text-sm font-bold text-slate-800 truncate group-hover:text-blue-900">{a.title}</p>
                    <p className="text-xs text-slate-500 line-clamp-1 mt-1">{a.content}</p>
                  </div>
                ))
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-400 py-4">
                  Hakuna matangazo mapya.
                </div>
              )}
            </div>
          </div>

          {/* Matukio Yajayo */}
          <div className="relative bg-white rounded-2xl border border-slate-100 shadow-sm p-5 overflow-hidden flex flex-col">
            <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-emerald-500 to-teal-400"></div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                </div>
                Matukio Yajayo
              </h3>
              <Link to="/dashboard/events" className="text-[10px] font-semibold text-emerald-600 hover:text-emerald-800">Ona Yote →</Link>
            </div>

            <div className="flex-1 space-y-3">
              {loading ? (
                [1, 2, 3].map(i => <div key={i} className="h-14 bg-slate-50 rounded-xl animate-pulse"></div>)
              ) : upcomingEvents.length > 0 ? (
                upcomingEvents.map((e) => (
                  <div key={e.id} className="flex items-center gap-3 p-2 hover:bg-slate-50 rounded-xl transition-colors">
                    <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex flex-col items-center justify-center font-bold flex-shrink-0">
                      <span className="text-[9px] uppercase tracking-wider">{new Date(e.event_date).toLocaleString('sw-TZ', { month: 'short' })}</span>
                      <span className="text-sm leading-none mt-0.5">{new Date(e.event_date).getDate()}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-800 truncate">{e.title}</p>
                      <p className="text-[10px] text-slate-500 font-medium">{new Date(e.event_date).toLocaleDateString('sw-TZ', { weekday: 'long', year: 'numeric' })}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-400 py-4">
                  Hakuna matukio yajayo.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Matokeo ya Mwisho Kupakiwa */}
        {!loading && latestCentre && (
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-900 to-purple-900 p-5 sm:p-6 shadow-lg shadow-indigo-900/20 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full blur-2xl pointer-events-none"></div>

            <div className="flex items-center gap-4 w-full sm:w-auto">
              <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center backdrop-blur text-white flex-shrink-0">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-widest text-indigo-300 font-bold mb-0.5">Matokeo ya Mwisho Kupakiwa</p>
                <h3 className="font-bold text-lg text-white truncate">{latestCentre.school_number} <span className="text-indigo-300/50">•</span> {latestCentre.exam_type}</h3>
                <p className="text-xs text-indigo-200 mt-0.5">Mwaka: {latestCentre.year} | Kituo: {latestCentre.region || 'Haipo'}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 border-white/10 pt-3 sm:pt-0">
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-widest text-indigo-300 font-bold mb-0.5">GPA ya Shule</p>
                <p className="text-3xl font-black text-emerald-400">{latestCentre.centre_gpa || '0.0'}</p>
              </div>
              <Link to={`/dashboard/results/view/${latestCentre.school_number}/${latestCentre.exam_type}/${latestCentre.year}`} className="px-4 py-2 bg-white text-indigo-900 text-xs font-bold rounded-xl hover:bg-indigo-50 transition">
                Fungua
              </Link>
            </div>
          </div>
        )}

        {/* Vitendo vya Haraka */}
        <div className="relative rounded-2xl bg-white border border-gray-100 shadow-sm p-6 sm:p-8 overflow-hidden mt-6">
          <div className="absolute -top-20 -right-20 w-48 h-48 bg-cyan-50 rounded-full blur-3xl"></div>

          <div className="relative">
            <div className="flex items-center gap-2.5 mb-1.5">
              <div className="p-1.5 rounded-lg bg-yellow-50 border border-yellow-200">
                <svg className="w-4 h-4 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-gray-800">Vitendo vya Haraka</h3>
            </div>
            <p className="text-xs text-gray-500 mb-5 ml-10">Anzisha kazi za kawaida kwa mbofyo mmoja.</p>

            <div className="flex flex-wrap gap-3">
              <Link to="/dashboard/announcements" className="group relative inline-flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-white overflow-hidden shadow-md hover:shadow-lg transition-all duration-300 hover:-translate-y-0.5">
                <div className="absolute inset-0 bg-gradient-to-r from-blue-700 via-blue-600 to-cyan-600 transition-all duration-500"></div>
                <span className="relative flex items-center gap-2 text-sm">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" /></svg>
                  Weka Tangazo
                </span>
              </Link>
              <Link to="/dashboard/events" className="group inline-flex items-center gap-2 px-5 py-3 rounded-xl font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 transition-all duration-300 text-sm shadow-sm">
                <svg className="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 002-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                Weka Tukio
              </Link>
              <Link to="/dashboard/library" className="group inline-flex items-center gap-2 px-5 py-3 rounded-xl font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 transition-all duration-300 text-sm shadow-sm">
                <svg className="w-4 h-4 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332-.477 4.5-1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
                Pandisha Kitabu
              </Link>
            </div>
          </div>
        </div>

      </div>

      <style>{`
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in { animation: fade-in 0.6s cubic-bezier(0.16, 1, 0.3, 1); }
      `}</style>
    </AppLayout>
  )
}