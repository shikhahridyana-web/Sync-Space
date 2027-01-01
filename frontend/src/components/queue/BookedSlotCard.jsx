import { Loader2 } from 'lucide-react'
import { formatShortDate, formatTime12h } from '../../utils/studentFormatters.js'
import { PurposeGroupTag } from '../common/PurposeGroupTag.jsx'

const SLOT_BADGE_MAP = {
  BOOKED: {
    label: 'Confirmed',
    className:
      'bg-light-status-free-bg text-light-status-free-fg dark:bg-dark-status-free-bg dark:text-dark-status-free-fg',
  },
  CANCELLED_BY_FACULTY: {
    label: 'Cancelled — Prof. On Leave',
    className:
      'bg-light-accent-warm-subtle text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg',
  },
  CANCELLED_BY_STUDENT: {
    label: 'Cancelled',
    className:
      'bg-light-status-offline-bg text-light-status-offline-fg dark:bg-dark-status-offline-bg dark:text-dark-status-offline-fg',
  },
}

/**
 * Displays a scheduled weekly slot booking card (confirmed or cancelled by faculty/student).
 */
export function BookedSlotCard({ booking, isCancelling = false, onCancel }) {
  const isCancelled = booking.status !== 'BOOKED'
  const badge = SLOT_BADGE_MAP[booking.status] || SLOT_BADGE_MAP.CANCELLED_BY_STUDENT
  const dateLine = `${formatShortDate(booking.slot_date)} · ${formatTime12h(booking.start_time)}`

  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
            {booking.professor_name}
          </h3>
          <p
            className={`font-mono text-mono-code mt-0.5 text-light-text-secondary dark:text-dark-text-secondary ${
              isCancelled ? 'line-through opacity-75' : ''
            }`}
          >
            {dateLine}
          </p>
          <p className="font-mono text-mono-code text-light-text-muted dark:text-dark-text-muted">
            Cabin {booking.professor_cabin || 'TBD'}
          </p>
        </div>
        {!isCancelled && (
          <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-label text-label-sm ${badge.className}`}>
            {badge.label}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <PurposeGroupTag purpose={booking.purpose} groupSize={booking.group_size} />
        {isCancelled && (
          <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-label text-label-sm ${badge.className}`}>
            {booking.cancel_reason || badge.label}
          </span>
        )}
      </div>

      {!isCancelled && (
        <div className="flex justify-end border-t border-light-border-subtle pt-3 dark:border-dark-border-subtle">
          <button
            type="button"
            disabled={isCancelling}
            onClick={() => onCancel(booking.id)}
            className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-md border border-light-border-subtle bg-light-surface px-3.5 py-2 font-label text-label-sm text-light-text-secondary hover:border-light-accent-warm hover:text-light-accent-warm-fg disabled:opacity-70 dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-secondary dark:hover:border-dark-accent-warm dark:hover:text-dark-accent-warm-fg"
          >
            {isCancelling && <Loader2 className="h-3.5 w-3.5" style={{ animation: 'spinLinear 900ms linear infinite' }} />}
            Cancel Booking
          </button>
        </div>
      )}
    </article>
  )
}
