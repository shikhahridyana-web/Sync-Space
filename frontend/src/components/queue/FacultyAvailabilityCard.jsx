import { Link } from 'react-router-dom'
import {
  getDepartmentShortCode,
  isFacultyJoinable,
} from '../../utils/studentFormatters.js'
import { QueueModeBadge, StatusPill } from '../common/StatusPill.jsx'

function FacultyCardAction({ professor, onJoinClick }) {
  if (professor.current_student_joined) {
    return (
      <Link
        to="/student/queues"
        className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-md border border-light-border-subtle bg-light-surface-subtle px-3 py-2 font-label text-label-sm text-light-text-secondary hover:bg-light-surface-chrome dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-secondary"
      >
        Already in Queue
      </Link>
    )
  }

  if (isFacultyJoinable(professor)) {
    return (
      <button
        type="button"
        onClick={() => onJoinClick(professor)}
        className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-md bg-light-primary px-3.5 py-2 font-label text-label-sm text-light-on-primary transition-transform duration-150 hover:bg-light-primary-hover active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover dark:focus-visible:ring-dark-primary"
      >
        Join Queue
      </button>
    )
  }

  if (professor.open_slots_count > 0) {
    return (
      <Link
        to={`/student/book/${professor.id}`}
        className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-md border-[1.5px] border-light-primary bg-light-primary-subtle px-3.5 py-2 font-label text-label-sm font-semibold text-light-text-primary transition-transform duration-150 active:scale-95 dark:border-dark-primary dark:bg-dark-primary-subtle dark:text-dark-text-primary"
      >
        Book Slot
      </Link>
    )
  }

  return (
    <span className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-md bg-light-surface-chrome px-3 py-2 font-label text-label-sm text-light-text-muted dark:bg-dark-surface-chrome dark:text-dark-text-muted">
      Unavailable
    </span>
  )
}

/**
 * Reusable live faculty card for Student Dashboard (S1) and Faculty Directory (S2).
 * Truncates long names/departments strictly so cards never overflow at 375px.
 */
export function FacultyAvailabilityCard({ professor, onJoinClick, showAvatar = true }) {
  const deptCode = getDepartmentShortCode(professor.department)
  const showQueueMode = professor.live_status === 'FREE' && professor.queue_mode !== 'OPEN'
  const waitText = isFacultyJoinable(professor)
    ? `${professor.waiting_count} waiting · ~${professor.estimated_wait_mins}m`
    : professor.open_slots_count > 0
      ? `${professor.open_slots_count} slots open`
      : professor.queue_mode === 'CLOSED' && professor.live_status === 'FREE'
        ? 'Queue closed'
        : professor.next_free_estimate || 'Check later'

  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-3">
          {showAvatar && (
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-light-primary-subtle font-title text-title-sm text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary"
              aria-hidden="true"
            >
              {professor.avatar_initials || 'PR'}
            </span>
          )}
          <div className="min-w-0">
            <h3 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
              {professor.full_name}
            </h3>
            <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
              {deptCode} · {professor.cabin_number || 'TBD'}
            </p>
          </div>
        </div>
        {showQueueMode ? <QueueModeBadge mode={professor.queue_mode} /> : <StatusPill status={professor.live_status} />}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-light-border-subtle pt-3 dark:border-dark-border-subtle">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="font-mono text-mono-code truncate text-light-text-primary dark:text-dark-text-primary">
            {waitText}
          </p>
          {professor.status_subtitle && (
            <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
              {professor.status_subtitle}
            </p>
          )}
        </div>
        <FacultyCardAction professor={professor} onJoinClick={onJoinClick} />
      </div>
    </article>
  )
}
