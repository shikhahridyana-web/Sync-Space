import { Clock, Loader2, LogOut, RefreshCw } from 'lucide-react'
import { Navigate, useNavigate } from 'react-router-dom'
import { BrandMark } from '../../components/common/BrandMark.jsx'
import { ThemeSwitcher } from '../../components/common/ThemeSwitcher.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { getHomeRouteForUser } from '../../utils/roleRouting.js'

function useApprovalRefresh() {
  const { refreshUser } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { isSubmitting, runWithLock } = useSubmitLock()

  const handleCheckStatus = () =>
    // Why: Prevent rapid double-taps on status refresh while /api/auth/me is in flight.
    runWithLock('refresh-approval', async () => {
      try {
        const updated = await refreshUser()
        if (updated.approval_status === 'APPROVED') {
          showToast('Your faculty account has been approved!', 'success')
          navigate(getHomeRouteForUser(updated), { replace: true })
          return
        }
        showToast('Still awaiting Dept. Admin verification.', 'info')
      } catch {
        showToast('Could not refresh approval status right now.', 'error')
      }
    })

  return { isSubmitting, handleCheckStatus }
}

function PendingStatusCard({ fullName }) {
  return (
    <section className="rounded-lg border border-l-4 border-light-border-subtle border-l-light-status-closing-soon-dot bg-light-surface p-5 text-center dark:border-dark-border-subtle dark:border-l-dark-status-closing-soon-dot dark:bg-dark-surface">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-light-status-closing-soon-bg text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg">
        <Clock className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <h1 className="font-headline text-headline-md">Faculty Approval Pending</h1>
      <p className="font-body text-body-sm mt-1.5 text-light-text-secondary dark:text-dark-text-secondary">
        {fullName || 'Your account'} must be verified by your Department Admin before live cabin
        controls are unlocked.
      </p>
    </section>
  )
}

function PendingActions({ isSubmitting, onCheckStatus, onLogout }) {
  return (
    <div className="flex flex-col gap-2.5">
      <button
        type="button"
        disabled={isSubmitting}
        onClick={onCheckStatus}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary disabled:opacity-75 dark:bg-dark-primary dark:text-dark-on-primary"
      >
        {isSubmitting ? (
          <Loader2 className="h-4 w-4" strokeWidth={1.75} style={{ animation: 'spinLinear 900ms linear infinite' }} />
        ) : (
          <RefreshCw className="h-4 w-4" strokeWidth={1.75} />
        )}
        Refresh Approval Status
      </button>
      <button
        type="button"
        onClick={onLogout}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-md border border-light-border-strong bg-light-surface px-4 font-label text-label-lg text-light-destructive dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-accent-warm-fg"
      >
        <LogOut className="h-4 w-4" strokeWidth={1.75} />
        Sign Out
      </button>
    </div>
  )
}

/**
 * Lightweight A3 gate screen holding unapproved faculty until Dept. Admin verifies their account.
 */
export function PendingApprovalPage() {
  const { user, logout } = useAuth()
  const { isSubmitting, handleCheckStatus } = useApprovalRefresh()

  // Why: Redirect already-approved users or non-faculty away from the pending verification screen.
  if (user && (user.role !== 'PROFESSOR' || user.approval_status === 'APPROVED')) {
    return <Navigate to={getHomeRouteForUser(user)} replace />
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-between gap-4 bg-light-canvas px-4 py-6 text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <header className="flex items-center justify-center gap-2.5">
        <BrandMark size="md" />
        <span className="font-brand text-brand-wordmark tracking-tight">
          Sync<span className="text-light-primary dark:text-dark-primary">Space</span>
        </span>
      </header>
      <main className="flex flex-col gap-3">
        <PendingStatusCard fullName={user?.full_name} />
        <section className="rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
          <ThemeSwitcher />
        </section>
      </main>
      <PendingActions isSubmitting={isSubmitting} onCheckStatus={handleCheckStatus} onLogout={logout} />
      <ToastViewport />
    </div>
  )
}
