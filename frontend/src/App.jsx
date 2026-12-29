import { useEffect } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell.jsx'
import {
  AuthenticatedGateRoute,
  PublicOnlyRoute,
  RequireRole,
} from './components/layout/RouteGuards.jsx'
import { ActiveMeetingBar } from './components/professor/ActiveMeetingBar.jsx'
import { AdminSyncProvider } from './context/AdminSyncContext.jsx'
import { useAuth } from './context/AuthContext.jsx'
import { ProfessorSyncProvider } from './context/ProfessorSyncContext.jsx'
import { StudentSyncProvider } from './context/StudentSyncContext.jsx'
import { AdminOverridesPage } from './pages/admin/AdminOverridesPage.jsx'
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage.jsx'
import { AdminTimetablesModPage } from './pages/admin/AdminTimetablesModPage.jsx'
import { AccountRestrictedPage } from './pages/auth/AccountRestrictedPage.jsx'
import { PendingApprovalPage } from './pages/auth/PendingApprovalPage.jsx'
import { SignInPage } from './pages/auth/SignInPage.jsx'
import { ActiveMeetingPage } from './pages/professor/ActiveMeetingPage.jsx'
import { AddWalkInPage } from './pages/professor/AddWalkInPage.jsx'
import { ManualOverridePage } from './pages/professor/ManualOverridePage.jsx'
import { ProfDashboardPage } from './pages/professor/ProfDashboardPage.jsx'
import { ProfQuickWidgetPage } from './pages/professor/ProfQuickWidgetPage.jsx'
import { ProfSettingsPage } from './pages/professor/ProfSettingsPage.jsx'
import { ProfTimetablePage } from './pages/professor/ProfTimetablePage.jsx'
import { QueueMonitorPage } from './pages/professor/QueueMonitorPage.jsx'
import { CabinDoorQrPage } from './pages/public/CabinDoorQrPage.jsx'
import { ActiveQueuesPage } from './pages/student/ActiveQueuesPage.jsx'
import { BookWeeklySlotPage } from './pages/student/BookWeeklySlotPage.jsx'
import { FacultyDirectoryPage } from './pages/student/FacultyDirectoryPage.jsx'
import { JoinQueuePage } from './pages/student/JoinQueuePage.jsx'
import { LiveSessionPage } from './pages/student/LiveSessionPage.jsx'
import { StudentDashboardPage } from './pages/student/StudentDashboardPage.jsx'
import { StudentSettingsPage } from './pages/student/StudentSettingsPage.jsx'
import { getHomeRouteForUser } from './utils/roleRouting.js'

function RootRedirect() {
  const { user, isAuthenticated, isLoading } = useAuth()
  if (isLoading) return null
  return <Navigate to={isAuthenticated ? getHomeRouteForUser(user) : '/login'} replace />
}

function StudentSyncLayout() {
  return (
    <StudentSyncProvider>
      <Outlet />
    </StudentSyncProvider>
  )
}

function ProfessorSyncLayout() {
  return (
    <ProfessorSyncProvider>
      <Outlet />
    </ProfessorSyncProvider>
  )
}

function AdminSyncLayout() {
  return (
    <AdminSyncProvider>
      <Outlet />
    </AdminSyncProvider>
  )
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    // Why: Reset scroll on SPA route transitions so new tabs never load tucked beneath the sticky header.
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])
  return null
}

function ProfessorTabbedShell() {
  return <AppShell topSlot={<ActiveMeetingBar tuckUnderHeader />} />
}

const STUDENT_ROUTES = (
  <Route element={<RequireRole allowedRoles={['STUDENT']} />}>
    <Route element={<StudentSyncLayout />}>
      <Route element={<AppShell />}>
        <Route path="/student" element={<StudentDashboardPage />} />
        <Route path="/student/directory" element={<FacultyDirectoryPage />} />
        <Route path="/student/queues" element={<ActiveQueuesPage />} />
        <Route path="/student/settings" element={<StudentSettingsPage />} />
      </Route>
      <Route path="/student/join/:profId" element={<JoinQueuePage />} />
      <Route path="/student/book/:profId" element={<BookWeeklySlotPage />} />
      <Route path="/student/session/:entryId" element={<LiveSessionPage />} />
    </Route>
  </Route>
)

const PROFESSOR_ROUTES = (
  <Route element={<RequireRole allowedRoles={['PROFESSOR']} />}>
    <Route element={<ProfessorSyncLayout />}>
      <Route element={<ProfessorTabbedShell />}>
        <Route path="/professor" element={<ProfDashboardPage />} />
        <Route path="/professor/queue" element={<QueueMonitorPage />} />
        <Route path="/professor/timetable" element={<ProfTimetablePage />} />
        <Route path="/professor/settings" element={<ProfSettingsPage />} />
      </Route>
      <Route path="/professor/override" element={<ManualOverridePage />} />
      <Route path="/professor/walk-in" element={<AddWalkInPage />} />
      <Route path="/professor/meeting" element={<ActiveMeetingPage />} />
      <Route path="/professor/widget" element={<ProfQuickWidgetPage />} />
    </Route>
  </Route>
)

const ADMIN_ROUTES = (
  <Route element={<RequireRole allowedRoles={['ADMIN']} />}>
    <Route element={<AdminSyncLayout />}>
      <Route element={<AppShell />}>
        <Route path="/admin" element={<AdminOverridesPage />} />
        <Route path="/admin/moderation" element={<AdminTimetablesModPage />} />
        <Route path="/admin/settings" element={<AdminSettingsPage />} />
      </Route>
    </Route>
  </Route>
)

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        {/* Zero-install public Cabin Door QR route — never blocked by auth guards */}
        <Route path="/cabin/:profId" element={<CabinDoorQrPage />} />
        <Route path="/login" element={<PublicOnlyRoute><SignInPage /></PublicOnlyRoute>} />
        <Route path="/pending-approval" element={<AuthenticatedGateRoute><PendingApprovalPage /></AuthenticatedGateRoute>} />
        <Route path="/restricted" element={<AuthenticatedGateRoute><AccountRestrictedPage /></AuthenticatedGateRoute>} />
        {STUDENT_ROUTES}
        {PROFESSOR_ROUTES}
        {ADMIN_ROUTES}
        <Route path="/" element={<RootRedirect />} />
        <Route path="*" element={<RootRedirect />} />
      </Routes>
    </>
  )
}
