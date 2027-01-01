import { useServerCountdown } from '../../hooks/useServerCountdown.js'

function getCountdownColors(isExpired, tone) {
  if (isExpired) {
    return {
      text: 'text-light-destructive dark:text-dark-accent-warm-fg',
      bar: 'bg-light-destructive dark:bg-dark-destructive',
    }
  }
  if (tone === 'primary') {
    return {
      text: 'text-light-primary dark:text-dark-primary',
      bar: 'bg-light-primary dark:bg-dark-primary',
    }
  }
  return {
    text: 'text-light-accent-warm-fg dark:text-dark-accent-warm-fg',
    bar: 'bg-light-accent-warm-fg dark:bg-dark-accent-warm',
  }
}

function CountdownProgressBar({ label, progressPct, barColorClass }) {
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-light-surface-chrome dark:bg-dark-surface-chrome"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(progressPct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full rounded-full transition-all duration-1000 ease-linear ${barColorClass}`}
        style={{ width: `${progressPct}%` }}
      />
    </div>
  )
}

/**
 * IBM Plex Mono server-UTC countdown widget immune to lagging phone clocks.
 */
export function ServerCountdown({
  targetIso,
  totalDurationSec = 120,
  label = 'Time remaining',
  tone = 'warm',
  showProgress = true,
  compact = false,
}) {
  const { formatted, progressPct, isExpired, isUrgent } = useServerCountdown(targetIso, totalDurationSec)
  const colors = getCountdownColors(isExpired, tone)

  if (compact) {
    return (
      <span
        className={`font-mono text-mono-code tabular-nums ${colors.text}`}
        style={isExpired ? { animation: 'microShake 380ms ease-out' } : undefined}
      >
        {formatted}
      </span>
    )
  }

  return (
    <div
      className={`flex w-full flex-col items-center gap-2 rounded-md border px-4 py-3 text-center ${
        isUrgent
          ? 'border-timer-urgent-pulse-border bg-light-accent-warm-subtle/80 dark:bg-dark-accent-warm-subtle'
          : 'border-light-border-subtle bg-light-surface-subtle dark:border-dark-border-subtle dark:bg-dark-surface-subtle'
      }`}
    >
      <div
        className={`font-mono text-mono-timer tabular-nums ${colors.text}`}
        style={isExpired ? { animation: 'microShake 380ms ease-out' } : undefined}
      >
        {formatted}
      </div>
      {showProgress && <CountdownProgressBar label={label} progressPct={progressPct} barColorClass={colors.bar} />}
      <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
        {isExpired ? 'Timer expired on server clock' : label}
      </p>
    </div>
  )
}
