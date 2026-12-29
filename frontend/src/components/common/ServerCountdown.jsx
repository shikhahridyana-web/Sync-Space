import { useServerCountdown } from '../../hooks/useServerCountdown.js'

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

  const timerColorClass = isExpired
    ? 'text-light-destructive dark:text-dark-accent-warm-fg'
    : tone === 'primary'
      ? 'text-light-primary dark:text-dark-primary'
      : 'text-light-accent-warm-fg dark:text-dark-accent-warm-fg'

  const barColorClass = isExpired
    ? 'bg-light-destructive dark:bg-dark-destructive'
    : tone === 'primary'
      ? 'bg-light-primary dark:bg-dark-primary'
      : 'bg-light-accent-warm-fg dark:bg-dark-accent-warm'

  if (compact) {
    return (
      <span
        className={`font-mono text-mono-code tabular-nums ${timerColorClass}`}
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
        className={`font-mono text-mono-timer tabular-nums ${timerColorClass}`}
        style={isExpired ? { animation: 'microShake 380ms ease-out' } : undefined}
      >
        {formatted}
      </div>
      {showProgress && (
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
      )}
      <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
        {isExpired ? 'Timer expired on server clock' : label}
      </p>
    </div>
  )
}
