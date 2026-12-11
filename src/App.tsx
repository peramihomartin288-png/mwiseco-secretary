import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './hooks/useAuth'

const Login = lazy(() => import('./pages/Login'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const PaymentsPage = lazy(() => import('./pages/Payments'))
const PeramihoAssistance = lazy(() => import('./pages/PeramihoAssistance'))
const AnnouncementsList = lazy(() => import('./pages/announcements/AnnouncementsList'))
const EventsList = lazy(() => import('./pages/events/EventsList'))
const LibraryList = lazy(() => import('./pages/library/LibraryList'))
const MessagesList = lazy(() => import('./pages/messages/MessagesList'))
const StaffCommunication = lazy(() => import('./pages/StaffCommunication'))
const StudentsManagement = lazy(() => import('./pages/StudentsManagement'))
const TeacherAssignments = lazy(() => import('./pages/TeacherAssignments'))
const TimetableManagement = lazy(() => import('./pages/TimetableManagement'))
const ResultsRequests = lazy(() => import('./pages/ResultsRequests'))
const AcademicAnalytics = lazy(() => import('./pages/AcademicAnalytics'))
const ExaminationManagement = lazy(() => import('./pages/ExaminationManagement'))
const TeacherPerformance = lazy(() => import('./pages/TeacherPerformance'))
const SettingsForm = lazy(() => import('./pages/settings/SettingsForm'))
const ResultsList = lazy(() => import('./pages/results/ResultsList'))
const ViewResultDetails = lazy(() => import('./pages/results/ViewResultDetails'))
const UploadResults = lazy(() => import('./pages/results/UploadResults'))
const ProfilesList = lazy(() => import('./pages/profiles/ProfilesList'))
const ExamCentresList = lazy(() => import('./pages/exam_centres/ExamCentresList'))
const ReportsPage = lazy(() => import('./pages/reports/ReportsPage'))
const ReportExportPage = lazy(() => import('./pages/reports/ReportExportPage'))
const ReportListPage = lazy(() => import('./pages/reports/ReportListPage'))
const BackupPage = lazy(() => import('./pages/BackupPage'))

function PageLoading() {
  return (
    <main className="min-h-screen bg-slate-50 p-5" aria-live="polite" aria-busy="true">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="h-14 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-2xl bg-white shadow-sm" />
          ))}
        </div>
      </div>
    </main>
  )
}

export default function App() {
  const { isLoggedIn, hasActiveSubscription, loading } = useAuth()
  const canUseDashboard = isLoggedIn && hasActiveSubscription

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
          <div className="space-y-5"><div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-white/[0.09]" /><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-xl border border-white/10 bg-white/[0.08]" />)}</div><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-36 animate-pulse rounded-2xl border border-white/10 bg-white/[0.07]" />)}</div></div>
        </div>
      </section>
    </main>
  )

  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/login" element={canUseDashboard ? <Navigate to={canUseDashboard ? "/dashboard" : "/dashboard/payments"} replace /> : <Login />} />
          <Route path="/dashboard" element={canUseDashboard ? <Dashboard /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/payments" element={canUseDashboard ? <PaymentsPage /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/peramiho-assistance" element={canUseDashboard ? <PeramihoAssistance /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/announcements" element={canUseDashboard ? <AnnouncementsList /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/events" element={canUseDashboard ? <EventsList /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/library" element={canUseDashboard ? <LibraryList /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/messages" element={canUseDashboard ? <MessagesList /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/staff-communication" element={canUseDashboard ? <StaffCommunication /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/students" element={canUseDashboard ? <StudentsManagement /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/teacher-assignments" element={canUseDashboard ? <TeacherAssignments /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/timetable" element={canUseDashboard ? <TimetableManagement /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/results-requests" element={canUseDashboard ? <ResultsRequests /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/examinations" element={canUseDashboard ? <ExaminationManagement /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/academic-analytics" element={canUseDashboard ? <AcademicAnalytics /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/teacher-performance" element={canUseDashboard ? <TeacherPerformance /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/settings" element={canUseDashboard ? <SettingsForm /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/backup" element={canUseDashboard ? <BackupPage /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/profiles" element={canUseDashboard ? <ProfilesList /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/exam-centres" element={canUseDashboard ? <ExamCentresList /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/results" element={canUseDashboard ? <ResultsList /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/reports" element={canUseDashboard ? <ReportsPage /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/reports/export" element={canUseDashboard ? <ReportExportPage /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/reports/list" element={canUseDashboard ? <ReportListPage /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/results/upload" element={canUseDashboard ? <UploadResults /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="/dashboard/results/view/:schoolNumber/:examType/:year/:form?" element={canUseDashboard ? <ViewResultDetails /> : <Navigate to={isLoggedIn ? "/dashboard/payments" : "/login"} replace />} />
          <Route path="*" element={<Navigate to={!isLoggedIn ? "/login" : canUseDashboard ? "/dashboard" : "/dashboard/payments"} replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
