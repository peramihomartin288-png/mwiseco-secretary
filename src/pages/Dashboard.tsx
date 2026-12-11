import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'
import DownloadAppButton from '../components/DownloadAppButton'
import { supabase } from '../lib/supabase'

type DashboardStats = {
  announcements: number
  messages: number
  results: number
  events: number
}

type Announcement = {
  id: string
  title: string
  content?: string | null
  created_at?: string
}

type SchoolEvent = {
  id: string
  title: string
  event_date: string
}

type ExamCentre = {
  school_number: string
  exam_type: string
  year: string | number
  region?: string | null
  centre_gpa?: number | string | null
}

const StatCard = ({
  label,
  value,
  to,
  icon,
  tone,
  loading,
}: {
  label: string
  value: number
  to: string
  icon: React.ReactNode
  tone: string
  loading: boolean
}) => (
  <Link
    to={to}
    className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-slate-300 hover:shadow-lg"
  >
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
          {loading ? <span className="inline-block h-9 w-12 animate-pulse rounded-lg bg-slate-100" /> : value.toLocaleString('sw-TZ')}
        </p>
      </div>
      <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone}`}>
        {icon}
      </span>
    </div>
    <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-slate-400">
      <span>Angalia taarifa</span>
      <span className="transition group-hover:translate-x-1 group-hover:text-slate-700">→</span>
    </div>
  </Link>
)

const SectionHeading = ({ title, subtitle, to, action }: { title: string; subtitle: string; to: string; action: string }) => (
  <div className="mb-4 flex items-end justify-between gap-3">
    <div>
      <h2 className="text-base font-bold text-slate-900">{title}</h2>
      <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
    </div>
    <Link to={to} className="shrink-0 text-xs font-semibold text-blue-700 hover:text-blue-900">{action} <span aria-hidden="true">→</span></Link>
  </div>
)

export default function Dashboard({ hasActiveSubscription }: { hasActiveSubscription: boolean }) {
  const [stats, setStats] = useState<DashboardStats>({ announcements: 0, messages: 0, results: 0, events: 0 })
  const [recentAnnouncements, setRecentAnnouncements] = useState<Announcement[]>([])
  const [upcomingEvents, setUpcomingEvents] = useState<SchoolEvent[]>([])
  const [latestCentre, setLatestCentre] = useState<ExamCentre | null>(null)
  const [loading, setLoading] = useState(true)
  const [greeting, setGreeting] = useState('Habari')
  const [todayLabel] = useState(() => new Date().toLocaleDateString('sw-TZ', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }))

  useEffect(() => {
    if (!hasActiveSubscription) {
      setLoading(false)
      return
    }
    const hour = new Date().getHours()
    setGreeting(hour < 12 ? 'Habari za Asubuhi' : hour < 16 ? 'Habari za Mchana' : hour < 19 ? 'Habari za Jioni' : 'Habari za Usiku')

    const fetchDashboardData = async () => {
      try {
        const today = new Date().toLocaleDateString('en-CA')
        const [annRes, msgRes, resRes, evtRes, recentAnnRes, upcomingEvtRes, centreRes] = await Promise.all([
          supabase.from('announcements').select('*', { count: 'exact', head: true }),
          supabase.from('messages').select('*', { count: 'exact', head: true }).eq('is_read', false),
          supabase.from('results_necta').select('*', { count: 'exact', head: true }),
          supabase.from('events').select('*', { count: 'exact', head: true }),
          supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(4),
          supabase.from('events').select('*').gte('event_date', today).order('event_date', { ascending: true }).limit(4),
          supabase.from('exam_centres').select('*').order('year', { ascending: false }).limit(1).maybeSingle(),
        ])

        setStats({
          announcements: annRes.count || 0,
          messages: msgRes.count || 0,
          results: resRes.count || 0,
          events: evtRes.count || 0,
        })
        if (recentAnnRes.data) setRecentAnnouncements(recentAnnRes.data as Announcement[])
        if (upcomingEvtRes.data) setUpcomingEvents(upcomingEvtRes.data as SchoolEvent[])
        if (centreRes.data) setLatestCentre(centreRes.data as ExamCentre)
      } catch (error) {
        console.error('Kosa la kuvuta takwimu za dashibodi:', error)
      } finally {
        setLoading(false)
      }
    }

    void fetchDashboardData()
  }, [hasActiveSubscription])

  const quickActions = [
    { title: 'Weka tangazo', detail: 'Tuma taarifa mpya kwa jamii ya shule', to: '/dashboard/announcements', icon: '＋', tone: 'bg-blue-50 text-blue-700' },
    { title: 'Panga tukio', detail: 'Ongeza tukio kwenye kalenda ya shule', to: '/dashboard/events', icon: '▦', tone: 'bg-emerald-50 text-emerald-700' },
    { title: 'Tengeneza ripoti', detail: 'Andaa na pakua ripoti za shule', to: '/dashboard/reports', icon: '▤', tone: 'bg-violet-50 text-violet-700' },
    { title: 'Simamia walimu', detail: 'Fungua orodha ya walimu na akaunti', to: '/dashboard/profiles', icon: '♙', tone: 'bg-amber-50 text-amber-700' },
    { title: 'Peramiho Assistance', detail: 'Pata msaada wa AI kuhusu Supabase na GitHub', to: '/dashboard/peramiho-assistance', icon: '✦', tone: 'bg-cyan-50 text-cyan-700' },
  ]

  if (!hasActiveSubscription) {
    return (
      <AppLayout>
        <main className="mx-auto grid min-h-[70vh] max-w-5xl place-items-center py-8">
          <section className="w-full max-w-2xl rounded-3xl border border-red-200 bg-white p-7 text-center shadow-xl sm:p-10">
            <div className="mb-3 text-5xl" aria-hidden="true">🔒</div>
            <p className="text-xs font-extrabold tracking-[.16em] text-red-600">MWISECO SECRETARY PORTAL</p>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">AKAUNTI YAKO IMEFUNGWA</h1>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-slate-600">
              Muda wa usajili umeisha au bado hujalipia kifurushi. Unaweza kufungua dashibodi hii na ukurasa wa malipo pekee mpaka malipo yatakapothibitishwa.
            </p>
            <Link to="/dashboard/payments" className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-blue-800">
              LIPIA SASA <span aria-hidden="true">→</span>
            </Link>
            <p className="mt-5 text-xs leading-5 text-slate-500">Akaunti itafunguliwa moja kwa moja baada ya uthibitisho salama wa malipo.</p>
          </section>
        </main>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-7xl space-y-7 pb-8">
        <section className="relative isolate overflow-hidden rounded-3xl bg-slate-950 px-6 py-7 text-white shadow-xl shadow-slate-900/10 sm:px-8 sm:py-9">
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_85%_15%,rgba(59,130,246,0.34),transparent_34%),radial-gradient(circle_at_10%_100%,rgba(20,184,166,0.18),transparent_36%)]" />
          <div className="absolute -right-12 -top-20 -z-10 h-64 w-64 rounded-full border border-white/10" />
          <div className="absolute -right-2 -top-10 -z-10 h-44 w-44 rounded-full border border-white/10" />
          <div className="flex flex-col justify-between gap-7 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-emerald-200">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]" />
                MFUMO UPO HEWANI
              </div>
              <p className="text-sm font-medium text-blue-200">{todayLabel}</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{greeting}, Secretary</h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">
                Karibu kwenye kituo chako cha usimamizi. Hapa unaweza kuona hali ya shughuli na taarifa muhimu za shule kwa haraka.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <DownloadAppButton />
              <Link to="/dashboard/reports" className="inline-flex items-center justify-center rounded-xl bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow-lg transition hover:bg-blue-50">
                Tengeneza ripoti <span className="ml-2">↗</span>
              </Link>
            </div>
          </div>
        </section>

        <section>
          <div className="mb-4 flex items-center justify-between px-1">
            <div>
              <h2 className="text-base font-bold text-slate-900">Muhtasari wa mfumo</h2>
              <p className="mt-1 text-xs text-slate-500">Takwimu za sasa kutoka kwenye mfumo wa shule</p>
            </div>
            <span className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-400">
              <span className={`h-2 w-2 rounded-full ${loading ? 'bg-amber-400' : 'bg-emerald-500'}`} />
              {loading ? 'Inapakia taarifa' : 'Taarifa zimepakiwa'}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Matangazo yote" value={stats.announcements} to="/dashboard/announcements" loading={loading} tone="bg-blue-50 text-blue-700" icon={<svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M4 13V8a2 2 0 012-2h2l9-3v17l-9-3H6a2 2 0 01-2-2v-2m4-7l2 10m11-9a4 4 0 010 6" /></svg>} />
            <StatCard label="Ujumbe ambao haujasomwa" value={stats.messages} to="/dashboard/messages" loading={loading} tone="bg-rose-50 text-rose-700" icon={<svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M4 5h16v12H9l-5 4V5z" /><path strokeLinecap="round" strokeLinejoin="round" d="M8 9h8M8 13h5" /></svg>} />
            <StatCard label="Rekodi za matokeo" value={stats.results} to="/dashboard/results" loading={loading} tone="bg-violet-50 text-violet-700" icon={<svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M4 19V5m0 14h16M8 15v-4m4 4V7m4 8v-6" /></svg>} />
            <StatCard label="Matukio yote" value={stats.events} to="/dashboard/events" loading={loading} tone="bg-emerald-50 text-emerald-700" icon={<svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="16" rx="2" /><path strokeLinecap="round" strokeLinejoin="round" d="M16 3v4M8 3v4M3 10h18" /></svg>} />
          </div>
        </section>

        <section>
          <SectionHeading title="Vitendo vya haraka" subtitle="Fikia kazi unazotumia mara nyingi" to="/dashboard/settings" action="Mipangilio" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {quickActions.map((item) => (
              <Link key={item.title} to={item.to} className="group flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl font-semibold ${item.tone}`}>{item.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-slate-800">{item.title}</span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500">{item.detail}</span>
                </span>
                <span className="text-slate-300 transition group-hover:translate-x-1 group-hover:text-slate-700">→</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
            <SectionHeading title="Matangazo ya hivi karibuni" subtitle="Taarifa zilizowekwa hivi karibuni" to="/dashboard/announcements" action="Ona yote" />
            <div className="divide-y divide-slate-100">
              {loading ? [1, 2, 3].map((item) => <div key={item} className="h-16 animate-pulse bg-slate-50" />) : recentAnnouncements.length ? recentAnnouncements.map((item) => (
                <div key={item.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-sm text-blue-700">✦</span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">{item.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">{item.content || 'Hakuna maelezo ya ziada.'}</p>
                  </div>
                </div>
              )) : <p className="py-8 text-center text-sm text-slate-400">Hakuna matangazo kwa sasa.</p>}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
            <SectionHeading title="Matukio yanayokuja" subtitle="Ratiba ya shughuli zijazo za shule" to="/dashboard/events" action="Ona ratiba" />
            <div className="divide-y divide-slate-100">
              {loading ? [1, 2, 3].map((item) => <div key={item} className="h-16 animate-pulse bg-slate-50" />) : upcomingEvents.length ? upcomingEvents.map((event) => {
                const date = new Date(event.event_date)
                return (
                  <div key={event.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
                      <span className="text-[9px] font-bold uppercase">{date.toLocaleDateString('sw-TZ', { month: 'short' })}</span>
                      <span className="text-lg font-bold leading-5">{date.getDate()}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">{event.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{date.toLocaleDateString('sw-TZ', { weekday: 'long', year: 'numeric' })}</p>
                    </div>
                  </div>
                )
              }) : <p className="py-8 text-center text-sm text-slate-400">Hakuna matukio yaliyopangwa kwa sasa.</p>}
            </div>
          </div>
        </section>

        {!loading && latestCentre && (
          <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-950 to-slate-900 p-5 text-white shadow-lg sm:p-6">
            <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-300">Kituo cha matokeo kilichosasishwa</p>
                <h2 className="mt-2 text-xl font-bold">{latestCentre.school_number} <span className="text-indigo-300">·</span> {latestCentre.exam_type}</h2>
                <p className="mt-1 text-sm text-slate-300">Mwaka: {latestCentre.year} <span className="mx-1 text-slate-500">|</span> Mkoa: {latestCentre.region || 'Haijaainishwa'}</p>
              </div>
              <div className="flex items-center justify-between gap-5 border-t border-white/10 pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                <div>
                  <p className="text-xs text-indigo-200">GPA ya kituo</p>
                  <p className="mt-1 text-3xl font-bold text-emerald-300">{latestCentre.centre_gpa ?? '—'}</p>
                </div>
                <Link to={`/dashboard/results/view/${latestCentre.school_number}/${latestCentre.exam_type}/${latestCentre.year}`} className="rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-indigo-950 transition hover:bg-indigo-50">Angalia matokeo ↗</Link>
              </div>
            </div>
          </section>
        )}
      </div>
    </AppLayout>
  )
}
