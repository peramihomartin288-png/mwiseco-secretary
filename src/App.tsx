import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useEffect } from 'react'
import { useAuth } from './hooks/useAuth'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import AnnouncementsList from './pages/announcements/AnnouncementsList'
import EventsList from './pages/events/EventsList'
import LibraryList from './pages/library/LibraryList'
import MessagesList from './pages/messages/MessagesList'
import SettingsForm from './pages/settings/SettingsForm'
import ResultsList from './pages/results/ResultsList'
import ViewResultDetails from './pages/results/ViewResultDetails'
import UploadResults from './pages/results/UploadResults'
import ProfilesList from './pages/profiles/ProfilesList'
import ExamCentresList from './pages/exam_centres/ExamCentresList'
import ReportsPage from './pages/reports/ReportsPage'
import ReportListPage from './pages/reports/ReportListPage'
import BackupPage from './pages/BackupPage'

export default function App() {
  const { isLoggedIn, loading } = useAuth()

  useEffect(() => {
    const applyTimeTheme = () => {
      const hour = new Date().getHours()
      document.documentElement.classList.toggle('dark', hour >= 18 || hour < 6)
      document.documentElement.style.colorScheme = hour >= 18 || hour < 6 ? 'dark' : 'light'
    }
    applyTimeTheme()
    const interval = window.setInterval(applyTimeTheme, 60 * 1000)
    return () => window.clearInterval(interval)
  }, [])

  if (loading) return (
    <main className="min-h-screen relative overflow-hidden bg-slate-950 flex items-center justify-center p-5">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(45,212,191,0.18),_transparent_45%),radial-gradient(ellipse_at_bottom_right,_rgba(99,102,241,0.2),_transparent_45%)]" />
      <section aria-label="Loading" aria-busy="true" className="relative w-full max-w-5xl rounded-[2rem] border border-white/15 bg-white/[0.08] p-5 shadow-2xl shadow-black/30 backdrop-blur-2xl sm:p-8">
        <div className="flex items-center gap-4 border-b border-white/10 pb-6">
          <div className="h-12 w-12 shrink-0 animate-pulse rounded-2xl bg-white/20" />
          <div className="flex-1 space-y-2"><div className="h-4 w-40 max-w-full animate-pulse rounded-full bg-white/20" /><div className="h-3 w-28 max-w-full animate-pulse rounded-full bg-white/10" /></div>
          <div className="hidden h-9 w-24 animate-pulse rounded-xl bg-white/10 sm:block" />
        </div>
        <div className="grid grid-cols-1 gap-5 pt-6 md:grid-cols-[220px_1fr]">
          <aside className="hidden space-y-3 md:block"><div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-white/[0.07]" />{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-white/[0.08]" />)}</aside>
          <div className="space-y-5"><div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-white/[0.09]" /><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl border border-white/10 bg-white/[0.08]" />)}</div><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-36 animate-pulse rounded-2xl border border-white/10 bg-white/[0.07]" />)}</div></div>
        </div>
      </section>
    </main>
  )

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={isLoggedIn ? <Navigate to="/dashboard" /> : <Login />} />
        <Route path="/dashboard" element={isLoggedIn ? <Dashboard /> : <Navigate to="/login" />} />
        <Route path="/dashboard/announcements" element={isLoggedIn ? <AnnouncementsList /> : <Navigate to="/login" />} />
        <Route path="/dashboard/events" element={isLoggedIn ? <EventsList /> : <Navigate to="/login" />} />
        <Route path="/dashboard/library" element={isLoggedIn ? <LibraryList /> : <Navigate to="/login" />} />
        <Route path="/dashboard/messages" element={isLoggedIn ? <MessagesList /> : <Navigate to="/login" />} />
        <Route path="/dashboard/settings" element={isLoggedIn ? <SettingsForm /> : <Navigate to="/login" />} />
        <Route path="/dashboard/backup" element={isLoggedIn ? <BackupPage /> : <Navigate to="/login" />} />
        <Route path="/dashboard/profiles" element={isLoggedIn ? <ProfilesList /> : <Navigate to="/login" />} />
        <Route path="/dashboard/exam-centres" element={isLoggedIn ? <ExamCentresList /> : <Navigate to="/login" />} />
        
        <Route path="/dashboard/results" element={isLoggedIn ? <ResultsList /> : <Navigate to="/login" />} />
        <Route path="/dashboard/reports" element={isLoggedIn ? <ReportsPage /> : <Navigate to="/login" />} />
        <Route path="/dashboard/reports/list" element={isLoggedIn ? <ReportListPage /> : <Navigate to="/login" />} />
        <Route path="/dashboard/results/upload" element={isLoggedIn ? <UploadResults /> : <Navigate to="/login" />} />
        <Route path="/dashboard/results/view/:schoolNumber/:examType/:year" element={isLoggedIn ? <ViewResultDetails /> : <Navigate to="/login" />} />
        
        <Route path="*" element={<Navigate to={isLoggedIn ? "/dashboard" : "/login"} />} />
      </Routes>
    </BrowserRouter>
  )
}
