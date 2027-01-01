import { GraduationCap, Loader2, ShieldAlert, UserRound } from 'lucide-react'

const DEMO_ROLES = [
  {
    role: 'STUDENT',
    label: 'Demo Student',
    meta: 'Aarav Mehta · 25CS1042',
    icon: GraduationCap,
    styleClass:
      'border-[#0F666C]/35 bg-light-primary-subtle text-light-primary hover:bg-light-primary-subtle/80 dark:border-dark-primary/40 dark:bg-dark-primary-subtle dark:text-dark-primary',
  },
  {
    role: 'PROFESSOR',
    label: 'Demo Professor',
    meta: 'Dr. Vikram Rao · AB1-312',
    icon: UserRound,
    styleClass:
      'border-professor-marine/35 bg-light-status-in-class-bg text-light-status-in-class-fg hover:opacity-90 dark:border-dark-status-in-class-dot/40 dark:bg-dark-status-in-class-bg dark:text-dark-status-in-class-fg',
  },
  {
    role: 'ADMIN',
    label: 'Demo Dept. Admin',
    meta: 'Sunita Kulkarni · CSE',
    icon: ShieldAlert,
    styleClass:
      'border-light-accent-warm bg-light-accent-warm-subtle text-light-accent-warm-fg hover:opacity-90 dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg',
  },
]

function DemoLoginButton({ item, disabled, isPending, onSelect }) {
  const Icon = item.icon

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(item.role)}
      className={`flex min-h-[48px] w-full items-center justify-between gap-2.5 rounded-md border-[1.5px] px-3.5 py-2 text-left transition-transform duration-150 active:scale-[0.98] disabled:cursor-wait disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${item.styleClass}`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {isPending ? (
          <Loader2
            className="h-4 w-4 shrink-0"
            strokeWidth={1.75}
            style={{ animation: 'spinLinear 900ms linear infinite' }}
            aria-hidden="true"
          />
        ) : (
          <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        )}
        <div className="min-w-0">
          <p className="font-label text-label-lg truncate font-semibold leading-tight">
            {isPending ? `Opening ${item.label}...` : item.label}
          </p>
          <p className="font-mono text-mono-code truncate">{item.meta}</p>
        </div>
      </div>
      <span className="font-label text-label-sm shrink-0 whitespace-nowrap">
        1-Tap →
      </span>
    </button>
  )
}

/**
 * Prominent one-tap judge demo buttons wired to POST /api/auth/demo-login.
 */
export function DemoLoginPanel({ isSubmitting, activeDemoRole, onDemoLogin }) {
  return (
    <section
      aria-label="One-tap judge demo logins"
      className="flex flex-col gap-2.5 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
          Quick Judge Demo
        </h2>
        <span className="shrink-0 whitespace-nowrap rounded-full border border-light-border-subtle bg-light-surface-subtle px-2 py-0.5 font-mono text-mono-code text-light-text-secondary dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-primary">
          No password
        </span>
      </div>

      <div className="flex flex-col gap-2">
        {DEMO_ROLES.map((item) => (
          <DemoLoginButton
            key={item.role}
            item={item}
            disabled={isSubmitting}
            isPending={activeDemoRole === item.role}
            onSelect={onDemoLogin}
          />
        ))}
      </div>
    </section>
  )
}
