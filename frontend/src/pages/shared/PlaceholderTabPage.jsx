import { LogOut, Layers } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ThemeSwitcher } from '../../components/common/ThemeSwitcher.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { getRoleLabel } from '../../utils/roleRouting.js'

const ROLE_ACCENT_MAP = {
  STUDENT: {
    pill: 'bg-light-primary-subtle text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary',
    border: 'border-l-light-primary dark:border-l-dark-primary',
    icon: 'text-light-primary dark:text-dark-primary',
  },
  PROFESSOR: {
    pill: 'bg-light-status-in-class-bg text-light-status-in-class-fg dark:bg-dark-status-in-class-bg dark:text-dark-status-in-class-fg',
    border: 'border-l-professor-marine dark:border-l-dark-status-in-class-dot',
    icon: 'text-professor-marine dark:text-dark-status-in-class-fg',
  },
  ADMIN: {
    pill: 'bg-light-accent-warm-subtle text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg',
    border: 'border-l-light-accent-warm dark:border-l-dark-accent-warm',
    icon: 'text-light-accent-warm-fg dark:text-dark-accent-warm-fg',
  },
}

function IdentitySummaryCard({ user, accent }) {
  const metaLine = user?.cabin_number || user?.roll_or_faculty_id || user?.department
  return (
    <section className="flex items-center justify-between gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="min-w-0">
        <p className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
          {user?.full_name}
        </p>
        <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
          {metaLine}
        </p>
      </div>
      <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-label text-label-sm ${accent.pill}`}>
        {getRoleLabel(user?.role)}
      </span>
    </section>
  )
}

function AppearanceSessionCard({ onLogout }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div>
        <h2 className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">
          Appearance &amp; Session
        </h2>
        <p className="font-body text-body-sm mt-0.5 text-light-text-secondary dark:text-dark-text-secondary">
          Persists across reloads on this device
        </p>
      </div>
      <ThemeSwitcher />
      <button
        type="button"
        onClick={onLogout}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-md border border-light-border-strong bg-light-surface px-4 font-label text-label-lg text-light-destructive transition-colors hover:bg-light-destructive-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-destructive dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-accent-warm-fg dark:hover:bg-dark-destructive-subtle"
      >
        <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        Sign Out / Switch Demo Role
      </button>
    </section>
  )
}

/**
 * Lightweight Step A5 placeholder rendered inside AppShell for each role route.
 * Keeps navigation, role guards, theme switching, and logout testable before Steps A6–A8.
 */
export function PlaceholderTabPage({ title, subtitle, nextStepLabel, showThemeAndLogout = false }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const accent = ROLE_ACCENT_MAP[user?.role] || ROLE_ACCENT_MAP.STUDENT

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex flex-col gap-3">
      <IdentitySummaryCard user={user} accent={accent} />
      <section className={`rounded-lg border border-l-4 border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface ${accent.border}`}>
        <div className="flex items-start gap-2.5">
          <Layers className={`mt-0.5 h-5 w-5 shrink-0 ${accent.icon}`} strokeWidth={1.75} aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="font-headline text-headline-md text-light-text-primary dark:text-dark-text-primary">{title}</h1>
            <p className="font-body text-body-sm mt-1 text-light-text-secondary dark:text-dark-text-secondary">{subtitle}</p>
            <p className="font-mono text-mono-code mt-2.5 inline-block rounded-full bg-light-surface-subtle px-2.5 py-1 text-light-text-secondary dark:bg-dark-surface-subtle dark:text-dark-text-secondary">
              Planned in {nextStepLabel}
            </p>
          </div>
        </div>
      </section>
      {showThemeAndLogout && <AppearanceSessionCard onLogout={handleLogout} />}
    </div>
  )
}
