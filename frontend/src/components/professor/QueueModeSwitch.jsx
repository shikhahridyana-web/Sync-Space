import { QUEUE_MODE_OPTIONS } from '../../utils/professorFormatters.js'
import { GuardrailNotice } from '../common/GuardrailNotice.jsx'

const ACTIVE_STYLE_MAP = {
  OPEN: 'bg-light-primary-subtle text-light-primary border border-light-primary/30 dark:bg-dark-primary-subtle dark:text-dark-primary dark:border-dark-primary/40',
  CLOSING_SOON:
    'bg-light-status-closing-soon-bg text-light-status-closing-soon-fg border border-light-status-closing-soon-dot/40 dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg dark:border-dark-status-closing-soon-dot/40',
  CLOSED:
    'bg-light-accent-warm-subtle text-light-accent-warm-fg border border-light-accent-warm/40 dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg dark:border-dark-accent-warm/40',
}

/**
 * Stitch 3-way queue intake switch (Open / Closing Soon / Closed).
 * Why: CLOSING_SOON drains the current line while blocking new joins (409 QUEUE_CLOSED).
 */
export function QueueModeSwitch({ mode = 'OPEN', disabled = false, onChange, showNotice = true }) {
  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label="Queue intake mode"
        className="grid grid-cols-3 gap-1 rounded-md border border-light-border-subtle bg-light-surface-subtle p-1 dark:border-dark-border-subtle dark:bg-dark-surface-subtle"
      >
        {QUEUE_MODE_OPTIONS.map((opt) => {
          const active = mode === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              className={`min-h-[40px] whitespace-nowrap rounded-sm px-2 py-1.5 font-label text-label-sm transition-all duration-150 active:scale-[0.97] disabled:opacity-60 ${
                active
                  ? ACTIVE_STYLE_MAP[opt.value]
                  : 'border border-transparent text-light-text-secondary hover:text-light-text-primary dark:text-dark-text-secondary dark:hover:text-dark-text-primary'
              }`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
      {showNotice && mode === 'CLOSING_SOON' && (
        <GuardrailNotice tone="warning" title="Draining current line">
          New students are blocked from joining, while waiting students remain active so you can finish cleanly.
        </GuardrailNotice>
      )}
    </div>
  )
}
