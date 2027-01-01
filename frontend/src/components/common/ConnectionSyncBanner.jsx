import { Wifi, WifiOff } from 'lucide-react'

function OfflineReconnectBanner({ trailingLabel }) {
  return (
    <div
      role="status"
      aria-live="assertive"
      className="relative overflow-hidden rounded-sm border border-light-status-closing-soon-dot/35 bg-light-status-closing-soon-bg px-3 py-2 text-light-status-closing-soon-fg dark:border-dark-status-closing-soon-dot/35 dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg"
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <WifiOff className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-label text-label-sm truncate">Offline — reconnecting...</span>
        </div>
        {trailingLabel && (
          <span className="font-mono text-mono-code shrink-0 whitespace-nowrap opacity-85">{trailingLabel}</span>
        )}
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden">
        <div
          className="h-full w-full bg-light-status-closing-soon-dot dark:bg-dark-status-closing-soon-dot"
          style={{ animation: 'scanShimmer 1.8s linear infinite' }}
        />
      </div>
    </div>
  )
}

function OnlineSyncedBanner({ justReconnected, trailingLabel }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-w-0 items-center justify-between gap-2 rounded-sm border border-light-status-free-dot/30 bg-light-status-free-bg px-3 py-2 text-light-status-free-fg dark:border-dark-status-free-dot/30 dark:bg-dark-status-free-bg dark:text-dark-status-free-fg"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
          <span className="animate-radar-pulse absolute inline-flex h-full w-full rounded-full bg-light-status-free-dot dark:bg-dark-status-free-dot" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-light-status-free-dot dark:bg-dark-status-free-dot" />
        </span>
        <span className="font-label text-label-sm truncate">
          {justReconnected ? 'Back online — live queue re-synced' : 'Live Synced · Server Clock'}
        </span>
      </div>
      {trailingLabel ? (
        <span className="font-mono text-mono-code shrink-0 whitespace-nowrap">{trailingLabel}</span>
      ) : (
        <Wifi className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      )}
    </div>
  )
}

/**
 * Corridor Wi-Fi dead-zone banner showing Offline/Reconnecting state and brief reconnected ping.
 */
export function ConnectionSyncBanner({
  isOnline = true,
  justReconnected = false,
  alwaysShowOnline = false,
  trailingLabel = null,
}) {
  if (!isOnline) return <OfflineReconnectBanner trailingLabel={trailingLabel} />
  if (!justReconnected && !alwaysShowOnline) return null
  return <OnlineSyncedBanner justReconnected={justReconnected} trailingLabel={trailingLabel} />
}
