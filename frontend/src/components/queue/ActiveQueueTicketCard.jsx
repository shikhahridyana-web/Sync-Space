import { Flag, Loader2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { GuardrailNotice } from '../common/GuardrailNotice.jsx'
import { PurposeGroupTag } from '../common/PurposeGroupTag.jsx'
import { ServerCountdown } from '../common/ServerCountdown.jsx'
import { QueueStatusBadge } from '../common/StatusPill.jsx'

function TicketHeader({ entry }) {
  const isPaused = entry.status === 'PAUSED'
  const isWaiting = entry.status === 'WAITING'
  const positionLabel =
    isWaiting && entry.position ? `#${entry.position} of ${Math.max(entry.total_waiting || 1, entry.position)}` : null

  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <h3 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
          {entry.professor_name}
        </h3>
        <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
          Cabin {entry.professor_cabin || 'TBD'}
        </p>
      </div>
      {positionLabel ? (
        <span className="shrink-0 whitespace-nowrap rounded-full bg-light-accent-warm-fg px-2.5 py-1 font-mono text-label-sm font-semibold text-white dark:bg-dark-accent-warm dark:text-dark-on-primary">
          {positionLabel}
        </span>
      ) : (
        <QueueStatusBadge status={isPaused ? 'PAUSED' : entry.status} />
      )}
    </div>
  )
}

function SecondaryTicketControls({ entry, isActionPending, onPause, onFlagEmpty }) {
  const flagPending = isActionPending(`flag-${entry.prof_id}`)
  return (
    <div className="flex items-center gap-1.5">
      {onPause && (
        <button
          type="button"
          disabled={isActionPending(`pause-${entry.id}`)}
          onClick={() => onPause(entry.id)}
          className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-md border border-light-border-subtle bg-light-surface-subtle px-2.5 py-2 font-label text-label-sm text-light-text-secondary hover:text-light-text-primary dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-secondary"
        >
          Pause
        </button>
      )}
      <button
        type="button"
        disabled={flagPending}
        onClick={() => onFlagEmpty(entry.prof_id)}
        className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-md border border-light-border-subtle bg-light-surface-subtle px-2.5 py-2 font-label text-label-sm text-light-text-secondary hover:text-light-text-primary disabled:opacity-70 dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-secondary"
      >
        <Flag className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        Empty?
      </button>
    </div>
  )
}

function ActiveTicketActions({ entry, isActionPending, onLeave, onPause, onResume, onFlagEmpty }) {
  const isPaused = entry.status === 'PAUSED'
  const isSession = entry.status === 'ON_THE_WAY' || entry.status === 'IN_MEETING'
  const leavePending = isActionPending(`leave-${entry.id}`)
  const resumePending = isActionPending(`resume-${entry.id}`)

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-light-border-subtle pt-3 dark:border-dark-border-subtle">
      <div className="flex items-center gap-2">
        {isPaused && (
          <button
            type="button"
            disabled={resumePending}
            onClick={() => onResume(entry.id)}
            className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-md bg-light-primary px-3.5 py-2 font-label text-label-sm font-semibold text-light-on-primary disabled:opacity-75 dark:bg-dark-primary dark:text-dark-on-primary"
          >
            {resumePending && <Loader2 className="h-3.5 w-3.5" style={{ animation: 'spinLinear 900ms linear infinite' }} />}
            Resume Queue
          </button>
        )}
        {isSession && (
          <Link
            to={`/student/session/${entry.id}`}
            className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-md bg-light-primary px-3.5 py-2 font-label text-label-sm font-semibold text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary"
          >
            Open Live Session
          </Link>
        )}
        <button
          type="button"
          disabled={leavePending}
          onClick={() => onLeave(entry.id)}
          className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle px-3 py-2 font-label text-label-sm font-semibold text-light-accent-warm-fg disabled:opacity-75 dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
        >
          {leavePending && <Loader2 className="h-3.5 w-3.5" style={{ animation: 'spinLinear 900ms linear infinite' }} />}
          Leave Queue
        </button>
      </div>
      {!isPaused && !isSession && (
        <SecondaryTicketControls
          entry={entry}
          isActionPending={isActionPending}
          onPause={onPause}
          onFlagEmpty={onFlagEmpty}
        />
      )}
    </div>
  )
}

/**
 * Live Queue Ticket card for Screen S5 (Active, Paused, On the Way, priority notices).
 */
export function ActiveQueueTicketCard({
  entry,
  isActionPending,
  onLeave,
  onPause,
  onResume,
  onFlagEmpty,
}) {
  const isPaused = entry.status === 'PAUSED'
  const accentBorder = isPaused
    ? 'border-l-light-border-strong dark:border-l-dark-border-strong'
    : 'border-l-light-accent-warm dark:border-l-dark-accent-warm'

  return (
    <article
      className={`flex min-w-0 flex-col gap-3 rounded-lg border border-l-4 border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface ${accentBorder}`}
    >
      <TicketHeader entry={entry} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        {entry.status === 'WAITING' && (
          <span className="font-mono text-mono-code text-light-text-primary dark:text-dark-text-primary">
            Est. ~{entry.estimated_wait_mins} min wait
          </span>
        )}
        {entry.status === 'ON_THE_WAY' && entry.arrival_expires_at && (
          <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-primary dark:text-dark-primary">
            Arrive in <ServerCountdown targetIso={entry.arrival_expires_at} compact />
          </span>
        )}
        <PurposeGroupTag purpose={entry.purpose} groupSize={entry.group_size} />
      </div>

      {/* Why: Surface auto-pause clearly when accepted elsewhere so students know why their spot paused. */}
      {isPaused && (
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Paused automatically while you attend another meeting (or paused by you) so the line keeps moving.
        </p>
      )}

      {entry.priority_note && (
        <GuardrailNotice tone="warning" title="Queue Order Notice">
          {entry.priority_note}
        </GuardrailNotice>
      )}

      <ActiveTicketActions
        entry={entry}
        isActionPending={isActionPending}
        onLeave={onLeave}
        onPause={onPause}
        onResume={onResume}
        onFlagEmpty={onFlagEmpty}
      />
    </article>
  )
}
