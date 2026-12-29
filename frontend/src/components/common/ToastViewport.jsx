import { useEffect } from 'react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { useToast } from '../../context/ToastContext.jsx'

const TOAST_AUTO_DISMISS_MS = 5000

const VARIANT_STYLES = {
  info: {
    container:
      'border-light-border-subtle border-l-light-primary bg-light-primary-subtle text-light-text-primary dark:border-dark-border-subtle dark:border-l-dark-primary dark:bg-dark-primary-subtle dark:text-dark-text-primary',
    icon: Info,
    role: 'status',
  },
  success: {
    container:
      'border-light-status-free-dot/35 border-l-light-status-free-dot bg-light-status-free-bg text-light-status-free-fg dark:border-dark-status-free-dot/35 dark:border-l-dark-status-free-dot dark:bg-dark-status-free-bg dark:text-dark-status-free-fg',
    icon: CheckCircle2,
    role: 'status',
  },
  warning: {
    container:
      'border-light-status-closing-soon-dot/30 border-l-light-status-closing-soon-dot bg-light-status-closing-soon-bg text-light-status-closing-soon-fg dark:border-dark-status-closing-soon-dot/30 dark:border-l-dark-status-closing-soon-dot dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg',
    icon: AlertTriangle,
    role: 'alert',
  },
  destructive: {
    container:
      'border-light-destructive/30 border-l-light-destructive bg-light-destructive-subtle text-light-destructive dark:border-dark-destructive/35 dark:border-l-dark-destructive dark:bg-dark-destructive-subtle dark:text-dark-accent-warm-fg',
    icon: XCircle,
    role: 'alert',
  },
}

export function ToastBanner({ toast, onDismiss }) {
  const style = VARIANT_STYLES[toast.variant] || VARIANT_STYLES.info
  const Icon = style.icon
  const badgeText = [toast.status, toast.code].filter(Boolean).join(' ')

  useEffect(() => {
    // Why: Keep the auto-dismiss timer scoped to each rendered banner so StrictMode replays
    // in parent providers never cancel an active toast's timeout and leave alerts stuck forever.
    const timerId = window.setTimeout(() => onDismiss(toast.id), TOAST_AUTO_DISMISS_MS)
    return () => window.clearTimeout(timerId)
  }, [toast.id, onDismiss])

  return (
    <div
      role={style.role}
      className={`pointer-events-auto flex min-w-0 items-start gap-2.5 rounded-sm border border-l-4 p-3 pl-3.5 ${style.container}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {badgeText && (
          <p className="font-mono text-mono-code mb-0.5 truncate opacity-90">{badgeText}</p>
        )}
        <p className="font-body text-body-sm break-words">{toast.message}</p>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="-my-1.5 -mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-sm hover:opacity-75 focus:outline-none"
      >
        <X className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </div>
  )
}

/**
 * Global toast viewport constrained inside the 375px–448px mobile shell above bottom navigation.
 * Reuses docs/DESIGN.md GuardrailNotice border-l-4 severity tokens verbatim.
 */
export function ToastViewport() {
  const { toasts, dismissToast } = useToast()

  if (toasts.length === 0) {
    return null
  }

  return (
    // Why: Keep toast alerts above z-50 modals so 409/410/429 feedback stays visible while a modal is open.
    <div className="pointer-events-none fixed bottom-[96px] left-1/2 z-[70] flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-4">
      {toasts.map((toast) => (
        <ToastBanner key={toast.id} toast={toast} onDismiss={dismissToast} />
      ))}
    </div>
  )
}
