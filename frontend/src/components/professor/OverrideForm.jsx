import { Clock, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { useProfessorSync } from '../../context/ProfessorSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { applyOverride, clearOverride, getServerNowMs } from '../../services/api.js'
import {
  OVERRIDE_EXPIRY_OPTIONS,
  OVERRIDE_STATUS_OPTIONS,
  getOverrideExpiryLabel,
  parseCustomExpiryToUtcIso,
} from '../../utils/professorFormatters.js'
import { GuardrailNotice } from '../common/GuardrailNotice.jsx'

function StatusGrid({ selectedStatus, onSelect }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
        Switch Broadcasted Status <span className="text-light-accent-warm-fg dark:text-dark-accent-warm-fg">*</span>
      </p>
      <div className="grid grid-cols-2 gap-2.5">
        {OVERRIDE_STATUS_OPTIONS.map((opt) => {
          const active = selectedStatus === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(opt.value)}
              className={`flex min-h-[56px] flex-col items-start justify-center rounded-md border-[1.5px] px-3 py-2 text-left transition-transform duration-150 active:scale-[0.97] ${
                active
                  ? 'border-transparent bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'border-light-border-strong bg-light-surface text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle'
              }`}
            >
              <span className="font-title text-title-sm">{opt.label}</span>
              <span className={`font-label text-label-sm ${active ? 'opacity-85' : 'text-light-text-secondary dark:text-dark-text-secondary'}`}>
                {opt.hint}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function ExpiryRuleGrid({ selectedExpiry, customValue, onSelectExpiry, onCustomChange }) {
  return (
    <div className="flex flex-col gap-2">
      <div>
        <p className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Auto-Reset Expiry <span className="text-light-accent-warm-fg dark:text-dark-accent-warm-fg">*</span>
        </p>
        <p className="font-body text-body-sm text-light-text-muted dark:text-dark-text-muted">
          Required so manual status never stays stuck all day.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {OVERRIDE_EXPIRY_OPTIONS.map((opt) => {
          const active = selectedExpiry === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectExpiry(opt.value)}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border-[1.5px] px-2.5 py-2 font-label text-label-sm transition-transform active:scale-[0.97] ${
                active
                  ? 'border-light-primary bg-light-primary-subtle font-semibold text-light-primary dark:border-dark-primary dark:bg-dark-primary-subtle dark:text-dark-primary'
                  : 'border-light-border-subtle bg-light-surface text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle'
              }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{opt.label}</span>
            </button>
          )
        })}
      </div>
      {selectedExpiry === 'CUSTOM' && (
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
            Custom expiry (must be in the future)
          </span>
          <input
            type="datetime-local"
            value={customValue}
            onChange={(event) => onCustomChange(event.target.value)}
            className="min-h-[44px] w-full rounded-md border border-light-border-subtle bg-light-surface px-3 font-mono text-body-sm text-light-text-primary focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle"
          />
        </label>
      )}
    </div>
  )
}

function buildOverridePayload(status, expiryRule, reason, customValue) {
  const customExpiresAt =
    expiryRule === 'CUSTOM' ? parseCustomExpiryToUtcIso(customValue, getServerNowMs()) : null
  return {
    status,
    expiry_rule: expiryRule,
    reason: reason.trim() || null,
    custom_expires_at: customExpiresAt,
  }
}

function OverrideActionButtons({ canApply, isPending, isManualActive, ctaLabel, onClear }) {
  return (
    <div className="flex flex-col gap-2">
      <button
        type="submit"
        disabled={!canApply || isPending}
        className="cta-sheen flex min-h-[44px] w-full items-center justify-center rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary transition-opacity hover:bg-light-primary-hover disabled:cursor-not-allowed disabled:bg-light-surface-chrome disabled:text-light-text-muted disabled:opacity-75 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover dark:disabled:bg-dark-surface-chrome dark:disabled:text-dark-text-muted"
      >
        {isPending ? 'Applying override...' : ctaLabel}
      </button>
      {isManualActive && (
        <button
          type="button"
          onClick={onClear}
          disabled={isPending}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-light-border-strong bg-light-surface px-4 font-label text-label-lg text-light-primary hover:bg-light-surface-subtle disabled:opacity-60 dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-primary dark:hover:bg-dark-surface-subtle"
        >
          <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Reset to Automatic Timetable
        </button>
      )}
    </div>
  )
}

/**
 * Shared form for P2 Manual Status Override page and 1-tap override bottom sheet.
 */
export function OverrideForm({ onSuccess = null, initialStatus = 'BUSY' }) {
  const { professor, calledOrOnTheWay, refreshAll } = useProfessorSync()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()

  const [status, setStatus] = useState(initialStatus)
  const [expiryRule, setExpiryRule] = useState('')
  const [customValue, setCustomValue] = useState('')
  const [reason, setReason] = useState('')

  // Why: Enforce mandatory expiry_rule selection (and future custom timestamp) so status cannot stick forever.
  const isCustomValid = expiryRule !== 'CUSTOM' || Boolean(parseCustomExpiryToUtcIso(customValue, getServerNowMs()))
  const canApply = Boolean(status && expiryRule && isCustomValid)
  const cancelsPendingCall =
    calledOrOnTheWay?.status === 'CALLED' && ['BUSY', 'AWAY', 'ON_LEAVE'].includes(status)
  const pending = isActionPending('apply-override') || isActionPending('clear-override')
  const ctaLabel = canApply
    ? `Apply ${status.replace('_', ' ')} · ${getOverrideExpiryLabel(expiryRule)}`
    : 'Select an Expiry Rule to Apply'

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!canApply) return
    await runWithLock('apply-override', async () => {
      try {
        const res = await applyOverride(buildOverridePayload(status, expiryRule, reason, customValue))
        const note = res.cancelled_call_count > 0 ? ` (${res.cancelled_call_count} call-in cancelled)` : ''
        showToast(`Manual override applied${note}.`, 'success')
        await refreshAll()
        if (onSuccess) onSuccess(res)
      } catch { /* Error toast handled centrally in api.js */ }
    })
  }

  const handleClear = async () => {
    await runWithLock('clear-override', async () => {
      try {
        await clearOverride()
        showToast('Restored automatic timetable status.', 'info')
        await refreshAll()
        if (onSuccess) onSuccess(null)
      } catch { /* Error toast handled centrally in api.js */ }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
      <StatusGrid selectedStatus={status} onSelect={setStatus} />
      <ExpiryRuleGrid
        selectedExpiry={expiryRule}
        customValue={customValue}
        onSelectExpiry={setExpiryRule}
        onCustomChange={setCustomValue}
      />
      <label className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Short reason (optional)
        </span>
        <input
          type="text"
          maxLength={120}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="e.g., Urgent department phone call"
          className="min-h-[44px] w-full rounded-md border border-light-border-subtle bg-light-surface px-3 font-body text-body-md text-light-text-primary placeholder:text-light-text-muted focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:placeholder:text-dark-text-muted dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle"
        />
      </label>
      {cancelsPendingCall && (
        <GuardrailNotice tone="warning" title="Pending call-in impact">
          Switching to <strong>{status.replace('_', ' ')}</strong> will cancel{' '}
          <strong>{calledOrOnTheWay.student_name}</strong>&apos;s active call-in and notify them immediately.
        </GuardrailNotice>
      )}
      <OverrideActionButtons
        canApply={canApply}
        isPending={pending}
        isManualActive={professor?.status_source === 'MANUAL_OVERRIDE'}
        ctaLabel={ctaLabel}
        onClear={handleClear}
      />
    </form>
  )
}
