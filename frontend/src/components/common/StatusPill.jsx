import { LIVE_STATUS_META, QUEUE_MODE_META, QUEUE_STATUS_META } from '../../utils/studentFormatters.js'

/**
 * Borderless 7-state faculty live_status pill matching docs/DESIGN.md.
 * Only FREE and CLOSING_SOON animate; all other 5 states stay completely static.
 */
export function StatusPill({ status, subtitle = null }) {
  const meta = LIVE_STATUS_META[status] || LIVE_STATUS_META.OFFLINE
  const displayText = subtitle ? `${meta.label} · ${subtitle}` : meta.label

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 font-label text-label-sm ${meta.pill}`}
    >
      <span className="relative flex h-2 w-2 shrink-0 items-center justify-center" aria-hidden="true">
        {meta.animationClass === 'animate-live-breathe' && (
          <span className={`absolute inline-flex h-full w-full rounded-full ${meta.dot} animate-live-breathe`} />
        )}
        <span
          className={`relative inline-flex h-2 w-2 rounded-full ${meta.dot} ${
            meta.animationClass === 'animate-closing-heartbeat' ? meta.animationClass : ''
          }`}
        />
      </span>
      <span className="max-w-[140px] truncate">{displayText}</span>
    </span>
  )
}

export function QueueModeBadge({ mode }) {
  const meta = QUEUE_MODE_META[mode] || QUEUE_MODE_META.CLOSED
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 font-label text-label-sm ${meta.className}`}
    >
      {meta.label}
    </span>
  )
}

export function QueueStatusBadge({ status }) {
  const meta = QUEUE_STATUS_META[status] || QUEUE_STATUS_META.CANCELLED
  const isCalled = status === 'CALLED'
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 font-label text-label-sm ${meta.className}`}
    >
      {isCalled && (
        <span
          className="h-2 w-2 shrink-0 rounded-full bg-current"
          style={{ animation: 'urgentPulse 1.5s ease-in-out infinite' }}
          aria-hidden="true"
        />
      )}
      {meta.label}
    </span>
  )
}
