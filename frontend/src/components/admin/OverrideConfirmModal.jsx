import { AlertTriangle, Loader2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { GuardrailNotice } from '../common/GuardrailNotice.jsx'

function ModalHeader({ title, onClose, disabled }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-light-border-subtle bg-light-surface-chrome px-4 py-3 dark:border-dark-border-subtle dark:bg-dark-surface-chrome">
      <div className="flex min-w-0 items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-light-destructive dark:text-dark-accent-warm-fg" strokeWidth={2} />
        <h2 id="override-confirm-title" className="font-headline text-headline-md truncate">
          {title}
        </h2>
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={onClose}
        aria-label="Close confirmation dialog"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-light-text-secondary hover:bg-black/5 disabled:opacity-50 dark:text-dark-text-secondary dark:hover:bg-white/10"
      >
        <X className="h-5 w-5" strokeWidth={1.75} />
      </button>
    </div>
  )
}

function AuditReasonField({ reason, placeholder, onChange }) {
  return (
    <label htmlFor="override-audit-reason" className="flex flex-col gap-1.5">
      <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
        Reason (required for audit log)
      </span>
      <textarea
        id="override-audit-reason"
        name="audit_reason"
        rows={3}
        required
        value={reason}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border border-light-border-subtle bg-light-surface-subtle p-3 font-body text-body-sm text-light-text-primary placeholder:text-light-text-muted focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-primary dark:placeholder:text-dark-text-muted dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle"
      />
    </label>
  )
}

function ModalFooterButtons({ isSubmitting, canConfirm, confirmLabel, onCancel }) {
  return (
    <div className="grid grid-cols-2 gap-2 pt-1">
      <button
        type="button"
        disabled={isSubmitting}
        onClick={onCancel}
        className="min-h-[44px] whitespace-nowrap rounded-md border border-light-border-strong bg-light-surface px-3 font-label text-label-sm text-light-text-primary hover:bg-light-surface-subtle disabled:opacity-60 dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={!canConfirm}
        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-light-destructive px-3 font-label text-label-sm text-light-on-destructive transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55 dark:bg-dark-destructive dark:text-dark-on-destructive"
      >
        {isSubmitting && <Loader2 className="h-4 w-4 animate-[spinLinear_900ms_linear_infinite]" />}
        {confirmLabel}
      </button>
    </div>
  )
}

function ConfirmDialogShell({ title, isSubmitting, onCancel, children }) {
  return (
    <div
      className="fixed inset-0 z-[60] mx-auto flex max-w-md items-end justify-center bg-[#0C1719]/60 p-3 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="override-confirm-title"
      // Why: Block backdrop dismissal while destructive API request is in flight.
      onClick={() => { if (!isSubmitting) onCancel() }}
    >
      {/* Why: Constrain height to 85dvh with inner scrolling so confirmation CTAs stay reachable at 375px. */}
      <div
        className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-lg border border-t-4 border-light-border-subtle border-t-light-accent-warm bg-light-surface dark:border-dark-border-subtle dark:border-t-dark-accent-warm dark:bg-dark-surface"
        style={{ boxShadow: '0 20px 44px -12px rgba(16, 43, 47, 0.34)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalHeader title={title} onClose={onCancel} disabled={isSubmitting} />
        {children}
      </div>
    </div>
  )
}

/**
 * Reusable blur-free destructive confirmation modal for Admin Leave, Reset Queue, and Student Ban.
 * Requires a non-empty audit reason before enabling the destructive action.
 */
export function OverrideConfirmModal({
  isOpen,
  title,
  targetLabel,
  impactNotice,
  confirmLabel,
  defaultReason = '',
  placeholder = 'Enter clear reason for audit log...',
  isSubmitting = false,
  onCancel,
  onConfirm,
}) {
  const [reason, setReason] = useState(defaultReason)

  useEffect(() => {
    if (isOpen) setReason(defaultReason)
  }, [isOpen, defaultReason])

  if (!isOpen) return null
  const trimmedReason = reason.trim()
  // Why: Enforce a mandatory plain-English reason so every emergency override is auditable in admin_logs.
  const canConfirm = trimmedReason.length >= 3 && !isSubmitting

  const handleSubmit = (event) => {
    event.preventDefault()
    if (canConfirm) onConfirm(trimmedReason)
  }

  return (
    <ConfirmDialogShell title={title} isSubmitting={isSubmitting} onCancel={onCancel}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 overflow-y-auto p-4">
        <p className="font-title text-title-sm break-words text-light-text-primary dark:text-dark-text-primary">
          Target: {targetLabel}
        </p>
        <GuardrailNotice tone="destructive" title="Immediate Impact">{impactNotice}</GuardrailNotice>
        <AuditReasonField reason={reason} placeholder={placeholder} onChange={setReason} />
        <ModalFooterButtons isSubmitting={isSubmitting} canConfirm={canConfirm} confirmLabel={confirmLabel} onCancel={onCancel} />
      </form>
    </ConfirmDialogShell>
  )
}
