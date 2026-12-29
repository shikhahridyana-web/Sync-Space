import { ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { SettingsMenuList } from '../../components/common/SettingsMenuList.jsx'
import { ThemeSwitcher } from '../../components/common/ThemeSwitcher.jsx'
import { CabinDoorQrCard } from '../../components/professor/CabinDoorQrCard.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { updatePreferences } from '../../services/api.js'
import { formatTime12h, getDepartmentShortCode } from '../../utils/studentFormatters.js'

function ProfessorProfileCard({ user }) {
  const dept = getDepartmentShortCode(user?.department || '')
  return (
    <section className="print-hide flex items-center gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-light-primary-subtle font-headline text-headline-md text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary">
        {user?.avatar_initials || 'PR'}
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="font-title text-title-sm truncate">{user?.full_name}</h1>
        <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
          {user?.designation || 'Faculty'} · {dept}
        </p>
        <p className="font-mono text-mono-code text-light-text-secondary dark:text-dark-text-secondary">
          Cabin {user?.cabin_number || 'TBD'}
        </p>
      </div>
    </section>
  )
}

function CampusHoursRow({ user }) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 py-3">
      <div className="min-w-0">
        <p className="font-title text-title-sm flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 shrink-0 text-light-primary dark:text-dark-primary" strokeWidth={1.75} />
          Campus Working Hours
        </p>
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Auto-hides status to Offline after hours
        </p>
      </div>
      <span className="font-mono text-mono-code shrink-0 whitespace-nowrap">
        {formatTime12h(user?.campus_hours_start || '08:30:00')}–{formatTime12h(user?.campus_hours_end || '18:00:00')}
      </span>
    </div>
  )
}

function CampusVisibilityToggleRow({ campusOnly, onToggle }) {
  // Why: campus_only_visibility hides off-hours presence on the public Door QR view to protect faculty privacy.
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="font-body text-body-sm">Campus-Only Live Visibility</p>
        <p className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Hides off-hours presence from Door QR
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={campusOnly}
        aria-label="Campus-only live visibility"
        onClick={onToggle}
        className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors ${campusOnly ? 'bg-light-primary dark:bg-dark-primary' : 'bg-light-border-strong dark:bg-dark-border-strong'}`}
      >
        <span className={`h-5 w-5 rounded-full bg-white transition-transform duration-200 ${campusOnly ? 'translate-x-5' : 'translate-x-0'}`} />
      </button>
    </div>
  )
}

function DoorQrDetailSelector({ qrLevel, onSelect }) {
  const options = [
    { value: 'MINIMAL', label: 'Status Only' },
    { value: 'STANDARD', label: 'Status + Wait' },
  ]
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <p className="font-body text-body-sm">Door QR Detail Level</p>
      <div className="grid grid-cols-2 gap-2">
        {options.map((opt) => {
          const active = qrLevel === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(opt)}
              className={`min-h-[44px] rounded-md border-[1.5px] px-2 font-label text-label-sm ${
                active
                  ? 'border-transparent bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'border-light-border-strong bg-light-surface text-light-text-primary dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary'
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

function PrivacyControlsCard({ user, onPatch }) {
  const campusOnly = user?.campus_only_visibility ?? true
  const qrLevel = user?.door_qr_detail_level || 'STANDARD'
  return (
    <section className="print-hide flex flex-col divide-y divide-light-border-subtle overflow-hidden rounded-lg border border-light-border-subtle bg-light-surface dark:divide-dark-border-subtle dark:border-dark-border-subtle dark:bg-dark-surface">
      <CampusHoursRow user={user} />
      <CampusVisibilityToggleRow
        campusOnly={campusOnly}
        onToggle={() => onPatch({ campus_only_visibility: !campusOnly }, 'Privacy visibility updated.')}
      />
      <DoorQrDetailSelector
        qrLevel={qrLevel}
        onSelect={(opt) => onPatch({ door_qr_detail_level: opt.value }, `Door QR set to ${opt.label}.`)}
      />
    </section>
  )
}

/**
 * Screen P7 — Professor Settings, Privacy Cutoffs, Theme Toggle & Printable Cabin Door QR.
 */
export function ProfSettingsPage() {
  const { user, logout, updateUserLocal } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const handlePatchPreferences = async (patch, successMessage) => {
    try {
      const res = await updatePreferences(patch, { suppressToast: true })
      updateUserLocal(res.user)
      if (successMessage) showToast(successMessage, 'info')
    } catch { /* Keep current local preference if offline. */ }
  }

  return (
    <div className="flex flex-col gap-3">
      <ProfessorProfileCard user={user} />
      <CabinDoorQrCard user={user} />
      <div className="print-hide flex flex-col gap-3">
        <PrivacyControlsCard user={user} onPatch={handlePatchPreferences} />
        <button
          type="button"
          onClick={() => navigate('/professor/widget')}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-light-border-strong bg-light-surface px-4 font-label text-label-sm text-light-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-primary dark:hover:bg-dark-surface-subtle"
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          Open Quick-Control Widget (P8)
        </button>
        <section className="flex flex-col gap-2 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
          <h2 className="font-title text-title-sm">Appearance</h2>
          <ThemeSwitcher onSelectTheme={(next) => void handlePatchPreferences({ theme_preference: next }, null)} />
        </section>
        <SettingsMenuList
          onSelectItem={(row) => showToast(`${row.label} settings are synced with your faculty profile.`, 'info')}
          onLogout={() => { logout(); navigate('/login', { replace: true }) }}
        />
      </div>
    </div>
  )
}
