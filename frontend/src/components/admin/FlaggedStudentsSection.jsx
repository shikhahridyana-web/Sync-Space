import { Loader2, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { getServerNowMs } from '../../services/api.js'
import { BAN_DURATION_OPTIONS } from '../../utils/adminFormatters.js'
import { EmptyStateCard } from '../common/EmptyStateCard.jsx'
import { ServerCountdown } from '../common/ServerCountdown.jsx'

function useRemainingHoursLabel(targetIso) {
  const compute = () => {
    if (!targetIso) return null
    // Why: Compute ban duration strictly from server UTC offset so device clock drift never hides restrictions.
    const diffMs = Date.parse(targetIso) - getServerNowMs()
    if (!Number.isFinite(diffMs) || diffMs <= 0) return null
    const mins = Math.ceil(diffMs / 60000)
    if (mins < 60) return `${mins}m left`
    const hrs = Math.floor(mins / 60)
    const rem = mins % 60
    return rem > 0 ? `${hrs}h ${rem}m left` : `${hrs}h left`
  }
  const [label, setLabel] = useState(compute)
  useEffect(() => {
    setLabel(compute())
    if (!targetIso) return undefined
    const timerId = window.setInterval(() => setLabel(compute()), 30000)
    return () => window.clearInterval(timerId)
  }, [targetIso])
  return label
}

function StudentModerationBadge({ student, banRemaining }) {
  // Why: Compare cooldown expiry against synced server UTC so lagging device clocks stay accurate.
  const hasCooldown = Boolean(student.cooldown_until && Date.parse(student.cooldown_until) > getServerNowMs())
  if (banRemaining) {
    return (
      /* Why: Use destructive token pair in Dark mode so active ban badges stay crisp against dark cards. */
      <span className="shrink-0 whitespace-nowrap rounded-full bg-light-destructive-subtle px-2.5 py-1 font-mono text-[11px] font-medium text-light-destructive dark:bg-dark-destructive-subtle dark:text-dark-accent-warm-fg">
        Banned · {banRemaining}
      </span>
    )
  }
  if (hasCooldown) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-light-status-closing-soon-bg px-2.5 py-1 font-label text-label-sm text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg">
        Cooldown <ServerCountdown targetIso={student.cooldown_until} totalDurationSec={900} compact />
      </span>
    )
  }
  return (
    <span className="shrink-0 whitespace-nowrap rounded-full bg-light-accent-warm-subtle px-2.5 py-1 font-label text-label-sm text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg">
      {student.consecutive_misses} Missed Turns
    </span>
  )
}

function BanDurationControls({ student, durationHours, busy, onChangeDuration, onApplyBan }) {
  return (
    <div className="flex items-center gap-2">
      <select
        id={`ban-duration-${student.id}`}
        name={`ban_duration_${student.id}`}
        aria-label={`Ban duration for ${student.full_name}`}
        value={durationHours}
        onChange={(e) => onChangeDuration(Number(e.target.value))}
        className="min-h-[44px] min-w-0 flex-1 rounded-md border border-light-border-subtle bg-light-surface-subtle px-2.5 font-body text-body-sm text-light-text-primary focus:border-light-primary focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-primary dark:focus:border-dark-primary"
      >
        {BAN_DURATION_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      <button
        type="button"
        disabled={busy}
        onClick={() => onApplyBan(student, durationHours)}
        className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-light-accent-warm-fg px-4 font-label text-label-sm text-white hover:bg-light-destructive disabled:cursor-wait disabled:opacity-70 dark:bg-dark-destructive dark:text-dark-on-destructive"
      >
        Apply Ban
      </button>
    </div>
  )
}

function LiftRestrictionButton({ student, busy, isUnbanning, banRemaining, onLift }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => onLift(student)}
      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md border-[1.5px] border-light-primary bg-light-surface px-3 font-label text-label-sm font-semibold text-light-primary hover:bg-light-primary-subtle/40 disabled:cursor-wait disabled:opacity-70 dark:border-dark-primary dark:bg-dark-surface dark:text-dark-primary dark:hover:bg-dark-primary-subtle/40"
    >
      {isUnbanning && <Loader2 className="h-4 w-4 animate-[spinLinear_900ms_linear_infinite]" />}
      {banRemaining ? 'Lift Restriction' : 'Lift Cooldown'}
    </button>
  )
}

function FlaggedStudentCard({ student, isActionPending, onRequestBan, onLiftRestriction }) {
  const [durationHours, setDurationHours] = useState(24)
  const banRemaining = useRemainingHoursLabel(student.banned_until)
  const isRestricted = Boolean(banRemaining) || Boolean(student.cooldown_until && Date.parse(student.cooldown_until) > getServerNowMs())
  const unbanKey = `unban-${student.id}`
  const busy = isActionPending(unbanKey) || isActionPending(`ban-${student.id}`)

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
            {student.full_name}
          </h3>
          <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
            {student.roll_or_faculty_id || student.email}
          </p>
        </div>
        <StudentModerationBadge student={student} banRemaining={banRemaining} />
      </div>
      {(student.ban_reason || student.consecutive_misses > 0) && (
        <p className="font-body text-body-sm line-clamp-2 text-light-text-secondary dark:text-dark-text-secondary">
          {student.ban_reason || `${student.consecutive_misses} consecutive missed turn(s) recorded.`}
        </p>
      )}
      {isRestricted ? (
        <LiftRestrictionButton
          student={student}
          busy={busy}
          isUnbanning={isActionPending(unbanKey)}
          banRemaining={banRemaining}
          onLift={onLiftRestriction}
        />
      ) : (
        <BanDurationControls student={student} durationHours={durationHours} busy={busy} onChangeDuration={setDurationHours} onApplyBan={onRequestBan} />
      )}
    </article>
  )
}

/**
 * Student Abuse Moderation cards (AD2) for temporary bans and lifting cooldowns/restrictions.
 */
export function FlaggedStudentsSection({
  flaggedStudents,
  isActionPending,
  onRequestBan,
  onLiftRestriction,
}) {
  return (
    <section aria-label="Flagged accounts moderation" className="flex flex-col gap-2.5 pt-1">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">
          Flagged Accounts
        </h2>
        <span className="font-mono text-mono-code shrink-0 whitespace-nowrap text-light-text-secondary dark:text-dark-text-secondary">
          {flaggedStudents.length} flagged
        </span>
      </div>
      {flaggedStudents.length === 0 ? (
        <EmptyStateCard
          icon={ShieldCheck}
          title="No Flagged Students"
          message="Students with repeated missed turns, active cooldowns, or bans appear here."
        />
      ) : (
        flaggedStudents.map((student) => (
          <FlaggedStudentCard
            key={student.id}
            student={student}
            isActionPending={isActionPending}
            onRequestBan={onRequestBan}
            onLiftRestriction={onLiftRestriction}
          />
        ))
      )}
    </section>
  )
}
