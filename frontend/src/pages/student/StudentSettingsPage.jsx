import { Check, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { SettingsMenuList } from '../../components/common/SettingsMenuList.jsx'
import { ThemeSwitcher } from '../../components/common/ThemeSwitcher.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useTheme } from '../../context/ThemeContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { updatePreferences } from '../../services/api.js'
import { getDepartmentShortCode } from '../../utils/studentFormatters.js'

function StudentProfileCard({ user }) {
  const dept = getDepartmentShortCode(user?.department || '')
  return (
    <section className="flex items-center gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-light-primary-subtle font-headline text-headline-md text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary">
        {user?.avatar_initials || 'ST'}
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
          {user?.full_name}
        </h1>
        <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
          {user?.roll_or_faculty_id || 'CAMPUS-ID'} · {dept}
        </p>
        <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
          {user?.email}
        </p>
      </div>
    </section>
  )
}

function AlertHealthHeader({ batteryExempt }) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0 text-light-status-closing-soon-fg dark:text-dark-status-closing-soon-fg" strokeWidth={1.8} />
        <h2 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
          Alert Delivery Health
        </h2>
      </div>
      <span
        className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-label text-label-sm ${
          batteryExempt
            ? 'bg-light-status-free-bg text-light-status-free-fg dark:bg-dark-status-free-bg dark:text-dark-status-free-fg'
            : 'bg-light-status-closing-soon-bg text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg'
        }`}
      >
        {batteryExempt ? 'Healthy' : 'Action Needed'}
      </span>
    </div>
  )
}

function BackupAlertsToggleRow({ backupEnabled, onToggleBackup }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="font-body text-body-sm truncate">Backup Email / SMS Alert</p>
        <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
          Triggers if push fails
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={backupEnabled}
        aria-label="Backup Email or SMS alert"
        onClick={onToggleBackup}
        className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors ${
          backupEnabled
            ? 'bg-light-primary dark:bg-dark-primary'
            : 'bg-light-border-strong dark:bg-dark-border-strong'
        }`}
      >
        <span
          className={`h-5 w-5 rounded-full bg-white transition-transform duration-200 ${
            backupEnabled ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  )
}

function AlertDeliveryCard({ backupEnabled, onToggleBackup }) {
  const [batteryExempt, setBatteryExempt] = useState(false)

  return (
    <section
      className={`overflow-hidden rounded-lg border border-l-4 border-light-border-subtle bg-light-surface dark:border-dark-border-subtle dark:bg-dark-surface ${
        batteryExempt
          ? 'border-l-light-status-free-dot dark:border-l-dark-status-free-dot'
          : 'border-l-light-status-closing-soon-dot dark:border-l-dark-status-closing-soon-dot'
      }`}
    >
      <AlertHealthHeader batteryExempt={batteryExempt} />
      <div className="divide-y divide-light-border-subtle border-t border-light-border-subtle dark:divide-dark-border-subtle dark:border-dark-border-subtle">
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <span className="font-body text-body-sm truncate">OS Push Permissions</span>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-label text-label-sm text-light-status-free-fg dark:text-dark-status-free-fg">
            <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> Active
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <div className="min-w-0">
            <p className="font-body text-body-sm truncate">Battery Saver Exemption</p>
            <p className="font-label text-label-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
              {batteryExempt ? 'Unrestricted background delivery' : 'May delay call-in alerts'}
            </p>
          </div>
          <button
            type="button"
            disabled={batteryExempt}
            onClick={() => setBatteryExempt(true)}
            className="min-h-[38px] shrink-0 whitespace-nowrap rounded-md bg-light-primary px-3 py-1.5 font-label text-label-sm text-light-on-primary disabled:bg-light-status-free-bg disabled:text-light-status-free-fg dark:bg-dark-primary dark:text-dark-on-primary dark:disabled:bg-dark-status-free-bg dark:disabled:text-dark-status-free-fg"
          >
            {batteryExempt ? 'Exempted' : 'Fix Now'}
          </button>
        </div>
        <BackupAlertsToggleRow backupEnabled={backupEnabled} onToggleBackup={onToggleBackup} />
      </div>
    </section>
  )
}

function AppearanceSection({ onQuickFlip, onSelectTheme }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">Appearance</h2>
          <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
            Synced with your campus preferences
          </p>
        </div>
        <button
          type="button"
          onClick={onQuickFlip}
          className="font-label text-label-sm shrink-0 whitespace-nowrap text-light-primary hover:underline dark:text-dark-primary"
        >
          Quick Flip
        </button>
      </div>
      <ThemeSwitcher onSelectTheme={onSelectTheme} />
    </section>
  )
}

function useStudentSettingsActions() {
  const { user, logout, updateUserLocal } = useAuth()
  const { theme, setTheme } = useTheme()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const handleToggleBackup = async () => {
    const nextVal = !(user?.backup_alerts_enabled ?? true)
    try {
      const res = await updatePreferences({ backup_alerts_enabled: nextVal }, { suppressToast: true })
      updateUserLocal(res.user)
      showToast(`Backup alerts ${nextVal ? 'enabled' : 'disabled'}.`, 'info')
    } catch { /* Keep existing preference if offline. */ }
  }

  const persistThemePreference = (nextTheme) => {
    void updatePreferences({ theme_preference: nextTheme }, { suppressToast: true })
      .then((res) => updateUserLocal(res.user))
      .catch(() => {})
  }

  const handleThemeSync = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark'
    setTheme(nextTheme)
    persistThemePreference(nextTheme)
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return { user, showToast, handleToggleBackup, persistThemePreference, handleThemeSync, handleLogout }
}

/**
 * Screen S9 — Student Settings: Profile, Alert Health, Light/Dark toggle, 6-row menu + Logout.
 */
export function StudentSettingsPage() {
  const {
    user,
    showToast,
    handleToggleBackup,
    persistThemePreference,
    handleThemeSync,
    handleLogout,
  } = useStudentSettingsActions()

  return (
    <div className="flex flex-col gap-3">
      <StudentProfileCard user={user} />
      <AlertDeliveryCard backupEnabled={user?.backup_alerts_enabled ?? true} onToggleBackup={handleToggleBackup} />
      <AppearanceSection onQuickFlip={handleThemeSync} onSelectTheme={persistThemePreference} />
      <SettingsMenuList
        onSelectItem={(row) => showToast(`${row.label} settings are ready in your campus profile.`, 'info')}
        onLogout={handleLogout}
      />
    </div>
  )
}
