import { ArrowDown, ArrowUp, PhoneCall } from 'lucide-react'
import { getServerNowMs } from '../../services/api.js'
import { formatWaitingDuration } from '../../utils/professorFormatters.js'
import { PurposeGroupTag } from '../common/PurposeGroupTag.jsx'

function ReorderButtons({ isFirst, isLast, disabled, name, onMoveUp, onMoveDown }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        disabled={isFirst || disabled}
        onClick={onMoveUp}
        aria-label={`Move ${name} up`}
        // Why: Enforce 44px minimum tap targets (h-11 w-11) per docs/DESIGN.md on mobile reorder controls.
        className="flex h-11 w-11 items-center justify-center rounded-md border border-light-border-subtle bg-light-surface text-light-text-primary hover:bg-light-surface-subtle disabled:opacity-35 dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle"
      >
        <ArrowUp className="h-4 w-4" strokeWidth={1.75} />
      </button>
      <button
        type="button"
        disabled={isLast || disabled}
        onClick={onMoveDown}
        aria-label={`Move ${name} down`}
        className="flex h-11 w-11 items-center justify-center rounded-md border border-light-border-subtle bg-light-surface text-light-text-primary hover:bg-light-surface-subtle disabled:opacity-35 dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle"
      >
        <ArrowDown className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </div>
  )
}

function WaitingHeaderRow({ entry, index, total, busy, waitText, onMoveUp, onMoveDown }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-light-accent-warm-fg font-mono text-mono-code font-semibold text-white dark:bg-dark-accent-warm dark:text-dark-on-primary">
          #{entry.position || index + 1}
        </span>
        <div className="min-w-0">
          <h3 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
            {entry.student_name}
          </h3>
          <p className="font-mono text-mono-code truncate text-light-text-secondary dark:text-dark-text-secondary">
            {entry.student_roll || (entry.is_walkin ? 'No account' : 'Student')} · {waitText}
          </p>
        </div>
      </div>
      <ReorderButtons
        isFirst={index === 0}
        isLast={index === total - 1}
        disabled={busy}
        name={entry.student_name}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
      />
    </div>
  )
}

function WaitingMetaDetails({ entry }) {
  const teammates = Array.isArray(entry.teammates) ? entry.teammates : []
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <PurposeGroupTag purpose={entry.purpose} groupSize={entry.group_size} />
        {entry.is_walkin && (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-light-surface-chrome px-2 py-0.5 font-label text-label-sm text-light-text-secondary dark:bg-dark-surface-chrome dark:text-dark-text-secondary">
            Walk-In
          </span>
        )}
      </div>
      {teammates.length > 0 && (
        <p className="font-body text-body-sm line-clamp-2 text-light-text-secondary dark:text-dark-text-secondary">
          Teammates: {teammates.join(', ')}
        </p>
      )}
      {entry.purpose_note && (
        <p className="font-body text-body-sm line-clamp-2 text-light-text-secondary dark:text-dark-text-secondary">
          {entry.purpose_note}
        </p>
      )}
      {entry.priority_note && (
        <p className="font-label text-label-sm text-light-accent-warm-fg dark:text-dark-accent-warm-fg">
          Note: {entry.priority_note}
        </p>
      )}
    </div>
  )
}

/**
 * Single waiting student or walk-in guest row in P3 Queue Monitor.
 */
export function WaitingQueueRow({
  entry,
  index,
  total,
  busy = false,
  canCall = true,
  onCall,
  onMoveUp,
  onMoveDown,
}) {
  // Why: Compute wait duration from server UTC offset so skew phone clocks display accurate queue wait times.
  const waitText = formatWaitingDuration(entry.created_at, getServerNowMs())

  return (
    <article className="flex flex-col gap-2.5 rounded-lg border border-light-border-subtle bg-light-surface p-3.5 dark:border-dark-border-subtle dark:bg-dark-surface">
      <WaitingHeaderRow
        entry={entry}
        index={index}
        total={total}
        busy={busy}
        waitText={waitText}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
      />
      <WaitingMetaDetails entry={entry} />
      <button
        type="button"
        disabled={!canCall || busy}
        onClick={onCall}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md border border-light-border-strong bg-light-surface px-3 font-label text-label-sm text-light-primary hover:bg-light-surface-subtle disabled:cursor-not-allowed disabled:border-light-border-subtle disabled:bg-light-surface-subtle disabled:text-light-text-secondary disabled:opacity-80 dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-primary dark:hover:bg-dark-surface-subtle dark:disabled:border-dark-border-subtle dark:disabled:bg-dark-surface-subtle dark:disabled:text-dark-text-secondary"
      >
        <PhoneCall className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
        {entry.is_walkin ? 'Call Walk-In' : 'Call Student'}
      </button>
    </article>
  )
}
