import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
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

  if (loading) return <div className="min-h-screen flex items-center justify-center">Inapakia...</div>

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
