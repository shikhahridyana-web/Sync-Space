import { AlertTriangle, Info, ShieldAlert } from 'lucide-react'

const TONE_MAP = {
  info: {
    box: 'border-light-border-subtle border-l-light-primary bg-light-primary-subtle text-light-text-primary dark:border-dark-border-subtle dark:border-l-dark-primary dark:bg-dark-primary-subtle dark:text-dark-text-primary',
    icon: Info,
    iconColor: 'text-light-primary dark:text-dark-primary',
  },
  warning: {
    box: 'border-light-status-closing-soon-dot/30 border-l-light-status-closing-soon-dot bg-light-status-closing-soon-bg text-light-status-closing-soon-fg dark:border-dark-status-closing-soon-dot/30 dark:border-l-dark-status-closing-soon-dot dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg',
    icon: AlertTriangle,
    iconColor: 'text-light-status-closing-soon-fg dark:text-dark-status-closing-soon-fg',
  },
  destructive: {
    box: 'border-light-destructive/30 border-l-light-destructive bg-light-destructive-subtle text-light-destructive dark:border-dark-destructive/35 dark:border-l-dark-destructive dark:bg-dark-destructive-subtle dark:text-dark-accent-warm-fg',
    icon: ShieldAlert,
    iconColor: 'text-light-destructive dark:text-dark-accent-warm-fg',
  },
}

/**
 * Left-accented system or edge-case notice card matching docs/DESIGN.md.
 */
export function GuardrailNotice({ tone = 'info', title = null, children }) {
  const style = TONE_MAP[tone] || TONE_MAP.info
  const Icon = style.icon

  return (
    <aside
      className={`flex min-w-0 items-start gap-2.5 rounded-sm border border-l-4 p-3 pl-3.5 ${style.box}`}
      style={{ transformOrigin: 'top', animation: 'barDraw 320ms cubic-bezier(0.2, 0, 0, 1)' }}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-label text-label-sm mb-0.5 font-semibold">{title}</p>}
        <div className="font-body text-body-sm break-words">{children}</div>
      </div>
    </aside>
  )
}
