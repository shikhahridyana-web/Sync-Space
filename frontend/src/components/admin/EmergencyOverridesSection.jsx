import { Search } from 'lucide-react'
import { useState } from 'react'
import { getStuckMeetingMinutes } from '../../utils/adminFormatters.js'
import { EmptyStateCard } from '../common/EmptyStateCard.jsx'
import { StatusPill } from '../common/StatusPill.jsx'

// Why: Live AdminFacultyItem returns status_subtitle rather than override_reason,
// so prefer status_subtitle and fall back to override_reason for legacy/mock rows.
function getFacultyStatusNote(prof) {
  if (prof.status_subtitle) {
    return prof.status_subtitle
  } else if (prof.override_reason) {
    return prof.override_reason
  } else {
    return null
  }
}

// Why: Respect backend is_zombie_warning so stuck badges track each faculty member's
// configured threshold rather than assuming a hardcoded 25-minute cutoff.
function shouldShowStuckBadge(prof, stuckMins) {
  if (stuckMins === null) {
    return false
  }
  if (prof.is_zombie_warning === true) {
    return true
  }
  if (prof.is_zombie_warning === false) {
    return false
  }
  return stuckMins >= 25
}

function FacultyStatusMeta({ prof, stuckMins }) {
  const showStuckBadge = shouldShowStuckBadge(prof, stuckMins)
  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      {showStuckBadge ? (
        <span className="whitespace-nowrap rounded-full bg-light-status-closing-soon-bg px-2.5 py-1 font-label text-label-sm text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg">
          In Meeting (Stuck {stuckMins}m)
        </span>
      ) : (
        <StatusPill status={prof.live_status} />
      )}
      <span className="font-mono text-mono-code whitespace-nowrap text-light-accent-warm-fg dark:text-dark-accent-warm-fg">
        {prof.waiting_count} waiting
      </span>
    </div>
  )
}

function OverrideActionButtons({ prof, canReset, onMarkLeave, onResetQueue }) {
  const isOnLeave = prof.live_status === 'ON_LEAVE'
  return (
    <div className={canReset ? 'grid grid-cols-2 gap-2' : 'flex'}>
      <button
        type="button"
        onClick={() => onMarkLeave(prof)}
        className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle px-2.5 font-label text-label-sm font-semibold text-light-accent-warm-fg transition-transform duration-150 active:scale-[0.97] dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
      >
        {isOnLeave ? 'Update Leave' : 'Mark On Leave'}
      </button>
      {canReset && (
        <button
          type="button"
          onClick={() => onResetQueue(prof)}
          className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-md border-[1.5px] border-light-primary bg-light-primary-subtle px-2.5 font-label text-label-sm font-semibold text-light-text-primary transition-transform duration-150 active:scale-[0.97] dark:border-dark-primary dark:bg-dark-primary-subtle dark:text-dark-text-primary"
        >
          Reset Stuck Queue
        </button>
      )}
    </div>
  )
}

function FacultyOverrideCard({ prof, onMarkLeave, onResetQueue }) {
  const stuckMins = getStuckMeetingMinutes(prof)
  const statusNote = getFacultyStatusNote(prof)
  // Why: Keep Reset Stuck Queue accessible for active faculty even when waiting_count is 0 so stuck CALLED/ON_THE_WAY rows can be cleared.
  const canReset = prof.live_status !== 'ON_LEAVE' || prof.waiting_count > 0

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
            {prof.full_name}
          </h3>
          <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
            Cabin {prof.cabin_number || 'TBD'}
          </p>
          {statusNote && (
            <p className="font-body text-body-sm mt-1 line-clamp-2 text-light-text-secondary dark:text-dark-text-secondary">
              {statusNote}
            </p>
          )}
        </div>
        <FacultyStatusMeta prof={prof} stuckMins={stuckMins} />
      </div>
      <OverrideActionButtons prof={prof} canReset={canReset} onMarkLeave={onMarkLeave} onResetQueue={onResetQueue} />
    </article>
  )
}

function FacultySearchInput({ value, onChange }) {
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-light-text-secondary dark:text-dark-text-secondary"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <input
        id="admin-faculty-search"
        name="admin_faculty_search"
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search faculty or cabin..."
        aria-label="Search faculty to override or reset"
        className="min-h-[44px] w-full rounded-md border border-light-border-subtle bg-light-surface pl-9 pr-3 font-body text-body-sm text-light-text-primary placeholder:text-light-text-muted focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:placeholder:text-dark-text-muted dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle"
      />
    </div>
  )
}

/**
 * Live Faculty Emergency Overrides card list (AD1) for sudden leave & zombie session recovery.
 */
export function EmergencyOverridesSection({ professors, onMarkLeave, onResetQueue }) {
  const [search, setSearch] = useState('')
  const needle = search.trim().toLowerCase()
  const filtered = needle
    ? professors.filter(
        (p) =>
          p.full_name.toLowerCase().includes(needle) ||
          String(p.cabin_number || '').toLowerCase().includes(needle),
      )
    : professors

  return (
    <section aria-label="Live faculty emergency overrides" className="flex flex-col gap-2.5 pt-1">
      <h2 className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">
        Live Faculty Emergency Overrides
      </h2>
      <FacultySearchInput value={search} onChange={setSearch} />
      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={Search}
          title="No Matching Faculty"
          message="Try a different faculty name or cabin number."
        />
      ) : (
        filtered.map((prof) => (
          <FacultyOverrideCard
            key={prof.id}
            prof={prof}
            onMarkLeave={onMarkLeave}
            onResetQueue={onResetQueue}
          />
        ))
      )}
    </section>
  )
}
