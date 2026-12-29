import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell.jsx'
import {
  AuthenticatedGateRoute,
  PublicOnlyRoute,
  RequireRole,
} from './components/layout/RouteGuards.jsx'
import { useAuth } from './context/AuthContext.jsx'
import { StudentSyncProvider } from './context/StudentSyncContext.jsx'
import { AccountRestrictedPage } from './pages/auth/AccountRestrictedPage.jsx'
import { PendingApprovalPage } from './pages/auth/PendingApprovalPage.jsx'
import { SignInPage } from './pages/auth/SignInPage.jsx'
import { CabinDoorQrPage } from './pages/public/CabinDoorQrPage.jsx'
import { PlaceholderTabPage } from './pages/shared/PlaceholderTabPage.jsx'
import { ActiveQueuesPage } from './pages/student/ActiveQueuesPage.jsx'
import { BookWeeklySlotPage } from './pages/student/BookWeeklySlotPage.jsx'
import { FacultyDirectoryPage } from './pages/student/FacultyDirectoryPage.jsx'
import { JoinQueuePage } from './pages/student/JoinQueuePage.jsx'
import { LiveSessionPage } from './pages/student/LiveSessionPage.jsx'
import { StudentDashboardPage } from './pages/student/StudentDashboardPage.jsx'
import { StudentSettingsPage } from './pages/student/StudentSettingsPage.jsx'
import { getHomeRouteForUser } from './utils/roleRouting.js'

const PROFESSOR_PLACEHOLDERS = [
  {
    path: '/professor',
    title: 'Professor Dashboard',
    subtitle: "Live broadcast status, cabin presence check-in, KPIs, and today's auto-synced timetable.",
    nextStepLabel: 'Step A7',
    showThemeAndLogout: true,
  },
  {
    path: '/professor/queue',
    title: 'Queue Monitor',
    subtitle: 'Open / Closing Soon / Closed mode switch, call-ins, walk-ins, no-show, and safe reorder.',
    nextStepLabel: 'Step A7',
  },
  {
    path: '/professor/timetable',
    title: 'Weekly Timetable',
    subtitle: 'Manage office-hour blocks, slot generation, and cancelled-block student alerts.',
    nextStepLabel: 'Step A7',
  },
  {
    path: '/professor/settings',
    title: 'Professor Settings',
    subtitle: 'Printable Cabin Door QR, campus working hours, privacy cutoffs, and theme preferences.',
    nextStepLabel: 'Step A7',
    showThemeAndLogout: true,
  },
]

const ADMIN_PLACEHOLDERS = [
  {
    path: '/admin',
    title: 'Approvals & Overrides',
    subtitle: 'Pending faculty verification queue, emergency On Leave override, and stuck-queue reset.',
    nextStepLabel: 'Step A8',
    showThemeAndLogout: true,
  },
  {
    path: '/admin/moderation',
    title: 'Timetables & Moderation',
    subtitle: 'Bulk CSV/JSON timetable validation plus temporary ban and unban controls for flagged accounts.',
    nextStepLabel: 'Step A8',
  },
  {
    path: '/admin/settings',
    title: 'Department Settings',
    subtitle: 'Campus working hours, max active queue cap, missed-turn cooldown, and theme controls.',
    nextStepLabel: 'Step A8',
    showThemeAndLogout: true,
  },
]

function RootRedirect() {
  const { user, isAuthenticated, isLoading } = useAuth()
  if (isLoading) return null
  return <Navigate to={isAuthenticated ? getHomeRouteForUser(user) : '/login'} replace />
}

function renderRoleRoutes(role, routes) {
  return (
    <Route key={role} element={<RequireRole allowedRoles={[role]} />}>
      <Route element={<AppShell />}>
        {routes.map((route) => (
          <Route
            key={route.path}
            path={route.path}
            element={
              <PlaceholderTabPage
                title={route.title}
                subtitle={route.subtitle}
                nextStepLabel={route.nextStepLabel}
                showThemeAndLogout={Boolean(route.showThemeAndLogout)}
              />
            }
          />
        ))}
      </Route>
    </Route>
  )
}

function StudentSyncLayout() {
  return (
    <StudentSyncProvider>
      <Outlet />
    </StudentSyncProvider>
  )
}

export default function App() {
  return (
    <Routes>
      {/* Zero-install public Cabin Door QR route — never blocked by auth guards */}
      <Route path="/cabin/:profId" element={<CabinDoorQrPage />} />
      <Route path="/login" element={<PublicOnlyRoute><SignInPage /></PublicOnlyRoute>} />
      <Route path="/pending-approval" element={<AuthenticatedGateRoute><PendingApprovalPage /></AuthenticatedGateRoute>} />
      <Route path="/restricted" element={<AuthenticatedGateRoute><AccountRestrictedPage /></AuthenticatedGateRoute>} />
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
      {renderRoleRoutes('PROFESSOR', PROFESSOR_PLACEHOLDERS)}
      {renderRoleRoutes('ADMIN', ADMIN_PLACEHOLDERS)}
      <Route path="/" element={<RootRedirect />} />
      <Route path="*" element={<RootRedirect />} />
    </Routes>
  )
}
