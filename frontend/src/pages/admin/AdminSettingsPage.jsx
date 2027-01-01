import { useNavigate } from 'react-router-dom'
import { DepartmentGuardrailsCard } from '../../components/admin/DepartmentGuardrailsCard.jsx'
import { SettingsMenuList } from '../../components/common/SettingsMenuList.jsx'
import { ThemeSwitcher } from '../../components/common/ThemeSwitcher.jsx'
import { useAdminSync } from '../../context/AdminSyncContext.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { updatePreferences } from '../../services/api.js'

function AdminIdentityCard({ user }) {
  return (
    <section
      aria-label="Admin profile"
      className="flex items-center gap-3.5 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-light-accent-warm-subtle font-headline text-headline-md text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg">
        {user?.avatar_initials || 'DA'}
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="font-headline text-headline-md truncate text-light-text-primary dark:text-dark-text-primary">
          {user?.full_name}
        </h1>
        <p className="font-body text-body-sm mt-0.5 line-clamp-2 text-light-text-secondary dark:text-dark-text-secondary">
          {user?.designation || 'Department Admin'} · {user?.department}
        </p>
        <span className="mt-1.5 inline-block whitespace-nowrap rounded-full bg-light-accent-warm-subtle px-2.5 py-0.5 font-mono text-mono-code text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg">
          {user?.roll_or_faculty_id || 'ADMIN-DEPT'}
        </span>
      </div>
    </section>
  )
}

function AppearanceCard({ onSelectTheme }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div>
        <h2 className="font-title text-title-sm">Appearance</h2>
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Switch between Light and Dark interface modes
        </p>
      </div>
      <ThemeSwitcher onSelectTheme={onSelectTheme} />
    </section>
  )
}

/**
 * Screen AD3 — Department Admin Account Settings, Theme Toggle, Guardrails & Logout.
 * Rendered inside AppShell for header/nav parity with Student (S9) and Professor (P7) settings.
 */
export function AdminSettingsPage() {
  const { user, logout, updateUserLocal } = useAuth()
  const { settings, setSettingsLocal } = useAdminSync()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()
  const navigate = useNavigate()

  const handleSelectTheme = (nextTheme) => {
    // Why: Sync theme preference asynchronously without blocking instant local UI theme switching offline.
    void updatePreferences({ theme_preference: nextTheme }, { suppressToast: true })
      .then((res) => updateUserLocal(res.user))
      .catch(() => { /* Local theme remains updated via ThemeContext. */ })
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex flex-col gap-3">
      <AdminIdentityCard user={user} />
      <AppearanceCard onSelectTheme={handleSelectTheme} />
      <DepartmentGuardrailsCard
        settings={settings}
        isActionPending={isActionPending}
        runWithLock={runWithLock}
        onSaved={setSettingsLocal}
        showToast={showToast}
      />
      <SettingsMenuList
        onSelectItem={(row) => showToast(`${row.label} settings are synced with your admin profile.`, 'info')}
        onLogout={handleLogout}
      />
    </div>
  )
}
