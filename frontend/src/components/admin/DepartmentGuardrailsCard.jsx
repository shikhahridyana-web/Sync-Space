import { Loader2, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { updateAdminSettings } from '../../services/api.js'
import { toHm, toHms } from '../../utils/adminFormatters.js'

const INPUT_CLASS =
  'min-h-[44px] min-w-0 w-full rounded-md border border-light-border-subtle bg-light-surface-subtle px-2.5 font-mono text-mono-code text-light-text-primary focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-primary dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle'

function AuditAlertsToggleRow({ enabled, onToggle }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="font-body text-body-md truncate">Emergency Override Audit Alerts</p>
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Notifies on sudden leave & queue resets
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Emergency Override Audit Alerts"
        onClick={onToggle}
        className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors ${
          enabled
            ? 'bg-light-accent-warm dark:bg-dark-accent-warm'
            : 'bg-light-border-strong dark:bg-dark-border-strong'
        }`}
      >
        <span
          className={`h-5 w-5 rounded-full bg-white transition-transform duration-200 ${
            enabled ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  )
}

function TimeWindowFields({ draft, onUpdate }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 py-3">
      <label htmlFor="admin-default-hours-start" className="flex min-w-0 flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Campus Start
        </span>
        <input
          id="admin-default-hours-start"
          name="default_hours_start"
          type="time"
          value={draft.default_hours_start}
          onChange={(e) => onUpdate('default_hours_start', e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
      <label htmlFor="admin-default-hours-end" className="flex min-w-0 flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Campus End
        </span>
        <input
          id="admin-default-hours-end"
          name="default_hours_end"
          type="time"
          value={draft.default_hours_end}
          onChange={(e) => onUpdate('default_hours_end', e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
    </div>
  )
}

function QuotaFields({ draft, onUpdate }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 py-3">
      <label htmlFor="admin-max-active-queues" className="flex min-w-0 flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Max Queues / Student
        </span>
        <input
          id="admin-max-active-queues"
          name="max_active_queues_per_student"
          type="number"
          min={1}
          max={5}
          value={draft.max_active_queues_per_student}
          onChange={(e) => onUpdate('max_active_queues_per_student', e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
      <label htmlFor="admin-missed-cooldown" className="flex min-w-0 flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Cooldown (mins)
        </span>
        <input
          id="admin-missed-cooldown"
          name="missed_turn_cooldown_mins"
          type="number"
          min={1}
          max={120}
          value={draft.missed_turn_cooldown_mins}
          onChange={(e) => onUpdate('missed_turn_cooldown_mins', e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
    </div>
  )
}

// Why: Backend DepartmentSettingsResponse exposes default_hours_start/end at the top level.
function buildInitialDraft(settings) {
  return {
    default_hours_start: toHm(settings?.default_hours_start || '08:30:00'),
    default_hours_end: toHm(settings?.default_hours_end || '18:00:00'),
    max_active_queues_per_student: Number(settings?.max_active_queues_per_student ?? 2),
    missed_turn_cooldown_mins: Number(settings?.missed_turn_cooldown_mins ?? 15),
    override_audit_alerts: Boolean(settings?.override_audit_alerts ?? true),
  }
}

function useGuardrailDraft(settings, runWithLock, onSaved, showToast) {
  const [draft, setDraft] = useState(() => buildInitialDraft(settings))

  useEffect(() => {
    // Why: Sync editable inputs when initial department settings hydrate from GET /api/admin/settings.
    if (settings) setDraft(buildInitialDraft(settings))
  }, [settings])

  const updateField = (key, value) => setDraft((prev) => ({ ...prev, [key]: value }))

  const handleSave = async (event) => {
    event.preventDefault()
    const startHms = toHms(draft.default_hours_start)
    const endHms = toHms(draft.default_hours_end)
    // Why: Reject inverted working hours upfront so Door QR after-hours privacy cutoffs stay valid.
    if (!startHms || !endHms || startHms >= endHms) {
      showToast('Campus start time must be earlier than end time.', 'warning')
      return
    }
    // Why: Double-tap lock prevents overlapping PATCH /api/admin/settings calls on slow connections.
    await runWithLock('save-dept-settings', async () => {
      try {
        const res = await updateAdminSettings({
          default_hours_start: startHms,
          default_hours_end: endHms,
          max_active_queues_per_student: Math.min(5, Math.max(1, Number(draft.max_active_queues_per_student) || 2)),
          missed_turn_cooldown_mins: Math.min(120, Math.max(1, Number(draft.missed_turn_cooldown_mins) || 15)),
          override_audit_alerts: Boolean(draft.override_audit_alerts),
        })
        // Why: PATCH /api/admin/settings returns DepartmentSettingsResponse directly with no .settings wrapper.
        onSaved(res)
        showToast('Department guardrails saved.', 'success')
      } catch { /* Central error toast displayed by ToastContext. */ }
    })
  }

  return { draft, updateField, handleSave }
}

/**
 * Editable Department Guardrails & Defaults card (AD3) wired to PATCH /api/admin/settings.
 */
export function DepartmentGuardrailsCard({ settings, isActionPending, runWithLock, onSaved, showToast }) {
  const { draft, updateField, handleSave } = useGuardrailDraft(settings, runWithLock, onSaved, showToast)
  const saving = isActionPending('save-dept-settings')

  return (
    <form
      onSubmit={handleSave}
      className="flex flex-col divide-y divide-light-border-subtle overflow-hidden rounded-lg border border-light-border-subtle bg-light-surface px-4 dark:divide-dark-border-subtle dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <div className="flex items-center gap-2 py-3">
        <ShieldCheck className="h-4 w-4 shrink-0 text-light-accent-warm-fg dark:text-dark-accent-warm-fg" strokeWidth={1.75} />
        <h2 className="font-title text-title-sm truncate">Department Guardrails & Defaults</h2>
      </div>
      <TimeWindowFields draft={draft} onUpdate={updateField} />
      <QuotaFields draft={draft} onUpdate={updateField} />
      <AuditAlertsToggleRow
        enabled={draft.override_audit_alerts}
        onToggle={() => updateField('override_audit_alerts', !draft.override_audit_alerts)}
      />
      <div className="py-3">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary hover:bg-light-primary-hover disabled:cursor-wait disabled:opacity-75 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
        >
          {saving && <Loader2 className="h-4 w-4 animate-[spinLinear_900ms_linear_infinite]" />}
          Save Guardrails
        </button>
      </div>
    </form>
  )
}
