import { BellOff, Play, UserX } from 'lucide-react'
import { PurposeGroupTag } from '../common/PurposeGroupTag.jsx'
import { ServerCountdown } from '../common/ServerCountdown.jsx'
import { QueueStatusBadge } from '../common/StatusPill.jsx'

function UnreachableCard({ entry, busy, onSkip, onRemove }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-l-4 border-light-border-subtle border-l-light-accent-warm bg-light-surface p-4 dark:border-dark-border-subtle dark:border-l-dark-accent-warm dark:bg-dark-surface">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-title text-title-sm truncate">{entry.student_name}</p>
          <p className="font-body text-body-sm mt-0.5 flex items-center gap-1.5 text-light-accent-warm-fg dark:text-dark-accent-warm-fg">
            <BellOff className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            Push undelivered · no heartbeat
          </p>
        </div>
        <QueueStatusBadge status="UNREACHABLE" />
      </div>
      {/* Why: Wrap PurposeGroupTag so the flex-col parent does not stretch the pill to full card width. */}
      <div>
        <PurposeGroupTag purpose={entry.purpose} groupSize={entry.group_size} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onSkip}
          className="min-h-[44px] whitespace-nowrap rounded-md bg-light-primary px-3 font-label text-label-sm text-light-on-primary disabled:opacity-60 dark:bg-dark-primary dark:text-dark-on-primary"
        >
          Skip &amp; Call Next
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onRemove}
          className="min-h-[44px] whitespace-nowrap rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle px-3 font-label text-label-sm font-semibold text-light-accent-warm-fg disabled:opacity-60 dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
        >
          Mark No-Show
        </button>
      </div>
    </section>
  )
}

function ActiveCallActionButtons({ entry, busy, onStart, onNoShow }) {
  const isOnTheWay = entry.status === 'ON_THE_WAY'
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={onStart}
        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-light-primary px-3 font-label text-label-sm text-light-on-primary hover:bg-light-primary-hover disabled:opacity-60 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
      >
        <Play className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        {isOnTheWay ? 'Start Meeting' : 'Start Now'}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onNoShow}
        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle px-3 font-label text-label-sm font-semibold text-light-accent-warm-fg disabled:opacity-60 dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
      >
        <UserX className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
        Mark No-Show
      </button>
    </div>
  )
}

function CalledCardIdentity({ entry }) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
            {entry.student_name}
          </p>
          <p className="font-mono text-mono-code truncate text-light-text-secondary dark:text-dark-text-secondary">
            {entry.student_roll || (entry.is_walkin ? 'Walk-In Guest' : 'Campus Student')}
          </p>
        </div>
        <QueueStatusBadge status={entry.status} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PurposeGroupTag purpose={entry.purpose} groupSize={entry.group_size} />
        {entry.is_walkin && (
          <span className="rounded-full bg-light-surface-chrome px-2.5 py-0.5 font-label text-label-sm text-light-text-secondary dark:bg-dark-surface-chrome dark:text-dark-text-secondary">
            Walk-In
          </span>
        )}
      </div>
    </>
  )
}

function getCallTimerProps(entry, acceptWindowSec, arrivalWindowSec) {
  const isOnTheWay = entry.status === 'ON_THE_WAY'
  const timerLabel = isOnTheWay
    ? 'Walk-over arrival window'
    : entry.is_walkin
      ? 'Walk-in called to cabin'
      : 'Awaiting student acceptance'
  return {
    targetIso: isOnTheWay ? entry.arrival_expires_at : entry.accept_expires_at,
    totalDurationSec: isOnTheWay ? arrivalWindowSec : acceptWindowSec,
    label: timerLabel,
    tone: isOnTheWay ? 'primary' : 'warm',
  }
}

/**
 * Displays the active CALLED (accept_expires_at), ON_THE_WAY (arrival_expires_at),
 * or UNREACHABLE student card in P3 Queue Monitor.
 */
export function CalledOrArrivalCard({
  entry,
  acceptWindowSec = 120,
  arrivalWindowSec = 240,
  busy = false,
  onStartMeeting,
  onMarkNoShow,
  onSkipUnreachable,
}) {
  if (!entry) return null
  // Why: Unreachable fallback lets faculty skip dead-push phones immediately instead of waiting out the full 2m timer.
  if (entry.status === 'CALLED' && entry.is_student_reachable === false) {
    return (
      <UnreachableCard
        entry={entry}
        busy={busy}
        onSkip={() => onSkipUnreachable(entry)}
        onRemove={() => onMarkNoShow(entry)}
      />
    )
  }

  const timerProps = getCallTimerProps(entry, acceptWindowSec, arrivalWindowSec)
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-l-4 border-light-border-subtle border-l-light-primary bg-light-surface p-4 dark:border-dark-border-subtle dark:border-l-dark-primary dark:bg-dark-surface">
      <CalledCardIdentity entry={entry} />
      <ServerCountdown {...timerProps} />
      <ActiveCallActionButtons
        entry={entry}
        busy={busy}
        onStart={() => onStartMeeting(entry)}
        onNoShow={() => onMarkNoShow(entry)}
      />
    </section>
  )
}
