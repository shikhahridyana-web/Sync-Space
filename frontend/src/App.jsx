import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell.jsx'
import {
  AuthenticatedGateRoute,
  PublicOnlyRoute,
  RequireRole,
} from './components/layout/RouteGuards.jsx'
import { useAuth } from './context/AuthContext.jsx'
import { AccountRestrictedPage } from './pages/auth/AccountRestrictedPage.jsx'
import { PendingApprovalPage } from './pages/auth/PendingApprovalPage.jsx'
import { SignInPage } from './pages/auth/SignInPage.jsx'
import { CabinDoorQrPage } from './pages/public/CabinDoorQrPage.jsx'
import { PlaceholderTabPage } from './pages/shared/PlaceholderTabPage.jsx'
import { getHomeRouteForUser } from './utils/roleRouting.js'

function RootRedirect() {
  const { user, isAuthenticated, isLoading } = useAuth()
  if (isLoading) return null
  return <Navigate to={isAuthenticated ? getHomeRouteForUser(user) : '/login'} replace />
}

function StudentRoutes() {
  return (
    <Route element={<RequireRole allowedRoles={['STUDENT']} />}>
      <Route element={<AppShell />}>
        <Route
          path="/student"
          element={
            <PlaceholderTabPage
              title="Student Dashboard"
              subtitle="Active queue ticket, 1/2 cap indicator, and live faculty availability cards will appear here."
              nextStepLabel="Step A6"
              showThemeAndLogout
            />
          }
        />
        <Route
          path="/student/directory"
          element={
            <PlaceholderTabPage
              title="Faculty Directory"
              subtitle="Searchable and filterable live faculty list with instant Join Queue and Book Slot actions."
              nextStepLabel="Step A6"
            />
          }
        />
        <Route
          path="/student/queues"
          element={
            <PlaceholderTabPage
              title="Active Queues & Bookings"
              subtitle="Live waiting tickets, paused queues, Cabin Empty? flag, and weekly slot bookings."
              nextStepLabel="Step A6"
            />
          }
        />
        <Route
          path="/student/settings"
          element={
            <PlaceholderTabPage
              title="Student Settings"
              subtitle="Profile details, alert delivery health, Light/Dark preference, and account sign-out."
              nextStepLabel="Step A6"
              showThemeAndLogout
            />
          }
        />
      </Route>
    </Route>
  )
}

function ProfessorRoutes() {
  return (
    <Route element={<RequireRole allowedRoles={['PROFESSOR']} />}>
      <Route element={<AppShell />}>
        <Route
          path="/professor"
          element={
            <PlaceholderTabPage
              title="Professor Dashboard"
              subtitle="Live broadcast status, cabin presence check-in, KPIs, and today's auto-synced timetable."
              nextStepLabel="Step A7"
              showThemeAndLogout
            />
          }
        />
        <Route
          path="/professor/queue"
          element={
            <PlaceholderTabPage
              title="Queue Monitor"
              subtitle="Open / Closing Soon / Closed mode switch, call-ins, walk-ins, no-show, and safe reorder."
              nextStepLabel="Step A7"
            />
          }
        />
        <Route
          path="/professor/timetable"
          element={
            <PlaceholderTabPage
              title="Weekly Timetable"
              subtitle="Manage office-hour blocks, slot generation, and cancelled-block student alerts."
              nextStepLabel="Step A7"
            />
          }
        />
        <Route
          path="/professor/settings"
          element={
            <PlaceholderTabPage
              title="Professor Settings"
              subtitle="Printable Cabin Door QR, campus working hours, privacy cutoffs, and theme preferences."
              nextStepLabel="Step A7"
              showThemeAndLogout
            />
          }
        />
      </Route>
    </Route>
  )
}

function AdminRoutes() {
  return (
    <Route element={<RequireRole allowedRoles={['ADMIN']} />}>
      <Route element={<AppShell />}>
        <Route
          path="/admin"
          element={
            <PlaceholderTabPage
              title="Approvals & Overrides"
              subtitle="Pending faculty verification queue, emergency On Leave override, and stuck-queue reset."
              nextStepLabel="Step A8"
              showThemeAndLogout
            />
          }
        />
        <Route
          path="/admin/moderation"
          element={
            <PlaceholderTabPage
              title="Timetables & Moderation"
              subtitle="Bulk CSV/JSON timetable validation plus temporary ban and unban controls for flagged accounts."
              nextStepLabel="Step A8"
            />
          }
        />
        <Route
          path="/admin/settings"
          element={
            <PlaceholderTabPage
              title="Department Settings"
              subtitle="Campus working hours, max active queue cap, missed-turn cooldown, and theme controls."
              nextStepLabel="Step A8"
              showThemeAndLogout
            />
          }
        />
      </Route>
    </Route>
  )
}

export default function App() {
  return (
    <Routes>
      {/* Zero-install public Cabin Door QR route — never blocked by auth guards */}
      <Route path="/cabin/:profId" element={<CabinDoorQrPage />} />

      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <SignInPage />
          </PublicOnlyRoute>
        }
      />

      <Route
        path="/pending-approval"
        element={
          <AuthenticatedGateRoute>
            <PendingApprovalPage />
          </AuthenticatedGateRoute>
        }
      />
      <Route
        path="/restricted"
        element={
          <AuthenticatedGateRoute>
            <AccountRestrictedPage />
          </AuthenticatedGateRoute>
        }
      />

      {StudentRoutes()}
      {ProfessorRoutes()}
      {AdminRoutes()}

      <Route path="/" element={<RootRedirect />} />
      <Route path="*" element={<RootRedirect />} />
    </Routes>
  )
}
