import { useEffect, useRef } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { getHomeRouteForUser, getRoleLabel } from '../../utils/roleRouting.js'

function SessionLoadingScreen() {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center gap-3 bg-light-canvas px-6 text-center dark:bg-dark-canvas">
      <div
        className="h-7 w-7 rounded-full border-2 border-light-border-strong border-t-light-primary dark:border-dark-border-strong dark:border-t-dark-primary"
        style={{ animation: 'spinLinear 900ms linear infinite' }}
        aria-hidden="true"
      />
      <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
        Checking campus session...
      </p>
    </div>
  )
}

function RedirectWithToast({ to, message, variant = 'warning', state = null }) {
  const { showToast } = useToast()
  const notifiedRef = useRef(false)

  useEffect(() => {
    // Why: Guard with a ref so React StrictMode double-mounts never display duplicate redirect toasts.
    if (message && !notifiedRef.current) {
      notifiedRef.current = true
      showToast(message, variant)
    }
  }, [message, variant, showToast])

  return <Navigate to={to} replace state={state} />
}

export function PublicOnlyRoute({ children }) {
  const { user, isAuthenticated, isLoading, clearManualLogout } = useAuth()

  useEffect(() => {
    // Reset manual-logout flag once /login renders so future cold deep links still show a notice.
    if (!isAuthenticated && !isLoading) {
      clearManualLogout()
    }
  }, [isAuthenticated, isLoading, clearManualLogout])

  if (isLoading) return <SessionLoadingScreen />
  if (isAuthenticated) return <Navigate to={getHomeRouteForUser(user)} replace />
  return children
}

export function AuthenticatedGateRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuth()
  if (isLoading) return <SessionLoadingScreen />
  if (!isAuthenticated) return <Navigate to="/login" replace />
  return children
}

/**
 * Strict role boundary guard protecting /student/*, /professor/*, and /admin/*.
 */
export function RequireRole({ allowedRoles }) {
  const { user, isAuthenticated, isLoading, isManualLogout } = useAuth()
  const location = useLocation()

  // Why: Wait for GET /api/auth/me hydration before deciding redirects so page refreshes stay put.
  if (isLoading) return <SessionLoadingScreen />

  // Why: Logged-out users attempting deep links are sent to /login with their origin preserved;
  // skip the warning toast immediately after an intentional Sign Out.
  if (!isAuthenticated) {
    if (isManualLogout()) {
      return <Navigate to="/login" replace />
    }
    return (
      <RedirectWithToast
        to="/login"
        message="Please sign in to access that page."
        state={{ from: location.pathname }}
      />
    )
  }

  // Why: Unapproved faculty must stay on /pending-approval until Dept. Admin verifies them.
  if (user.role === 'PROFESSOR' && user.approval_status !== 'APPROVED') {
    return (
      <RedirectWithToast
        to="/pending-approval"
        message="Your faculty account is awaiting Dept. Admin approval."
      />
    )
  }

  // Why: Block cross-role URL tampering (e.g., Student opening /admin) and return user home.
  if (!allowedRoles.includes(user.role)) {
    return (
      <RedirectWithToast
        to={getHomeRouteForUser(user)}
        message={`Access restricted. Redirected to your ${getRoleLabel(user.role)} dashboard.`}
        variant="warning"
      />
    )
  }

  return <Outlet />
}
