import { AlertTriangle, Loader2, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { useAdminSync } from '../../context/AdminSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { resetDemoData } from '../../services/api.js'

const RESET_LOCK_KEY = 'admin-reset-demo'

function ResetCardHeader() {
  return (
    <div className="flex items-center gap-2">
      <RotateCcw
        className="h-4 w-4 shrink-0 text-light-accent-warm dark:text-dark-accent-warm"
        strokeWidth={2}
      />
      <h2 className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">
        Reset Demo Data
      </h2>
    </div>
  )
}

function ResetInitialAction({ onStartConfirm }) {
  return (
    <button
      type="button"
      onClick={onStartConfirm}
      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle px-3 font-label text-label-sm font-semibold text-light-accent-warm-fg transition-opacity hover:opacity-90 dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
    >
      <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      Reset Demo Data
    </button>
  )
}

function ResetConfirmButtonLabel({ isResetting }) {
  if (isResetting) {
    return (
      <>
        <Loader2 className="h-4 w-4 shrink-0 animate-[spinLinear_900ms_linear_infinite]" />
        <span>Resetting demo data...</span>
      </>
    )
  }
  return <span>Confirm Full Reset</span>
}

function ResetConfirmControls({ isResetting, onCancel, onConfirm }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-light-accent-warm/40 bg-light-accent-warm-subtle p-3 dark:border-dark-accent-warm/40 dark:bg-dark-accent-warm-subtle">
      <div className="flex items-start gap-2">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-light-accent-warm-fg dark:text-dark-accent-warm-fg"
          strokeWidth={2}
        />
        <p className="font-body text-body-sm text-light-text-primary dark:text-dark-text-primary">
          This permanently clears live demo changes and re-seeds all default accounts and records.
        </p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <button
          type="button"
          disabled={isResetting}
          onClick={onConfirm}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-light-accent-warm px-3 font-label text-label-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-65 dark:bg-light-accent-warm dark:text-white"
        >
          <ResetConfirmButtonLabel isResetting={isResetting} />
        </button>
        <button
          type="button"
          disabled={isResetting}
          onClick={onCancel}
          className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-md border-[1.5px] border-light-border-strong bg-light-surface-subtle px-3 font-label text-label-sm font-semibold text-light-text-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 dark:border-dark-border-strong dark:bg-dark-surface-subtle dark:text-dark-text-primary"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

function useResetDemoAction({ refreshAll, showToast, runWithLock, onResetComplete }) {
  const handleConfirmReset = async () => {
    // Why: Synchronous submit lock blocks accidental double-taps while tables truncate and re-seed.
    await runWithLock(RESET_LOCK_KEY, async () => {
      try {
        const response = await resetDemoData()
        // Why: Re-sync overview, approvals, overrides, flagged students, settings, and audit logs
        // immediately so the Admin panel displays fresh seed state without a manual reload.
        await refreshAll()
        onResetComplete()
        let toastMessage = 'Demo data restored to default seed state.'
        if (response && response.message) {
          toastMessage = response.message
        }
        showToast(toastMessage, 'success')
      } catch {
        // Central API error toast handled by ToastContext.
      }
    })
  }

  return { handleConfirmReset }
}

function ResetActionArea({ isConfirming, isResetting, onStartConfirm, onCancel, onConfirm }) {
  // Why: Two-step inline confirmation prevents accidental resets without leaving the PWA via window.confirm().
  if (isConfirming) {
    return (
      <ResetConfirmControls
        isResetting={isResetting}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    )
  }
  return <ResetInitialAction onStartConfirm={onStartConfirm} />
}

/**
 * Two-step inline Admin control to restore every demo flow back to backend seed defaults.
 */
export function ResetDemoCard() {
  // Why: Hosts the 2-step reset flow inside AdminOverridesPage and shares AdminSync state for instant refresh.
  const [isConfirming, setIsConfirming] = useState(false)
  const { refreshAll } = useAdminSync()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()
  const isResetting = isActionPending(RESET_LOCK_KEY)
  const { handleConfirmReset } = useResetDemoAction({
    refreshAll,
    showToast,
    runWithLock,
    onResetComplete: () => setIsConfirming(false),
  })

  return (
    <section
      aria-label="Reset demo data"
      className="mt-1 mb-2 flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <div className="flex flex-col gap-1">
        <ResetCardHeader />
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Restores Student queues, bookings, and bans, Professor status, overrides, and timetables,
          Pending Faculty approvals, and Cabin QR states back to default seed data.
        </p>
      </div>
      <ResetActionArea
        isConfirming={isConfirming}
        isResetting={isResetting}
        onStartConfirm={() => setIsConfirming(true)}
        onCancel={() => setIsConfirming(false)}
        onConfirm={() => void handleConfirmReset()}
      />
    </section>
  )
}
