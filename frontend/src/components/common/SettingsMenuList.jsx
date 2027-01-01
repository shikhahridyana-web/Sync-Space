import { Bell, ChevronRight, HelpCircle, Lock, LogOut, Shield, User } from 'lucide-react'

const MENU_ROWS = [
  { key: 'personal', label: 'Personal Information', icon: User },
  { key: 'notifications', label: 'Notification Preferences', icon: Bell },
  { key: 'security', label: 'Account Security', icon: Lock },
  { key: 'privacy', label: 'Privacy & Data', icon: Shield },
  { key: 'support', label: 'Support & Help', icon: HelpCircle },
  { key: 'logout', label: 'Log Out', icon: LogOut, isLogout: true },
]

/**
 * Exact 6-row Settings menu shared across Student, Professor, and Admin (docs/DESIGN.md).
 */
export function SettingsMenuList({ onSelectItem, onLogout }) {
  return (
    <section
      aria-label="Settings menu"
      className="divide-y divide-light-border-subtle overflow-hidden rounded-lg border border-light-border-subtle bg-light-surface dark:divide-dark-border-subtle dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      {MENU_ROWS.map((row) => {
        const Icon = row.icon
        const textColor = row.isLogout
          ? 'text-light-destructive dark:text-dark-accent-warm-fg'
          : 'text-light-text-primary dark:text-dark-text-primary'
        const iconColor = row.isLogout
          ? 'text-light-destructive dark:text-dark-accent-warm-fg'
          : 'text-light-primary dark:text-dark-primary'
        const hoverClass = row.isLogout
          ? 'hover:bg-light-destructive-subtle dark:hover:bg-dark-destructive-subtle'
          : 'hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle'

        return (
          <button
            key={row.key}
            type="button"
            onClick={() => (row.isLogout ? onLogout() : onSelectItem(row))}
            className={`group flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${hoverClass}`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} strokeWidth={1.75} aria-hidden="true" />
              <span className={`font-body text-body-md truncate ${textColor}`}>{row.label}</span>
            </span>
            <ChevronRight
              className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${
                row.isLogout
                  ? 'text-light-destructive dark:text-dark-accent-warm-fg'
                  : 'text-light-text-muted dark:text-dark-text-muted'
              }`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        )
      })}
    </section>
  )
}
