import { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'

const Icons = {
  dashboard: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>),
  announcements: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" /></svg>),
  events: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>),
  library: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>),
  messages: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>),
  results: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 14l9-5-9-5-9 5 9 5z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" /></svg>),
  reports: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 19V5m0 14h17M8 15v-4m4 4V7m4 8v-6m4 6V9" /></svg>),
  profiles: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>),
  settings: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>),
  logout: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>),
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { signOut, hasActiveSubscription } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const email = localStorage.getItem('mwiseco_email')
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    'Menyu Kuu': true,
    'Walimu na Uingizaji wa Matokeo': true,
    'Usimamizi': true,
  })

  const handleLogout = () => {
    signOut(); window.location.href = '/login'
    navigate('/login')
  }

  const menuGroups = [
    {
      label: 'Menyu Kuu',
      items: [
        { name: 'Dashibodi', path: '/dashboard', icon: Icons.dashboard },
        { name: 'Peramiho Assistance', path: '/dashboard/peramiho-assistance', icon: Icons.messages },
        { name: 'Matangazo', path: '/dashboard/announcements', icon: Icons.announcements },
        { name: 'Matukio', path: '/dashboard/events', icon: Icons.events },
        { name: 'Maktaba', path: '/dashboard/library', icon: Icons.library },
        { name: 'Ujumbe wa Wageni', path: '/dashboard/messages', icon: Icons.messages },
        { name: 'Mawasiliano ya Walimu', path: '/dashboard/staff-communication', icon: Icons.messages },
      ]
    },
    {
      label: 'Walimu na Uingizaji wa Matokeo',
      items: [
        { name: 'Simamia Walimu', path: '/dashboard/profiles', icon: Icons.profiles },
        { name: 'Panga Walimu na Vidato', path: '/dashboard/teacher-assignments', icon: Icons.profiles },
        { name: 'Ratiba za Masomo', path: '/dashboard/timetable', icon: Icons.events },
        { name: 'Tuma Maombi ya Matokeo', path: '/dashboard/results-requests', icon: Icons.results },
        { name: 'Maendeleo ya Upakiaji wa Matokeo', path: '/dashboard/examinations', icon: Icons.results },
        { name: 'Teacher Performance', path: '/dashboard/teacher-performance', icon: Icons.profiles },
      ]
    },
    {
      label: 'Usimamizi',
      items: [
        { name: 'Malipo na Subscription', path: '/dashboard/payments', icon: Icons.results },
        { name: 'Matokeo', path: '/dashboard/results', icon: Icons.results },
        { name: 'Vituo vya Mitihani', path: '/dashboard/exam-centres', icon: Icons.results },
        { name: 'Academic Analytics', path: '/dashboard/academic-analytics', icon: Icons.reports },
        { name: 'Ripoti', path: '/dashboard/reports', icon: Icons.reports },
        { name: 'Wanafunzi', path: '/dashboard/students', icon: Icons.profiles },
        { name: 'Mipangilio', path: '/dashboard/settings', icon: Icons.settings },
        { name: 'Backup na Storage', path: '/dashboard/backup', icon: Icons.settings },
      ]
    }
  ]

  const allItems = menuGroups.flatMap(g => g.items)

  const getPageTitle = () => {
    if (location.pathname.includes('/dashboard/results/view/')) return 'Matokeo ya Mwanafunzi'
    if (location.pathname === '/dashboard/reports') return 'Ripoti za Matokeo'
    if (location.pathname === '/dashboard/academic-analytics') return 'Academic Analytics'
    if (location.pathname === '/dashboard/examinations') return 'Maendeleo ya Upakiaji wa Matokeo'
    if (location.pathname === '/dashboard/teacher-performance') return 'Teacher Performance'
    if (location.pathname === '/dashboard/backup') return 'Backup na Storage'
    const current = allItems.find(item => location.pathname === item.path || (item.path !== '/dashboard' && location.pathname.startsWith(`${item.path}/`)))
    return current?.name || 'Dashibodi'
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-gradient-to-b from-slate-900 via-blue-950 to-slate-950 text-white relative overflow-hidden">
      <div className="absolute -top-20 -right-20 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute -bottom-20 -left-20 w-48 h-48 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="relative p-5 flex items-center gap-3 border-b border-white/10">
        <div className="relative">
          <div className="absolute inset-0 bg-blue-400/30 rounded-full blur-lg"></div>
          <img src="/logo.png" alt="Logo" className="relative w-11 h-11 object-contain drop-shadow-[0_0_12px_rgba(59,130,246,0.6)]" />
        </div>
        <div className="min-w-0">
          <h1 className="font-bold text-base leading-tight bg-gradient-to-r from-white via-blue-100 to-cyan-200 bg-clip-text text-transparent">MWISECO</h1>
          <p className="text-[10px] text-blue-300/80 uppercase tracking-widest font-semibold">Secretary Panel</p>
        </div>
      </div>
      <nav aria-label="Menyu ya mfumo" className="flex-1 overflow-y-auto py-3 px-2.5 sm:px-3">
        {menuGroups.map((group, groupIndex) => {
          const isExpanded = expandedGroups[group.label] ?? true
          const groupId = `menu-group-${groupIndex}`
          return (
            <section key={group.label} className="mb-3">
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={groupId}
                onClick={() => setExpandedGroups(current => ({ ...current, [group.label]: !isExpanded }))}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-blue-300/65 transition-colors hover:bg-white/5 hover:text-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <span>{group.label}</span>
                <svg className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <div id={groupId} hidden={!isExpanded} className="mt-1 space-y-1">
                {group.items.map((item) => {
                  const isActive = location.pathname === item.path || (item.path !== '/dashboard' && location.pathname.startsWith(`${item.path}/`))
                  const isAlwaysAvailable = item.path === '/dashboard' || item.path === '/dashboard/payments'
                  const isLocked = !hasActiveSubscription && !isAlwaysAvailable
                  const itemClass = `group relative flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${isLocked ? 'cursor-not-allowed text-blue-200/35 opacity-60' : isActive ? 'bg-blue-500/20 text-white ring-1 ring-inset ring-blue-400/30 shadow-sm shadow-blue-950/30' : 'text-blue-100/75 hover:bg-white/[0.07] hover:text-white'}`
                  const itemContent = (
                    <>
                      {isActive && !isLocked && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-cyan-300" />}
                      <span className={`shrink-0 transition-colors ${isLocked ? 'text-blue-300/30' : isActive ? 'text-cyan-200' : 'text-blue-300/70 group-hover:text-cyan-200'}`}>{item.icon}</span>
                      <span className="min-w-0 flex-1 leading-5">{item.name}</span>
                      {isLocked ? (
                        <span className="flex shrink-0 items-center gap-1 text-[9px] font-semibold text-amber-200/70" aria-label="Imefungwa">
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" strokeWidth="2"/><path d="M8 10V7a4 4 0 118 0v3" strokeWidth="2" strokeLinecap="round"/></svg>
                          <span>Imefungwa</span>
                        </span>
                      ) : isActive && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300" />}
                    </>
                  )
                  return isLocked ? (
                    <div key={item.path} aria-disabled="true" title="Lipa kifurushi ili kufungua menyu hii" className={itemClass}>
                      {itemContent}
                    </div>
                  ) : (
                    <Link key={item.path} to={item.path} onClick={() => setIsSidebarOpen(false)} aria-current={isActive ? 'page' : undefined} className={itemClass}>
                      {itemContent}
                    </Link>
                  )
                })}
              </div>
            </section>
          )
        })}
      </nav>
      <div className="relative p-3 border-t border-white/10 space-y-3">
        <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 border border-white/10">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center text-white font-bold text-sm shadow-lg shadow-blue-900/50 flex-shrink-0">S</div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">Secretary</p>
            <p className="text-[10px] text-blue-300/70 truncate">{email || 'secretary@mwiseco.tz'}</p>
          </div>
        </div>
        <button onClick={handleLogout} className="group w-full flex items-center justify-center gap-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 hover:border-red-500/50 text-red-300 hover:text-red-200 py-2.5 rounded-xl text-sm font-medium transition-all duration-200">
          <span className="group-hover:rotate-12 transition-transform">{Icons.logout}</span>
          Toka Mfumo
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      <aside className="w-64 hidden md:block shadow-xl shadow-slate-900/10">{sidebarContent}</aside>
      {isSidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm animate-fade-in" onClick={() => setIsSidebarOpen(false)}></div>
          <div className="relative w-72 h-full animate-slide-in shadow-2xl">
            <button type="button" aria-label="Funga menyu" onClick={() => setIsSidebarOpen(false)} className="absolute top-4 right-4 z-10 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"><svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" strokeWidth="2" strokeLinecap="round"/></svg></button>
            {sidebarContent}
          </div>
        </div>
      )}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Fungua menyu" aria-expanded={isSidebarOpen} onClick={() => setIsSidebarOpen(true)} className="md:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">{Icons.dashboard}</button>
            <div>
              <h2 className="text-lg font-semibold text-slate-800">{getPageTitle()}</h2>
              <p className="text-xs text-slate-500 hidden sm:block">Mwisho wa Shamba Secondary School</p>
            </div>
          </div>
          <div className="text-xs text-slate-500 hidden sm:block">{email}</div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>
      </div>
    </div>
  )
}
