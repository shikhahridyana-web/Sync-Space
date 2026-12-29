import { Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { useProfessorSync } from '../../context/ProfessorSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { addWalkInGuest } from '../../services/api.js'
import { WALKIN_PLACEMENT_OPTIONS } from '../../utils/professorFormatters.js'
import { PURPOSE_OPTIONS } from '../../utils/studentFormatters.js'
import { GuardrailNotice } from '../common/GuardrailNotice.jsx'

function PurposeSelector({ value, onSelect }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
        Visit Purpose <span className="text-light-accent-warm-fg dark:text-dark-accent-warm-fg">*</span>
      </span>
      <div className="flex flex-wrap gap-2">
        {PURPOSE_OPTIONS.map((opt) => {
          const active = value === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(opt.value)}
              className={`min-h-[40px] whitespace-nowrap rounded-full border px-3 py-1.5 font-label text-label-sm transition-transform active:scale-[0.97] ${
                active
                  ? 'border-transparent bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'border-light-border-strong bg-light-surface text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle'
              }`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function GroupSizeStepper({ value, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-light-border-subtle bg-light-surface px-3 py-2 dark:border-dark-border-subtle dark:bg-dark-surface">
      <span className="font-label text-label-sm text-light-text-primary dark:text-dark-text-primary">
        Group Size
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(1, value - 1))}
          aria-label="Decrease group size"
          className="flex h-9 w-9 items-center justify-center rounded-md border border-light-border-strong text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle"
        >
          <Minus className="h-4 w-4" strokeWidth={2} />
        </button>
        <span className="font-mono text-title-sm w-6 text-center tabular-nums">{value}</span>
        <button
          type="button"
          onClick={() => onChange(Math.min(8, value + 1))}
          aria-label="Increase group size"
          className="flex h-9 w-9 items-center justify-center rounded-md border border-light-border-strong text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
    </div>
  )
}

function PlacementSelector({ value, onChange }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
        Queue Placement
      </span>
      <div className="flex flex-col gap-2">
        {WALKIN_PLACEMENT_OPTIONS.map((opt) => {
          const active = value === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              className={`flex min-h-[48px] flex-col items-start justify-center rounded-md border-[1.5px] px-3 py-2 text-left transition-colors ${
                active
                  ? 'border-light-primary bg-light-primary-subtle dark:border-dark-primary dark:bg-dark-primary-subtle'
                  : 'border-light-border-subtle bg-light-surface hover:bg-light-surface-subtle dark:border-dark-border-subtle dark:bg-dark-surface dark:hover:bg-dark-surface-subtle'
              }`}
            >
              <span className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">
                {opt.label}
              </span>
              <span className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
                {opt.hint}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Shared Add Walk-In Guest form requiring visitor name + visit purpose only (no account needed).
 */
export function AddWalkInForm({ onSuccess = null, onCancel = null }) {
  const { refreshAll } = useProfessorSync()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()

  const [walkinName, setWalkinName] = useState('')
  const [walkinRoll, setWalkinRoll] = useState('')
  const [purpose, setPurpose] = useState('')
  const [groupSize, setGroupSize] = useState(1)
  const [placement, setPlacement] = useState('END')

  const isValid = Boolean(walkinName.trim() && purpose)
  const pending = isActionPending('add-walkin')

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!isValid) return
    await runWithLock('add-walkin', async () => {
      try {
        await addWalkInGuest({
          walkin_name: walkinName.trim(),
          walkin_roll: walkinRoll.trim() || null,
          purpose,
          group_size: groupSize,
          placement,
        })
        showToast(`Walk-in guest ${walkinName.trim()} logged.`, 'success')
        await refreshAll()
        if (onSuccess) onSuccess()
      } catch { /* Error toast handled centrally in api.js */ }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <GuardrailNotice tone="info">
        No app account needed. Logging hallway visitors keeps online wait estimates accurate.
      </GuardrailNotice>
      <label className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Visitor Name <span className="text-light-accent-warm-fg dark:text-dark-accent-warm-fg">*</span>
        </span>
        <input
          type="text"
          required
          value={walkinName}
          onChange={(event) => setWalkinName(event.target.value)}
          placeholder="e.g., Rohan Verma"
          className="min-h-[44px] rounded-md border border-light-border-subtle bg-light-surface px-3 font-body text-body-md text-light-text-primary placeholder:text-light-text-muted focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:placeholder:text-dark-text-muted dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Roll Number or Note (optional)
        </span>
        <input
          type="text"
          value={walkinRoll}
          onChange={(event) => setWalkinRoll(event.target.value)}
          placeholder="e.g., 25CS1102"
          className="min-h-[44px] rounded-md border border-light-border-subtle bg-light-surface px-3 font-mono text-body-sm text-light-text-primary placeholder:text-light-text-muted focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:placeholder:text-dark-text-muted dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle"
        />
      </label>
      <PurposeSelector value={purpose} onSelect={setPurpose} />
      <GroupSizeStepper value={groupSize} onChange={setGroupSize} />
      <PlacementSelector value={placement} onChange={setPlacement} />
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-md border border-light-border-strong bg-light-surface px-3 font-label text-label-lg text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={!isValid || pending}
          className={`min-h-[44px] rounded-md bg-light-primary px-3 font-label text-label-lg text-light-on-primary hover:bg-light-primary-hover disabled:cursor-not-allowed disabled:bg-light-surface-chrome disabled:text-light-text-muted dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover dark:disabled:bg-dark-surface-chrome dark:disabled:text-dark-text-muted ${onCancel ? '' : 'col-span-2'}`}
        >
          {pending ? 'Adding...' : 'Add Walk-In'}
        </button>
      </div>
    </form>
  )
}
