import { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'

const Icons = {
  dashboard: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
    </svg>
  ),
  announcements: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
    </svg>
  ),
  events: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  ),
  library: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    </svg>
  ),
  messages: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
    </svg>
  ),
  results: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 14l9-5-9-5-9 5 9 5z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" />
    </svg>
  ),
  reports: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 19V5m0 14h17M8 15v-4m4 4V7m4 8v-6m4 6V9" />
    </svg>
  ),
  profiles: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
    </svg>
  ),
  settings: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  ),
  logout: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
    </svg>
  ),
  menu: (
    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  ),
  close: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
    </svg>
  ),
  bell: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
    </svg>
  )
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const email = localStorage.getItem('mwiseco_email')
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  const handleLogout = () => {
    signOut(); window.location.href = '/login'
    navigate('/login')
  }

  // Menu zenye vikundi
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
        { name: 'Matokeo', path: '/dashboard/results', icon: Icons.results },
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
    // Handle nested routes
    if (location.pathname.includes('/dashboard/results/view/')) return 'Matokeo ya Mwanafunzi'
    if (location.pathname === '/dashboard/reports') return 'Ripoti za Matokeo'
    if (location.pathname === '/dashboard/academic-analytics') return 'Academic Analytics'
    if (location.pathname === '/dashboard/examinations') return 'Maendeleo ya Upakiaji wa Matokeo'
    if (location.pathname === '/dashboard/teacher-performance') return 'Teacher Performance'
    if (location.pathname === '/dashboard/backup') return 'Backup na Storage'
    const current = allItems.find(item => item.path === location.pathname)
    return current?.name || 'Dashibodi'
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-gradient-to-b from-slate-900 via-blue-950 to-slate-950 text-white relative overflow-hidden">
      {/* Mapambo ya Nyuma */}
      <div className="absolute -top-20 -right-20 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute -bottom-20 -left-20 w-48 h-48 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>

      {/* Logo Header */}
      <div className="relative p-5 flex items-center gap-3 border-b border-white/10">
        <div className="relative">
          <div className="absolute inset-0 bg-blue-400/30 rounded-full blur-lg"></div>
          <img
            src="/logo.png"
            alt="Logo"
            className="relative w-11 h-11 object-contain drop-shadow-[0_0_12px_rgba(59,130,246,0.6)]"
          />
        </div>
        <div className="min-w-0">
          <h1 className="font-bold text-base leading-tight bg-gradient-to-r from-white via-blue-100 to-cyan-200 bg-clip-text text-transparent">
            MWISECO
          </h1>
          <p className="text-[10px] text-blue-300/80 uppercase tracking-widest font-semibold">
            Secretary Panel
          </p>
        </div>
      </div>

      {/* Menu Groups */}
      <nav className="flex-1 overflow-y-auto py-3 px-3">
        {menuGroups.map((group) => (
          <div key={group.label} className="mb-4">
            <p className="px-3 mb-2 text-[9px] uppercase tracking-widest text-blue-300/50 font-bold">
              {group.label}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const isActive = location.pathname === item.path
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setIsSidebarOpen(false)}
                    className={`group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
                      isActive
                        ? 'bg-gradient-to-r from-blue-600/90 to-blue-500/80 text-white shadow-lg shadow-blue-900/50'
                        : 'text-blue-200/80 hover:bg-white/5 hover:text-white hover:translate-x-0.5'
                    }`}
                  >
                    {isActive && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-gradient-to-b from-cyan-400 to-blue-500 rounded-r-full"></span>
                    )}
                    <span className={`transition-transform duration-200 ${isActive ? 'text-white' : 'text-blue-300/70 group-hover:text-cyan-300 group-hover:scale-110'}`}>
                      {item.icon}
                    </span>
                    <span className="flex-1">{item.name}</span>
                    {isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-pulse"></span>
                    )}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User Section */}
      <div className="relative p-3 border-t border-white/10 space-y-3">
        <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 border border-white/10">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center text-white font-bold text-sm shadow-lg shadow-blue-900/50 flex-shrink-0">
            S
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">Secretary</p>
            <p className="text-[10px] text-blue-300/70 truncate">{email || 'secretary@mwiseco.tz'}</p>
          </div>
        </div>

        <button
          onClick={handleLogout}
          className="group w-full flex items-center justify-center gap-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 hover:border-red-500/50 text-red-300 hover:text-red-200 py-2.5 rounded-xl text-sm font-medium transition-all duration-200"
        >
          <span className="group-hover:rotate-12 transition-transform">
            {Icons.logout}
          </span>
          Toka Mfumo
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      {/* Sidebar ya Desktop */}
      <aside className="w-64 hidden md:block shadow-xl shadow-slate-900/10">
        {sidebarContent}
      </aside>

      {/* Sidebar ya Simu */}
      {isSidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm animate-fade-in"
            onClick={() => setIsSidebarOpen(false)}
          ></div>
          <div className="relative w-72 h-full animate-slide-in shadow-2xl">
            <button
              onClick={() => setIsSidebarOpen(false)}
              className="absolute top-4 right-4 z-10 p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white backdrop-blur transition"
              aria-label="Funga menyu"
            >
              {Icons.close}
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Eneo la Kulia */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Navbar ya Juu */}
        <header className="bg-white/80 backdrop-blur-xl border-b border-slate-200 h-16 flex items-center justify-between px-4 md:px-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="md:hidden p-2 -ml-2 text-slate-700 hover:bg-slate-100 rounded-lg transition"
              onClick={() => setIsSidebarOpen(true)}
              aria-label="Fungua menyu"
            >
              {Icons.menu}
            </button>

            <div className="min-w-0">
              <h2 className="font-bold text-slate-800 text-base md:text-lg truncate">
                {getPageTitle()}
              </h2>
              <p className="text-[10px] md:text-xs text-slate-500 hidden sm:block">
                Mfumo wa Usimamizi · Mwisho wa Shamba
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 md:gap-3">

            <div className="hidden md:block h-8 w-px bg-slate-200"></div>

            <div className="flex items-center gap-2.5 pl-1 md:pl-3">
              <div className="hidden md:block text-right">
                <p className="text-sm font-semibold text-slate-800 leading-tight">Secretary</p>
                <p className="text-[10px] text-slate-500">Msimamizi</p>
              </div>
              <div className="relative">
                <div className="absolute inset-0 bg-gradient-to-br from-cyan-400 to-blue-600 rounded-lg blur opacity-50"></div>
                <div className="relative w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center text-white font-bold text-sm shadow-lg">
                  S
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Kurasa */}
        <main className="flex-1 overflow-y-auto p-4 md:p-8 bg-slate-50">
          {children}
        </main>
      </div>

      {/* Animations */}
      <style>{`
        @keyframes slide-in {
          from { transform: translateX(-100%); }
          to { transform: translateX(0); }
        }
        @keyframes fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .animate-slide-in { animation: slide-in 0.3s cubic-bezier(0.16, 1, 0.3, 1); }
        .animate-fade-in { animation: fade-in 0.2s ease-out; }
        
        nav::-webkit-scrollbar { width: 4px; }
        nav::-webkit-scrollbar-track { background: transparent; }
        nav::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 4px; }
        nav::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.2); }
      `}</style>
    </div>
  )
}
